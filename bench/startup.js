'use strict';
// Each trial gets a fresh app process and settings. OS caches can stay warm.
// Measure protocol reception on the existing server, not physical scanout.
const fs = require('fs'), path = require('path'), os = require('os');
const { fork } = require('child_process');
const { once } = require('events');
const stage = path.resolve(process.argv[2] || 'dist/jitters_cluster');
const theme = process.argv[3] || 'm5';
if (!fs.existsSync(path.join(stage, 'meta.json'))) throw Error('Build a dist directory first');
async function trial() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jitters-start-'));
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({
        hudLayout: theme, units: process.env.BENCH_UNITS || 'us', byMode: false, loadAnim: process.env.BENCH_LOAD_ANIM !== '0', keepStrip: true, updateRate: 'fast', demo: 'off'
    }));
    const c = fork(path.join(__dirname, 'server.js'), [], {silent: true, env: {
        ...process.env, BENCH_PORT: process.env.BENCH_PORT || '18078',
        BENCH_STAGE: stage, BENCH_DATA: dir, BENCH_STARTUP: theme
    }});
    let log = '', timer;
    for (const pipe of [c.stdout, c.stderr]) pipe.on('data', chunk => log += chunk);
    try {
        const sample = await new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(Error('no complete panel')), 60000);
            c.once('message', resolve);
            c.once('exit', () => reject(Error('server stopped')));
        });
        if (!sample.layers || !sample.first || sample.pending || /protocol \[/.test(log)) throw Error(JSON.stringify(sample));
        if (!process.env.DETAIL) delete sample.textures;
        console.log(JSON.stringify({theme, ...sample}));
    } catch (e) {
        console.error(log.slice(-3000));
        throw e;
    } finally {
        clearTimeout(timer);
        if (c.exitCode === null && !c.signalCode) { c.kill(); await once(c, 'exit'); }
        fs.rmSync(dir, {recursive:true, force:true});
        if (process.env.DETAIL) console.error(log);
    }
}
(async () => { for (let i = 0; i < Number(process.argv[4] || 5); i++) await trial(); })();
