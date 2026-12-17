'use strict';
// Exercise the built app through the existing RHMI and SOME/IP stub.
const assert = require('node:assert/strict');
const url = 'http://127.0.0.1:' + (process.env.BENCH_PORT || 8078);
async function post(path, data, ms) {
    assert((await fetch(url + path, {method:'POST',body:JSON.stringify(data)})).ok);
    await new Promise(resolve => setTimeout(resolve, ms));
}
async function run() {
    await post('/setting',{key:'hudLayout',value:'highway'},2300);
    for (const cruise of [null,{active:1,set:80},{active:0,set:80},null]) {
        await post('/signals',{mode:'manual',values:{speed:0,cruise}},850);
        const layers = await (await fetch(url+'/scene')).json();
        assert(layers.some(l => l.visible && l.target === 'panel'));
    }
}
run().then(()=>console.log('Highway replay complete'));
