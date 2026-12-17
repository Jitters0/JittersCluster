'use strict';
// Optional preload in the isolated Node 8 stub process only, see WORKLOG §11.
// Never force collections in the shipped app.
const Module=require('module'), load=Module._load;
const count={n:0};
function sample(h,phase){
 const m=process.memoryUsage();
 let pending=0, refs=0, bytes=0, dirty=0;
 for(const c of h.clients){
    refs+=c.layers.size;
    pending+=c.pendingFrames.size;
    bytes+=c.sock && c.sock.bufferSize || 0;
    for(const l of c.layers.values()) if(l.whole || (l.dirty && l.dirty.length))dirty++;
 }
 console.log('HeapProbe',phase,count.n,h.activeName,Math.round(m.rss/1048576),Math.round(m.heapUsed/1048576),Math.round(m.external/1048576),h.atlases.size,refs,pending,bytes,dirty);
}
Module._load=function(req) {
 const m=load.apply(this,arguments);
 if(req==='./hud' && !m.prototype.marked){
  const orig=m.prototype._rebuildInner;
  m.prototype.marked=true;
  m.prototype._rebuildInner=function(){
    const v=orig.apply(this,arguments);
    count.n++;
    if(count.n%50===0)setTimeout(()=>{
     sample(this,'before');
     global.gc();global.gc();sample(this,'gc');
    },60);
    return v;
  };
 }
 return m;
};
