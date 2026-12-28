const assert=require('node:assert/strict');
const {rng,pattern}=require('./engine');
const {ConvergentMedium}=require('./convergence');
const {TemporalSession}=require('./temporal');
const {SurfaceMedium,LATERAL_FACTOR}=require('./surface');
const m=new SurfaceMedium(42),control=new SurfaceMedium(42,null,{lateral:false}),core=new ConvergentMedium(42,null,16);
assert.equal(m.out.length,4352);assert.equal(m.lateralEdges.length,1860);assert.equal(m.downEdges.length,256);
assert.deepEqual(m.snapshot().slice(0,m.coreEdgeCount),core.snapshot());assert.deepEqual(m.snapshot(),control.snapshot());
const pixels=new Float32Array(256),idx=8*16+8,adj=idx+1;pixels[idx]=1;
let f=m.flow(pixels);assert.equal(f.lateralFlux,0);assert(Math.abs(f.downFlux-.985)<1e-12);
pixels[adj]=1;f=m.flow(pixels);assert(f.lateralFlux>0);assert(Math.abs(f.counts.reduce((a,b)=>a+b,0)-1)<1e-10);
const b=m.flow(pixels);assert.deepEqual(f.flux,b.flux);assert.equal(control.flow(pixels).lateralFlux,0);
for(const i of m.lateralEdges){const e=m.edges[i],a=e.from-m.inputOffset,b=e.to-m.inputOffset;if(!pixels[a]||!pixels[b])assert.equal(f.flux[i],0)}
assert.equal(m.flow(new Float32Array(256)).signal,0);
const actual=m.frame(pixels,rng(222),30000);for(let i=0;i<3;i++)assert(Math.abs(actual.counts[i]/30000-f.counts[i])<.025);
const shuffled=m.shuffled(123);assert.equal(shuffled.lateralEdges.length,m.lateralEdges.length);assert.equal(shuffled.weights.length,m.weights.length);
const original=m.snapshot(),s=new TemporalSession(m,123);s.advance(pixels,0,{target:0});assert.deepEqual(m.snapshot(),original);
s.advance(pixels,.4,{target:0,enabled:false});assert.deepEqual(m.snapshot(),original);
const seeds=[42,43,44],p=[pattern('circle'),pattern('triangle')],modes=['core','vertical','gated','ungated'];
function metrics(m,p,target){
 const f=m.flow(p);
 return {correctMass:f.counts[target+1],wrongMass:f.counts[2-target],margin:f.counts[target+1]-f.counts[2-target],unrouted:f.counts[0],entropy:f.entropy,agreement:f.agreement,lateralFlux:f.lateralFlux??0,downFlux:f.downFlux??0,correctOutput:f.output===target?1:0};
}
function average(rows){return Object.fromEntries(Object.keys(rows[0]).map(k=>[k,+(rows.reduce((sum,r)=>sum+r[k],0)/rows.length).toFixed(6)]))}
const groups=[];
for(const mode of modes){
 const details=[],before=[],after=[],shifted=[];
 for(const seed of seeds){
  const config={lateral:mode!=='vertical',gated:mode!=='ungated'};
  const m=mode==='core'?new ConvergentMedium(seed,null,16):new SurfaceMedium(seed,null,config),init=mode==='core'?null:new SurfaceMedium(seed,null,config),s=new TemporalSession(m,seed+73000);
  const first=p.map((x,i)=>metrics(m,x,i));before.push(...first);
  for(let i=0;i<1000;i++){const target=Math.floor(i/10)%2;s.advance(p[target],.2,{target,packets:128,strength:3})}
  const final=p.map((x,i)=>metrics(m,x,i));after.push(...final);
  const shiftedFinal=[];for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])for(let k=0;k<2;k++)shiftedFinal.push(metrics(m,pattern(k?'triangle':'circle',dx,dz),k));
  shifted.push(...shiftedFinal);
  const stats=init?m.surfaceStats(init):null;
  if(mode==='vertical')assert.equal(stats.delta,0);
  if(mode==='gated')assert(stats.changed>0);
  details.push({seed,before:first,after:final,surface:stats,shifted:average(shiftedFinal)});
 }
 groups.push({mode,before:average(before),after:average(after),shifted:average(shifted),details});
 console.error('completed',mode);
}
let fpsReference=null;for(const fps of [2,5,20]){
 const m=new SurfaceMedium(42),s=new TemporalSession(m,123);
 for(let i=0;i<20*fps;i++){let target=Math.floor(i/fps/2)%2;s.advance(p[target],1/fps,{target,packets:128})}
 assert.equal(s.ticks,100);if(fpsReference)assert.deepEqual(m.snapshot(),fpsReference);fpsReference=m.snapshot();
}
console.log(JSON.stringify({checks:'passed',resolution:16,step:.2,seconds:200,packets:128,strength:3,lateralFactor:LATERAL_FACTOR,seeds,sequence:'circle A / triangle B, alternating every 2 seconds; evaluation on frozen unfiltered images; shifts +/-1 pixel not trained',fpsInvariant:[2,5,20],groups},null,2));
