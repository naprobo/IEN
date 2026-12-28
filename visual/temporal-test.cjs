const assert=require('node:assert/strict');
const {Medium,pattern}=require('./engine.js');
const {integrateDose,ExposureClock,TemporalInput,TemporalSession}=require('./temporal.js');
const clock=new ExposureClock();
assert.equal(clock.tick(5).dt,0);
assert.equal(clock.tick(5).reason,'duplicate');
assert.equal(clock.tick(4).reason,'out-of-order');
assert(Math.abs(clock.tick(5.2).dt-.2)<1e-9);
assert.equal(clock.tick(20).reason,'gap');
assert.equal(clock.tick(20).dt,0);
assert.deepEqual(integrateDose(0,1,0),{trace:0,written:0});
assert.equal(integrateDose(0,.001,100).written,0);
const one=integrateDose(0,.1,2);let trace=0,written=0;
for(let i=0;i<40;i++){const d=integrateDose(trace,.1,.05);trace=d.trace;written+=d.written}
assert(Math.abs(written-one.written)<1e-12);
assert(integrateDose(trace,0,1).trace<trace);
const input=new TemporalInput(2);
assert.equal(input.encode([0,1]).activity,0);
assert.equal(input.encode([0,1]).pixels[1],.25);
assert(input.encode([1,0]).activity>.9);
input.advance([1,0],10);
assert(input.encode([1,0]).activity<.01);
let reference=null;
const rows=[];
for(const fps of [2,5,10,20]){
 const medium=new Medium(42,null,16),s=new TemporalSession(medium,123),original=medium.snapshot();
 const a=pattern('smile',0,0,16),b=pattern('frown',0,0,16);
 s.advance(a,0,{target:0});assert.deepEqual(medium.snapshot(),original);
 for(let i=0;i<20*fps;i++){const target=Math.floor(i/fps/2)%2;s.advance(target?b:a,1/fps,{target,packets:128})}
 const t=s.snapshot(),weights=medium.snapshot();
 assert.equal(t.ticks,100);assert(Math.abs(t.exposure-20)<1e-8);assert(Math.abs(t.learningTime-20)<1e-8);assert(t.totalChange>0);assert(t.totalWritten>0);
 if(reference)assert.deepEqual(weights,reference);else reference=weights;
 s.advance(b,2,{target:1,enabled:false});assert.deepEqual(medium.snapshot(),weights);assert.equal(s.snapshot().traceMass,0);
 rows.push({fps,seconds:Math.round(t.exposure),ticks:t.ticks,written:+t.totalWritten.toFixed(9),change:+t.totalChange.toFixed(9)});
}
const large=new Medium(42,null,200),session=new TemporalSession(large,123),p=pattern('smile',0,0,200),before=large.snapshot();
session.advance(p,0,{target:0,packets:1024});assert.deepEqual(large.snapshot(),before);
session.advance(p,.4,{target:0,packets:1024,strength:10});assert(session.snapshot().totalChange>0);
console.log(JSON.stringify({checks:'passed',resolution:16,packets:128,seed:42,routingSeed:123,sequence:'smile/frown alternating every 2 seconds, aligned sample times',identicalFinalWeights:true,rows,highResolutionSmoke:'200 x 200 passed'},null,2));
