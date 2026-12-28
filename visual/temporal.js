/* IEN temporal extension: elapsed exposure, local leaky dose, bounded writes. */
(function(root){
'use strict';
const core=typeof module==='object'&&module.exports?require('./engine.js'):root.IEN3;
const {MIN,MAX}=core;
const DEFAULTS=Object.freeze({tau:2,threshold:.018,gain:60,plasticity:.75,backgroundTau:1.5,absoluteFloor:.25,noise:.025,maxGap:.75});
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
// Exact integration of a constant drive with a leaky trace capped at threshold.
// Only excess flux after threshold crossing is committed, not the whole trace.
function integrateDose(previous,rate,dt,tau=DEFAULTS.tau,threshold=DEFAULTS.threshold){
 if(![previous,rate,dt,tau,threshold].every(Number.isFinite)||dt<0||rate<0||tau<=0||threshold<=0)throw Error('Invalid temporal dose');
 const old=clip(previous,0,threshold);
 if(!dt)return {trace:old,written:0};
 const equilibrium=rate*tau;
 const free=old+(equilibrium-old)*(-Math.expm1(-dt/tau));
 if(equilibrium<=threshold||free<=threshold)return {trace:clip(free,0,threshold),written:0};
 const cross=old>=threshold?0:tau*Math.log1p((threshold-old)/(equilibrium-threshold));
 return {trace:threshold,written:Math.max(0,(rate-threshold/tau)*(dt-Math.max(0,cross)))};
}
class ExposureClock{
 constructor(maxGap=DEFAULTS.maxGap){this.maxGap=maxGap;this.previous=null}
 reset(){this.previous=null}
 tick(stamp){
  if(!Number.isFinite(stamp))return {dt:0,reason:'invalid'};
  if(this.previous===null){this.previous=stamp;return {dt:0,reason:'first'}}
  const dt=stamp-this.previous;
  if(dt<=0)return {dt:0,reason:dt===0?'duplicate':'out-of-order'};
  this.previous=stamp;
  return dt>this.maxGap?{dt:0,reason:'gap'}:{dt,reason:'elapsed'};
 }
}
// Local exponential background; current absolute image is never fully discarded.
class TemporalInput{
 constructor(size,options={}){this.size=size;this.options={...DEFAULTS,...options};this.reference=null}
 reset(){this.reference=null}
 advance(pixels,dt){
  if(pixels.length!==this.size||!Number.isFinite(dt)||dt<0)throw Error('Invalid input time');
  if(!this.reference)this.reference=Float32Array.from(pixels);
  if(!dt)return;
  const a=-Math.expm1(-dt/this.options.backgroundTau);
  for(let i=0;i<this.size;i++)this.reference[i]+=(pixels[i]-this.reference[i])*a;
 }
 encode(pixels,enabled=true){
  if(pixels.length!==this.size)throw Error('Invalid image size');
  if(!this.reference)this.reference=Float32Array.from(pixels);
  const out=new Float32Array(this.size),changes=new Float32Array(this.size);let activity=0;
  const {absoluteFloor,noise}=this.options;
  for(let i=0;i<this.size;i++){
   const v=clip(Number(pixels[i])||0,0,1),change=Math.max(0,Math.abs(v-this.reference[i])-noise);
   activity+=change;changes[i]=change;out[i]=enabled?clip(absoluteFloor*v+(1-absoluteFloor)*change,0,1):v;
  }
  return {pixels:out,changes,activity:activity/this.size};
 }
}
class TimeErosion{
 constructor(medium,options={}){this.medium=medium;this.options={...DEFAULTS,...options};this.traces=new Map();this.elapsed=0;this.totalWritten=0;this.totalChange=0;this.traceMass=0}
 clear(){this.traces.clear();this.traceMass=0}
 snapshot(){return {elapsed:this.elapsed,totalWritten:this.totalWritten,totalChange:this.totalChange,traceMass:this.traceMass,activeTraces:this.traces.size}}
 // Use the observed path-visitation fraction per packet, bounded intensity and
 // measured exposure duration. Repeated visits by the same packet count once.
 apply(frame,feedback,dt,{enabled=true,strength=1}={}){
  if(!Number.isFinite(dt)||dt<0)throw Error('Invalid exposure duration');
  if(!dt)return {change:0,changed:0,written:0,...this.snapshot()};
  this.elapsed+=dt;
  if(!enabled){this.clear();return {change:0,changed:0,written:0,...this.snapshot()}}
  const {tau,threshold,gain,plasticity}=this.options;
  const votes=new Map(),paths=frame?.paths||[],intensity=clip(Number(frame?.signal)||0,0,1),factor=paths.length?gain*intensity*clip(Number(strength)||0,0,10)/paths.length:0;
  if(factor)for(const path of paths){
   const f=clip(Number(feedback(path))||0,-1,1);if(!f)continue;
   for(const e of new Set(path.edges))votes.set(e,(votes.get(e)||0)+f);
  }
  let change=0,changed=0,written=0,mass=0;
  // Add newly active edges; previously active edges decay in the absence of drive.
  for(const e of votes.keys())if(!this.traces.has(e))this.traces.set(e,[0,0]);
  for(const [e,old] of this.traces){
   const rate=(votes.get(e)||0)*factor;
   const pos=integrateDose(old[0],Math.max(0,rate),dt,tau,threshold);
   const neg=integrateDose(old[1],Math.max(0,-rate),dt,tau,threshold);
   const net=pos.written-neg.written;
   if(net){
    const w=this.medium.weights[e],limit=net>0?MAX:MIN;
    const next=clip(w+(limit-w)*(-Math.expm1(-plasticity*Math.abs(net))),MIN,MAX);
    const d=Math.abs(next-w);this.medium.weights[e]=next;change+=d;if(d>1e-12)changed++;
   }
   written+=pos.written+neg.written;
   if(pos.trace+neg.trace<1e-9)this.traces.delete(e);
   else{old[0]=pos.trace;old[1]=neg.trace;mass+=pos.trace+neg.trace}
  }
  this.traceMass=mass;this.totalWritten+=written;this.totalChange+=change;
  return {change,changed,written,...this.snapshot()};
 }
}
// Fixed integration cadence decouples stochastic routing work from camera/UI FPS.
// Input is held over each observed interval; at each internal tick use the last
// observed held sample. Sub-tick changes may alias, so report this approximation.
class TemporalSession{
 constructor(medium,seed=42,options={}){
  this.medium=medium;this.options={...DEFAULTS,...options};this.step=options.step??.2;
  if(!Number.isFinite(this.step)||this.step<=0)throw Error('Invalid internal step');
  this.erosion=new TimeErosion(medium,options);this.input=new TemporalInput(medium.resolution**2,options);
  this.random=core.rng(seed);this.remainder=0;this.exposure=0;this.learningTime=0;this.ticks=0;this.lastActivity=0;
 }
 discontinuity(resetInput=false){this.remainder=0;if(resetInput)this.input.reset()}
 advance(pixels,dt,{target=-1,packets=128,filter=true,strength=1,enabled=true}={}){
  if(!Number.isFinite(dt)||dt<0||pixels.length!==this.input.size)throw Error('Invalid exposure');
  if(!dt)return {change:0,written:0,ticks:0};
  this.exposure+=dt;this.remainder+=dt;
  if(!enabled)this.erosion.clear();
  let change=0,written=0,ticks=0;
  while(this.remainder+1e-9>=this.step){
   this.remainder=Math.max(0,this.remainder-this.step);this.ticks++;ticks++;
   const enc=this.input.encode(pixels,filter);this.lastActivity=enc.activity;
   const learning=enabled&&(target===0||target===1);
   // No independent stochastic training samples are generated during freeze.
   const frame=learning?this.medium.frame(enc.pixels,this.random,packets):null;
   const u=this.erosion.apply(frame,p=>p.exit===target?1:p.exit<0?0:-1,this.step,{enabled,strength});
   if(learning)this.learningTime+=this.step;
   this.input.advance(pixels,this.step);change+=u.change;written+=u.written;
  }
  return {change,written,ticks};
 }
 snapshot(){return {exposure:this.exposure,learningTime:this.learningTime,step:this.step,ticks:this.ticks,remainder:this.remainder,...this.erosion.snapshot()}}
}
const api={DEFAULTS,integrateDose,ExposureClock,TemporalInput,TimeErosion,TemporalSession};
if(typeof module==='object'&&module.exports)module.exports=api;else root.IENTime=api;
})(typeof globalThis!=='undefined'?globalThis:this);
