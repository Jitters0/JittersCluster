'use strict';
// No commands, no logging of payloads. All seven interfaces use instance 1
// in the owner's catalog. LDM, FAS and XAD have notifications only.
const sources = [
    ['DDS2', 'de.bmw.infotainment.displaydata.DisplayDataServer2', 'functionalLibraryData'],
    ['DDS', 'de.bmw.infotainment.displaydataserver.DisplayDataServer', 'functionalLibraryData'],
    ['LDM', 'de.bmw.dass.driverassistanceapplications.TrafficSignDisplayControl', 'displayDriverAssistanceLongitudinal'],
    ['FAS', 'de.bmw.infotainment.fasus.FASuS', 'displayDriverAssistenceSystemLongitudinalGuidance'],
    ['XAD', 'de.bmw.dass.driverassistanceapplications.StatusDisplayXADAndSpeed', 'statusDisplayXAD', 'statusDisplaySpeed'],
    ['AD', 'de.bmw.dass.driverassistanceapplications.MultimodalControlDriverAssistance', 'functionAvailabilityDriverAssistance'],
    ['REF', 'de.bmw.infotainment.vehicle.Vehicle2', 'statusCarSpeed2']
];

const ddsIcons = {0:'OFF', 1:'DCC', 2:'DCC assist', 3:'ACC', 4:'ACC assist', 5:'ACC auto', 6:'HDC', 7:'SLD'};
const ddsStates = {0:'OFF', 1:'ACTIVE', 2:'OVERRIDE', 3:'STANDBY', 4:'CRITICAL', 5:'BRAKE ONLY'};
const dds2Icons = ['OFF','SLD','HDC','DCC','DCC degraded','ACC','ACC target'];
const dds2States = ['OFF','STANDBY','ACTIVE','OVERRIDE','GO','BRAKE ONLY','TAKE OVER','SLD warning'];
function label(names, value) {
    if (Number.isInteger(value)) return names[value] || '?';
    if (typeof value !== 'string') return '?';
    const key = value.replace(/^LDM_(SYM_)?/, '').replace(/_/g, ' ');
    if (key === 'NONE') return 'OFF';
    if (key === 'UEBERTRETEN') return 'OVERRIDE';
    if (key === 'ACC WITHOUT TARGET OBJECT') return 'ACC';
    if (key === 'ACC WITH TARGET OBJECT') return 'ACC target';
    return Object.values(names).find(s => s.toUpperCase() === key) || '?';
}

// Presence/shape only. Legacy HUD units and AD scaling are unverified.
function shape(v, invalid) {
    if (!Number.isInteger(v) || v < 0 || v >= invalid) return '?';
    return v === 0 ? 'zero' : 'present';
}
function longitudinal(v) {
    const names = ['KEINE_LAENGSDYNAMIKFUNKTION_AKTIV','XCC_AKTIV','HDC_AKTIV','SLD_AKTIV'];
    return ['OFF','XCC','HDC','SLD'][Number.isInteger(v) ? v : names.indexOf(v)] || '?';
}
function describe(key, v) {
    if (key === 'LDM') {
        const d = v.dispRequestedSpeed || {};
        const codes = ['NO_DISP_OF_REQUESTED_SPEED','DISP_OF_REQUESTED_SPEED_STANDBY','DISP_OF_REQUESTED_SPEED_ACTIVE'];
        const state = d.dispRequestedSpeedStatus;
        const status = ['OFF','STANDBY','ACTIVE'][Number.isInteger(state) ? state : codes.indexOf(state)] || '?';
        return longitudinal(v.activeFuncLongitudinal) + '/' + status + ' flag ' +
            (Number.isInteger(v.invalidFlag) ? v.invalidFlag : '?') + ' req ' + shape(v.valueRequestedSpeed,65535);
    }
    if (key === 'FAS') return longitudinal(v.activeFunctionDriverAssistenceSystemLDM) +
        ' req ' + shape(v.valueRequestSpeed,4095);
    if (key === 'DDS2') return label(dds2Icons,v.ldmIconId) + '/' + label(dds2States,v.ldmIconState) +
        ' set ' + shape(v.ldmSetSpeed && v.ldmSetSpeed.ldmSetSpeedValue,65535);
    if (key === 'DDS') return label(ddsIcons,v.ldmSym) + '/' + label(ddsStates,v.ldmSymColor) +
        ' HUD ' + shape(v.cruiseCtrlSpeedHUD,65535);
    if (key === 'AD') return (v.valueSetSpeed === 4095 ? 'default' : shape(v.valueSetSpeed,4095));
    return 'received';
}

function run(sig, text, done) {
    let active = true, elapsed = 0;
    const rows = sources.map(([key, name, ...fields]) => ({
        key, name, fields, state:'starting', seen:new Set(), read:false, errors:0
    }));
    const extra = {XAD:'-', AD:'-', REF:'-'};
    function compact(r) {
        if (r.seen.size) {
            let code = 'OK';
            if (r.key === 'XAD') {
                const [xad, speed] = r.fields;
                code = (r.seen.has(xad) ? 'X' : '-') + (r.seen.has(speed) ? 'S' : '-');
            } else if (r.key === 'AD') code = r.detail;
            return code + (r.down ? '*' : '');
        }
        if (r.subError) return 'sub';
        if (r.state === 'no config') return 'cfg';
        if (r.state === 'proxy failed') return 'err';
        if (r.errors) return 'fail';
        if (r.noGetter) return 'no getter';
        if (r.up) return 'idle';
        return r.state === 'offline' ? 'off' : '?';
    }
    function detail(r) {
        let line = r.state;
        if (r.seen.size) {
            line = r.detail + (r.read ? ' R' : '') + (r.event ? ' N' : '');
            if (r.down) line += ' (lost)';
        } else if (r.up) {
            line = r.errors ? 'read failed' : r.getting ? 'reading' : 'online, no samples';
        }
        if (r.subError) line += ' / sub failed';
        if (r.noGetter) line += ' / no getter';
        return line;
    }
    function report(r) {
        const short = r.key in extra;
        const line = short ? compact(r) : detail(r);
        if (line === r.last) return;
        r.last = line;
        if (!short) return text(r.key, r.key + '  ' + line);
        extra[r.key] = line;
        text('EXTRA','XAD ' + extra.XAD + '   AD ' + extra.AD + '   Vehicle2 ' + extra.REF);
    }
    function receive(r, field, v, event) {
        if (!active || !v || typeof v !== 'object') return;
        r.seen.add(field);
        if (event) { r.event = true; r.revision++; } else r.read = true;
        r.detail = describe(r.key,v);
    }
    function close(p) {
        if (p && p.shutdown) Promise.resolve().then(() => p.shutdown()).catch(() => {});
    }
    function available(r, up) {
        if (!active) return;
        if (up !== r.up) r.revision++;
        r.up = up;
        r.down = !up;
        r.state = up ? 'online' : 'offline';
    }
    function poll(r) {
        const p = r.proxy;
        if (!active || !p || !r.ready) return;
        if (p.isAvailable) {
            try { available(r, !!p.isAvailable()); }
            catch (e) { r.state = 'availability error'; }
        }
        if (!r.up || r.getting || !r.canRead) return;
        const rev = r.revision;
        r.getting = true;
        Promise.resolve().then(() => p.getValue(r.fields[0],3000)).then(v => {
            if (active && r.up && rev === r.revision) receive(r,r.fields[0],v,false);
        }).catch(() => { if (active && rev === r.revision) r.errors++; }).then(() => { r.getting = false; });
    }
    async function connect(r) {
        let cfg;
        try { cfg = sig.loadConfig(r.name); }
        catch (e) { r.state = 'no config'; return; }
        const fields = cfg.fields || {};
        const readable = !['LDM','FAS','XAD'].includes(r.key);
        r.canRead = readable && !!(fields[r.fields[0]] && fields[r.fields[0]].getter);
        r.noGetter = readable && !r.canRead;
        r.revision = 0;
        try {
            const p = await sig.proxy(r.name,'1');
            if (!active) return close(p);
            r.proxy = p;
            r.state = 'no availability';
            try { await sig.onAvailable(p, up => available(r,!!up)); }
            catch (e) { r.state = 'availability error'; }
            for (const f of r.fields) {
                if (!active) return;
                if (!fields[f]) { r.subError = true; continue; }
                try { await sig.on(p,f,v => receive(r,f,v,true)); }
                catch (e) { r.subError = true; }
            }
            r.ready = true;
            poll(r);
        } catch (e) { r.state = 'proxy failed'; }
    }
    function stop() {
        if (!active) return;
        active = false;
        clearInterval(timer);
        rows.forEach(r => { close(r.proxy); report(r); });
        text('STATUS', elapsed >= 40 ? 'Done - R read, N notification' : 'Stopped');
        done();
    }
    text('STATUS','Checking 40 s');
    rows.forEach(r => { report(r); connect(r); });
    const timer = setInterval(() => {
        elapsed++;
        if (elapsed >= 40) return stop();
        if (elapsed % 5 === 0) {
            rows.forEach(poll);
            text('STATUS','Checking ' + (40-elapsed) + ' s');
        }
        rows.forEach(report);
    },1000);
    return {stop};
}
module.exports = {run, sources, describe};
