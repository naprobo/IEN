const assert=require('node:assert/strict');
const {Medium,MAX,MIN,rng,pattern}=require('./engine.js');
const {TemporalSession}=require('./temporal.js');
const {ConvergentMedium,overlap}=require('./convergence.js');
const m=new ConvergentMedium(42,null,16),site=16*16+8*16+8,edges=m.out[site];
assert(edges.length>2);
for(const e of edges)m.weights[e]=MAX;
assert(Math.abs(m.distribution(site).entropy-1)<1e-12,'equal strong channels still compete');
m.weights[edges[0]]=MAX;
for(const e of edges.slice(1))m.weights[e]=1;
const d=m.distribution(site);assert(d.prob[0]>.99);assert(d.entropy<.05);
m.weights[edges[0]]=MIN;assert(m.distribution(site).prob[0]<.05,'a blocked channel loses dominance');
const p=pattern('circle'),initial=m.snapshot(),a=m.flow(p),b=m.flow(p);
assert.deepEqual(a.flux,b.flux);assert.equal(overlap(a.flux,b.flux),1);
assert(Math.abs(a.counts.reduce((x,y)=>x+y,0)-1)<1e-10);assert.deepEqual(m.snapshot(),initial);
const empty=m.flow(new Float32Array(256));assert.deepEqual(empty.counts,[0,0,0]);assert.equal(empty.output,-1);
const old=new Medium(42,null,16),legacy=new ConvergentMedium(42,null,16,{adaptive:false});
assert.deepEqual(legacy.frame(p,rng(123),128),old.frame(p,rng(123),128));
const actual=m.frame(p,rng(412),30000);
for(let j=0;j<3;j++)assert(Math.abs(actual.counts[j]/30000-a.counts[j])<.02,'sampled and expected output agree');
function metric(m,p,target){const f=m.flow(p);return {entropy:f.entropy,agreement:f.agreement,correctMass:f.counts[target+1],wrongMass:f.counts[2-target],unrouted:f.counts[0]}}
const avg=(list,key)=>+(list.reduce((sum,r)=>sum+r[key],0)/list.length).toFixed(6);
const groups=[],seeds=[42,43,44],kinds=['circle','triangle'],ps=kinds.map(x=>pattern(x));
for(const adaptive of [false,true])for(const regime of ['single','alternating']){
 const before=[],after=[],details=[];
 for(const seed of seeds){
  for(const k of regime==='single'?[0,1]:[null]){
   const med=new ConvergentMedium(seed,null,16,{adaptive}),session=new TemporalSession(med,seed+73000);
   const ids=k===null?[0,1]:[k];
   const first=ids.map(i=>metric(med,ps[i],i));before.push(...first);
   const seconds=k===null?200:100;
   for(let i=0;i<seconds*5;i++){const target=k===null?Math.floor(i/10)%2:k;session.advance(ps[target],.2,{target,packets:128,strength:3})}
   const final=ids.map(i=>metric(med,ps[i],i));after.push(...final);
   details.push({seed,kind:k===null?'both':kinds[k],seconds,before:first,after:final});
  }
 }
 const summary=Object.fromEntries(['entropy','agreement','correctMass','wrongMass','unrouted'].map(key=>[key,{before:avg(before,key),after:avg(after,key)}]));
 groups.push({adaptive,regime,summary,details});
}
const single=groups.find(g=>g.adaptive&&g.regime==='single');const control=groups.find(g=>!g.adaptive&&g.regime==='single');
assert(single.summary.entropy.after<single.summary.entropy.before-.15);
assert(single.summary.entropy.after<control.summary.entropy.after-.15);
assert(single.summary.correctMass.after>control.summary.correctMass.after);
const large=new ConvergentMedium(42,null,200);const hf=large.flow(pattern('triangle',0,0,200));assert(Math.abs(hf.counts.reduce((x,y)=>x+y,0)-1)<1e-9);
const highSession=new TemporalSession(large,123);highSession.advance(pattern('triangle',0,0,200),.4,{target:1,packets:1024,strength:10});assert(highSession.snapshot().totalChange>0);
console.log(JSON.stringify({checks:'passed',inputs:'static unshifted circle and triangle; frozen raw image expectation',resolution:16,packets:128,feedbackStrength:3,step:.2,seeds,groups,highResolutionSmoke:'passed'},null,2));
