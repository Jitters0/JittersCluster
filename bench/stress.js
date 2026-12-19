'use strict';
// Against an isolated bench. Wait for new refs and first pixels after each
// selection, not just HTTP 204 (delivery to the child is asynchronous).
const assert = require('node:assert/strict');
const url='http://127.0.0.1:'+(process.env.BENCH_PORT || 8078);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const scene=async()=> (await (await fetch(url+'/scene')).json());
async function post(path, data={}) {
    const r=await fetch(url+'/'+path,{method:'POST',body:JSON.stringify(data)});
    assert(r.ok);
}
const set=(key,value)=>post('setting',{key,value});
const panel=rows=>rows.filter(l=>l.target==='panel' && !['asset','font'].includes(l.kind));
async function until(check, label) {
    const start=Date.now();
    while(Date.now()-start<7000) {
        await wait(40);
        const rows=await scene();
        if(check(rows)) return rows;
    }
    throw Error('timeout '+label);
}
const off=async()=>{await set('hudLayout','off'); await until(a=>!panel(a).length,'BMW');};
async function load(theme, old) {
    if(theme) await set('hudLayout',theme); else await post('drop-sockets');
    const rows=await until(a=>{
        const ls=panel(a);
        const m5 = !theme || theme==='m5';
        if (m5 && ls.length < 18) return false;
        if (theme==='concept' && ls.filter(l=>l.binds && l.binds.u_lookup).length!==2) return false;
        if ((m5 || theme==='concept') && ls.some(l=>l.color_mask==='none' || l.opacity===0)) return false;
        if (ls.some(l=>l.state==='waiting' || l.state==='error')) return false;
        return ls.length && ls.every(l=>!old.has(l.key) && l.z!==99) && a.every(l=>!l.pending);
    },theme||'reconnect');
    await wait(theme && theme.startsWith('z_') ? 350 : 90);
    const final=await scene();
    assert(panel(final).length>=panel(rows).length,theme);
    return final;
}
function dials(rows,strip=true) {
    const layers=panel(rows), counts={};
    assert.equal(layers.filter(l=>l.kind==='effect' && l.z===6).length,2);
    const needle=rows.filter(l=>l.kind==='asset' && l.iw===768 && l.ih===48);
    assert.equal(needle.length,1);
    for (const l of layers) {
        counts[l.conn]=(counts[l.conn]||0)+1;
        assert(counts[l.conn]<=8,l.key);
        if (strip) assert(l.y+l.h<=660,l.key);
        if(l.z===6) assert.equal(l.binds.u_ntex,needle[0].key);
    }
}
async function run(){
    await post('signals',{mode:'manual',values:{rpm:900,speed:0}});
    for(const [k,v] of Object.entries({byMode:false,loadAnim:false,keepStrip:true,updateRate:'fast'}))await set(k,v);
    await wait(500);
    await off();
    if(['limited','refused'].includes(process.argv[2])){
        await set('hudLayout','z_corsa');
        if (process.argv[2]==='limited') await until(a=>panel(a).some(l=>l.state==='waiting'),'layer cap');
        else await until(a=>panel(a).length>0,'first accepted layers');
        // A denied layer permits two retries. An empty scene between
        // them does not count as a lasting return to stock.
        if (process.argv[2]==='refused') await wait(5700);
        await until(a=>!panel(a).length,'release partial Zeiger theme');
        await wait(1200);
        assert.equal(panel(await scene()).length,0);
        const rows = await load('m5',new Set());
        dials(rows);
        await off();
        return console.log('limited Zeiger fallback and M Dials recovery OK');
    }
    if(process.argv[2]==='variants'){
        for(const strip of [true,false])for(const units of ['us','metric'])for(const m of ['m5','x3m','x5m']){
            await set('keepStrip',strip);await set('units',units);await set('mModel',m);
            await wait(200);
            const rows=await load('m5',new Set());
            dials(rows,strip);
            console.log(strip,units,m,panel(rows).length);
            await off();
        }
        return;
    }
    const themes=require('../apps/jitters_cluster/app.json').settings.find(x=>x.key==='hudLayout')
        .options.map(o=>o[0]).filter(t=>!['off','grid','mapcal'].includes(t));
    let rows=[];
    const keys=()=>new Set(panel(rows).map(l=>l.key));
    const count=Number(process.argv[2]||500), drops=Number(process.argv[3]||100);
    for(let i=0;i<count;i++) {
        const t=i<themes.length?themes[i]:['m5','highway','concept','vector','m5','alpina'][i%6];
        rows=await load(t,keys());
        if(t==='m5') dials(rows);
        if (i<themes.length || (i+1)%25===0) console.log(i+1,t,panel(rows).length);
    }
    await off();
    rows=await load('m5',new Set());
    for(let i=0;i<drops;i++){
        rows=await load(null,keys()); dials(rows);
        if ((i+1)%10===0) console.log('reconnected',i+1);
    }
    await off();
    console.log('stress OK',count,drops);
}
run();
