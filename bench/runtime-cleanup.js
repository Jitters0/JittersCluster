'use strict';
// Run against a clean build. Follow literal app imports, including lazy ones.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const js = path.resolve(process.env.BENCH_STAGE || 'dist/jitters_cluster', 'source/javascript');
const visited = new Set();
function visit(file) {
    if (visited.has(file)) return;
    // Optional HUD-only widget. Cluster ships no nav layout or Guidance proxy.
    if (file === 'nav.js' || file === 'hud_nav.js') return;
    visited.add(file);
    const src = fs.readFileSync(path.join(js,file),'utf8');
    const imports = /\brequire\(['"]\.\/([\w-]+)(?:\.js)?['"]\)/g;
    let match;
    while ((match = imports.exec(src))) visit(match[1]+'.js');
}
const layouts = path.resolve(__dirname,'../apps/jitters_cluster/hud/layouts');
for (const file of fs.readdirSync(layouts).filter(f=>f.endsWith('.json'))) {
    const layout = require(path.join(layouts,file));
    assert(!(layout.widgets || []).some(w=>w.type === 'nav'), file+' needs the optional HUD modules');
}
visit('app.js');
const shared = require('../apps/jitters_cluster/app.json').shared;
assert.deepStrictEqual(Array.from(visited).sort(), ['app.js'].concat(shared).sort());
assert(!fs.existsSync(path.join(js,'timeprobe.js')));

const Page = require(path.join(js,'page'));
const lines = ['cartime: AutoTime','time: old','cruise DDS2 waiting','runtime: other'];
const logView = {off:0, lines:lines.map(text=>({text,level:'INFO'}))};
const page = {logView,readLog(){},fullLogControls(){},logOffset(){return 0;},logFile(){return 'test.log';}};
const canvas = new Proxy({textWidth:s=>s.length*8},{get:(o,k)=>o[k] || (()=>{})});
function filtered(filter) {
    logView.filter = filter;
    Page.prototype.logTab.call(page,canvas,510);
    return logView.rows.map(r=>r.s);
}
assert.deepStrictEqual(filtered('time'),lines.slice(0,2));
assert.deepStrictEqual(filtered('cruise'),[lines[2]]);
assert.deepStrictEqual(filtered('all'),lines);
console.log(shared.length+' shared modules and log filters OK');

// Actual dashboard strings must fit at least one packaged face.
const text = require(path.join(js,'hud_text'));
function checkLabels(layout,id,labels) {
    const w = require(path.join(layouts,layout+'.json')).widgets.find(v=>v.id===id);
    for (const label of labels) {
        const fits = [w.font].concat(w.fit || []).some(name=>{
            const metrics = text.loadFont(name).metrics;
            return Array.from(label).every(c=>metrics.glyphs[c]) &&
                text.measure(label,name,w.spacing)<=w.w && metrics.cellHeight<=w.h;
        });
        assert(fits,layout+' '+id+': '+label);
    }
}
checkLabels('concept','strip_out_u',['°C','°F']);
checkLabels('highway','outside',['+21°','+115°','-34°']);
checkLabels('eco','stage',Array.from('PRNDSM'));
checkLabels('eco','ambient',['-20°C','+115°F']);
checkLabels('dewdrop','range',['999mi','1200km']);
console.log('temperature, gear and distance labels OK');
for (const name of ['night','luxe']) checkLabels(name,'stage',Array.from('PRNDSM'));
for (const name of ['radar','radarred','rain']) checkLabels(name,'gear',Array.from('PRN12345678'));
checkLabels('dewdrop','gear',['M1','S8','P']);
checkLabels('ribbon','avg',['100 km/h','60 mph']);
for (const name of ['leu','lus','leum3','lusm3']) checkLabels('e36',name+'_out',['-20','115']);
