const assert=require('node:assert/strict');
const {Medium,rng,train,evaluate,shuffle,W,H}=require('./engine.js');
const stats=[];
for(let seed=1;seed<=32;seed++){
 const m=new Medium(seed),initial=m.snapshot(),swap=!!(seed%2),testSeed=10000+seed;
 const before=evaluate(m,testSeed,swap).accuracy;
 assert.equal(JSON.stringify(initial),JSON.stringify(m.snapshot()),'read-only evaluation');
 train(m,1200,rng(seed+3000),swap);
 const learned=m.snapshot();assert(learned.every(x=>x>=.08&&x<=4));
 assert.notDeepEqual(learned,initial);
 const restored=new Medium(0,learned), after=evaluate(restored,testSeed,swap).accuracy;
 assert.deepEqual(evaluate(restored,testSeed,swap),evaluate(m,testSeed,swap));
 const scrambled=evaluate(new Medium(0,shuffle(learned,seed+9000)),testSeed,swap).accuracy;
 const reverted=evaluate(new Medium(0,initial),testSeed,swap).accuracy;
 assert.equal(reverted,before);
 const flux=new Medium(0,initial);train(flux,1200,rng(seed+3000),swap,'flow');
 stats.push({seed,before,after,scrambled,flow:evaluate(flux,testSeed,swap).accuracy});
}
const avg=k=>stats.reduce((s,x)=>s+x[k],0)/stats.length;
console.log(JSON.stringify({seeds:stats.length,stepsPerSeed:1200,probesPerCondition:400,mean:{before:avg('before'),after:avg('after'),scrambled:avg('scrambled'),flow:avg('flow')},perSeed:stats},null,2));
