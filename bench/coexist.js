'use strict';
const assert=require('node:assert/strict'), fs=require('fs'), path=require('path');
const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'jc-test-'));
process.env.SCREEN_DIR=dir;
const file=path.join(dir,'cluster.json');
try {
    for(const n of ['screen','z_screen']){
        const Screen=require('../shared/'+n);
        const screen=new Screen('cluster',null,console,()=>true,()=>{},()=>true);
        fs.writeFileSync(file,'{"on":true}');
        screen.beat();
        if(n==='screen') assert(screen.regularOn);
        screen.stop();
        assert.equal(fs.readFileSync(file,'utf8'),'{"on":true}');
        fs.writeFileSync(file,'{"on":false}');
        screen.beat();
        if(n==='screen') assert(!screen.regularOn);
    }
    console.log('heartbeat isolation OK');
} finally { fs.rmSync(dir,{recursive:true}); }
