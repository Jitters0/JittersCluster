'use strict';
// Highway uses one complete DDS2 snapshot. In catalog 0.1.0 XAD's
// displayedValueSpeed is not identified as a cruise setpoint and
// statusDisplayGapInformation is not a selected distance.
const DISPLAY_IFACE = 'de.bmw.infotainment.displaydata.DisplayDataServer2';
const ICON = ['OFF', 'SLD', 'HDC', 'DCC', 'DCC_DEGRADED', 'ACC_WITHOUT_TARGET_OBJECT', 'ACC_WITH_TARGET_OBJECT'];
const ICON_STATE = ['OFF', 'STANDBY', 'ACTIVE', 'OVERRIDE', 'GO_REQUEST', 'BRAKE_ONLY', 'TAKE_OVER_REQUEST', 'WARNING_FOR_SLD'];
const BAR = ['NO_DISPLAY', 'DISTANCE_1', 'DISTANCE_2', 'DISTANCE_3', 'DISTANCE_4_RUEKO'];
const UNIT = ['OFF', 'KMH', 'MPH'];
const SPEED_COLOUR = ['OFF', 'ACTIVE_GREEN', 'INACTIVE_GREY'];
const STALE_MS = 10000;

function enumValue(names, value) {
    if (Number.isInteger(value)) return names[value];
    return names.includes(value) ? value : undefined;
}
function monotonicMs() { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; }

class Cruise {
    constructor(ctx, log) {
        this.ctx = ctx;
        this.log = log;
        this.display = null;
        this.displayAt = null;
    }

    watch() {
        const sig = this.ctx && this.ctx.signals;
        if (!sig || !sig.watch || this.watching) return;
        this.watching = true;
        return Promise.resolve().then(() => sig.watch(DISPLAY_IFACE, '1', {
            functionalLibraryData: (v) => this.takeDisplay(v),
        }, this.log, {
            pollMs: 5000,
            recheckAvailability: true,
            onReadState: state => { this.readState = state; },
            onUnavailable: () => this.takeDisplay(null),
        })).then((res) => {
            this.subscriptionFailed = !!(res && res.subscriptionFailed);
            if (res && res.error) {
                this.readState = 'setup failed at ' + (this.readState || 'native binding');
                this.log.warn('cruise DDS2: ' + res.error);
            }
            else this.log.info('cruise DDS2 registered, awaiting data');
        }).catch((e) => {
            this.readState = 'watch failed';
            this.log.warn('cruise DDS2: ' + e);
        });
    }

    heard() { return this.displayAt !== null; }

    // A single bounded summary, only when Highway has requested this
    // source. Never log the payload, location or actual speed.
    summary() {
        if (!this.watching) return 'not subscribed';
        const detail = (this.readState ? ' / ' + this.readState : '') +
            (this.subscriptionFailed ? ' / subscribe failed' : '');
        if (this.unavailable) return 'unavailable' + detail;
        if (this.displayAt === null) return 'waiting for first sample' + detail;
        const age = Math.round(monotonicMs() - this.displayAt);
        const state = age < 0 || age >= STALE_MS ? 'stale' :
            this.display ? 'valid' : 'off or incomplete';
        return state + ', last sample ' + age + ' ms ago' + detail;
    }

    takeDisplay(value) {
        this.readState = null;
        this.display = null;
        this.unavailable = !value;
        if (!value) return;
        this.displayAt = monotonicMs();
        const v = value || {};
        const icon = enumValue(ICON, v.ldmIconId);
        const state = enumValue(ICON_STATE, v.ldmIconState);
        const bars = enumValue(BAR, v.ldmAccBars);
        const rawUnit = v.speed && v.speed.unitFirstSpeed;
        const unit = enumValue(UNIT, rawUnit);
        const rawSpeed = v.ldmSetSpeed && v.ldmSetSpeed.ldmSetSpeedValue;
        const rawColour = v.ldmSetSpeed && v.ldmSetSpeed.ldmSetSpeedColour;
        const colour = enumValue(SPEED_COLOUR, rawColour);
        const acc = icon === 'ACC_WITHOUT_TARGET_OBJECT' || icon === 'ACC_WITH_TARGET_OBJECT';
        const active = state === 'ACTIVE';
        const mode = [icon, state, unit, colour].join('/');
        if (mode !== this.mode) {
            this.mode = mode;
            this.log.info('cruise DDS2 mode ' + mode);
        }
        if (!acc && icon !== 'DCC') return;
        if (!active && state !== 'STANDBY' && state !== 'OVERRIDE') return;
        if (!colour || colour === 'OFF' || (active && colour !== 'ACTIVE_GREEN')) return;
        if (unit !== 'KMH' && unit !== 'MPH') return;
        if (!Number.isInteger(rawSpeed)) return;
        const set = unit === 'MPH' ? rawSpeed * 1.609344 : rawSpeed;
        if (set < 20 || set > 300) return;
        const gap = BAR.indexOf(bars);
        this.display = { active, state, set, acc, dist: acc && gap > 0 ? gap : null };
    }

    now() {
        if (this.displayAt === null) return null;
        const age = monotonicMs() - this.displayAt;
        return age >= 0 && age < STALE_MS ? this.display : null;
    }
}

module.exports = { Cruise };
