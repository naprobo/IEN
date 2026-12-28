// DOM/canvas stub smoke test; not a real-browser layout test.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const els={},canvasCtx=new Proxy({}, {get:()=>()=>{},set:()=>true});
for(const [,id] of html.matchAll(/id="([^"]+)"/g)){els[id]={id,value:'',textContent:'',style:{},width:440,height:410,getContext:()=>canvasCtx};}
els.seed.value='42';els.mapping.value='0';els.mode.value='value';
const context={IEN:require('./engine.js'),document:{getElementById:i=>els[i]},setInterval:()=>1,clearInterval:()=>{}};
vm.createContext(context);vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],context);
assert.equal(els.episodes.textContent,0);
els.batch.onclick();assert.equal(els.episodes.textContent,100);
els.evaluate.onclick();const prior=els.learnScore.textContent;assert.notEqual(prior,'—');
els.probeA.onclick();assert.match(els.last.textContent,/^A/);
els.restore.onclick();els.evaluate.onclick();assert.equal(els.baseScore.textContent,els.learnScore.textContent);
els.mode.value='fixed';els.mode.onchange();els.batch.onclick();els.evaluate.onclick();assert.equal(els.baseScore.textContent,els.learnScore.textContent);
console.log('UI event handlers passed (stub DOM/canvas; no layout verification)');
