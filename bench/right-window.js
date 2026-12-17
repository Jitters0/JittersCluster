'use strict';
// BENCH_APP=jitters_test node bench/server.js, then node bench/right-window.js
const assert = require('node:assert/strict');
const url = 'http://127.0.0.1:' + (process.env.BENCH_PORT || 8078);
const read = async name => (await fetch(url + '/' + name)).json();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function post(name, data, ms) {
    assert((await fetch(url + '/' + name, { method: 'POST', body: JSON.stringify(data) })).ok);
    await wait(ms);
}
const theme = value => post('setting', {key: 'hudLayout', value}, 2200);
const feed = (listShown, panelCase = '', ccm = 0, ms = 550, mediaTitle = 'A') =>
    post('signals', {mode:'manual', values:{listShown, panelCase, ccm, mediaTitle, rpm:850, speed:0}}, ms);
async function keys() {
    return (await read('scene')).filter(l => l.visible && l.target === 'panel' && l.kind !== 'asset').map(l => l.key);
}
async function check(refs, ids) {
    assert.deepEqual(await keys(), refs);
    const cuts = await read('cuts');
    assert.deepEqual(cuts.map(c => c.id).sort(), ids);
    for (const c of cuts) {
        assert.deepEqual([c.target,c.x,c.y,c.w,c.h],
            c.id === 1 ? ['panel',1200,80,656,540] : ['panel',697,595,525,125]);
    }
}
async function run() {
    await feed(false);
    await theme('m5');
    const refs = await keys();
    assert(refs.length > 5);
    await feed(true);
    if (process.argv.includes('old')) {
        await check([], []);
        await feed(false,'',0,2600);
        assert((await keys()).length > 5);
        return;
    }
    await check(refs,[1]);
    await feed(true,'',123,650,'B');
    await check(refs,[0,1]);
    await feed(false,'',123,330);
    await check(refs,[0,1]);
    await feed(true,'',123);
    await check(refs,[0,1]);
    await feed(false,'',123,1550);
    await check(refs,[0]);
    await feed(false,'',0,800);
    await check(refs,[]);
    console.log(refs.length, 'stable M Dials layers, independent Check Control');
    for (const fault of ['parked','unknown','refuse','shared','silent','disconnect','listParked']) {
        if (['shared','silent','disconnect','listParked'].includes(fault)) {
            await feed(true);
            assert.equal((await read('cuts')).length,1);
        }
        if (fault === 'disconnect') await post('drop-sockets',{},2200);
        else await feed(true,fault,0,fault === 'silent' ? 2650 : 750);
        await check([],[]);
        await feed(true);
        await check([],[]);
        await feed(false,'',0,2750);
        assert((await keys()).length > 5);
        assert.deepEqual(await read('cuts'),[]);
        console.log(fault,'OK');
    }
    await feed(true);
    await theme('vector');
    await check([],[]);
    await feed(false,'',0,2600);
    assert((await keys()).length);
    await feed(true);
    await check([],[]);
    await theme('off');
    await feed(false,'',0,1500);
    await check([],[]);
}
run().then(() => console.log('right window OK'));
