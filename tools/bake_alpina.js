'use strict';

// Bake the distances and coverage used by the Alpina shader. Run: node tools/bake_alpina.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { signature, localPath, wordmark } = require('../shared/alpina_geometry');

const hud = path.join(__dirname, '../apps/jitters_cluster/hud');
const w = JSON.parse(fs.readFileSync(path.join(hud, 'layouts/alpina.json'), 'utf8')).widgets.find((x) => x.type === 'aview');
const local = (pts) => pts.map(([x, y]) => [x - w.x, y - w.y]);
const { path: scale, cum } = localPath(w);
const navy = local(w.navy), panel = local(w.panel), labelsL = local(w.labelsL), labelsR = local(w.labelsR);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const smooth = (lo, hi, n) => { const t = clamp((n - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
const inside = (b, x, y) => x > b[0] && y > b[1] && x < b[2] && y < b[3];

function box(points, dx, dy) {
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    return [Math.min(...xs) - dx, Math.min(...ys) - dy, Math.max(...xs) + dx, Math.max(...ys) + dy];
}

function integerBox(b) {
    return [Math.max(0, Math.floor(b[0])), Math.max(0, Math.floor(b[1])),
        Math.min(w.w / 2, Math.ceil(b[2])), Math.min(w.h, Math.ceil(b[3]))];
}

function edges(points, close) {
    return points.slice(0, close ? points.length : -1).map(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length], vx = bx - ax, vy = by - ay;
        const len2 = vx * vx + vy * vy;
        return { ax, ay, bx, by, vx, vy, len2, len: Math.sqrt(len2) };
    });
}

function hit(e, x, y) {
    return (e.ay > y) !== (e.by > y) && x < e.ax + e.vx * (y - e.ay) / e.vy;
}

const pathBox = box(scale, w.band + 16, w.band + 16);
const navyBox = box(navy, 2, 2), panelBox = box(panel, w.panelRadius + 4, w.panelRadius + 4);
const labelBox = box(labelsL.concat(labelsR), 48, 32);
const styleBox = integerBox([Math.min(navyBox[0], panelBox[0], labelBox[0]), Math.min(navyBox[1], panelBox[1], labelBox[1]),
    Math.max(navyBox[2], panelBox[2], labelBox[2]), Math.max(navyBox[3], panelBox[3], labelBox[3])]);
const pathRect = integerBox(pathBox);
const [mx, my, mh] = w.mark, cx = mx - w.x, cy = my - w.y;
const wordRect = [Math.max(0, Math.floor(cx - 6.1 * mh)), Math.max(0, Math.floor(cy - 0.8 * mh)),
    Math.min(w.w, Math.ceil(cx + 6.1 * mh)), Math.min(w.h, Math.ceil(cy + 0.8 * mh))];
const pathWidth = pathRect[2] - pathRect[0], styleHeight = styleBox[3] - styleBox[1];
const width = pathWidth + Math.max(styleBox[2] - styleBox[0], wordRect[2] - wordRect[0]);
const height = Math.max(pathRect[3] - pathRect[1], styleHeight + wordRect[3] - wordRect[1]);
if (cum[cum.length - 1] >= 1024 || w.band >= 118 || width > 2048 || height > 2048) throw new Error('Alpina geometry exceeds the lookup format');
const pixels = Buffer.alloc(width * height * 4);
const scaleEdges = edges(scale, false), panelEdges = edges(panel, true), navyEdges = edges(navy, true);

function nearestScale(x, y) {
    let best = Infinity, s = 0, sd = 120;
    if (inside(pathBox, x, y)) {
        scaleEdges.forEach((e, i) => {
            const h = clamp(((x - e.ax) * e.vx + (y - e.ay) * e.vy) / e.len2, 0, 1);
            const dx = x - (e.ax + e.vx * h), dy = y - (e.ay + e.vy * h);
            const d = Math.hypot(dx, dy);
            if (d >= best) return;
            best = d;
            s = cum[i] + h * e.len;
            sd = (e.vx * dy - e.vy * dx) / e.len;
        });
    }
    // 13 bits for 1/8 px of arc, 11 bits for 1/16 px of signed distance, and one byte for the white line's distance.
    const u = Math.round(s * 8), v = clamp(Math.round(sd * 16) + 128, 0, 2047);
    return [u >> 5, (u & 31) * 8 + (v >> 8), v & 255, clamp(Math.round(best * 16), 0, 255)];
}

function panelDistance(x, y) {
    if (!inside(panelBox, x, y)) return 1000;
    let d = Infinity, inner = false;
    panelEdges.forEach((e) => {
        const t = clamp(((x - e.ax) * e.vx + (y - e.ay) * e.vy) / e.len2, 0, 1);
        d = Math.min(d, Math.hypot(x - e.ax - t * e.vx, y - e.ay - t * e.vy));
        if (hit(e, x, y)) inner = !inner;
    });
    return (inner ? -d : d) - w.panelRadius;
}

function backing(labels, x, y) {
    if (!inside(labelBox, x, y)) return 255;
    let shade = 1;
    labels.forEach(([lx, ly]) => {
        const d = Math.hypot(Math.max(0, Math.abs(x - lx) - 28), Math.max(0, Math.abs(y - ly) - 13)) - 9;
        shade *= 1 - 0.8 * (1 - smooth(-2, 9, d));
    });
    return Math.round(shade * 255);
}

function style(x, y) {
    const d = panelDistance(x, y);
    // Preserve the antialiased panel edge at 1/48 px; the smooth interior gradient needs less precision.
    const p = d < -2 ? 96 + (d + 2) * 96 / 68 : 96 + (d + 2) * 48;
    const n = inside(navyBox, x, y) && navyEdges.reduce((inner, e) => inner !== hit(e, x, y), false);
    return [clamp(Math.round(p), 0, 255), backing(labelsL, x, y), backing(labelsR, x, y), n ? 255 : 0];
}

const letters = wordmark.map((shapes) => shapes.map((q) => edges([0, 2, 4, 6].map((i) => [q[i], q[i + 1]]), true)));
function word(x, y) {
    const ux = (x - cx) / mh + 5.8, uy = (y - cy) / mh + 0.5;
    const distance = (face) => Math.max(...face.map((e) => ((ux - e.ax) * e.vy - (uy - e.ay) * e.vx) / e.len));
    const d = Math.min(...letters.map(([outer, ...holes]) => Math.max(distance(outer), ...holes.map((h) => -distance(h)))));
    return [Math.round(255 * clamp(0.5 - d * mh, 0, 1)), 0, 0, 255];
}

function bake(rect, startX, startY, sample) {
    for (let y = rect[1]; y < rect[3]; y++) for (let x = rect[0]; x < rect[2]; x++) {
        const at = ((startY + y - rect[1]) * width + startX + x - rect[0]) * 4;
        const pixel = sample(x + 0.5, y + 0.5);
        for (let c = 0; c < 4; c++) pixels[at + c] = pixel[c];
    }
}

bake(pathRect, 0, 0, nearestScale);
bake(styleBox, pathWidth, 0, style);
bake(wordRect, pathWidth, styleHeight, word);
const sprite = {
    name: 'alpina-geometry', w: width, h: height, sampling: 'nearest', source: 'tools/bake_alpina.js',
    geometry: signature(w), pathRect, styleRect: styleBox, wordRect, z: zlib.deflateSync(pixels, { level: 9 }).toString('base64')
};
fs.writeFileSync(path.join(hud, 'sprites', sprite.name + '.json'), JSON.stringify(sprite) + '\n');
console.log(sprite.name + ': ' + width + 'x' + height + ', ' + (pixels.length * 2 / 1048576).toFixed(1) + ' MiB on cluster-render');
