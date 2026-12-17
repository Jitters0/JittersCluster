'use strict';
/**
 * Bakes M Dials' still parts into pictures, so the car's GPU only draws what moves (1.3.13):
 *
 *   - each dial's scale (the ticks, the white line, the inner double ring and its marks, the rim) as a one-channel
 *     picture, hud/art/m5-<id>.json: how bright each pixel is (its brightest colour channel, 0..255). The dial's
 *     shader (shaders.js M5DIAL) gives it back its colour by where it is (rim, line, ticks, ring, marks) and draws the
 *     needle, the hub and the redline itself;
 *   - the middle (the frame's lines, the road, the light under it) as three RGBA pictures, hud/sprites/m5-frame-*.json:
 *     the line on top, the lines along the bottom, and the road (only with the engine running).
 *
 * The pictures are the old shaders' own output: the bench's real layers (their uniforms as hud.js set them) are drawn
 * once more here in WebGL (headless Chromium, as the bench page), with the needle, the redline and the trail left out.
 *
 *   node bench/server.js &                     # with M Dials up (hudLayout m5) and the engine running (rpm > 100)
 *   node tools/bake_m5.js [http://localhost:8078] [us]   # once with the units metric, once US ("us": only m5-spd-us)
 *
 * The bench must still run the OLD layers (adial without "art", m5mid): run it on a checkout from before the bake
 * (git worktree add /tmp/old f1a7558), or with the layout's old widgets restored; the tool says what it found. Writes the json files and
 * /tmp/bake_m5/*.png to look at.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const http = require('http');
const { chromium } = require('playwright');
const shaders = require('../shared/shaders');

const BENCH = process.argv[2] || 'http://localhost:8078';
const US = process.argv[3] === 'us';     // the bench's units are US: only the speed dial's scale differs, baked as m5-spd-us
const ROOT = path.join(__dirname, '..');
const HUD = path.join(ROOT, 'apps/jitters_cluster/hud');
const OUT = '/tmp/bake_m5';
const layout = JSON.parse(fs.readFileSync(path.join(HUD, 'layouts/m5.json'), 'utf8'));
const byId = {};
layout.widgets.forEach((w) => { byId[w.id] = w; });

function get(url) {
    return new Promise((ok, no) => http.get(url, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => ok(b)); }).on('error', no));
}

const VS = 'attribute vec2 a_pos; varying vec2 v_uv; void main(){ v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5); gl_Position = vec4(a_pos, 0.0, 1.0); }';

/** Draws one effect layer in the page: { fs, w, h, uniforms {name: {v, type}} } -> straight RGBA rows, top first. */
async function draw(page, job) {
    const px = await page.evaluate(({ VS, job }) => {
        const cv = document.createElement('canvas');
        cv.width = job.w; cv.height = job.h;
        const gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: true });
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
        const p = gl.createProgram();
        gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, job.fs)); gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        gl.useProgram(p);
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(p, 'a_pos'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
            const info = gl.getActiveUniform(p, i), name = info.name.replace(/\[0\]$/, '');
            const u = job.uniforms[name], l = gl.getUniformLocation(p, info.name);
            if (!u) continue;
            const v = new Float32Array(u.v);
            const T = info.type;
            if (T === gl.FLOAT) gl.uniform1fv(l, v);
            else if (T === gl.FLOAT_VEC2) gl.uniform2fv(l, v);
            else if (T === gl.FLOAT_VEC3) gl.uniform3fv(l, v);
            else if (T === gl.FLOAT_VEC4) gl.uniform4fv(l, v);
        }
        gl.viewport(0, 0, job.w, job.h);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const out = new Uint8Array(job.w * job.h * 4);
        gl.readPixels(0, 0, job.w, job.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
        const rows = new Uint8Array(out.length), st = job.w * 4;
        for (let y = 0; y < job.h; y++) rows.set(out.subarray((job.h - 1 - y) * st, (job.h - y) * st), y * st);
        return Array.from(rows);
    }, { VS, job });
    return Buffer.from(px);
}

/** A plain RGBA PNG (to look at the pictures). */
function savePng(file, w, h, rgba) {
    const crcT = [];
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
    const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
    fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

function clone(u) { const o = {}; Object.keys(u).forEach((k) => { o[k] = { v: u[k].v.slice(), type: u[k].type }; }); return o; }

/** The bounding box of the pixels with any alpha, padded. */
function bbox(px, w, h, pad) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function crop(px, w, b) {
    const out = Buffer.alloc(b.w * b.h * 4);
    for (let y = 0; y < b.h; y++) px.copy(out, y * b.w * 4, ((b.y + y) * w + b.x) * 4, ((b.y + y) * w + b.x + b.w) * 4);
    return out;
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const scene = JSON.parse(await get(BENCH + '/scene'));
    const find = (w) => scene.find((l) => l.kind === 'effect' && l.x === w.x && l.y === w.y && l.w === w.w && l.h === w.h);
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage();
    await page.setContent('<html><body></body></html>');
    const report = [];

    // the dials: everything but the needle, the hub, the redline and the trail; the marks red (the engine running)
    for (const id of US ? ['spd'] : ['spd', 'rev', 'fuelg', 'oilg']) {
        const w = byId[id], l = w && find(w);
        if (!l || !l.uniforms.u_rim) throw new Error('no old adial layer for "' + id + '" on the bench (run it on the old layout)');
        const u = clone(l.uniforms);
        u.u_m5.v[0] = 1; u.u_m5.v[1] = -1;            // marks red; the dial without the needle and its hub
        u.u_a.v[2] = 0; u.u_a.v[3] = 2;               // no redline
        if (u.u_pt) u.u_pt.v[3] = 0;                  // no path
        if (u.u_nt) u.u_nt.v[0] = 0;
        const px = await draw(page, { fs: shaders.adial, w: l.w, h: l.h, uniforms: u });
        const r8 = Buffer.alloc(l.w * l.h), view = Buffer.alloc(l.w * l.h * 4);
        for (let i = 0; i < l.w * l.h; i++) {
            const a = px[i * 4 + 3] / 255;
            const v = Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) * a;     // what shows over black
            r8[i] = Math.round(v);
            view[i * 4] = view[i * 4 + 1] = view[i * 4 + 2] = r8[i]; view[i * 4 + 3] = 255;
        }
        const name = 'm5-' + id + (US ? '-us' : '');
        fs.mkdirSync(path.join(HUD, 'art'), { recursive: true });
        fs.writeFileSync(path.join(HUD, 'art', name + '.json'), JSON.stringify({ name, w: l.w, h: l.h, source: 'tools/bake_m5.js from shaders.js ADIAL (' + id + ')', z: zlib.deflateSync(r8, { level: 9 }).toString('base64') }));
        savePng(path.join(OUT, name + '.png'), l.w, l.h, view);
        report.push(name + ': ' + l.w + 'x' + l.h + ' R8');
    }

    if (US) { await browser.close(); console.log(report.join('\n')); return; }
    // the middle: three pictures of the old M5MID, each with its own lines
    const fw = byId.frame, fl = fw && find(fw);
    if (!fl || !fl.uniforms.u_ln) throw new Error('no old m5mid layer for "frame" on the bench');
    const lines = (fw.lines || []).length, off = fw.offLines;
    const parts = [
        { name: 'm5-frame-top', from: 0, to: 2, extra: false },
        { name: 'm5-frame-bottom', from: 2, to: off, extra: false },
        { name: 'm5-frame-road', from: off, to: lines, extra: true }
    ];
    const placed = {};
    for (const p of parts) {
        const u = clone(fl.uniforms);
        ['u_ln', 'u_lc', 'u_lf'].forEach((k) => {
            const a = fl.uniforms[k].v.slice(p.from * 4, p.to * 4);
            while (a.length < 128) a.push(0);
            u[k].v = a;
        });
        u.u_nl.v = [p.to - p.from];
        if (!p.extra) { u.u_el.v = [0, 0, 0, 0]; u.u_fc.v = [0, 0, 0]; }
        const px = await draw(page, { fs: shaders.m5mid, w: fl.w, h: fl.h, uniforms: u });
        const b = bbox(px, fl.w, fl.h, 1);
        const c = crop(px, fl.w, b);
        fs.writeFileSync(path.join(HUD, 'sprites', p.name + '.json'), JSON.stringify({ name: p.name, w: b.w, h: b.h, tintable: false, source: 'tools/bake_m5.js from shaders.js M5MID (lines ' + p.from + '..' + (p.to - 1) + (p.extra ? ', the light and the floor' : '') + ')', z: zlib.deflateSync(c, { level: 9 }).toString('base64') }));
        savePng(path.join(OUT, p.name + '.png'), b.w, b.h, c);
        placed[p.name] = { x: fl.x + b.x, y: fl.y + b.y, w: b.w, h: b.h };
        report.push(p.name + ': ' + b.w + 'x' + b.h + ' RGBA at ' + (fl.x + b.x) + ',' + (fl.y + b.y));
    }
    await browser.close();
    console.log(report.join('\n'));
    console.log(JSON.stringify(placed));
})().catch((e) => { console.error(e.stack || e); process.exit(1); });
