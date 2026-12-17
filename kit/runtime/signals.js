'use strict';
/**
 * signals.js - read live vehicle signals over SOME/IP.
 *
 * Interface configs come from the app's own oap_<uid>/someipInterfaces/,
 * which the installer generates from the app's manifest.json with BMW's own
 * generator (kit/tools/oapgen) against the unit's master catalog
 * /etc/oap/someip/someip-interfaces.json - exactly what MainApp does when it
 * installs an app. So any interface/field listed in app.json "signals" is
 * reachable, not just the trimmed MainApp subset.
 *
 *   const sub = await signals.watch('de.bmw.infotainment.vehicle.CDS', '1', {
 *       statusEngineSpeed2: (v) => rpm = v.actualValueRPMEngineCrankshaft,
 *   });
 *   sub.available  // true once the provider (the car) answers
 */
const fs = require('fs');
const path = require('path');

let someip = null;
try { someip = require('someip'); } catch (e) { /* host preview / not installed */ }

const APP_ROOT = path.resolve(__dirname, '..', '..', '..');
const DIRS = [path.join(APP_ROOT, 'someipInterfaces'), path.join(__dirname, '..', '..', 'someipdefs')];

// The native binding deadlocks (main thread stuck on a futex) when buildProxy/
// init run inline inside the app's promise chains next to the SDK's own SOME/IP
// traffic. The SDK always calls them from a fresh setImmediate tick, one at a
// time - do the same.
let chain = Promise.resolve();
function nativeTick(fn) {
    const run = () => new Promise((resolve, reject) => setImmediate(() => { try { Promise.resolve(fn()).then(resolve, reject); } catch (e) { reject(e); } }));
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
}

function loadConfig(iface) {
    const f = iface.replace(/\./g, '_') + '.json';
    for (const d of DIRS) {
        try { return JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch (e) { /* next */ }
    }
    throw new Error('no SOME/IP config for ' + iface + ' (add it to app.json "signals")');
}

/**
 * Build a proxy and subscribe to fields. handlers = { fieldName: fn(value) }.
 * Also does an initial getValue() for fields that have a getter, so values
 * show up without waiting for the next change.
 * opts.pollMs: also re-read those fields that often while the provider is available - for
 * fields a car may not notify (BMW's x_call only ever reads TPMS, it never subscribes).
 */
async function watch(iface, instance, handlers, log, opts) {
    const res = { iface, available: false, proxy: null, error: null, shutdown: () => Promise.resolve() };
    const report = opts && opts.onReadState || (() => {});
    if (!someip) { res.error = 'someip native module not available'; return res; }
    try {
        report('loading config');
        const cfg = loadConfig(iface);
        report('initializing proxy');
        const p = await nativeTick(() => someip.buildProxy(cfg, String(instance)).then((px) => px.init().then(() => px)));
        res.proxy = p;
        res.shutdown = () => Promise.resolve().then(() => p.shutdown && p.shutdown()).catch(() => {});
        const fields = Object.keys(handlers || {});
        // Opt-in snapshot consumers must not receive a late getter
        // response after disconnect or a newer notification.
        const revision = Object.create(null);
        let disconnected = false;
        const ordered = !!(opts && opts.onUnavailable);
        const availability = (a) => {
            res.available = !!a;
            disconnected = !a;
            if (a) {
                report('provider available');
                setImmediate(fetchAll);
            } else if (ordered) {
                fields.forEach((f) => { revision[f] = (revision[f] || 0) + 1; });
                opts.onUnavailable();
                report('provider unavailable');
            }
        };
        const fetchAll = () => fields.forEach((f) => {
            if (cfg.fields && cfg.fields[f] && cfg.fields[f].getter) {
                if (ordered && disconnected) return;
                const issued = revision[f] = (revision[f] || 0) + 1;
                const current = () => !ordered || (res.available && revision[f] === issued);
                try {
                    p.getValue(f, 3000).then((v) => {
                        if (current()) handlers[f](v);
                    }).catch(() => { if (current()) report('read failed'); });
                } catch (e) { if (current()) report('read failed'); }
            } else report('no getter');
        });
        await nativeTick(() => {
            try {
                return p.subscribeToAvailability(availability);
            } catch (e) { return null; /* older binding */ }
        });
        report(res.available ? 'provider available' : 'checking provider');
        for (const f of fields) {
            try {
                await nativeTick(() => p.subscribe({ name: f, onReceive: (v) => { try {
                    if (ordered && disconnected) return;
                    if (ordered) revision[f] = (revision[f] || 0) + 1;
                    handlers[f](v);
                } catch (e) { if (log) log.warn(iface + '.' + f + ': ' + e); } } }));
            } catch (e) {
                res.subscriptionFailed = true;
                if (log) log.warn('subscribe ' + iface + '.' + f + ': ' + e);
            }
        }
        // Snapshot readers can recover if the native availability event was missed.
        // isAvailable is a synchronous local proxy query, not a second subscription.
        if (opts && opts.recheckAvailability) {
            const check = () => {
                if (p.isAvailable) {
                    let up;
                    try { up = p.isAvailable(); } catch (e) { report('availability check failed'); return; }
                    if ((typeof up === 'boolean' || up === 0 || up === 1) && !!up !== res.available) return availability(up);
                }
                if (res.available) setImmediate(fetchAll);
                else report(p.isAvailable ? 'provider unavailable' : 'waiting for availability event');
            };
            check();
            if (opts.pollMs) setInterval(check, opts.pollMs);
        } else {
            if (p.isAvailable && p.isAvailable()) { res.available = true; disconnected = false; fetchAll(); }
            if (opts && opts.pollMs) setInterval(() => { if (res.available) setImmediate(fetchAll); }, opts.pollMs);
        }
    } catch (e) {
        res.error = String(e);
        if (log) log.warn('signals ' + iface + ': ' + e);
    }
    return res;
}

/** Call a method on an interface instance (e.g. UDS over InternalTasu). */
async function proxy(iface, instance) {
    if (!someip) throw new Error('someip native module not available');
    const cfg = loadConfig(iface);
    return nativeTick(() => someip.buildProxy(cfg, String(instance)).then((p) => p.init().then(() => p)));
}

/** Call a method on a proxy from proxy(); params = the method's argument struct. */
function call(p, method, params, timeoutMs) {
    return nativeTick(() => p.callMethod(method, params || {}, timeoutMs || 5000));
}

/**
 * Write a field that has a setter (e.g. ConditionBasedServicesLegacy.cBSReset) on a proxy from
 * proxy() or watch().proxy, as BMW's SDK does (_someIpProxy.setValue). value = the field's struct;
 * resolves when the provider took it. Needs "w" in the field's app.json flags, or the installer
 * leaves the setter out of the app's interface config.
 */
function set(p, field, value, timeoutMs) {
    return nativeTick(() => p.setValue(field, value, timeoutMs || 5000));
}

/** Subscribe to a broadcast/event or field on a proxy from proxy(). */
function on(p, name, fn, log) {
    return nativeTick(() => p.subscribe({ name, onReceive: (v) => { try { fn(v); } catch (e) { if (log) log.warn(name + ': ' + e); } } }));
}

/** Availability of a proxy's provider; fn(bool) on every change. */
function onAvailable(p, fn) {
    return nativeTick(() => { try { return p.subscribeToAvailability((a) => fn(!!a)); } catch (e) { return null; } })
        .then(() => { if (p.isAvailable && p.isAvailable()) fn(true); });
}

module.exports = { watch, proxy, call, set, on, onAvailable, loadConfig, hasNative: () => !!someip };
