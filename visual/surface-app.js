'use strict';
const {N,MIN,MAX,Medium,coords,id,rng,pattern,shuffleMedium,evaluate}=IEN3,$=id=>document.getElementById(id);
const {TemporalSession,ExposureClock}=IENTime;
const {ConvergentMedium,DEFAULT_GAIN}=IENConvergence;
const {SurfaceMedium,LATERAL_FACTOR}=IENSurface;
let timeSession,clock=new ExposureClock(),pending=null,lastDt=0,lastActivity=0,lastWritten=0,clockReason='first';
let initial,medium,random,seed,frames=0,last=null,lastFeedback=false,lastChange=0,timer=null,stream=null,camEpoch=0,history=[],sourcePixels=new Float32Array(200*200),batching=false;
const pct=n=>(100*n).toFixed(1)+'%', status=s=>$('status').textContent=s;
const resolution=()=>Number($('resolution').value)||200, packets=()=>Number($('packets').value)||1024;
const surfaceMode=()=>['surface','surface-vertical'].includes($('learnMode').value);
const convergenceMode=()=>surfaceMode()||$('learnMode').value==='converge',timeMode=()=>convergenceMode()||$('learnMode').value==='time',fps=()=>Number($('fps').value)||5;
const timeOptions=target=>({target,packets:packets(),filter:$('timeFilter').checked,strength:Number($('strength').value)||1,enabled:target>=0});
function kinds(){return $('sourceMode').value==='faces'?['smile','frown']:$('sourceMode').value==='shapes'?['circle','triangle']:['barA','barB']}
function stop(){if(timer!==null){clearInterval(timer);timer=null}clock.reset();pending=null;if(timeSession)timeSession.discontinuity();$('run').textContent='连续运行'}
function closeCamera(){camEpoch++;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}$('video').srcObject=null;$('camera').textContent='启用摄像头'}
function reset(){stop();seed=Math.max(1,Math.min(999999,Math.floor(Number($('seed').value)||42)));$('seed').value=seed;const R=resolution();const surface=surfaceMode(),opts={lateral:$('learnMode').value==='surface'};initial=surface?new SurfaceMedium(seed,null,opts):new ConvergentMedium(seed,null,R,{adaptive:convergenceMode()});medium=surface?new SurfaceMedium(0,initial.snapshot(),opts):new ConvergentMedium(0,initial.snapshot(),R,{adaptive:convergenceMode()});timeSession=new TemporalSession(medium,seed+73000);lastDt=lastActivity=lastWritten=0;clockReason='first';$('activity').width=$('activity').height=R;$('pixels').width=$('pixels').height=R;$('pixelTitle').textContent=R+' × '+R+' 灰度';$('structureTitle').textContent='三维介质 · '+R+' × '+R+' 输入';$('structureDescription').textContent=[...medium.layers.map(l=>l.side+'²'),'16³ 核心'].join(' → ')+' · '+medium.out.length.toLocaleString()+' 单元 / '+medium.edges.length.toLocaleString()+' 候选通道';random=rng(seed+3000);frames=0;last=null;lastFeedback=false;lastChange=0;history=[];drawActivity({changes:new Float32Array(R*R)});$('results').dataset.measured='no';$('results').dataset.stale='no';$('evalStatus').textContent='';$('feedback').textContent='未反馈';$('results').innerHTML='<tr><td colspan="5" style="text-align:center;color:var(--muted)">尚未评估</td></tr>';preview();render();status('介质已初始化，选择输入并处理一帧。')}
function synthetic(atTime=timeSession?.exposure||0){const pick=$('pattern').value;if(pick==='blank')return {pixels:new Float32Array(resolution()**2),target:-1};const k=pick==='alternate'?(timeMode()?Math.floor((atTime+1e-9)/2)%2:frames%2):Number(pick);let p=pattern(kinds()[k],0,0,resolution());if($('invert').checked)p=Float32Array.from(p,x=>1-x);return {pixels:p,target:k^Number($('mapping').value)}}
function readInput(){
 if($('sourceMode').value!=='camera')return synthetic();
 const v=$('video');if(!stream||v.readyState<2||!v.videoWidth)return null;
 const canvas=$('source'),ctx=canvas.getContext('2d');const size=Math.min(v.videoWidth,v.videoHeight),sx=(v.videoWidth-size)/2,sy=(v.videoHeight-size)/2;
 ctx.drawImage(v,sx,sy,size,size,0,0,canvas.width,canvas.height);
 const small=$('pixels').getContext('2d',{willReadFrequently:true});const R=resolution();small.drawImage(v,sx,sy,size,size,0,0,R,R);
 const data=small.getImageData(0,0,R,R).data,p=new Float32Array(R*R);
 for(let i=0;i<p.length;i++){const b=(.2126*data[i*4]+.7152*data[i*4+1]+.0722*data[i*4+2])/255;p[i]=$('invert').checked?1-b:b}
 return {pixels:p,target:-1,stamp:v.currentTime};
}
function drawPixels(p){sourcePixels=p;const ctx=$('pixels').getContext('2d'),image=ctx.createImageData(resolution(),resolution());for(let i=0;i<p.length;i++){const x=Math.round(p[i]*255),j=i*4;image.data[j]=image.data[j+1]=image.data[j+2]=x;image.data[j+3]=255}ctx.putImageData(image,0,0);if($('sourceMode').value!=='camera'){const c=$('source').getContext('2d');c.imageSmoothingEnabled=false;c.drawImage($('pixels'),0,0,$('source').width,$('source').height)}}
function preview(){const input=readInput();if(input)drawPixels(input.pixels);else{const c=$('source').getContext('2d');c.fillStyle='#10191e';c.fillRect(0,0,$('source').width,$('source').height);drawPixels(new Float32Array(resolution()**2))}}
function drawActivity(enc){
 const R=resolution(),ctx=$('activity').getContext('2d'),image=ctx.createImageData(R,R);
 for(let i=0;i<enc.changes.length;i++){const v=Math.round(enc.changes[i]*255),j=i*4;image.data[j]=v;image.data[j+1]=Math.round(v*.72);image.data[j+2]=Math.round(v*.2);image.data[j+3]=255}
 ctx.putImageData(image,0,0);
}
function targetFor(input){const fb=$('feedbackMode').value;return fb==='A'?0:fb==='B'?1:fb==='auto'?input.target:-1}
function doFrame(renderNow=true,simDt=0,live=false,simTime=null){
 let input=simTime!==null?synthetic(simTime):readInput();if(!input){stop();status('请先开启摄像头并等待视频准备。');return false}
 const mode=$('learnMode').value,fb=$('feedbackMode').value;
 lastDt=lastWritten=lastChange=0;
 let message='冻结观察',encoded=null,target=targetFor(input);
 if(timeMode()){
  if(live){
   const stamp=$('sourceMode').value==='camera'?input.stamp:performance.now()/1000;
   const tick=clock.tick(stamp);clockReason=tick.reason;lastDt=tick.dt;
   if(tick.reason==='duplicate'||tick.reason==='out-of-order')return true;
   if(tick.reason==='gap'){timeSession.discontinuity(true);timeSession.erosion.clear();pending=null}
   if(pending&&lastDt>0){
    const u=timeSession.advance(pending.pixels,lastDt,pending.options);
    lastChange=u.change;lastWritten=u.written;
   }
   if($('sourceMode').value!=='camera'){input=synthetic();target=targetFor(input)}
   pending={pixels:input.pixels,options:timeOptions(target)};
  }else if(simDt>0){
   lastDt=simDt;clockReason='simulation';const u=timeSession.advance(input.pixels,simDt,timeOptions(target));lastChange=u.change;lastWritten=u.written;
  }else clockReason='probe';
  encoded=timeSession.input.encode(input.pixels,$('timeFilter').checked);lastActivity=encoded.activity;
  message=target<0?'冻结观察':lastDt===0?'仅观察 · 未累计时间':lastWritten>0?'累计剂量 · 已写入':'累计剂量 · 等待越阈';
 }
 // Adaptive training uses stochastic paths; display measures the deterministic
 // expected mass under that same policy. Skip expensive intermediate batch displays.
 const f=convergenceMode()?(renderNow?medium.flow(encoded.pixels):null):medium.frame(encoded?encoded.pixels:input.pixels,random,packets());
 if(f)last=f;frames++;lastFeedback=timeMode()||target>=0;
 if(!timeMode()&&target>=0){
  const u=medium.update(f,p=>p.exit===target?1:p.exit<0?0:-1,mode);lastChange=u.change;message=mode==='fixed'?'结构锁定':mode==='flow'?'流量强化':'目标 '+(target?'B':'A')+' · 已反馈';
 }
 history.push({frame:frames,source:$('sourceMode').value,mode,feedbackMode:fb,output:f?.output??null,counts:f?.counts??null,outputUnit:convergenceMode()?'fraction':'packets',length:f?.meanLength??null,localEntropy:f?.entropy??null,branchAgreement:f?.agreement??null,surface:surfaceMode()&&f?{lateralFlux:f.lateralFlux,downFlux:f.downFlux,...medium.surfaceStats(initial)}:null,change:lastChange,target,dt:lastDt,activity:lastActivity,written:lastWritten,time:timeSession.snapshot()});
 if(lastChange>0&&$('results').dataset.measured==='yes'&&$('results').dataset.stale!=='yes'){ $('results').dataset.stale='yes'; $('evalStatus').textContent='介质已变化，请重新评估。'; }
 if(renderNow){drawPixels(input.pixels);if(encoded)drawActivity(encoded);$('feedback').textContent=message;render()}
 return true;
}
function manual(sign){
 stop();if(timeMode()){status('时间模式需要持续呈现并指定目标出口，单帧反馈不产生侵蚀。');return}if(!last||last.output<0){status('最近一帧没有可反馈的 A/B 输出。');return}
 if(lastFeedback){status('此帧已反馈，请先处理新的一帧。');return}
 if($('learnMode').value!=='value'){status('人工正负反馈请切换到反馈侵蚀机制。');return}
 const u=medium.update(last,p=>p.exit===last.output?sign:0);lastChange=u.change;lastFeedback=true;history[history.length-1].change=lastChange;history[history.length-1].manual=sign;if($('results').dataset.measured==='yes'){$('results').dataset.stale='yes';$('evalStatus').textContent='介质已变化，请重新评估。'};$('feedback').textContent=sign>0?'人工强化':'人工阻断';render();status('已修改产生该出口的活动路径。')
}
function render(){
 const tm=timeMode(),cm=convergenceMode(),ts=timeSession.snapshot();
 $('surfaceMetrics').hidden=!surfaceMode();
 if(surfaceMode()){
  const st=medium.surfaceStats(initial);$('lateralFlux').textContent=last?.signal?last.lateralFlux.toFixed(3):'—';$('downFlux').textContent=last?.signal?pct(last.downFlux):'—';
  $('lateralChanged').textContent=st.changed.toLocaleString()+' / '+medium.lateralEdges.length.toLocaleString();$('lateralDelta').textContent=st.delta.toFixed(2);drawSurface();
 }
 $('convergenceMetrics').hidden=!cm; $('entropy').textContent=cm&&last?.signal?pct(last.entropy):'—';$('agreement').textContent=cm&&last?.signal?pct(last.agreement):'—';
 $('outputTitle').textContent=cm?'最近一次观测 · 归一化期望流量':'最近一帧 · '+packets().toLocaleString()+' 个信号包（亮度加权采样）';$('packetNote').textContent=cm?'每内部步长用于反馈抽样；可视化计算期望流量，不受随机抽样闪动影响。':'用于逐帧随机抽样。';
 $('timeControls').hidden=$('timeMetrics').hidden=!tm;$('step').textContent=tm?'观察 1 帧（0 秒）':'处理 1 帧';$('batch').textContent=tm?'模拟 20 秒（合成）':'运行 200 帧（合成）';
 $('elapsed').textContent=ts.exposure.toFixed(2);$('learnSeconds').textContent=ts.learningTime.toFixed(2);$('traceMass').textContent=ts.traceMass.toFixed(3);$('written').textContent=ts.totalWritten.toFixed(3);
 $('activityInfo').textContent='时间变化强度 '+pct(lastActivity);$('clockInfo').textContent='本次作用 '+lastDt.toFixed(3)+' 秒 · '+({first:'等待连续输入',elapsed:'采集时钟',gap:'采集间隔过长，未计入',probe:'零时长观察',simulation:'模拟时钟'}[clockReason]||clockReason)+(lastWritten>0?' · 写入 '+lastWritten.toFixed(3):'');
 $('manualHint').textContent=tm?'时间模式请用目标 A/B 连续作用；手动单帧强化仅用于旧基线。':'先暂停或处理单帧，反馈仅作用于该帧的占优出口路径。';
 $('frames').textContent=frames;$('output').textContent=last?(last.output===0?'A':last.output===1?'B':'无'):'—';$('length').textContent=last?last.meanLength.toFixed(1):'—';$('change').textContent=lastChange.toFixed(2);
 const counts=last?.counts||[0,0,0],sum=counts.reduce((a,b)=>a+b,0);
 for(const [key,n] of [['A',counts[1]],['B',counts[2]],['None',counts[0]]]){$('bar'+key).style.width=sum?pct(n/sum):'0%';$('n'+key).textContent=(key==='None'?'未输出':key)+' '+(last&&sum?(cm?pct(n/sum):n+' / '+sum):'—')}
 $('neutral').disabled=tm;$('reward').disabled=$('punish').disabled=!last||lastFeedback||last.output<0||$('learnMode').value!=='value';$('sliceLabel').textContent=$('slice').value;drawCube()
}
function drawSurface(){
 const canvas=$('surfaceMap'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,margin=16,dx=(w-margin*2)/15,dy=(h-margin*2)/15;
 ctx.fillStyle='#121a20';ctx.fillRect(0,0,w,h);
 const point=n=>{const i=n-medium.inputOffset;return [margin+i%16*dx,margin+Math.floor(i/16)*dy]};
 let max=0;if(last?.flux)for(const i of medium.lateralEdges)max=Math.max(max,last.flux[i]);max=max||1;
 // Show directed links as overlaid line segments; metrics count each direction separately.
 if(medium.lateral)for(const i of medium.lateralEdges){
  const e=medium.edges[i],a=point(e.from),b=point(e.to),d=medium.weights[i]-initial.weights[i],f=last?.flux?.[i]||0;
  if(Math.abs(d)>.01){ctx.strokeStyle=d>0?'rgba(97,223,193,.58)':'rgba(242,184,119,.65)';ctx.lineWidth=.7+Math.min(3,Math.abs(d)*1.5)}
  else if(e.from<e.to){ctx.strokeStyle='rgba(130,150,165,.18)';ctx.lineWidth=.5}else continue;
  ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
 }
 if(medium.lateral&&last?.flux)for(const i of medium.lateralEdges){
  const f=last.flux[i];if(f<max*.025)continue;
  const e=medium.edges[i],a=point(e.from),b=point(e.to),v=Math.sqrt(f/max);
  ctx.strokeStyle='rgba(237,245,249,'+(.22+.65*v)+')';ctx.lineWidth=.6+2*v;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
 }
 for(let i=0;i<256;i++){const [x,y]=point(medium.inputOffset+i),v=sourcePixels[i]||0;ctx.fillStyle='rgba(159,212,229,'+(.18+.82*v)+')';ctx.beginPath();ctx.arc(x,y,1.5+2.5*v,0,Math.PI*2);ctx.fill()}
}
function drawCube(){
 const canvas=$('cube'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 ctx.clearRect(0,0,w,h);ctx.fillStyle='#121a20';ctx.fillRect(0,0,w,h);
 const yaw=Number($('yaw').value)*Math.PI/180,pitch=Number($('pitch').value)*Math.PI/180,zoom=Number($('zoom').value)/100,slice=Number($('slice').value),scale=15.4*zoom;
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),view=$('view').value;
 function project(a){let [x,y,z]=a;x-=7.5;y-=7.5;z-=7.5;const u=x*cy-z*sy,v=x*sy+z*cy;return [w/2+u*scale,h/2+(y*cp+v*sp)*scale,v*cp-y*sp]}
 function line(a,b,color,width=1){const A=project(a),B=project(b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);ctx.stroke()}
 function label(a,s,col){const p=project(a);ctx.fillStyle=col;ctx.font='14px system-ui';ctx.textAlign='center';ctx.fillText(s,p[0],p[1])}
 const segments=[];
 for(let i=0;i<medium.coreEdgeCount;i++){
  const e=medium.edges[i],a=coords(e.from);if(a[1]>slice)continue;
  const b=e.exit<0?coords(e.to):[a[0],a[1],e.exit===0?-1:16];if(b[1]>slice)continue;
  const ww=view==='initial'?initial.weights[i]:medium.weights[i],d=medium.weights[i]-initial.weights[i];
  // Sparse untouched reference grid; prioritize channels with visible change.
  if(view==='delta'?Math.abs(d)<.06:ww<1.24&&i%41!==0)continue;
  const opacity=view==='delta'?Math.min(.85,.15+Math.abs(d)*.3):Math.min(.8,.12+Math.max(0,ww-1)*.27);
  let col=view==='delta'?(d>0?'97,223,193':'242,184,119'):e.exit===0?'97,223,193':e.exit===1?'112,170,255':'97,223,193';
  if(view!=='delta'&&ww<1.24)col='126,151,167';
  segments.push({a,b,z:(project(a)[2]+project(b)[2])/2,c:'rgba('+col+','+opacity+')',width:view==='delta'?.6+Math.abs(d)*.55:.5+Math.max(0,ww-1)*.55});
 }
 for(const e of segments.sort((a,b)=>a.z-b.z))line(e.a,e.b,e.c,e.width);
 for(const y of [0,slice]){for(const z of [0,15])line([0,y,z],[15,y,z],z===0?'#61dfc1':'#70aaff',1.2);for(const x of [0,15])line([x,y,0],[x,y,15],'#738a98')}
 for(const x of [0,15])for(const z of [0,15])line([x,0,z],[x,slice,z],z===0?'#61dfc1':'#70aaff');
 const R=resolution(),top=medium.layers[0]?.depth||0;
 for(const layer of medium.layers){const y=layer.depth;for(const z of [0,15])line([0,y,z],[15,y,z],'rgba(142,182,199,.4)');for(const x of [0,15])line([x,y,0],[x,y,15],'rgba(142,182,199,.4)');label([16,y,0],layer.side+'²','#a7b8c2')}
 const step=Math.max(1,Math.ceil(R/32));
 for(let z=0;z<R;z+=step)for(let x=0;x<R;x+=step){const a=project([(x+.5)*N/R-.5,top,(z+.5)*N/R-.5]),val=sourcePixels[z*R+x]||0;ctx.fillStyle='rgba(237,245,249,'+(.09+.85*val)+')';ctx.beginPath();ctx.arc(a[0],a[1],1.5+2*val,0,Math.PI*2);ctx.fill()}
 if(last&&$('traces').checked&&view!=='initial'&&last.flux){
  // Render strongest actual flux edges (not individual randomly chosen paths).
  const coreFlux=[],fineFlux=[];
  for(let i=0;i<last.flux.length;i++)if(last.flux[i]>0)(i<medium.coreEdgeCount?coreFlux:fineFlux).push(i);
  for(const [group,limit] of [[coreFlux,220],[fineFlux,100]]){
   group.sort((a,b)=>last.flux[b]-last.flux[a]);const max=last.flux[group[0]]||1;
   for(const i of group.slice(0,limit).reverse()){
    const e=medium.edges[i],a=medium.position(e.from),b=e.exit<0?medium.position(e.to):[a[0],a[1],e.exit===0?-1:16];
    const intensity=Math.sqrt(last.flux[i]/max),col=e.exit===0?'155,255,226':e.exit===1?'160,195,255':'237,245,249';
    if(a[1]<=slice&&b[1]<=slice)line(a,b,'rgba('+col+','+(.22+.76*intensity)+')',.6+3.4*intensity);
   }
  }
 }else if(last&&$('traces').checked&&view!=='initial'){
  const sorted=[...last.paths.filter(p=>p.exit>=0).slice(0,10),...last.paths.filter(p=>p.exit<0).slice(0,5)];
  for(const p of sorted){const col=p.exit===0?'rgba(155,255,226,.88)':p.exit===1?'rgba(160,195,255,.88)':'rgba(242,184,119,.36)';for(const i of p.edges){const e=medium.edges[i],a=medium.position(e.from),b=e.exit<0?medium.position(e.to):[a[0],a[1],e.exit===0?-1:16];if(a[1]<=slice&&b[1]<=slice)line(a,b,col,1.9)}}
 }
 label([7.5,top-1.4,7.5],'输入面','#ebf5f7');label([7.5,slice*.5,-2],'A','#61dfc1');label([7.5,slice*.5,17],'B','#70aaff');if(slice===15)label([7.5,16,7.5],'封闭底部','#a7b8c2');
}
function comparison(){
 stop();const ks=$('sourceMode').value==='camera'?['smile','frown']:kinds();if(Number($('mapping').value))ks.reverse();const mseed=seed+10000;
 const rows=[['初始',initial],['训练后（冻结）',medium],['打乱位置',surfaceMode()?medium.shuffled(seed+9000):new ConvergentMedium(0,shuffleMedium(medium,seed+9000).snapshot(),resolution(),{adaptive:convergenceMode()})]];
 $('results').innerHTML=rows.map(([name,m])=>{const v=evaluate(m,mseed,ks,120,packets());return '<tr><td>'+name+'</td><td>'+pct(v.accuracy)+'</td><td>'+pct(v.packetAccuracy)+'</td><td>'+pct(1-v.escape)+'</td><td>'+v.length.toFixed(1)+'</td></tr>'}).join('');$('results').dataset.measured='yes';$('results').dataset.stale='no';$('evalStatus').textContent=(timeMode()?'静态原始图对照（不应用时间过滤） · 第 ':'评估快照 · 第 ')+frames+' 帧 · '+ks.join(' / ');status('冻结评估完成，未修改结构。');
}
$('camera').onclick=async()=>{
 if(stream){stop();closeCamera();preview();render();status('摄像头已关闭。');return}
 if(!navigator.mediaDevices?.getUserMedia){status('当前环境不支持摄像头，请使用 HTTPS 浏览器。');return}
 const token=++camEpoch;$('camera').disabled=true;
 try{const s=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480},facingMode:{ideal:'environment'}},audio:false});if(token!==camEpoch||$('sourceMode').value!=='camera'){s.getTracks().forEach(t=>t.stop());return}stream=s;$('video').srcObject=s;await $('video').play();if(token!==camEpoch)return;$('camera').textContent='关闭摄像头';preview();render();status('摄像头已开启，处理帧才产生信号。')}
 catch(e){if(token===camEpoch){closeCamera();status('无法访问摄像头：'+e.name+'。请检查浏览器权限或切换合成输入。')}}finally{$('camera').disabled=$('sourceMode').value!=='camera'}
};
$('sourceMode').onchange=()=>{stop();timeSession.discontinuity(true);closeCamera();const cam=$('sourceMode').value==='camera';$('camera').disabled=!cam;$('pattern').disabled=$('mapping').disabled=$('batch').disabled=cam;if(cam&&$('feedbackMode').value==='auto')$('feedbackMode').value='none';$('feedbackMode').options[1].disabled=cam;if($('results').dataset.measured==='yes')$('evalStatus').textContent='输入来源已改变，请重新评估。';preview();render();status(cam?'点击启用摄像头。':'已选择合成输入，介质保持不变。')};
$('video').onloadeddata=()=>{preview();render()};
$('step').onclick=()=>{stop();if(doFrame())status(timeMode()?'已观察一帧；0 秒，不改变持久结构。':'已处理一帧。')};
$('run').onclick=()=>{if(timer!==null){stop();status('已暂停。');return}if(!doFrame(true,0,true))return;timer=setInterval(()=>doFrame(true,0,true),1000/fps());$('run').textContent='暂停';status('运行中，目标采样 '+fps()+' 帧/秒。')};
$('batch').onclick=async()=>{if(batching||$('sourceMode').value==='camera')return;stop();batching=true;const controls=Array.from(document.querySelectorAll('button,select,input'));const previous=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);const tm=timeMode(),count=tm?20*fps():200,start=timeSession.exposure;status(tm?'模拟 20 秒…':'运行 200 帧…');try{for(let i=0;i<count;i++){const show=i%10===9||i===count-1;doFrame(show,tm?1/fps():0,false,tm?start+i/fps():null);if(show)await new Promise(r=>setTimeout(r,0))}status(tm?'已完成 20 秒模拟时间。':'已完成 200 帧。')}finally{controls.forEach((c,i)=>c.disabled=previous[i]);batching=false;render()}};
$('reward').onclick=()=>manual(1);$('punish').onclick=()=>manual(-1);$('neutral').onclick=()=>{stop();if(!last){status('请先处理一帧。');return}if(lastFeedback){status('此帧已反馈，不能撤销。');return}lastFeedback=true;$('feedback').textContent='无反馈';render();status('保留现有权重，不修改结构。')};
$('reset').onclick=reset;$('evaluate').onclick=comparison;
$('resolution').onchange=()=>{const leave=surfaceMode()&&resolution()!==16;if(leave)$('learnMode').value='converge';$('packets').value=resolution()===16?'128':resolution()===64?'512':'1024';reset();status(leave?'顶面实验仅支持16²；已切回通道收束模式并重置。':'分辨率已改变，介质已重新初始化。')};
$('packets').onchange=()=>{stop();if($('results').dataset.measured==='yes')$('evalStatus').textContent='信号包数已改变，请重新评估。';render()};
for(const k of ['pattern','invert'])$(k).onchange=()=>{stop();if(k==='invert')timeSession.discontinuity(true);preview();render()};
for(const k of ['mapping','feedbackMode','fps','strength','timeFilter'])$(k).onchange=()=>{stop();if(k==='feedbackMode')timeSession.erosion.clear();if(k==='mapping'&&$('results').dataset.measured==='yes')$('evalStatus').textContent='映射已改变，请重新评估。';render()};
$('learnMode').onchange=()=>{
 stop();
 if(surfaceMode()||medium instanceof SurfaceMedium){
  if(surfaceMode()){$('resolution').value='16';$('packets').value='128'}
  reset();status('输入面拓扑已改变，介质从同一种子重新初始化。顶面横向实验仅支持16²。');return;
 }
 timeSession.erosion.clear();timeSession.discontinuity(true);medium.adaptive=initial.adaptive=convergenceMode();last=null;$('feedback').textContent='未反馈';
 if($('results').dataset.measured==='yes')$('evalStatus').textContent='传导机制已改变，请重新评估。';render()
};
for(const k of ['yaw','pitch','zoom','slice','view','traces'])$(k).oninput=render;
$('viewReset').onclick=()=>{$('yaw').value=-35;$('pitch').value=27;$('zoom').value=100;$('slice').value=15;render()};
let dragging=null;$('cube').onpointerdown=e=>{dragging=[e.clientX,e.clientY];$('cube').setPointerCapture(e.pointerId)};$('cube').onpointermove=e=>{if(!dragging)return;$('yaw').value=((Number($('yaw').value)+(e.clientX-dragging[0])*.5+540)%360)-180;$('pitch').value=Math.max(-5,Math.min(75,Number($('pitch').value)+(e.clientY-dragging[1])*.3));dragging=[e.clientX,e.clientY];render()};$('cube').onpointerup=$('cube').onpointercancel=()=>dragging=null;
$('export').onclick=()=>{stop();const data={schema:5,seed,frames,routing:{topology:surfaceMode()?'surface16':'original',lateral:surfaceMode()&&medium.lateral,lateralFactor:surfaceMode()?LATERAL_FACTOR:null,adaptive:convergenceMode(),contrastGain:DEFAULT_GAIN,display:convergenceMode()?'expected-flow':'sampled-paths'},time:timeSession.snapshot(),timeConfig:{fps:fps(),filter:$('timeFilter').checked,strength:Number($('strength').value)||1},resolution:resolution(),packets:packets(),inputLayers:medium.layers.map(l=>l.side),weights:medium.snapshot(),initial:initial.snapshot(),history,notes:'Raw camera pixels and video are not exported.'};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='IEN-3D-experiment.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);status('已导出介质及统计；不包含原始画面。')};
window.addEventListener('pagehide',()=>{stop();closeCamera()});reset();
