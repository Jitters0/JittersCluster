'use strict';

// Coordinates sampled by the baked Alpina texture. Keep the procedural version for edited layouts.
function signature(w) {
    return JSON.stringify([w.x, w.y, w.w, w.h, w.band, w.path, w.navy, w.panel, w.panelRadius, w.labelsL, w.labelsR, w.mark]);
}

function localPath(w) {
    const path = w.path.slice(0, 16).map((p) => [p[0] - w.x, p[1] - w.y]), cum = [0];
    for (let i = 1; i < path.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    }
    return { path, cum };
}

// Parts of the wordmark in letter-height units: an outer quad followed by any cutouts.
const a = [[0.52, 0, 1.95, 0, 2.48, 1, 0, 1], [0.62, 0.3, 1.85, 0.3, 1.7, 0.58, 0.8, 0.58],
    [1.02, 0.84, 1.46, 0.84, 1.52, 1.01, 0.96, 1.01]];
const wordmark = [
    a, a.map((q) => q.map((p, i) => i % 2 === 0 ? p + 9.13 : p)),
    [[2.57, 0, 3.15, 0, 3.15, 1, 2.57, 1]],
    [[2.57, 0.72, 4.1, 0.72, 4.1, 1, 2.57, 1]],
    [[4.2, 0, 4.78, 0, 4.78, 1, 4.2, 1]],
    [[4.2, 0, 6, 0, 6, 0.62, 4.2, 0.62], [4.78, 0.26, 5.6, 0.26, 5.6, 0.4, 4.78, 0.4]],
    [[6.38, 0, 6.96, 0, 6.96, 1, 6.38, 1]],
    [[7.35, 0, 7.85, 0, 7.85, 1, 7.35, 1]],
    [[8.63, 0, 9.13, 0, 9.13, 1, 8.63, 1]],
    [[7.35, 0, 7.95, 0, 9.13, 1, 8.53, 1]]
];

function wordmarkShader() {
    const quad = (q) => 'quadD(u, ' + [0, 2, 4, 6].map((i) =>
        'vec2(' + q[i].toFixed(2) + ', ' + q[i + 1].toFixed(2) + ')').join(', ') + ')';
    const parts = wordmark.map(([outer, ...holes]) =>
        holes.reduce((s, hole) => 'max(' + s + ', -' + quad(hole) + ')', quad(outer)));
    return 'float wordD(vec2 u) { return ' + parts.reduce((s, p) => 'min(' + s + ', ' + p + ')') + '; }';
}

module.exports = { signature, localPath, wordmark, wordmarkShader };
