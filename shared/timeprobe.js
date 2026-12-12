'use strict';
/**
 * timeprobe.js - where could the right time come from? (JittersCluster 1.3.3, a test)
 *
 * On an X3 (Dec 12 2026) the head unit's own clock, which our themes' {{time}} reads, said 10 Mar 22:08 while BMW's
 * strip and the centre screen showed the right time: the MGU's Linux clock is not the car's clock. No SOME/IP field
 * for the time is known yet, so once after each start this reads the unit's SOME/IP catalog
 * (/etc/oap/someip/someip-interfaces.json, the one the installer builds the app's interface configs from) and logs
 * every interface member whose name says time, date or clock, as "time: ..." lines (Settings > Log > Time), together
 * with what the unit's clock says. Reads a file; asks the car nothing. Plain Node 8.
 */
const fs = require('fs');

const CATALOG = '/etc/oap/someip/someip-interfaces.json';
const WORD = /time|date|clock/i;
const SKIP = /timeout|timer|lifetime|runtime|update|validat|candidate|intermediate/i;
const IFACE = /^[a-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+){2,}$/;
const MAX = 120;

function probe(log, file) {
    file = file || CATALOG;
    log.info('time: the head unit\'s clock says ' + new Date().toISOString() + ' (UTC)');
    let db;
    try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { log.info('time: can\'t read ' + file + ': ' + e.message); return []; }
    const found = [], seen = {};
    // every key path; the nearest key above that looks like an interface name ("de.bmw.x.Y") is its interface
    const walk = (v, iface, depth) => {
        if (!v || typeof v !== 'object' || depth > 12 || found.length >= MAX) return;
        Object.keys(v).forEach((k) => {
            const sub = v[k];
            const here = IFACE.test(k) ? k : (sub && typeof sub === 'object' && typeof sub.name === 'string' && IFACE.test(sub.name) ? sub.name : iface);
            if (here !== iface && WORD.test(here) && !seen[here] && found.length < MAX) { seen[here] = true; found.push(here + ' (interface)'); }
            const name = Array.isArray(v) && sub && typeof sub.name === 'string' ? sub.name : k;
            if (here === iface && WORD.test(name) && !SKIP.test(name) && iface) {
                const key = iface + '.' + name;
                if (!seen[key] && found.length < MAX) { seen[key] = true; found.push(key); }
            }
            walk(sub, here, depth + 1);
        });
    };
    walk(db, null, 0);
    log.info('time: ' + found.length + ' catalog entries name the time, date or clock' + (found.length >= MAX ? ' (first ' + MAX + ')' : ''));
    found.forEach((k) => log.info('time: ' + k));
    return found;
}

module.exports = { probe, CATALOG };
