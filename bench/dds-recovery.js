const vm=require('vm'),fs=require('fs'),assert=require('assert');
let up=false, poll,notify,availability,reads=0,fail=false;
const p={init:async()=>{},isAvailable:()=>up,subscribeToAvailability(fn){availability=fn},subscribe(o){notify=o.onReceive},
getValue:async()=>{reads++;if(fail) throw Error('timeout');return {ldmIconId:3,ldmIconState:2,speed:{unitFirstSpeed:1},ldmSetSpeed:{ldmSetSpeedValue:80,ldmSetSpeedColour:1}}}};
const mod={exports:{}};
const bindings={someip:{buildProxy:async()=>p},path:require('path'),fs:{readFileSync:()=>JSON.stringify({fields:{functionalLibraryData:{getter:{id:1}}}})}};
vm.runInNewContext(fs.readFileSync('kit/runtime/signals.js','utf8'),{module:mod,__dirname,require:n=>bindings[n],setImmediate,setInterval(fn){poll=fn;}});
const {Cruise}=require(process.cwd()+'/shared/cruise');
const c=new Cruise({signals:mod.exports},{info(){},warn(){}});
async function tick(){poll();await new Promise(r=>setImmediate(r));}
(async()=>{
 await c.watch();
 await tick();assert.equal(reads,0);
 up=true;
 await tick();console.log('missed callback:',reads,c.summary());
 assert.equal(c.now().set,80);
 up=false;await tick();assert.equal(c.now(),null);
 notify({});assert.equal(c.now(),null);
 up=true;fail=true;await tick();assert.match(c.summary(),/read failed/);
 fail=false;await tick();assert.equal(c.now().set,80);
 availability(false);assert.equal(c.now(),null);
 console.log('DDS2 recovery OK');
})().catch(e=>{console.error(e.message);process.exitCode=1});
