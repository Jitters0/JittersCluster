'use strict';
const assert = require('assert');
const Probe = require('../apps/jitters_grid/probe');
const p = new Probe();
assert.strictEqual(p.result(), 'No renderer status');
const list = 'slot 0x202 status 2: 0x01000351 class 0 map 2\n';
const shown = 'target panel: slot 0x203 scene 0x1000400 1920x720: shown\n';
const row = 'slot 0x203 status 2: 0x30 class 0 map 3, 0x01000400 class 0 map 1\n';
for (const bad of ['status 0','map 3','0x1000600']) {
    p.sample(list.replace(bad.startsWith('status') ? 'status 2' : bad.startsWith('map') ? 'map 2' : '0x01000351', bad) + shown + row);
}
assert.strictEqual(p.list, 0);
p.sample(list + shown + row);
p.sample(list + shown + row.replace('map 1','map 3'));
p.sample(list + shown + row.replace('map 1','map 0'));
p.sample(list + shown + row.replace('1000400','10004f8'));
p.sample(list);
assert.strictEqual(p.result(), '202: 5 | 203 shown 1, parked 1, other 1, ? 2');
console.log('probe OK');
