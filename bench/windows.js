'use strict';
const assert = require('node:assert/strict');
const url = 'http://127.0.0.1:'+(process.env.BENCH_PORT || 8078);
const read = async key=>(await fetch(url+'/'+key)).json();
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
async function post(path,data,ms) {
    assert((await fetch(url+'/'+path,{method:'POST',body:JSON.stringify(data)})).ok);
    await sleep(ms);
}
const set = (key,value,ms=250)=>post('setting',{key,value},ms);
const manual = (ccm,ms=500)=>post('signals',{mode:'manual',values:{rpm:900,speed:0,ccm}},ms);
async function visible() { return (await read('scene')).filter(l=>l.visible && !['asset','font'].includes(l.kind)); }
async function run() {
    await set('byMode',false);
    await set('keepStrip',true);
    await manual(0);
    for (const t of ['off','vector','alpina','m5']) await set('hudLayout',t,t==='m5'?3000:90);
    const layers = await visible();
    if (process.argv.includes('low')) { assert.equal(layers.length,0); return; }
    assert(layers.length>5);
    for(const l of layers) {
        assert.equal(l.target,'panel');
        assert(l.y+l.h<=660,JSON.stringify([l.key,l.y,l.h]));
    }
    await manual(123,1000);
    if (process.argv.includes('old')) assert.equal((await visible()).length,0);
    else assert((await read('cuts')).some(c=>c.target==='panel' && c.x===697 && c.w===525));
    await post('drop-sockets',{},3300);
    if (process.argv.includes('old')) assert.equal((await visible()).length,0);
    else assert((await read('cuts')).length);
    await manual(0,2500);
    assert.equal((await read('cuts')).length,0);
    assert.equal((await visible()).length,layers.length);
    await set('hudLayout','vector',60);
    await set('hudLayout','off',700);
    assert.equal((await visible()).length,0);
}
run().then(()=>console.log('windows OK'));
