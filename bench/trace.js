'use strict';
// Opt-in, installed only in the stub child. Count actual Node stream flushes,
// including writev, separately from protocol messages and display frames.
const fs = require('fs');
const net = require('net');
const clock = () => { const t = process.hrtime(); return t[0]*1000+t[1]/1e6; };
const record = (...row) => fs.appendFileSync(process.env.BENCH_TRACE, JSON.stringify([Date.now()].concat(row))+'\n');
let messages = 0, writes = 0, bytes = 0, peak = 0;
const connect = net.connect;
net.connect = function (path) {
    const s = connect.apply(this, arguments);
    if (path !== process.env.HUD_CLUSTER_SOCKET) return s;
    record('connect');
    s.on('drain', () => record('drain'));
    for (const key of ['write','_write','_writev']) {
        const orig = s[key];
        s[key] = function (buf) {
            if (key === 'write') { messages++; bytes += buf.length; }
            else writes++;
            const ok = orig.apply(s, arguments);
            peak = Math.max(peak, s.writableLength || 0);
            if (key === 'write' && !ok) record('blocked');
            return ok;
        };
    }
    return s;
};
const seen = new Set();
module.exports = function (req, m) {
    if (seen.has(m)) return;
    if (req === './hud' || req === './z_hud') {
        seen.add(m);
        for (const key of ['_tick','_rebuildInner','_needleTick']) {
            const f = m.prototype[key];
            if (!f) continue;
            m.prototype[key] = function () {
                const t = clock();
                try { return f.apply(this, arguments); }
                finally {
                    record(key, this.activeName, clock()-t, messages, writes, bytes, peak, process.memoryUsage().rss, t);
                    messages = writes = bytes = peak = 0;
                }
            };
        }
    }
};
