'use strict';
// Zeiger's engine (https://github.com/vucko-adv/apps, MIT, Copyright (c) 2026 vucko-adv; parts bimmer-lab, MIT), embedded in
// JittersCluster as shared/z_hud_data.js: its own modules renamed z_*, otherwise as Zeiger has it. See z_engine.js.
/**
 * The app's data folder hud/ (fonts, built-in layouts). The kit's build packs it into
 * hud.pack next to this file; kit/pack.js reads the pack, or the plain folder when there
 * is none (running from apps/ on the Mac). json(rel) returns {} for a missing file.
 */
const path = require('path');

module.exports = require('./kit/pack').open(path.join(__dirname, 'zhud'));      // JittersCluster: Zeiger's data in its own folder (apps/jitters_cluster/zhud)
