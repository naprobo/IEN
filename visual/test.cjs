const assert=require('node:assert/strict');
const {N,MIN,MAX,Medium,rng,pattern,shuffle,evaluate,coords}=require('./engine.js');
const seed=42,m=new Medium(seed),r=rng(900),initial=m.snapshot();
assert.equal(m.out.length,4096);
const blank=m.frame(new Float32Array(N*N),r);assert.deepEqual(blank.counts,[0,0,0]);assert.equal(blank.output,-1);
const f=m.frame(pattern('barA'),r);assert.equal(f.counts.reduce((a,b)=>a+b),128);assert(f.paths.every(p=>p.edges.length<=48));
for(const p of f.paths)for(const i of p.edges){const e=m.edges[i],a=coords(e.from);if(e.exit===-1){const b=coords(e.to);assert.equal(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])+Math.abs(a[2]-b[2]),1);assert(b[1]>=a[1])}else assert.equal(a[2],e.exit===0?0:N-1)}
m.update(f,()=>0);assert.deepEqual(m.snapshot(),initial);
m.update(f,()=>1,'fixed');assert.deepEqual(m.snapshot(),initial);
const fixed=m.frame(pattern('barA'),rng(190));const first=m.update(fixed,()=>1).change;
let lastChange=first;for(let i=0;i<120;i++)lastChange=m.update(fixed,()=>1).change;
assert(lastChange<first/100);assert(m.weights.every(w=>w>=MIN&&w<=MAX));
assert(m.update(fixed,()=>-1).change>0);
const snapshot=m.snapshot(),frozen=evaluate(m,555);assert.deepEqual(m.snapshot(),snapshot);
assert.deepEqual(evaluate(new Medium(0,snapshot),555),frozen);
const results=[];
for(const names of [['barA','barB'],['circle','triangle']]){
 for(let s=1;s<=12;s++){
  const medium=new Medium(s),base=medium.snapshot(),trainR=rng(s+3000),flowR=rng(s+3000),flow=new Medium(0,base),ks=s%2?[...names].reverse():names;
  const before=evaluate(medium,s+10000,ks,120);
  let early=0,late=0;
  for(let i=0;i<400;i++){const k=i%2,p=pattern(ks[k]),f=medium.frame(p,trainR);const u=medium.update(f,q=>q.exit===k?1:q.exit<0?0:-1);flow.update(flow.frame(p,flowR),()=>0,'flow');if(i<50)early+=u.change/50;if(i>=350)late+=u.change/50}
  const after=evaluate(medium,s+10000,ks,120),scrambled=evaluate(new Medium(0,shuffle(medium.snapshot(),s+9000)),s+10000,ks,120),flowResult=evaluate(flow,s+10000,ks,120);
  assert(medium.weights.every(w=>w>=MIN&&w<=MAX));
  results.push({stimuli:names,seed:s,swapped:!!(s%2),before,after,scrambled,flow:flowResult,early,late});
 }
}
const mean=(rows,condition,key)=>rows.reduce((sum,r)=>sum+r[condition][key],0)/rows.length;
const summary=[['barA','barB'],['circle','triangle']].map(stimuli=>{const rows=results.filter(r=>r.stimuli[0]===stimuli[0]);return{stimuli,means:Object.fromEntries(['before','after','scrambled','flow'].map(c=>[c,Object.fromEntries(['accuracy','packetAccuracy','escape','length'].map(k=>[k,mean(rows,c,k)]))])),first50Change:rows.reduce((s,r)=>s+r.early,0)/rows.length,last50Change:rows.reduce((s,r)=>s+r.late,0)/rows.length}});
console.log(JSON.stringify({seedsPerStimulus:12,trainingFrames:400,packets:128,heldOutFrames:120,summary,results},null,2));
