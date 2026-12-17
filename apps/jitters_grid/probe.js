'use strict';

// Summarize renderer observations only. No raw status, media or caller data.
class Probe {
    constructor() {
        this.samples = this.list = this.both = this.park = this.other = 0;
        this.parkEvent = this.layerLoss = false;
    }

    sample(text) {
        this.samples++;
        const row = id => {
            const m = new RegExp('^slot 0x' + id + ' status [1-9]\\d*:([^\\n]*)', 'im').exec(text);
            return m ? m[1] : '';
        };
        if (!/ 0x0*1000351 class \d+ map [12]\b/i.test(row('202'))) return;
        this.list++;
        const panel = /^target panel: slot 0x203 scene (0x[0-9a-f]+) 1920x720: (\w+)/im.exec(text);
        if (!panel) return;
        const scene = parseInt(panel[1], 16);
        const entries = / (0x[0-9a-f]+) class \d+ map (\d+)/ig;
        const slots = row('203');
        let m;
        while ((m = entries.exec(slots))) {
            if (parseInt(m[1], 16) !== scene) continue;
            if (panel[2] === 'shown' && /^[12]$/.test(m[2])) this.both++;
            else if (m[2] === '3' || panel[2] === 'parked') this.park++;
            else this.other++;
            return;
        }
    }

    result() {
        if (!this.samples) return 'No renderer status';
        if (!this.list) return 'No 202 list seen in ' + this.samples + ' samples';
        return '202: ' + this.list + ' | 203 shown ' + this.both + ', parked ' + this.park +
            ', other ' + this.other + ', ? ' + (this.list - this.both - this.park - this.other);
    }

    events() {
        return 'Panel parked: ' + (this.parkEvent ? 'seen' : 'unseen') +
            ' | Layer loss: ' + (this.layerLoss ? 'seen' : 'unseen');
    }
}
module.exports = Probe;
