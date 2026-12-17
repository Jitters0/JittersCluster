'use strict';
// Run against node bench/server.js jitters_grid. No commands are sent to a car.
const assert = require('node:assert/strict');
const { hoodY } = require('../shared/visible');
const base = 'http://127.0.0.1:' + (process.env.BENCH_PORT || 8078);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const read = async path => (await fetch(base + path)).json();
async function post(path, data, ms = 200) {
    const r = await fetch(base + path, { method: 'POST', body: JSON.stringify(data) });
    assert.equal(r.status, 204);
    await wait(ms);
}
const feed = values => post('/signals', { mode: 'manual', values });
const button = show => post('/grid', { show });
async function off() {
    assert.deepEqual(await read('/scene'), []);
    assert.deepEqual(await read('/cuts'), []);
}
async function on(x = 1070, count = 1) {
    let layers = await read('/scene');
    for (let n = 0; n < 30 && (layers.length !== count || layers.some(l => l.pending)); n++) {
        await wait(50);
        layers = await read('/scene');
    }
    assert.equal(layers.length, count);
    const l = layers.find(layer => layer.x === x);
    assert(l);
    assert.deepEqual([l.app, l.target, l.kind, l.exclusive, l.state, l.pending],
        ['jitters_grid', 'panel', 'image', 0, 'shown', false]);
    assert.deepEqual(await read('/cuts'), []);
    return l;
}
async function checkMarks(l) {
    const { x, y, w, h } = l;
    const left = x === 40;
    const r = await fetch(base + '/px?key=' + l.key + '&x=0&y=0&w=' + w + '&h=' + h);
    const px = new Uint8Array(await r.arrayBuffer());
    assert.equal(px.length, w * h * 4);
    const alpha = (i, j) => px[4 * ((j - y) * w + i - x) + 3];
    let marked = 0;
    for (let i = x; i < x + w; ++i) {
        const top = hoodY(i);
        for (let j = y; j < y + h; ++j) {
            if (!alpha(i, j)) continue;
            marked++;
            if (left) assert(!(i >= 450 && i <= 750 && j >= 300 && j <= 450));
            assert((left ? i < 880 : i > 1060) && j >= top && j < 660 && !(j >= 595 && i >= 697 && i < 1222), [i, j].join(','));
        }
    }
    for (const i of left ? [200, 300, 400] : [1300, 1400, 1500, 1600, 1700]) {
        for (let j = 100; j <= 600; j += 100) {
            assert(alpha(i, j) && alpha(i - 8, j) && alpha(i, j + 8));
        }
    }
    assert(marked < w * h * .03);
    console.log(marked + ' nontransparent pixels of ' + w * h);
}
async function run() {
    await button(false);
    await feed({ speed: 1 });
    await button(true);
    await off();
    await feed({ speed: 0 });
    await button(true);
    if (process.argv.includes('refused')) {
        await wait(1000);
        return off();
    }
    const l = await on();
    await checkMarks(l);
    for (const listShown of [true, false, true]) {
        await feed({ speed: 0, listShown, ccm: 123 });
        assert.equal((await on()).key, l.key);
    }
    await button(true);
    assert.equal((await on()).key, l.key);
    await button('left');
    const left = await on(40);
    await checkMarks(left);
    for (const panelCase of ['parked', 'unknown', 'shown']) {
        await post('/signals', { mode: 'manual', values: {speed: 0, listShown: true, panelCase} }, 550);
        assert.equal((await on(40)).key, left.key);
    }
    await button(false);
    await off();
    await button('both');
    if (process.argv.includes('partial')) return off();
    const pair = [await on(40, 2), await on(1070, 2)];
    for (const layer of pair) await checkMarks(layer);
    await feed({ speed: 0, listShown: false });
    await feed({ speed: 0, listShown: true });
    for (const layer of pair) assert.equal((await on(layer.x, 2)).key, layer.key);
    await button(false);
    await off();
    await button('both');
    await on(40, 2);
    await post('/drop-sockets', {}, 1500);
    await off();
    await button(true);
    await on();
    await feed({ speed: 1 });
    await off();
    await feed({ speed: 0 });
    await off();
    await button(true);
    await on();
    await feed({ pause: true });
    await wait(6700);
    await off();
    if (process.argv.includes('timeout')) {
        await feed({ speed: 0 });
        await button(true);
        await on();
        await wait(115000);
        await button('both');
        await wait(2600);
        await on(40, 2);
        await wait(2500);
        await off();
    }
}
run().then(() => console.log('grid OK')).catch(e => { console.error(e); process.exitCode = 1; });
