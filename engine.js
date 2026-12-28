/* IEN minimal structural memory experiment. No target labels inside the substrate. */
(function (root) {
  'use strict';
  const W=24,H=22, floor=.08, ceiling=4;
  function rng(seed) {
    let x=seed>>>0;
    return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  }
  class Medium {
    constructor(seed=42,weights=null) {
      this.edges=[];this.out=Array.from({length:W*H},()=>[]);
      const random=rng(seed);
      for(let y=0;y<H-1;y++) for(let x=0;x<W;x++) for(let dx=-1;dx<=1;dx++){
        if(x+dx<0||x+dx>=W)continue;
        const from=y*W+x,to=(y+1)*W+x+dx,i=this.edges.length;
        this.edges.push({from,to});this.out[from].push(i);
      }
      this.weights=weights?Float64Array.from(weights):Float64Array.from(this.edges,()=>.85+random()*.3);
      if(this.weights.length!==this.edges.length)throw Error('Invalid structure length');
    }
    probe(port,random){
      let at=port===0?10:13, trace=[],nodes=[at];
      for(let row=0;row<H-1;row++){
        const e=this.out[at];
        let total=e.reduce((s,i)=>s+this.weights[i],0);
        let r=random()*total, selected=e[e.length-1];
        for(const i of e){r-=this.weights[i];if(r<0){selected=i;break;}}
        trace.push(selected);at=this.edges[selected].to;nodes.push(at);
      }
      return {trace,nodes,output:(at%W)<W/2?0:1};
    }
    learn(trace,feedback,mode='value'){
      if(mode==='fixed')return;
      const rate=mode==='flow'?.18:(feedback>0?.23:-.20);
      for(const i of trace) this.weights[i]=Math.max(floor,Math.min(ceiling,this.weights[i]+rate));
    }
    snapshot(){return Array.from(this.weights);}
  }
  function shuffle(weights,seed){
    const result=[...weights], r=rng(seed);
    for(let i=result.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
    return result;
  }
  function target(port,swap){return swap?1-port:port;}
  function train(m,steps,random,swap=false,mode='value'){
    let wins=0,last=null;
    for(let i=0;i<steps;i++){
      const port=random()<.5?0:1;
      last=m.probe(port,random);
      const hit=last.output===target(port,swap);
      wins+=Number(hit);
      m.learn(last.trace,hit?1:-1,mode);
      last={...last,port,hit};
    }
    return {wins,steps,last};
  }
  function evaluate(m,seed,swap=false,n=200){
    // Balanced held-out probes; reset local PRNG streams for every structure.
    let hits=0,by=[0,0];
    for(let p=0;p<2;p++){
      const random=rng(seed+7919*p);
      for(let i=0;i<n;i++){
        const ok=m.probe(p,random).output===target(p,swap);
        hits+=Number(ok);by[p]+=Number(ok);
      }
    }
    return {accuracy:hits/(2*n),by:by.map(x=>x/n),n:2*n};
  }
  const api={W,H,Medium,rng,shuffle,target,train,evaluate};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.IEN=api;
})(typeof globalThis!=='undefined'?globalThis:this);
