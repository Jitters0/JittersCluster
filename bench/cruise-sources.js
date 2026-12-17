'use strict';
// Run with the built package. Only the SOME/IP binding and timer are synthetic.
const assert = require('assert'), path = require('path'), fs = require('fs'), vm = require('vm');
const stage = path.resolve(process.env.BENCH_STAGE || 'dist/jitters_cruise');
const js = path.join(stage,'source/javascript');
const {sources,describe} = require(path.join(js,'sources'));
const manifest = require(path.join(stage,'source/manifest.json'));
const hu = require('../kit/tools/hu-stub').headUnit(stage,{dataDir:process.env.BENCH_DATA});
const labels = {}, configs = {}, proxies = {}, reads = {};
hu.ctx.ui.text = (n,t) => { labels[n] = t; };
let rejectOld;
let scenario = 0, closed = 0, timer;
const real = process.argv.includes('real');
if (!real) {
    global.setInterval = (fn,ms) => { assert.equal(ms,1000); timer = fn; return 42; };
    global.clearInterval = n => { assert.equal(n,42); timer = null; };
}
for (const [key,name,...fields] of sources) {
    const spec = manifest.proxies[name];
    assert.equal(spec.instances,'1');
    assert.deepStrictEqual(Object.keys(spec.attributes).sort(),fields.slice().sort());
    const cfg = configs[name.replace(/\./g,'_')+'.json'] = {key,fields:{}};
    for (const f of fields) {
        assert.equal(spec.attributes[f],['LDM','FAS','XAD'].includes(key) ? 's':'rs');
        cfg.fields[f] = ['LDM','FAS','XAD'].includes(key) ? {} : {getter:{id:1}};
    }
}
const sample = {
    DDS2:{ldmIconId:3,ldmIconState:1,ldmSetSpeed:{ldmSetSpeedValue:123}},
    DDS:{ldmSym:'LDM_SYM_DCC',ldmSymColor:'LDM_STANDBY',cruiseCtrlSpeedHUD:123},
    AD:{valueSetSpeed:4095},REF:{speedVehicleCentreOfGravity:123}
};
const someip = {buildProxy: async (cfg,id) => {
    assert.strictEqual(id,'1');
    const k = cfg.key;
    if (scenario && k === 'DDS') throw Error('denied');
    const p = proxies[k] = {
        init:async()=>{}, up:k!=='DDS2', isAvailable(){return this.up;},
        subscribeToAvailability(cb){this.avail=cb;},
        subscribe({name,onReceive}){this[name]=onReceive;},
        async getValue(field,timeout){
            assert.equal(timeout,3000);
            assert(cfg.fields[field].getter);
            reads[k]=(reads[k]||0)+1;
            if (scenario === 2 && k === 'REF') return new Promise((resolve,reject)=>{rejectOld=reject;});
            if (scenario) throw Error('timeout');
            return sample[k];
        },
        shutdown(){closed++;}
    };
    return p;
}};
const binding = {exports:{}};
vm.runInNewContext(fs.readFileSync(path.join(js,'kit/signals.js'),'utf8'),{
    module:binding,__dirname:path.join(js,'kit'),setImmediate,
    require:n=>n==='someip'?someip:n==='fs'?{readFileSync:f=>{
        const cfg=configs[path.basename(f)];
        if (scenario === 1 && cfg.key==='AD') throw Error('missing');
        if (scenario === 2 && cfg.key==='AD') return JSON.stringify({key:'AD',fields:{functionAvailabilityDriverAssistance:{}}});
        return JSON.stringify(cfg);
    }}:require(n)
});
hu.ctx.signals=binding.exports;
const flush = async()=>{for(let i=0;i<45;i++) await new Promise(r=>setImmediate(r));};
const wait = ms=>new Promise(r=>setTimeout(r,ms));
async function test(){
    hu.start();
    assert.equal(Object.keys(proxies).length,0);
    hu.handlers.START();
    await flush();
    assert.equal(Object.keys(proxies).length,7);
    assert(!reads.DDS2);
    proxies.DDS2.up=true; // missed availability
    proxies.XAD.statusDisplayXAD({});
    proxies.XAD.statusDisplaySpeed({displayedValueSpeed:123});
    proxies.FAS.displayDriverAssistenceSystemLongitudinalGuidance({activeFunctionDriverAssistenceSystemLDM:1,valueRequestSpeed:4095});
    proxies.LDM.displayDriverAssistanceLongitudinal({activeFuncLongitudinal:'XCC_AKTIV',invalidFlag:0,
        dispRequestedSpeed:{dispRequestedSpeedStatus:1},valueRequestedSpeed:123});
    if (real) await wait(41000);
    else for(let i=0;i<40;i++){timer();await flush();}
    assert.equal(closed,7);
    assert.equal(reads.DDS2,7);
    assert.equal(reads.REF,8);
    assert(!reads.XAD);
    assert(labels.DDS2.includes('DCC/STANDBY'));
    assert(labels.DDS.includes('DCC/STANDBY'));
    assert(labels.EXTRA.includes('XAD XS   AD default   Vehicle2 OK'));
    assert(labels.FAS.includes('XCC req ?'));
    assert(labels.LDM.includes('XCC/STANDBY flag 0 req present N'));
    assert(!reads.LDM && !reads.FAS);
    assert(!JSON.stringify(labels).includes('123'));
    assert(labels.STATUS.startsWith('Done'));
    console.log(labels);
    assert.equal(describe('DDS',{ldmSym:7,ldmSymColor:1,cruiseCtrlSpeedHUD:0}),'SLD/ACTIVE HUD zero');
    assert.equal(describe('DDS2',{ldmIconId:0,ldmIconState:0}),'OFF/OFF set ?');
    scenario++;
    const old = proxies.XAD;
    hu.handlers.START();
    await flush();
    old.statusDisplaySpeed({});
    hu.handlers.START();
    await flush();
    assert.equal(closed,12);
    assert(labels.DDS.includes('proxy failed'));
    assert(labels.EXTRA.includes('AD cfg'));
    assert(labels.DDS2.includes('offline'));
    assert(labels.EXTRA.includes('Vehicle2 fail'));
    assert(!labels.EXTRA.includes('XAD XS'));
    assert.equal(labels.STATUS,'Stopped');
    scenario = 2;
    hu.handlers.START();
    await flush();
    proxies.REF.up=false;
    proxies.REF.avail(false);
    await flush();
    rejectOld(Error('old read'));
    await flush();
    hu.handlers.START();
    await flush();
    assert(labels.EXTRA.includes('AD no getter'));
    assert(labels.EXTRA.includes('Vehicle2 off'));
    assert.equal(closed,18);
    console.log('cruise probe OK');
}
test().catch(e=>{console.error(e);process.exit(1);});
