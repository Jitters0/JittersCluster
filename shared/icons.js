'use strict';
/**
 * Small line icons, drawn here (no image files): straight RGBA for an image layer, w x h, in one colour.
 * Each icon is a distance function in a 0..1 box; coverage is anti-aliased over one pixel.
 *   gauge (engine), shock (chassis), wheel (steering), cog (gearbox), stack (the gear's shift program
 *   lines), therm (coolant), oilcan (oil), fuel (pump), tyre (a wheel seen from the side: ring, hub, tread notches),
 *   e36cool (the E36 coolant gauge's thermometer over waves), e36oil (the E36 M3's oil temperature mark: a thermometer
 *   over an oil can), e36range (the range: an arrow into the fuel pump, as the E90's LCD shows it).
 * LOGOS are drawn in their own colours (the icon's colour is not used), in their own units at their own aspect:
 *   e36m (the E36 M3's /M badge: three slanted stripes and the M, traced off design/photos/e36/m3-kmh-jpn-day-face.png).
 */
function seg(px, py, ax, ay, bx, by) {
    const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
    const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
    return Math.hypot(pax - bax * h, pay - bay * h);
}
const ring = (px, py, cx, cy, r) => Math.abs(Math.hypot(px - cx, py - cy) - r);
const disc = (px, py, cx, cy, r) => Math.hypot(px - cx, py - cy) - r;
/** Signed distance to a polygon (negative inside), its points [[x, y], ...]. */
function poly(px, py, pts) {
    let d = Infinity, inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[j], [bx, by] = pts[i];
        d = Math.min(d, seg(px, py, ax, ay, bx, by));
        if ((ay > py) !== (by > py) && px < ax + (bx - ax) * (py - ay) / (by - ay)) inside = !inside;
    }
    return inside ? -d : d;
}
function arc(px, py, cx, cy, r, a0, a1) {          // clockwise from 12 o'clock, radians, a0 < a1
    let a = Math.atan2(px - cx, -(py - cy)); if (a < a0) a += Math.PI * 2;
    if (a <= a1) return Math.abs(Math.hypot(px - cx, py - cy) - r);
    const e = (b) => Math.hypot(px - (cx + r * Math.sin(b)), py - (cy - r * Math.cos(b)));
    return Math.min(e(a0), e(a1));
}

/** Distance (in box units) from (x, y) to the icon's ink; < 0 or < stroke half-width = ink. */
const ICONS = {
    gauge: (x, y) => Math.min(arc(x, y, 0.5, 0.55, 0.36, -0.75 * Math.PI, 0.75 * Math.PI) - 0.045, seg(x, y, 0.5, 0.55, 0.7, 0.36) - 0.045, disc(x, y, 0.5, 0.55, 0.07)),
    shock: (x, y) => Math.min(seg(x, y, 0.24, 0.78, 0.5, 0.52) - 0.11, seg(x, y, 0.5, 0.52, 0.78, 0.24) - 0.035, seg(x, y, 0.14, 0.88, 0.2, 0.82) - 0.05, seg(x, y, 0.8, 0.22, 0.86, 0.16) - 0.05),
    wheel: (x, y) => Math.min(ring(x, y, 0.5, 0.5, 0.38) - 0.055, disc(x, y, 0.5, 0.55, 0.1), seg(x, y, 0.14, 0.5, 0.42, 0.55) - 0.05, seg(x, y, 0.58, 0.55, 0.86, 0.5) - 0.05, seg(x, y, 0.5, 0.62, 0.5, 0.86) - 0.05),
    cog: (x, y) => {
        let d = Math.min(ring(x, y, 0.5, 0.5, 0.27) - 0.06, ring(x, y, 0.5, 0.5, 0.1) - 0.04);
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; d = Math.min(d, seg(x, y, 0.5 + 0.3 * Math.sin(a), 0.5 - 0.3 * Math.cos(a), 0.5 + 0.42 * Math.sin(a), 0.5 - 0.42 * Math.cos(a)) - 0.06); }
        return d;
    },
    // M Dials (the M5 F90's setup row and gear, traced off the cluster photo): an open dial with a needle to one o'clock and a short
    // inner arc, a shock absorber with its spring running from the top left down to the bottom right, a three-spoke wheel, and
    // Drivelogic's three thick bars close together, each one's right end cut on a short slope, the lower ones a little longer
    // (drawn 38 px: rims 3 px, the wheel's spokes 2.5 px and hub 6.5 px across, as the photo)
    m5gauge: (x, y) => Math.min(arc(x, y, 0.5, 0.54, 0.38, -0.78 * Math.PI, 0.78 * Math.PI) - 0.0395, seg(x, y, 0.5 - 0.38 * Math.sin(0.78 * Math.PI), 0.54 - 0.38 * Math.cos(0.78 * Math.PI), 0.27, 0.74) - 0.0395,
        seg(x, y, 0.5 + 0.38 * Math.sin(0.78 * Math.PI), 0.54 - 0.38 * Math.cos(0.78 * Math.PI), 0.73, 0.74) - 0.0395, arc(x, y, 0.5, 0.54, 0.2, -0.62 * Math.PI, -0.1 * Math.PI) - 0.03,
        seg(x, y, 0.5, 0.54, 0.69, 0.3) - 0.032, disc(x, y, 0.5, 0.54, 0.06)),
    m5shock: (x, y) => {
        const ax = 0.16, ay = 0.06, bx = 0.86, by = 0.92, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
        const t = (x - ax) * ux + (y - ay) * uy, n = -(x - ax) * uy + (y - ay) * ux;      // along the axis (0..L) and across it
        const at = (k) => [ax + ux * k * L, ay + uy * k * L];
        let d = seg(x, y, ...at(0.06), ...at(0.24)) - 0.12;                                 // the top: a fat rounded cylinder
        for (let i = 0; i < 4; i++) d = Math.min(d, Math.max(Math.abs(t - L * (0.33 + i * 0.1)) - 0.042, Math.abs(n) - 0.165));   // the spring's turns
        d = Math.min(d, seg(x, y, ...at(0.2), ...at(0.86)) - 0.05, ring(x, y, ...at(0.92), 0.06) - 0.045);                 // the rod, the eye at the foot
        return d;
    },
    // the wheel (R8, x6 off the photo): a thick rim (0.12 of its width), a shield-shaped hub 0.4 wide that narrows downwards with a dark
    // dot in it, short thick spokes left, right and down
    m5wheel: (x, y) => {
        let d = Math.min(ring(x, y, 0.5, 0.5, 0.3675) - 0.0525,
            poly(x, y, [[0.3, 0.42], [0.7, 0.42], [0.67, 0.6], [0.5, 0.8], [0.33, 0.6]]),
            seg(x, y, 0.13, 0.465, 0.5, 0.53) - 0.055, seg(x, y, 0.87, 0.465, 0.5, 0.53) - 0.055, seg(x, y, 0.5, 0.62, 0.5, 0.88) - 0.065);   // side spokes 10 deg down to the hub
        return Math.max(d, -(Math.hypot(x - 0.5, y - 0.52) - 0.045), disc(x, y, 0.5, 0.5, 0.42));            // nothing past the rim
    },
    dlogic: (x, y) => {
        const bar = (i, y0, y1) => poly(x, y, [[0.02, y0], [0.66 + 0.03 * i, y0], [0.92 + 0.03 * i, y1], [0.02, y1]]);       // the cut about as long as the bar is thick
        return Math.min(bar(0, 0.02, 0.31), bar(1, 0.355, 0.645), bar(2, 0.69, 0.98));
    },
    // M Dials' side gauges (M5 photo): the pump with the filler flap's arrow on its right (drawn 38 x 24), and the oil can with a thermometer
    // over it and waves under it
    m5fuel: (x, y) => Math.min(ICONS.fuel(x / 0.64, y) * 0.64, poly(x, y, [[0.76, 0.3], [0.98, 0.5], [0.76, 0.7]])),
    m5oil: (x, y) => Math.min(seg(x, y, 0.44, 0.06, 0.44, 0.36) - 0.045, disc(x, y, 0.44, 0.42, 0.075), seg(x, y, 0.5, 0.14, 0.58, 0.14) - 0.025,
        seg(x, y, 0.5, 0.24, 0.58, 0.24) - 0.025, seg(x, y, 0.14, 0.64, 0.6, 0.64) - 0.095, seg(x, y, 0.6, 0.6, 0.88, 0.5) - 0.035,
        disc(x, y, 0.9, 0.7, 0.04), seg(x, y, 0.08, 0.9, 0.26, 0.85) - 0.028, seg(x, y, 0.26, 0.85, 0.44, 0.9) - 0.028, seg(x, y, 0.44, 0.9, 0.62, 0.85) - 0.028),
    stack: (x, y) => Math.min(seg(x, y, 0.1, 0.22, 0.62, 0.22) - 0.055, seg(x, y, 0.1, 0.5, 0.78, 0.5) - 0.06, seg(x, y, 0.1, 0.8, 0.92, 0.8) - 0.075),
    therm: (x, y) => Math.min(seg(x, y, 0.42, 0.14, 0.42, 0.6) - 0.07, disc(x, y, 0.42, 0.74, 0.14), seg(x, y, 0.6, 0.24, 0.76, 0.24) - 0.035, seg(x, y, 0.6, 0.4, 0.76, 0.4) - 0.035),
    battery: (x, y) => Math.min(seg(x, y, 0.08, 0.3, 0.92, 0.3) - 0.045, seg(x, y, 0.08, 0.82, 0.92, 0.82) - 0.045, seg(x, y, 0.08, 0.3, 0.08, 0.82) - 0.045,
        seg(x, y, 0.92, 0.3, 0.92, 0.82) - 0.045, seg(x, y, 0.2, 0.18, 0.2, 0.3) - 0.055, seg(x, y, 0.8, 0.18, 0.8, 0.3) - 0.055,
        seg(x, y, 0.26, 0.56, 0.4, 0.56) - 0.035, seg(x, y, 0.33, 0.49, 0.33, 0.63) - 0.035, seg(x, y, 0.6, 0.56, 0.74, 0.56) - 0.035),
    engine: (x, y) => Math.min(seg(x, y, 0.28, 0.36, 0.74, 0.36) - 0.04, seg(x, y, 0.28, 0.8, 0.74, 0.8) - 0.04, seg(x, y, 0.28, 0.36, 0.28, 0.8) - 0.04,
        seg(x, y, 0.74, 0.36, 0.74, 0.8) - 0.04, seg(x, y, 0.4, 0.36, 0.4, 0.24) - 0.04, seg(x, y, 0.58, 0.36, 0.58, 0.24) - 0.04,
        seg(x, y, 0.34, 0.24, 0.64, 0.24) - 0.04, seg(x, y, 0.28, 0.58, 0.12, 0.58) - 0.04, seg(x, y, 0.12, 0.48, 0.12, 0.7) - 0.04,
        seg(x, y, 0.74, 0.5, 0.9, 0.5) - 0.04, seg(x, y, 0.9, 0.44, 0.9, 0.56) - 0.04),
    key: (x, y) => Math.min(ring(x, y, 0.26, 0.5, 0.17) - 0.05, seg(x, y, 0.43, 0.5, 0.94, 0.5) - 0.045, seg(x, y, 0.74, 0.5, 0.74, 0.68) - 0.045, seg(x, y, 0.88, 0.5, 0.88, 0.64) - 0.045),
    evcar: (x, y) => Math.min(seg(x, y, 0.06, 0.66, 0.94, 0.66) - 0.04, seg(x, y, 0.06, 0.66, 0.1, 0.5) - 0.04, seg(x, y, 0.1, 0.5, 0.3, 0.44) - 0.04,
        seg(x, y, 0.3, 0.44, 0.42, 0.28) - 0.04, seg(x, y, 0.42, 0.28, 0.66, 0.28) - 0.04, seg(x, y, 0.66, 0.28, 0.9, 0.5) - 0.04, seg(x, y, 0.9, 0.5, 0.94, 0.66) - 0.04,
        ring(x, y, 0.26, 0.7, 0.085) - 0.035, ring(x, y, 0.74, 0.7, 0.085) - 0.035, seg(x, y, 0.56, 0.14, 0.56, 0.24) - 0.035, seg(x, y, 0.72, 0.14, 0.72, 0.24) - 0.035,
        seg(x, y, 0.52, 0.24, 0.76, 0.24) - 0.035),
    beam: (x, y) => Math.min(arc(x, y, 0.64, 0.5, 0.28, Math.PI, 2 * Math.PI) - 0.04, seg(x, y, 0.64, 0.22, 0.64, 0.78) - 0.04, seg(x, y, 0.06, 0.3, 0.3, 0.3) - 0.035, seg(x, y, 0.06, 0.5, 0.3, 0.5) - 0.035, seg(x, y, 0.06, 0.7, 0.3, 0.7) - 0.035),
    sq: (x, y) => Math.abs(Math.max(Math.abs(x - 0.5) - 0.42, Math.abs(y - 0.5) - 0.38) + 0.0) - 0.035,
    sun: (x, y) => Math.min(disc(x, y, 0.5, 0.5, 0.24), seg(x, y, 0.5, 0.06, 0.5, 0.16) - 0.035, seg(x, y, 0.5, 0.84, 0.5, 0.94) - 0.035, seg(x, y, 0.06, 0.5, 0.16, 0.5) - 0.035, seg(x, y, 0.84, 0.5, 0.94, 0.5) - 0.035,
        seg(x, y, 0.19, 0.19, 0.26, 0.26) - 0.035, seg(x, y, 0.74, 0.74, 0.81, 0.81) - 0.035, seg(x, y, 0.81, 0.19, 0.74, 0.26) - 0.035, seg(x, y, 0.26, 0.74, 0.19, 0.81) - 0.035),
    cloud: (x, y) => Math.min(disc(x, y, 0.3, 0.62, 0.2), disc(x, y, 0.5, 0.46, 0.26), disc(x, y, 0.72, 0.6, 0.2), Math.max(Math.abs(x - 0.52) - 0.4, Math.abs(y - 0.7) - 0.12)),
    note: (x, y) => Math.min(disc(x, y, 0.34, 0.72, 0.15), seg(x, y, 0.47, 0.72, 0.47, 0.2) - 0.045, seg(x, y, 0.47, 0.2, 0.78, 0.3) - 0.07, seg(x, y, 0.78, 0.3, 0.78, 0.5) - 0.045),
    bolt: (x, y) => Math.min(seg(x, y, 0.64, 0.04, 0.3, 0.56) - 0.085, seg(x, y, 0.3, 0.56, 0.58, 0.5) - 0.085, seg(x, y, 0.58, 0.5, 0.36, 0.96) - 0.085),
    fuel: (x, y) => Math.min(Math.max(Math.abs(x - 0.38) - 0.18, Math.abs(y - 0.55) - 0.33, -Math.max(Math.abs(x - 0.38) - 0.1, Math.abs(y - 0.36) - 0.08)), seg(x, y, 0.12, 0.9, 0.64, 0.9) - 0.04, seg(x, y, 0.56, 0.36, 0.76, 0.48) - 0.04, seg(x, y, 0.76, 0.48, 0.76, 0.78) - 0.04, seg(x, y, 0.76, 0.78, 0.66, 0.84) - 0.04),
    tyre: (x, y) => {
        let d = Math.min(ring(x, y, 0.5, 0.5, 0.4) - 0.075, ring(x, y, 0.5, 0.5, 0.17) - 0.04);
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; d = Math.min(d, seg(x, y, 0.5 + 0.42 * Math.sin(a), 0.5 - 0.42 * Math.cos(a), 0.5 + 0.49 * Math.sin(a), 0.5 - 0.49 * Math.cos(a)) - 0.04); }
        return d;
    },
    // E36: the coolant gauge's mark, a thermometer with three graduations over two waves
    e36cool: (x, y) => {
        const wave = (yc) => Math.max(Math.abs(y - (yc + 0.045 * Math.sin((x - 0.12) * Math.PI * 5))) - 0.035, Math.abs(x - 0.5) - 0.36);
        return Math.min(seg(x, y, 0.5, 0.1, 0.5, 0.5) - 0.06, disc(x, y, 0.5, 0.56, 0.1),
            seg(x, y, 0.6, 0.16, 0.72, 0.16) - 0.03, seg(x, y, 0.6, 0.27, 0.72, 0.27) - 0.03, seg(x, y, 0.6, 0.38, 0.72, 0.38) - 0.03,
            wave(0.76), wave(0.9));
    },
    // E36 M3: the oil temperature gauge's mark (design/photos/e36/m3-kmh-jpn-day-face.png): a thermometer with three
    // graduations over an oil can (handle loop, cap, body, spout and a drop)
    e36oil: (x, y) => Math.min(seg(x, y, 0.475, 0.1, 0.475, 0.46) - 0.038, disc(x, y, 0.475, 0.465, 0.07),
        seg(x, y, 0.5, 0.175, 0.62, 0.175) - 0.02, seg(x, y, 0.5, 0.275, 0.64, 0.275) - 0.02, seg(x, y, 0.5, 0.362, 0.64, 0.362) - 0.02,
        ring(x, y, 0.13, 0.69, 0.075) - 0.033, poly(x, y, [[0.31, 0.6], [0.45, 0.6], [0.45, 0.72], [0.31, 0.72]]),
        seg(x, y, 0.2, 0.725, 0.62, 0.725) - 0.038, seg(x, y, 0.6, 0.73, 0.9, 0.625) - 0.045,
        seg(x, y, 0.76, 0.76, 0.64, 0.89) - 0.04, seg(x, y, 0.21, 0.9, 0.66, 0.9) - 0.04, seg(x, y, 0.21, 0.72, 0.21, 0.9) - 0.04,
        disc(x, y, 0.94, 0.865, 0.045), seg(x, y, 0.94, 0.79, 0.94, 0.86) - 0.02),
    // drawn 1.4 wide to 1 high (x -0.2 .. 1.2 in its box): the arrow on the left, fuel's pump the box's full height
    // on the right (its ink, unit x 0.08 .. 0.8 and y 0.22 .. 0.94, scaled to x 0.2 .. 1.2, y 0 .. 1)
    e36range: (x, y) => Math.min(seg(x, y, -0.15, 0.5, 0.1, 0.5) - 0.055, seg(x, y, 0.1, 0.5, -0.02, 0.38) - 0.055,
        seg(x, y, 0.1, 0.5, -0.02, 0.62) - 0.055, ICONS.fuel(0.08 + (x - 0.2) * 0.72, 0.22 + y * 0.72) / 0.72),
    oilcan: (x, y) => Math.min(seg(x, y, 0.2, 0.62, 0.6, 0.62) - 0.12, seg(x, y, 0.6, 0.58, 0.9, 0.44) - 0.04, disc(x, y, 0.92, 0.66, 0.05), seg(x, y, 0.3, 0.46, 0.3, 0.34) - 0.035, seg(x, y, 0.22, 0.34, 0.38, 0.34) - 0.04),
};

ICONS.beamr = (x, y) => ICONS.beam(1 - x, y);
ICONS.arrowl = (x, y) => Math.min(seg(x, y, 0.1, 0.5, 0.5, 0.12) - 0.09, seg(x, y, 0.1, 0.5, 0.5, 0.88) - 0.09, seg(x, y, 0.2, 0.5, 0.92, 0.5) - 0.12, Math.max(Math.abs(x - 0.36) - 0.26, Math.abs(y - 0.5) - 0.34) * 0 + 1);
ICONS.arrowr = (x, y) => ICONS.arrowl(1 - x, y);

// a car seen from above (the tyre-pressure card): the body outline, the windscreen and rear window, four wheels
const rbox = (x, y, cx, cy, hw, hh, r) => { const qx = Math.abs(x - cx) - (hw - r), qy = Math.abs(y - cy) - (hh - r); return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };
ICONS.cartop = (x, y) => Math.min(Math.abs(rbox(x, y, 0.5, 0.5, 0.2, 0.44, 0.13)) - 0.03,
    seg(x, y, 0.33, 0.3, 0.67, 0.3) - 0.025, seg(x, y, 0.35, 0.7, 0.65, 0.7) - 0.025,
    rbox(x, y, 0.2, 0.27, 0.05, 0.1, 0.02), rbox(x, y, 0.8, 0.27, 0.05, 0.1, 0.02), rbox(x, y, 0.2, 0.73, 0.05, 0.1, 0.02), rbox(x, y, 0.8, 0.73, 0.05, 0.1, 0.02));

// Multi-colour marks: { w, h (their units), layers: [[r, g, b], distance (x, y) in those units], bottom first }
// tools/bake_logo_glyphs.py: Russo One (OFL) at a cap height of 28, y down; w: the ink's width
const GLYPHS = {"5":{"w":22.4,"c":[[[14.8,28.4],[12.53,28.38],[10.19,28.31],[7.76,28.2],[5.25,28.04],[2.67,27.84],[0.0,27.6],[0.0,22.2],[2.82,22.38],[5.4,22.53],[7.72,22.65],[9.8,22.73],[11.62,22.78],[13.2,22.8],[13.5,22.79],[13.77,22.74],[14.03,22.66],[14.26,22.56],[14.47,22.43],[14.66,22.26],[14.83,22.07],[14.96,21.86],[15.06,21.62],[15.14,21.37],[15.19,21.1],[15.2,20.8],[15.2,18.8],[15.13,18.07],[14.93,17.47],[14.6,17.0],[14.13,16.67],[13.53,16.47],[12.8,16.4],[1.2,16.4],[1.2,0.0],[20.4,0.0],[20.4,5.6],[8.4,5.6],[8.4,10.8],[14.8,10.8],[16.05,10.85],[17.18,11.0],[18.2,11.25],[19.1,11.59],[19.89,12.04],[20.56,12.58],[21.12,13.22],[21.58,13.97],[21.94,14.82],[22.2,15.78],[22.35,16.84],[22.4,18.0],[22.4,20.8],[22.35,22.05],[22.2,23.18],[21.94,24.2],[21.58,25.1],[21.12,25.89],[20.56,26.56],[19.89,27.12],[19.1,27.58],[18.2,27.94],[17.18,28.2],[16.05,28.35]]]},"3":{"w":22.4,"c":[[[14.8,28.4],[12.53,28.38],[10.19,28.31],[7.76,28.2],[5.25,28.04],[2.67,27.84],[0.0,27.6],[0.0,22.2],[2.82,22.38],[5.4,22.53],[7.72,22.65],[9.8,22.73],[11.62,22.78],[13.2,22.8],[13.5,22.79],[13.77,22.74],[14.03,22.66],[14.26,22.56],[14.47,22.43],[14.66,22.26],[14.83,22.07],[14.96,21.86],[15.06,21.62],[15.14,21.37],[15.19,21.1],[15.2,20.8],[15.2,19.2],[15.13,18.47],[14.93,17.87],[14.6,17.4],[14.13,17.07],[13.53,16.87],[12.8,16.8],[4.4,16.8],[4.4,11.2],[12.0,11.2],[12.73,11.13],[13.33,10.93],[13.8,10.6],[14.13,10.13],[14.33,9.53],[14.4,8.8],[14.4,8.0],[14.33,7.27],[14.13,6.67],[13.8,6.2],[13.33,5.87],[12.73,5.67],[12.0,5.6],[0.4,5.6],[0.4,0.0],[14.0,0.0],[15.25,0.05],[16.38,0.2],[17.4,0.45],[18.3,0.79],[19.09,1.24],[19.76,1.78],[20.32,2.42],[20.78,3.17],[21.14,4.02],[21.4,4.98],[21.55,6.04],[21.6,7.2],[21.57,7.97],[21.48,8.7],[21.32,9.38],[21.11,10.0],[20.84,10.57],[20.5,11.1],[20.11,11.57],[19.69,12.0],[19.23,12.38],[18.72,12.7],[18.18,12.97],[17.6,13.2],[18.62,13.56],[19.53,14.07],[20.32,14.72],[21.0,15.51],[21.56,16.44],[22.0,17.52],[22.12,17.94],[22.22,18.39],[22.3,18.86],[22.36,19.35],[22.39,19.86],[22.4,20.4],[22.4,20.8],[22.35,22.05],[22.2,23.18],[21.94,24.2],[21.58,25.1],[21.12,25.89],[20.56,26.56],[19.89,27.12],[19.1,27.58],[18.2,27.94],[17.18,28.2],[16.05,28.35]]]},"X":{"w":27.2,"c":[[[19.0,0.0],[27.0,0.0],[18.0,14.0],[27.2,28.0],[19.2,28.0],[13.6,19.2],[8.0,28.0],[0.0,28.0],[9.2,14.0],[0.2,0.0],[8.16,0.0],[13.6,8.8]]]}};
/** Signed distance to a GLYPHS letter whose left side sits at dx (even-odd over its contours). */
function glyph(px, py, ch, dx) {
    let d = Infinity, inside = false;
    GLYPHS[ch].c.forEach((pts) => {
        const k = poly(px - dx, py, pts);
        d = Math.min(d, Math.abs(k));
        if (k < 0) inside = !inside;
    });
    return inside ? -d : d;
}
// the /M badge's slant: 15 units right over its 28 high
const mslant = (x0, x1) => [[x0, 28], [x0 + 15, 0], [x1 + 15, 0], [x1, 28]];
/** The M badge: letters before the stripes (X3), the stripes and the M, letters after it (5), as LOGOS layers. */
function mBadge(pre, post) {
    const W = [246, 246, 248], word = (str, x0) => {
        const at = []; let x = x0;
        for (const ch of str) { at.push([ch, x]); x += GLYPHS[ch].w + 2.5; }
        return { at, end: x - 2.5 };
    };
    const a = word(pre, 0), o = pre ? a.end + 8 : 0, b = word(post, o + 88 + 8);
    const layers = [
        [[132, 206, 255], (x, y) => poly(x, y, mslant(o, o + 13.5))],          // light blue
        [[38, 78, 214], (x, y) => poly(x, y, mslant(o + 14.5, o + 24))],       // dark blue
        [[236, 44, 56], (x, y) => poly(x, y, mslant(o + 25, o + 36.5))],       // red
        [W, (x, y) => poly(x, y, [[38, 28], [53, 0], [66, 0], [66, 9], [73, 0], [88, 0], [88, 28], [74, 28], [73.5, 20], [68, 28],
            [52.5, 28], [52, 20], [48, 28]].map(([px, py]) => [px + o, py]))],      // the M
    ];
    a.at.concat(b.at).forEach(([ch, dx]) => layers.push([W, (x, y) => glyph(x, y, ch, dx)]));
    return { w: post ? b.end : o + 88, h: 28.4, layers };
}
const LOGOS = {
    e36m: {
        w: 76, h: 28,
        layers: [
            [[70, 170, 240], (x, y) => poly(x, y, mslant(0, 12))],          // light blue
            [[92, 72, 160], (x, y) => poly(x, y, mslant(13, 21))],          // dark blue
            [[232, 52, 40], (x, y) => poly(x, y, mslant(21.5, 33))],        // red
            [[232, 232, 230], (x, y) => poly(x, y, [[34.5, 28], [49.5, 0], [59.5, 0], [59.5, 8.5],
                [65.5, 0], [75.5, 0], [75.5, 28], [64, 28], [63.5, 21], [60, 28], [49, 28], [48.5, 21], [45, 28]])],   // the M
        ],
    },
    // M Dials: the M5 F90 cluster's badge over the rev dial's hub (photo): the three M stripes, a wide slanted M, and the model's
    // digits and letters in Russo One, the face of the dials' numbers (the owner, Dec 14 2026); "M Dials model" picks which
    m5logo: mBadge('', '5'),
    x3mlogo: mBadge('X3', ''),
    x5mlogo: mBadge('X5', ''),
};

function paintLogo(L, w, h) {
    const out = Buffer.alloc(w * h * 4, 0);
    const k = Math.min(w / L.w, h / L.h), ox = (w - L.w * k) / 2, oy = (h - L.h * k) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const lx = (x + 0.5 - ox) / k, ly = (y + 0.5 - oy) / k, o = (y * w + x) * 4;
            let r = 0, g = 0, b = 0, a = 0;      // straight alpha, layered bottom up
            L.layers.forEach(([c, f]) => {
                const t = Math.max(0, Math.min(1, 0.5 - f(lx, ly) * k));
                if (t <= 0) return;
                const na = t + a * (1 - t);
                r = (c[0] * t + r * a * (1 - t)) / na; g = (c[1] * t + g * a * (1 - t)) / na; b = (c[2] * t + b * a * (1 - t)) / na;
                a = na;
            });
            if (a <= 0) continue;
            out[o] = Math.round(r); out[o + 1] = Math.round(g); out[o + 2] = Math.round(b); out[o + 3] = Math.round(a * 255);
        }
    }
    return out;
}


// ---- from 8g6487/bimmer-lab-apps (M + TPMS, MIT), in a block of their own so their helpers do not clash ----
{
Object.assign(ICONS, {
    // Body outline auto-sampled from the reference photo, window band cut out.
    car: (x, y) => {
        const pts = [[0.542,-0.44],[0.608,-0.364],[0.588,-0.281],[0.556,-0.199],[0.614,0.048],[0.622,0.13],[0.622,0.212],[0.559,0.294],[0.55,0.377],[0.415,0.459],[0.562,0.535],[0.553,0.617],[0.513,1.029],[0.513,1.111],[0.513,1.193],[0.513,1.276],[0.513,1.358],[0.51,1.44],[0.49,1.358],[0.49,1.276],[0.49,1.193],[0.493,1.111],[0.49,1.029],[0.453,0.617],[0.444,0.535],[0.381,0.459],[0.378,0.377],[0.447,0.294],[0.386,0.212],[0.386,0.13],[0.395,0.048],[0.458,-0.199],[0.441,-0.281],[0.401,-0.364],[0.464,-0.44]];
        let d = 1e9, inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const [xi, yi] = pts[i], [xj, yj] = pts[j];
            d = Math.min(d, seg(x, y, xi, yi, xj, yj));
            if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
        }
        const band = rbox(x, y, 0.5, 0.500, 0.26, 0.070, 0.020);
        return Math.max(inside ? -d : d, -band);
    },
    tyredot: (x, y) => Math.min(Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.30) - 0.115,
                                Math.hypot(x - 0.5, y - 0.5) - 0.085),
});
/* ---------------------------------------------------------------- TPMS (cluster "tpms" theme)
 * BMW's tyre readout, drawn from above: a top view car with its nose up in the middle, the pressure
 * over the temperature at each corner, a circled tyre and the units as the heading, thin rules.
 * The car is three rounded boxes (bonnet, cabin, boot) unioned, so it keeps a car's shoulders rather
 * than a capsule's; it fills the box (0.43 wide, 0.95 tall: about 1 : 2.2), because paintIcon() draws
 * into a min(w, h) square.
 */
const carBody = (x, y) => Math.min(
    rbox(x, y, 0.5, 0.500, 0.260, 0.296, 0.080),      // cabin and doors
    rbox(x, y, 0.5, 0.170, 0.214, 0.150, 0.076),      // bonnet
    rbox(x, y, 0.5, 0.045, 0.188, 0.046, 0.046),      // the nose
    rbox(x, y, 0.5, 0.846, 0.221, 0.140, 0.060),      // boot
    rbox(x, y, 0.5, 0.962, 0.200, 0.032, 0.030));     // the tail
const windscreen = (x, y) => rbox(x, y, 0.5, 0.295, 0.214, 0.036, 0.019);
const rearglass = (x, y) => rbox(x, y, 0.5, 0.655, 0.208, 0.032, 0.017);
const tyreAt = (cx, cy) => (x, y) => rbox(x, y, cx, cy, 0.028, 0.058, 0.015);
const mirrorAt = (cx) => (x, y) => rbox(x, y, cx, 0.330, 0.017, 0.028, 0.013);

Object.assign(ICONS, {
    // the body alone, filled: the light widget under "cartopdark"
    mcartop: (x, y) => carBody(x, y),      // 8g6487 calls it "cartop"; renamed so Navi keeps its own
    // the dark detail over it: the edge, the two glass bands, the four tyres, the mirrors
    cartopdark: (x, y) => Math.min(
        Math.abs(carBody(x, y)) - 0.0055,
        windscreen(x, y), rearglass(x, y),
        tyreAt(0.5 - 0.258, 0.246)(x, y), tyreAt(0.5 + 0.258, 0.246)(x, y),
        tyreAt(0.5 - 0.258, 0.676)(x, y), tyreAt(0.5 + 0.258, 0.676)(x, y),
        mirrorAt(0.5 - 0.271)(x, y), mirrorAt(0.5 + 0.271)(x, y)),
    // a single tyre, filled: the corner dots on the top view car
    tyreblob: (x, y) => rbox(x, y, 0.5, 0.5, 0.30, 0.46, 0.150),

    // the heading glyph: a tyre seen face on (rim, hub, tread notches) inside a ring
    tyrewheel: (x, y) => {
        let d = ring(x, y, 0.5, 0.5, 0.462) - 0.019;
        d = Math.min(d, ring(x, y, 0.5, 0.5, 0.300) - 0.027);
        d = Math.min(d, ring(x, y, 0.5, 0.5, 0.104) - 0.017);
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4 + Math.PI / 8;
            d = Math.min(d, seg(x, y, 0.5 + 0.318 * Math.sin(a), 0.5 - 0.318 * Math.cos(a),
                0.5 + 0.372 * Math.sin(a), 0.5 - 0.372 * Math.cos(a)) - 0.019);
        }
        return d;
    },
    // the plate the readout sits on, so the numbers stay readable over the map
    plate: (x, y) => rbox(x, y, 0.5, 0.5, 0.464, 0.464, 0.100),
    // the rules: above and below the car, and either side of it between the front and rear pairs
    tpmframe: (x, y) => Math.min(
        seg(x, y, 0.5, 0.260, 0.5, 0.394) - 0.0026,
        seg(x, y, 0.5, 0.829, 0.5, 0.981) - 0.0026,
        seg(x, y, 0.029, 0.606, 0.385, 0.606) - 0.0026,
        seg(x, y, 0.615, 0.606, 0.971, 0.606) - 0.0026),
});
}

function paintIcon(name, w, h, color) {
    if (LOGOS[name]) return paintLogo(LOGOS[name], w, h);
    const f = ICONS[name], out = Buffer.alloc(w * h * 4, 0);
    if (!f) return out;
    const s = Math.min(w, h), ox = (w - s) / 2, oy = (h - s) / 2, aa = 1 / s;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const d = f((x + 0.5 - ox) / s, (y + 0.5 - oy) / s);
            const a = Math.max(0, Math.min(1, 0.5 - d / aa));
            if (a <= 0) continue;
            const o = (y * w + x) * 4;
            out[o] = color[0]; out[o + 1] = color[1]; out[o + 2] = color[2]; out[o + 3] = Math.round(a * (color[3] === undefined ? 255 : color[3]));
        }
    }
    return out;
}

module.exports = { paintIcon, ICONS, LOGOS };
