'use strict';
// Used by the offline baker and at upload. A changed shape must never
// silently display a scale calibrated for a different layout.
function geometry(w) {
    return JSON.stringify([w.x,w.y,w.w,w.h,w.path,w.flip,w.lineW,w.ticks,w.swoosh,w.panel,
        w.mini,w.miniBand,w.underline,w.star,w.starOrigin,w.arcs,w.steps,w.miniArcs,w.quantity]);
}
module.exports = { geometry };
