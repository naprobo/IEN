/* IEN local convergence: conductance contrast controls the flow partition. */
(function(root){
'use strict';
const core=typeof module==='object'&&module.exports?require('./engine.js'):root.IEN3;
const {Medium,MIN,MAX}=core;
const DEFAULT_GAIN=10;
class ConvergentMedium extends Medium {
 constructor(seed=42,weights=null,resolution=16,{gain=DEFAULT_GAIN,adaptive=true}={}){
  super(seed,weights,resolution);this.gain=gain;this.adaptive=adaptive;
 }
 // A node with competing equally conductive channels stays open to exploration.
 // Only a locally distinct channel sharpens the partition. No training counter.
 distribution(at){
  const out=this.out[at];if(!out.length)return {out,prob:[],sum:0,entropy:0,agreement:0};
  let top=0,second=0;
  for(const e of out){const w=this.weights[e];if(w>top){second=top;top=w}else if(w>second)second=w}
  const power=this.adaptive?1+this.gain*(top-second)/(MAX-MIN):1;
  let sum=0;const prob=out.map(e=>{const v=Math.pow(this.weights[e]/top,power);sum+=v;return v});
  let entropy=0,agreement=0;for(let i=0;i<prob.length;i++){prob[i]/=sum;agreement+=prob[i]**2;if(prob[i]>0)entropy-=prob[i]*Math.log(prob[i])}
  return {out,prob,sum,entropy:prob.length>1?entropy/Math.log(prob.length):0,agreement};
 }
 route(start,r,decay=.985){
  if(!this.adaptive)return super.route(start,r,decay);
  let at=start,edges=[],nodes=[at];
  for(let i=0;i<48+this.layers.length;i++){
   if(!this.out[at].length||r()>decay)return {edges,nodes,exit:-1};
   const {out,prob}=this.distribution(at);let p=r(),selected=out[out.length-1];
   for(let j=0;j<out.length;j++){p-=prob[j];if(p<0){selected=out[j];break}}
   edges.push(selected);const edge=this.edges[selected];
   if(edge.exit!==-1)return {edges,nodes,exit:edge.exit};
   at=edge.to;nodes.push(at);
  }return {edges,nodes,exit:-1};
 }
 // Deterministic expected mass flow of exactly the same routing policy.
 // Finite hop horizon, including loss/closed nodes; mass never doubles.
 // No cache, random seed, synthetic path or previous frame is needed.
 flow(pixels,decay=.985){
  if(pixels.length!==this.resolution**2)throw Error('Input resolution mismatch');
  let total=0;const active=new Map();
  for(let i=0;i<pixels.length;i++){const p=Math.max(0,Math.min(1,Number(pixels[i])||0));if(p){active.set(this.inputOffset+i,p);total+=p}}
  let frontier=active;
  if(total)for(const [i,p] of frontier)frontier.set(i,p/total);
  const flux=new Float64Array(this.edges.length),counts=[0,0,0],policies=new Map();
  let length=0,entropy=0,agreement=0,branchMass=0;
  for(let t=0;t<48+this.layers.length&&frontier.size;t++){
   const next=new Map();
   for(const [at,mass] of frontier){
    if(!this.out[at].length){counts[0]+=mass;continue}
    const passing=mass*decay;counts[0]+=mass-passing;
    let d=policies.get(at);if(!d){d=this.distribution(at);policies.set(at,d)}
    if(d.out.length>1){entropy+=passing*d.entropy;agreement+=passing*d.agreement;branchMass+=passing}
    for(let j=0;j<d.out.length;j++){
     const e=d.out[j],amount=passing*d.prob[j];if(!amount)continue;
     flux[e]+=amount;length+=amount;const edge=this.edges[e];
     if(edge.exit>=0)counts[edge.exit+1]+=amount;else next.set(edge.to,(next.get(edge.to)||0)+amount);
    }
   }
   frontier=next;
  }
  for(const mass of frontier.values())counts[0]+=mass;
  return {flux,counts,output:Math.abs(counts[1]-counts[2])<1e-12?-1:counts[1]>counts[2]?0:1,meanLength:length,entropy:branchMass?entropy/branchMass:0,agreement:branchMass?agreement/branchMass:0,signal:total/pixels.length};
 }
}
function overlap(a,b){
 let lo=0,hi=0;for(let i=0;i<a.length;i++){lo+=Math.min(a[i],b[i]);hi+=Math.max(a[i],b[i])}return hi?lo/hi:1;
}
const api={ConvergentMedium,DEFAULT_GAIN,overlap};
if(typeof module==='object'&&module.exports)module.exports=api;else root.IENConvergence=api;
})(typeof globalThis!=='undefined'?globalThis:this);
