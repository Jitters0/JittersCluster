'use strict';
/**
 * Draws text into a widget's RGBA buffer from the pre-baked bitmap fonts in
 * hud/fonts/ (made on the Mac by tools/bake_fonts.py; the car does no font
 * rasterizing). Each font is JSON: glyph metrics plus the atlas as one alpha
 * byte per pixel (base64). We tint the coverage with the requested colour.
 *
 *   drawText(boxW, boxH, text, { font, color, align, spacing, glow }) -> RGBA Buffer (boxW*boxH*4)
 *
 * align: 'left' | 'center' | 'right' within the box; x shifts the start (px). The text's cell top sits at
 * the box top (y = 0). spacing: extra px between characters. glow: 0..1, a soft
 * halo in the same colour under the text (the HUD look); 0 = none.
 * Output is straight (non-premultiplied) RGBA, as cluster-render image layers take it.
 */
const data = require('./hud_data');

const loadedFonts = new Map();
const warnedMissing = new Set();

function loadFont(name) {
    if (loadedFonts.has(name)) return loadedFonts.get(name);
    const metrics = data.json('fonts/' + name + '.json');
    if (!metrics || !metrics.glyphs || !metrics.alpha) throw new Error('font "' + name + '" is missing from hud/fonts');
    const alpha = Buffer.from(metrics.alpha, 'base64');
    if (alpha.length !== metrics.width * metrics.height) throw new Error('font "' + name + '": atlas size does not match');
    const font = { width: metrics.width, alpha, metrics: { size: metrics.size, cellHeight: metrics.cellHeight, baseline: metrics.baseline, glyphs: metrics.glyphs } };
    loadedFonts.set(name, font);
    return font;
}

function glyphOf(font, ch) {
    const g = font.metrics.glyphs[ch];
    if (g) return g;
    if (!warnedMissing.has(ch)) { warnedMissing.add(ch); console.warn('[hud_text] font has no glyph for ' + JSON.stringify(ch)); }
    return font.metrics.glyphs[' '] || { x: 0, y: 0, w: 0, h: 0, ox: 0, advance: 0 };
}

/** Width in px of `text` in `fontName` with `spacing`. */
function measure(text, fontName, spacing) {
    const font = loadFont(fontName);
    const chars = String(text).split('');
    let w = 0;
    chars.forEach((ch, i) => { w += glyphOf(font, ch).advance + (i < chars.length - 1 ? (spacing || 0) : 0); });
    return w;
}

/** Coverage mask (boxW*boxH bytes) of the text laid out in the box. */
function mask(boxW, boxH, text, opts) {
    const font = loadFont(opts.font);
    const spacing = opts.spacing || 0;
    const out = Buffer.alloc(boxW * boxH, 0);
    const width = measure(text, opts.font, spacing);
    let pen = (opts.x || 0) + (opts.align === 'right' ? boxW - width : opts.align === 'center' ? Math.round((boxW - width) / 2) : 0);
    const offY = opts.offsetY || 0;
    for (const ch of String(text)) {
        const g = glyphOf(font, ch);
        const x0 = Math.round(pen + g.ox);       // spacing can be fractional: snap each glyph to a pixel
        for (let y = 0; y < g.h; y++) {
            const dy = y + offY;
            if (dy < 0 || dy >= boxH) continue;
            const srcRow = (g.y + y) * font.width + g.x;
            const dstRow = dy * boxW;
            for (let x = 0; x < g.w; x++) {
                const dx = x0 + x;
                if (dx < 0 || dx >= boxW) continue;
                const a = font.alpha[srcRow + x];
                if (a > out[dstRow + dx]) out[dstRow + dx] = a; // overlapping cells: keep the stronger ink
            }
        }
        pen += g.advance + spacing;
    }
    return out;
}

/** Separable box blur on a coverage mask, radius r, `passes` times (~gaussian at 3). */
function blur(src, w, h, r, passes) {
    let a = Buffer.from(src);
    let b = Buffer.alloc(a.length);
    const n = 2 * r + 1;
    for (let p = 0; p < passes; p++) {
        for (let y = 0; y < h; y++) {           // horizontal
            const row = y * w;
            let sum = 0;
            for (let x = -r; x <= r; x++) sum += a[row + Math.min(w - 1, Math.max(0, x))];
            for (let x = 0; x < w; x++) {
                b[row + x] = (sum / n) | 0;
                sum += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
            }
        }
        for (let x = 0; x < w; x++) {           // vertical
            let sum = 0;
            for (let y = -r; y <= r; y++) sum += b[Math.min(h - 1, Math.max(0, y)) * w + x];
            for (let y = 0; y < h; y++) {
                a[y * w + x] = (sum / n) | 0;
                sum += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
            }
        }
    }
    return a;
}

function drawText(boxW, boxH, text, opts) {
    return tint(mask(boxW, boxH, text, opts), boxW, boxH, opts);
}

/** Colour a coverage mask (plus optional glow) into straight RGBA. opts: color, color2 (bottom, for a gradient), glow, font. */
function tint(m, boxW, boxH, opts) {
    const color = opts.color || [255, 255, 255, 255];
    let halo = null;
    const glow = opts.glow || 0;
    if (glow > 0) {
        const r = Math.max(2, Math.round(loadFont(opts.font).metrics.size / 24));
        halo = blur(m, boxW, boxH, r, 2);
    }
    const out = Buffer.alloc(boxW * boxH * 4, 0);
    const ca = color[3] / 255;
    const c2 = opts.color2;          // optional: the colour at the bottom of the box (a top-to-bottom gradient)
    let rowC = color, row = -1;
    for (let i = 0; i < m.length; i++) {
        let a = m[i] / 255;
        if (halo) a = a + (1 - a) * (halo[i] / 255) * glow; // glyph over its own halo
        if (a <= 0) continue;
        if (c2) {
            const y = Math.floor(i / boxW);
            if (y !== row) { row = y; const f = boxH > 1 ? y / (boxH - 1) : 0; rowC = [0, 1, 2].map((j) => Math.round(color[j] + (c2[j] - color[j]) * f)); }
        }
        const o = i * 4;
        out[o] = rowC[0]; out[o + 1] = rowC[1]; out[o + 2] = rowC[2];
        out[o + 3] = Math.round(a * ca * 255);
    }
    return out;
}

/**
 * An RGBA picture (straight, w x h) scaled by k about its centre into a new buffer, bilinear per channel; what falls
 * outside is cut and what comes from outside is 0 (M Dials' swelling scale numbers). Byte for byte the old per-pixel
 * closure version, with the source columns / rows and their weights worked out once per call instead of per channel.
 */
function scale(src, w, h, k) {
    const out = Buffer.alloc(w * h * 4, 0), cx = (w - 1) / 2, cy = (h - 1) / 2;
    const xo0 = new Int32Array(w), xo1 = new Int32Array(w), fxs = new Float64Array(w);
    for (let x = 0; x < w; x++) {
        const sx = cx + (x - cx) / k, x0 = Math.floor(sx);
        fxs[x] = sx - x0;
        xo0[x] = x0 >= 0 && x0 < w ? x0 * 4 : -1;          // -1: off the picture, reads 0
        xo1[x] = x0 + 1 >= 0 && x0 + 1 < w ? (x0 + 1) * 4 : -1;
    }
    for (let y = 0; y < h; y++) {
        const sy = cy + (y - cy) / k, y0 = Math.floor(sy), fy = sy - y0;
        const r0 = y0 >= 0 && y0 < h ? y0 * w * 4 : -1, r1 = y0 + 1 >= 0 && y0 + 1 < h ? (y0 + 1) * w * 4 : -1;
        for (let x = 0; x < w; x++) {
            const fx = fxs[x], a0 = xo0[x], a1 = xo1[x], o = (y * w + x) * 4;
            for (let c = 0; c < 4; c++) {
                const p00 = r0 < 0 || a0 < 0 ? 0 : src[r0 + a0 + c], p10 = r0 < 0 || a1 < 0 ? 0 : src[r0 + a1 + c];
                const p01 = r1 < 0 || a0 < 0 ? 0 : src[r1 + a0 + c], p11 = r1 < 0 || a1 < 0 ? 0 : src[r1 + a1 + c];
                out[o + c] = Math.round((p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy);
            }
        }
    }
    return out;
}

/** Drops every loaded font atlas (they load again when a widget next draws with them). */
function clearCache() { loadedFonts.clear(); warnedMissing.clear(); }

/** An RGBA picture (straight alpha, w x h) turned clockwise by `deg` about its centre, bilinear, same size (the corners that leave the box are lost). */
function rotate(buf, w, h, deg) {
    const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), cx = w / 2, cy = h / 2;
    const out = Buffer.alloc(w * h * 4, 0);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
            const sx = cs * dx + sn * dy + cx - 0.5, sy = -sn * dx + cs * dy + cy - 0.5;       // the source point of this pixel
            const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
            let r = 0, g = 0, b = 0, al = 0;
            for (let j = 0; j < 4; j++) {
                const xx = x0 + (j & 1), yy = y0 + (j >> 1);
                if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                const wt = ((j & 1) ? fx : 1 - fx) * ((j >> 1) ? fy : 1 - fy), o = (yy * w + xx) * 4, wa = wt * buf[o + 3];
                r += buf[o] * wa; g += buf[o + 1] * wa; b += buf[o + 2] * wa; al += wa;
            }
            if (al <= 0) continue;
            const o = (y * w + x) * 4;
            out[o] = Math.round(r / al); out[o + 1] = Math.round(g / al); out[o + 2] = Math.round(b / al); out[o + 3] = Math.round(al);
        }
    }
    return out;
}

/** A flat coverage mask (sw x sh, the text centred in it) bent round a circle into an ow x oh box: the mask's middle row follows
 *  the circle of radius r about (cx, cy) (box px), its middle column sits at `deg` (clockwise from 12 o'clock), the text reads
 *  clockwise with the tops of the letters outward (the M5's km/h and 1/min x 1000 along their dials). Bilinear. */
function bend(m, sw, sh, ow, oh, cx, cy, r, deg) {
    const out = Buffer.alloc(ow * oh, 0);
    const a0 = deg * Math.PI / 180;
    for (let y = 0; y < oh; y++) {
        for (let x = 0; x < ow; x++) {
            const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
            const rho = Math.sqrt(dx * dx + dy * dy);
            let th = Math.atan2(dx, -dy) - a0;
            while (th > Math.PI) th -= 2 * Math.PI;
            while (th < -Math.PI) th += 2 * Math.PI;
            const sx = sw / 2 + th * r - 0.5, sy = sh / 2 - (rho - r) - 0.5;
            const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
            if (x0 < -1 || y0 < -1 || x0 >= sw || y0 >= sh) continue;
            let v = 0;
            for (let j = 0; j < 4; j++) {
                const xx = x0 + (j & 1), yy = y0 + (j >> 1);
                if (xx < 0 || yy < 0 || xx >= sw || yy >= sh) continue;
                v += m[yy * sw + xx] * ((j & 1) ? fx : 1 - fx) * ((j >> 1) ? fy : 1 - fy);
            }
            out[y * ow + x] = Math.round(v);
        }
    }
    return out;
}

module.exports = { bend, rotate, scale, drawText, mask, tint, measure, loadFont, clearCache };
