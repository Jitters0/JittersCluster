'use strict';
const assert = require('node:assert/strict');
const Page = require('../dist/jitters_cluster/source/javascript/page');
let tick, visible, change, paints = 0, busy = true;
const d = {speed:0};
const ctx = {
    loop(state, fps, fn) { tick = fn; return {kick(){}}; },
    settings: {onChange(fn) {change = fn;}},
    ui: {onVisible(fn){visible = fn;}},
    onLayout(){}
};
const page = Object.assign(Object.create(Page.prototype), {ctx, tab:'look',
    hud:{panelStarting:()=>busy, car:{data:()=>d}, onStatus(){}},
    render(){paints++;}});
page.start();
tick();
assert.equal(paints,0);
busy = false;
for(let i=0;i<100;i++) tick();
assert.equal(paints,1);
d.speed=10;
tick();
assert.equal(paints,2);
for (const event of [change, ()=>visible('MAIN',true)]) {event(); tick();}
assert.equal(paints,4);
page.tab='settings';
tick(); tick();
assert.equal(paints,6);
console.log('gallery OK');
