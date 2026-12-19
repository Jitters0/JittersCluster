'use strict';
// Start the bench with an unlocked (second-start) session. See README.
const assert = require('node:assert/strict');
const {layer} = require('../tools/shader_budget');
const url = 'http://127.0.0.1:'+(process.env.BENCH_PORT || 8078);
const wait = ms=>new Promise(r=>setTimeout(r,ms));
const scene = async()=> (await (await fetch(url+'/scene')).json()).filter(l=>l.target==='panel');
async function post(route,body={}) {
    assert((await fetch(url+'/'+route,{method:'POST',body:JSON.stringify(body)})).ok);
}
const set = (key,value)=>post('setting',{key,value});
const feed = (speed,rpm,listShown=false)=>post('signals',{mode:'manual',values:{speed,rpm,listShown,gear:3,
    fuelL:speed ? 100 : 0, coolant:rpm ? 120 : 50}});
const gauges = rows=>rows.filter(l=>l.binds && l.binds.u_lookup && l.uniforms.u_val).sort((a,b)=>a.x-b.x);
async function until(check, label) {
    const end = Date.now()+7500;
    while (Date.now()<end) {
        const rows = await scene();
        if (check(rows)) return rows;
        await wait(60);
    }
    throw Error('timeout: '+label+' '+JSON.stringify(gauges(await scene()).map(l=>l.uniforms.u_val)));
}
async function ready(old) {
    const rows = await until(a=>{
        const g = gauges(a);
        return g.length===2 && g.every(l=>l.state==='shown' && l.color_mask!=='none' && !old.has(l.key));
    },'two new gauges');
    for (const g of gauges(rows)) {
        const tex = rows.find(a=>a.key===g.binds.u_lookup);
        assert(tex && tex.kind==='asset' && tex.sampling==='nearest' && tex.conn===g.conn);
        const m = layer(require('../shared/shaders').cview,g.w,g.h,'panel');
        assert(m.uniforms<=8 && m.load<500 && m.reads<=3);
        if (process.env.BENCH_RENDERER!=='old') assert.equal(g.color_mask,'rgba');
    }
    for (const l of rows) if (l.visible) assert(l.y+l.h<=660);
    return new Set(rows.map(l=>l.key));
}
async function run() {
    await set('byMode',false);
    await set('hudLayout','off');
    await set('loadAnim',false);
    await set('smoothNeedles',false);
    await set('keepStrip',true);
    await set('units','metric');
    await feed(0,0);
    await wait(800);
    await until(a=>!a.length,'stock');
    await set('hudLayout','concept');
    if (process.env.EXPECT_STOCK) {
        await wait(2500);
        assert.equal((await scene()).length,0);
        await wait(1000);
        assert.equal((await scene()).length,0);
        return console.log('Concept fallback OK');
    }
    let keys = await ready(new Set());
    const values = a=>gauges(a).flatMap(l=>l.uniforms.u_val.v.slice(0,2));
    await until(a=>values(a).join() === '368.5,58.5,374.5,6.5','idle');
    await feed(260,7000);
    await until(a=>values(a).join() === '1570.5,317.5,1531,162','full scale');
    await set('units','us');
    await feed(130,7000);
    keys = await ready(keys);
    // 130 km/h = 80.78 mph, between 75 (1138.4) and 90 (1236.7), snapped to half a pixel.
    await until(a=>values(a)[0] === 1176.5,'mph scale');
    await feed(0,0);
    await until(a=>values(a).join() === '368.5,58.5,374.5,6.5','falling');
    await post('drop-sockets');
    keys = await ready(keys);
    await feed(0,900,true);
    await until(a=>!a.length,'stock list');
    await feed(0,900);
    await ready(keys);
    await set('hudLayout','off');
    await until(a=>!a.length,'released assets');
    console.log('Concept OK');
}
run();
