/* IEN experiment: a physically distinct, locally connected input plane. */
(function(root){
'use strict';
const core=typeof module==='object'&&module.exports?require('./engine.js'):root.IEN3;
const convergence=typeof module==='object'&&module.exports?require('./convergence.js'):root.IENConvergence;
const {N,MIN,MAX,rng}=core,{ConvergentMedium}=convergence;
const SURFACE_SIDE=16, LATERAL_FACTOR=.75;
class SurfaceMedium extends ConvergentMedium{
 constructor(seed=42,weights=null,{lateral=true,gated=true,lateralFactor=LATERAL_FACTOR}={}){
  // Preserve the exact original 16³ core and its initial conductances.
  super(seed,null,SURFACE_SIDE,{adaptive:true});
  this.lateral=lateral;this.gated=gated;this.lateralFactor=lateralFactor;
  if(!Number.isFinite(lateralFactor)||lateralFactor<=0)throw Error('Invalid lateral factor');
  this.inputOffset=this.out.length;this.layers=[{side:SURFACE_SIDE,offset:this.inputOffset,depth:-1}];
  const r=rng(seed+47001),add=(from,to,kind,distance=1)=>{
   this.out[from].push(this.edges.length);this.edges.push({from,to,exit:-1,kind,distance});return .85+.3*r();
  };
  const more=[];this.lateralEdges=[];this.downEdges=[];
  for(let i=0;i<N*N;i++)this.out.push([]);
  for(let z=0;z<N;z++)for(let x=0;x<N;x++){
   const local=z*N+x,from=this.inputOffset+local;
   this.downEdges.push(this.edges.length);more.push(add(from,local,'down'));
   for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
    if(!dx&&!dz)continue;const nx=x+dx,nz=z+dz;
    if(nx<0||nx>=N||nz<0||nz>=N)continue;
    this.lateralEdges.push(this.edges.length);more.push(add(from,this.inputOffset+nz*N+nx,'lateral',Math.hypot(dx,dz)));
   }
  }
  this.weights=weights?Float64Array.from(weights):Float64Array.from([...this.weights,...more]);
  if(this.weights.length!==this.edges.length||this.weights.some(w=>!Number.isFinite(w)||w<MIN||w>MAX))throw Error('Invalid surface structure');
  this._input=null;this._surfacePolicies=null;
 }
 // Temporary local signal context; it is not stored as long-term memory.
 withInput(pixels,fn){
  if(pixels.length!==N*N)throw Error('Surface experiment requires 16 x 16 input');
  const old=this._input,oldPolicies=this._surfacePolicies;this._input=Float32Array.from(pixels,x=>Math.max(0,Math.min(1,Number(x)||0)));this._surfacePolicies=new Map();
  try{return fn()}finally{this._input=old;this._surfacePolicies=oldPolicies}
 }
 distribution(at){
  if(at<this.inputOffset)return super.distribution(at);
  if(!this._input)throw Error('Surface routing requires a current input');
  if(this._surfacePolicies.has(at))return this._surfacePolicies.get(at);
  const a=this._input[at-this.inputOffset],out=[],effective=[];
  for(const i of this.out[at]){
   const e=this.edges[i];let c=this.weights[i];
   if(e.kind==='lateral'){
    if(!this.lateral)continue;
    const b=this._input[e.to-this.inputOffset];
    // Coincidence gate acts only on neighbors; no template or global feature.
    const gate=this.gated?(a>0&&b>0?Math.min(a,b)/Math.max(a,b):0):1;
    c*=this.lateralFactor*gate/e.distance;
   }
   if(c>0){out.push(i);effective.push(c)}
  }
  let top=0,second=0;for(const c of effective){if(c>top){second=top;top=c}else if(c>second)second=c}
  const power=out.length>1?1+this.gain*(top-second)/(MAX-MIN):1;
  const prob=effective.map(c=>Math.pow(c/top,power)),sum=prob.reduce((a,b)=>a+b,0);
  let entropy=0,agreement=0;for(let j=0;j<prob.length;j++){prob[j]/=sum;agreement+=prob[j]**2;if(prob[j]>0)entropy-=prob[j]*Math.log(prob[j])}
  const result={out,prob,sum,entropy:out.length>1?entropy/Math.log(out.length):0,agreement};
  this._surfacePolicies.set(at,result);return result;
 }
 frame(pixels,r,packets=128,decay=.985){return this.withInput(pixels,()=>super.frame(pixels,r,packets,decay))}
 flow(pixels,decay=.985){
  const f=this.withInput(pixels,()=>super.flow(pixels,decay));
  let lateralFlux=0,downFlux=0;for(const i of this.lateralEdges)lateralFlux+=f.flux[i];for(const i of this.downEdges)downFlux+=f.flux[i];
  return {...f,lateralFlux,downFlux};
 }
 shuffled(seed){
  const weights=this.snapshot(),r=rng(seed);
  for(const group of [Array.from({length:this.coreEdgeCount},(_,i)=>i),this.downEdges,this.lateralEdges])for(let j=group.length-1;j>0;j--){const k=Math.floor(r()*(j+1)),a=group[j],b=group[k];[weights[a],weights[b]]=[weights[b],weights[a]]}
  return new SurfaceMedium(0,weights,{lateral:this.lateral,gated:this.gated,lateralFactor:this.lateralFactor});
 }
 surfaceStats(initial=this){
  let changed=0,delta=0,positive=0,negative=0;
  for(const i of this.lateralEdges){const d=this.weights[i]-initial.weights[i];if(Math.abs(d)>.01)changed++;delta+=Math.abs(d);if(d>0)positive+=d;else negative-=d}
  return {changed,delta,positive,negative};
 }
}
const api={SurfaceMedium,SURFACE_SIDE,LATERAL_FACTOR};
if(typeof module==='object'&&module.exports)module.exports=api;else root.IENSurface=api;
})(typeof globalThis!=='undefined'?globalThis:this);
