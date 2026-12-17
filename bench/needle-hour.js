'use strict';
// 1 hour + 10 seconds of synthetic monotonic time, not a real-time soak.
// Exercise the shipped handlers and layouts including renderer clock wrap.
const assert = require('node:assert/strict');
const P = require('../dist/jitters_cluster/source/javascript/hud').prototype;
const {widgets}=require('../apps/jitters_cluster/hud/layouts/m5.json');
let now=0, speed=0, rpm=0;
const hud=Object.assign(Object.create(P),{activeName:'m5', setting:k=>k==='units'?'metric':true,
    _engineOff:()=>false, _raw:k=>k==='rpm'?rpm:speed});
let sent=0;
const client={ready:true,curves:true,blocked:false,
    uniform(r,key,a){assert(a.every(Number.isFinite)); sent++;},
    animate(r,s){assert(!/NaN|Infinity/.test(s.keys)); sent++; return 1;},
    stop(){}};
const needles=['spd_n','rev_n'].map((id,i)=>({w:widgets.find(x=>x.id===id),c:client,ref:i+1}));
const original = process.hrtime;
let steps=0;
try {
    process.hrtime=()=>[Math.floor(now/1000),(now%1000)*1e6];
    for (; now<=3610000; now+=33) {
        const phase=steps++%180;
        const t=Math.abs(phase-90)/90;
        speed=phase===40 ? null : 320*t;
        rpm=phase===90 ? null : 7700*t;
        client.blocked=phase>=160 && phase<165;
        const before=sent;
        for (const x of needles) {
            hud._update(x,now,false);
            if(client.blocked) continue;
            if(x.path) {
                assert(x.path.a.every(n=>n>=0 && n<=1));
                if(speed===null) assert(x.path.a.every(n=>n===0));
            }
            const s=x.su && x.su.u_a;
            if(s) assert(s.from[2]>=0 && s.from[2]<=1 && s.to[2]>=0 && s.to[2]<=1);
        }
        if(client.blocked) assert.equal(sent,before);
    }
} finally {process.hrtime=original;}
assert(needles[0].path && needles[1].su.u_a);
console.log('accelerated needle steps',steps,'transport calls',sent);
