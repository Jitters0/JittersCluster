'use strict';
/**
 * cruise.js - the cruise control's state for hud.js (the Highway theme), from the reader Zeiger wrote for its own
 * engine (shared/z_hud.js _cruiseWatch / _cruiseIn, vucko-adv/apps, MIT; "0.50.6, a first try").
 *
 * NOT CONFIRMED ON A CAR. BMW's cluster draws its own cruise display from
 * de.bmw.dass.driverassistanceapplications.StatusDisplayXADAndSpeed (statusDisplayXAD, statusDisplaySpeed), but the
 * names of the fields inside are not known for a G20 and the catalog lists no instance, so every instance 1..4 is
 * subscribed (a G20 does not let them be read, Zeiger 0.50.7) and the values are recognised by their names:
 *   set speed  a "set / target / desired .. speed" between 20 and 300 (else any "speed" in the XAD field)
 *   distance   a "dist / gap / level / step" 1..6: the ACC's (none: a plain cruise control)
 *   active     an "activ / engag / regul / control" at 1 (holding the speed) or 0 (set but paused, after the brake)
 * Every change of the raw numbers is logged ("cruise raw: ..."), at most MAX_LOGS times, so the first drive with the
 * cruise control on shows what the car really sends. With nothing from the car the theme shows no cruise at all.
 *
 *   const c = new Cruise(ctx, log); c.watch();
 *   c.now(demo) -> { active, set (km/h), dist (null: no ACC) } or null (off, or nothing heard for STALE_MS)
 * Demo data (no car): holding 130 km/h, a plain cruise control.
 * Plain Node 8 (the car's 8.16.2).
 */
const IFACE = 'de.bmw.dass.driverassistanceapplications.StatusDisplayXADAndSpeed';
const FIELDS = ['statusDisplayXAD', 'statusDisplaySpeed'];
const INSTANCES = ['1', '2', '3', '4'];
const STALE_MS = 10000;
const MAX_LOGS = 400;
const isNum = (v) => typeof v === 'number' && isFinite(v);

class Cruise {
    constructor(ctx, log) {
        this.ctx = ctx;
        this.log = log;
        this.raw = {};          // the last value of each field@instance
        this.state = null;      // { on, active, set, dist }
        this.at = 0;            // when anything last came
        this.text = '';
        this.logs = 0;
    }

    /** Subscribe to every instance tried; whatever comes goes to take(). */
    watch() {
        const sig = this.ctx && this.ctx.signals;
        if (!sig || typeof sig.watch !== 'function') return;
        INSTANCES.forEach((inst) => {
            const h = {};
            FIELDS.forEach((f) => {
                h[f] = (v) => { try { this.take(f + '@' + inst, v); } catch (e) { this.log.warn('cruise: ' + e); } };
            });
            Promise.resolve(sig.watch(IFACE, inst, h, this.log))
                .then((res) => this.log.info('cruise: ' + IFACE.split('.').pop() + ' instance ' + inst + ': ' + (res && res.error ? res.error : 'subscribed')))
                .catch((e) => this.log.info('cruise: instance ' + inst + ': ' + e));
        });
    }

    /** One field's value: every number in it by its path, the set speed, distance and active flag found by name. */
    /** Has any value for these fields ever arrived from the car? (used to decide whether to run the catalog dump) */
    heard() { return this.at > 0; }

    take(src, v) {
        this.raw[src] = v;
        this.at = Date.now();
        const flat = {};
        const walk = (x, k) => {
            if (x === null || x === undefined) return;
            if (typeof x === 'number' || typeof x === 'boolean') { flat[k] = +x; return; }
            if (typeof x === 'object' && !Buffer.isBuffer(x)) Object.keys(x).forEach((kk) => walk(x[kk], k ? k + '.' + kk : kk));
        };
        Object.keys(this.raw).sort().forEach((k) => walk(this.raw[k], k));
        const keys = Object.keys(flat);
        const find = (re, ok, pref) => {
            const ks = keys.filter((k) => re.test(k) && ok(flat[k]));
            return ks.filter((k) => pref && pref.test(k))[0] || ks[0];
        };
        const setK = find(/(set|target|desired|wish|soll).*speed|speed.*(set|target|desired|wish|soll)/i, (n) => n >= 20 && n <= 300)
            || find(/speed|velocity|geschw/i, (n) => n >= 20 && n <= 300, /XAD/);
        const distK = find(/dist|gap|interval|level|step|abstand/i, (n) => n >= 1 && n <= 6);
        const actK = find(/activ|engag|regul|control/i, (n) => n === 1 || n === 0);
        const c = {
            set: setK ? Math.round(flat[setK]) : null,
            dist: distK ? Math.max(1, Math.min(4, Math.round(flat[distK]))) : null,
            active: actK ? flat[actK] === 1 : null,
        };
        c.on = isNum(c.set);
        this.state = c;
        const text = keys.map((k) => k + '=' + flat[k]).join(' ');
        if (text !== this.text) {
            this.text = text;
            if (++this.logs <= MAX_LOGS) {
                this.log.info('cruise raw: ' + text.slice(0, 900) + ' -> set ' + c.set + ' (' + setK + '), distance ' + c.dist
                    + ' (' + distK + '), active ' + c.active + ' (' + actK + ')');
            }
        }
    }

    /** The cruise control now, or null: off, or nothing heard for STALE_MS. demo: no car data (holding 130). */
    now(demo) {
        const c = this.state && Date.now() - this.at < STALE_MS ? this.state : null;
        if (c && c.on) return { active: c.active !== false, set: c.set, dist: c.dist };
        if (!c && demo) return { active: true, set: 130, dist: null };
        return null;
    }
}

module.exports = { Cruise };
