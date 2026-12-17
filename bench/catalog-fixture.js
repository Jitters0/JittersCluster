'use strict';
// Bench-only preload for comparing the former 25-second catalog scan.
// Redirect only this file and count reads without printing private data.
const fs = require('fs');
const read = fs.readFileSync;
if (process.env.BENCH_CATALOG && process.env.HUD_CLUSTER_SOCKET) {
    fs.readFileSync = function (file, ...args) {
        if (file === '/etc/oap/someip/someip-interfaces.json') {
            console.log('bench catalog read');
            file = process.env.BENCH_CATALOG;
        }
        return read.call(this, file, ...args);
    };
}
