'use strict';
// Exercise the real reader with a synthetic native binding. No car access.
const assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs');
let availability, notify, finish, poll;
const p = {
    init:async()=>{},isAvailable:()=>true,
    subscribeToAvailability(fn){availability=fn;},
    subscribe(o){notify=o.onReceive;},
    getValue(){return new Promise(r=>{finish=r;});}
};
const mod={exports:{}};
const bindings={
    someip:{buildProxy:async()=>p},path:require('path'),
    fs:{readFileSync:()=>JSON.stringify({fields:{snapshot:{getter:{id:1}}}})}
};
vm.runInNewContext(fs.readFileSync('kit/runtime/signals.js','utf8'),{
    module:mod,__dirname,require:name=>bindings[name],setImmediate,
    setInterval(fn){poll=fn;}
});
const tick=()=>new Promise(r=>setImmediate(r));
async function run(){
    const events=[];
    await mod.exports.watch('fixture','1',{snapshot:v=>events.push(v)},null,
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
    console.log('ordered reads OK');
}
run();
