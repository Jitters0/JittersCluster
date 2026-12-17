'use strict';
// Node 18+ driver for BENCH_TRACE=/tmp/ticks node bench/server.js
const fs = require('fs'), wait = ms => new Promise(r=>setTimeout(r,ms));
const url = 'http://127.0.0.1:'+(process.env.BENCH_PORT || 8078);
async function post(path, body={}) {
    const res = await fetch(url+'/'+path,{method:'POST',body:JSON.stringify(body)});
    if (!res.ok) throw Error(path+' '+res.status);
}
const set = (key,value)=>post('setting',{key,value});
const feed = values=>post('signals',{mode:'manual',values});
function stats(a) {
    a.sort((x,y)=>x-y);
    return [.5,.95,.99,1].map(p=>+a[Math.ceil(p*a.length)-1].toFixed(3));
}
async function run() {
    const file = process.argv[2], seconds = +(process.env.SECONDS_PER_THEME || 6);
    await set('byMode',false);
    await set('updateRate','fast');
    await feed({rpm:800});
    for (const theme of (process.argv.slice(3).length ? process.argv.slice(3) : ['m5','alpina','highway','vector','z_corsa'])) {
        const change = Date.now();
        await set('hudLayout',theme);
        await wait(3000);
        const start = Date.now();
        for (let i=0;i<seconds*20;i++) {
            const x = Math.abs(i%60-30)/30;
            await feed({rpm:800+6000*x,speed:180*x,gear:3,pause:i%120>=75 && i%120<85,
                mediaTitle:'Track '+Math.floor(i/40),cruise:{set:100,active:1}});
            if (i%120===90) for(let j=0;j<10;j++) await feed({rpm:j*600,speed:j*10});
            await wait(Math.max(0,start+50*(i+1)-Date.now()));
        }
        const end = Date.now();
        await post('drop-sockets');
        await wait(2600);
        const rows = fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse).filter(r=>r[0]>=change);
        const ticks = rows.filter(r=>r[1]==='_tick' && r[0]>=start && r[0]<end && r[2]===theme.replace(/^z_/,''));
        if (!ticks.length) throw Error('no ticks '+theme+' '+JSON.stringify(rows.slice(-2)));
        const gaps = ticks.slice(1).map((r,i)=>r[9]-ticks[i][9]);
        const longGaps = require('./gaps')(ticks);
        const active = rows.filter(r=>r[0]>=start && r[0]<end && r[1].startsWith('_'));
        const sum = i=>active.reduce((n,r)=>n+r[i],0);
        console.log(theme,JSON.stringify({ticks:ticks.length,ms:stats(ticks.map(r=>r[3])),gap:stats(gaps),long:longGaps.count,longGaps,
            msg:+(sum(4)/ticks.length).toFixed(2),writes:+(sum(5)/ticks.length).toFixed(2),Bps:Math.round(sum(6)/seconds),flushHz:Math.round(sum(5)/seconds),
            peak:Math.max(...active.map(r=>r[7])),rssMiB:Math.round(ticks.at(-1)[8]/1048576),
            events:['blocked','drain','_rebuildInner','connect'].map(k=>rows.filter(r=>r[1]===k).length),
            layers:(await (await fetch(url+'/scene')).json()).length}));
    }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
