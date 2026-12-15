'use strict';
/**
 * cruise.js - the cruise control's state for the Highway theme.
 *
 * DisplayDataServer2.functionalLibraryData carries the cluster's set speed, icon and ACC bars. The
 * catalog specifies UInt16 for the speed without a scale. Use the cluster's speed unit for this
 * display value and log it alongside the states so it can be checked against the cluster.
 * The fallback is Zeiger's reader (shared/z_hud.js _cruiseWatch / _cruiseIn, vucko-adv/apps, MIT).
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
const DISPLAY_IFACE = 'de.bmw.infotainment.displaydata.DisplayDataServer2';
const ICON = ['OFF', 'SLD', 'HDC', 'DCC', 'DCC_DEGRADED', 'ACC_WITHOUT_TARGET_OBJECT', 'ACC_WITH_TARGET_OBJECT'];
const ICON_STATE = ['OFF', 'STANDBY', 'ACTIVE', 'OVERRIDE', 'GO_REQUEST', 'BRAKE_ONLY', 'TAKE_OVER_REQUEST', 'WARNING_FOR_SLD'];
const BAR = ['NO_DISPLAY', 'DISTANCE_1', 'DISTANCE_2', 'DISTANCE_3', 'DISTANCE_4_RUEKO'];
const UNIT = ['OFF', 'KMH', 'MPH'];
const SPEED_COLOUR = ['OFF', 'ACTIVE_GREEN', 'INACTIVE_GREY'];
const STALE_MS = 10000;
const MAX_LOGS = 400;
const isNum = (v) => typeof v === 'number' && isFinite(v);
function enumValue(names, value) {
    if (typeof value === 'number') return names[value];
    return names.includes(value) ? value : undefined;
}
function monotonicMs() { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; }

class Cruise {
    constructor(ctx, log) {
        this.ctx = ctx;
        this.log = log;
        this.raw = {};          // the last value of each field@instance
        this.state = null;      // { on, active, set, dist }
        this.at = 0;            // when anything last came
        this.text = '';
        this.logs = 0;
        this.display = null;
        this.displayAt = null;
        this.displayText = '';
        this.displayLogs = 0;
    }

    /** Subscribe to every instance tried; whatever comes goes to take(). */
    watch() {
        const sig = this.ctx && this.ctx.signals;
        if (!sig || typeof sig.watch !== 'function') return;
        Promise.resolve().then(() => sig.watch(DISPLAY_IFACE, '1', {
            functionalLibraryData: (value) => this.takeDisplay(value),
        }, this.log, { pollMs: 5000 })).then(
            (res) => this.log.info('cruise: DisplayDataServer2: ' + (res && res.error ? res.error : 'watch ready')),
            (err) => this.log.warn('cruise: DisplayDataServer2: ' + err));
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

    /** Has any value for these fields ever arrived from the car? (used to decide whether to run the catalog dump) */
    heard() { return this.displayAt !== null || this.at > 0; }

    takeDisplay(value) {
        const v = value || {};
        const icon = enumValue(ICON, v.ldmIconId);
        const state = enumValue(ICON_STATE, v.ldmIconState);
        const bars = enumValue(BAR, v.ldmAccBars);
        const rawUnit = v.speed && v.speed.unitFirstSpeed;
        const unit = enumValue(UNIT, rawUnit);
        const rawSpeed = v.ldmSetSpeed && v.ldmSetSpeed.ldmSetSpeedValue;
        const rawColour = v.ldmSetSpeed && v.ldmSetSpeed.ldmSetSpeedColour;
        const colour = enumValue(SPEED_COLOUR, rawColour);
        const sample = JSON.stringify({ icon: v.ldmIconId, state: v.ldmIconState, bars: v.ldmAccBars, unit: rawUnit, speed: rawSpeed, colour: rawColour });
        if (sample !== this.displayText) {
            this.displayText = sample;
            if (++this.displayLogs <= MAX_LOGS) this.log.info('cruise: DisplayDataServer2 ' + sample);
        }
        if (!icon || !state) return;

        const acc = icon === 'ACC_WITHOUT_TARGET_OBJECT' || icon === 'ACC_WITH_TARGET_OBJECT';
        const cruise = acc || icon === 'DCC' || icon === 'DCC_DEGRADED';
        const active = state === 'ACTIVE';
        const visible = active || state === 'STANDBY' || state === 'OVERRIDE';
        const speed = isNum(rawSpeed) ? rawSpeed * (unit === 'MPH' ? 1.609344 : 1) : NaN;
        const dist = BAR.indexOf(bars);
        this.displayAt = monotonicMs();
        this.display = cruise && visible && colour && colour !== 'OFF' &&
            (unit === 'KMH' || unit === 'MPH') && speed >= 20 && speed <= 300
            ? { active, set: speed, dist: acc && dist > 0 ? dist : null }
            : null;
    }

    /** Fallback for the display interface used by Zeiger. */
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
        if (this.displayAt !== null && monotonicMs() - this.displayAt < STALE_MS) return this.display;
        const c = this.state && Date.now() - this.at < STALE_MS ? this.state : null;
        if (c && c.on) return { active: c.active !== false, set: c.set, dist: c.dist };
        if (!c && demo) return { active: true, set: 130, dist: null };
        return null;
    }
}

module.exports = { Cruise };
