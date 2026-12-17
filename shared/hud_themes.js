'use strict';
/**
 * HUD colour themes. Layouts name colour *roles* ("fg", "dim", "arc", ...) and
 * the active theme fills them in, so every layout works in every theme.
 *
 * HUD rule (Nov 7 2026, from road photos: greys were hard to see even at night): the HUD is a projector, so a dim or
 * see-through colour comes out faint on the glass. Every HUD role is opaque and no lit colour is darker than
 * about 70 % brightness; only "track" (the unlit part of a bar) stays partly see-through, at 96..110 of 255.
 *
 * Colours are [r, g, b, a] 0-255. On the HUD, black is see-through glass, so a
 * theme only ever adds light. Dark blue is the weakest colour on a HUD in sun;
 * M's mid blue is kept brighter than the paint-chip M blue for that reason.
 *
 * bar: the shift bar's three zones. lowColor up to midAt, midColor up to the
 * red zone, highColor from there. midAt: 'shift' = where the shift zone starts
 * (redline - 1500), or a fraction of the bar (M climbs light blue -> blue at 50%).
 */
const THEMES = {
    classic: {
        name: 'Classic',
        fg: [243, 246, 250, 255], dim: [200, 208, 220, 255], track: [243, 246, 250, 96], arc: [243, 246, 250, 255],
        glow: 0.35, stripe: false,
        bar: { low: [243, 246, 250], mid: [255, 154, 60], high: [255, 75, 62], midAt: 'shift' },
        rev: { from: [185, 192, 204], to: [243, 246, 250] },
    },
    m: {
        name: 'M',
        fg: [243, 246, 250, 255], dim: [170, 205, 255, 255], track: [80, 150, 255, 110], arc: [79, 180, 255, 255],
        glow: 0.4, stripe: true,
        bar: { low: [79, 180, 255], mid: [51, 102, 255], high: [232, 38, 45], midAt: 0.5 },
        rev: { from: [51, 102, 255], to: [110, 170, 255] },
    },
    night: {
        name: 'Night',
        fg: [255, 179, 71, 255], dim: [235, 165, 70, 255], track: [255, 179, 71, 96], arc: [255, 179, 71, 255],
        glow: 0.3, stripe: false,
        bar: { low: [255, 179, 71], mid: [255, 179, 71], high: [255, 75, 62], midAt: 'shift' },
        rev: { from: [205, 135, 55], to: [255, 179, 71] },
    },
    // Cluster theme (a layout's own "theme"). The cluster is an LCD, not glass: black is solid black there,
    // and it covers BMW's gauges under it. Extra roles: bg (the screen), panel (box inside), line (box
    // frame), head (box header strip), ink (text on a header), accent (a highlighted header).
    // The car brightens dark tints (Nov 5 2026: a navy backdrop came out light steel blue), so until that curve
    // is measured every large area (bg, panel, well) is pure black in all the cluster themes.
    s58_race: {
        name: 'S58 Race',
        fg: [244, 244, 244, 255], dim: [195, 199, 206, 255], track: [20, 22, 26, 255], arc: [244, 244, 244, 255],
        glow: 0, stripe: false,
        bar: { low: [235, 34, 46], mid: [255, 58, 65], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [235, 34, 46], to: [235, 34, 46] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [205, 208, 214, 255], head: [226, 228, 232, 255],
        ink: [244, 244, 244, 255], accent: [235, 34, 46, 255], well: [0, 0, 0, 255], wellLine: [70, 74, 80, 255],
    },
    gt3: {
        name: 'GT3',
        fg: [244, 244, 244, 255], dim: [150, 154, 160, 255], track: [255, 255, 255, 26], arc: [244, 244, 244, 255],
        glow: 0, stripe: false,
        bar: { low: [57, 222, 72], mid: [255, 196, 0], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [57, 222, 72], to: [57, 222, 72] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [205, 208, 214, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [255, 196, 0, 255], well: [0, 0, 0, 255], wellLine: [70, 74, 80, 255],
    },
    // Sport (layout sport.json): BMW's Live Cockpit Sport view, blue speed and red revs round the map.
    // Extra roles: sblue / spink (the speed and rpm scale numbers), sred (the rpm caption).
    sportdash: {
        name: 'Sport',
        fg: [244, 247, 252, 255], dim: [150, 170, 205, 255], track: [70, 80, 100, 255], arc: [60, 215, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [60, 215, 255], mid: [60, 215, 255], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [224, 26, 56], to: [224, 26, 56] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [60, 215, 255, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [60, 215, 255, 255], well: [0, 0, 0, 255], faint: [96, 110, 135, 255],
        sblue: [120, 170, 245, 255], spink: [236, 140, 140, 255], sred: [235, 60, 70, 255],
    },
    // M cluster look (layout m.json, after design/photos/ref-m8-cluster.png): black, white numbers with a chrome
    // fade, M red needles and setup bars. Extra roles: redTrack, chrome (bottom of a chrome fade), grey / grey2
    // (the dim gear number's fade), faint.
    mdash: {
        name: 'M',
        fg: [238, 241, 246, 255], dim: [132, 140, 152, 255], track: [104, 110, 120, 255], arc: [226, 36, 44, 255],
        glow: 0, stripe: false,
        bar: { low: [226, 36, 44], mid: [226, 36, 44], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [226, 36, 44], to: [226, 36, 44] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [196, 202, 212, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [226, 36, 44, 255], well: [0, 0, 0, 255], redTrack: [90, 16, 20, 255],
        chrome: [182, 188, 198, 255], grey: [160, 166, 176, 255], grey2: [104, 110, 122, 255], faint: [96, 104, 118, 255],
    },
    // Vector (layout vector.json, design/gen_vector.py): black with grey bracket lines, white numbers, coloured rings.
    vector: {
        name: 'Vector',
        fg: [238, 241, 246, 255], dim: [140, 148, 160, 255], track: [40, 43, 50, 255], arc: [238, 241, 246, 255],
        glow: 0, stripe: false,
        bar: { low: [238, 241, 246], mid: [238, 241, 246], high: [242, 31, 36], midAt: 'shift' },
        rev: { from: [242, 31, 36], to: [242, 31, 36] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [128, 135, 148, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [242, 31, 36, 255], well: [0, 0, 0, 255], faint: [96, 104, 118, 255],
    },
    // Minimal (layout minimal.json): white on black, nothing but the speed, the gear and a fuel line.
    minimal: {
        name: 'Minimal',
        fg: [240, 243, 248, 255], dim: [128, 134, 146, 255], track: [44, 48, 56, 255], arc: [240, 243, 248, 255],
        glow: 0, stripe: false,
        bar: { low: [240, 243, 248], mid: [240, 243, 248], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [240, 243, 248], to: [240, 243, 248] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [70, 74, 82, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [240, 243, 248, 255], well: [0, 0, 0, 255],
    },
    // Track (layout track.json): the race-dash frame of GT3 with amber headers, tyres and temps round a big gear.
    track: {
        name: 'Track',
        fg: [244, 244, 244, 255], dim: [150, 154, 160, 255], track: [255, 255, 255, 30], arc: [244, 244, 244, 255],
        glow: 0, stripe: false,
        bar: { low: [57, 222, 72], mid: [255, 196, 0], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [57, 222, 72], to: [57, 222, 72] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [205, 208, 214, 255], head: [255, 176, 0, 255],
        ink: [12, 12, 14, 255], accent: [226, 228, 232, 255], well: [0, 0, 0, 255],
    },
    // Drag (layout drag.json): a full-width shift bar, the 0-60 timer, green for go.
    drag: {
        name: 'Drag',
        fg: [244, 246, 250, 255], dim: [140, 148, 160, 255], track: [255, 255, 255, 30], arc: [80, 230, 110, 255],
        glow: 0, stripe: false,
        bar: { low: [80, 230, 110], mid: [255, 205, 0], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [80, 230, 110], to: [80, 230, 110] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [190, 196, 206, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [80, 230, 110, 255], well: [0, 0, 0, 255], go: [80, 230, 110, 255],
    },
    // Rally (layout rally.json): a sweeping rev arc over a huge gear, a G-meter, rally yellow.
    rally: {
        name: 'Rally',
        fg: [246, 246, 246, 255], dim: [160, 164, 170, 255], track: [255, 255, 255, 34], arc: [255, 210, 0, 255],
        glow: 0, stripe: false,
        bar: { low: [246, 246, 246], mid: [255, 210, 0], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [246, 246, 246], to: [255, 210, 0] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [205, 208, 214, 255], head: [255, 210, 0, 255],
        ink: [12, 12, 14, 255], accent: [255, 210, 0, 255], well: [0, 0, 0, 255],
    },
    // Retro (layouts retro80s.json, HUD retro.json): an 80s digital dash, amber seven-segment digits over their
    // unlit 8s, green-amber-red bar graphs. Kept bright enough for the HUD rule above.
    retro: {
        name: 'Retro',
        fg: [255, 178, 36, 255], dim: [226, 156, 40, 255], track: [255, 170, 40, 100], arc: [80, 255, 120, 255],
        glow: 0, stripe: false,
        bar: { low: [80, 255, 120], mid: [255, 178, 36], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [80, 255, 120], to: [255, 178, 36] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [255, 178, 36, 255], head: [80, 255, 120, 255],
        ink: [12, 12, 14, 255], accent: [80, 255, 120, 255], well: [0, 0, 0, 255],
        green: [80, 255, 120, 255], ghost: [255, 170, 40, 40],
    },
    // E36 (layouts e36.json, widget e36dash): the 328i cluster of the 90s, white print on black dials in a dark grey face,
    // cream needles (red on the M3 face: "mneedle"). Colours from the EU and US day photos (design/photos/e36), cleaned of the glass's glare. "night"
    // replaces these roles after sunset (nightTheme, instead of the 60 % dim): all the print, ticks, needles and LCD turn to
    // the E36's orange-red lighting from the night photos. noGarland: no holiday light string over it (a pure E36).
    e36: {
        name: 'E36',
        fg: [240, 240, 236, 255], dim: [240, 240, 236, 255], track: [255, 255, 255, 34], arc: [240, 240, 236, 255],
        glow: 0, stripe: false,
        bar: { low: [240, 240, 236], mid: [240, 240, 236], high: [235, 52, 30], midAt: 'shift' },
        rev: { from: [240, 240, 236], to: [240, 240, 236] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [62, 63, 66, 255], head: [240, 240, 236, 255],
        ink: [10, 10, 12, 255], accent: [235, 52, 30, 255],
        bezel: [12, 12, 13, 255], face: [20, 21, 22, 255], dial: [10, 10, 12, 255], mark: [240, 240, 236, 255],
        needle: [238, 232, 214, 255], hub: [38, 38, 40, 255], red: [235, 52, 30, 255], blue: [62, 150, 226, 255],
        orange: [242, 112, 34, 255], well: [12, 12, 14, 255], lcd: [255, 96, 42, 255],
        strip: [0, 0, 0, 255],      // black as BMW's own bottom row, which shows through the strips' holes
        mneedle: [236, 70, 58, 255],     // the M3 face's red needles (m3-kmh-jpn-day-face.png, cleaned of glare)
        noGarland: true,
        nightOnly: true,     // its night roles replace the whole look (hud.js), nothing else dims
        night: {     // from the night photos (us-mph-night-closeup.png): orange-red print, paler salmon needles, the face still grey
            fg: [248, 100, 80, 255], dim: [248, 100, 80, 255], arc: [248, 100, 80, 255], head: [248, 100, 80, 255],
            line: [44, 45, 49, 255],
            bezel: [10, 10, 11, 255], face: [19, 20, 21, 255], dial: [16, 15, 19, 255], mark: [248, 100, 80, 255],
            needle: [236, 150, 134, 255], hub: [28, 28, 31, 255], red: [222, 58, 44, 255], blue: [24, 110, 140, 255],
            orange: [235, 92, 28, 255], well: [8, 8, 10, 255], lcd: [255, 110, 60, 255],
            strip: [0, 0, 0, 255],
            mneedle: [230, 72, 54, 255],     // still red at night (m3-night-reference.png)
        },
    },
    // Cruise (layouts cruise.json): calm and quiet for the highway, soft white and a cool teal, no reds until needed.
    cruise: {
        name: 'Cruise',
        fg: [228, 234, 242, 255], dim: [176, 188, 204, 255], track: [255, 255, 255, 100], arc: [120, 212, 222, 255],
        glow: 0, stripe: false,
        bar: { low: [120, 212, 222], mid: [228, 234, 242], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [120, 212, 222], to: [120, 212, 222] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [96, 110, 126, 255], head: [120, 212, 222, 255],
        ink: [12, 12, 14, 255], accent: [120, 212, 222, 255], well: [0, 0, 0, 255],
    },
    // Highway (layout highway.json, Dec 12 2026): the motorway screen. White figures on black, grey labels, the cruise
    // control's ring and set speed green / white while it holds the speed ("arc", "fg") and grey while paused ("paused"). track is see-through, so
    // an arc whose signal is 0 draws nothing (the cruise ring is gone while the cruise control is off); the fuel bar's
    // empty part is "rule", as are the thin lines between the clock, the gear and the fuel.
    highway: {
        name: 'Highway',
        fg: [244, 244, 244, 255], dim: [125, 138, 150, 255], track: [0, 0, 0, 0], arc: [47, 211, 138, 255],
        glow: 0, stripe: false,
        bar: { low: [47, 211, 138], mid: [244, 244, 244], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [47, 211, 138], to: [47, 211, 138] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [40, 42, 46, 255], head: [125, 138, 150, 255],
        ink: [244, 244, 244, 255], accent: [47, 211, 138, 255], well: [0, 0, 0, 255], rule: [40, 42, 46, 255],
        hot: [255, 66, 54, 255], paused: [184, 192, 202, 255],
    },
    // Dyno (layout dyno.json, Nov 8 2026): readout tiles in BMW M's colours: near-black tiles with an M light-blue
    // strip, bars light blue -> dark blue -> red (bar1, bar2, hot), a tile goes M red (warn) over its warning limit
    dyno: {
        name: 'Dyno',
        fg: [242, 245, 250, 255], dim: [150, 164, 184, 255], track: [255, 255, 255, 28], arc: [0, 150, 224, 255],
        glow: 0, stripe: false,
        bar: { low: [0, 150, 224], mid: [40, 92, 200], high: [226, 39, 46], midAt: 'shift' },
        rev: { from: [0, 150, 224], to: [0, 150, 224] },
        bg: [0, 0, 0, 255], panel: [14, 17, 23, 255], line: [46, 56, 72, 255], head: [0, 150, 224, 255],
        ink: [12, 12, 14, 255], accent: [0, 150, 224, 255], well: [0, 0, 0, 255],
        bar1: [0, 150, 224, 255], bar2: [40, 92, 200, 255], warn: [226, 39, 46, 255],
    },
    // Ribbon (layout ribbon.json, Nov 13 2026): calm and premium. One ribbon of light under the hood line fills with the
    // revs (cool white, warming to amber, red at the top), a huge thin speed, thin side columns. Extra roles: gear (the
    // gear number), ribbon (the line's gradient), greeting (the {{holiday}} text). holidays: true = the holiday
    // editions below (ribbon_<key>, shared/holidays.js) replace it while the "holiday" setting picks one.
    ribbon: {
        name: 'Ribbon',
        fg: [244, 241, 234, 255], dim: [107, 122, 140, 255], track: [29, 39, 51, 255], arc: [201, 180, 138, 255],
        glow: 0, stripe: false,
        bar: { low: [159, 211, 255], mid: [255, 196, 107], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [159, 211, 255], to: [255, 196, 107] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [107, 122, 140, 255], head: [201, 180, 138, 255],
        ink: [12, 12, 14, 255], accent: [201, 180, 138, 255], well: [0, 0, 0, 255], gear: [233, 215, 173, 255],
        ribbon: { stops: [[159, 211, 255], [255, 255, 255], [255, 196, 107], [255, 90, 60], [255, 42, 42]], at: [0.55, 0.8, 0.93, 1] },
        holidays: true,
        deco: 0,
        greeting: '',
    },
    ribbon_xmas: {
        name: 'Ribbon · Christmas',
        fg: [246, 241, 230, 255], dim: [127, 154, 136, 255], track: [29, 39, 51, 255], arc: [232, 194, 90, 255],
        glow: 0, stripe: false,
        bar: { low: [255, 58, 58], mid: [255, 211, 107], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [255, 58, 58], to: [255, 211, 107] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [127, 154, 136, 255], head: [232, 194, 90, 255],
        ink: [12, 12, 14, 255], accent: [232, 194, 90, 255], well: [0, 0, 0, 255], gear: [232, 194, 90, 255],
        ribbon: { stops: [[255, 58, 58], [47, 220, 106], [255, 211, 107], [79, 163, 255], [255, 26, 26]], at: [0.5, 0.8, 0.86, 1] },
        bulbs: true,
        wire: [31, 58, 42],
        deco: 1,
        decoColors: [[255, 255, 255], [255, 255, 255], [255, 255, 255]],
        greeting: 'MERRY CHRISTMAS',
    },
    ribbon_thanks: {
        name: 'Ribbon · Thanksgiving',
        fg: [251, 238, 221, 255], dim: [160, 138, 112, 255], track: [29, 39, 51, 255], arc: [224, 135, 58, 255],
        glow: 0, stripe: false,
        bar: { low: [201, 162, 74], mid: [255, 154, 60], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [201, 162, 74], to: [255, 154, 60] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [160, 138, 112, 255], head: [224, 135, 58, 255],
        ink: [12, 12, 14, 255], accent: [224, 135, 58, 255], well: [0, 0, 0, 255], gear: [224, 135, 58, 255],
        ribbon: { stops: [[201, 162, 74], [255, 217, 160], [255, 154, 60], [224, 69, 31], [255, 42, 26]], at: [0.5, 0.8, 0.93, 1] },
        deco: 5,
        decoColors: [[224, 135, 58], [201, 80, 42], [217, 164, 65]],
        greeting: 'HAPPY THANKSGIVING',
    },
    ribbon_newyear: {
        name: 'Ribbon · New Year',
        fg: [255, 248, 232, 255], dim: [154, 146, 126, 255], track: [29, 39, 51, 255], arc: [242, 207, 114, 255],
        glow: 0, stripe: false,
        bar: { low: [185, 162, 106], mid: [255, 210, 74], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [185, 162, 106], to: [255, 210, 74] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [154, 146, 126, 255], head: [242, 207, 114, 255],
        ink: [12, 12, 14, 255], accent: [242, 207, 114, 255], well: [0, 0, 0, 255], gear: [242, 207, 114, 255],
        ribbon: { stops: [[185, 162, 106], [255, 244, 214], [255, 210, 74], [255, 106, 58], [255, 42, 42]], at: [0.5, 0.8, 0.93, 1] },
        deco: 4,
        decoColors: [[242, 207, 114], [255, 255, 255], [217, 176, 74]],
        greeting: 'HAPPY NEW YEAR',
    },
    ribbon_july4: {
        name: 'Ribbon · Fourth of July',
        fg: [244, 246, 255, 255], dim: [125, 140, 171, 255], track: [29, 39, 51, 255], arc: [255, 75, 75, 255],
        glow: 0, stripe: false,
        bar: { low: [58, 107, 255], mid: [255, 128, 128], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [58, 107, 255], to: [255, 128, 128] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [125, 140, 171, 255], head: [255, 75, 75, 255],
        ink: [12, 12, 14, 255], accent: [255, 75, 75, 255], well: [0, 0, 0, 255], gear: [255, 75, 75, 255],
        ribbon: { stops: [[58, 107, 255], [255, 255, 255], [255, 128, 128], [255, 51, 51], [255, 26, 26]], at: [0.5, 0.8, 0.93, 1] },
        deco: 3,
        decoColors: [[255, 75, 75], [111, 149, 255], [255, 255, 255]],
        greeting: 'FOURTH OF JULY',
    },
    // ---- the themes from FDX100's KurdBimmer Themes (MIT): their palettes, unchanged but for KurdBimmer's
    // Classic, called classicdial here (Cluster Themes' 'classic' is the HUD palette every layout falls back to)
    hybrid: {
        name: 'Hybrid',
        fg: [240, 243, 248, 255], dim: [128, 134, 146, 255], track: [44, 48, 56, 255], arc: [96, 190, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [240, 243, 248], mid: [240, 243, 248], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [240, 243, 248], to: [240, 243, 248] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [70, 74, 82, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [240, 243, 248, 255], well: [0, 0, 0, 255],
    },
    // Alpina (layout alpina.json): black with Alpina blue panels, cool white scales, a red needle.
    alpina: {
        name: 'Alpina',
        fg: [236, 242, 255, 255], dim: [140, 165, 215, 255], track: [40, 60, 120, 255], arc: [70, 150, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [70, 150, 255], mid: [70, 150, 255], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [70, 150, 255], to: [70, 150, 255] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [225, 236, 255, 255], head: [180, 205, 255, 255],
        ink: [12, 12, 14, 255], accent: [70, 150, 255, 255], well: [0, 0, 0, 255],
    },
    // Concept (layout concept.json): black, glossy blue lines, amber swooshes, white numbers.
    concept: {
        name: 'Concept',
        fg: [244, 247, 252, 255], dim: [120, 150, 190, 255], track: [40, 60, 100, 255], arc: [255, 178, 40, 255],
        glow: 0, stripe: false,
        bar: { low: [255, 178, 40], mid: [255, 178, 40], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [255, 178, 40], to: [255, 178, 40] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [200, 225, 255, 255], head: [190, 215, 255, 255],
        ink: [12, 12, 14, 255], accent: [255, 178, 40, 255], well: [0, 0, 0, 255],
    },
    // Live Cockpit (layout live.json): white numbers, a blue half and a red half.
    live: {
        name: 'Live Cockpit',
        fg: [244, 247, 252, 255], dim: [150, 160, 180, 255], track: [40, 50, 80, 255], arc: [0, 178, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [0, 178, 255], mid: [0, 178, 255], high: [255, 0, 57], midAt: 'shift' },
        rev: { from: [255, 0, 57], to: [255, 0, 57] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [0, 178, 255, 255], head: [0, 178, 255, 255],
        ink: [12, 12, 14, 255], accent: [255, 96, 120, 255], accent2: [64, 170, 255, 255], amber: [255, 170, 0, 255], well: [0, 0, 0, 255],
        lblue: [120, 170, 245, 255], pink: [236, 140, 140, 255], red: [242, 31, 41, 255], lgrey: [150, 170, 205, 255],
    },
    // Eco (layout eco.json): deep blue black, cyan rings, a green eco accent, amber then red as the load rises.
    eco: {
        name: 'Eco',
        fg: [242, 248, 255, 255], dim: [110, 150, 200, 255], track: [30, 60, 120, 120], arc: [64, 190, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [64, 190, 255], mid: [255, 170, 40], high: [255, 60, 60], midAt: 'shift' },
        rev: { from: [64, 190, 255], to: [64, 190, 255] },
        bg: [2, 7, 18, 255], panel: [2, 7, 18, 255], line: [64, 190, 255, 255], head: [120, 200, 255, 255],
        ink: [12, 12, 14, 255], accent: [64, 190, 255, 255], well: [2, 7, 18, 255],
        cy: [48, 160, 255, 255], green: [70, 225, 150, 255], amber: [255, 170, 40, 255],
    },
    // Classic (layout classic.json): the analog cluster at night: red-orange on black.
    classicdial: {
        name: 'Classic',
        fg: [255, 240, 232, 255], dim: [190, 110, 90, 255], track: [70, 20, 14, 255], arc: [255, 72, 34, 255],
        glow: 0, stripe: false,
        bar: { low: [255, 72, 34], mid: [255, 72, 34], high: [255, 28, 18], midAt: 'shift' },
        rev: { from: [255, 72, 34], to: [255, 72, 34] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [255, 72, 34, 255], head: [255, 120, 80, 255],
        ink: [12, 12, 14, 255], accent: [255, 72, 34, 255], well: [0, 0, 0, 255],
    },
    // Night Drive (layout night.json): near black, warm white text, dim amber.
    night_drive: {
        name: 'Night Drive',
        fg: [232, 218, 196, 255], dim: [150, 126, 98, 255], track: [40, 32, 24, 255], arc: [236, 148, 52, 255],
        glow: 0, stripe: false,
        bar: { low: [236, 148, 52], mid: [236, 148, 52], high: [200, 70, 44], midAt: 'shift' },
        rev: { from: [236, 148, 52], to: [236, 148, 52] },
        bg: [2, 2, 3, 255], panel: [2, 2, 3, 255], line: [150, 112, 70, 255], head: [200, 160, 110, 255],
        ink: [12, 12, 14, 255], accent: [226, 150, 66, 255], well: [2, 2, 3, 255],
    },
    // M Digital (layout mdigital.json): white on black with M orange bands.
    mdigital: {
        name: 'M Digital',
        fg: [244, 246, 248, 255], dim: [150, 150, 156, 255], track: [50, 50, 56, 255], arc: [255, 112, 40, 255],
        glow: 0, stripe: false,
        bar: { low: [255, 112, 40], mid: [255, 112, 40], high: [255, 30, 20], midAt: 'shift' },
        rev: { from: [255, 112, 40], to: [255, 112, 40] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [244, 246, 248, 255], head: [255, 140, 80, 255],
        ink: [12, 12, 14, 255], accent: [255, 112, 40, 255], well: [0, 0, 0, 255],
    },
    // Blue Dials (layout bluedials.json): white on a vivid blue, red needles.
    bluedials: {
        name: 'Blue Dials',
        fg: [245, 246, 252, 255], dim: [150, 170, 230, 255], track: [30, 50, 140, 255], arc: [86, 156, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [86, 156, 255], mid: [86, 156, 255], high: [255, 40, 60], midAt: 'shift' },
        rev: { from: [86, 156, 255], to: [86, 156, 255] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [86, 156, 255, 255], head: [150, 190, 255, 255],
        ink: [12, 12, 14, 255], accent: [86, 156, 255, 255], well: [0, 0, 0, 255],
    },
    // ePower (layout epower.json): the plug-in hybrid cluster: grey-white on navy, blue eDrive accents, a red-orange needle.
    epower: {
        name: 'ePower',
        fg: [236, 240, 248, 255], dim: [150, 158, 176, 255], track: [30, 40, 70, 255], arc: [64, 150, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [64, 150, 255], mid: [64, 150, 255], high: [255, 88, 44], midAt: 'shift' },
        rev: { from: [64, 150, 255], to: [64, 150, 255] },
        bg: [1, 3, 10, 255], panel: [1, 3, 10, 255], line: [206, 212, 228, 255], head: [150, 190, 255, 255],
        ink: [12, 12, 14, 255], accent: [64, 150, 255, 255], well: [1, 3, 10, 255],
    },
    // Digital Rain (layout rain.json): phosphor green on black.
    rain: {
        name: 'Digital Rain',
        fg: [140, 255, 170, 255], dim: [0, 150, 64, 255], track: [0, 60, 24, 255], arc: [0, 235, 80, 255],
        glow: 0, stripe: false,
        bar: { low: [0, 235, 80], mid: [140, 255, 170], high: [255, 60, 60], midAt: 'shift' },
        rev: { from: [0, 235, 80], to: [0, 235, 80] },
        bg: [0, 5, 1, 255], panel: [0, 5, 1, 255], line: [0, 235, 80, 255], head: [140, 255, 170, 255],
        ink: [0, 10, 2, 255], accent: [0, 235, 80, 255], well: [0, 5, 1, 255], amber: [255, 190, 30, 255],
    },
    // Neon City (layout neon.json): Cyberpunk yellow, cyan and magenta on near black.
    neon: {
        name: 'Neon City',
        fg: [252, 238, 10, 255], dim: [150, 140, 40, 255], track: [36, 10, 52, 255], arc: [20, 242, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [252, 238, 10], mid: [255, 128, 12], high: [255, 30, 150], midAt: 'shift' },
        rev: { from: [252, 238, 10], to: [255, 30, 150] },
        bg: [4, 1, 10, 255], panel: [4, 1, 10, 255], line: [20, 242, 255, 255], head: [20, 242, 255, 255],
        ink: [10, 2, 18, 255], accent: [20, 242, 255, 255], well: [4, 1, 10, 255],
    },
    // Glass (layout glass.json): white numerals on dark navy, steel-blue glass and a blue needle.
    glass: {
        name: 'Glass',
        fg: [244, 247, 252, 255], dim: [150, 170, 205, 255], track: [30, 50, 100, 255], arc: [60, 130, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [60, 130, 255], mid: [60, 130, 255], high: [255, 90, 60], midAt: 'shift' },
        rev: { from: [60, 130, 255], to: [60, 130, 255] },
        bg: [3, 6, 18, 255], panel: [3, 6, 18, 255], line: [200, 215, 240, 255], head: [150, 190, 255, 255],
        ink: [10, 12, 24, 255], accent: [60, 190, 255, 255], well: [3, 6, 18, 255], amber: [255, 170, 20, 255],
    },
    // E46 (layout e46.json): the white-faced analog cluster: red numbers and notches, black ink, an orange LCD.
    e46: {
        name: 'E46 M3',
        fg: [236, 236, 232, 255], dim: [120, 120, 124, 255], track: [60, 60, 64, 255], arc: [226, 40, 30, 255],
        glow: 0, stripe: false,
        bar: { low: [226, 40, 30], mid: [248, 150, 30], high: [226, 40, 30], midAt: 'shift' },
        rev: { from: [226, 40, 30], to: [226, 40, 30] },
        bg: [6, 6, 8, 255], panel: [6, 6, 8, 255], line: [226, 40, 30, 255], head: [226, 40, 30, 255],
        ink: [20, 20, 22, 255], accent: [226, 40, 30, 255], well: [6, 6, 8, 255],
        redn: [176, 40, 34, 255], inkb: [34, 32, 32, 255], lcdink: [110, 34, 10, 255],
    },
    // Apex (layout apex.json): two big dials, white speed and orange revs, on black.
    apex: {
        name: 'Apex',
        fg: [244, 246, 250, 255], dim: [132, 138, 150, 255], track: [255, 255, 255, 26], arc: [255, 106, 26, 255],
        glow: 0, stripe: false,
        bar: { low: [244, 246, 250], mid: [255, 106, 26], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [244, 246, 250], to: [255, 106, 26] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [150, 156, 168, 255], head: [255, 106, 26, 255],
        ink: [12, 12, 14, 255], accent: [255, 106, 26, 255], well: [0, 0, 0, 255],
    },
    // Luxe (layout luxe.json): a classic, luxurious e-drive cluster, espresso black with champagne gold and ivory.
    luxe: {
        name: 'Luxe',
        fg: [241, 234, 216, 255], dim: [158, 145, 122, 255], track: [201, 168, 106, 30], arc: [214, 178, 108, 255],
        glow: 0, stripe: false,
        bar: { low: [214, 178, 108], mid: [236, 200, 120], high: [226, 80, 60], midAt: 'shift' },
        rev: { from: [214, 178, 108], to: [226, 80, 60] },
        bg: [5, 4, 3, 255], panel: [5, 4, 3, 255], line: [150, 124, 80, 255], head: [214, 178, 108, 255],
        ink: [12, 9, 6, 255], accent: [214, 178, 108, 255], well: [5, 4, 3, 255], green: [118, 204, 170, 255],
    },
    // Arc Digital (layout arcd.json): a digital sports-car cluster, white seven-segment digits on black with grey panels.
    arcd: {
        name: 'Arc Digital',
        fg: [236, 238, 240, 255], dim: [150, 154, 152, 255], track: [44, 46, 44, 255], arc: [92, 224, 44, 255],
        glow: 0, stripe: false,
        bar: { low: [92, 224, 44], mid: [236, 200, 40], high: [230, 60, 40], midAt: 'shift' },
        rev: { from: [92, 224, 44], to: [230, 60, 40] },
        bg: [0, 0, 0, 255], panel: [24, 25, 24, 255], line: [52, 54, 52, 255], head: [92, 224, 44, 255],
        ink: [10, 10, 10, 255], accent: [92, 224, 44, 255], well: [0, 0, 0, 255],
    },
    // Starlight (layout starlight.json): a night sky, a glowing ring, pale blue-white light curtains, red at the redline.
    starlight: {
        name: 'Starlight',
        fg: [240, 241, 245, 255], dim: [120, 126, 140, 255], track: [44, 48, 60, 255], arc: [200, 224, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [200, 224, 255], mid: [236, 214, 160], high: [236, 62, 52], midAt: 'shift' },
        rev: { from: [200, 224, 255], to: [236, 62, 52] },
        bg: [0, 0, 2, 255], panel: [12, 14, 22, 255], line: [150, 160, 190, 255], head: [200, 224, 255, 255],
        ink: [10, 10, 14, 255], accent: [200, 224, 255, 255], well: [0, 0, 2, 255],
    },
    // Dewdrop (layout dewdrop.json): black and graphite glass, water drops, ice-blue light.
    dewdrop: {
        name: 'Dewdrop',
        fg: [244, 246, 250, 255], dim: [100, 106, 122, 255], track: [60, 66, 80, 255], arc: [168, 205, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [168, 205, 255], mid: [236, 214, 160], high: [236, 62, 52], midAt: 'shift' },
        rev: { from: [168, 205, 255], to: [236, 62, 52] },
        bg: [0, 0, 0, 255], panel: [30, 34, 44, 255], line: [110, 120, 140, 255], head: [168, 205, 255, 255],
        ink: [10, 10, 14, 255], accent: [168, 205, 255, 255], well: [0, 0, 0, 255],
    },
    // Cream (layout cream.json): a retro cluster, cream dials on a charcoal ground.
    cream: {
        name: 'Cream',
        fg: [58, 56, 46, 255], dim: [120, 118, 98, 255], track: [150, 148, 120, 255], arc: [30, 30, 26, 255],
        glow: 0, stripe: false,
        bar: { low: [30, 30, 26], mid: [200, 160, 60], high: [200, 40, 40], midAt: 'shift' },
        rev: { from: [30, 30, 26], to: [200, 40, 40] },
        bg: [22, 22, 20, 255], panel: [12, 12, 11, 255], line: [58, 58, 46, 255], head: [180, 175, 120, 255], lcd: [206, 210, 190, 255], big: [38, 37, 30, 255],
        night: { fg: [255, 178, 84, 255], big: [255, 196, 110, 255], dim: [150, 110, 60, 255] },
        ink: [10, 10, 10, 255], accent: [200, 190, 130, 255], well: [22, 22, 20, 255],
    },
    // Navi (layout navi.json): black, graphite cards, red speed arc, orange fuel.
    navi: {
        name: 'Navi',
        fg: [244, 246, 250, 255], dim: [138, 142, 150, 255], track: [52, 54, 58, 255], arc: [196, 22, 26, 255],
        glow: 0, stripe: false,
        bar: { low: [196, 22, 26], mid: [255, 168, 40], high: [255, 60, 50], midAt: 'shift' },
        rev: { from: [196, 22, 26], to: [255, 90, 60] },
        bg: [0, 0, 0, 255], panel: [30, 31, 34, 255], line: [70, 72, 78, 255], head: [196, 22, 26, 255],
        ink: [8, 8, 10, 255], accent: [196, 22, 26, 255], well: [0, 0, 0, 255],
    },
    // M Dials (layout m5.json): black, white and the M red.
    m5: {
        name: 'M Dials',
        nightKeep: true,     // no night colours: the M5 dims the whole screen at night and keeps its whites (grey numbers only with the engine off)
        fg: [244, 245, 250, 255], dim: [150, 154, 162, 255], track: [52, 54, 60, 255], arc: [255, 28, 40, 255],
        glow: 0, stripe: false,
        bar: { low: [255, 255, 255], mid: [255, 150, 40], high: [255, 28, 40], midAt: 'shift' },
        rev: { from: [255, 255, 255], to: [255, 28, 40] },
        bg: [0, 0, 0, 255], panel: [14, 14, 18, 255], line: [226, 228, 236, 255], head: [255, 28, 40, 255],
        ink: [8, 8, 10, 255], accent: [255, 28, 40, 255], well: [0, 0, 0, 255],
    },
    // Radar Red (layout radarred.json): the sporty red version of Radar.
    radarred: {
        name: 'Radar Red',
        fg: [248, 244, 242, 255], dim: [150, 120, 118, 255], track: [58, 44, 44, 255], arc: [236, 60, 50, 255],
        glow: 0, stripe: false,
        bar: { low: [236, 60, 50], mid: [255, 150, 60], high: [255, 60, 50], midAt: 'shift' },
        rev: { from: [236, 60, 50], to: [255, 120, 80] },
        bg: [0, 0, 0, 255], panel: [12, 8, 8, 255], line: [130, 70, 66, 255], head: [236, 60, 50, 255],
        ink: [10, 6, 6, 255], accent: [236, 60, 50, 255], well: [0, 0, 0, 255],
    },
    // Radar (layout radar.json): black, white and a radar green.
    radar: {
        name: 'Radar',
        fg: [244, 247, 244, 255], dim: [120, 136, 124, 255], track: [50, 58, 54, 255], arc: [98, 224, 120, 255],
        glow: 0, stripe: false,
        bar: { low: [98, 224, 120], mid: [220, 220, 110], high: [236, 70, 56], midAt: 'shift' },
        rev: { from: [98, 224, 120], to: [236, 70, 56] },
        bg: [0, 0, 0, 255], panel: [8, 12, 10, 255], line: [80, 120, 92, 255], head: [98, 224, 120, 255],
        ink: [6, 10, 8, 255], accent: [98, 224, 120, 255], well: [0, 0, 0, 255],
    },
};
// every theme: the shift-point red, used by "hot" (the gear and SHIFT at the shift point, the rev bar past it)
Object.keys(THEMES).forEach((k) => { THEMES[k].hot = [255, 42, 42, 255]; });

// Redline layout (after cauliflowermossgrape's Redline app): rev bar segments ramp rev.from -> rev.to up to
// the shift point; the shift lights run green -> yellow -> red in every theme; grade badges by verdict.
const LIGHTS = { green: [47, 210, 122], yellow: [255, 194, 26], red: [255, 42, 42], blue: [40, 110, 255] };
const VERDICT = {
    'SPOT ON': [47, 210, 122, 255], EARLY: [255, 194, 26, 255], LATE: [255, 138, 26, 255],
    LIMITER: [255, 42, 42, 255], 'COLD REV': [61, 139, 255, 255], COLD: [61, 139, 255, 255],
};

// The M tricolour stripe: light blue, dark blue, red (brightened for the HUD).
const M_STRIPE = [[79, 180, 255, 255], [47, 91, 216, 255], [232, 38, 45, 255]];

/** A colour from a role name ("fg") or a literal [r,g,b,a]. */
function color(theme, c) {
    if (Array.isArray(c)) return c;
    return theme[c] || theme.fg;
}

/** A theme with its whites and greys at brightness k (0..1): the night colours (Cluster Themes "nightDim"). */
function dimTheme(theme, k) {
    const out = {};
    Object.keys(theme).forEach((key) => {
        const c = theme[key];
        const grey = Array.isArray(c) && c.length >= 3 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 40;
        out[key] = grey ? [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)].concat(c.length > 3 ? [c[3]] : []) : c;
    });
    out.name = theme.name;
    return out;
}

/** The theme as drawn after sunset: its own "night" roles when it has them (E36's orange-red lighting), else its
 *  whites and greys dimmed to k. */
function nightTheme(theme, k) {
    if (!theme.night) return dimTheme(theme, k);
    const out = Object.assign({}, theme, theme.night, { name: theme.name });
    delete out.night;
    return out;
}

module.exports = { THEMES, M_STRIPE, LIGHTS, VERDICT, color, nightTheme, dimTheme };
