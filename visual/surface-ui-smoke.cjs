const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const IEN3=require('./engine.js'),IENTime=require('./temporal.js'),IENConvergence=require('./convergence.js'),IENSurface=require('./surface.js'),documentElements={};
const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),getImageData:()=>({data:new Uint8ClampedArray(16*16*4)})},{get:(o,k)=>o[k]||(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
const defaults={resolution:'16',packets:'128',seed:'42',sourceMode:'bars',pattern:'0',mapping:'0',feedbackMode:'none',learnMode:'value',fps:'5',strength:'1',yaw:'-35',pitch:'27',zoom:'100',slice:'15',view:'learned'};
const el=k=>documentElements[k]??=( {value:defaults[k]||'',checked:k==='traces'||k==='timeFilter',dataset:{},style:{},options:[{},{}],width:k==='cube'?820:160,height:k==='cube'?540:160,getContext:()=>ctx,setPointerCapture:()=>{},click:()=>{},textContent:'',innerHTML:''});
const sandbox={IEN3,IENTime,IENConvergence,IENSurface,performance,document:{getElementById:el,createElement:()=>el('download'),querySelectorAll:()=>Object.values(documentElements)},window:{addEventListener:()=>{}},navigator:{},console,Float32Array,Uint8ClampedArray,setTimeout,clearTimeout,setInterval,clearInterval,Blob,URL};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(__dirname+'/surface-app.js','utf8'),sandbox);
el('step').onclick();assert.equal(el('frames').textContent,1);assert.equal(el('change').textContent,'0.00');
el('reward').onclick();assert(Number(el('change').textContent)>0);assert(el('reward').disabled);
el('pattern').value='blank';el('step').onclick();assert.equal(el('output').textContent,'无');
el('sourceMode').value='shapes';el('sourceMode').onchange();el('pattern').value='alternate';el('feedbackMode').value='auto';el('step').onclick();
el('evaluate').onclick();assert(el('results').innerHTML.includes('训练后'));
el('reset').onclick();assert.equal(el('frames').textContent,0);
el('sourceMode').value='camera';el('sourceMode').onchange();el('step').onclick();assert(el('status').textContent.includes('摄像头'));
el('sourceMode').value='faces';el('sourceMode').onchange();el('resolution').value='200';el('resolution').onchange();assert.equal(el('pixels').width,200);assert.equal(el('packets').value,'1024');el('step').onclick();assert.equal(el('frames').textContent,1);

el('resolution').value='16';el('resolution').onchange();el('learnMode').value='time';el('learnMode').onchange();el('feedbackMode').value='auto';el('feedbackMode').onchange();el('pattern').value='alternate';el('step').onclick();
assert.equal(el('elapsed').textContent,'0.00');assert.equal(el('written').textContent,'0.000');assert(el('reward').disabled);assert(el('neutral').disabled);
(async()=>{await el('batch').onclick();assert.equal(el('elapsed').textContent,'20.00');assert(Number(el('written').textContent)>0);const w=el('written').textContent;el('step').onclick();assert.equal(el('written').textContent,w);el('reset').onclick();el('learnMode').value='converge';el('learnMode').onchange();el('sourceMode').value='shapes';el('sourceMode').onchange();el('pattern').value='0';el('step').onclick();
const flow=vm.runInContext('Array.from(last.flux)',sandbox),before=el('entropy').textContent;el('step').onclick();assert.deepEqual(vm.runInContext('Array.from(last.flux)',sandbox),flow);assert.equal(el('entropy').textContent,before);assert.equal(el('written').textContent,'0.000');
await el('batch').onclick();assert.equal(el('elapsed').textContent,'20.00');assert(Number(el('written').textContent)>0);assert(el('outputTitle').textContent.includes('期望流量'));assert(el('entropy').textContent.endsWith('%'));el('resolution').value='200';el('resolution').onchange();el('learnMode').value='surface';el('learnMode').onchange();
assert.equal(el('resolution').value,'16');assert.equal(el('elapsed').textContent,'0.00');assert.equal(el('surfaceMetrics').hidden,false);
el('sourceMode').value='shapes';el('sourceMode').onchange();el('pattern').value='0';el('feedbackMode').value='auto';el('feedbackMode').onchange();el('step').onclick();assert(Number(el('lateralFlux').textContent)>0);assert.equal(el('lateralDelta').textContent,'0.00');
await el('batch').onclick();assert.equal(el('elapsed').textContent,'20.00');assert(Number(el('lateralDelta').textContent)>0);el('evaluate').onclick();assert(el('results').innerHTML.includes('打乱位置'));
el('learnMode').value='surface-vertical';el('learnMode').onchange();assert.equal(el('elapsed').textContent,'0.00');el('step').onclick();assert.equal(el('lateralFlux').textContent,'0.000');assert.equal(el('lateralDelta').textContent,'0.00');
el('resolution').value='200';el('resolution').onchange();assert.equal(el('learnMode').value,'converge');assert(el('surfaceMetrics').hidden);
console.log('Surface UI smoke passed (mock DOM/canvas)')})().catch(e=>{console.error(e);process.exitCode=1});

