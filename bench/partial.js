'use strict';
// Run against a server with BENCH_NEEDLE_MS=30000. The delayed shader
// never becomes ready within the allowed wait. Inspect every sampled layer.
const assert = require('node:assert/strict');
const url='http://127.0.0.1:'+(process.env.BENCH_PORT||8078);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const get=async()=> (await (await fetch(url+'/scene')).json()).filter(l=>l.kind!=='asset' && l.kind!=='font');
async function set(key,value) {
    assert((await fetch(url+'/setting',{method:'POST',body:JSON.stringify({key,value})})).ok);
}
async function run(){
    await set('byMode',false); await set('hudLayout','off'); await wait(600);
    assert.equal((await get()).length,0);
    await set('hudLayout','m5');
    const start=Date.now();
    let pending=0,returned=0;
    while(Date.now()-start<7500){
        const ls=await get();
        if(ls.length){
            assert(!returned);
            if(ls.some(l=>l.z===6 && l.state==='waiting')) pending++;
            for(const l of ls) assert(l.kind==='effect'?l.color_mask==='none':l.opacity===0,l.key);
        } else if(pending && !returned) returned=Date.now()-start;
        await wait(25);
    }
    assert(pending && returned>0 && returned<6500);
    console.log('waiting samples',pending,'empty panel at ms',returned);
}
run();
