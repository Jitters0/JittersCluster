'use strict';
const assert=require('node:assert/strict');
const url='http://127.0.0.1:'+(process.env.BENCH_PORT||8078);
async function post(key,data,ms) {
    assert((await fetch(url+'/'+key,{method:'POST',body:JSON.stringify(data)})).ok);
    await new Promise(r=>setTimeout(r,ms));
}
const scene=async()=> (await (await fetch(url+'/scene')).json()).filter(l=>l.visible && l.target==='panel');
const feed=(listShown,mediaTitle,ms=600)=>post('signals',{mode:'manual',values:{listShown,mediaTitle,ccm:0,rpm:850}},ms);
async function run(){
    await post('setting',{key:'byMode',value:false},200);
    for(const t of ['off','m5','vector','highway']){
        await post('setting',{key:'hudLayout',value:t},2400);
        await feed(false,'A');
        assert.equal(!!(await scene()).length,t!=='off',t);
        await feed(true,'A');
        assert.equal((await scene()).length,0,t);
        await feed(true,'B');
        await feed(false,'B',300);
        await feed(true,'C');
        assert.equal((await scene()).length,0);
        if(t==='m5') await post('drop-sockets',{},1800);
        assert.equal((await scene()).length,0);
        await feed(false,'C',2400);
        assert.equal(!!(await scene()).length,t!=='off',t);
        assert.equal((await (await fetch(url+'/cuts')).json()).length,0);
        console.log(t,'OK');
    }
}
run();
