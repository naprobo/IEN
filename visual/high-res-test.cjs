const assert=require('node:assert/strict');
const {Medium,pattern,rng,shuffleMedium,evaluate,N,MIN,MAX}=require('./engine.js');
for(const size of [16,64,100,200]){
 const m=new Medium(42,null,size),r=rng(500),initial=m.snapshot(),input=pattern('smile',0,0,size);
 assert.equal(input.length,size*size);
 const f=m.frame(input,r,512);assert.equal(f.paths.length,512);
 assert.equal(f.counts.reduce((a,b)=>a+b),512);
 assert(f.paths.every(p=>p.edges.length<=48+m.layers.length));
 assert(f.paths.every(p=>p.nodes[0]>=m.inputOffset&&p.nodes[0]<m.inputOffset+size*size));
 assert.deepEqual(initial,m.snapshot());
 let u=m.update(f,()=>1);assert(u.change>0);assert(m.weights.every(v=>v>=MIN&&v<=MAX));
 assert.equal(new Medium(0,m.snapshot(),size).resolution,size);
 assert.equal(shuffleMedium(m,99).snapshot().length,m.weights.length);
}
// Different individual high-resolution pixels enter via distinct trainable edges.
const m=new Medium(42,null,200),a=new Float32Array(40000),b=new Float32Array(40000);
a[20100]=1;b[20101]=1;
const fa=m.frame(a,rng(7),128),fb=m.frame(b,rng(7),128);
assert.notEqual(fa.paths[0].nodes[0],fb.paths[0].nodes[0]);
assert.notEqual(fa.paths[0].edges[0],fb.paths[0].edges[0]);
const base=m.snapshot(),start=performance.now(),r=rng(8);
for(let i=0;i<20;i++){const k=i%2,f=m.frame(pattern(k?'frown':'smile',0,0,200),r,1024);m.update(f,p=>p.exit===k?1:p.exit<0?0:-1)}
const ms=(performance.now()-start)/20;
assert.notDeepEqual(m.snapshot(),base);
const frozen=m.snapshot();const evalResult=evaluate(m,777,['smile','frown'],12,512);assert.deepEqual(m.snapshot(),frozen);
console.log(JSON.stringify({input:200,units:m.out.length,edges:m.edges.length,layers:m.layers.map(l=>l.side),meanFrameMs:ms,smokeEvaluation:evalResult},null,2));
