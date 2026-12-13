'use strict';
/**
 * z_engine.js - Zeiger's themes inside JittersCluster.
 *
 * Zeiger (https://github.com/vucko-adv/apps, MIT, Copyright (c) 2026 vucko-adv) is a cluster app of its own, built
 * on an older bimmer-lab engine and grown far past it: its themes are pictures drawn in a design tool, needles and
 * segment bars cut from them, start animations, BC pages, and many more things its engine (z_hud.js) does that ours
 * (hud.js) does not. So its engine comes along whole (shared/z_*.js, its data in apps/jitters_cluster/zhud/) rather
 * than its themes being redrawn on ours, and runs beside ours in the same app:
 *
 *   - A Zeiger theme is a JittersCluster theme named "z_<its name>" (z_vfd, z_apex, ...). While one is chosen,
 *     hud.js draws nothing (as for "off") and calls show(<its name>); any other choice calls show(null).
 *   - The Zeiger engine is made the first time one of its themes shows and then kept: show(null) turns it to its
 *     own "off" (nothing drawn, its connections to cluster-render kept), so the next switch is quick.
 *   - It reads the app's own settings through a proxy (ZSettings): "hudLayout" is the theme hud.js asked for, the
 *     drive mode lists are not its business (hud.js chose already), "stripClear" (leave BMW's bottom strip, Zeiger's
 *     name) is JittersCluster's "keepStrip"; everything else is the setting of that name in app.json, where Zeiger's
 *     own ones (vfdColor, apexStyle, ...) are listed too. item() answers from Zeiger's own schema (z_spec.js), so its
 *     checks see the choices it knows.
 *   - Its own files (calibration, peaks, the screen memo) go in <data>/zeiger/; its cluster-render connections are
 *     called "<app id>_z..." so cluster-render tells them from ours.
 */
const fs = require('fs');
const path = require('path');

/** Keys hud.js decides, never handed to Zeiger as they are saved. */
const THEME_KEYS = ['hudLayout', 'inComfort', 'inSport', 'inEco', 'inHybrid', 'inElectric',
    'inComfortPlus', 'inComfortInd', 'inSportPlus', 'inSportInd', 'inEcoPlus', 'inEcoInd'];

/**
 * Zeiger's themes whose unit labels follow its "units" setting ({{u:speedLc}}, {{u:distLc}}). The others print
 * km/h, km and °C as text or in their pictures (Vintage, VFD, Dark Moon, Ember, Horizon, Corsa, Concours: Zeiger's
 * default is metric) while their numbers would follow the setting, so with JittersCluster's default "us" Ember read
 * miles as "km" and VFD °F as "°C". Those get metric whatever the setting says.
 */
const UNIT_THEMES = ['apex', 'cardata'];

class ZSettings {
    constructor(real, spec) {
        this.real = real;
        this.schema = spec.settings;
        this.layout = 'off';
        this.listeners = [];
        real.onChange((key) => {
            if (THEME_KEYS.indexOf(key) >= 0 || key === 'byMode') return;      // hud.js turns those into show()
            this._emit(key === 'keepStrip' ? 'stripClear' : key);
        });
    }

    _emit(key) { this.listeners.forEach((fn) => { try { fn(key); } catch (e) { /* a listener's own problem */ } }); }

    /** The theme to show ('off' for none): from hud.js. */
    setLayout(name) {
        if (name === this.layout) return;
        this.layout = name;
        this._emit('hudLayout');
    }

    get(key) {
        if (THEME_KEYS.indexOf(key) >= 0) return this.layout;
        if (key === 'byMode') return false;
        if (key === 'stripClear') return this.real.get('keepStrip') === true;
        if (key === 'units' && UNIT_THEMES.indexOf(this.layout) < 0) return 'metric';
        return this.real.get(key);
    }

    set(key, value) {
        if (THEME_KEYS.indexOf(key) >= 0 || key === 'byMode') return;      // its migrations of old theme names: not ours to save
        if (key === 'stripClear') { this.real.set('keepStrip', value === true); return; }
        if (this.real.item(key)) this.real.set(key, value);
    }

    /** Zeiger's own schema for a key (its choices); the theme lists only know Zeiger's themes. */
    item(key) {
        if (THEME_KEYS.indexOf(key) >= 0) {
            const s = this.schema.find((x) => x.key === key);
            // the theme hud.js asked for is always one of its choices
            return s && Object.assign({}, s, { options: [['off', 'Off']].concat(s.options.filter((o) => o[0] !== 'off')) });
        }
        return this.schema.find((x) => x.key === key) || null;
    }

    /** The BC button stepping a setting (Zeiger's "bcCycle") to its next choice. */
    cycle(key) {
        const s = this.item(key);
        if (!s || s.type !== 'choice' || !s.options || !s.options.length) return;
        const vals = s.options.map((o) => o[0]);
        const i = vals.indexOf(this.get(key));
        this.set(key, vals[(i + 1) % vals.length]);
    }

    onChange(fn) { this.listeners.push(fn); }
    display(key) { const s = this.item(key), v = this.get(key), o = s && (s.options || []).find((x) => x[0] === v); return o ? o[1] : String(v); }
}

class ZeigerEngine {
    /** ctx: the app's (hud.js's). log: where its lines go (prefixed "Zeiger:"). */
    constructor(ctx, log) {
        this.ctx = ctx;
        this.log = log;
        this.hud = null;
        this.failed = null;
        this.name = null;
    }

    /** Show Zeiger theme `name` (its own name: 'vfd', 'apex', ...), or nothing (null). */
    show(name) {
        this.name = name || null;
        if (!name && !this.hud) return;            // never shown: nothing to turn off
        // made with the theme already set: its first build is that theme (a change right after start built twice)
        if (!this.hud) { this._make(name); return; }
        this.settings.setLayout(name || 'off');
        // turned off for one of our themes: Zeiger drops its layers now, not 30 ms later (its _rebuildSoon), so ours,
        // built right after this, don't meet its pixel memory still in use (the Car test then the Calibration grid
        // lost a layer to "the service's pixel memory is full")
        if (!name && this.hud.rebuildT) {
            clearTimeout(this.hud.rebuildT); this.hud.rebuildT = null;
            try { this.hud._rebuild(); } catch (e) { this.log.warn('Zeiger: turning off: ' + (e && e.message || e)); }
        }
    }

    /** One status line for the page (null when no Zeiger theme shows). */
    statusText() {
        if (!this.name) return null;
        if (this.failed) return 'Zeiger engine failed: ' + this.failed;
        try { return this.hud && typeof this.hud.statusText === 'function' ? this.hud.statusText() : null; } catch (e) { return null; }
    }

    stop() {
        if (!this.hud) return;
        try { if (this.hud.wx) this.hud.wx.stop(); } catch (e) { /* stopping anyway */ }
        try { this.hud.stop(); } catch (e) { /* stopping anyway */ }
    }

    _make(first) {
        if (this.failed) return false;
        try {
            const spec = require('./z_spec');
            const HudApp = require('./z_hud');
            const log = prefixed(this.log, 'Zeiger: ');
            const dataDir = path.join(this.ctx.dataDir, 'zeiger');
            try { fs.mkdirSync(dataDir); } catch (e) { /* there already */ }
            this.settings = new ZSettings(this.ctx.settings, spec);
            this.settings.layout = first || 'off';
            const id = ((this.ctx.spec && this.ctx.spec.id) || 'jitters_cluster') + '_z';
            const zctx = {
                settings: this.settings, log, dataDir, signals: this.ctx.signals,
                spec: { id, config: spec.config, settings: spec.settings, version: spec.version },
                slow: this.ctx.slow,
            };
            const hud = new HudApp(zctx);
            // no hud.wx (Dec 12 2026): Dark Moon, Underpass and Mist show the car's outside temperature only, nothing is
            // fetched from the internet (Zeiger's z_weather.js and the app's "internet" are gone)
            hud.start();
            this.hud = hud;
            this.log.info('Zeiger engine ' + spec.version + ' started');
            return true;
        } catch (e) {
            this.failed = (e && e.message) || String(e);
            this.log.error('Zeiger engine failed to start: ' + (e && e.stack || e));
            return false;
        }
    }
}

function prefixed(log, p) {
    const out = {};
    ['info', 'warn', 'error', 'debug'].forEach((k) => {
        out[k] = (...a) => { if (typeof log[k] === 'function') log[k](p + a.map(String).join(' ')); };
    });
    return out;
}

module.exports = { ZeigerEngine, ZSettings };
