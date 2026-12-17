'use strict';
/**
 * fulllog.js - the app's full log, for sending whole to someone who reads it off the car.
 *
 * The usual log (data/<app id>.log, mgu.js fileLog) keeps only the app's info lines and up, and rotates at 256 KB, so
 * a drive's worth soon drops out of it. While the full log is on, every line goes to data/<app id>-full.log as well:
 * the app's own (debug too), the SDK's (all levels) and console.log / warn / error from the shared modules. Turned
 * on and off with the hidden setting "fullLog" (Settings > Full log on the app's page), so it survives a restart and
 * catches the next start from its first line.
 *
 * Lines are kept in memory and written once a second in the background (synchronously at exit, when turned off or
 * cleared), not one write per line. The file goes on to
 * <name>.1 at MAX bytes, the older .1 dropped, so it never takes more than 2 x MAX on the disk. clear() deletes
 * both and starts again.
 *
 * Node 8 on the car: no optional chaining, no fs.promises.
 */
const fs = require('fs');

const MAX = 8 * 1024 * 1024;        // one file; with its .1 at most 16 MB (app.json maxDiskUsage is 64 MB)
const FLUSH_MS = 1000;
const LINE_MAX = 16 * 1024;         // a longer line is cut (the status blocks are a few KB)
const BUFFER_MAX = 512 * 1024;      // written at once past this, without waiting for the timer

class FullLog {
    /** file: the full log's path; header(): text for the first line after it is turned on or cleared */
    constructor(file, header) {
        this.file = file;
        this.old = file + '.1';
        this.header = header || (() => '');
        this.on = false;
        this.buf = [];
        this.bytes = 0;
        this.timer = null;
        this.written = 0;            // size of this.file as far as we know (stat once, then counted)
        this.listeners = [];
    }

    /** Every line, with its level (INFO, DEBUG, SDK_INFO, CONSOLE, ...): kept only while on. */
    line(level, msg) {
        if (!this.on) return;
        msg = String(msg);
        // one runaway line must not fill the file: a 1.3.11 car wrote 47 KB lines a few times a second and the 16 MB held
        // only the last 7 minutes of the drive
        if (msg.length > LINE_MAX) msg = msg.slice(0, LINE_MAX) + ' ... (' + (msg.length - LINE_MAX) + ' more characters)';
        const s = new Date().toISOString() + ' ' + level + ' ' + msg + '\n';
        this.buf.push(s);
        this.bytes += s.length;
        if (this.bytes > BUFFER_MAX && !this.busy) this.flushLater();
        else if (!this.timer) {
            this.timer = setTimeout(() => { this.timer = null; this.flushLater(); }, FLUSH_MS);
            if (this.timer.unref) this.timer.unref();
        }
    }

    /**
     * Write what is kept in the background (the timer's and the full buffer's way): a synchronous write of up to 512 KB
     * once a second ran on the thread that updates the cluster. One write at a time; clear() meanwhile drops it.
     */
    flushLater() {
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        if (this.busy || !this.buf.length) return;
        const text = this.buf.join(''), gen = this.gen || 0;
        this.buf = []; this.bytes = 0;
        this.busy = true;
        const done = () => {
            this.busy = false;
            if (this.buf.length && !this.timer) { this.timer = setTimeout(() => { this.timer = null; this.flushLater(); }, FLUSH_MS); if (this.timer.unref) this.timer.unref(); }
        };
        const append = () => {
            if ((this.gen || 0) !== gen) { done(); return; }
            fs.appendFile(this.file, text, (e) => { if (!e) this.written += Buffer.byteLength(text); done(); });
        };
        if (this.written < MAX) { append(); return; }
        this.written = 0;
        fs.unlink(this.old, () => fs.rename(this.file, this.old, () => append()));
    }

    /** Write what is kept (sync: also called at exit). */
    flush() {
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        if (!this.buf.length) return;
        const text = this.buf.join('');
        this.buf = []; this.bytes = 0;
        try {
            if (this.written >= MAX) {
                try { fs.unlinkSync(this.old); } catch (e) { /* none yet */ }
                try { fs.renameSync(this.file, this.old); } catch (e) { /* gone (cleared over SSH) */ }
                this.written = 0;
            }
            fs.appendFileSync(this.file, text);
            this.written += Buffer.byteLength(text);
        } catch (e) { /* data dir not writable (host preview) */ }
    }

    _measure() {
        try { this.written = fs.statSync(this.file).size; } catch (e) { this.written = 0; }
    }

    /** Turn it on or off (the "fullLog" setting's listener). */
    set(on, why) {
        on = !!on;
        if (on === this.on) return;
        if (on) {
            this._measure();
            this.on = true;
            this.line('INFO', 'full log on' + (why ? ' (' + why + ')' : '') + ': ' + this.header());
        } else {
            this.line('INFO', 'full log off');
            this.flush();
            this.on = false;
        }
        this._changed();
    }

    /** Delete it (and its .1) and start again; while on, a new first line goes in at once. */
    clear() {
        this.buf = []; this.bytes = 0;
        this.gen = (this.gen || 0) + 1;      // a background write still on its way is dropped
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        [this.file, this.old].forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* none */ } });
        this.written = 0;
        if (this.on) { this.line('INFO', 'full log cleared: ' + this.header()); this.flush(); }
        this._changed();
    }

    /** Bytes on the disk (both files) and kept in memory. */
    size() {
        let n = this.bytes;
        [this.file, this.old].forEach((f) => { try { n += fs.statSync(f).size; } catch (e) { /* none */ } });
        return n;
    }

    onChange(fn) { this.listeners.push(fn); }
    _changed() { this.listeners.forEach((fn) => { try { fn(this.on); } catch (e) { /* a listener's own problem */ } }); }
}

FullLog.MAX = MAX;
module.exports = { FullLog };
