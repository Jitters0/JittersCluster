'use strict';
/**
 * cartime.js - the car's real local time, for the theme clock (JittersCluster 1.3.5).
 *
 * The head unit's own Linux clock (Date.now()) is NOT the car's clock: on an X3 (Dec 12 2026) it was months off
 * ("10 Mar" while it was really December) though BMW's strip and the centre screen showed the right time. So the
 * theme clock can't be fixed with a time-zone offset; it needs the car's own clock.
 *
 * That comes from Harman's AutoTime service (com.harman.infotainment.systeminfrastructure.autotime.autotime.AutoTime,
 * instance "Inst1", field "current": { date: { year, month, day }, time: { hour, minute, second } }; found in
 * snorkmitzumi/idrive-apps, MIT). We keep the whole value, not just an offset, because the unit's date can be wrong
 * too, and tick it forward with the time elapsed since, on the monotonic clock (process.hrtime): the unit's Linux
 * clock is not only wrong, it jumps (a car's log, Dec 14 2026: back 452 days in one step while the app ran), so a
 * Date.now() delta across the jump moved the theme clock with it (1.3.12).
 * feed() takes the signal; now() gives the clock the car-local time. No value yet -> null, and the theme
 * falls back to the unit's clock and the "timeZone" setting. Plain Node 8 (the car's 8.16.2).
 */
const IFACE = 'com.harman.infotainment.systeminfrastructure.autotime.autotime.AutoTime';
const INSTANCE = 'Inst1';
const FIELD = 'current';

function num(x) { return typeof x === 'number' && isFinite(x); }
function mono() { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; }
function pad(x) { return (x < 10 ? '0' : '') + x; }

class CarTime {
    constructor(log) {
        this.log = log;
        this.baseMs = null;      // the car-local time as a UTC epoch (read back through getUTC*), at capture
        this.atMs = 0;           // mono() at capture
        this.logged = false;
        this.kombiMs = null;     // the cluster's shown time of day (ms since midnight), at kombiAt (mono())
        this.kombiAt = 0;
    }
    /** AutoTime.current from the car. */
    feed(v) {
        const date = v && v.date, time = v && v.time;
        if (!date || !time) return;
        const y = date.year, mo = date.month, d = date.day, h = time.hour, mi = time.minute;
        let s = time.second;
        if (!(num(y) && y >= 2000 && y <= 2199 && num(mo) && mo >= 1 && mo <= 12 && num(d) && d >= 1 && d <= 31
            && num(h) && h >= 0 && h <= 23 && num(mi) && mi >= 0 && mi <= 59)) {
            if (this.log) this.log.warn('cartime: AutoTime.current out of range: ' + JSON.stringify(v).slice(0, 200));
            return;
        }
        if (!(num(s) && s >= 0 && s < 60)) s = 0;
        this.baseMs = Date.UTC(y, mo - 1, d, h, mi, s);
        this.atMs = mono();
        if (!this.logged) { this.logged = true; if (this.log) this.log.info('cartime: AutoTime ' + y + '-' + pad(mo) + '-' + pad(d) + ' ' + pad(h) + ':' + pad(mi) + ' (the car\'s clock)'); }
    }
    /**
     * KombiIF.statusShowTimeDate: the time the instrument cluster itself shows (BMW's strip), in the car's own time
     * zone and summer time ({ displayHour, displayMinute, displaySecond, statusDisplayClockTimeDate: odd while it shows
     * the time, 15 not filled in }; cauliflowermossgrape's idrive7-apps kit/runtime/carclock.js, MIT). The user's X3
     * (Dec 14 2026): AutoTime.current came once as all zeros, and the unit's Linux clock was right one day, 11 h ahead
     * the next and 8 minutes slow after a restart, while the strip was right. So this wins over AutoTime for the time
     * of day; the date stays AutoTime's, or the fallback's (hud.js _localDate).
     */
    feedKombi(v) {
        const st = v && v.statusDisplayClockTimeDate, h = v && v.displayHour, mi = v && v.displayMinute;
        if (!num(st) || st === 15 || st % 2 !== 1 || !(num(h) && h >= 0 && h < 24 && num(mi) && mi >= 0 && mi < 60)) return;
        const s = num(v.displaySecond) && v.displaySecond >= 0 && v.displaySecond < 60 ? v.displaySecond : 0;
        const prev = this.kombiNow();
        this.kombiMs = ((h * 60 + mi) * 60 + s) * 1000;
        this.kombiAt = mono();
        // the cluster sends a whole minute (seconds 0): keep our seconds when that is the same minute, so the clock
        // doesn't stutter back
        if (prev && prev.h === h && prev.mi === mi && !num(v.displaySecond)) this.kombiMs += prev.s * 1000;
        if (!this.kombiLogged) { this.kombiLogged = true; if (this.log) this.log.info('cartime: the cluster shows ' + pad(h) + ':' + pad(mi) + ' (KombiIF statusShowTimeDate)'); }
    }
    kombiNow() {
        if (!num(this.kombiMs)) return null;
        const t = (this.kombiMs + (mono() - this.kombiAt)) % 86400000;
        return { h: Math.floor(t / 3600000), mi: Math.floor(t / 60000) % 60, s: Math.floor(t / 1000) % 60 };
    }
    available() { return this.baseMs !== null || num(this.kombiMs); }
    /** Car-local now as { y, mo (1..12), d, h, mi, s }, ticked with elapsed time, or null; y, mo and d are missing when
     * only the cluster's time of day is known. */
    now() {
        const k = this.kombiNow();
        if (this.baseMs === null) return k;
        const t = new Date(this.baseMs + (mono() - this.atMs));
        const out = { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
        if (k) { out.h = k.h; out.mi = k.mi; out.s = k.s; }
        return out;
    }
}

module.exports = { CarTime, IFACE, INSTANCE, FIELD };
