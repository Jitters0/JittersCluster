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

// For the cruise control (1.3.6): dump the driver-assistance interfaces whole, since the fields that carry the cruise
// state are not known. For every interface whose name matches ifaceRe, log its member / sub-field names.
const CRUISE_IFACES = /(\.dass\.|driverassistance|XADAndSpeed|cruise|speedlimit|speedlock|foresight|adas)/i;
const DUMP_MAX = 200;
function dump(log, ifaceRe, prefix, file) {
    file = file || CATALOG;
    ifaceRe = ifaceRe || CRUISE_IFACES;
    prefix = prefix || 'cruise';
    let db;
    try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { log.info(prefix + ': can\'t read ' + file + ': ' + e.message); return []; }
    const out = [];
    // the names beneath an interface node (its fields, methods and the members of their value types), to about 6 deep
    const members = (node) => {
        const names = {}, take = (x, depth) => {
            if (!x || typeof x !== 'object' || depth > 6) return;
            Object.keys(x).forEach((k) => {
                const sub = x[k];
                const nm = Array.isArray(x) && sub && typeof sub.name === 'string' ? sub.name : k;
                if (!IFACE.test(nm) && /^[A-Za-z]/.test(nm) && nm.length < 48) names[nm] = true;
                take(sub, depth + 1);
            });
        };
        take(node, 0);
        return Object.keys(names);
    };
    const seen = {};
    const walk = (v, depth) => {
        if (!v || typeof v !== 'object' || depth > 10 || out.length >= DUMP_MAX) return;
        Object.keys(v).forEach((k) => {
            const sub = v[k];
            if (IFACE.test(k) && ifaceRe.test(k) && !seen[k]) {
                seen[k] = true;
                out.push({ iface: k, members: members(sub) });
            }
            walk(sub, depth + 1);
        });
    };
    walk(db, 0);
    log.info(prefix + ': ' + out.length + ' interface(s) in the catalog match ' + ifaceRe);
    out.forEach((o) => {
        log.info(prefix + ': ' + o.iface);
        // the members in rows of a few, so a line fits the screen
        for (let i = 0; i < o.members.length; i += 4) log.info(prefix + ':   ' + o.members.slice(i, i + 4).join(', '));
    });
    return out;
}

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

// 1.3.13: the real interfaces, not their *Types packages. A car's 1.3.12 log: AutoTime.current came as all zeros and
// never again, and the cruise dump above listed 718 type definitions (DisplayDriverAssistanceLongitudinalStruct with
// valueRequestedSpeed and dispXCC among them) but not which interface's attribute carries them. These list the
// interfaces themselves with their attributes, broadcasts and methods.
const TIME_IFACES = /^(?!.*[Tt]ypes\.)(?=.*(autotime|timemanager|TimeManager|AutoTime))/;
const DASS_IFACES = /^(?!.*[Tt]ypes\.)(?=.*(driverassistanceapplications|DriverAssistanceApplications|XADAndSpeed))/;
// For a subscription the top-level names matter: an interface's attributes (broadcasts, methods) with their type's
// name, and its instances. Lists of { name, type } under the interface node (any key, two levels down) are printed as
// "<list>: <name> : <type>"; a key named like "instances" is printed whole.
function typeName(t) {
    if (typeof t === 'string') return t;
    if (t && typeof t === 'object') return typeof t.name === 'string' ? t.name : typeof t.type === 'string' ? t.type : typeof t.dataRef === 'string' ? t.dataRef : JSON.stringify(t).slice(0, 80);
    return String(t);
}
function topLevel(log, ifaceRe, prefix, file) {
    let db;
    try { db = JSON.parse(fs.readFileSync(file || CATALOG, 'utf8')); } catch (e) { return; }
    // the unit's catalog (kit/tools/build.py fit_to_unit): { interfaces: { <iface>: { fields: { <name>: { getter,
    // notifier, setter, type ... } }, methods, events } }, instanceIDs: { <iface>: { <name>: id } } }
    const have = db && typeof db.interfaces === 'object' ? db.interfaces : null, ids = (db && db.instanceIDs) || {};
    if (!have) { log.info(prefix + ': the catalog has no "interfaces" table'); return; }
    let n = 0;
    Object.keys(have).sort().forEach((iface) => {
        if (!ifaceRe.test(iface) || n >= 80) return;
        n++;
        const u = have[iface] || {};
        log.info(prefix + ': ' + iface + ' (attributes with types), instances ' + JSON.stringify(ids[iface] || null));
        ['fields', 'events', 'methods'].forEach((part) => {
            const x = u[part];
            if (!x || typeof x !== 'object') return;
            const items = Array.isArray(x) ? x.map((e) => [e && e.name, e]) : Object.keys(x).map((k) => [k, x[k]]);
            items.forEach((it) => {
                const d = it[1] && typeof it[1] === 'object' ? it[1] : {};
                const flags = ['getter', 'notifier', 'setter'].filter((k) => k in d).map((k) => k[0]).join('');
                const t = d.type !== undefined ? typeName(d.type) : d.dataRef !== undefined ? typeName(d.dataRef) : Object.keys(d).join('/');
                log.info(prefix + ':   ' + part + ': ' + it[0] + ' : ' + t + (flags ? ' [' + flags + ']' : ''));
            });
        });
    });
    log.info(prefix + ': ' + n + ' interface(s) with attributes listed');
}
function timeInterfaces(log, file) { topLevel(log, /autotime|timemanager|TimeManager|AutoTime|KombiIF|KombiInterface/, 'time', file); return dump(log, TIME_IFACES, 'time', file); }
function cruiseInterfaces(log, file) { topLevel(log, /\.dass\./, 'cruise', file); return dump(log, DASS_IFACES, 'cruise', file); }

module.exports = { probe, dump, timeInterfaces, cruiseInterfaces, CATALOG };
