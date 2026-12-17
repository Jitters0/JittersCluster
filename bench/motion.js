'use strict';
const assert = require('node:assert/strict');
const P = require('../dist/'+(process.env.BENCH_APP || 'jitters_cluster')+'/source/javascript/hud').prototype;
const {nextPath,pathAt} = require('../shared/e36');
const {ClusterRender} = require('../shared/cluster_render_client');
const opts = {setting:()=>true};
const seq = [0,1,0.15,0.8,0.8,0.8,0,1];
let keys, last = 0, js = null, rawStep = 0, jsStep = 0;
const x = {ref:1,c:{curves:true,uniform(){},animate(r,o){keys=o.keys;return 1;},stop(){keys=null;}}};
const clock = process.hrtime;
try {
    let t=0;
    process.hrtime = ()=>[0,t*1e6];
    for (const to of seq) {
        const from = js ? pathAt(js,t/1000) : to;
        js = nextPath(js,t/1000,0,.07,to);
        for(let i=0;i<=100;i++) {
            const a=pathAt(js,(t+i)/1000);
            assert(a>=Math.min(from,to)-1e-8 && a<=Math.max(from,to)+1e-8);
        }
        rawStep=Math.max(rawStep,Math.abs(to-last));
        jsStep=Math.max(jsStep,Math.abs(pathAt(js,(t+33)/1000)-from));
        P._su.call(opts,x,'u',[to]);
        if (keys) {
            const [a,b]=keys.split(' ').map(k=>Number(k.split(':')[1]));
            assert(a>=0 && a<=1 && b===to);
        }
        t+=to===0.15 ? 500 : 33;
        last=to;
    }
    P._su.call(opts,x,'u',[0],true);
    assert.equal(keys,null);
} finally { process.hrtime=clock; }
const h={_rpmIn:()=>6000,lastTickT:5000,rpmF:1200};
P._smoothRpm.call(h,100);
assert.equal(h.rpmF,1200);
h._rpmIn=()=>null;
P._smoothRpm.call(h,200);
assert.equal(h.rpmF,null);
const c=new ClusterRender('fixture');
c.ready=c.blocked=true;
const w={c,last:3};
for(let i=0;i<10000;i++) P._update.call({},w,i,false);
assert.equal(w.last,3);
assert.equal(c.pendingFrames.size,0);
let depth=0;
c.blocked=false;
c.sock={cork(){depth++;},uncork(){depth--;}};
assert.throws(()=>P._tick.call({clients:[c],_tickInner(){throw Error('test');}}),/test/);
assert.equal(depth,0);
console.log({rawStep,jsStep});
// Simulate a full socket. A thousand superseded frames occupy one
// entry, control traffic still passes and drain releases the newest.
c.connected=true;
c.blocked=true;
const writes=[];
c.sock={write(buf){writes.push(buf);return true;}};
c.layers.set(1,{kind:'video',opts:{vw:2,vh:2}});
for(let i=1;i<=1000;i++) assert(c.frame(1,Buffer.alloc(6,i%256),i));
assert.equal(c.pendingFrames.size,1);
c.status();
assert.equal(writes.length,1);
c.blocked=false;
c._pump();
assert.equal(c.pendingFrames.size,0);
assert.equal(writes[1].readUInt32LE(9),1000);
