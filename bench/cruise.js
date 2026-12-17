'use strict';
// node bench/cruise.js after the normal bench build
const assert = require('node:assert/strict');
const {Cruise} = require('../shared/cruise');
const Hud = require('../dist/'+(process.env.BENCH_APP || 'jitters_cluster')+'/source/javascript/hud');
let sub;
const signals = {watch(iface,instance,h,log,opts){sub={iface,instance,h,opts};}};
const c = new Cruise({signals},{info(){},warn(){assert.fail('watch');}});
const hud = {setting:()=> 'us', _us:()=>true, _cruiseNow:()=>c.now()};
const token = k=>Hud.prototype._token.call(hud,'cruise'+k);
const base = {ldmIconId:3,ldmIconState:2,ldmAccBars:4,speed:{unitFirstSpeed:2},
    ldmSetSpeed:{ldmSetSpeedValue:60,ldmSetSpeedColour:1}};
async function run(){
    await c.watch();
    assert.equal(sub.instance,'1');
    assert(sub.iface.endsWith('.DisplayDataServer2'));
    assert.equal(sub.opts.pollMs,5000);
    const feed=sub.h.functionalLibraryData;
    assert.equal(c.now(true),null);
    feed(base);
    assert(Math.abs(c.now().set-96.56064)<1e-9);
    assert.equal(c.now().dist,null);
    assert.equal(token('Set'),'60');
    assert.equal(token('Unit'),'MPH');
    hud.setting=()=> 'metric';
    assert.equal(token('Set'),'97');
    for(const state of ['STANDBY','ACTIVE','OVERRIDE']){
        for(let i=1;i<=4;i++){
            feed({...base,ldmIconId:'ACC_WITH_TARGET_OBJECT',ldmAccBars:i,ldmIconState:state,
                speed:{unitFirstSpeed:'KMH'},ldmSetSpeed:{ldmSetSpeedValue:80,ldmSetSpeedColour:state==='ACTIVE'?'ACTIVE_GREEN':'INACTIVE_GREY'}});
            assert.equal(c.now().active,state==='ACTIVE');
            assert.equal(token('Word'),'ACC '+i);
            assert.equal(token('Set'),'80');
            assert.equal(token('State'),state);
        }
    }
    for(const bad of [null,{}, {ldmIconState:0},{ldmIconState:'OFF'},{ldmIconState:99},{ldmIconId:'SLD'},
        {ldmIconId:2},{ldmIconId:4},{speed:{}},{ldmSetSpeed:{ldmSetSpeedValue:101,ldmSetSpeedColour:2}},
        {ldmSetSpeed:{ldmSetSpeedValue:65535,ldmSetSpeedColour:1}}]){
        feed(base);
        feed(bad===null?null:{...base,...bad,...(bad && !Object.keys(bad).length?{ldmIconState:null}:{})});
        assert.equal(c.now(),null);
        assert.equal(token('Set'),'');
    }
    feed(base);
    c.displayAt-=10001;
    assert.equal(c.now(),null);
    feed({displayedValueSpeed:80,unitSpeed:0});
    feed({statusDisplayGapInformation:2});
    assert.equal(c.now(),null);
    feed(base);
    sub.opts.onUnavailable();
    assert.equal(c.now(),null);
    feed(base);
    assert.equal(token('State'),'ACTIVE');
    console.log('DDS2 + Highway OK');
}
run();

// Accelerated source changes and stream gaps. Do not treat one unrelated
// field as a confirmation of an old DCC setpoint.
const stream = new Cruise({}, {info(){}});
stream.watching = true;
assert.match(stream.summary(), /waiting/);
for (let i=0; i<1000; ++i) {
    stream.takeDisplay(base);
    assert.match(stream.summary(), /^valid/);
    stream.takeDisplay([null, {ldmAccBars:2}, {ldmIconState:2}, {...base,ldmIconId:0}][i%4]);
    assert.equal(stream.now(),null);
    assert.match(stream.summary(), /unavailable|incomplete/);
}
stream.takeDisplay(base);
stream.displayAt -= 11000;
assert.match(stream.summary(), /stale/);
