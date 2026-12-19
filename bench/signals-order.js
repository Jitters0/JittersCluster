'use strict';
// Exercise the real reader with a synthetic native binding. No car access.
const assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs');
let availability, notify, finish, poll, up=true, reads=0, closed=0, fail=false;
const p = {
    init:async()=>{},isAvailable:()=>up, shutdown(){closed++;},
    subscribeToAvailability(fn){availability=fn;},
    subscribe(o){notify=o.onReceive;},
    getValue(){reads++;if (fail) throw Error("sync read failure");return new Promise(r=>{finish=r;});}
};
const mod={exports:{}};
const bindings={
    someip:{buildProxy:async()=>p},path:require('path'),
    fs:{readFileSync:()=>JSON.stringify({fields:{snapshot:{getter:{id:1}}}})}
};
vm.runInNewContext(fs.readFileSync('kit/runtime/signals.js','utf8'),{
    module:mod,__dirname,require:name=>bindings[name],setImmediate,
    setInterval(fn){poll=fn; return 1;}, clearInterval(id){assert.equal(id,1);poll=null;}
});
const tick=()=>new Promise(r=>setImmediate(r));
async function run(){
    const events=[];
    const watch = await mod.exports.watch('fixture','1',{snapshot:v=>events.push(v)},null,
        {pollMs:5000,onUnavailable:()=>events.push('lost')});
    notify('OFF');
    finish('old ACTIVE');
    await tick();
    poll();
    await tick();
    availability(false);
    finish('stale');
    notify('stale');
    await tick();
    availability(true);
    await tick();
    finish('STANDBY');
    await tick();
    assert.deepEqual(events,['OFF','lost','STANDBY']);
    // A provider can change without the native callback arriving.
    up=false;
    poll(); await tick();
    assert.equal(watch.available,false);
    up=true;
    fail=true;
    poll(); await tick();
    fail=false;
    poll(); await tick();
    finish('new');
    await tick();
    assert.deepEqual(events,['OFF','lost','STANDBY','lost','new']);
    const count=reads;
    poll();
    await watch.shutdown();
    await watch.shutdown();
    availability(true);
    notify('late');
    await tick();
    assert.equal(poll,null);
    assert.equal(reads,count);
    assert.equal(closed,1);
    assert.equal(events.length,5);
    p.subscribeToAvailability = async()=>{throw Error('not supported');};
    up=false;
    const legacy = await mod.exports.watch('fixture','1',{snapshot:v=>events.push(v)},null,
        {pollMs:5000,onUnavailable:()=>events.push('lost')});
    assert.equal(legacy.error,null);
    assert.equal(reads,count);
    up=true;
    poll(); await tick();
    assert.equal(reads,count+1);
    finish('online');
    await tick();
    assert.equal(events[5],'online');
    await legacy.shutdown();
    assert.equal(closed,2);
    console.log('ordered reads, recovery and shutdown OK');
}
run();
