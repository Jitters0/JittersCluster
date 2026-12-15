'use strict';
/**
 * diaglog.js - listen to everything that might matter, once, and write what comes to the full log (1.3.13, a test).
 *
 * The owner asked for one drive that answers every open question (Dec 14 2026: the car's clock, the cruise control,
 * calls, music, the gear), instead of a new build per question. The build (kit/tools/build.py expand_diag) runs on the
 * head unit, next to its SOME/IP catalog: for every app.json "diagSignals" pattern it adds the catalog's matching
 * interfaces to the manifest (every field with a notifier, every instance; "_optional", so the installer drops what it
 * can't make), and lists them in kit/diag-interfaces.json. 40 s after start this module watches all of them.
 *
 * Every value goes to the log at DEBUG, so only the full log (Settings > Log, the switch top right) keeps it: a field's
 * first value at once, then a changed value at most every MIN_GAP_MS (the newest one), at most LINES_PER_S lines a
 * second over all, each cut at MAX_CHARS. Lines: "diag: <Interface>/<instance>.<field> = <json>". Nothing is set or
 * called; the app's own watches are separate and untouched. Plain Node 8 (the car's 8.16.2).
 */
const fs = require('fs');
const path = require('path');

const START_MS = 40000;
const MIN_GAP_MS = 2000;
const LINES_PER_S = 40;
const MAX_CHARS = 900;

function mono() { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; }

class DiagLog {
    constructor(log) {
        this.log = log;
        this.fields = new Map();     // key -> { at, last, pending, timer }
        this.second = 0; this.inSecond = 0; this.dropped = 0;
    }

    /** A value of key ("Iface/inst.field"); logged now or later as the limits allow. */
    value(key, v) {
        let f = this.fields.get(key);
        if (!f) { f = { at: -Infinity, last: undefined, pending: undefined, has: false, timer: null }; this.fields.set(key, f); }
        f.pending = v; f.has = true;
        const wait = f.at + MIN_GAP_MS - mono();
        if (wait <= 0) this._flush(key, f);
        else if (!f.timer) { f.timer = setTimeout(() => { f.timer = null; this._flush(key, f); }, wait); if (f.timer.unref) f.timer.unref(); }
    }

    _flush(key, f) {
        if (!f.has) return;
        let text;
        try { text = JSON.stringify(f.pending); } catch (e) { text = String(f.pending); }
        f.has = false; f.pending = undefined;
        if (text === f.last) return;
        const now = mono(), sec = Math.floor(now / 1000);
        if (sec !== this.second) {
            if (this.dropped) this.log.debug('diag: ' + this.dropped + ' value(s) left out in the last second (over ' + LINES_PER_S + ' a second)');
            this.second = sec; this.inSecond = 0; this.dropped = 0;
        }
        if (this.inSecond >= LINES_PER_S) { this.dropped++; return; }
        this.inSecond++;
        f.last = text; f.at = now;
        this.log.debug('diag: ' + key + ' = ' + (text && text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) + ' ... (' + text.length + ' chars)' : text));
    }

    /** Watch every interface build.py listed (kit/diag-interfaces.json); none listed (a PC build): nothing. */
    start(signals) {
        let list = null;
        try { list = JSON.parse(fs.readFileSync(path.join(__dirname, 'kit', 'diag-interfaces.json'), 'utf8')); } catch (e) { list = null; }
        if (!list || !signals || !signals.watch) { this.log.info('diag: no interfaces to listen to (built without the unit\'s catalog)'); return; }
        const ifaces = Object.keys(list);
        this.log.info('diag: listening to ' + ifaces.length + ' interface(s) from ' + Math.round(START_MS / 1000) + ' s in; values at DEBUG, in the full log');
        const t = setTimeout(() => {
            ifaces.forEach((iface) => {
                const e = list[iface], short = iface.split('.').pop();
                (e.instances || ['1']).forEach((inst) => {
                    const handlers = {};
                    (e.fields || []).forEach((name) => { handlers[name] = (v) => this.value(short + '/' + inst + '.' + name, v); });
                    Promise.resolve().then(() => signals.watch(iface, inst, handlers, this.log)).then((s) => {
                        this.log.info('diag: ' + iface + ' instance ' + inst + ': ' + (s && s.error ? s.error : 'subscribed') + ' (' + (e.fields || []).length + ' fields: ' + (e.fields || []).join(', ').slice(0, 400) + ')');
                    }, (err) => this.log.info('diag: ' + iface + ' instance ' + inst + ': ' + (err && err.message || err)));
                });
            });
        }, START_MS);
        if (t.unref) t.unref();
    }
}

module.exports = { DiagLog };
