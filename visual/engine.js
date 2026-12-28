/* IEN-3D: local stochastic propagation, bounded plasticity, no classifier. */
(function(root){
'use strict';
const N=16, MIN=.08, MAX=4, V=N*N*N;
const id=(x,y,z)=>(y*N+z)*N+x;
const coords=i=>[i%N,Math.floor(i/(N*N)),Math.floor(i/N)%N];
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296}}
class Medium{
 constructor(seed=42,weights=null,resolution=N){
  if(![16,64,100,200].includes(resolution))throw Error("Unsupported input resolution");
  this.resolution=resolution;this.inputOffset=0;this.layers=[];
  this.edges=[]; this.out=Array.from({length:V},()=>[]);
  const r=rng(seed),add=(from,to,exit=-1)=>{this.out[from].push(this.edges.length);this.edges.push({from,to,exit})};
  for(let y=0;y<N;y++)for(let z=0;z<N;z++)for(let x=0;x<N;x++){
   const i=id(x,y,z);
   if(z===0)add(i,-1,0); if(z===N-1)add(i,-1,1);
   if(y===N-1)continue;
   add(i,id(x,y+1,z));
   for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]])if(x+dx>=0&&x+dx<N&&z+dz>=0&&z+dz<N)add(i,id(x+dx,y,z+dz));
  }
  this.coreEdgeCount=this.edges.length;
  // Each fine pixel has its own trainable local channels. No image averaging.
  // The layers narrow progressively into the original 16³ core.
  if(resolution>N){
   let sizes=[];for(let side=resolution;side>N;side=Math.ceil(side/2))sizes.push(side);
   let offset=V;this.layers=sizes.map((side,i)=>{const layer={side,offset,depth:i-sizes.length};offset+=side*side;return layer});
   this.inputOffset=this.layers[0].offset;
   for(let i=0;i<offset-V;i++)this.out.push([]);
   for(let i=0;i<this.layers.length;i++){
    const layer=this.layers[i],next=this.layers[i+1]||{side:N,offset:0};
    for(let z=0;z<layer.side;z++)for(let x=0;x<layer.side;x++){
     const cx=(x+.5)*next.side/layer.side-.5,cz=(z+.5)*next.side/layer.side-.5;
     const near=(p)=>[...new Set([Math.floor(p),Math.ceil(p)].map(n=>Math.max(0,Math.min(next.side-1,n))))];
     for(const nz of near(cz))for(const nx of near(cx))add(layer.offset+z*layer.side+x,next.offset+nz*next.side+nx);
    }
   }
  }
  this.weights=weights?Float64Array.from(weights):Float64Array.from(this.edges,()=>.85+.3*r());
  if(this.weights.length!==this.edges.length||this.weights.some(w=>!Number.isFinite(w)||w<MIN||w>MAX))throw Error('Invalid structure');
 }
 position(i){
  if(i<V)return coords(i);
  const layer=this.layers.find(l=>i>=l.offset&&i<l.offset+l.side*l.side);
  if(!layer)throw Error('Invalid node');
  const local=i-layer.offset;
  return [((local%layer.side)+.5)*N/layer.side-.5,layer.depth,(Math.floor(local/layer.side)+.5)*N/layer.side-.5];
 }
 snapshot(){return Array.from(this.weights)}
 route(start,r,decay=.985){
  let at=start,edges=[],nodes=[at];
  for(let i=0;i<48+this.layers.length;i++){
   const out=this.out[at];if(!out.length||r()>decay)return {edges,nodes,exit:-1};
   let sum=0;for(const e of out)sum+=this.weights[e];let p=r()*sum,selected=out[out.length-1];
   for(const e of out){p-=this.weights[e];if(p<0){selected=e;break}}
   edges.push(selected);const edge=this.edges[selected];
   if(edge.exit!==-1)return {edges,nodes,exit:edge.exit};
   at=edge.to;nodes.push(at);
  }
  return {edges,nodes,exit:-1};
 }
 frame(pixels,r,packets=128,decay=.985){
  if(pixels.length!==this.resolution*this.resolution)throw Error('Input resolution mismatch');
  let total=0;const cum=Array.from(pixels,p=>total+=Math.max(0,Math.min(1,Number(p)||0)));
  const counts=[0,0,0],paths=[];let length=0;
  if(total>0)for(let n=0;n<packets;n++){
   const q=r()*total;let lo=0,hi=cum.length-1;while(lo<hi){const m=(lo+hi)>>1;if(cum[m]>q)hi=m;else lo=m+1}
   const path=this.route(this.inputOffset+lo,r,decay);paths.push(path);counts[path.exit+1]++;length+=path.edges.length;
  }
  const output=counts[1]===counts[2]?-1:counts[1]>counts[2]?0:1;
  return {paths,counts,output,meanLength:paths.length?length/paths.length:0,signal:total/(this.resolution*this.resolution)};
 }
 // External feedback can label individual outcomes or reinforce observed response only.
 // Aggregate active-edge visits; saturating local changes, no global path planner.
 update(frame,feedback,mode='value'){
  if(mode==='fixed')return {change:0,changed:0};
  const votes=new Map();
  for(const p of frame.paths){
   const f=mode==='flow'?1:Number(feedback(p))||0;if(!f)continue;
   for(const e of p.edges)votes.set(e,(votes.get(e)||0)+f);
  }
  let change=0,changed=0;
  for(const [e,v] of votes){
   if(!v)continue;
   const old=this.weights[e],rate=Math.min(.25,.035*Math.abs(v));
   const next=v>0?old+rate*(MAX-old):old-rate*(old-MIN);
   this.weights[e]=Math.max(MIN,Math.min(MAX,next));
   const d=Math.abs(this.weights[e]-old);change+=d;if(d>1e-9)changed++;
  }
  return {change,changed};
 }
}
function pattern(kind,shiftX=0,shiftZ=0,resolution=N){
 const v=new Float32Array(resolution*resolution);
 for(let z=0;z<resolution;z++)for(let x=0;x<resolution;x++){
  const xx=(x+.5)*N/resolution-8-shiftX,zz=(z+.5)*N/resolution-8-shiftZ;
  if(kind==='barA')v[z*resolution+x]=Math.abs(zz+3.5)<=1.5&&Math.abs(xx)<=5.5?1:0;
  else if(kind==='barB')v[z*resolution+x]=Math.abs(zz-3.5)<=1.5&&Math.abs(xx)<=5.5?1:0;
  else if(kind==='circle')v[z*resolution+x]=Math.abs(Math.hypot(xx,zz)-4)<.9?1:0;
  else if(kind==='triangle')v[z*resolution+x]=zz>=-5&&zz<=5&& (Math.abs(zz-5)<.8||Math.abs(Math.abs(xx)-(zz+5)*.55)<.8)?1:0;
  else if(kind==='smile'||kind==='frown'){
   const rim=Math.abs(Math.hypot(xx,zz)-6.4)<.38;
   const eyes=Math.min(Math.hypot(xx-2.2,zz+2),Math.hypot(xx+2.2,zz+2))<.65;
   const mouth=Math.abs(xx)<3.0&&Math.abs(zz-(kind==='smile'?3.7-.26*xx*xx:1.1+.26*xx*xx))<.45;
   v[z*resolution+x]=rim||eyes||mouth?1:0;
  }
 }
 return v;
}
function shuffle(weights,seed){const w=[...weights],r=rng(seed);for(let i=w.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[w[i],w[j]]=[w[j],w[i]]}return w}
function evaluate(m,seed,kind=['barA','barB'],frames=60,packets=128){
 const r=rng(seed);let correct=0,none=0,length=0,by=[0,0],total=[0,0],escape=0,correctPackets=0,all=0;
 for(let i=0;i<frames;i++){const k=i%2;const f=m.frame(pattern(kind[k],0,0,m.resolution),r,packets);total[k]++;if(f.output===k){correct++;by[k]++}if(f.output<0)none++;length+=f.meanLength;escape+=f.counts[1]+f.counts[2];correctPackets+=f.counts[k+1];all+=f.paths.length}
 return {accuracy:correct/frames,abstain:none/frames,by:by.map((x,i)=>x/total[i]),length:length/frames,escape:escape/all,packetAccuracy:correctPackets/all,frames};
}
function shuffleMedium(m,seed){
 if(m.resolution===N)return new Medium(0,shuffle(m.weights,seed),N);
 const weights=m.snapshot(),r=rng(seed),groups=new Map();
 for(let i=0;i<m.edges.length;i++){const e=m.edges[i],layer=e.from<V?-1:m.layers.findIndex(l=>e.from>=l.offset&&e.from<l.offset+l.side*l.side);if(!groups.has(layer))groups.set(layer,[]);groups.get(layer).push(i)}
 for(const group of groups.values())for(let i=group.length-1;i>0;i--){const j=Math.floor(r()*(i+1)),a=group[i],b=group[j];[weights[a],weights[b]]=[weights[b],weights[a]]}
 return new Medium(0,weights,m.resolution)
}
const api={N,MIN,MAX,id,coords,rng,Medium,pattern,shuffle,shuffleMedium,evaluate};
if(typeof module==='object'&&module.exports)module.exports=api;else root.IEN3=api;
})(typeof globalThis!=='undefined'?globalThis:this);
