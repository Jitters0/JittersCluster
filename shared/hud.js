'use strict';
/**
 * The drawing engine, shared by every bimmer-lab app that draws through cluster-render
 * (robertnisipeanu/idrive-apps, native/cluster-render): it connects, builds the active layout's layers in
 * the active theme (one effect layer per shader widget, the image widgets packed into sheets, below), and
 * keeps live widgets updated from the kit's car.js.
 * Started by an app's main.js with the kit's ctx (settings, signals, log, spec, dataDir).
 * It lives in the repo's shared/ folder; app.json "shared" ships it with each app.
 *
 * Which display: app.json config.target, "hud" (800x480, the windshield HUD; the default) or
 * "panel" (1920x720, the whole instrument cluster, drawn over BMW's own gauges).
 * config.statusName names it on the status row ("HUD", "Cluster").
 * Which layout: with the "byMode" setting on and the car's drive mode known (FES
 * statusFESVehicleDynamicSwitchHMI), the "inComfort" / "inSport" / "inEco" setting; otherwise "hudLayout".
 * The layout name "off" draws nothing, so BMW's own HUD or cluster shows (and the other app can have the
 * shared scene: cluster-render never shows the HUD and the cluster panel at once). The two apps tell each other
 * what they show (screen.js): when the driver gives the screen to the other one (page.js asks first), this one
 * draws nothing until a theme or layout is picked on its own page again.
 * The colour theme is the layout's own "theme" when it has one (the cluster themes), else the "hudTheme"
 * setting (auto = Night after sunset).
 *
 * Effect shaders: cluster-render's v_uv has (0,0) at the TOP-left (PROTOCOL.md; confirmed on the car,
 * Nov 4 2026, when a box's header strip drew at the bottom). The bench draws the same way.
 *
 * Layer packing (Nov 5 2026): cluster-render draws at most 8 layers per client connection (its
 * CompositorLimits.per_client; 32 across all clients; a 9th is refused with "too many layers"), which the car
 * photos showed as a theme's shaders plus the first few text widgets. So the image widgets (text, scale, stripe, badge, gridlabels, icon, swatchimg) are
 * packed into SHEETS, one image layer per sheet, instead of one layer each. Widgets are grouped by
 * (class, z) and placed in file order: a widget goes into the first sheet of its group opened after every
 * earlier layer or widget its rect intersects (so an image widget never clobbers one it overlaps, and
 * file order still decides what is on top) AND whose union box with it stays within the sheet size limit,
 * else a new sheet is opened. A sheet's rect is the union box of its members (iw/ih that size). On create
 * every member is painted into a local buffer and the sheet is sent whole once (a 1920x720 RGBA whole write
 * is 5,529,600 bytes, under the 5,529,664 message limit; the client keeps its own whole copy); after that
 * every member update is a dirty rect of the sheet, translated by the sheet's offset (_blit; gridlabels
 * keeps its small-rects path). Effect widgets are one layer each, as before. An image widget with
 * "own": true gets its own layer as before (the calibration probes use it to count how many layers the car
 * draws).
 * Sheet size vs layer count: a rebuild re-sends every sheet whole, through the car's upload budget (floor
 * 2000 KB/s, ceiling 5500, the HUD gets at most half), so sheets are kept small: the limit starts at a
 * quarter of the target area (345,600 px on the panel, 96,000 on the HUD). If that needs more than
 * LAYER_BUDGET (8) layers in all (effects + own + sheets), the limit is doubled and the layout re-planned,
 * up to unlimited; if even unlimited needs more than 8, a warning says so and the layout is drawn anyway.
 * The rebuild log line names the layout, widget and layer counts, the limit used and the bytes of the
 * whole-sheet writes; the status row names the layer count, not the widget count; and two seconds after a
 * rebuild cluster-render's own status text is asked for and logged.
 *
 * Widget types (hud/layouts/*.json, or <data>/layouts/ overrides, see layouts.js):
 *   text      image layer; template tokens below, a font from hud/fonts, colour role; "lead": { icon, w, h, gap, cy } an
 *             icon (icons.js) in the text's colour just before its first character, wherever the alignment puts it
 *             (w x h px, gap px to the text, its centre cy px from the box's top; the E36 LCD's range)
 *   scale     image layer; the shift bar's rpm numbers (0 .. bar max / 1000), evenly spread
 *   stripe    image layer; the M tricolour stripe
 *   shiftbar  effect layer; shaders.js shiftbar, lit by rpm, zones from the redline
 *   arc       effect layer; shaders.js arc, lit by a signal between min and max
 *   revbar    effect layer; shaders.js revbar, the G20-style slanted rev bar (Redline layout):
 *             "barH" bar height, "top" room for the marks above it, "slant" px, "over" rpm past the
 *             redline's thousand the scale runs to (1000: a 7000 redline gives 0..8)
 *   lights    effect layer; shaders.js lights, shift lights filling from "from" rpm (3000) up to the shift point
 *   badge     image layer; a rounded tag with text: "tone" verdict (the last shift's grade colour) or cold
 *   fill      effect layer; a solid colour (role "color", default "bg") over the whole widget, with an
 *             optional see-through "hole": [x, y, w, h] in target px, cut only while the bool setting
 *             "holeWhen" is on (true: always; the cluster's map window), shrunk by "holeInset" px on every side (6) with
 *             "holeRadius" px corners (28), so BMW's own cluster doesn't peek out at the window's corners.
 *             Opaque fill hides BMW's gauges under it.
 *   box       effect layer; a framed box: "fill" and "line" roles, "border" px, "radius" px, and a
 *             header strip "head" px tall in role "headColor" (its label is a text widget on top)
 *   mdash     effect layer; the M theme's whole backdrop (shaders.js mdash): "card" [x, yBottom, rBottom, rTop] (the
 *             left card, traced off the M8 photo: outer edge x, bottom y, the big round at the bottom outer corner, the
 *             rounding where the top curve meets the outer edge; the right card is its mirror), "cardTop" [a, b, c] (the
 *             card's top edge, y = a x^2 + b x + c), "cardCutR" [cx, cy, r] (the right card's lower outer corner cut on
 *             that circle, in the mirrored left frame), "cardFill" 0..1 (grey level, 0 = black: outline only), "blade" { xm, ym,
 *             kTop, kBot, round } (the left rev blade's outer edge, as mtach; the card ends "bladeGap" px before it),
 *             "line" [x0, y, x1, cap], "tyres" [cx, cy, scale] (the tyre block's car glyph and dividers; the eight
 *             readouts are text widgets with {{tyreP:FL}} .. {{tyreT:RR}} and {{u:pressure}}), "gaugeL" / "gaugeR" { cx, cy, r, (a dial as the M8's: a thin glass bracket whose outer edge is the circle cx, cy, r, lit from the bottom up to the value, drawn over the card; the right one is the left one's mirror)
 *             signal, min, max }, "mark" [x, y, scale], "segbars" [{ x, y, w, h, max, signal } x up to 4] (the
 *             setup level bars, "segSlant" px; the segment at round(signal) is red). Positions in target px.
 *   mtach     effect layer; the M rev bar: "side" left|right, "max" rpm, and in target px for the LEFT bar
 *             "y0" (0 rpm), "y8" (max), "ym" (the bend), "xm" (outer edge x at the bend; the right bar gives
 *             its own, mirrored), "kTop" / "kBot" (x per y px above / below the bend), "round", "wBot" / "wTop" / "wBend"
 *   mview     effect layer; the whole M view theme (shaders.js mview, layout made by design/gen_mview.py): "path" (the
 *             left scale's line, target px, at most 32 points, its corners already rounded; the right scale is its
 *             mirror), "scale" [arc length at 0, at the top mark], "dial" [x, y, r] and "dialAng" [full, empty] (the fuel
 *             dial; the oil one is its mirror), "line" [x0, x1, y, bottom line end x]; speed 0..MVIEW_SPEED, revs
 *             0..MVIEW_RPM; the map window as fill ("hole", "holeWhen"), an oval feathered over "holeOval" px if set;
 *             "panel" [[top x, y], [middle x, y], [bottom x, y], inset]: the dark panel inside the left scale (from
 *             inset px inside the line to that chevron edge; mirrored right) and BMW's red glow by the needle. A layout with "mapLive": true and no widget
 *             toggled on mapUp opens and closes the window by u_hole alone, without a rebuild
 *   aview     effect layer; the whole Alpina theme (shaders.js ALPINA, layout made by tools/gen_alpina.py): the scales' line,
 *             numbers' arc lengths, panels and wordmark in target px; the map window as fill ("hole", "holeWhen",
 *             "holeOval" feather px), opened and closed live with "mapLive"
 *   cmap      effect layer; the Concept theme's middle (shaders.js CMAP): black with "bars" (grey dashes); the map window as
 *             fill ("hole", "holeWhen", "holeOval")
 *   cview     effect layer; one of the Concept theme's gauges (shaders.js CVIEW, layout made by tools/gen_concept.py): "path"
 *             (the glossy line), "flip", "ticks", "swoosh" and "miniBand" (depth bands by arc length), "panel", "quantity"
 *             (speed | rpm), "steps" / "arcs" (value -> arc length), "miniArcs" (the little gauge's empty and full)
 *   eside     effect layer; a side gauge: a thin open arc with inward ticks and a floating radial needle (shaders.js ESIDE, the ePower theme): "center", "radius",
 *             "half", "start" / "sweep", "needle", "ticks", "block", "fill", "signal" with "min" / "max"
 *   wdial     effect layer; a white analog dial with a notched red scale line (shaders.js WDIAL, the E46 theme): "rings", "start" / "sweep", "notch", "inner",
 *             "zones", "band", "gap", "dashes", "cap", "needleLength", "needleColor", "signal" with "min" / "max"
 *   wgauge    effect layer; a small white gauge with a scale arc, ticks, coloured blocks and a red needle (shaders.js WGAUGE, the E46 theme): "pivot", "arc", "ticks",
 *             "blocks", "face" (omit: no face), "needle" { length, from, to, signal, min, max }, "pivotRadius"
 *   segarc    effect layer; the Arc Digital theme's rev arc of slats (shaders.js SEGARC): "center", "radii", "tick", "zones", "angles", lit by the revs
 *   creamdial effect layer; a cream-faced dial with a ticked band, a black fill and a red zone (shaders.js CREAMDIAL, the Cream theme): "dial" { center, radius, start, sweep, band [in, out, fill out], minors, majorEvery, red, shine (1) }, "signal", "min", "max" ({ metric, us }); the face turns dim amber at night (nightDim Auto, after sunset)
 *   lcside    effect layer; a chevron scale of the Live Hybrid theme (shaders.js LCSIDE): "outline", "panel", "leaders", "focus", "lead", "width", "tickStep", "glow", "glowBox", "panelColor"
 *   lcmid     effect layer; the dark middle display (LCMID): "poly", "color", "light"; the map window as fill ("hole", "holeWhen")
 *   lcband    effect layer; a gauge band (LCBAND): "poly", "lines", "lineW", "double", "axis", "zones", "marks", "signal", "min", "max", "color", "track", "edgeDark"
 *   musiccard effect layer; the Navi theme's glass music card (MUSICCARD): "card" { rect, radius, art, bar }, the map window as fill ("hole", "holeWhen")
 *   speedarc  effect layer; the Navi theme's speed arc, a red wedge with a glowing head, ticks and a running light (shaders.js SPEEDARC): "arc" { center, radius, depth, start, sweep, ticks }, "signal", "min" / "max", "glide"
 *   radar     effect layer; a radar-sweep rev gauge (shaders.js RADAR, the Radar theme): "radar" { center, radius }, "rpmMax" (10000); a load arc (powerPct) beyond the 7
 *   neonarc   effect layer; a big thin neon ellipse arc (NEONARC): "ellipse" { center, axes, half, core }
 *   neonlamp  effect layer; neon line drawings (NEONLAMP): "chains" [[[x, y, width, brightness (negative: amber)], ...], ...] (28 vertices in all), "rings" [[x, y, radius, width (100+: hexagon), brightness] x4], "fill" (8 corners), "haze" (0..1), "tint" (1: red instead of green, on radar / neonarc / neonlamp), "fps" (4: how often the breathing glow steps)
 *   dewdrops  effect layer; rings of water drops round the speed (shaders.js DEWDROPS, the Dewdrop theme): "drops" { center, rings }, "rpmMax" (8000), "fps" (6: how often the drops step through their birth and fade)
 *   slant     effect layer; a slanted glass panel right of a line (SLANT): "line" [x0, y0, x1, y1], "fill" [r, g, b, strength], "edge" [strength, width]
 *   stars     effect layer; a night sky (shaders.js STARS, the Starlight theme): "sky" [y where it thins, y where it is gone, y of the bright top edge], "fps" (6: how often the twinkle steps)
 *   ringfx    effect layer; the glowing ring round the speed (RINGFX): "ring" [centre x, centre y, radius, dark disc strength]
 *   rails     effect layer; two thin rails into the ring on both sides, drawn by the shader (RAILS): "segs" four [x0, y0, x1, y1] of the left side, "red", "width"
 *   beam      effect layer; a light curtain whose edge slides along "marks" [[thousand rpm, x], ...] with the revs (BEAM): "rail", "edge", "floor", "tip", "mirror", "red" [x of the 7, x of the 8] (violet, then red, over that stretch)
 *   gdial     effect layer; a glass-ring dial with a blue needle and comet glow (shaders.js GDIAL, the Glass theme): "rings", "start" / "sweep", "tail", "majors" /
 *             "minors" / "tickLen", "level" { radius, width, start, sweep, signal, min, max }, "redBand", "needle", "glow", "signal" with "min" / "max" ({ us, metric } or a number)
 *   gpoly     effect layer; soft gradient polygons and glowing lines (shaders.js GPOLY, the Glass theme's road and brackets): "polys", "lines", the map window as "hole"
 *   csky      effect layer; a night-city skyline with twinkling neon windows (shaders.js CSKY, the Neon City theme): "baseY", "building", "brightness",
 *             "clear" (dimmed rectangles), "clearDim", "feather", the map window as "hole" / "holeWhen"
 *   neon      effect layer; neon line segments and the slanted rev strip (shaders.js NEON): "lines" [{ seg, color, half }], "strip" { rect, cells, slant, gap,
 *             orange, magenta, max }
 *   mrain     effect layer; falling glyph columns (shaders.js MRAIN, the Digital Rain theme): "cell" [w, h], "color", "brightness", "clear" (dimmed
 *             rectangles), "clearDim", "feather", "tail", "speedGain" (the rain runs faster with the speed), "heat" { at: [amber from, red from] (fractions of the redline), mid, hot, rush } (the rain turns amber then red with the revs)
 *   aclock    effect layer; an analog clock (shaders.js ACLOCK): "radius", "tick" [length, half width, fine tick length], "hands", "ticks" (rgb); it follows the
 *             clock and the "timeZone" setting
 *   mband     effect layer; the M Digital theme's two curved rev bands, brackets and divider (shaders.js MBAND): "band" (the left band's
 *             centre line, bottom to top), "axis" (the mirror x), "halfWidth", "inner", "lines", "redFrom", "tickSpacing", "edge", "orange", "fill"
 *   adial     effect layer; a round analog dial (shaders.js ADIAL, the Classic theme): "center" [x, y] (target px; default the box's middle), "radius", "hub", "start" / "sweep", "majors" / "minors" /
 *             "tickLen", "redFrom", "needle", "ring", "bezelColor", "innerDisc" [radius fraction, r, g, b], "shadow" [strength, margin deg, soft deg, arc 0 | 1] (the face goes dark between the start of the scale and the needle; arc 1 makes the face an arc), colours; "signal" with "min" / "max" (each a number or { us, metric })
 *             "art": "<hud/art name>" (or { us, metric }; M Dials): the still parts are that baked picture (tools/bake_m5.js) under the
 *             light shader shaders.js M5DIAL, which draws only the needle, the hub, the redline and the marks' colour
 *   apanel    effect layer; the Classic theme's lit display in the middle (shaders.js APANEL): "rect", "radius", "top" / "bottom", "ribs"
 *   efloor    effect layer; the Eco theme's glowing perspective floor (shaders.js EFLOOR): "vp" [x, y] the vanishing point, "half" its
 *             half width at the layer's bottom, "color" / "glow" (rgb)
 *   lstrip    effect layer; the Live Cockpit theme's bottom strip (shaders.js LSTRIP): "strip", "dividers", "blue" / "red" (gradients),
 *             the Waze map's window "win" cut see-through while "holeWhen" (mapUp) is on
 *   lgauge    effect layer; one of the Live Cockpit theme's gauges (shaders.js LGAUGE, layout made by tools/gen_live.py): "outer",
 *             "inner", "band" (outlines), "ticks", "marks", "scale" (value -> row of the band's cut), "quantity" (speed | rpm), "bar"
 *   vdash     effect layer; the whole Vector theme (shaders.js vdash, layout made by design/gen_vector.py): "tach" [cx, cy,
 *             inner r, outer r, start deg, sweep deg, segments] (revs 0..VDASH_RPM), "segs" (the bracket lines, at most
 *             20: [x0, y0, x1, y1, width, brightness 0..1]), "rings" (at most 4: {cx, cy, r, signal, min, max, color
 *             [r, g, b] 0..1}), "bars" (at most 3, gone while the map shows: {x, y, w, signal, min, max}), "panel" [x, y,
 *             w, h] (the music panel's plate), "vinyl" [cx, cy, r] (red label while something plays), "prog" [x, y, w]
 *             (the track's progress); the map window as fill ("hole", "holeWhen") with its corners cut "holeCut" px
 *   sdash     effect layer; the whole Sport theme (shaders.js sdash), optional "road" [horizonY, scale] (a road in the
 *             middle while no map shows, its dashes running with the speed): "geo" [yTop, yBend, yBottom, xBend] and
 *             "k" [above, below, round] for the left bracket's outer line (the right one is mirrored), "band"
 *             width, "inner" (the inner line's distance from the outer one), "scale" [y of 0, y of the top mark],
 *             "ticks" [speed, rpm], "rpmMax" (speed follows SPEED_SCALE), "fuelSeg" / "oilSeg" [fullX, fullY,
 *             emptyX, emptyY], "strip" [left end x, y, h, slant], "topEnd" x; the middle is black, and the map
 *             window is cut see-through while "holeWhen" is on ("hole", "holeInset", "holeRadius" as fill)
 *   segbar    effect layer; "max" segments, the first round(signal) lit (e.g. "setupLevel:engine"), "slant" px
 *   icon      image layer; a line icon from icons.js ("icon": gauge, shock, wheel, cog, stack, therm, oilcan, fuel)
 *   arc also takes "start" and "sweep" in degrees (clockwise from 12 o'clock; negative = anticlockwise)
 *   grid      calibration: effect layer of lines every "step" px (brighter every "major" steps)
 *   gridlabels  calibration: image layer, "x/y" at every "step" px (only the labels are uploaded)
 *   swatch    calibration: effect layer (calibration.js SWATCH), "steps" (11) grey steps 0..1 over the top
 *             half, four dark test colours over the bottom half
 *   swatchimg calibration: image layer, the identical picture painted into pixels (calibration.js
 *             swatchImage), so a photo of the two strips shows how the effect and image paths differ
 *   atext     effect layer (shaders.js atext): text drawn by the GPU from a glyph atlas, the probe for the path
 *             that needs no pixel writes. The font's glyphs go up once per connection as an R8 asset (one byte a
 *             pixel, not a layer, shared by every atext widget on that font); the widget is "cells" equal cells
 *             across its width ("w" / cells wide each; the glyphs keep their shape when w = cells x the font's
 *             widest advance and h = its cell height, logged at creation), and a new value is one uniform
 *             message of glyph codes. "text" tokens as text, "font", "color" role, "align" left | right | center.
 *             Up to 32 cells; only the characters the font has.
 *   meter     effect layer (shaders.js meter): a segmented bar, "signal" between "min" and "max" (raw units: km/h, C,
 *             bar, rpm), "segments" (20), "gap" px (4), "vertical": true fills upward; "colors" [3 roles] lit below
 *             "at"[0] / up to "at"[1] / past it (fractions of the bar), "trackColor" (track); "peak": ms (true = 3 s)
 *             holds the highest segment lit in "peakColor" (fg). arc takes "peak" too: a dot on the stroke.
 *   gmeter    effect layer (shaders.js gmeter): a G-meter: a bezel, rings every 0.25 g (0.5 g past 1.2 g) out to the
 *             setting "gRange" (1.2 g; the layout's "max" only when the setting is missing), the grip envelope (the
 *             furthest g this drive in 48 directions, role "envColor", fg), a trail of the last "gTrail" seconds (2;
 *             0 = none) and the dot: role "dot" (fg) under 0.5 g, amber to 0.8 g, the shift red past it; roles "line"
 *             (dim), "lineAlpha" 0-255 (150; 255 on the HUD, where see-through is faint). The dot moves the way the
 *             car accelerates (into the turn, up when speeding up), as cauliflowermossgrape's G-Force draws it; the
 *             settings "gFlipLat" (the car's left / right the other way round) / "gFlipLong" (brake on top) swap the
 *             drawing, a layout's "flipX" / "flipY" swap again. g is averaged over 150 ms and a sample over 3 g is
 *             dropped (also for the tokens). The envelope and the bests (tokens, the page's G-meter tab) last until
 *             resetG(), the app's restart or the switch between demo and car data.
 *   revarc    effect layer (shaders.js revarc): a segmented rev arc, the Rally theme's: centre "center" [x, y] (layer px, may
 *             sit below the layer), outer radius "r", "band" px (40), "start" / "sweep" degrees clockwise from 12 o'clock,
 *             "segments" (30); colours, flash and scale as the shiftbar.
 *   tiles     effect layer (shaders.js tiles): the Dyno theme's readout tiles in ONE layer: the background (role "color",
 *             bg) and up to 14 rounded tiles "tiles": [{ id, x, y, w, h (target px), slot, bar (false: none), toggle }],
 *             each with a thin "accent" strip on top and a bar along the bottom for its slot's sensor (TILE_BAR; zoned
 *             ones run "colors" [bar1, bar2, hot] split at "at" [0.6, 0.85], the rest all bar1). A tile turns role
 *             "warn" while its oil / coolant / boost reading is over the warning limit (put "warnFlash": false on
 *             its texts). Roles "fill" (panel), "line", "trackColor" (track); "radius" (8), "border" (1.5), "strip"
 *             (3), "barH" (6) px. The labels and values are text widgets on top.
 *   ribbon    effect layer (shaders.js ribbon): the Ribbon theme's rev line, one smooth curve under the hood line, panel px:
 *             y = a u^2 + b u + c with u = (x - cx) / half, "curve" [a, b, c], "span" [x0, x1, cx, half]; lit up to rpm / the bar
 *             max, coloured by the theme's "ribbon" { stops: 5 rgb, at: [4 of 0..1] } with a glow, a dot at every thousand (the
 *             last two red). "dip" px: while "Leave room for the driver camera" is on, the middle drops this far (the ends stay)
 *             so the line passes under the camera. A theme with "bulbs": true draws a string of Christmas bulbs instead.
 *             Its numbers are text widgets toggled by the virtual setting "ribScale" (thousands on the scale, "c" added
 *             while the camera dip is on: "7", "7c").
 *   deco      effect layer (shaders.js deco): the Ribbon theme's whole backdrop: role "bg" over the panel, a rounded frame
 *             "pill" [x, y, w, h] (role "accent") round the gear, and the theme's holiday art ("deco": 1 snow, 2 unused,
 *             3 Fourth of July, 4 New Year, 5 Thanksgiving; colours "decoColors" [3 rgb]) kept out of "keep" [[x0, y0, x1,
 *             y1] x up to 4]. The holiday comes from the "holiday" setting (shared/holidays.js): a layout whose theme has
 *             "holidays": true is drawn in "<theme>_<holiday>" while one is on.
 *   nav       image layer, always its own (never packed): turn-by-turn directions, Redline's (cauliflowermossgrape/
 *             idrive7-apps, MIT; shared/nav.js reads BMW's guidance service, shared/hud_nav.js draws the 200x76 picture:
 *             arrow, distance, street or lanes, "then", roundabouts). The picture is always 200x76; the widget's w / h
 *             place it (a smaller box scales it down, bilinear). Drawn in role "color" (fg), right-aligned ("align":
 *             "left": from its left edge, beside something on its right). Redrawn only when what it
 *             shows changes (the distance counting down sends only the changed rect), see-through while there is no
 *             fresh turn. The setting "navDirections": route (while a route runs), near (under 1 km, or lanes), off (no
 *             layer: the layouts toggle it with "!navDirections=off"). Redline's safety rules hold: no turn older than
 *             3 s, a reply asked before a route change is dropped, no arrow while two phones claim a route, a direction
 *             the car's catalog doesn't name is a dot (never a guessed arrow), BMW's event list is asked once a second
 *             only while a route runs and a nav widget is up with the directions on, with a back-off after failures.
 *             nav.js and hud_nav.js are loaded only when a layout has a nav widget (Cluster Themes never does).
 *             Proven by Redline with CarPlay / Apple Maps only; Waze over CarPlay sends the car no turns.
 *             Any text or badge with "navHide": true is drawn empty while the nav widget shows a turn (a layout with no
 *             free corner puts the directions over something less needed then).
 * Any image widget: "own": true gives it its own image layer instead of a place in a packed sheet (above).
 * Any widget: "conn": 0..3 puts its layer (or its sheet) on that connection to cluster-render. The 8-layer limit
 *   is per connection, so a second socket from the same app gets another 8 (DukeAPenguin saw 28 layers over four
 *   sockets on his car, Nov 5 2026; the calibration grids probe it here: L5..L16 on connections 2..4). 0 (the
 *   default) is the app's own connection; a layout never asks for more than it needs, each extra one is opened
 *   on first use and named <app id>_<n>. Sheets never span connections.
 * Pixel memory: cluster-render has 16 MiB for every app's images together and counts each image twice
 *   (Compositor::add_image; a layer past it is refused with "the service's pixel memory is full"), so every
 *   image layer costs w*h*8 bytes. The rebuild log and the status row say what a layout costs.
 * Text and badge updates send only the one rectangle around the pixels that changed since the last paint
 *   (changes() below, after PenguinDukeYDAuto/idrive7-EVAHUD's eva_canvas.js, MIT): a 3-digit readout
 *   that goes 123 -> 124 sends its last digit, not the widget.
 *   boxes     effect layer; the GT3 dash's frame in ONE layer (shaders.js boxes; the car draws only a few effect
 *             layers): the background (role "color", default "bg") with the optional map "hole" as fill, and up to
 *             12 framed boxes "boxes": [{ id, x, y, w, h (target px), head (header strip px), border (2), radius
 *             (0), headColor "accent" (else the "head" role), toggle }]. Roles "fill" (panel), "line", "head",
 *             "accent" for all of them; the labels are text widgets on top. Sent as array uniforms (vec4 x 12).
 * Any widget: "toggle": "<bool setting>" hides it when that setting is off, "!<setting>" when it is on,
 * "<choice setting>=<value>" shows it only while that choice is picked, "<setting>=<a>|<b>" while either is (also
 * with "!"); "<a>&<b>" while both parts hold (each part any of these forms);
 * "mapUp" (toggle or holeWhen) is not a saved setting: on while the Waze map shows inside the theme (waze.js; the
 * "mapInTheme" setting). The first widget with holeWhen "mapUp" and a "hole" names the map's window: its hole inset by
 * "holeInset", where cluster-render hosts the map (PROTOCOL.md "Hosting from layers", 0.8.2 and newer) on that
 * widget's connection, drawn just under that connection's lowest layer over the window; so every layer of it there is
 * see-through in the window while mapUp. With an older service (Waze on Cluster's "start panel") the map is a content
 * z 0 layer at MAP_SLOT instead, so a frame meant to sit over it is content z 1 or more.
 * "themes": [...] shows it only in those themes. Text "color2": a second role, the colour at the bottom
 * of the box (a top-to-bottom gradient, the chrome look). Text: "hotWhen": "now" turns it the shift red
 * at the shift point; "coldWhen": "cold" turns it blue while the cold guard lowers the shift point.
 * scale: "over" as revbar; "redFrom": true draws the numbers from the redline on in red.
 * lights: "count" (12), "from" rpm (3000) where the first light comes on, "tail" (0): the last "tail" lights are blue
 *   (the GT3 look); "round": true for dots; with the setting "shiftCue" on "countin" (the default) the lights count in
 *   over the last second before an early, latched 5 Hz flash instead, and "from" is not used (shift_cue.js);
 * "off" the alpha of an unlit light (0.14).
 * Text "warnFlash": false: no flash over the warning limit (a tile that turns red itself).
 * Text "showWhen": "abnormal" (or "abnormal:oil" / "abnormal:coolant" on a plain label): empty while that temperature is
 *   normal and the setting "smartTemps" is on; temperature values take their band's colour, outside blue at 3 C and
 *   under (smart_temps.js).
 * Text "showWhen": "media" / "!media" (something with a title is playing, HmiMediaState, or not) and "mapUp" / "!mapUp"
 *   (the Waze map shows inside the theme): empty otherwise, without a rebuild. Text "ellipsis": true: a text wider than
 *   the box is cut to fit, ending in "...".
 * Switch-off guard (vehicle_state.js): no new layer while BMW's vehicle state is off / switching on / off, the layers
 *   dropped at 12 or 5 and under, built again when the car is on.
 * HUD holiday colours (shared/hud_holiday.js, the "holiday" setting on the HUD target): the theme's accents in the holiday's
 *   colours, Christmas lights as a string of bulbs, and {{greeting}} (MERRY CHRISTMAS, ...) only while the car stands.
 *   garland   image layer(s), never written in a layout: the holiday light string (shared/garland.js, Nov 13 2026). While the
 *             "holiday" setting picks a holiday (holidays.js, either app) every layout gets one at rebuild time, as the
 *             demo's DEMO tag: glowing C9 bulbs on a thin wire (colours: hud_holiday.js garland()) hung in swags under the
 *             hood line on the cluster, along the top of the visible window on the HUD (tiny "fairy lights" in the strip
 *             above a shift bar that fills the top), kept off every widget, the camera notch ("cameraNotch") and BMW's own
 *             HUD area; split round what is in the way, smaller bulbs where the top is tight, none without room. Not on
 *             the calibration layouts nor a theme with its own holiday art (Ribbon). Each stretch is its own image layer
 *             ("own"), all on the first connection with room for them; past 28 layers in all they share one. Drawn on the
 *             CPU once; while the car stands (under 3 km/h) a few bulbs dim for a moment (at most 4 redraws a second, only
 *             those bulbs' rects sent), moving nothing changes. The rebuild log line "holiday lights" gives its boxes.
 * Text "colorBy": "verdict" colours it by the last shift's grade. "colorBy": "cruise": its own colour while the cruise control holds the speed,
 * "pausedColor" (role "paused") while it is set but paused. Text "near": ["speed" | "speed9" (the Live Cockpit's nine labels) | "rpm", i] turns it
 * "nearColor" (fg) while scale label i is the one nearest the value (BMW lights up the label by the needle).
 *
 * rpm is smoothed (a 120 ms filter, and the readout moves in 50 rpm steps only when it changes by 40 or
 * more), so idle wobble doesn't show, as on BMW's own tach. Shift scoring uses the raw rpm.
 * Boost: FES displayBoostPressure while it's valid, else (app.json config.dme) the engine unit over
 * read-only UDS, absolute pressure minus outside air pressure, as cauliflowermossgrape's car_vitals does.
 *
 * Text tokens: {{speed}} {{u:speed}} {{oil}} {{coolant}} {{boost}} {{u:boost}} {{rpm}}
 * {{gear}} (P / R / N, D3 / S3 / M3 by the shifter programme, or just 3 when the selector position is unknown), {{gearnum}} (3, or P / R / N)
 * {{spd:<i>}} (speed scale label i of SPEED_SCALE: 0..200 mph, 0..320 km/h) {{range}} {{u:distLc}} (mi, km) {{u:dist}} (MI, KM) {{ambient}} (outside, signed: +75) {{u:speedLc}} (mph, km/h) {{speed2}} {{u:speed2Lc}} {{u:speed2}} (the speed in the other unit) {{gearN}} (P R N or the gear number) {{odo}} (the car's total distance; -- until a reading exists) {{rpmK}} (the revs in whole thousands) {{rpmH}} (in hundreds) {{mediaTitle}} {{mediaArtist}} {{mediaElapsed}} {{mediaLeft}} (now playing, HmiMediaState; empty without) {{ampmLc}} (am, pm) {{torque}} {{u:torque}} (lb-ft, Nm) {{torquePct}} {{powerPct}} (% of config.engine's peak) {{boostHi}} {{boostMid}}
 * (gauge labels for 1.4 / 0.7 bar in the display unit) {{stage}} (P R N, D / S / M by the shifter programme) {{gearInD}} (gear number while in D) {{mode}} (COMFORT, SPORT, SPORT PLUS, SPORT INDIVIDUAL, ECO PRO, ...)
 * {{trip}} (the E36 LCD's trip: 000.0 km or miles driven since the app started, rolling over at 1000)
 * {{temp:<deg C>}} (that temperature in the display unit, °F rounded to 10, for gauge labels) {{setup:engine|chassis|steering|gearbox}} (what that part is set to in the drive mode now) {{modePop:0|1|2}} (Efficient, Sport, Sport Plus for 3 s after the drive mode changes, else ''; with "colorBy": "modePop" and "pick" the chosen one white, and "showWhen" modePop / !modePop, engineOff / !engineOff)
 * {{time}} {{ampm}} {{u:temp}} (°F / °C) {{gLat}} {{gLong}} (g, 2 decimals) {{gSide}} ("0.42 L", "0.42 R")
 * {{gFwd}} ("0.31 ACC", "0.31 BRK") {{gBest}} (the most g this drive) {{gMax}} (the G-meter's range, "1.2") {{signal:<car.data() key>}} (raw, 1 decimal).
 * Redline (shift_score.js): {{rpm10}} (rpm to 10) {{shiftAt}} {{lastShift}} {{lastGears}} (4 > 5)
 * {{verdict}} {{shiftPrompt}} (SHIFT at the shift point) {{coldNote}} (only while the oil is cold).
 * Units follow the "units" setting: us = mph, °F, psi; metric = km/h, °C, bar.
 * {{intake}} (intake air, from the engine unit: app.json config.dme.intake) {{boostPeak}} (the highest boost since the last
 * 0-60 run started) {{avgSpeed}} (average moving speed this drive, from its first minute) {{run}} (the 0-60 clock running, else the last time, s) {{runBest}} {{runState}} (READY / GO / DONE)
 * {{runLabel}} (0-60 MPH, 0-100 KM/H): runs.js. {{warm}}: WARMING UP while the oil is under 80 C, then ENGINE WARM.
 * {{badge}}: the model picked on the Badge tab (badges.js), "BMW X3 M40i" with the lettering on, '' for none.
 * Cruise control (cruise.js, not yet confirmed on a car; '' / 0 while it is off or the car sends nothing): {{cruiseSet}} (the set
 * speed in the display unit), {{cruiseWord}} (CRUISE), {{cruiseState}} (ACTIVE, OVERRIDE or STANDBY,
 * with {{cruiseUnit}}); signals "cruiseOn" / "cruisePause" (1 or 0) for an arc or meter.
 * Warnings: a text showing oil, coolant or boost (a {{oil}} / {{coolant}} / {{boost}} token, or a readout slot with that
 * sensor) flashes in the shift red while the value is over "warnOil" / "warnCoolant" (C) / "warnBoost" (bar); 0 = off.
 * Shift-light test (testShift(), the page's Alerts tab): for about 4 s the rpm every widget sees climbs from 1500 to just
 * past the shift point and holds there; only while the car stands. Shift scoring keeps the car's own rpm.
 * Play demo (demo_script.js, the page's button): a scripted one-minute drive on the real HUD / cluster with a DEMO tag,
 * only while the car stands; it stops past 5 km/h of the car's own speed. this.car is its stand-in for the kit's Car.
 * Night colours (Cluster Themes "nightDim" on Auto): after sunset (sun.js, at _sunPlace(): the time zone's middle) a layout's own theme is
 * built with its whites and greys at 60 % (hud_themes.js nightTheme), or with its own "night" roles when it has them (E36's
 * orange-red lighting); the minute timer rebuilds at sunset and sunrise.
 *
 * Boost is a PUSH signal, not a diagnostic poll: tracing cauliflowermossgrape's
 * car_vitals showed its boost reading is de.bmw.infotainment.drivingexcitement.FES /
 * statusSwitchDriveDynamicSport2.displayBoostPressure, factor 0.01, offset 0,
 * invalid 255. car_vitals itself treats that field as unreliable on some cars, so
 * whether this X3 fills it is checked on the first drive. Reported here in bar.
 *
 * Never throws out of a timer or event: the kit turns an uncaught exception into an
 * app exit, and on the car a second unexpected exit uninstalls the app.
 */
const fs = require('fs');
const path = require('path');
const sensors = require('./sensors');
const { ClusterRender, DEFAULT_PATH } = require('./cluster_render_client.js');
const Layouts = require('./layouts');
const { THEMES, M_STRIPE, LIGHTS, VERDICT, color, nightTheme, dimTheme } = require('./hud_themes');
const ShiftScore = require('./shift_score');
const visible = require('./visible');
const sun = require('./sun');
const textRaster = require('./hud_text');
const { paintIcon } = require('./icons');
const sprites = require('./sprites');
const alpinaGeometry = require('./alpina_geometry');
const tyreGrade = require('./tyre_grade');
const shaders = require('./shaders');
const calibration = require('./calibration');
const Car = require('./kit/car');
const Waze = require('./waze');
const Screen = require('./screen');
const badges = require('./badges');
const { Logos } = require('./logos');
const { SafeStart } = require('./safe_start');
const { Favorites } = require('./favorites');
const { ZeigerEngine } = require('./z_engine');       // Zeiger's themes, on its own engine (z_engine.js)
const data = require('./hud_data');
const zlibInflate = require('zlib').inflateSync;
const { fit: pngFit } = require('./png');
const Runs = require('./runs');
const tz = require('./tz');
const holidays = require('./holidays');
const VehicleState = require('./vehicle_state');    // the switch-off guard: no new layer while the car switches off
const ShiftCue = require('./shift_cue');            // the count-in shift lights (setting "shiftCue")
const smartTemps = require('./smart_temps');        // "showWhen": "abnormal", temperature colours, slot bumping
const hudHoliday = require('./hud_holiday');
const DemoShow = require('./demo_script');
const Garland = require('./garland');               // the holiday light string (widget type "garland")
const e36 = require('./e36');                       // the E36 theme's needle and economy maths (widget e36dash)
const { Cruise } = require('./cruise');
const { DiagLog } = require('./diaglog');     // the one-drive listening test (1.3.13)
const { CarTime, IFACE: CarTimeIF, INSTANCE: CarTimeInst, FIELD: CarTimeField } = require('./cartime');   // the car's own clock (Highway and every theme's time)
const DEMO_AMBER = [255, 176, 40];      // the DEMO tag's colour
const CAL_LAYOUTS = { grid: true, wincal: true, mapcal: true };
// sharing the HUD with other kit apps (Redline, issue #4): kit/runtime/hud_claim.js, from cauliflowermossgrape's kit
// (MIT). HUD Widgets is a "standing" app, like Cluster functions: it gives way while another app holds a fresh
// claim, and says it is on so that app hands the HUD back at the car's switch-off.
const { HudClaim } = require('./kit/hud_claim');
const CLAIM_ID = 'idrive_hud_widgets';
const CLAIM_MS = 1000;

const BOOST_SCALE = { factor: 0.01, offset: 0, invalid: 255 }; // see header comment
// the widget types drawn as pixels (image layers, packed into sheets unless "own": true); the rest are shaders
const IMAGE_TYPES = { lamp: true, badgemark: true, text: true, scale: true, stripe: true, badge: true, gridlabels: true, icon: true, sprite: true, swatchimg: true, nav: true, garland: true };
const STATUS_ASK_MS = 2000;      // after a rebuild: ask cluster-render for its own status text
// an image layer is "stalled" until its first pixels reach cluster-render, which after a rebuild takes a second or two
// through the upload budget: normal. Only one still stalled this long is logged as a problem (and its recovery)
const STALL_WARN_MS = 5000;
// The loading screen ("loadAnim", shaders.js LOADER): over the whole panel on a connection of its own while another theme is
// put together, so the driver sees it come up instead of the old theme going and the new one arriving layer by layer.
// It fades in (CURTAIN_IN_MS), the old theme goes under it, and it fades out once every new layer shows and has
// been up CURTAIN_SETTLE_MS (a Zeiger theme, whose layers we don't see: after CURTAIN_ZEIGER_MS), at the latest
// after CURTAIN_MAX_MS. The fades are played by the renderer (animate), nothing sent per frame.
// where the KOMBI draws its Check Control pop-ups on the panel: x, y, w, h (_ccmWindow; measured on a G20, Zeiger's CCM_WINDOW)
const CCM_WINDOW = [697, 595, 525, 125];
const CCM_LASTING = [275], CCM_LASTING_MS = 12000;     // messages that stay listed after their pop-up has gone
const CURTAIN_CONN = 4;          // the connection after the layout's own four (MAX_CONN; named <app id>_5)
const CURTAIN_IN_MS = 180, CURTAIN_OUT_MS = 350, CURTAIN_SETTLE_MS = 250, CURTAIN_ZEIGER_MS = 1500, CURTAIN_MAX_MS = 5000;
const CURTAIN_COLOR = [0.35, 0.62, 1.0];
const CURTAIN_H = 660;            // px from the top: above BMW's bottom strip
// _su: a needle or bar played by the renderer between our updates (smoothNeedles)
const WELCOME_MS = [700, 150, 800];       // _welcome: up, at the end, back down (ms)
const SMOOTH_MIN_MS = 40, SMOOTH_MAX_MS = 320, SMOOTH_LAG_MS = 16;   // max: an update late by a page frame (on the car 184 ms) still lands on a needle that is moving
const LAYER_BUDGET = 8;          // cluster-render's limit per client connection (CompositorLimits.per_client; confirmed on the car Nov 5 2026)
const MAX_CONN = 4;              // connections a layout may ask for ("conn"): 32 layers service-wide / 8 per connection
// The map (Waze on Cluster, 1088x480) where "start panel" put it on the panel, BMW's own map view (the calibration
// theme's window): the themes' windows were drawn around it, so a hosted map shows that same part, 1:1 where it fits.
const MAP_SLOT = [416, 120, 1088, 480];
const PIXEL_BYTES = 16 * 1024 * 1024;   // cluster-render's pixel memory for every app's images together (CompositorLimits.pixel_bytes)
const MAP_RECT = [416, 120, 1088, 480];   // where Waze on Cluster draws the map on the panel (waze-on-cluster README, Map size)
const GEAR_WIN = { x: 1380, y: 660, w: 80, h: 60 };   // BMW's gear letter at the panel's bottom right: no sheet reaches over it
const PACK_JOIN_PX = 40000;      // free image widgets are joined into one sheet while the extra pixels stay under this (a layer costs the display about as much)
const PACK_FORCE_PX = 250000;     // ... but not for more extra pixels than this, unless the layers would not fit at all
const PACK_SOFT_LAYERS = 24;     // and while the layout has more layers than this, whatever the extra pixels
const DEFAULT_WASTE = 3;         // a layout without "packWaste": a sheet's box stays within this many times its members' area
const SHEET_AREA_FRAC = 4;       // the first sheet size limit: 1/4 of the target area (see the header)
const CHARGE_MIN_RATE = 0.15;    // %/min of battery charge gained while parked that counts as charging (about 1 kW on 12 kWh)
const CHARGE_WINDOW_MS = 180000, CHARGE_SPAN_MS = 60000;   // the charge readings kept, and the least span a rate is worked out over
const RECUP_NM = 60;             // engine drag torque (Nm) that stands for full recharging (an estimate)
const RECUP_G = 0.35;            // braking g that stands for full recharging when there is no torque reading
const AUTO_REBUILD_GAP_MS = 30000;   // rebuilds nobody asked for (night colours, the Waze map coming and going, charging, hybrid state) come at most this often while the car moves: each one draws every layer again
const BOOST_POLL_MS = 1000;      // the engine unit's boost read (only while the car's own sport display sends none): at most once a second
const RESET_BACK_MS = 18000;     // restartCluster: how long the cluster unit takes to start again before we draw on it
const RESTART_MS = 4000;         // restartCluster: how long our layers stay gone (the service lets go of a closed client's content after about 3 s)
const TICK_RATES = { fast: 33, smooth: 50, balanced: 80, light: 125 };   // updateRate: 30, 20, 12 or 8 a second (30: cluster-render takes uniforms at its own 30 Hz tick, more would be lost)
const TICK_MS = 50;              // 20 Hz: shift bar and gauges
// the themes whose shaders do the most work per pixel redraw no faster than this (ms between updates), whatever "updateRate" says: the cluster's GPU
// keeps up (Alpina, Concept and Live Cockpit made it flash / go black)
const HEAVY_TICK = { alpina: 125, concept: 125, live: 125, e46: 100, glass: 100, mdigital: 100, neon: 100, livehyb: 100 };
// The E36's needles (e36needles): each follows its value with a real needle's inertia (shared/e36.js Needle) and goes
// to the renderer as a path in its own clock (e36.nextPath, layer "time" 1), which it plays on every display frame.
// Sent as angles they stepped on the car (Nov 17 2026), even at 60 Hz: cluster-render applies uniforms at its own
// 30 Hz tick, out of step with the display. A path keeps the one before for PATH_KEEP s (longer than the tick and the
// tick after which we send again), so one landing late still joins on.
const NEEDLE_W = 28;             // 1/s: a steady sweep trails the value by 2 / 28 s (71 ms)
const PATH_KEEP = 0.06;          // s
const PATH_AHEAD = 0.07;         // s: then on to where the needle will be by then
const PATH_COAST = 0.25, PATH_COAST_K = 0.5;   // s, and of its speed: then on a little further, for an update that comes late (e36.nextPath)
function mono() { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; }
// Durations, timers and "how long ago" run on this, never on Date.now(): the head unit's Linux clock jumps (a car's log,
// Dec 14 2026: back 452 days in one step, from a March 2028 to December 2026), and a gap worked out across the jump came
// out as 39 million seconds, a setTimeout too long for Node that fired at once, again and again. Epoch-like (it starts at
// the wall clock of the app's start), so stamps still compare and print; only the wall clock (the sun, the theme clock
// without the car's AutoTime) reads Date.now().
const T_EPOCH = Date.now() - mono();
function tnow() { return T_EPOCH + mono(); }
const TEXT_MS = 200;             // text re-draws at most 5 times a second (what BMW's own readouts do)
const TARGET_SIZES = { hud: [800, 480], panel: [1920, 720] };
const MODE_KEY = { comfort: 'inComfort', sport: 'inSport', eco: 'inEco' };
// a mode's + and Individual (Sport+ / Sport Individual, Comfort+, Eco Pro+ ...): their own theme when the driver picked
// one, else the mode's ("same"). Settings an app doesn't have (HUD Widgets) are skipped the same way.
const VARIANT_SUFFIX = { plus: 'Plus', individual: 'Ind' };
function variantKey(mode, variant) { return MODE_KEY[mode] && VARIANT_SUFFIX[variant] ? MODE_KEY[mode] + VARIANT_SUFFIX[variant] : null; }
const THEME_KEYS_ALL = ['hudLayout', 'inComfort', 'inSport', 'inEco', 'inHybrid', 'inElectric',
    'inComfortPlus', 'inComfortInd', 'inSportPlus', 'inSportInd', 'inEcoPlus', 'inEcoInd'];
// a plug-in hybrid's eDrive mode (issue #31; the idea from FDX100's KurdBimmer Themes): its own theme when the driver
// picked one ("In Hybrid" / "In Electric", Cluster Themes), else the drive mode's. JittersCluster keeps this, read from
// the car's own PHEV mode signal, and leaves out KurdBimmer's guess from the engine speed (both used the same settings).
const PHEV_KEY = { hybrid: 'inHybrid', electric: 'inElectric' };
const SAFE_FALLBACK = 'minimal';   // what a theme still locked by safe_start.js shows instead (the lightest theme)
const BADGE_LOGO_SCALE = 0.55;   // a badge logo fills this much of its spot's height (and, alone, of its width), centred
const TYRE_CORNERS = ['FL', 'FR', 'RL', 'RR'];
// the HUD's place (the page's Position tab): settings that move / scale the layers already there, no rebuild
const PLACE_KEYS = ['hudX', 'hudY', 'hudScale'];
// settings that only change what a text shows (the next tick paints it), no rebuild
const LIVE_KEYS = ['warnOil', 'warnCoolant', 'warnBoost', 'badge', 'badgeBMW', 'badgeStyle', 'gFlipLat', 'gFlipLong', 'gRange', 'gTrail'];
// g (after cauliflowermossgrape's G-Force, MIT, idea only): a sample over G_BAD is a bad reading, not a corner;
// the rest are averaged over G_AVG_MS so kerbs and potholes don't throw the dot about
const G_BAD = 3;
const G_AVG_MS = 150;
// the G-meter's grip envelope: G_SECTORS directions, a reading also lifts the G_SPREAD sectors either side of it
// (by the cosine), so the outline closes up between nearby readings; the trail holds G_TRAIL points
const G_SECTORS = 48, G_SPREAD = 3, G_TRAIL = 16;
const G_ENV_TEX = 64;                   // the envelope asset's width (R8, 64 x 1; sectors in texels 0..47)
// warnings (page.js Alerts): a readout of oil / coolant / boost over its limit flashes in the shift red
const WARN = { oil: 'warnOil', coolant: 'warnCoolant', boost: 'warnBoost' };
const WARN_FLASH_MS = 300;
// a tile's bar (the Dyno theme's "tiles") per sensor (sensors.js id): the raw reading (hud _raw) between min and
// max, "z" for a zoned bar (blue, dark blue, red past u_at); a sensor not here has no bar. rpm runs to the bar max.
const TILE_BAR = {
    rpm: { raw: 'rpm', min: 0, max: 'rpm', z: 1 }, speed: { raw: 'speed', min: 0, max: 260 },
    boost: { raw: 'boost', min: 0, max: 1.6, z: 1 }, torque: { raw: 'torquePct', min: 0, max: 100, z: 1 },
    power: { raw: 'powerPct', min: 0, max: 100, z: 1 }, torquePct: { raw: 'torquePct', min: 0, max: 100, z: 1 },
    powerPct: { raw: 'powerPct', min: 0, max: 100, z: 1 }, oil: { raw: 'oil', min: 40, max: 150, z: 1 },
    coolant: { raw: 'coolant', min: 40, max: 130, z: 1 }, intake: { raw: 'intake', min: 0, max: 80, z: 1 },
    ambient: { raw: 'ambient', min: -20, max: 45 }, gLat: { raw: 'gLat', min: 0, max: 1.2, z: 1, abs: true },
    gLong: { raw: 'gLong', min: 0, max: 1.2, z: 1, abs: true }, fuel: { raw: 'fuel', min: 0, max: 1 },
    range: { raw: 'range', min: 0, max: 700 }, hvSoc: { raw: 'hvSoc', min: 0, max: 100 },
};
const TILE_MAX = 14;       // half a flash: red, then the normal colour
// widgets that show the shift cue (the reaction time is learned only while one of them is drawn)
const MVIEW_RPM = 8000;            // the M view theme's rev scale: 0..8
const MVIEW_SPEED = { us: 200, metric: 330 };
// the E36 shader's colour roles, in u_col order (hud_themes.js e36)
const E36_ROLES = ['bezel', 'face', 'dial', 'mark', 'needle', 'hub', 'red', 'blue', 'orange', 'well', 'strip', 'bg'];
const E36_ZONE_COLORS = ['red', 'blue', 'orange'];      // u_zoneB's colour codes
const VDASH_RPM = 8000;            // the Vector theme's rev counter: 0..8
const LIVE_SPEED = { us: [0, 20, 40, 60, 80, 100, 120, 160, 200], metric: [0, 40, 80, 120, 160, 200, 240, 280, 320] };   // the Live Cockpit's speed labels
const MEDIA_IF = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';   // the head unit's now playing (front)
const MEDIA_INST = 'HMI_CID';     // its front screen's instance
const MEDIA_TYPES = { 1: 'ARTIST', 2: 'ALBUM', 3: 'TITLE' };
/** A song's text for the baked fonts: accents dropped, curly quotes and dashes made plain, the rest left out. */
function mediaText(v) {
    let t = String(v === undefined || v === null ? '' : v);
    try { t = t.normalize('NFD'); } catch (e) { /* no ICU: keep it */ }
    return t.replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
        .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
}
/** Seconds as m:ss. */
function clockOf(sec) { const t = Math.max(0, Math.floor(sec)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }   // its speed scale: 0..200 mph by 20, 0..330 km/h by 30 (linear)
const ROAD_DASH_M = 12;            // the Sport road: metres per dash and gap (shaders.js sdash u_road)
const CUE_TYPES = { lights: true, shiftbar: true, revbar: true, revarc: true, ribbon: true, mtach: true };
// the shift-light test (page.js Alerts): rpm climbs from TEST_FROM to just past the shift point, then holds
const TEST_FROM = 1500, TEST_CLIMB_MS = 2500, TEST_HOLD_MS = 1200;
// night colours (Cluster Themes "nightDim"): after sunset the theme's whites and greys go to this brightness
const NIGHT_DIM = 0.6;
// the car's display units (Vehicle statusNewCurrentUnitsStatusExt, as BMW's own x_call reads them; car_vitals, MIT)
const PRESS_UNITS = { 1: 'BAR', 2: 'KPA', 3: 'PSI' }, TEMP_UNITS = { 1: 'C', 2: 'F' };
const PRESS_TO_BAR = { BAR: 1, KPA: 0.01, PSI: 1 / 14.5038 };
const unitName = (map, v) => map[v] || (Object.values(map).indexOf(v) >= 0 ? v : null);
// MDrive dataDisplayGearbox.displayProgramGearbox: the programme the cluster shows next to the gear (car_vitals, MIT)
const PROGRAMS = { S_MINUS_PROGRAMM: 'S', M_MINUS_PROGRAMM: 'M', 1: 'S', 2: 'M' };
const MODE_NAME = { comfort: 'Comfort', sport: 'Sport', eco: 'Eco Pro' };
const FRESH_MS = 3000;
const TZ_AUTO = -9999;           // the "timeZone" setting's Automatic: the head unit's own time zone
// A plug-in hybrid's high-voltage battery charge: read-only UDS 22 DDBC from its battery unit (SME, 0x07), 0.1 %.
// The read Redline 2.0 and eDrive use (cauliflowermossgrape/idrive7-apps, MIT; apps/redline/electrical.js).
// Asked every HV_EVERY_MS only while a shown readout uses it; a car that doesn't answer is asked once a minute.
// Not checked on a car by us (no hybrid here, Nov 10 2026).
const HV_SOC = { ecu: 0x07, did: 'DDBC', bytes: 2, at: 0, factor: 0.1, offset: 0, min: 0, max: 100, timeoutMs: 1000 };
// The fuel level as a % from the engine unit: standard OBD-II PID 2F ("fuel tank level input", A x 100 / 255), as
// cauliflowermossgrape's Live Data lists it (apps/live_data/std.js, MIT). A % needs no tank size; the car's own fuel
// signal is litres only. Whether BMW engine units answer it is not known yet (Nov 11 2026): without an answer the
// gauge falls back to litres / the "tankLitres" setting.
const FUEL_OBD = { obd: '2F', bytes: 1, at: 0, factor: 100 / 255, offset: 0, min: 0, max: 100, timeoutMs: 1000 };
const FUEL_EVERY_MS = 10000, FUEL_RETRY_MS = 300000, FUEL_STALE_MS = 60000;
const HV_EVERY_MS = 5000, HV_RETRY_MS = 60000, HV_STALE_MS = 20000;
// BMW's speed scale: even steps to 120 mph (180 km/h), then wider ones to 200 mph (320 km/h)
const SPEED_SCALE = { us: [0, 20, 40, 60, 80, 100, 120, 160, 200], metric: [0, 30, 60, 90, 120, 150, 180, 250, 320] };
/** speed (display unit) -> 0..1 along a scale of evenly spaced labels */
function scaleFrac(v, marks) {
    if (!(v > 0)) return 0;
    for (let i = 1; i < marks.length; i++) if (v <= marks[i]) return (i - 1 + (v - marks[i - 1]) / (marks[i] - marks[i - 1])) / (marks.length - 1);
    return 1;
}           // a boost reading older than this is not used

/**
 * The drive mode from FES statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience: names or wire
 * numbers (cauliflowermossgrape's live_data signals.js, MIT): 1 Sport, 2 Sport+, 3 Sport individual,
 * 4 Comfort, 5 Comfort+, 6 Comfort individual, 7 Eco Pro, 8 Eco Pro+, 9 Eco Pro individual, 10 Adaptive.
 */
/** The mode's variant: 'plus' (Sport+ / Comfort+ / Eco Pro+: wire 2, 5, 8, or PLUS / EXPERT in the name), 'individual'
 *  (wire 3, 6, 9, or INDIVID in the name), else null. */
/**
 * M cars (issue #8): MDrive.controlDisplayMSystems.controlDisplayEngineMode, the engine mode M Setup shows; FES's
 * driving experience stays on Comfort on these cars. KOMFORT 1 is what M calls Efficient, SPORT 2, SPORT_PLUS 3;
 * 0, 4 and 7 carry no mode. The enum comes as its name or its number. Signal and values: ALMSTRA/idv7lol (tested on
 * an F98 X4 M Competition, Nov 14 2026; facts only, no code taken). Returns { mode, variant } or null.
 */
function mEngineModeOf(v) {
    let n = v && typeof v === 'object' ? v.controlDisplayEngineMode : v;
    if (typeof n === 'string') n = /^\d+$/.test(n.trim()) ? Number(n.trim()) : { KOMFORT: 1, SPORT: 2, SPORT_PLUS: 3 }[n.trim().toUpperCase()];
    return n === 1 ? { mode: 'comfort', variant: null } : n === 2 ? { mode: 'sport', variant: null } : n === 3 ? { mode: 'sport', variant: 'plus' } : null;
}

/**
 * FES's drive mode (ActualValueModeDrivingExperience2, the unit's catalog) as a name without the plug-in hybrids'
 * PHEV_ prefix, from the name or the wire number; null for none (0, 61..63) or an unknown value. Plug-in hybrids send
 * 15..23 (issue #31: 15, 16, 17 and 23 seen on a 330e); 11..14 (off-road), 24, 27 and 28 are not drive modes here
 * except BOOST, which counts as Sport.
 */
const DRIVE_MODE_NAMES = {
    1: 'SPORT_DYNAMIC', 2: 'SPORT_EXPERT', 3: 'SPORT_INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT_PLUS', 6: 'COMFORT_INDIVIDUAL',
    7: 'ECO_PRO_EFFICIENT', 8: 'ECO_PRO_PLUS', 9: 'ECO_PRO_INDIVIDUAL', 10: 'ADAPTIVE',
    15: 'PHEV_SPORT_STANDARD', 16: 'PHEV_SPORT_INDIVIDUAL', 17: 'PHEV_HYBRID_STANDARD', 18: 'PHEV_HYBRID_ECO',
    19: 'PHEV_HYBRID_COMFORT', 20: 'PHEV_ELECTRIC_STANDARD', 21: 'PHEV_ELECTRIC_INDIVIDUAL', 22: 'PHEV_BATTERYCONTROL',
    23: 'PHEV_SPORT_PLUS', 28: 'BOOST',
};
function driveModeName(raw) {
    const v = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : raw;
    const name = typeof v === 'number' ? DRIVE_MODE_NAMES[v] : typeof v === 'string' ? v.trim().toUpperCase() : null;
    return name ? name.replace(/^PHEV_/, '') : null;
}

/** 'hybrid' (Hybrid, Hybrid Eco Pro, Hybrid Comfort, Battery Control: 17..19, 22), 'electric' (20, 21), or null. */
function phevSlotOf(raw) {
    const u = driveModeName(raw);
    return !u ? null : u.indexOf('ELECTRIC') === 0 ? 'electric' : u.indexOf('HYBRID') === 0 || u === 'BATTERYCONTROL' ? 'hybrid' : null;
}

function driveVariantOf(raw) {
    const u = driveModeName(raw);
    // 'adaptive': Adaptive (10) uses the Comfort slot but is named as itself next to the gear (issue #29)
    return !u ? null : /PLUS|EXPERT/.test(u) ? 'plus' : /INDIVID/.test(u) ? 'individual' : u.indexOf('ADAPTIVE') === 0 ? 'adaptive' : null;
}

/** The M theme's setup rows: what each part is set to in a drive mode (they follow the mode buttons). */
const SETUP = {
    eco:       { engine: 'EFFICIENT', chassis: 'COMFORT', steering: 'COMFORT', gearbox: 'EFFICIENT' },
    comfort:   { engine: 'COMFORT', chassis: 'COMFORT', steering: 'COMFORT', gearbox: 'COMFORT' },
    sport:     { engine: 'SPORT', chassis: 'SPORT', steering: 'SPORT', gearbox: 'SPORT' },
    sportplus: { engine: 'SPORT PLUS', chassis: 'SPORT', steering: 'SPORT', gearbox: 'SPORT PLUS' },
    // the car reports only that an Individual setup is on, not what each part is set to (no signal found yet)
    individual: { engine: 'INDIVIDUAL', chassis: 'INDIVIDUAL', steering: 'INDIVIDUAL', gearbox: 'INDIVIDUAL' },
};
// M Dials: the engine's three settings listed in the middle for MODE_POP_MS after the drive mode changes (the M5 F90's own list)
const MODE_POP = ['EFFICIENT', 'SPORT', 'SPORT PLUS'];
const MODE_POP_MS = 3000;
const SETUP_LEVEL = { EFFICIENT: 1, COMFORT: 1, SPORT: 2, 'SPORT PLUS': 3, INDIVIDUAL: 0 };

function driveModeOf(raw) {
    // plug-in hybrids: Sport and Sport Plus are Sport; Hybrid, Electric and Battery Control count as Comfort, except
    // Hybrid Eco Pro (Eco)
    const u = driveModeName(raw);
    if (!u) return null;
    if (u.indexOf('SPORT') === 0 || u === 'BOOST') return 'sport';
    if (u.indexOf('ECO') === 0 || u.indexOf('EFFICIEN') === 0 || u === 'HYBRID_ECO') return 'eco';
    if (u.indexOf('COMFORT') === 0 || u.indexOf('ADAPTIVE') === 0 || u.indexOf('HYBRID') === 0 || u.indexOf('ELECTRIC') === 0
        || u === 'BATTERYCONTROL') return 'comfort';
    return null;
}

/**
 * The panel's and the HUD's scene ids from cluster-render's status text ("target panel: slot 0x203 scene 0x10004f8
 * 1920x720: ..."), as numbers in hex; null when either line is missing (an older service, the bench).
 */
function sceneIdsOf(text) {
    const id = (t) => { const m = String(text).match(new RegExp('target ' + t + ':[^\\n]*?scene (0x[0-9a-fA-F]+)')); return m ? '0x' + parseInt(m[1], 16).toString(16) : null; };
    const panel = id('panel'), hud = id('hud');
    return panel && hud ? { panel, hud } : null;
}

function rgb(c) { return [c[0] / 255, c[1] / 255, c[2] / 255]; }

/**
 * The one rectangle around what differs between two RGBA images of the same size, with its pixels, or null
 * when they are the same (after idrive7-EVAHUD's eva_canvas.js, MIT). The link is what is short, not the CPU:
 * comparing a widget costs about a tenth of painting it.
 */
function changes(was, now, w, h) {
    const row = w * 4;
    const sameRow = (y) => now.compare(was, y * row, (y + 1) * row, y * row, (y + 1) * row) === 0;
    const samePx = (o) => now[o] === was[o] && now[o + 1] === was[o + 1] && now[o + 2] === was[o + 2] && now[o + 3] === was[o + 3];
    let top = 0;
    while (top < h && sameRow(top)) top++;
    if (top === h) return null;
    let bottom = h - 1;
    while (sameRow(bottom)) bottom--;
    let left = w, right = -1;
    for (let y = top; y <= bottom; y++) {
        if (sameRow(y)) continue;
        const o = y * row;
        for (let x = 0; x < left; x++) if (!samePx(o + x * 4)) { left = x; break; }
        for (let x = w - 1; x > right; x--) if (!samePx(o + x * 4)) { right = x; break; }
    }
    const rect = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
    const px = Buffer.allocUnsafe(rect.w * rect.h * 4);
    for (let y = 0; y < rect.h; y++) now.copy(px, y * rect.w * 4, (top + y) * row + left * 4, (top + y) * row + (right + 1) * 4);
    return { rect, px };
}
function rgba(c) { return [c[0] / 255, c[1] / 255, c[2] / 255, (c[3] === undefined ? 255 : c[3]) / 255]; }
function isNum(v) { return typeof v === 'number' && isFinite(v); }

class HudApp {
    constructor(ctx) {
        this.ctx = ctx;
        this.log = ctx.log;
        this.config = (ctx.spec && ctx.spec.config) || {};
        // HUD_CLUSTER_SOCKET: the Mac bench's fake cluster-render; never set on the car
        this.socketPath = process.env.HUD_CLUSTER_SOCKET || this.config.socketPath || DEFAULT_PATH;
        this.clients = [];               // the connections to cluster-render: [0] the app's own, more for "conn" widgets
        this.started = false;
        this.layerStates = new Map();    // "<conn>:<ref>" -> { state, reason, since, long } from cluster-render
        this.stallTimers = new Map();    // "<conn>:<ref>" -> timer: warns if the layer is still stalled after STALL_WARN_MS
        this.client = this._clientAt(0);
        this.target = TARGET_SIZES[this.config.target] ? this.config.target : 'hud';
        this.size = TARGET_SIZES[this.target];
        this.label = this.config.statusName || 'HUD';
        this.layoutTheme = null;         // the active layout's own theme, if it has one
        this.layouts = new Layouts(ctx.dataDir, this.log, this.size);
        this.safe = new SafeStart(ctx.dataDir, ctx.settings.file, this.log);   // the heavy themes stay locked for the first start (safe_start.js)
        this.favs = new Favorites(ctx.dataDir, this.log);       // the starred themes (favorites.js)
        this.zeiger = new ZeigerEngine(ctx, this.log);       // a "z_" theme is drawn by Zeiger's engine (z_engine.js), made at its first use
        this.logos = new Logos(ctx.dataDir, this.log);        // the owner's badge logo PNGs (logos.js)
        this.widgets = new Map();        // widget.id -> { w, ref, sheet | null, last, lastPaint }
        this.sheets = [];                // the packed image layers: { ref, klass, z, x, y, w, h, members, buf }
        this.boostFes = null; this.boostFesAt = 0;    // bar, from the sport display signal
        this.boostDme = null; this.boostDmeAt = 0;    // bar, from the engine unit (fallback)
        this.needsBoost = false;         // a shown widget uses boost (the engine unit is only asked then)
        this.intakeDme = null; this.intakeDmeAt = 0;  // C, intake air from the engine unit (config.dme.intake)
        this.needsIntake = false;        // a shown widget uses the intake temperature
        this.hvSoc = null; this.hvSocAt = 0;  // %, a plug-in hybrid's battery charge (HV_SOC)
        this.needsHv = false;            // a shown widget uses it
        this.fuelObd = null; this.fuelObdAt = 0;  // %, the fuel level from the engine unit (FUEL_OBD)
        this.needsFuel = false;          // a shown widget uses the fuel level
        this.boostPeak = null;           // bar, the highest boost since the last 0-60 run started ({{boostPeak}})
        this.runs = new Runs(ctx.dataDir, this.log);   // the 0-60 timer (runs.js)
        this.runs.onStart = () => { this.boostPeak = null; };
        this.tripKm = 0;                 // this drive (since the app started with the car): km driven and
        this.tripMs = 0;                 // ms moving, for {{avgSpeed}}
        this.tripT = 0;
        this.driveMode = null;           // 'comfort' | 'sport' | 'eco', once the car has said
        this.driveRaw = null;            // a drive mode value the car sent that we don't know (shown in the status)
        this.driveVariant = null;        // 'plus' (Sport+ / Comfort+ / Eco Pro+), 'individual', 'adaptive' (Comfort), or null
        this.drivePhev = null;           // a plug-in hybrid's 'hybrid' / 'electric' (phevSlotOf), else null
        this.phevSeen = false;           // the car sent a plug-in hybrid mode: the page shows In Hybrid / In Electric
        this.carUnits = { press: null, temp: null, psiSeen: false };   // the car's display units, for the TPMS values
        this.program = null;             // 'S' / 'M' from the MDrive gearbox display, else null (D)
        this.gradeMode = null;           // the same display for the shift grades: D / S / M, null while unknown
        this.fuelL = null; this.rangeKm = null; this.ambient = null;   // KombiIF tank / range, outside temperature
        this.tyres = { p: {}, t: {} };                                  // TPMS pressure (bar) and temperature (C) per corner FL FR RL RR
        this.activeName = null;          // the layout shown now ('off' = nothing)
        this.pixelBytes = 0;             // what the layout's image layers and glyph atlases cost of cluster-render's pixel memory
        this.atlases = new Map();        // "<conn>:<font>" -> { ref, c, ci, cols, rows, cellW, cellH, chars, bytes }: R8 assets, kept across rebuilds
        this.targetState = null;         // { state, holder, reason } of our target
        this.rpmF = null; this.rpmShown = null; this.lastTickT = 0;
        this.themeName = null;
        this.flash = false;
        this.problem = null;             // why nothing shows (a bad layout), for the status line
        this.statusListeners = [];
        this.lastStatus = null;
        this.modeDiag = {};              // issue #8 (M cars): the raw drive-mode candidates by short name, shown while byMode is on
        this.modeDiagLogged = {};        // how many distinct values of each went to the log (20 at most)
        this.lastDiag = '';
        this.diagTimer = null;
        this.mDrive = false;             // issue #8: the drive mode comes from M Drive (an M car)
        this.fesWorks = false;           // FES has shown a mode other than Comfort: its mode is right on this car
        this.diagAt = {};                // when each busy candidate (Engine, Sport2: boost rides on it) was last looked at

        this.slotsFile = path.join(ctx.dataDir || '.', 'slots.json');
        this.slotPicks = {};             // { layout: { slot id: sensor id } }: the readout slots' picks (page.js Readouts)
        try { this.slotPicks = JSON.parse(fs.readFileSync(this.slotsFile, 'utf8')) || {}; } catch (e) { /* none yet */ }
        this.layoutSlots = [];           // the active layout's "slots"
        this.placed = [];                // every layer made for the layout: { c, ref, x, y, w, h } (where the layout puts it)
        this.mapLayout = false;          // the active layout has a map window (a widget with holeWhen "mapUp")
        // the Waze map inside the theme (Cluster Themes, config.waze; waze.js): "mapUp" is on while it shows
        this.waze = this.config.waze ? new Waze(Object.assign({ dataDir: ctx.dataDir }, this.config.waze), this.log, () => this._guard('waze', () => {
            if (this.mapLayout && this.setting('mapUp') !== this.mapShown) { if (this.mapLive) this._mapLive(); else this._autoRebuild('Waze map ' + (this.setting('mapUp') ? 'up' : 'gone')); } else this._status();
        })) : null;
        this.mapShown = false;           // "mapUp" when the layout was built (or last opened / closed, mapLive)
        this.mapLive = false;            // the active layout opens and closes its map window without a rebuild
        this.mapRect = null;             // where the active layout hosts the map (_mapHostRect), null: no window
        this.hostKey = '';               // the map host sent (_mapHost), '' none
        this.hostCi = null;              // the connection it went on
        // the screen shared with the other app (screen.js): stepping aside while the driver gave it to the other one
        this.screen = new Screen(this.target === 'panel' ? 'cluster' : 'hud', ctx.dataDir, this.log,
            () => !!(this.started && this.activeName && this.activeName !== 'off'), () => this._guard('screen', () => this._rebuild()),
            () => this.scenesApart === true, ctx.spec && ctx.spec.id === 'jitters_test');
        // cluster-render 0.5.1+ gives the panel its own scene id, so the cluster and the HUD can show at once; null until
        // its status says (sceneIdsOf), false while they share one (older versions, or a panel fallen back after the guard)
        this.scenesApart = null;
        this.claimBy = null;             // the id of another kit app holding the HUD now (hud_claim), we step aside
        this.testAt = null;              // the shift-light test's start (Date.now()), while it runs
        this.nightOn = false;            // the layout was built with the night colours (nightDim)

        this.vstate = new VehicleState(this.log, () => this._guard('vehicle state', () => this._vehicleState()));
        this.cue = new ShiftCue(ctx.dataDir, this.log);
        this.slotBumps = {};             // { slot id: sensor id }: a hot temperature shown there for now (smart_temps.js)
        this._setupVehicleData();
        this.layouts.onChange(() => { this.slotMemo = null; this._rebuild(); });
        ctx.settings.onChange((key) => {
            // a theme or layout picked anywhere (the page asks first, the kit's All settings list doesn't): no longer stepping aside
            if (THEME_KEYS_ALL.indexOf(key) >= 0 || key === 'byMode') this.panelFault = null;
            if ((THEME_KEYS_ALL.indexOf(key) >= 0 || key === 'byMode') && this.screen.yielded) this.screen.release();
            if (PLACE_KEYS.indexOf(key) >= 0) this._guard('place', () => this._place());
            else if (LIVE_KEYS.indexOf(key) >= 0) this.widgets.forEach((x) => { x.last = null; });
            else if (key === 'mapInTheme' && this.mapLive) this._guard('map host', () => this._wazeWant());
            else if (key === 'updateRate') this._status();  // read by the update loop on its next tick
            else if (key === 'autoStart') { /* read by main.js at the next start only */ }
            else if (key !== 'demo') this._rebuild(); else this._status();
        });
    }

    /* ---------------- readout slots ---------------- */

    /** The sensor (sensors.js) slot `id` of `layout` shows: the pick, else the layout's default. */
    slotSensor(layout, id, slots, own) {
        // a hot temperature bumped into this slot for now (smart_temps.js); own: the driver's pick regardless
        const bump = !own && layout === this.activeName && this.slotBumps && this.slotBumps[id];
        if (bump && sensors.get(bump)) return sensors.get(bump);
        const pick = (this.slotPicks[layout] || {})[id];
        if (pick && sensors.get(pick)) return sensors.get(pick);
        const def = (slots || []).find((x) => x.id === id);
        return def ? sensors.get(def.default) : null;
    }
    /** The slots of `layout` ([{ id, where, default }]), [] when it has none or can't be read. */
    slotsOf(layout) {
        if (layout === this.activeName) return this.layoutSlots;
        // kept per layout until a layout file changes: the page asks for every theme's slots on each of its frames (the
        // Readouts tab's line on the rail), and loading, parsing and checking ~50 layouts took ~18 ms a frame on a PC, on
        // the thread that draws the cluster (Dec 17 2026)
        const memo = this.slotMemo || (this.slotMemo = new Map());
        if (memo.has(layout)) return memo.get(layout);
        let slots;
        try { slots = this.layouts.load(layout).slots || []; } catch (e) { slots = []; }
        memo.set(layout, slots);
        return slots;
    }
    /** Show `sensorId` in slot `id` of `layout` (null: back to its default); saved in <data>/slots.json, shown at once. */
    setSlot(layout, id, sensorId) {
        const m = this.slotPicks[layout] || (this.slotPicks[layout] = {});
        if (sensorId) m[id] = sensorId; else delete m[id];
        if (!Object.keys(m).length) delete this.slotPicks[layout];
        try { fs.writeFileSync(this.slotsFile, JSON.stringify(this.slotPicks, null, 1)); } catch (e) { this.log.warn('slots: cannot save ' + this.slotsFile + ' (' + e.message + ')'); }
        this.widgets.forEach((x) => { x.last = null; });       // the slot texts paint again on the next tick
        if (layout === this.activeName && this.shownW) this._setNeeds(this.shownW);
    }
    /** needsBoost / needsIntake from the widgets shown: their own text and the sensors their readout slots show
     *  (before Nov 8 2026 only the text counted, so a slot picked to intake never asked the engine unit). */
    _setNeeds(shown) {
        this.shownW = shown;
        const ids = [];
        shown.forEach((w) => [w].concat(Array.isArray(w.tiles) ? w.tiles : []).forEach((b) => {
            const sn = b && b.slot ? this.slotSensor(this.activeName, b.slot, this.layoutSlots) : null;
            if (sn) ids.push(sn.id);
        }));
        const j = JSON.stringify(shown) + ' ' + ids.join(' ');
        this.needsBoost = /boost/.test(j);
        this.needsIntake = /intake/.test(j);
        this.needsHv = /hvSoc/.test(j);
        this.needsFuel = /fuel/i.test(j);
    }
    /** A sensor's value now, as its slot shows it ('--' without one). */
    sensorValue(sn) { return sn ? this._token(sn.tok) : '--'; }
    sensorUnit(sn) {
        if (!sn) return '';
        return sn.unit ? sn.unit(this._us(sn.unit.kind)) : this._token('ampm');
    }

    /* ---------------- the HUD's place ---------------- */

    /**
     * Move (hudX, hudY px) and scale (hudScale %) every layer of the layout, kept on the target: the move is cut
     * so the layout's box stays inside it. The scale is cluster-render's layer sx / sy about the layout's centre.
     */
    _place() {
        const off = this._offset(), sc = this._scale();
        if (!this.placed.length) return;
        const b = this._placedBox(), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        this.placed.forEach((l) => {
            const o = { x: l.x + off.x, y: l.y + off.y };
            if (sc !== 1 || l.scaled) { o.sx = sc; o.sy = sc; o.px = cx - l.x; o.py = cy - l.y; l.scaled = sc !== 1; }
            l.c.set(l.ref, o);
        });
    }
    _placedBox() {
        const ls = this.placed;
        if (!ls.length) return { x: 0, y: 0, w: 0, h: 0 };
        const x0 = Math.min.apply(null, ls.map((l) => l.x)), y0 = Math.min.apply(null, ls.map((l) => l.y));
        const x1 = Math.max.apply(null, ls.map((l) => l.x + l.w)), y1 = Math.max.apply(null, ls.map((l) => l.y + l.h));
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    /**
     * "Leave room for the driver camera" (cluster): a row of shift lights or rev segments that crosses the camera's spot
     * on newer cars (visible.CAMERA) becomes two mirrored wings either side of it, filling from the outer ends in
     * towards the camera. The empty middle as { s, e } px from the widget's left; null when off or not crossing it.
     */
    _wings(w) {
        const C = visible.CAMERA;
        if (!this._cameraOn() || !(w.y < C[3] && w.x < C[0] && w.x + w.w > C[2])) return null;
        return { s: C[0] - w.x, e: C[2] - w.x };
    }
    /** The same for an arc (Rally's revarc, symmetric about 12 o'clock): half the empty middle in radians, 0 = none. */
    _arcWing(w) {
        const C = visible.CAMERA;
        if (!this._cameraOn() || !w.center || w.y + w.center[1] - w.r >= C[3]) return 0;
        const cx = w.x + w.center[0], half = Math.max(cx - C[0], C[2] - cx), inner = w.r - (w.band || 40);
        return half < inner ? Math.asin(half / inner) : 0;
    }
    _cameraOn() { return this.target === 'panel' && !!this.ctx.settings.item('cameraNotch') && this.setting('cameraNotch') === true; }

    _scale() {
        if (!this.ctx.settings.item('hudScale')) return 1;
        const v = this.setting('hudScale');
        return isNum(v) && v >= 50 && v <= 150 ? v / 100 : 1;
    }
    /** The move asked for, cut so the layout (at its scale) stays on the target. */
    _offset() {
        if (!this.ctx.settings.item('hudX')) return { x: 0, y: 0 };
        const want = { x: this.setting('hudX') || 0, y: this.setting('hudY') || 0 };
        if (!this.placed.length) return want;
        const b = this._placedBox(), sc = this._scale();
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2, hw = b.w * sc / 2, hh = b.h * sc / 2;
        const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
        return {
            x: Math.round(clamp(want.x, hw - cx, this.size[0] - hw - cx)),
            y: Math.round(clamp(want.y, hh - cy, this.size[1] - hh - cy)),
        };
    }
    /** Where the HUD sits now, for the page: { x, y, scale, box } (box: the layout's own, unmoved). */
    placeInfo() { return { x: this._offset().x, y: this._offset().y, scale: this._scale(), box: this._placedBox() }; }

    /** Whether `kind` ('temp', 'pressure', 'power', else speed and the rest) shows in US units (sensors.imperial). */
    _us(kind) { return sensors.imperial((k) => this.setting(k), kind); }

    /** A setting's value, or its default when the saved value isn't one the schema allows. */
    setting(key) {
        // "mapUp": not saved, the Waze map is showing inside the theme now (the setting on, waze.js says so)
        // "centre": not saved, what the middle of a theme shows now: the Waze map, the charging view or the clock
        if (key === 'centre') return this.setting('mapUp') ? 'map' : this.charging === true ? 'charging' : 'clock';
        if (key === 'charging') return this.charging === true;
        if (key === 'mapUp') return !!(this.waze && this.waze.up && this.ctx.settings.get('mapInTheme') === true);
        // "ribScale": not saved, the Ribbon's scale numbers to show: thousands on the bar, "c" while the camera dip is on
        if (key === 'ribScale') return String(this._barMax() / 1000) + (this._cameraOn() ? 'c' : '');
        const s = this.ctx.settings.item(key);
        const v = this.ctx.settings.get(key);
        if (!s) return v;
        const ok = s.type === 'bool' ? typeof v === 'boolean'
            : s.type === 'choice' ? (s.options || []).some((o) => o[0] === v)
                : s.type === 'number' ? isNum(v) && (!s.steps || s.steps.indexOf(v) >= 0) : true;
        return ok ? v : s.default;
    }

    _setupVehicleData() {
        const extra = {
            // BMW's vehicle state, for the switch-off guard (vehicle_state.js)
            'de.bmw.infrastructure.VehicleCondition': { VehicleCondition: (v) => this.vstate.feed(v) },
            // fuel and range (cauliflowermossgrape's live_data, MIT): litres (255 = none) and km (4095 = none)
            'de.bmw.infotainment.KombiIF': {
                // BMW's Check Control pop-ups show through the theme while the cluster lists one (_ccmWindow)
                statusMenuCCMessage: (v) => this._ccmWindow(v),
                // the time the cluster shows (BMW's strip): the theme clock's first source (cartime.js feedKombi)
                statusShowTimeDate: (v) => { this._diagValue('KombiIF.statusShowTimeDate', v); this.cartime.feedKombi(v); },
                statusRangeTankStatus: (v) => {
                    const f = v && v.fluidLevelFuelTank, r = v && v.range;
                    this.fuelL = isNum(f) && f >= 0 && f < 255 ? f : null;
                    this.rangeKm = isNum(r) && r >= 0 && r < 4095 ? r : null;
                },
            },
            // tyre pressure and temperature per corner, in the car's own display units (_tyreBar / _tyreC).
            // The car never notifies these (BMW's own x_call only ever reads them), so they are polled.
            'de.bmw.infotainment.vehicle.TPMS': {
                $pollMs: 10000,
                statusTyrePressure: (v) => TYRE_CORNERS.forEach((k) => { this.tyres.p[k] = this._tyreBar(v && v['actualValuePressureTyre' + k + 'H']); }),
                statusTyreTemperature: (v) => TYRE_CORNERS.forEach((k) => { this.tyres.t[k] = this._tyreC(v && v['actualValueTemperatureTyre' + k + 'H']); }),
            },
            // the car's display units: the TPMS reports pressure as 0.1 x raw in the car's pressure unit and temperature
            // as the car's degrees + 40 (car_vitals, MIT; a car set to psi / F showed 32 psi as 464 psi until this was read)
            'de.bmw.infotainment.vehicle.Vehicle': {
                statusNewCurrentUnitsStatusExt: (v) => {
                    const press = unitName(PRESS_UNITS, v && v.unitOfMeasurementAirPressure), temp = unitName(TEMP_UNITS, v && v.unitOfMeasurementTemperature);
                    if (press === this.carUnits.press && temp === this.carUnits.temp) return;
                    this.carUnits.press = press; this.carUnits.temp = temp;
                    this.log.info('car units: pressure ' + (press || '?') + ', temperature ' + (temp || '?'));
                },
            },
            // S / M next to the gear: the gearbox status carries no programme on some cars, the M drive display does
            'de.bmw.infotainment.misc.MDrive': {
                // issue #8: an M car's drive mode (M Setup's engine mode). Used unless FES has ever shown a mode other
                // than Comfort (then this car's FES works and stays in charge)
                controlDisplayMSystems: (v) => {
                    this._diag('MDrive', v);
                    const m = mEngineModeOf(v);
                    if (!m || this.fesWorks) return;
                    if (!this.mDrive) this.log.info('drive mode: from M Drive (M Setup\'s engine mode)');
                    this.mDrive = true;
                    this._driveMode(m.mode, m.variant, 'M Drive ' + JSON.stringify(v && typeof v === 'object' ? v.controlDisplayEngineMode : v));
                },
                dataDisplayGearbox: (v) => {
                    const raw = v && v.displayProgramGearbox;
                    this.program = PROGRAMS[raw] || null;
                    // for the shift grades (as Redline): D / S (the gearbox shifts: AUTO) or M, null while the car hasn't said
                    this.gradeMode = PROGRAMS[raw] || (raw === 0 || /^D/i.test(String(raw)) ? 'D' : null);
                },
            },
            // outside temperature: raw * 0.5 - 40 deg C, 255 = none (car_vitals, MIT)
            'de.bmw.infrastructure.EnvironmentalInformation': {
                ExteriorTemperature: (v) => {
                    const t = v && v.temperatureExterior;
                    this.ambient = isNum(t) && t !== 255 ? t * 0.5 - 40 : null;
                },
            },
            'de.bmw.infotainment.drivingexcitement.FES': {
                statusSwitchDriveDynamicSport2: (v) => {
                    this._diag('Sport2', v, ['displayBoostPressure', 'displayMaximumValueBoostPressure']);
                    const raw = v && v.displayBoostPressure;
                    if (typeof raw !== 'number' || raw === BOOST_SCALE.invalid) return;
                    this.boostFes = raw * BOOST_SCALE.factor + BOOST_SCALE.offset;
                    this.boostFesAt = tnow();
                },
                // the HMI's sport display: power and torque in % of the car's maximum (car_vitals, MIT); 255 = none
                statusVehicleDynamicEngine: (v) => {
                    this._diag('Engine', v, ['displaySportEnginePower', 'displaySportEngineTorque']);
                    const p = v && v.displaySportEnginePower, t = v && v.displaySportEngineTorque;
                    this.sportPower = isNum(p) && p >= 0 && p <= 150 ? p : null;
                    this.sportTorque = isNum(t) && t >= 0 && t <= 150 ? t : null;
                    this.sportAt = tnow();
                },
                statusFESVehicleDynamicSwitchHMI: (v) => {
                    this._diag('HMI', v);
                    const raw = v && v.actualValueModeDrivingExperience;
                    const m = driveModeOf(raw), variant = m ? driveVariantOf(raw) : null;
                    if (!m) {
                        // a value we don't know (M cars: Efficient / Sport / Sport+, issue #8): logged and shown on the
                        // Settings tab's status line, so a driver can tell us what the car sends
                        const t = String(JSON.stringify(raw)).slice(0, 60);
                        if (t !== this.driveRaw) { this.driveRaw = t; this.log.info('drive mode not recognised: ' + t); this._status(); }
                        return;
                    }
                    this.driveRaw = null;
                    if (m !== 'comfort') this.fesWorks = true;      // not an M car whose FES is stuck on Comfort
                    if (this.mDrive && !this.fesWorks) return;     // an M car: M Drive has the mode
                    if (/^PHEV_/.test(String(DRIVE_MODE_NAMES[Number(raw)] || raw).trim().toUpperCase())) this.phevSeen = true;
                    this._driveMode(m, variant, raw, phevSlotOf(raw));
                },
            },
        };
        // now playing (the Vector layouts' music panel): the head unit's own media state, front screen only. Optional
        // (app.json): not every unit may have it, and whether CarPlay fills it is not known yet. Added last, so the
        // one-at-a-time SOME/IP setup (signals.js) reaches every vehicle signal before it, whatever this one does
        // The instance is HMI_CID (the front screen; HMI_FoMo_Left / _Right are the rear screens): asking for "1" in the
        // manifest made the app manager refuse the whole app (issues #17 to #20); app.json allows any instance ("*")
        // the car's own local time (cartime.js): the head unit's Linux clock can be months off, this is the car's clock
        extra[CarTimeIF] = { $instance: CarTimeInst, [CarTimeField]: (v) => { this._diagValue('AutoTime.current', v); this.cartime.feed(v); } };
        extra[MEDIA_IF] = {
            $instance: 'HMI_CID',        // the front screen (the unit names its instances; there is no "1")
            playerMetadata: (v) => this._mediaFeed('meta', v),
            trackProgress: (v) => this._mediaFeed('progress', v),
        };
        this.car = new Car(this.ctx, ['rpm', 'speed', 'temps', 'accel', 'gear', 'torque'], extra);
        // "Play demo": this.car becomes the show's stand-in (the car's own data unless the show plays)
        this.demo = new DemoShow(this.car, this._demoHooks(), this.log);
        this.car = this.demo.car;
        this.cruise = new Cruise(this.ctx, this.log);   // subscribed the first time a widget asks (_cruiseNow)
        this.cartime = new CarTime(this.log);           // the car's own clock (AutoTime), fed in _setupVehicleData
        // one drive's worth of everything that might matter, to the full log (diaglog.js; build.py diagSignals)
        this.diag = new DiagLog(this.log);
        if (this.ctx.dataDir) this._guard('diag', () => this.diag.start(this.ctx.signals));
        // 25 s in: if the car's clock hasn't arrived, log the catalog's time entries; if the cruise control was never
        // heard, dump the driver-assistance interfaces so the real cruise fields can be found (timeprobe.js, tests)
        if (this.ctx.dataDir) setTimeout(() => {
            // 1.3.13, the listening test: the interfaces with their attributes always (one drive answers it all)
            this._guard('time interfaces', () => require('./timeprobe').timeInterfaces(this.log));
            this._guard('cruise interfaces', () => require('./timeprobe').cruiseInterfaces(this.log));
            if (!this.cartime.available()) this._guard('time probe', () => require('./timeprobe').probe(this.log));
            if (!this.cruise.heard()) this._guard('cruise probe', () => require('./timeprobe').dump(this.log));
        }, 25000);
        this.car.setRedline(this.setting('redline'));
        this.gBuf = [];                  // [t, lat, long] of the last G_AVG_MS
        this.gSm = null;                 // { lat, long, at }: their average
        this.car.onSample((d, t) => this._gSample(d, t), () => { this.gBuf = []; this.gSm = null; this.resetG(); });
        this.resetG();
        this.score = new ShiftScore(this.car, () => ({
            redline: this.setting('redline'), shiftBefore: this.setting('shiftBefore'), coldGuard: this.setting('coldGuard'),
            mode: this.car.data().demo ? null : this.gradeMode || null,
        }), this.log);
    }

    /**
     * Connection i to cluster-render, made on first use: 0 is the app's own (named after the app); a widget's
     * "conn" asks for 1..3, named <app id>_2 .. _4, each with its own 8 layers. Layers made before a connection
     * is up are replayed by the client when it connects.
     */
    _clientAt(i) {
        while (this.clients.length <= i) {
            const ci = this.clients.length;
            const c = new ClusterRender(ci ? this.ctx.spec.id + '_' + (ci + 1) : this.ctx.spec.id, this.socketPath);
            this.clients.push(c);
            this._wireClientEvents(c, ci);
            if (this.started) { this.log.info('connection ' + (ci + 1) + ' to cluster-render'); c.connect(); }
        }
        return this.clients[i];
    }

    _wireClientEvents(c, ci) {
        const tag = ci ? ' [connection ' + (ci + 1) + ']' : '';
        c.on('ready', () => {
            this.log.info('cluster-render ready' + tag + ' (backend=' + c.backend + (c.hostLayers ? ', hosts from layers' : '') + (c.curves ? ', curves' : ', no curves') + ')');
            if (!ci && !this.everReady) this.log.info('startup: connect to first hello ' + Math.round(mono() - this.connectAt) + ' ms');
            if (ci === 0 && this.waze && this.target === 'panel') this.waze.hosting(c.hostLayers === true);
            // every (re)connect draws the layout again: the map host (_mapHost) is only set up by a rebuild
            if (this.recovering) {
                if (this.clients.every((client) => client.ready)) {
                    this.recovering = false;
                    this._rebuild('renderer connections restored');
                }
            } else if (ci === 0) this._rebuild(this.everReady ? 'cluster-render came back' : 'start'); else this._status();
            if (ci === 0) this.everReady = true;
        });
        c.on('disconnected', () => {
            // Never replay a target-wide cut on a newly shared panel.
            this._clearListCut();
            // Never replay a partial dial while the other sockets reconnect.
            if (this.widgets.size && this._layerRefs().some((r) => r.c === c)) {
                this.buildTiming = null;
                this.recovering = true;
                this._cancelCurtain();
                this._layerRefs().forEach((r) => r.c.drop(r.ref));
                this.widgets.clear();
                this.placed = [];
                this.sheets = [];
            }
            this.dropCount = (this.dropCount || 0) + 1;
            this.log.warn('cluster-render disconnected' + tag + ', client will retry (' + this.dropCount + ' so far)');
            if (ci === this.hostCi && this.waze) this.waze.hostState(null);
            this._status();
        });
        // the Waze map hosted in the theme's window (_mapHost): our host's state, and where the map is
        c.on('hosting', (target, ev) => {
            if (target !== 'map' || ci !== this.hostCi || !this.waze) return;
            this.waze.hostState(ev.state, (ev.reason || '') + (ev.by ? ' (' + ev.by + ')' : ''));
        });
        c.on('host', (target, ev) => {
            if (target !== 'map' || ci !== 0) return;
            this.log.info('cluster-render: the map ' + (ev.into ? 'hosted on ' + ev.into + ' at ' + ev.x + ',' + ev.y + ' ' + ev.w + 'x' + ev.h + (ev.shown === 0 ? ', shown nowhere' : '') : 'on its own slot'));
        });
        c.on('layer', (ref, state, reason) => {
            const key = ci + ':' + ref;
            const old = this.layerStates.get(key);
            const same = old && old.state === state;
            const st = { state, reason, since: same ? old.since : tnow(), long: same ? old.long : false };
            this.layerStates.set(key, st);
            const name = () => { const w = this._widgetOf(ci, ref); return 'layer ' + ref + tag + (w ? ' (' + w + ')' : ''); };
            if (state === 'error' || (state === 'waiting' && !same)) this.log.warn(name() + ' ' + state + (reason ? ': ' + reason : ''));
            // a layer with u_time: its clock starts (again) as it is attached, about when it shows: paths start over
            if (c.layers.has(ref) && (state === 'error' || (state === 'waiting' && /layer cap|too many|memory/i.test(reason)))) {
                this._panelFailed(name() + ' ' + state);
                return;
            }
            if (state === 'shown' && !same) this.widgets.forEach((x) => { if (x.ci === ci && x.ref === ref && (x.w.type === 'e36needles' || (x.w.type === 'adial' && x.w.path))) { x.t0 = mono(); x.path = null; x.last = null; } });
            if (state === 'stalled' && !same) {
                // normal for a moment after a rebuild (pixels on their way); a problem only if it lasts
                clearTimeout(this.stallTimers.get(key));
                this.stallTimers.set(key, setTimeout(() => this._guard('stall check', () => {
                    this.stallTimers.delete(key);
                    const now = this.layerStates.get(key);
                    if (now !== st) return;
                    st.long = true;
                    if (c.layers.has(ref)) this._panelFailed(name() + ' stalled');
                    this.log.warn(name() + ' still stalled after ' + STALL_WARN_MS / 1000 + ' s: no pixels reached cluster-render' + (reason ? ' (' + reason + ')' : ''));
                }), STALL_WARN_MS));
            } else if (state !== 'stalled') {
                clearTimeout(this.stallTimers.get(key)); this.stallTimers.delete(key);
                if (old && old.state === 'stalled' && old.long) this.log.info(name() + ' ' + state + ' after ' + ((tnow() - old.since) / 1000).toFixed(1) + ' s stalled');
            }
            this._statusSoon();
        });
        c.on('target', (name, state, holder, reason) => {
            if (name !== this.target) return;
            this.targetState = { state, holder, reason };
            if (this.listCut && state !== 'shown') this._yieldList('target ' + state);
            this.log.info('target ' + name + tag + ' ' + state + (holder ? ' (holder ' + holder + ')' : '') + (reason ? ': ' + reason : ''));
            this._statusSoon();
        });
        c.on('refused', (op, ref, reason) => {
            const w = this._widgetOf(ci, ref);
            this.log.warn('refused ' + op + ' on ' + ref + tag + (w ? ' (' + w + ')' : '') + ': ' + reason);
            if (op === 'cutout' && this.listCut) this._yieldList('cutout refused');
            const lookup = op === 'asset' && Array.from(this.atlases.values()).find((a) => a.alpina && a.c === c && a.ref === ref);
            if (lookup || op === 'bind' && Array.from(this.widgets.values()).some((x) => x.alpinaLookup && x.c === c && x.ref === ref)) {
                if (lookup) lookup.neverCreated = true;
                if (!this.alpinaLookupRejected) {
                    this.alpinaLookupRejected = true;
                    this.alpinaBaked = false;
                    setImmediate(() => {
                        if (this.started && this.activeName === 'alpina') this._rebuild('Alpina lookup refused; using the procedural shader');
                    });
                }
                return;
            }
            if ((/^(layer|font|asset|bind)$/.test(op) || (op === 'set' && this.stageDials)) && c.layers.has(ref)) {
                this._panelFailed(op + ': ' + reason);
                return;
            }
            if (!this.refused) this.refused = (w || op) + ': ' + reason;   // the first one, until the next rebuild
            this._statusSoon();
        });
        c.on('budget', (capKb, maxKb, reason) => this.log.info('budget' + tag + ' ' + capKb + '/' + maxKb + ' kb/s (' + reason + ')'));
        c.on('status', (text) => {
            if (ci === 0 && this.target === 'panel') {
                const poll = this.listRequest;
                this.listRequest = 0;
                this._nativeList(text);
                if (poll) return;
            }
            this.log.info('cluster-render status: ' + text);
            this._stallsFromStatus(text);
            const ids = sceneIdsOf(text);
            if (!ids) return;
            const apart = ids.panel !== ids.hud;
            if (apart === this.scenesApart) return;
            this.scenesApart = apart;
            this.log.info(apart ? 'cluster and HUD on their own scenes (panel ' + ids.panel + ', hud ' + ids.hud + '): both apps can show at once'
                : 'cluster and HUD share scene ' + ids.panel + ': one app at a time');
            this.screen.beat();
        });
    }

    /**
     * cluster-render's status lists every layer of every client with its state. After a reconnect it may show our layers
     * without a per-layer event for each (car log Nov 14 2026: "still stalled after 5 s" 3 s after the status had them all
     * shown): when the status shows as many of a connection's layers as we made, none of them is stalled any more.
     */
    _stallsFromStatus(text) {
        const lines = String(text).split('\n');
        this.clients.forEach((c, ci) => {
            const re = new RegExp('^layer \\d+ \\w+ of ' + c.app.replace(/[^\w-]/g, '') + ' on ' + this.target + ',.*: shown$');
            const shown = lines.filter((l) => re.test(l.trim())).length;
            const mine = this._layerRefs().filter((r) => r.ci === ci).length;
            if (!mine || shown < mine) return;
            this.layerStates.forEach((st, key) => {
                if (key.indexOf(ci + ':') !== 0 || st.state !== 'stalled') return;
                clearTimeout(this.stallTimers.get(key)); this.stallTimers.delete(key);
                if (st.long) this.log.info('layer ' + key.slice(key.indexOf(':') + 1) + (ci ? ' [connection ' + (ci + 1) + ']' : '') + ' shown (cluster-render status)');
                this.layerStates.set(key, { state: 'shown', reason: null, since: tnow(), long: false });
            });
        });
    }

    start(entered) {
        this.connectAt = mono();
        const init = entered && process.hrtime(entered);
        if (init) this.log.info('startup: entry to connect ' + Math.round(init[0]*1000 + init[1]/1e6) + ' ms');
        this.log.info('connecting to cluster-render at ' + this.socketPath);
        this.started = true;
        this.clients.forEach((c) => c.connect());
        // the update rate is a setting ("updateRate"): fewer redraws on the cluster's GPU, at the cost of a steppier needle
        const tickLoop = () => {
            this._tickStats();
            const w0 = mono();
            this._guard('tick', () => this._tick());
            const wd = mono() - w0;
            this.tickLastWork = wd;
            if (this.tickStats) { this.tickStats.work += wd; this.tickStats.workMax = Math.max(this.tickStats.workMax, wd); }
            // on a fixed beat (each update planned one period after the last plan, not after the last update ended), so
            // the update's own time and a late timer don't add up: 11.8 a second came of 12.5 asked that way. Behind by
            // more than a period (the thread was held up), the beat starts again from now.
            const period = this._tickPeriod(), now = mono();
            this.tickPlan = this.tickPlan && now - this.tickPlan < period ? this.tickPlan + period : now + period;
            this.tickPlanned = Math.max(now, this.tickPlan);        // when the next update should start (the stall line's "late")
            this.tickTimer = setTimeout(tickLoop, Math.max(0, this.tickPlan - now));
        };
        this.tickTimer = setTimeout(tickLoop, TICK_MS);
        // Auto theme: check for sunrise / sunset once a minute; the status line too
        this.themeTimer = setInterval(() => this._guard('theme check', () => {
            if (this._themeName() !== this.themeName || (this._nightDim() && !(this.theme && this.theme.nightKeep)) !== this.nightOn || this._hudHoliday() !== (this.hudHoliday || null) ||
                this._holidayNow() !== (this.holidayAt || null)) this._autoRebuild('night colours / holiday');
            this._status();
            if (this.client.ready) this.client.status();      // the scene ids (scenesApart) can change: guard, update
        }), 60000);
        // Local renderer only. One outstanding sample with a bounded retry.
        if (this.target === 'panel') this.listTimer = setInterval(() => {
            if (this.listCut && mono() - this.listSeen >= 2000) this._yieldList('status timeout');
            if (!this.client.ready || this.client.blocked || (!this.listOpen && (!this.activeName || this.activeName === 'off'))) return;
            if (this.listRequest && mono() - this.listRequest < 2000) return;
            this.listRequest = mono();
            this.client.status();
        }, 250);
        this.statusTimer = setInterval(() => this._guard('status', () => this._status()), 5000);
        if (this.target === 'hud') this.claimTimer = setInterval(() => this._guard('hud claim', () => this._hudClaim()), CLAIM_MS);
        this._status();
        this._startDme();
        if (this.waze) { this.waze.start(); this._wazeWant(); }
        this.screen.start();
    }

    /** Waze's map on the panel only while the setting is on and the theme shown has a map window. */
    _wazeWant() {
        if (!this.waze) return;
        const on = !!(this.started && this.setting('mapInTheme') === true && this.mapLayout);
        this.waze.want(on);
        this._mapHost(on ? this.mapRect : null);
    }

    /**
     * Where the layout's map window hosts the map: the first widget with holeWhen "mapUp" and a hole, the hole inset
     * by holeInset (what shows through), on that widget's connection. The map's part: MAP_SLOT's pixels under the
     * window, 1:1, or scaled down to fit the map where the window is bigger, centred where it was. Null under 64x32.
     */
    _mapHostRect(layout) {
        const w = layout.widgets.find((x) => x.holeWhen === 'mapUp' && Array.isArray(x.hole) && x.hole.length === 4 && x.hole.every(isNum));
        if (!w) return null;
        const inset = isNum(w.holeInset) ? w.holeInset : 6;
        const r = { conn: this._connOf(w), x: Math.round(w.hole[0] + inset), y: Math.round(w.hole[1] + inset),
            w: Math.round(w.hole[2] - 2 * inset), h: Math.round(w.hole[3] - 2 * inset) };
        if (r.w < 64 || r.h < 32) return null;
        const k = Math.max(1, r.w / MAP_SLOT[2], r.h / MAP_SLOT[3]);
        r.src_w = Math.min(MAP_SLOT[2], Math.round(r.w / k));
        r.src_h = Math.min(MAP_SLOT[3], Math.round(r.h / k));
        const clamp = (v, hi) => Math.max(0, Math.min(hi, Math.round(v)));
        r.src_x = clamp(r.x + r.w / 2 - MAP_SLOT[0] - r.src_w / 2, MAP_SLOT[2] - r.src_w);
        r.src_y = clamp(r.y + r.h / 2 - MAP_SLOT[1] - r.src_h / 2, MAP_SLOT[3] - r.src_h);
        return r;
    }

    /**
     * Ask cluster-render to host Waze's map in the theme's window (r from _mapHostRect), or end it (null). Sent only when
     * it changes; the client keeps it and sends it again after a reconnect, and only to a service with host_layers.
     */
    _mapHost(r) {
        if (!this.waze || this.target !== 'panel') return;
        const key = r ? [r.conn, r.x, r.y, r.w, r.h, r.src_x, r.src_y, r.src_w, r.src_h].join(',') : '';
        if (key === this.hostKey) return;
        if (this.hostCi !== null && this.clients[this.hostCi]) this.clients[this.hostCi].unhost('map');
        const was = this.hostKey;
        this.hostKey = key;
        this.hostCi = r ? r.conn : null;
        this.waze.hostState(null);
        if (!r) { if (was) this.log.info('waze: map host ended'); return; }
        this._clientAt(r.conn).host('panel', { target: 'map', x: r.x, y: r.y, w: r.w, h: r.h, src_x: r.src_x, src_y: r.src_y, src_w: r.src_w, src_h: r.src_h });
        this.log.info('waze: map host at ' + r.x + ',' + r.y + ' ' + r.w + 'x' + r.h + ', the map\'s ' + r.src_w + 'x' + r.src_h + ' at ' + r.src_x + ',' + r.src_y +
            ', connection ' + (r.conn + 1) + (this.clients[r.conn].ready ? (this.clients[r.conn].hostLayers ? '' : ' (kept: this cluster-render can\'t host)') : ' (sent once connected)'));
    }

    /** Boost, intake, fuel % and hybrid battery from the car's units (config.dme), over the read-only link. */
    _startDme() {
        const dme = this.config.dme;
        const hasBoost = !!(dme && Array.isArray(dme.boost) && dme.boost.length);
        const hasIntake = !!(dme && Array.isArray(dme.intake) && dme.intake.length);
        let rd = null, busy = false, baro = 101.3, baroAt = 0, intakeAsk = 0, hvAsk = 0, hvMiss = 0, fuelAsk = 0, fuelMiss = 0;
        try {
            // the kit's read-only link: anything but a read (22 / OBD 01) is refused before it leaves the head unit.
            // silentAfter Infinity: never skip a unit that stopped answering; the retry timers below pace that.
            const { ReadOnlyDiag } = require('./kit/readonly-diag');
            const { DidReader } = require('./kit/dids');
            const link = new ReadOnlyDiag(this.ctx.signals, this.log, { silentAfter: Infinity });
            Promise.resolve().then(() => link.init()).catch((e) => this.log.info('engine unit link not available: ' + (e && e.message || e)));
            rd = new DidReader(link, { ecu: (dme && dme.ecu) || 18 });
        } catch (e) { this.log.info('engine unit boost off: ' + (e && e.message || e)); return; }
        this.dmeTimer = setInterval(() => this._guard('engine unit boost', () => {
            const now = tnow();
            const wantBoost = hasBoost && this.needsBoost && now - this.boostFesAt >= FRESH_MS && now - (this.boostAsk || 0) >= BOOST_POLL_MS;
            const wantIntake = hasIntake && this.needsIntake && now - intakeAsk >= 2000;   // a temperature: every 2 s is plenty
            const wantHv = this.needsHv && now - hvAsk >= (hvMiss >= 3 ? HV_RETRY_MS : HV_EVERY_MS);
            const wantFuel = this.needsFuel && now - fuelAsk >= (fuelMiss >= 3 ? FUEL_RETRY_MS : FUEL_EVERY_MS);
            if (busy || this.car.data().demo || (!wantBoost && !wantIntake && !wantHv && !wantFuel)) return;
            busy = true;
            (async () => {
                if (wantFuel) {
                    fuelAsk = now;
                    const v = await rd.read(FUEL_OBD);
                    if (isNum(v)) {
                        if (fuelMiss >= 3 || !isNum(this.fuelObd)) this.log.info('fuel level: ' + v.toFixed(0) + ' % from the engine unit (OBD 2F)');
                        this.fuelObd = v; this.fuelObdAt = tnow(); fuelMiss = 0;
                    } else if (++fuelMiss === 3) {
                        this.log.info('fuel level: the engine unit gives no OBD 2F (' + ((rd.raws[rd.key(FUEL_OBD)] || {}).why || '?') + '); litres / tank size, asked again every 5 min');
                    }
                }
                if (wantHv) {
                    hvAsk = now;
                    const v = await rd.read(HV_SOC);
                    if (isNum(v)) {
                        if (hvMiss >= 3 || !isNum(this.hvSoc)) this.log.info('hybrid battery: ' + v.toFixed(1) + ' % from the battery unit (SME 0x07, DDBC)');
                        this.hvSoc = v; this.hvSocAt = tnow(); hvMiss = 0;
                        this._chargeUpdate(this.hvSocAt, v);
                    } else if (++hvMiss === 3) {
                        this.log.info('hybrid battery: no answer from the battery unit (' + ((rd.raws[rd.key(HV_SOC)] || {}).why || '?') + '); asked once a minute');
                    }
                }
                if (wantIntake) {
                    intakeAsk = now;
                    const t = await rd.value('intake', dme.intake);
                    if (isNum(t)) { this.intakeDme = t; this.intakeDmeAt = tnow(); }
                }
                if (!wantBoost) return;
                this.boostAsk = now;
                if (now - baroAt > 60000 && Array.isArray(dme.baro)) {
                    baroAt = now;
                    const b = await rd.value('baro', dme.baro);
                    if (isNum(b)) baro = b;
                }
                const m = await rd.value('boost', dme.boost);
                if (isNum(m)) { this.boostDme = (m - baro) / 100; this.boostDmeAt = tnow(); }
            })().catch((e) => this.log.info('engine unit boost: ' + (e && e.message || e))).then(() => { busy = false; });
        }), 400);
    }

    stop() {
        if (this.zeiger) this._guard('zeiger stop', () => this.zeiger.stop());
        clearTimeout(this.tickTimer);
        clearTimeout(this.restartT);
        clearInterval(this.themeTimer);
        clearInterval(this.statusTimer);
        clearInterval(this.listTimer);
        this._clearListCut();
        clearInterval(this.dmeTimer);
        clearInterval(this.claimTimer);
        clearTimeout(this.statusAskT);
        clearTimeout(this.diagTimer); this.diagTimer = null;
        if (this.curtain) { clearTimeout(this.curtain.pending); clearTimeout(this.curtain.checkT); clearTimeout(this.curtain.dropT); this.curtain = null; }
        this.vstate.stop();
        this.stallTimers.forEach((t) => clearTimeout(t)); this.stallTimers.clear();
        if (this.waze) this._guard('waze stop', () => this.waze.stop());
        if (this.directions) this._guard('directions stop', () => this.directions.stop());
        this._guard('screen stop', () => this.screen.stop());
        this.clients.forEach((c) => c.close());
        this.atlases.clear();
        if (this.gEnvTex) this.gEnvTex.clear();
    }

    /**
     * The glyph atlas of a font on a connection: an R8 asset of the font's characters in equal cells (cols x
     * rows), made on first use and kept while the connection lives (the client re-sends it by itself after a
     * reconnect). A widget's effect layer samples it; nothing is drawn by the asset itself.
     */
    _atlas(fontName, ci) {
        const key = ci + ':' + fontName;
        if (this.atlases.has(key)) return this.atlases.get(key);
        const font = textRaster.loadFont(fontName), glyphs = font.metrics.glyphs;
        const chars = Object.keys(glyphs).filter((ch) => ch.length === 1 && ch >= ' ' && ch <= '~').sort().slice(0, 64);
        if (!chars.length) throw new Error('font "' + fontName + '" has no printable glyphs for an atlas');
        const cellW = Math.max(1, Math.ceil(Math.max.apply(null, chars.map((ch) => glyphs[ch].advance)))) + 2;
        const cellH = font.metrics.cellHeight;
        const cols = Math.max(1, Math.min(16, Math.floor(2048 / cellW))), rows = Math.ceil(chars.length / cols);
        const w = cols * cellW, h = rows * cellH;
        const buf = Buffer.alloc(w * h, 0);
        chars.forEach((ch, i) => {
            const cell = textRaster.mask(cellW, cellH, ch, { font: fontName, align: 'center' });
            const cx = (i % cols) * cellW, cy = Math.floor(i / cols) * cellH;
            for (let y = 0; y < cellH; y++) cell.copy(buf, (cy + y) * w + cx, y * cellW, (y + 1) * cellW);
        });
        const c = this._clientAt(ci);
        const ref = c.asset({ target: this.target, format: 'r8', w, h, sampling: 'bilinear' });
        if (!ref) throw new Error('font "' + fontName + '": atlas asset refused (' + w + 'x' + h + ')');
        c.pixels(ref, null, buf);
        const a = { ref, c, ci, cols, rows, cellW, cellH, chars, bytes: w * h * 2 };
        this.atlases.set(key, a);
        this.log.info('glyph atlas "' + fontName + '"' + (ci ? ' on connection ' + (ci + 1) : '') + ': ' + chars.length + ' glyphs in ' +
            cellW + 'x' + cellH + ' cells, ' + w + 'x' + h + ' R8 asset, ' + mib(a.bytes) + ' of pixel memory');
        return a;
    }

    /** Use the original bitmap and glyph advances for the speed readout, with one string per change. */
    _createDigits(w, c, base) {
        const key = 'digits:' + this._connOf(w) + ':' + w.font;
        let atlas = this.atlases.get(key);
        if (!atlas) {
            const font = textRaster.loadFont(w.font), m = font.metrics;
            const glyphs = '-0123456789'.split('').filter((ch) => m.glyphs[ch]).map((ch) => {
                const g = m.glyphs[ch];
                return ch.charCodeAt(0) + ':' + [g.x, g.y, g.w, g.h, Math.round(g.ox), 0, Math.round(g.advance)].join(',');
            }).join(' ');
            const h = font.alpha.length / font.width, width = Math.ceil(font.width / 8) * 8;
            let pixels = font.alpha;
            if (width !== font.width) {
                pixels = Buffer.alloc(width * h);
                for (let y = 0; y < h; y++) font.alpha.copy(pixels, y * width, y * font.width, (y + 1) * font.width);
            }
            const ref = c.font({ target: this.target, w: width, h, pixels, line: m.cellHeight, glyphs });
            if (!ref) return 0;
            atlas = { c, ref, bytes: width * h * 2, size: m.cellHeight, layoutOnly: true };
            this.atlases.set(key, atlas);
        }
        return c.text(Object.assign({
            font: atlas.ref, max: 8, align: w.align || 'left', spacing: w.spacing || 0,
            size: atlas.size, color: rgba(color(this.theme, w.color || 'fg'))
        }, base));
    }

    /**
     * A baked one-channel picture (hud/art/<name>.json { w, h, z }) as an R8 asset on a connection, kept like the glyph atlases
     * (the client sends it again after a reconnect; the cache is cleared with them). Null when it is missing or refused.
     */
    _art(name, ci, rowAlignment) {
        const alignment = rowAlignment || 1;
        const key = 'art:' + ci + ':' + name + ':' + alignment;
        if (this.atlases.has(key)) return this.atlases.get(key);
        const d = data.json('art/' + name + '.json');
        if (!d || !d.z) { this.log.warn('art "' + name + '" is missing from hud/art'); return null; }
        let px = zlibInflate(Buffer.from(d.z, 'base64'));
        if (px.length !== d.w * d.h) { this.log.warn('art "' + name + '": size does not match'); return null; }
        const width = Math.ceil(d.w / alignment) * alignment;
        if (width !== d.w) {
            // KOMBI can read R8 rows with an aligned stride. Extend the right edge for bilinear sampling.
            const padded = Buffer.alloc(width * d.h);
            for (let y = 0; y < d.h; y++) {
                const start = y * d.w, out = y * width;
                px.copy(padded, out, start, start + d.w);
                padded.fill(px[start + d.w - 1], out + d.w, out + width);
            }
            px = padded;
        }
        const c = this._clientAt(ci);
        const ref = c.asset({ target: this.target, format: 'r8', w: width, h: d.h, sampling: 'bilinear' });
        if (!ref) { this.log.warn('art "' + name + '": asset refused (' + width + 'x' + d.h + ')'); return null; }
        c.pixels(ref, null, px);
        const a = { ref, c, ci, layoutOnly: this.activeName === 'm5', sourceWidth: d.w, width, bytes: width * d.h * 2 };
        this.atlases.set(key, a);
        this.log.info('art "' + name + '": ' + width + 'x' + d.h + ' R8 asset, ' + mib(a.bytes) + ' of pixel memory');
        return a;
    }

    /**
     * A sprite (hud/sprites/<name>.json, sprites.js) as an RGBA asset on a connection, sampled smooth, kept like the glyph atlases.
     * With the json's "pivot", "front" and "aspect" (the M Dials needle). Null when it is missing or refused.
     */
    _spriteAsset(name, ci) {
        const key = 'sprite:' + ci + ':' + name;
        if (this.atlases.has(key)) return this.atlases.get(key);
        const d = data.json('sprites/' + name + '.json');
        if (!d || !d.z) { this.log.warn('sprite "' + name + '" is missing from hud/sprites'); return null; }
        const px = zlibInflate(Buffer.from(d.z, 'base64'));
        if (px.length !== d.w * d.h * 4) { this.log.warn('sprite "' + name + '": size does not match'); return null; }
        const c = this._clientAt(ci);
        const ref = c.asset({ target: this.target, format: 'rgba8', w: d.w, h: d.h,
            sampling: d.sampling === 'nearest' ? 'nearest' : 'bilinear' });
        if (!ref) { this.log.warn('sprite "' + name + '": asset refused (' + d.w + 'x' + d.h + ')'); return null; }
        c.pixels(ref, null, px);
        const a = { ref, c, ci, w: d.w, h: d.h, bytes: d.w * d.h * 8,
            layoutOnly: this.activeName === 'm5', pivot: d.pivot || [0, 0.5], front: d.front || 1, aspect: d.aspect || d.h / d.w };
        this.atlases.set(key, a);
        this.log.info('sprite "' + name + '": ' + d.w + 'x' + d.h + ' RGBA asset, ' + mib(a.bytes) + ' of pixel memory');
        return a;
    }

    _atlasBytes() {
        let n = 0;
        this.atlases.forEach((a) => { n += a.bytes; });
        return n;
    }

    _alpinaLookup(w, ci) {
        if (!w.lookup || this.alpinaLookupRejected) return null;
        try {
            const d = data.json('sprites/' + w.lookup + '.json');
            if (!d || d.geometry !== alpinaGeometry.signature(w)) return null;
            const a = this._spriteAsset(w.lookup, ci);
            if (!a) return null;
            a.layoutOnly = true;
            a.alpina = true;
            return { a, path: d.pathRect, style: d.styleRect, word: d.wordRect };
        } catch (e) {
            this.log.warn('Alpina lookup: ' + e.message);
            return null;
        }
    }

    /**
     * A G-meter's envelope asset (R8, G_ENV_TEX x 1, 128 bytes of pixel memory), kept per connection and widget id across
     * rebuilds like the glyph atlases (the client re-sends it after a reconnect); the update fills it. Null if refused.
     */
    _gEnvAsset(x) {
        if (!this.gEnvTex) this.gEnvTex = new Map();
        const key = x.ci + ':' + x.w.id;
        if (this.gEnvTex.has(key)) return this.gEnvTex.get(key);
        const ref = x.c.asset({ target: this.target, format: 'r8', w: G_ENV_TEX, h: 1 });
        if (!ref) { this.log.warn('widget "' + x.w.id + '": envelope asset refused; the G-meter draws without it'); return null; }
        x.c.pixels(ref, null, Buffer.alloc(G_ENV_TEX, 0));
        this.gEnvTex.set(key, ref);
        return ref;
    }

    /** A text widget's "lead" icon, painted into its picture just before the text (see the header). */
    _leadIcon(buf, w, s, font, col) {
        const L = w.lead, iw = Math.round(L.w), ih = Math.round(L.h), tw = textRaster.measure(s, font, w.spacing);
        const x0 = w.align === 'right' ? w.w - tw : w.align === 'center' ? Math.round((w.w - tw) / 2) : 0;
        const ix = Math.round(x0 - (L.gap || 0) - iw), iy = Math.round((isNum(L.cy) ? L.cy : w.h / 2) - ih / 2);
        const ic = paintIcon(L.icon, iw, ih, col);
        for (let y = 0; y < ih; y++) {
            const dy = iy + y;
            if (dy < 0 || dy >= w.h) continue;
            for (let xx = 0; xx < iw; xx++) {
                const dx = ix + xx, o = (y * iw + xx) * 4, d = (dy * w.w + dx) * 4;
                if (dx < 0 || dx >= w.w || ic[o + 3] <= buf[d + 3]) continue;
                ic.copy(buf, d, o, o + 4);
            }
        }
    }

    /** The glyph codes of a text in an atlas widget's cells, aligned; -1 is an empty cell. */
    _atlasCodes(x, s) {
        const a = x.atlas, n = x.cells, text = String(s).slice(0, n);
        const pad = n - text.length, w = x.w;
        const lead = w.align === 'right' ? pad : w.align === 'center' ? Math.floor(pad / 2) : 0;
        const codes = [];
        for (let i = 0; i < 32; i++) {
            const j = i - lead;
            const ch = j >= 0 && j < text.length ? text[j] : null;
            const k = ch === null ? -1 : a.chars.indexOf(ch);
            codes.push(i < n && ch !== null ? (k < 0 ? a.chars.indexOf(' ') : k) : -1);
        }
        return codes;
    }

    _guard(what, fn) {
        try { fn(); } catch (e) {
            this.log.error('hud ' + what + ': ' + (e && e.stack || e));
            if (what === 'rebuild' || (what === 'panel startup' && this.stageDials)) this._panelFailed('layout failed');
        }
    }

    /* ---------------- status line (the center screen's first row) ---------------- */

    /** fn(text) whenever the status line changes. */
    onStatus(fn) { this.statusListeners.push(fn); if (this.lastStatus) fn(this.lastStatus); }

    /**
     * A warning lamp of the Arc Digital theme ("lamp" widgets), lit by what the car does:
     *   brake  braking (the car slows at 0.2 g or more)           abs     hard braking (0.65 g or more)
     *   oil    the oil over its limit (Alerts tab)                 engine  the coolant over its limit, or the revs at the redline
     *   battery  the hybrid battery under 15 %                     key     the car is ready (ignition on or moving)
     *   gP gR gN gD  the gear selector is in P / R / N / D (the Cream theme's gear boxes)
     *   maint  a tyre under 1.7 bar (when the car reports them)    eps     moving on the electric motor alone (engine off)
     */
    _lamp(id) {
        const d = this.car.data(), num = (v) => (isNum(v) ? v : null);
        const g = this._raw('gLong'), rpm = this._raw('rpm'), sp = this._raw('speed');
        switch (id) {
            case 'brake': return isNum(g) && g <= -0.2;
            case 'abs': return isNum(g) && g <= -0.65;
            case 'oil': { const lim = this.setting('warnOil'), v = this._raw('oil'); return lim > 0 && isNum(v) && v >= lim; }
            case 'engine': {
                const lim = this.setting('warnCoolant'), v = this._raw('coolant'), red = this.setting('redline');
                return (lim > 0 && isNum(v) && v >= lim) || (isNum(rpm) && red > 0 && rpm >= red - 100);
            }
            case 'battery': { const v = this._raw('hvSoc'); return isNum(v) && v < 15; }
            case 'key': return (this.vstate && isNum(this.vstate.state) ? this.vstate.state >= 7 : false) || (isNum(rpm) && rpm > 0) || (isNum(sp) && sp > 0) || !!d.demo;
            case 'maint': return TYRE_CORNERS.some((k) => { const v = this._tyre('p', k); return isNum(v) && v > 0.3 && v < 1.7; });
            case 'gP': case 'gR': case 'gN': case 'gD': return d.stage === id.charAt(1) || (id === 'gD' && d.stage === 'S');
            case 'eps': return isNum(rpm) && rpm < 150 && isNum(sp) && sp > 3;
            default: return false;
        }
    }

    /** Whether a theme is locked now (the first start after an installation, safe_start.js). */
    themeLocked(name) { return !!(this.safe && this.safe.isLocked(name)); }
    lockText() { return this.safe ? this.safe.text() : ''; }
    /** The starred themes (favorites.js): the Themes tab shows them first. */
    favorites() { return this.favs ? this.favs.list() : []; }
    isFavorite(name) { return !!(this.favs && this.favs.has(name)); }
    toggleFavorite(name) { return !!(this.favs && this.favs.toggle(name)); }

    /** The layout name to show now: per drive mode when that's on and known, else the plain setting. */
    _layoutName() {
        if (this.panelFault || this._stockWindow()) return 'off';
        if (this.screen && (this.screen.regularOn || this.screen.yielded)) return 'off';
        if (this.claimBy) return 'off';
        if (this.vstate.hold()) return 'off';           // the switch-off guard (_vehKeep keeps what is up at 8)
        return this._chosenName();
    }
    /** The layout the driver picked for now, before anything that makes us step aside. */
    _chosenName() {
        const n = this._chosenNameRaw();
        return this.safe && this.safe.isLocked(n) ? SAFE_FALLBACK : n;       // a locked theme is never drawn (safe_start.js)
    }
    _chosenNameRaw() {
        if (this.setting('byMode') === true && this.drivePhev) {
            const v = this.setting(PHEV_KEY[this.drivePhev]);
            if (v && v !== 'same') return v;
        }
        if (this.setting('byMode') === true && this.driveMode && MODE_KEY[this.driveMode]) {
            const vk = variantKey(this.driveMode, this.driveVariant), vv = vk ? this.setting(vk) : null;
            if (vv && vv !== 'same') return vv;
            const v = this.setting(MODE_KEY[this.driveMode]);
            if (v) return v;
        }
        return this.setting('hudLayout');
    }

    /**
     * Another kit app (Redline) holding the HUD: step aside while its claim is fresh, come back when it lets go.
     * Every second; also tells the other apps whether we are on (HudClaim.standing).
     */
    _hudClaim() {
        const others = HudClaim.others(CLAIM_ID);
        const by = others.length ? others[0] : null;
        if (by !== this.claimBy) {
            this.claimBy = by;
            this.log.info(by ? 'HUD claim: ' + by + ' has the HUD, stepping aside' : 'HUD claim: the HUD is free again');
            this._rebuild();
        }
        const want = this._chosenName();
        HudClaim.standing(CLAIM_ID, !!(want && want !== 'off'));
    }

    /**
     * The switch-off guard (vehicle_state.js) at a rebuild: true = keep the layers that are up and make none (the car's
     * drive readiness starting, 8, or a state we don't know); the rebuild waits for the state to clear. Otherwise the
     * rebuild goes on, and draws nothing while the state holds new layers back (_layoutName 'off').
     */
    _vehKeep() {
        if (this.vstate.hold() && !this.vstate.drop() && this.widgets.size) {
            if (!this.vehPending) this.log.info('vehicle state ' + this.vstate.text() + ': the layers that are up stay, no new ones until the car is on');
            this.vehPending = true;
            return true;
        }
        this.vehHeld = this.vstate.hold();
        if (!this.vehHeld) this.vehPending = false;
        return false;
    }
    /** The vehicle state changed: drop at switch-off, build again once it is back to normal. */
    _vehicleState() {
        if (this.safe) this.safe.carOn(this.vstate.state);
        if (this.vstate.drop()) this._rebuild();
        else if (!this.vstate.hold() && (this.vehHeld || this.vehPending)) this._rebuild();
        else this._status();
    }

    _layoutLabel(name) {
        const lay = this.ctx.settings.item('hudLayout');
        const o = lay && (lay.options || []).find((x) => x[0] === name);
        return o ? o[1] : name;
    }

    /** The first widget on that layer, for the logs; a sheet is named by its first member plus how many more it holds. */
    _widgetOf(ci, ref) {
        let id = null, n = 0;
        this.widgets.forEach((x) => { if (x.ci === ci && x.ref === ref) { if (!id) id = x.w.id; n++; } });
        return n > 1 ? id + ' +' + (n - 1) : id;
    }

    /** Every layer of the layout now (effects, sheets and own image layers), each once: { c, ci, ref, key }. */
    _layerRefs() {
        const refs = [], seen = {};
        this.widgets.forEach((x) => {
            const key = x.ci + ':' + x.ref;
            if (!seen[key]) { seen[key] = true; refs.push({ c: x.c, ci: x.ci, ref: x.ref, key, mapLive: x.w.mapLive }); }
        });
        return refs;
    }

    /** How many connections the layout now uses. */
    _connCount() {
        const seen = {};
        this.widgets.forEach((x) => { seen[x.ci] = true; });
        return Object.keys(seen).length;
    }

    /** The connection a widget asks for ("conn", 0..3; 0 the app's own). */
    _connOf(w) {
        const n = isNum(w.conn) ? Math.floor(w.conn) : 0;
        return Math.max(0, Math.min(MAX_CONN - 1, n));
    }

    /** Layers per connection in a plan: [n on connection 1, n on 2, ...]. */
    _connCounts(plan) {
        const counts = [];
        plan.forEach((e) => { counts[e.conn] = (counts[e.conn] || 0) + 1; });
        for (let i = 0; i < counts.length; i++) counts[i] = counts[i] || 0;
        return counts;
    }

    _layerCount(n) { return n === 1 ? '1 layer' : n + ' layers'; }

    _statusSoon() {
        if (this._statusT) return;
        this._statusT = setTimeout(() => { this._statusT = null; this._guard('status', () => this._status()); }, 500);
    }

    /** ", 3 of 5 layers drawn (2 waiting: <reason>)" while some layers aren't shown; "" when all are. Counts layers, not widgets. */
    _drawnNote() {
        const ts = this.targetState;
        if (ts && (ts.state === 'waiting' || ts.state === 'parked') && ts.holder) {
            return ts.holder === 'foreign' ? ', waiting: another app has this display' : ', waiting: BMW is using this display';
        }
        const refused = this.refused ? ', refused ' + this.refused : '';
        const refs = this._layerRefs();
        if (!refs.length) return refused;
        let shown = 0, why = null, whyN = 0;
        refs.forEach((r) => {
            const st = this.layerStates.get(r.key);
            if (st && st.state === 'shown') shown++;
            else if (st) { whyN++; if (!why) why = st.state + (st.reason ? ': ' + st.reason : ''); }
        });
        if (shown === refs.length || (!why && !shown)) return refused;
        return ', ' + shown + ' of ' + this._layerCount(refs.length) + ' drawn' + (why ? ' (' + whyN + ' ' + why + ')' : '') + refused;
    }

    statusText() {
        if (this.restarting) return this.label + ': restarting the cluster' + (this.restartNote ? ' (' + this.restartNote + ')' : '');
        if (!this.client.ready) {
            let there = false;
            try { there = fs.existsSync(this.socketPath); } catch (e) { /* treat as missing */ }
            return there ? this.label + ': connecting to cluster-render' : this.label + ' off: cluster-render is not installed or not running';
        }
        if (this.problem) return this.label + ': ' + this.problem;
        if (typeof this.activeName === 'string' && this.activeName.indexOf('z_') === 0) {
            const zs = this.zeiger && this.zeiger.statusText();
            return zs || this.label + ': ' + this._layoutLabel(this.activeName) + ' (Zeiger engine starting)';
        }
        const byMode = this.setting('byMode') === true;
        const mode = byMode ? (this.driveRaw ? ' (drive mode not recognised: the car sends ' + this.driveRaw + ')'
            : this.driveMode ? ' (' + MODE_NAME[this.driveMode] + (this.driveVariant === 'plus' ? '+' : this.driveVariant === 'individual' ? ' Individual' : '') + (this.drivePhev ? ', ' + this.drivePhev : '') + ')' : ' (drive mode not seen yet)') : '';
        const what = this.target === 'panel' ? 'cluster' : 'HUD';
        if (this.activeName === 'off' && this.vehHeld) return this.label + ' paused: the car is off or switching on / off (vehicle state ' + this.vstate.text() + '); it comes back when the car is on';
        if (this.activeName === 'off' && this.claimBy) return this.label + ' off: ' + this.claimBy.charAt(0).toUpperCase() + this.claimBy.slice(1) + ' has the HUD; it comes back when that app lets go';
        if (this.screen.regularOn) return this.label + ' off: select Off in the regular cluster app';
        if (this.panelFault) return this.label + ' off: ' + this.panelFault + ' (select a theme to retry)';
        if (this.activeName === 'off' && this.screen.yielded) return this.label + ' off: ' + this.screen.otherName + ' has the screen, pick one here to take it back';
        if (this.activeName === 'off') return this.label + ' off' + mode + ": BMW's own " + what + ' shows';
        const name = this._layoutLabel(this.activeName);
        const d = this.car.data();
        const demo = d.demoShow ? ', playing the demo' : d.demo ? ', demo data' : '';
        const drawn = this._drawnNote();
        const conns = this._connCount();
        const layers = ', ' + this._layerCount(this._layerRefs().length) + (conns > 1 ? ' on ' + conns + ' connections' : '')
            + (this.pixelBytes ? ', ' + mib(this.pixelBytes) + ' of 16 MiB pixels' : '');
        if (this.layoutTheme) return this.label + ' on' + mode + ': ' + name + ' theme' + layers + demo + drawn;
        const theme = THEMES[this.themeName] ? THEMES[this.themeName].name : this.themeName;
        const auto = this.setting('hudTheme') === 'auto' ? ' (Auto)' : '';
        return this.label + ' on' + mode + ': ' + name + ' layout, ' + theme + ' theme' + auto + layers + demo + drawn;
    }

    /** "; 5 redraws in 10 min (last: Waze map up), 3 connection drops": only once it is more than a theme change or two, for a bug report. */
    _churnText() {
        const log = (this.rebuildLog || []).filter((r) => tnow() - r.t < 600000);
        const parts = [];
        if (log.length >= 4) parts.push(log.length + ' redraws in 10 min (last: ' + log[log.length - 1].why + ')');
        if ((this.dropCount || 0) >= 2) parts.push(this.dropCount + ' connection drops');
        return parts.length ? '; ' + parts.join(', ') : '';
    }

    _status() {
        // the Waze map's state rides along while that setting is on (and redraws the page's Map tab when it changes)
        const s = this.statusText() + (this.waze && this.setting('mapInTheme') === true ? '; Waze: ' + this.waze.info().text : '')
            + this._churnText();
        const d = this.modeDiagLines().join('\n');
        if (s === this.lastStatus && d === this.lastDiag) return;
        this.lastStatus = s; this.lastDiag = d;
        this.statusListeners.forEach((fn) => { try { fn(s); } catch (e) { this.log.warn('status listener: ' + e); } });
    }

    /**
     * Issue #8: M cars keep FES's drive mode on Comfort whatever their M Setup says, so the real mode is somewhere
     * else. While "Change with the drive mode" is on, the Settings tab shows the raw contents of the candidates
     * (FES HMI switch, MDrive's engine mode, FES engine display, FES sport display 2) for a driver to photograph in each
     * mode. Fields that change all the time while driving (boost, power, torque) are left out. Never throws.
     */
    /** A drive mode from the car (FES, or M Drive on M cars): the layout for it, or the status line. */
    _driveMode(m, variant, raw, phev) {
        phev = phev || null;
        if (this.demoKeep) { this.demoKeep.mode = m; this.demoKeep.variant = variant; this.demoKeep.phev = phev; return; }   // the demo show has the mode; kept for after
        if (m === this.driveMode && variant === this.driveVariant && phev === this.drivePhev) return;
        this.log.info('drive mode ' + MODE_NAME[m] + (variant ? ' ' + variant : '') + (phev ? ' (' + phev + ')' : '') + ' (' + raw + ')');
        if (this.driveMode) this.modePopAt = mono();          // a change, not the first word from the car: M Dials lists the settings a moment
        this.driveMode = m; this.driveVariant = variant; this.drivePhev = phev;
        if (this._layoutName() !== this.activeName) this._rebuild(); else this._status();
    }

    _diag(name, v, drop) {
        try {
            // nothing to show while byMode is off; the busy candidates (drop: they notify with every boost or power
            // change) are looked at once a second at most, never on every notification
            if (this.setting('byMode') !== true) return;
            if (drop) {
                const now = tnow();
                if (now - (this.diagAt[name] || 0) < 1000) return;
                this.diagAt[name] = now;
            }
            let o = v;
            if (v && typeof v === 'object' && drop) { o = {}; Object.keys(v).forEach((k) => { if (drop.indexOf(k) < 0) o[k] = v[k]; }); }
            const t = String(JSON.stringify(o)).replace(/"/g, '').slice(0, 84);
            if (this.modeDiag[name] === t) return;
            this.modeDiag[name] = t;
            const n = this.modeDiagLogged[name] = (this.modeDiagLogged[name] || 0) + 1;
            if (n <= 20) this.log.info('drive mode check ' + name + ': ' + t);
            // at most two page redraws a second, however often a value changes
            if (!this.diagTimer) this.diagTimer = setTimeout(() => { this.diagTimer = null; try { this._status(); } catch (e) { /* next status */ } }, 500);
        } catch (e) { /* a diagnostic never stops the app */ }
    }
    /**
     * The drive mode check's lines for the Settings tab (one per signal), [] while byMode is off. names: the
     * candidates the app listens to (its app.json; main.js gives them to the page), so none shows "--" for ever.
     */
    modeDiagLines(names) {
        if (this.setting('byMode') !== true) return [];
        return (names || ['HMI', 'MDrive', 'Engine', 'Sport2']).map((n, i) => (i ? '' : 'Drive mode check: ') + n + '  ' + (this.modeDiag[n] || '--'));
    }

/* ---------------- theme, units, values ---------------- */

    _themeName() {
        if (this.layoutTheme) {
            // a theme with holiday editions (Ribbon): "<theme>_<holiday>" while the "holiday" setting picks one
            const base = THEMES[this.layoutTheme];
            if (!base || !base.holidays || !this.ctx.settings.item('holiday')) return this.layoutTheme;
            const d = this._localDate(), h = holidays.pick(this.setting('holiday'), d.y, d.m, d.d);
            return h && THEMES[this.layoutTheme + '_' + h] ? this.layoutTheme + '_' + h : this.layoutTheme;
        }
        const t = this.setting('hudTheme');
        if (t !== 'auto') return t;
        return sun.isNight(Date.now(), ...this._sunPlace()) ? 'night' : this.setting('dayTheme');
    }

    /** The holiday the HUD is drawn in now (hud_holiday.js; the "holiday" setting, as Cluster Themes'), or null. */
    _hudHoliday() {
        if (this.target !== 'hud' || !this.ctx.settings.item('holiday')) return null;
        const d = this._localDate();
        return holidays.pick(this.setting('holiday'), d.y, d.m, d.d) || null;
    }

    /** The holiday the "holiday" setting picks today (holidays.js), or null: the light string's, on either target. */
    _holidayNow() {
        if (!this.ctx.settings.item('holiday')) return null;
        const d = this._localDate();
        return holidays.pick(this.setting('holiday'), d.y, d.m, d.d) || null;
    }

    /** The holiday whose light string (garland.js) this layout gets, or null: not on a calibration layout, nor on a
     *  theme with holiday editions of its own (Ribbon hangs its own bulbs). */
    _garlandHoliday(name, shown) {
        if (['grid', 'wincal', 'mapcal'].indexOf(name) >= 0 || shown.some((w) => ['grid', 'gridlabels', 'swatch', 'swatchimg'].indexOf(w.type) >= 0)) return null;
        const base = this.layoutTheme && THEMES[this.layoutTheme];
        if (base && (base.holidays || base.noGarland)) return null;     // Ribbon: its own editions; E36: none
        return this.holidayAt || null;
    }

    /** The light string's twinkle: while the car stands (under 3 km/h) a few bulbs dim for a moment, only their rects
     *  sent, at most 4 times a second; while it moves every bulb is lit and nothing is sent. */
    _garlandTick(x, now) {
        if (!x.tw) return;
        const sp = this.car.data().speed;
        const changed = x.tw.step(now, isNum(sp) && sp < 3);
        if (!changed.length) return;
        const rects = x.tw.rects(changed);
        if (rects.length) this._blit(x, rects, Buffer.concat(rects.map((r) => Garland.paint(x.w, x.tw.lvl, r))));
    }

    /** Night colours now: Cluster Themes' "nightDim" on Auto, a theme of the layout's own, and the sun down. */
    _nightDim() {
        if (!this.ctx.settings.item('nightDim') || this.setting('nightDim') !== 'auto' || !this.layoutTheme) return false;
        if (process.env.KB_NIGHT) return true;        // the bench: KB_NIGHT=1 shows the night colours
        return sun.isNight(Date.now(), ...this._sunPlace());
    }

    /** Start the shift-light test: the rpm the lights, bars and readouts see climbs to the shift point and holds there
     *  (about 4 s). Only while the car stands (or on demo data). Returns false when it can't run now. */
    /**
     * "Restart cluster", as BimmerCode restarts it: our layers go (so cluster-render lets go of the display and nothing of ours
     * is mapped when the cluster restarts), then the cluster's control unit is reset over the head unit's diagnostic link
     * (kit/cluster-reset.js: UDS ECUReset to 0x60), then, once it is back, the connections open again and the theme is drawn from
     * scratch. Only while the car stands still: the cluster is dark for several seconds. When the cluster can't be reached
     * (no diagnostic link), only the drawing restarts. Returns false when it is refused (moving, or already running).
     */
    restartCluster() {
        if (this.restarting || !this.started) return false;
        const d = this.car.data();
        if (!d.demo && (!isNum(d.speed) || d.speed > 2)) return false;      // moving, or the speed is unknown
        this._clearListCut();
        this.restarting = true;
        this.restartNote = '';
        this.log.info('restart cluster: dropping every layer, then resetting the cluster unit');
        this._guard('restart', () => {
            this._layerRefs().forEach((r) => r.c.drop(r.ref));
            this.placed = [];
            this.widgets.clear();
            this.sheets = [];
            this.pixelBytes = 0;
            this.layerStates.clear();
            this.stallTimers.forEach((t) => clearTimeout(t)); this.stallTimers.clear();
            clearTimeout(this.statusAskT); this.statusAskT = null;
            this.atlases.clear();
            if (this.gEnvTex) this.gEnvTex.clear();
            this._cancelCurtain();
            this.clients.forEach((c) => {
                c.close();
                // close() preserves replay state by design. A cold restart
                // discarded our atlas handles, so forget the backing refs too.
                c.layers.clear();
                c.pendingFrames.clear();
                c.layerHosts.clear();
            });
        });
        const back = (ms, note) => {
            this.restartNote = note;
            this.restartT = setTimeout(() => {
                this.restartT = null;
                this.restarting = false;
                this.log.info('restart cluster: connecting again');
                this._guard('restart connect', () => this.clients.forEach((c) => c.connect()));
                this._status();
            }, ms);
        };
        this.restartT = setTimeout(() => {
            // our layers have been gone for RESTART_MS: the display let go of them. Now the unit.
            let reset;
            try { reset = require('./kit/cluster-reset').resetCluster(this.ctx.signals, this.log); } catch (e) { reset = Promise.reject(e); }
            Promise.resolve(reset).then((r) => {
                this.log.info('restart cluster: reset sent to the cluster unit (' + r.answer + '), back in ' + RESET_BACK_MS / 1000 + ' s');
                back(RESET_BACK_MS, 'cluster unit: ' + r.answer);
            }).catch((e) => {
                this.log.warn('restart cluster: could not reach the cluster unit (' + (e && e.message || e) + '); only the drawing restarts');
                back(1000, 'cluster unit not reached');
            });
        }, RESTART_MS);
        this._status();
        return true;
    }

    isRestarting() { return this.restarting === true; }

    /**
     * "Clean RAM" (the Settings tab), once after the install: frees what the app itself holds: the loaded font atlases, the decoded
     * logos, the glyph atlas assets, its readings history and drive log, then draws the theme again (a Node garbage collection
     * on top where the runtime allows one). An app can't free the head unit's other memory (that takes root). Returns the app's
     * memory use { before, after } in MB, or null when it was used before.
     */
    cleanRam() {
        if (!this.safe || this.safe.ramCleaned || this.cleaningRam) return null;
        this.cleaningRam = true;
        const mb = () => Math.round(process.memoryUsage().heapUsed / 1048576);     // the JS heap: what the app itself holds
        const before = mb();
        this.log.info('clean RAM: the app holds ' + before + ' MB of heap, freeing what it can');
        this._guard('clean ram', () => {
            textRaster.clearCache();
            this.logos.cache = {}; this.logos.scanAt = 0;
            this.atlases.clear();
            if (this.gEnvTex) this.gEnvTex.clear();
            this.hvHist = []; this.rebuildLog = []; this.modeDiag = {}; this.modeDiagLogged = {};
            this._rebuild('clean RAM');
        });
        const done = (note) => {
            const after = mb();
            this.ramBefore = before; this.ramAfter = after;
            this.safe.markRamCleaned(Math.max(0, before - after));
            this.cleaningRam = false;
            this.log.info('clean RAM: heap ' + before + ' MB -> ' + after + ' MB' + note);
            this._status();
        };
        setTimeout(() => {
            // a garbage collection by hand: the runtime isn't started with --expose-gc, but V8 can be told to hand out gc() at run time
            let note = '';
            try {
                let gc = global.gc;
                if (typeof gc !== 'function') { require('v8').setFlagsFromString('--expose_gc'); gc = require('vm').runInNewContext('gc'); }
                gc(); gc(); note = ' (collected)';
            } catch (e) { note = ' (no collection: ' + e.message + ')'; }
            done(note);
        }, 2500);
        return { before };
    }
    cleaningRamNow() { return this.cleaningRam === true; }

    testShift() {
        const d = this.car.data(), sp = d.speed;
        if (isNum(sp) && sp > 3 && !d.demo) return false;
        this.testAt = tnow();
        this.log.info('shift-light test');
        return true;
    }
    shiftTesting() { return this.testAt !== null; }

    /* ---------------- "Play demo" (demo_script.js) ---------------- */

    /** Why the demo can't start now ('moving', 'off': nothing would show, 'notready': cluster-render not connected), else null. */
    demoBlocked() {
        if (this.demo.playing()) return null;
        if (!this.demo.standing()) return 'moving';
        if (this.screen.yielded || this.claimBy) return 'off';
        if (!this.client.ready) return 'notready';
        return this._demoModes().length || this._chosenName() !== 'off' ? null : 'off';
    }
    /** Start the show (about a minute; at: ms into it, the bench's screenshots); false when it can't run now. */
    playDemo(at) { return !this.demoBlocked() && this.demo.start(at); }
    stopDemo() { this.demo.stop('Stop pressed'); }
    demoPlaying() { return this.demo.playing(); }
    /** ms of the show left, 0 when it doesn't play. */
    demoLeft() { return this.demo.left(); }
    /** With "Change with the drive mode" on: Comfort then Sport, leaving out one whose layout is off (it would show nothing). */
    _demoModes() {
        if (this.setting('byMode') !== true) return [];
        return ['comfort', 'sport'].filter((m) => { const v = this.setting(MODE_KEY[m]); return v && v !== 'off'; });
    }
    /** The show's hooks (demo_script.js): the drive's own shift grade, G-meter and peak boost are put aside while it plays. */
    _demoHooks() {
        return {
            redline: () => this.setting('redline'),
            shiftPoint: () => this.score.shiftPoint(90).rpm,
            warnOil: () => Number(this.setting('warnOil')) || 0,
            modes: () => this._demoModes(),
            begin: () => {
                const s = this.score;
                this.demoSaved = { own: s.own, peak: s.peak, peakT: s.peakT, limiterHits: s.limiterHits, boostPeak: this.boostPeak,
                    gEnv: this.gEnv.slice(), gBest: Object.assign({}, this.gBest), gTrail: this.gTrail.slice() };
            },
            end: () => {
                const k = this.demoSaved, s = this.score;
                this.demoSaved = null;
                if (!k) return;
                s.own = k.own; s.peak = k.peak; s.peakT = k.peakT; s.limiterHits = k.limiterHits; this.boostPeak = k.boostPeak;
                this.gEnv = k.gEnv; this.gBest = k.gBest; this.gTrail = k.gTrail; this.gEnvAt = tnow();
                this.widgets.forEach((x) => { x.last = null; });
            },
            // the drive mode the show is in (null: the car's own again); redrawn when the layout changes, or always with force
            drive: (m, force) => {
                if (m && !this.demoKeep) this.demoKeep = { mode: this.driveMode, variant: this.driveVariant, phev: this.drivePhev };
                if (m) { this.driveMode = m; this.driveVariant = null; this.drivePhev = null; }
                else if (this.demoKeep) { this.driveMode = this.demoKeep.mode; this.driveVariant = this.demoKeep.variant; this.drivePhev = this.demoKeep.phev || null; this.demoKeep = null; }
                // a calibration layout carries the DEMO tag only while the show plays (CAL_LAYOUTS): Play and Stop rebuild it
                if (force || this._layoutName() !== this.activeName || CAL_LAYOUTS[this.activeName]) this._rebuild(); else this._status();
            },
        };
    }

    /** The test's rpm now, or null when no test runs (it ends by itself). */
    _testRpm(now) {
        if (this.testAt === null) return null;
        const t = now - this.testAt;
        if (t > TEST_CLIMB_MS + TEST_HOLD_MS || t < 0) { this.testAt = null; return null; }
        const top = this._shiftPointRaw() + 200;
        return TEST_FROM + (top - TEST_FROM) * Math.min(1, t / TEST_CLIMB_MS);
    }
    _shiftPointRaw() { return this.score.shiftPoint(this.car.data().oil).rpm; }

    /** A readout over its warning limit ("warnOil" C, "warnCoolant" C, "warnBoost" bar; 0 = off): which sensor, else null. */
    _warning(w) {
        const t = String(w.text || '');
        let id = null;
        if (t.indexOf('{{slot:') >= 0 && w.slot) id = (this.slotSensor(this.activeName, w.slot, this.layoutSlots) || {}).id;
        else if (t.indexOf('{{oil}}') >= 0) id = 'oil';
        else if (t.indexOf('{{coolant}}') >= 0) id = 'coolant';
        else if (t.indexOf('{{boost}}') >= 0) id = 'boost';
        return this._overLimit(id);
    }
    /** `id` (oil / coolant / boost) if that reading is over its warning limit now, else null. */
    _overLimit(id) {
        if (!WARN[id]) return null;
        const lim = this.setting(WARN[id]), v = this._raw(id);
        return isNum(lim) && lim > 0 && isNum(v) && v > lim ? id : null;
    }

    _barMax(w) { return Math.ceil(this.setting('redline') / 1000) * 1000 + ((w && w.over) || 0); }

    /** The shift point now ({ rpm, cold }) and whether the rpm is at or past it. */
    _shift() {
        const d = this.car.data();
        const sp = this.score.shiftPoint(d.oil);
        const rpm = isNum(this.rpmF) ? this.rpmF : d.rpm;
        // the count-in (setting "shiftCue"): "now" is the cue's early, latched flash (shift_cue.js), else the rpm at the point
        sp.now = this._countIn() ? this.cue.now.shift : isNum(rpm) && rpm >= sp.rpm;
        sp.oilCold = isNum(d.oil) && d.oil < 80;
        return sp;
    }

    /** The shift lights count in (setting "shiftCue" on "countin", the default), else the fixed rpm band. */
    _countIn() { return !this.ctx.settings.item('shiftCue') || this.setting('shiftCue') !== 'rpm'; }

    /** Every tick: the count-in cue from the rpm (the test's while it runs) and the reaction time (shift_cue.js). */
    _cueTick(now) {
        const d = this.car.data(), test = this._testRpm(now), testing = isNum(test);
        if (d.demo !== this.cueDemo) { this.cueDemo = d.demo; this.cue.reset(); }
        const share = this.score.redline();
        const sp = this.score.shiftPoint(d.oil).rpm, lead = this.cue.lead(share && share.leadMs);
        // learned only on the car's own data, not in the test, and only from flashes the driver could see
        const learn = d.demo || testing || !this._countIn() ? null : { mode: this.gradeMode };
        const seen = () => this.activeName !== 'off' && !!this.client.ready && Array.from(this.widgets.values()).some((x) => CUE_TYPES[x.w.type]);
        this.cue.tick(testing ? test : d.rpm, now, sp, this.setting('redline'), lead, testing ? undefined : d.gear, this.rpmF, seen, learn);
    }

    /** Boost in bar: the sport display's value while fresh, else the engine unit's, else null. */
    _boost() {
        const now = tnow();
        if (this.demo && this.demo.playing()) return this.car.data().boost;
        if (isNum(this.boostFes) && now - this.boostFesAt < FRESH_MS) return this.boostFes;
        if (isNum(this.boostDme) && now - this.boostDmeAt < FRESH_MS) return this.boostDme;
        return null;
    }

    /** A tyre's pressure ('p', bar) or temperature ('t', C) at corner FL FR RL RR; steady made-up values on the demo drive. */
    /** A TPMS pressure raw (0.1 x the car's unit, 65532 and up = none) in bar: by the car's unit when known, else by the
     *  unit whose plausible tyre pressures the value falls in (bar 0.5-6, psi 7-60, kPa 60-600; psi also means F). */
    _tyreBar(raw) {
        if (!isNum(raw) || raw < 0 || raw >= 65532) return null;
        const v = raw / 10, k = PRESS_TO_BAR[this.carUnits.press];
        if (k) return v * k;
        if (v >= 0.5 && v <= 6) return v;
        if (v >= 7 && v < 60) { this.carUnits.psiSeen = true; return v / 14.5038; }
        if (v >= 60 && v <= 600) return v / 100;
        return v;
    }

    /** A TPMS temperature raw (the car's degrees + 40, 65535 = none) in C (the car sends F when set to F). */
    _tyreC(raw) {
        if (!isNum(raw) || raw < 0 || raw >= 65535) return null;
        const v = raw - 40, f = this.carUnits.temp ? this.carUnits.temp === 'F' : this.carUnits.psiSeen;
        return f ? (v - 32) * 5 / 9 : v;
    }

    /** The shifter programme letter next to the gear: S or M from the M drive display, else from the gearbox status, else D. */
    _program(d) {
        const p = this.program || d.program;
        return p === 'S' || p === 'M' ? p : 'D';
    }

    _tyre(kind, corner) {
        const v = this.tyres[kind][corner];
        if (isNum(v)) return v;
        if (!this.car.data().demo) return null;
        const rear = corner === 'RL' || corner === 'RR';
        return kind === 'p' ? (rear ? 2.5 : 2.3) : (rear ? 27 : 24);
    }

    /** Peak hold for a gauge: the highest value of the last `hold` ms (true: 3 s), as 0..1. */
    _peakHold(x, v, now, hold) {
        const ms = hold === true ? 3000 : hold;
        if (!isNum(x.peakV) || v >= x.peakV || now - x.peakAt > ms) { x.peakV = v; x.peakAt = now; }
        return x.peakV;
    }

    /** One car sample: the g average (G_BAD, G_AVG_MS). */
    _gSample(d, t) {
        if (!isNum(d.gLong) || Math.abs(d.gLong) > G_BAD || (isNum(d.gLat) && Math.abs(d.gLat) > G_BAD)) return;
        this.gBuf.push([t, isNum(d.gLat) ? d.gLat : 0, d.gLong]);
        while (this.gBuf.length && t - this.gBuf[0][0] > G_AVG_MS) this.gBuf.shift();
        const n = this.gBuf.length;
        this.gSm = { lat: this.gBuf.reduce((a, s) => a + s[1], 0) / n, long: this.gBuf.reduce((a, s) => a + s[2], 0) / n, at: tnow() };
    }

    /** Forget the G-meter's envelope, trail and bests (the page's Reset button, the demo / car switch). */
    resetG() {
        this.gEnv = new Array(G_SECTORS).fill(0);    // car frame: sector n at n * 7.5 degrees, atan2(long, lat)
        this.gBest = { left: 0, right: 0, accel: 0, brake: 0, total: 0 };
        this.gTrail = [];                            // [t, lat, long], newest first
        this.gEnvAt = tnow();                    // changes when the envelope does (widgets resend it)
    }

    /** The G-meter's range in g: the setting, else the layout's "max", else 1.2. */
    _gRange(w) {
        const v = Number(this.setting('gRange'));
        return v > 0 ? v : (w && w.max) || 1.2;
    }

    /** The g every tick (car frame, lat + = left, long + = speeding up): the envelope, bests and trail. */
    _gTick(now) {
        const lat = this._raw('gLat'), lon = this._raw('gLong');
        if (!isNum(lat) || !isNum(lon)) return;
        const r = Math.sqrt(lat * lat + lon * lon), B = this.gBest;
        if (lat > B.left) B.left = lat;
        if (-lat > B.right) B.right = -lat;
        if (lon > B.accel) B.accel = lon;
        if (-lon > B.brake) B.brake = -lon;
        if (r > B.total) B.total = r;
        if (r > 0.05) {
            const n = Math.round(Math.atan2(lon, lat) / (2 * Math.PI) * G_SECTORS);
            for (let o = -G_SPREAD; o <= G_SPREAD; o++) {
                const i = ((n + o) % G_SECTORS + G_SECTORS) % G_SECTORS;
                const v = Math.round(r * Math.cos(o * 2 * Math.PI / G_SECTORS) * 50) / 50;
                if (v > this.gEnv[i]) { this.gEnv[i] = v; this.gEnvAt = now; }
            }
        }
        const secs = Number(this.setting('gTrail')), step = secs > 0 ? secs * 1000 / (G_TRAIL - 1) : 0;
        if (!step) { this.gTrail = []; return; }
        if (!this.gTrail.length || now - this.gTrail[0][0] >= step) {
            this.gTrail.unshift([now, lat, lon]);
            if (this.gTrail.length > G_TRAIL - 1) this.gTrail.length = G_TRAIL - 1;
        }
    }

    /** Screen signs for the G-meter: [sx, sy], drawn x = sx * lat, drawn y (down) = sy * long. */
    _gSigns(w) {
        const fx = (this.setting('gFlipLat') === true) !== !!(w && w.flipX), fy = (this.setting('gFlipLong') === true) !== !!(w && w.flipY);
        return [fx ? 1 : -1, fy ? 1 : -1];
    }

    /** What the page's G-meter tab shows: the g now, the trail and envelope as drawn, the bests, the range. */
    gState() {
        const S = this._gSigns(null), lat = this._raw('gLat'), lon = this._raw('gLong');
        return {
            x: isNum(lat) ? S[0] * lat : null, y: isNum(lon) ? S[1] * lon : null,
            trail: this.gTrail.map((p) => [S[0] * p[1], S[1] * p[2]]), env: this._gEnvDrawn(S),
            best: this.gBest, max: this._gRange(null), live: isNum(lat) && isNum(lon),
        };
    }

    /** The envelope by drawn sector: sector m at m * 7.5 degrees counter-clockwise from + x, + y up. */
    _gEnvDrawn(S) {
        const out = new Array(G_SECTORS);
        for (let m = 0; m < G_SECTORS; m++) {
            const a = m * 2 * Math.PI / G_SECTORS;
            // drawn up vector u = (sx * lat, -sy * long), so the car's direction is (sx cos a, -sy sin a)
            const n = Math.round(Math.atan2(-S[1] * Math.sin(a), S[0] * Math.cos(a)) / (2 * Math.PI) * G_SECTORS);
            out[m] = this.gEnv[((n % G_SECTORS) + G_SECTORS) % G_SECTORS];
        }
        return out;
    }

    _raw(name) {
        if (name === 'boost') return this._boost();
        // the cruise control (cruise.js): 1 while it holds the speed / while it is set but paused, else 0
        if (name === 'cruiseOn' || name === 'cruisePause') {
            const c = this._cruiseNow();
            return c && c.active === (name === 'cruiseOn') ? 1 : 0;
        }
        if (name === 'gLat' || name === 'gLong') {
            // the 150 ms average while samples come in; else the car's last reading, unless it is a bad one
            if (this.gSm && tnow() - this.gSm.at < 1000) return name === 'gLat' ? this.gSm.lat : this.gSm.long;
            const g = this.car.data()[name];
            return isNum(g) && Math.abs(g) <= G_BAD ? g : null;
        }
        if (name === 'intake') {
            if (isNum(this.intakeDme) && tnow() - this.intakeDmeAt < 10000) return this.intakeDme;
            return this.car.data().demo ? 31 : null;
        }
        if (name === 'rpm' && isNum(this.rpmF)) return this.rpmF;
        if (name === 'recup') return isNum(this.recupPct) ? this.recupPct : null;
        if (name === 'hvSoc') return isNum(this.hvSoc) && tnow() - this.hvSocAt < HV_STALE_MS ? this.hvSoc : this.car.data().demo ? 64 : null;
        if (name === 'fuel' || name === 'range' || name === 'ambient') {
            // the kit's demo drive has none of these: made-up but steady values while it runs
            const demo = this.car.data().demo;
            if (name === 'fuel') {
                if (isNum(this.fuelObd) && tnow() - this.fuelObdAt < FUEL_STALE_MS) return this.fuelObd / 100;
                return isNum(this.fuelL) ? Math.min(1, this.fuelL / this._tankLitres()) : demo ? 0.62 : null;
            }
            if (name === 'range') return isNum(this.rangeKm) ? this.rangeKm : demo ? 368 : null;
            return isNum(this.ambient) ? this.ambient : demo ? 24 : null;
        }
        if (name === 'torquePct' || name === 'powerPct') {
            // the car's own sport display % while it sends one, else from the crank torque and app.json
            // config.engine's peaks (an M40i makes 500 Nm, 285 kW)
            if (tnow() - (this.sportAt || 0) < FRESH_MS) {
                const v = name === 'powerPct' ? this.sportPower : this.sportTorque;
                if (isNum(v)) return v;
            }
            const e = this.config.engine || {}, d = this.car.data();
            if (!isNum(d.torque)) return null;
            if (name === 'torquePct') return Math.max(0, d.torque) / (e.torqueNm || 500) * 100;
            return isNum(d.rpm) ? Math.max(0, d.torque) * d.rpm / 9549 / (e.powerKw || 285) * 100 : null;
        }
        if (name === 'mediaPct') { const e = this._mediaElapsed(); return e === null ? null : e / this.media.total * 100; }   // the song's progress
        if (name.indexOf('setupLevel:') === 0) { const s = this._setup(); return s ? SETUP_LEVEL[s[name.slice(11)]] || 0 : 0; }
        const d = this.car.data();
        return Object.prototype.hasOwnProperty.call(d, name) ? d[name] : null;
    }

    /** Where the red and orange marks start on a rev scale that ends at `max` rpm, as fractions 0..1: red from the
     *  redline, but always covering at least the last 500 rpm (the M40i's scale ends right at its 7000 redline),
     *  orange over the 700 rpm before the red. */
    _redMarks(max) {
        const redFrom = Math.min(this.setting('redline'), max - 500) / max;
        return [redFrom, redFrom - 700 / max];
    }

    /** An e36dash's rev counter for the redline setting (tools/gen_e36.py "revs", one per step): { dial, map, ticks,
     *  zones }, its ticks and zones added to the face's; none (the face's own) when the layout has no such face. */
    _e36Revs(w) {
        return (w.revs && w.revs[this.setting('redline')]) || { dial: -1, map: null, ticks: [], zones: [] };
    }

    /**
     * "grow" { signal 'speed' | 'rpm', at (the label's value: km/h or mph as shown, or rpm) | atUs, step, max }: a scale number swells as the needle
     * comes to it (M Dials, the owner's ask): max at the number, back to 1 a step either side along a cosine; in 0.02 steps.
     */
    _grow(w) {
        const g = w.grow, us = this.setting('units') === 'us';
        const raw = this._raw(g.signal);
        if (!isNum(raw)) return 1;
        const at = us && isNum(g.atUs) ? g.atUs : g.at;
        if (!isNum(at)) return 1;
        const v = g.signal === 'speed' && us ? raw * 0.621371 : raw;
        const step = us && isNum(g.stepUs) ? g.stepUs : g.step;
        const d = Math.min(1, Math.abs(v - at) / step);
        const k = 1 + (g.max - 1) * 0.5 * (1 + Math.cos(Math.PI * d));
        return Math.round(k * 50) / 50;
    }

    /** The scale label nearest the value now: 'speed' (SPEED_SCALE index) or 'rpm' (thousands); null without data. */
    _nearMark(kind) {
        if (kind === 'rpm') { const r = this._raw('rpm'); return isNum(r) ? Math.round(r / 1000) : null; }
        // "speedStep": the label every 30 km/h or 20 mph (the M Dials' scale)
        if (kind === 'speedStep') { const s = this._raw('speed'); if (!isNum(s)) return null; const us = this.setting('units') === 'us'; return Math.round((us ? s * 0.621371 : s) / (us ? 20 : 30)); }
        const v = this._raw('speed');
        if (!isNum(v)) return null;
        const us = this.setting('units') === 'us';
        if (kind === 'speed9') {        // the Live Cockpit's nine labels (0 .. 200 mph, the numbers evenly spaced, not the values): the nearest one
            const tbl = us ? LIVE_SPEED.us : LIVE_SPEED.metric, x = us ? v * 0.621371 : v;
            for (let i = 0; i < tbl.length - 1; i++) if (x <= tbl[i + 1]) return Math.round(i + Math.max(0, (x - tbl[i]) / (tbl[i + 1] - tbl[i])));
            return tbl.length - 1;
        }
        return Math.round(scaleFrac(us ? v * 0.621371 : v, SPEED_SCALE[us ? 'us' : 'metric']) * 8);
    }

    /** The setup rows for the drive mode now, or null before the car has said. */
    /** While M Dials lists the engine's settings after a drive mode change: the one chosen (0..2), else -1. */
    _modePop() {
        if (!this.modePopAt || mono() - this.modePopAt > MODE_POP_MS) return -1;
        const s = this._setup();
        return s ? MODE_POP.indexOf(s.engine === 'COMFORT' ? 'EFFICIENT' : s.engine) : -1;
    }

    _setup() {
        if (!this.driveMode) return null;
        if (this.driveVariant === 'individual') return SETUP.individual;
        return SETUP[this.driveMode === 'sport' && this.driveVariant === 'plus' ? 'sportplus' : this.driveMode];
    }

    /** {{token}} -> display text. */
    _token(tok) {
        const us = this.setting('units') === 'us', usT = this._us('temp'), usP = this._us('pressure');
        const fix = (v, n) => (isNum(v) ? v.toFixed(n) : '--');
        if (tok.indexOf('slot') === 0 && tok.indexOf(':') > 0) {
            const kind = tok.slice(0, tok.indexOf(':')), sn = this.slotSensor(this.activeName, tok.slice(kind.length + 1), this.layoutSlots);
            if (kind === 'slot') return this.sensorValue(sn);
            if (kind === 'slotHead') return sn ? sn.head : '';
            if (kind === 'slotHeadS') return sn ? sn.short || sn.head : '';     // M's slot rows: LAST SHIFT -> SHIFTED
            // the heading with the unit, for a slot with no unit of its own: "FUEL %" (a temperature's ° is on its value)
            if (kind === 'slotHeadU') { const u = sn && !sn.suffix ? this.sensorUnit(sn) : ''; return sn ? sn.head + (u ? ' ' + u : '') : ''; }
            if (kind === 'slotUnit') return this.sensorUnit(sn);
            if (kind === 'slotSuffix') return sn && sn.suffix ? sn.suffix : '';
        }
        if (tok.indexOf('tyreP:') === 0) { const v = this._tyre('p', tok.slice(6)); return isNum(v) ? (usP ? fix(v * 14.5038, 0) : fix(v, 1)) : '--'; }
        if (tok.indexOf('tyreT:') === 0) { const v = this._tyre('t', tok.slice(6)); return isNum(v) ? String(Math.round(usT ? v * 9 / 5 + 32 : v)) : '--'; }
        switch (tok) {
            case 'u:pressure': return usP ? 'psi' : 'bar';
            case 'odo': { const v = this.odoKm; return isNum(v) ? fix(us ? v * 0.621371 : v, 0) : '--'; }        // the car's total distance, when something reads it (nothing does yet: --)
            case 'odoPad': { const v = this.odoKm; return isNum(v) ? fix(us ? v * 0.621371 : v, 0).padStart(5, '0') : '-----'; }        // as the M5's strip: 02164
            case 'tripPad': { const v = this.tripKm; return isNum(v) ? fix(us ? v * 0.621371 : v, 1).padStart(6, '0') : '0000.0'; }        // and 0016.1
            case 'tripDist': { const v = this.tripKm; return isNum(v) ? fix(us ? v * 0.621371 : v, 1) : '--'; }        // this drive's distance (since the app started)
            case 'tyreAvg': {        // the four tyres' mean pressure (the Live Cockpit's strip)
                const vs = ['FL', 'FR', 'RL', 'RR'].map((c) => this._tyre('p', c)).filter(isNum);
                if (!vs.length) return '--';
                const m = vs.reduce((a, b) => a + b, 0) / vs.length;
                return usP ? fix(m * 14.5038, 1) : fix(m, 1);
            }
            case 'oilHi': return usT ? '300' : '150';        // the oil bar's ends (the Live Cockpit): 300 / 120 F, 150 / 50 C
            case 'oilLo': return usT ? '120' : '50';
            case 'intake': { const v = this._raw('intake'); return fix(isNum(v) ? (usT ? v * 9 / 5 + 32 : v) : v, 0); }
            case 'boostPeak': { const v = this.boostPeak; return usP ? fix(isNum(v) ? v * 14.5038 : v, 1) : fix(v, 2); }
            case 'run': { const v = this.runs.shown(tnow()); return isNum(v) ? v.toFixed(this.runs.state === 'run' ? 1 : 2) : '0.00'; }
            case 'runBest': { const v = this.runs.best[us ? 'us' : 'metric']; return v > 0 ? v.toFixed(2) : '-.--'; }
            case 'runState': return this.runs.word();
            case 'runLabel': return us ? '0-60 MPH' : '0-100 KM/H';
            case 'warm': { const o = this._raw('oil'); return isNum(o) ? (o < 80 ? 'WARMING UP' : 'ENGINE WARM') : ''; }
            case 'badge': return badges.text(this.setting('badge'), this.setting('badgeBMW') === true);
            case 'speed': { const v = this._raw('speed'); return fix(isNum(v) ? (us ? v * 0.621371 : v) : v, 0); }
            case 'u:speed': return us ? 'MPH' : 'KM/H';
            case 'mediaTitle': return this._mediaOn() ? this.media.title : '';
            case 'mediaArtist': return this._mediaOn() ? this.media.artist : '';
            case 'mediaElapsed': { const e = this._mediaElapsed(); return e === null ? '' : clockOf(e); }
            case 'mediaLeft': { const e = this._mediaElapsed(); return e === null ? '' : '-' + clockOf(this.media.total - e); }
            case 'speed2': { const v = this._raw('speed'); return fix(isNum(v) ? (us ? v : v * 0.621371) : v, 0); }   // the other unit
            case 'u:speed2Lc': return us ? 'km/h' : 'mph';
            case 'u:speed2': return us ? 'KM/H' : 'MPH';
            case 'oil': case 'coolant': { const v = this._raw(tok); return fix(isNum(v) ? (usT ? v * 9 / 5 + 32 : v) : v, 0); }
            case 'boost': { const v = this._raw('boost'); return usP ? fix(isNum(v) ? v * 14.5038 : v, 1) : fix(v, 2); }
            case 'u:boost': return usP ? 'PSI' : 'BAR';
            case 'u:boostLc': return usP ? 'psi' : 'bar';
            case 'holiday': return this.theme.greeting || '';
            case 'greeting': {                  // the HUD's holiday greeting (hud_holiday.js), only while the car stands
                const sp = this.car.data().speed;
                return this.theme.hudGreeting && isNum(sp) && sp < 3 ? this.theme.hudGreeting : '';
            }
            case 'u:temp': return usT ? '°F' : '°C';
            case 'u:speedKph': return us ? 'MPH' : 'KPH';
            case 'u:speedLc': return us ? 'mph' : 'km/h';
            case 'u:distLc': return us ? 'mi' : 'km';
            case 'u:dist': return us ? 'MI' : 'KM';
            case 'avgSpeed': { const v = this._avgSpeed(); return fix(isNum(v) ? (us ? v * 0.621371 : v) : v, 0); }
            case 'range': { const v = this._raw('range'); return fix(isNum(v) ? (us ? v * 0.621371 : v) : v, 0); }
            case 'ambient': {
                const v = this._raw('ambient');
                if (!isNum(v)) return '--';
                const n = Math.round(usT ? v * 9 / 5 + 32 : v);
                return (n > 0 ? '+' : '') + n;
            }
            case 'ambient1': {          // the M5 F90's strip: "+ 17.5" (tenths of a degree in °C, whole degrees in °F, a space after the sign)
                const v = this._raw('ambient');
                if (!isNum(v)) return '--';
                const n = usT ? Math.round(v * 9 / 5 + 32) : Math.round(v * 10) / 10;
                return (n >= 0 ? '+ ' : '- ') + (usT ? String(Math.abs(n)) : Math.abs(n).toFixed(1));
            }
            case 'u:torque': return us ? 'lb-ft' : 'Nm';
            case 'power': {          // kW from the crank torque and rpm; hp in US units or with the Power setting on hp
                const d = this.car.data(), rpm = this._raw('rpm');
                if (!isNum(d.torque) || !isNum(rpm)) return '--';
                const kw = Math.max(0, d.torque) * rpm / 9549;
                return String(Math.round(this._us('power') ? kw * 1.341 : kw));
            }
            case 'hvSoc': { const v = this._raw('hvSoc'); return isNum(v) ? String(Math.round(v)) : '--'; }
            case 'fuelPct': { const v = this._raw('fuel'); return isNum(v) ? String(Math.round(v * 100)) : '--'; }
            case 'ambientN': { const v = this._raw('ambient'); return isNum(v) ? String(Math.round(usT ? v * 9 / 5 + 32 : v)) : '--'; }
            case 'torque': { const v = this._raw('torque'); return fix(isNum(v) ? (us ? v * 0.737562 : v) : v, 0); }
            case 'evmode': { const d = this.car.data(); return isNum(d.rpm) && d.rpm >= 150 ? 'HYBRID' : 'ELECTRIC'; }
            case 'ready': return this._lamp('key') ? 'READY' : '';
            case 'powerKw': { const e = this.config.engine || {}, d = this.car.data(); if (!isNum(d.torque) || !isNum(d.rpm)) return '0'; const kw = Math.max(0, d.torque * d.rpm / 9549); return kw >= 10 ? String(Math.round(kw)) : String(Math.round(kw * 10) / 10); }
            case 'evRange': {          // the electric range: the battery charge of the range when full ("evRangeKm"), km or miles
                const v = this._raw('hvSoc'), full = Number(this.setting('evRangeKm')) || 50;
                return isNum(v) ? fix((v / 100) * full * (us ? 0.621371 : 1), 1) : '--';
            }
            case 'chargeKw': return isNum(this.chargeKw) ? this.chargeKw.toFixed(1) : '--';
            case 'chargeEta': return this.chargeEta ? this.chargeEta : '--';
            case 'evstate': { const d = this.car.data(); return isNum(d.rpm) && d.rpm >= 150 ? 'HYBRID' : isNum(d.speed) && d.speed > 1 ? 'EV' : 'READY'; }
            case 'recup': { const v = this._raw('recup'); return isNum(v) ? String(Math.round(v)) : '--'; }
            case 'torquePct': case 'powerPct': { const v = this._raw(tok); return isNum(v) ? String(Math.min(100, Math.round(v))) : '--'; }
            case 'boostHi': return usP ? '20' : '1.4';
            case 'boostMid': return usP ? '10' : '0.7';
            case 'ampmLc': return this._token('ampm').toLowerCase();
            case 'trip': return e36.tripText(this.tripKm, us);     // the E36 LCD's trip: 000.0 km or miles this drive
            case 'gLat': case 'gLong': { const v = this._raw(tok); return isNum(v) ? Math.abs(v).toFixed(2) : '--'; }
            case 'gSide': case 'gFwd': {
                // the car's left / right (gFlipLat: its sign the other way round); brake on top doesn't change the words
                const v = this._raw(tok === 'gSide' ? 'gLat' : 'gLong');
                if (!isNum(v)) return '--';
                const a = Math.abs(v).toFixed(2);
                if (a === '0.00') return a;
                if (tok === 'gFwd') return a + (v > 0 ? ' ACC' : ' BRK');
                return a + ((v > 0) !== (this.setting('gFlipLat') === true) ? ' L' : ' R');
            }
            case 'gBest': return this.gBest.total > 0 ? this.gBest.total.toFixed(2) : '--';
            case 'gMax': return this._gRange(null).toFixed(1);
            case 'rpm': case 'rpm10': return isNum(this.rpmShown) ? String(this.rpmShown) : (tok === 'rpm' ? '--' : '----');
            case 'gearN': { const d = this.car.data(); if (d.stage === 'P' || d.stage === 'R' || d.stage === 'N') return d.stage; return isNum(d.gear) && d.gear > 0 ? String(d.gear) : (d.stage === 'D' ? 'D' : ''); }      // the gear alone: P R N or the number
            case 'rpmH': return isNum(this.rpmShown) ? String(Math.min(99, Math.round(this.rpmShown / 100))) : '--';       // the revs in hundreds (the Cream theme's dial)
            case 'rpmK': return isNum(this.rpmShown) ? String(Math.min(9, Math.round(this.rpmShown / 1000))) : '-';       // the revs in thousands, whole (the Dewdrop theme)
            case 'revK': return isNum(this.rpmShown) ? (this.rpmShown / 1000).toFixed(1) : '--';       // the revs in thousands, one decimal (the Live Cockpit's 0.0)
            case 'shiftAt': return String(this._shift().rpm);
            case 'lastShift': return this.score.last ? String(this.score.last.rpm) : '--';
            case 'lastGears': { const l = this.score.last; return l && l.from !== '?' ? l.from + ' > ' + l.to : ''; }
            case 'verdict': return this.score.last ? this.score.last.verdict : '';
            case 'shiftPrompt': return this._shift().now ? 'SHIFT' : '';
            case 'coldNote': {
                const sp = this._shift();
                if (!sp.oilCold) return '';
                return sp.cold ? 'COLD · LIMIT ' + sp.rpm : 'OIL COLD · GO EASY';
            }
            case 'gearnum': {
                const d = this.car.data();
                if (d.stage === 'P' || d.stage === 'R' || d.stage === 'N') return d.stage;
                return isNum(d.gear) && d.gear > 0 ? String(d.gear) : (d.gear === 0 ? 'N' : '-');
            }
            case 'stage': {          // the selector letter alone: P R N, or D / S / M by the shifter programme
                const d = this.car.data();
                return d.stage === 'D' || (!d.stage && isNum(d.gear) && d.gear > 0) ? this._program(d) : (d.stage || '-');
            }
            case 'gearInD': {        // the gear number while driving, else nothing (the M "2D")
                const d = this.car.data();
                return (d.stage === 'D' || (!d.stage && isNum(d.gear))) && isNum(d.gear) && d.gear > 0 ? String(d.gear) : '';
            }
            case 'mode': {
                if (!this.driveMode) return '';
                if (this.driveVariant === 'adaptive') return 'ADAPTIVE';
                const base = this.driveMode === 'sport' ? 'SPORT' : this.driveMode === 'eco' ? 'ECO PRO' : 'COMFORT';
                return base + (this.driveVariant === 'plus' ? ' PLUS' : this.driveVariant === 'individual' ? ' INDIVIDUAL' : '');
            }
            // the cruise control (cruise.js), '' while it is off or nothing came from the car: its set speed in the
            // display unit, mode and DDS2 state
            case 'cruiseSet': { const c = this._cruiseNow(); return c ? String(Math.round(us ? c.set / 1.609344 : c.set)) : ''; }
            case 'cruiseWord': {
                const c = this._cruiseNow();
                return !c ? '' : !c.acc ? 'CRUISE' : c.dist ? 'ACC ' + c.dist : 'ACC';
            }
            case 'cruiseUnit': return this._cruiseNow() ? (us ? 'MPH' : 'KM/H') : '';
            case 'cruiseState': { const c = this._cruiseNow(); return c ? c.state : ''; }
            case 'gear': {
                const d = this.car.data();
                if (d.stage === 'P' || d.stage === 'R' || d.stage === 'N') return d.stage;
                const g = isNum(d.gear) && d.gear > 0 ? String(d.gear) : '';
                return d.stage === 'D' ? this._program(d) + g : g;
            }
            case 'time': case 'ampm': {
                const now = this._now();
                const h = now.getHours(), m = now.getMinutes();
                if (tok === 'ampm') return this.setting('clock') === '12h' ? (h < 12 ? 'AM' : 'PM') : '';
                if (this.setting('clock') === '24h') return pad2(h) + ':' + pad2(m);
                return ((h % 12) || 12) + ':' + pad2(m);
            }
            default:
                if (tok.indexOf('spd:') === 0) { const v = SPEED_SCALE[us ? 'us' : 'metric'][Number(tok.slice(4))]; return v === undefined ? '' : String(v); }   // speed scale labels
                if (tok.indexOf('temp:') === 0) { const c = Number(tok.slice(5)); return isNum(c) ? String(usT ? Math.round((c * 9 / 5 + 32) / 10) * 10 : Math.round(c)) : '--'; }   // gauge labels: °F to the 10
                if (tok.indexOf('modePop:') === 0) return this._modePop() >= 0 ? MODE_POP[+tok.slice(8)] || '' : '';
                if (tok.indexOf('setup:') === 0) { const s = this._setup(); return s ? s[tok.slice(6)] || '' : '--'; }
                if (tok.indexOf('signal:') === 0) { const v = this._raw(tok.slice(7)); return isNum(v) ? (Math.round(v * 10) / 10).toString() : '--'; }
                return '{{' + tok + '}}';
        }
    }

    /** The cruise control now (cruise.js), subscribing to it the first time: { active, set (km/h), dist } or null. */
    _cruiseNow() {
        if (!this.cruiseWatched) { this.cruiseWatched = true; this._guard('cruise watch', () => this.cruise.watch()); }
        return this.cruise.now();
    }

    /** The fuel tank's size in litres: the "tankLitres" setting, else config.tankLitres (the car sends litres only). */
    _tankLitres() {
        const s = this.ctx.settings.item('tankLitres') ? this.setting('tankLitres') : null;
        return isNum(s) && s > 0 ? s : (this.config.tankLitres || 65);
    }

    /**
     * Local time. First the car's own clock (cartime.js, AutoTime) when it has answered, since the head unit's Linux
     * clock can be wrong (months off on one car). Otherwise the head unit's clock runs on UTC (issues #6, #8), so the
     * "timeZone" setting wins (minutes from UTC, or a named zone with its own daylight saving: shared/tz.js;
     * TZ_AUTO = the unit's own), then config.utcOffsetMinutes.
     */
    /** A raw value for the full log (diaglog.js), rate-limited there. */
    _diagValue(key, v) { if (this.diag) this._guard('diag value', () => this.diag.value(key, v)); }

    _now() {
        const ct = this.cartime && this.cartime.now();      // the car's own clock wins when it has answered
        if (ct) return { getHours: () => ct.h, getMinutes: () => ct.mi };
        const setting = this.ctx.settings.item('timeZone') ? this.setting('timeZone') : TZ_AUTO;
        const zoned = tz.offset(setting);            // a fixed offset, or a named zone with its daylight saving
        const off = isNum(zoned) ? zoned : this.config.utcOffsetMinutes;
        if (!isNum(off)) return new Date();
        const d = new Date(Date.now() + off * 60000);
        return { getHours: () => d.getUTCHours(), getMinutes: () => d.getUTCMinutes() };
    }

    /** Today's local date { y, m (1..12), d } by the same time zone as the clock (_now). */
    _localDate() {
        const ct = this.cartime && this.cartime.now();
        if (ct && isNum(ct.y)) return { y: ct.y, m: ct.mo, d: ct.d };
        const setting = this.ctx.settings.item('timeZone') ? this.setting('timeZone') : TZ_AUTO;
        const zoned = tz.offset(setting);
        const off = isNum(zoned) ? zoned : this.config.utcOffsetMinutes;
        if (!isNum(off)) { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() }; }
        const n = new Date(Date.now() + off * 60000);
        return { y: n.getUTCFullYear(), m: n.getUTCMonth() + 1, d: n.getUTCDate() };
    }

    /**
     * Where sunrise and sunset are worked out (the Auto theme, Night colours): config.location if a layout author set
     * one, else the middle of the zone the "timeZone" setting names (shared/tz.js), else the middle of the US.
     */
    _sunPlace() {
        const c = this.config.location;
        if (c && isNum(c.lat) && isNum(c.lon)) return [c.lat, c.lon];
        const setting = this.ctx.settings.item('timeZone') ? this.setting('timeZone') : TZ_AUTO;
        const p = tz.place(isNum(setting) && setting !== TZ_AUTO ? setting : this.config.utcOffsetMinutes);
        return p ? [p.lat, p.lon] : [tz.FALLBACK.lat, tz.FALLBACK.lon];
    }

    _resolve(template) { return String(template).replace(/\{\{([a-zA-Z0-9:]+)\}\}/g, (_, t) => this._token(t)); }

    /* ---------------- layers ---------------- */

    // A 'shown' layer event can arrive before its texture leaves our socket.
    // Ignore held resources and the independent loader connection.
    _shownTiming() {
        const b = this.buildTiming;
        if (!b || !b.refs.length) return;
        let wanted = 0, shown = 0;
        b.refs.forEach(r => {
            if (!this._mapVariantVisible(r.mapLive)) return;
            wanted++;
            const s = this.layerStates.get(r.key);
            if (s && s.state === 'shown') shown++;
        });
        const ms = Math.round(mono() - b.start);
        if (b.hold) {
            // Only the renderer can confirm attachment. Do not count a
            // locally queued texture, waiting shader or parked target.
            if (ms >= CURTAIN_MAX_MS) {
                const missing = ['spd','rev','spd_n','rev_n'].filter(id => b[id] === undefined);
                this._panelFailed('M Dials incomplete after ' + ms + ' ms (' + shown + '/' + wanted +
                    ' shown, pending dials ' + (missing.join(',') || 'none') + ')');
                return;
            }
            for (const key of ['spd', 'rev', 'spd_n', 'rev_n']) {
                const w = this.widgets.get(key);
                const st = w && this.layerStates.get(w.ci + ':' + w.ref);
                if (st && st.state === 'shown' && b[key] === undefined) b[key] = ms;
            }
        }
        if (shown && b.first === undefined) b.first = ms;
        if (shown && wanted === shown && !this._uploading()) {
            if (b.hold) {
                if (this._layoutName() !== 'm5' || this.recovering) return;
                const sockets = this.clients.filter(c => c.ready && c.sock).map(c => c.sock);
                sockets.forEach(sock => sock.cork());
                try {
                    b.refs.forEach(r => {
                        const l = r.c.layers.get(r.ref);
                        r.c.set(r.ref, l.kind === 'effect' ? {color_mask:'rgba'} : {opacity:1});
                    });
                } finally { sockets.forEach(sock => sock.uncork()); }
                this.log.info('M Dials shown ms speed/rpm ' + b.spd + '/' + b.rev +
                    ', needles ' + b.spd_n + '/' + b.rev_n + ', reveal sent ' + ms);
            }
            this.log.info('panel ' + this.activeName + ' first shown ' + b.first + ' ms, ' + shown +
                ' shown and local upload drained ' + Math.round(mono() - b.start) + ' ms');
            this.buildTiming = null;
        }
    }

    _uploading() {
        return this.clients.some((c, ci) => {
            if (ci === CURTAIN_CONN || !c.layers.size) return false;
            if (!c.ready || c.blocked) return true;
            for (const pair of c.layers) if (pair[1].whole && !c._held(pair[0])) return true;
            return false;
        });
    }

    panelStarting() {
        return this.target === 'panel' && this._layoutName() !== 'off' &&
            (!this.activeName || this._uploading());
    }

    _rebuild(reason) {
        // Any change of layout invalidates the ownership check. Stay on BMW
        // through this popup instead of opening a hole in the next layout.
        this._clearListCut();
        this.buildAt = mono();
        this.rebuildLog = (this.rebuildLog || []).filter((r) => tnow() - r.t < 600000);
        this.rebuildLog.push({ t: tnow(), why: reason || 'settings / theme change' });
        let later = false;
        this._guard('curtain', () => { later = this._curtainFirst(); });
        if (later) return;                   // the loading screen goes up first, then the rebuild
        this._guard('rebuild', () => this._rebuildInner());
        this._status();
    }

    /**
     * A window for BMW's own pop-ups ("Press brake for drive-ready mode", Check Control): while the cluster's message list
     * (KombiIF statusMenuCCMessage) holds a message, none of the layers on the panel draw over CCM_WINDOW, so the pop-up
     * the KOMBI draws there shows through (cluster-render 0.8.19 cutout). As Zeiger's (z_hud.js, 0.78.0), with james10424's
     * idrive7-custom findings (MIT, facts only): a pop-up's number stays listed exactly while it shows (0 none, 65534 an
     * empty slot, 65535 not available), except CCM_LASTING ones, which stay listed after it: the window closes after
     * CCM_LASTING_MS for those; one that leaves the list and comes back opens it again.
     */
    _ccmWindow(msg) {
        if (this.target !== 'panel') return;
        const ids = [1, 2, 3].map((i) => msg && msg['numberCheckControlMessage' + i]).filter((n) => isNum(n) && n > 0 && n < 65534);
        const was = this.ccmIds || [];
        this.ccmIds = ids;
        const fresh = ids.filter((n) => was.indexOf(n) < 0);
        if (fresh.length) {
            this.ccmFor = fresh;
            clearTimeout(this.ccmT); this.ccmT = null;
            if (fresh.every((n) => CCM_LASTING.indexOf(n) >= 0)) {
                this.ccmT = setTimeout(() => this._guard('check control window', () => this._ccmOpen(false, 'after ' + CCM_LASTING_MS / 1000 + ' s, message ' + fresh.join(', ') + ' stays listed')), CCM_LASTING_MS);
            }
            this._ccmOpen(true, 'message ' + fresh.join(', '));
        } else if (this.ccmOpen && !(this.ccmFor || []).some((n) => ids.indexOf(n) >= 0)) {
            clearTimeout(this.ccmT); this.ccmT = null;
            this._ccmOpen(false);
        }
    }
    // cluster-render 0.9.7 cluster-render.conf (G05 observation), slots.cpp
    // rows_text. These are display contents, never a steering-wheel event.
    _nativeList(text) {
        const shown = /^slot 0x202 status [1-9]\d*:[^\n]*? 0x0*1000351 class \d+ map [12]\b/im.test(String(text));
        if (shown) this.listSeen = mono();
        if (this.listCut && !this._listPanelOwned(text)) return this._yieldList('panel unavailable');
        // The list was visible and is now parked. A transparent area cannot
        // bring it back while BMW is not compositing that content.
        if (this.listCut && !shown && /^slot 0x202 status [1-9]\d*:[^\n]*? 0x0*1000351 class \d+ map 3\b/im.test(text))
            return this._yieldList('list parked');
        if (shown === !!this.listOpen || (!shown && mono() - this.listSeen < 1000)) return;
        this.listOpen = shown;
        this.log.info('BMW media list ' + (shown ? 'shown' : 'gone'));
        if (this.listCut) return this._clearListCut();
        if (shown && this.ctx && this.ctx.spec.id === 'jitters_test' && this.activeName === 'm5') {
            if (this._listPanelOwned(text)) {
                // X3 G01 LCI, including the source header. Check Control owns id 0.
                this.listCut = true;
                this.client.cutout('panel', { x: 1200, y: 80, w: 656, h: 540 }, 1);
                this.log.info('BMW list: requested right window');
                return;
            }
            const state = /^target panel: [^\n]*?\d+x\d+: (\w+)/m.exec(text);
            this.log.info('BMW list: full stock panel (target ' + (state ? state[1] : 'unknown') +
                ', cutout ' + !!this.client.canCut + ')');
        }
        this.restoringList = !shown;
        try { this._rebuild('BMW media list'); } finally { this.restoringList = false; }
    }

    // cutout affects every client. Only request it for a complete panel
    // with the exact set of M Dials layers in this renderer snapshot.
    _listPanelOwned(text) {
        if (!this.client.canCut || this.recovering || this.buildTiming || this.curtain ||
            !/^target panel: slot 0x203 scene 0x[0-9a-f]+ 1920x720: shown\b/im.test(text)) return false;
        const refs = this._layerRefs();
        const counts = new Map();
        refs.forEach(r => counts.set(r.c.app, (counts.get(r.c.app) || 0) + 1));
        const rows = String(text).split('\n').filter(l => /^layer .* on panel,/.test(l));
        return refs.length > 0 && refs.length === rows.length && rows.every(l => {
            const m = /^layer \d+ \w+ of ([\w-]+) on panel,.*: (shown|hidden)\b/.exec(l);
            if (!m || !counts.get(m[1])) return false;
            counts.set(m[1], counts.get(m[1]) - 1);
            return true;
        });
    }

    _clearListCut() {
        if (!this.listCut) return;
        this.listCut = false;
        this.client.cutout('panel', null, 1);
    }

    _yieldList(reason) {
        this.log.info('BMW list: full stock panel (' + reason + ')');
        this._rebuild('BMW media list');
    }

    _stockWindow() {
        return (this.listOpen && !this.listCut) || (this.ccmOpen && !this.client.canCut);
    }

    _cancelCurtain() {
        const cur = this.curtain;
        if (!cur) return;
        this.curtain = null;
        clearTimeout(cur.pending);
        clearTimeout(cur.checkT);
        clearTimeout(cur.dropT);
        if (cur.ref) cur.c.drop(cur.ref);
    }

    // Drop the whole partial layout, including cached textures. A deliberate
    // theme selection can retry. A reconnect alone must not loop on OOM.
    _panelFailed(reason) {
        if (this.target !== 'panel' || this.panelFault || !this.started) return;
        this.buildTiming = null;
        this._clearListCut();
        this.panelFault = reason;
        this.log.warn('Returning to BMW: ' + reason);
        // Closing releases even half-created resources whose refs the
        // renderer refused. Do not send drops against unregistered refs.
        this.clients.forEach((c) => {
            c.close();
            c.layers.clear();
            c.pendingFrames.clear();
            c.layerHosts.clear();
        });
        this._cancelCurtain();
        this.widgets.clear();
        this.sheets = [];
        this.placed = [];
        this.activeName = 'off';
        this.mapLayout = false;
        this._wazeWant();
        setImmediate(() => { if (this.started && !this.restarting) this.clients.forEach((c) => c.connect()); });
        this.atlases.clear();
        if (this.gEnvTex) this.gEnvTex.clear();
        this._status();
    }

    _ccmOpen(open, why) {
        if (open === !!this.ccmOpen) return;
        this.ccmOpen = open;
        const [x, y, w, h] = CCM_WINDOW;
        this.client.cutout('panel', open ? { x, y, w, h } : null);
        if (!this.client.canCut && this.started) this._rebuild('BMW Check Control');
        this.log.info('check control window ' + (open ? 'open' : 'closed') + (why ? ' (' + why + ')' : ''));
    }

    /* ---------------- the loading screen ---------------- */

    /**
     * Another theme is about to show (not the same one again, not BMW's own, not a calibration grid): put the
     * loading screen up and rebuild under it once it covers the panel. True when the rebuild was put off for it.
     */
    _curtainFirst() {
        const cur = this.curtain;
        if (this._layoutName() === 'off' || this.restoringList) { this._cancelCurtain(); return false; }
        // No opaque loader while M Dials can stage transparently over BMW.
        if (this._layoutName() === 'm5' && this.client.renderState) { this._cancelCurtain(); return false; }
        if (cur && cur.pending) return true;                 // already on its way up: the rebuild it runs sees this change too
        if (this.target !== 'panel' || this.setting('loadAnim') === false || !this.client.ready) return false;
        const next = this._layoutName();
        if (!next || next === 'off' || next === this.activeName || CAL_LAYOUTS[next]) return false;
        if (cur && !cur.leaving) { this._curtainWatch(); return false; }     // still up (a quick second change): rebuild under it now
        this._curtainUp();
        if (!this.curtain) return false;
        this.curtain.pending = setTimeout(() => this._guard('curtain rebuild', () => {
            this.curtain.pending = null;
            this._guard('rebuild', () => this._rebuildInner());
            this._status();
            this._curtainWatch();
        }), CURTAIN_IN_MS + 20);
        return true;
    }

    _curtainUp() {
        const old = this.curtain;
        if (old) { clearTimeout(old.dropT); clearTimeout(old.checkT); if (old.ref) old.c.drop(old.ref); }
        // it ends above BMW's strip (as Zeiger's curtain since 1.3.2): covering BMW's gear letter makes the KOMBI draw its black
        // boxes, which then stay
        const c = this._clientAt(CURTAIN_CONN), w = this.size[0], h = Math.min(this.size[1], CURTAIN_H);
        const ref = c.effect({ target: this.target, klass: 'alert', z: 99, x: 0, y: 0, w, h, fs: shaders.loader, time: true });
        this.curtain = { c, ref, at: tnow(), pending: null, built: 0, checkT: null, dropT: null, leaving: false };
        if (!ref) { this.curtain = null; return; }
        c.uniform(ref, 'u_size', [w, h]);
        c.uniform(ref, 'u_c', CURTAIN_COLOR);
        c.uniform(ref, 'u_a', [0]);
        this.curtain.anim = c.animate(ref, { property: 'uniform', name: 'u_a', keys: '0:0 ' + CURTAIN_IN_MS + ':1' });
        this.log.info('loading screen up for "' + this._layoutName() + '"');
    }

    /** Every 100 ms: down once every layer of the new theme shows (stalled: its pixels are still on their way). */
    _curtainWatch() {
        const cur = this.curtain;
        if (!cur) return;
        cur.built = tnow();
        clearTimeout(cur.checkT);
        const check = () => this._guard('curtain check', () => {
            if (this.curtain !== cur || cur.leaving) return;
            const now = tnow(), name = this.activeName || '';
            let ready;
            if (name.indexOf('z_') === 0) ready = now - cur.built >= CURTAIN_ZEIGER_MS;
            else {
                const waiting = this._layerRefs().filter((r) => {
                    const st = this.layerStates.get(r.key);
                    return this._mapVariantVisible(r.mapLive) && (!st || st.state === 'stalled' || (name === 'm5' && st.state !== 'shown'));
                });
                if (waiting.length || this._uploading()) cur.quiet = 0; else if (!cur.quiet) cur.quiet = now;
                ready = !!cur.quiet && now - cur.quiet >= CURTAIN_SETTLE_MS;
            }
            if (!ready && name === 'm5' && now - cur.at >= CURTAIN_MAX_MS) {
                this._panelFailed('M Dials loader timeout');
                return;
            }
            if (ready || now - cur.at >= CURTAIN_MAX_MS) { this._curtainDown(ready ? 'ready' : 'timed out'); return; }
            cur.checkT = setTimeout(check, 100);
        });
        cur.checkT = setTimeout(check, 100);
    }

    _curtainDown(why) {
        const cur = this.curtain;
        if (!cur || cur.leaving) return;
        cur.leaving = true;
        clearTimeout(cur.checkT); clearTimeout(cur.pending);
        if (this.welcomeAt === -1) this.welcomeAt = mono() + CURTAIN_OUT_MS * 0.5;       // the welcome sweep as the theme shows
        cur.c.animate(cur.ref, { anim: cur.anim, property: 'uniform', name: 'u_a', keys: '0:1 ' + CURTAIN_OUT_MS + ':0' });
        cur.dropT = setTimeout(() => this._guard('curtain drop', () => {
            if (this.curtain === cur) this.curtain = null;
            cur.c.drop(cur.ref);
            this.log.info('panel loader drop ' + Math.round(tnow() - cur.at) + ' ms (' + why + ')');
        }), CURTAIN_OUT_MS + 50);
        this.log.info('loading screen down after ' + ((tnow() - cur.at) / 1000).toFixed(1) + ' s (' + why + ')');
    }

    /**
     * A rebuild nobody asked for (an automatic change: night colours, the Waze map coming and going, charging, the hybrid state):
     * while the car moves, at most one every AUTO_REBUILD_GAP_MS, the rest wait (one is kept for when the gap is over). Every
     * rebuild drops and sends every layer again through cluster-render's upload budget, so a flapping trigger while driving would
     * keep the cluster busy; a parked car, and anything the driver does on the page, goes at once.
     */
    _autoRebuild(reason) {
        const d = this.car.data(), now = tnow(), moving = !d.demo && isNum(d.speed) && d.speed > 5;
        const wait = (this.lastAutoRebuild || 0) + AUTO_REBUILD_GAP_MS - now;
        if (!moving || wait <= 0) { clearTimeout(this.autoRebuildT); this.autoRebuildT = null; this.lastAutoRebuild = now; this._rebuild(reason); return; }
        if (this.autoRebuildT) return;
        this.log.info('redraw (' + reason + ') waits ' + Math.ceil(wait / 1000) + ' s while driving');
        this.autoRebuildT = setTimeout(() => { this.autoRebuildT = null; this._guard('auto rebuild', () => this._autoRebuild(/, deferred$/.test(reason) ? reason : reason + ', deferred')); }, Math.min(wait, AUTO_REBUILD_GAP_MS) + 100);
    }

    _rebuildInner() {
        if (!this.client.ready || this.recovering) return; // the 'ready' handler calls us again
        if (!this.screen.regularOn && !this.panelFault && !this._stockWindow() && this._chosenName() !== 'off' && this._vehKeep()) return;
        this.buildTiming = null;
        this._layerRefs().forEach((r) => r.c.drop(r.ref));
        this.placed = [];
        this.widgets.clear();
        this.navShown = false;           // the nav widget shows a turn ("navHide" texts are empty then)
        this.sheets = [];
        this.pixelBytes = 0;
        this.alpinaBaked = false;
        this.layerStates.clear();
        this.stallTimers.forEach((t) => clearTimeout(t)); this.stallTimers.clear();
        this.refused = null;
        clearTimeout(this.statusAskT); this.statusAskT = null;
        this.car.setRedline(this.setting('redline'));
        const name = this._layoutName();
        this.atlases.forEach((a, key) => {
            if (!(a.layoutOnly && name !== this.activeName) && !(a.alpina && this.alpinaLookupRejected)) return;
            a.c.drop(a.ref, a.neverCreated);
            this.atlases.delete(key);
        });
        this.activeName = name;
        // 'visible:false' would report hidden, with no proof of readiness.
        // render_state allows effects to write no colour channels. Images
        // use ordinary zero alpha. Both keep their normal readiness events.
        this.stageDials = name === 'm5' && this.client.renderState === true;
        this.holidayAt = this._holidayNow();     // the light string's holiday (garland.js); the minute timer rebuilds when it changes
        this.mapLayout = false;
        this.mapLive = false;
        this.mapRect = null;
        this.mapShown = this.setting('mapUp');
        // a Zeiger theme ("z_<name>"): its engine draws it (z_engine.js), ours nothing; any other choice turns it off
        const zName = typeof name === 'string' && name.indexOf('z_') === 0 ? name.slice(2) : null;
        this._guard('zeiger', () => this.zeiger.show(zName));
        if (zName) {
            this._wazeWant();
            this.problem = null; this.layoutTheme = null; this.needsBoost = false; this.needsIntake = false; this.needsHv = false; this.needsFuel = false;
            this.log.info('Zeiger theme "' + zName + '": drawn by the Zeiger engine, nothing of ours');
            return;
        }
        if (name === 'off') {
            this._wazeWant();
            this.problem = null; this.layoutTheme = null; this.needsBoost = false; this.needsIntake = false; this.needsHv = false; this.needsFuel = false;
            this.log.info('off: nothing drawn, BMW\'s own ' + (this.target === 'panel' ? 'cluster' : 'HUD') + ' shows');
            return;
        }
        let layout;
        try { layout = this.layouts.load(name); } catch (e) {
            this.problem = e.message;
            this.log.warn('layout "' + name + '" unusable (' + e.message + '); showing nothing');
            this._wazeWant();
            return;
        }
        this.problem = null;
        this.mapLayout = layout.widgets.some((w) => w.holeWhen === 'mapUp');
        this.mapRect = this.mapLayout ? this._mapHostRect(layout) : null;
        this.chargeLayout = layout.widgets.some((w) => typeof w.toggle === 'string' && /centre/.test(w.toggle));      // a charging view in the middle
        // A static toggle on mapUp still needs a rebuild; boolean mapLive variants stay on their own sheets or layers.
        this.mapLive = layout.mapLive === true && !layout.widgets.some((w) => typeof w.toggle === 'string' && w.toggle.indexOf('mapUp') >= 0);
        this._wazeWant();
        this.layoutSlots = layout.slots || [];
        this.layoutTheme = layout.theme && THEMES[layout.theme] ? layout.theme : null;
        this.themeName = this._themeName();
        this.theme = THEMES[this.themeName] || THEMES.classic;
        this.hudHoliday = this._hudHoliday();      // the HUD's holiday colours (hud_holiday.js), null for none
        if (this.hudHoliday) this.theme = hudHoliday.theme(this.theme, this.hudHoliday);
        this.nightOn = this._nightDim() && !this.theme.nightKeep;      // "nightKeep": a theme that keeps its colours after sunset (M Dials)
        // a theme's "night": with "nightOnly" (E36) its own night roles replace it as a whole (aidac/apps); else its whites and greys
        // dim and its night roles replace those (Cream's backlit numerals)
        if (this.nightOn) { if (this.theme.night && this.theme.nightOnly) this.theme = nightTheme(this.theme, NIGHT_DIM); else { this.theme = dimTheme(this.theme, NIGHT_DIM); if (this.theme.night) Object.assign(this.theme, this.theme.night); } }
        this._welcomeStart(layout);
        this.log.info('layout "' + layout.name + '", theme ' + this.theme.name + (this.layoutTheme ? '' : ' (' + this.setting('hudTheme') + ')'));
        // full screen (Nov 14 2026): the layout's strip widgets (design/genlib.py full_screen) cover BMW's strip except a
        // window over its gear letter, and the theme's own strip row ("stripRow" l / r) shows the clock, range and outside
        // temperature. With the gear letter uncovered BMW draws no black box on our X3 (car test of 0.17.6), but M cars and
        // the G22 still get two (issues #11, #1): "Leave BMW's bottom strip clear" (keepStrip, off by default) leaves the
        // strip widgets out, so the theme ends with its backdrop at y 660 and BMW's own strip shows under it, nothing
        // squeezed (the 0.17.x switch scaled the theme and uncovered BMW's dials; its key stripClear is not reused).
        // Copies, since the strip row's connection is set below.
        // JittersCluster: a widget's own "keepStrip" { x, y, w, h, dial, ... } replaces those fields while the switch is on, for
        // the KurdBimmer themes that drew past y 660 (Cream's dials and LCD, the full-height backdrops of Cream and Radar)
        const keepStrip = this.setting('keepStrip') === true;
        const shown = layout.widgets.filter((w) => !(w.toggle && !this._toggleOn(w.toggle)) && !(w.themes && w.themes.indexOf(this.themeName) < 0)
            && !(keepStrip && w.stripRow))
            .map((w) => (keepStrip && w.keepStrip ? Object.assign({}, w, w.keepStrip) : w))
            .map((w) => (w.stripRow ? Object.assign({}, w) : w));
        if (this._cameraOn()) {
            // "Leave room for the driver camera": nothing sits in front of it. Texts, icons and badges there are dropped, and a black cover over the camera's box hides
            // what a shader layer draws there (on the connection with the fewest layers; skipped when none has room)
            const C = visible.CAMERA, hit = (w) => w.x < C[2] && w.x + w.w > C[0] && w.y < C[3] && w.y + w.h > C[1];
            let effects = false;
            for (let i = shown.length - 1; i >= 0; i--) {
                const w = shown[i];
                if (typeof w.x !== 'number' || w.id === 'bg' || !hit(w)) continue;
                if (IMAGE_TYPES[w.type] && w.type !== 'nav') shown.splice(i, 1); else if (w.w * w.h < 1920 * 600) effects = true; else if (w.type !== 'fill') effects = true;
            }
            if (effects) {
                const per = [0, 0, 0, 0];
                shown.forEach((w) => { per[Math.min(3, w.conn || 0)]++; });
                const ci = per.indexOf(Math.min.apply(null, per));
                if (per[ci] < LAYER_BUDGET - 1) shown.push({ id: 'camera_cover', type: 'fill', class: 'content', z: 9, x: C[0], y: C[1], w: C[2] - C[0], h: C[3] - C[1], color: 'bg', conn: ci });
            }
        }
        this.shown = shown;              // for a scale to find its rev bar (driver camera wings)
        this._setNeeds(shown);
        // plan the layers first (a sheet's size is only known once every member is placed), then make them
        // in that order: within a class and z, cluster-render puts the newer layer on top. Small sheets
        // first; a bigger limit only when the layer budget needs it (see the header).
        const area = this.size[0] * this.size[1];
        const over = (p) => this._connCounts(p).some((k) => k > LAYER_BUDGET);
        // a layout's "packWaste" (the Nov 7 2026 themes): a widget joins a sheet only while the sheet's box stays within
        // that many times its members' own area, so far-apart readouts don't share one mostly empty sheet (pixel
        // memory); relaxed along with the size limit when the layer budget needs it. Without it: the size limit only.
        let waste = isNum(layout.packWaste) ? layout.packWaste : DEFAULT_WASTE;
        // the strip row goes on the connection where it costs the fewest pixels without going over the layer budget
        const row = shown.filter((w) => w.stripRow);
        if (row.length) {
            let best = null;
            for (let ci = 0; ci < MAX_CONN; ci++) {
                row.forEach((w) => { w.conn = ci; });
                const p = this._plan(shown, Math.floor(area / SHEET_AREA_FRAC), waste);
                if (over(p)) continue;
                const px = p.reduce((a, e) => a + (e.kind === 'sheet' ? e.w * e.h : 0), 0), conns = this._connCounts(p).length;
                if (!best || px < best.px || (px === best.px && conns < best.conns)) best = { ci, px, conns };
            }
            if (!best) {
                // the layout alone is already over at the first size limit: the least used connection (a new one if one is left)
                const base = this._connCounts(this._plan(shown.filter((w) => !w.stripRow), Math.floor(area / SHEET_AREA_FRAC), waste));
                let ci = base.length < MAX_CONN ? base.length : 0;
                base.forEach((k, i) => { if (k < (ci < base.length ? base[ci] : 0)) ci = i; });
                best = { ci };
            }
            row.forEach((w) => { w.conn = best.ci; });
        }
        // the holiday light string (garland.js): its own image layers on a connection with room for them
        const gk = this._garlandHoliday(name, shown);
        if (gk) {
            // an empty model badge (Badge tab "none") is not in the string's way
            const noBadge = !this._token('badge');
            const gs = Garland.place(this.target, shown.filter((w) => !(noBadge && w.type === 'text' && w.text === '{{badge}}')), { camera: this._cameraOn(), colors: hudHoliday.garland(gk, this.target, this.nightOn),
                cost: (l) => ({ counts: this._connCounts(this._plan(l, Math.floor(area / SHEET_AREA_FRAC), waste)) }) });
            gs.forEach((g) => shown.push(g));
            this.log.info('holiday lights (' + gk + '): ' + (gs.length ? gs.length + ' stretch' + (gs.length > 1 ? 'es' : '') + ', ' +
                gs.reduce((a, g) => a + g.g.bulbs.length, 0) + ' bulbs (' + gs.map((g) => g.w + 'x' + g.h + ' at ' + g.x + ',' + g.y + ' scale ' + g.g.s).join(', ') + ')' +
                ', connection ' + ((gs[0].conn || 0) + 1) : 'no room'));
        }
        // the demo show's DEMO tag (demo_script.js), after the light string (an empty tag must not take its place), at a free spot that costs the fewest layers and pixels. It is in every
        // layout (drawn empty until the show plays), so pressing Play changes one small image and rebuilds nothing;
        // the calibration layouts only get it while the show plays (there it would cost a layer)
        if (this.demo && (this.demo.playing() || !CAL_LAYOUTS[name])) {
            const tag = DemoShow.tagWidget(this.target, shown, (l) => { const p = this._plan(l, Math.floor(area / SHEET_AREA_FRAC), waste); return { over: over(p), layers: p.length, px: p.reduce((a, e) => a + (e.kind === 'sheet' ? e.w * e.h : 0), 0) }; });
            if (tag) shown.push(tag);
        }
        // sheets start small and tight; only a connection over the layer budget is relaxed (its limits doubled), the others keep theirs
        const px0 = Math.floor(area / SHEET_AREA_FRAC);
        const mx = { conns: [], def: px0 }, wx = { conns: [], def: waste };
        let plan = this._plan(shown, mx, wx);
        for (let guard = 0; guard < 16; guard++) {
            const counts = this._connCounts(plan), bad = [];
            counts.forEach((k, ci) => {
                const m = isNum(mx.conns[ci]) ? mx.conns[ci] : mx.def, w2 = isNum(wx.conns[ci]) ? wx.conns[ci] : wx.def;
                if (k > LAYER_BUDGET && (m !== Infinity || w2 !== Infinity)) bad.push([ci, m, w2]);
            });
            if (!bad.length) break;
            bad.forEach(([ci, m, w2]) => {
                mx.conns[ci] = m * 2 >= area ? Infinity : m * 2;
                wx.conns[ci] = w2 * 2 > 64 ? Infinity : w2 * 2;
            });
            plan = this._plan(shown, mx, wx);
        }
        // M Dials has widely separated labels. Try a tighter packing only
        // after placement. Retain the same widgets, levels and gear exclusion.
        if (name === 'm5' && keepStrip) {
            const tight = this._plan(shown, mx, wx, true);
            const pixels = p => p.reduce((n, e) => n + (e.kind === 'sheet' ? e.w * e.h : 0), 0);
            if (!over(tight) && tight.length <= 27 && pixels(tight) < pixels(plan)) plan = tight;
        }
        const maxPx = mx.conns.some((v) => v === Infinity) ? Infinity : Math.max(px0, ...mx.conns.filter(isNum));
        let effects = 0, own = 0, textLayers = 0, sheets = 0, bytes = 0, px = 0;
        const dims = [];
        plan.forEach((e) => {
            if (e.kind === 'sheet') { sheets++; dims.push(e.w + 'x' + e.h); bytes += e.w * e.h * 4; px += e.w * e.h * 8; this._guard('sheet ' + e.members[0].id, () => this._createSheet(e)); }
            else {
                this._guard('widget ' + e.w.id, () => this._create(e.w, null));
                const widget = this.widgets.get(e.w.id);
                if (!widget) return;
                if (widget.nativeText) textLayers++;
                else if (IMAGE_TYPES[e.w.type]) { own++; px += e.w.w * e.w.h * 8; }
                else effects++;
            }
        });
        if (name === 'alpina') {
            const gauges = shown.filter((w) => w.type === 'aview');
            this.alpinaBaked = gauges.length > 0 && gauges.every((w) => {
                const x = this.widgets.get(w.id);
                return x && x.alpinaLookup;
            });
        }
        if (this._offset().x || this._offset().y || this._scale() !== 1) this._place();
        const atlasBytes = this._atlasBytes();
        px += atlasBytes;
        this.pixelBytes = px;
        const refs = this._layerRefs();
        if (this.stageDials) {
            const bound = (id, sampler) => {
                const x = this.widgets.get(id), l = x && x.c.layers.get(x.ref);
                return l && l.binds['0:' + sampler];
            };
            if (refs.length !== plan.length || !bound('spd','u_art') || !bound('rev','u_art') ||
                    !bound('spd_n','u_ntex') || !bound('rev_n','u_ntex')) {
                this._panelFailed('incomplete M Dials resources');
                return;
            }
        }
        this.buildTiming = { start: this.buildAt || mono(), refs, hold: this.stageDials };
        this.log.info('panel build ' + name + ' registered after ' + Math.round(mono() - this.buildAt) + ' ms');
        const n = this._layerRefs().length, counts = this._connCounts(plan);
        this.log.info('layout "' + layout.name + '": ' + shown.length + ' widgets, ' + this._layerCount(n) + ' (' + effects + ' effects, ' +
            sheets + ' image sheets' + (dims.length ? ' [' + dims.join(' ') + ']' : '') + (own ? ', ' + own + ' own image layers' : '') +
            (textLayers ? ', ' + textLayers + ' native text layers' : '') + ')' +
            (counts.length > 1 ? ' on ' + counts.length + ' connections (' + counts.join(' + ') + ')' : '') + ', sheet limit ' +
            (maxPx === Infinity ? 'unlimited' : maxPx + ' px') + ', whole-sheet writes ' + bytes + ' bytes, pixel memory ' + mib(px) + ' of 16 MiB' +
            (atlasBytes ? ' (' + this.atlases.size + ' glyph atlas' + (this.atlases.size > 1 ? 'es' : '') + ' ' + mib(atlasBytes) + ')' : ''));
        counts.forEach((k, ci) => {
            if (k > LAYER_BUDGET) this.log.warn('layout "' + layout.name + '" needs ' + k + ' layers on connection ' + (ci + 1) + ', cluster-render draws at most ' + LAYER_BUDGET + ' per connection');
        });
        if (px > PIXEL_BYTES) this.log.warn('layout "' + layout.name + '" needs ' + mib(px) + ' of pixel memory; cluster-render has 16 MiB for every app together (each image counts twice)');
        this.statusAskT = setTimeout(() => { this.statusAskT = null; this._guard('status request', () => this.client.status()); }, STATUS_ASK_MS);
    }

    /**
     * The layers of a layout, in the order to make them: { kind: 'layer', w } for an effect or an "own"
     * image widget, { kind: 'sheet', klass, z, x, y, w, h, members } for a packed image layer. Widgets are
     * taken in file order; an image widget joins the first sheet of its (class, z) group that was opened
     * after every earlier entry of that group its rect intersects (so what overlaps it stays under it, as
     * file order says) and whose union box with it stays within maxPx pixels, else a new sheet is opened
     * at the end.
     */
    _plan(widgets, maxPx0, waste0, compact) {
        const free = this._freeImages(widgets);
        if (!free.size) return this._planSeq(widgets, maxPx0, waste0);
        const plan = this._planSeq(widgets.filter((w) => !free.has(w)), maxPx0, waste0);
        const spare = [];
        for (let ci = 0; ci < MAX_CONN; ci++) spare[ci] = LAYER_BUDGET;
        plan.forEach((e) => { spare[e.conn]--; });
        const room = spare.reduce((a, k) => a + Math.max(0, k), 0);
        if (room < 1) return this._planSeq(widgets, maxPx0, waste0);
        this._packFree(plan, widgets.filter((w) => free.has(w)), free, spare, room, compact);
        return plan;
    }

    /**
     * The image widgets that can be packed freely (a Map widget -> level), and the rest: not a strip row, "own", nav or
     * garland, and overlapping no other layer of their (class, z) but image widgets of the same kind. Within a (class, z)
     * an image widget's level is one above the deepest earlier image widget its rect overlaps (0 when none): two widgets of
     * one level never overlap, so any of them can share a sheet, and sheets are made level by level, so what overlaps stays
     * under or over as the file says. Layers on every connection are ordered by z alike, so the connection doesn't matter.
     */
    _freeImages(widgets) {
        const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        const packable = (w) => IMAGE_TYPES[w.type] && w.own !== true && w.type !== 'nav' && w.type !== 'garland' && !w.stripRow;
        const groups = new Map();
        widgets.forEach((w) => {
            const k = (w.class || 'content') + '|' + (w.z || 0);
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(w);
        });
        const level = new Map();
        groups.forEach((list) => {
            list.forEach((w, i) => {
                if (!packable(w)) return;
                // overlapping a layer that is no packable image widget (an effect, a strip row ...): not packed
                if (list.some((o) => o !== w && !packable(o) && hit(o, w))) return;
                let lv = 0;
                for (let j = 0; j < i; j++) {
                    const o = list[j];
                    if (packable(o) && level.has(o) && hit(o, w)) lv = Math.max(lv, level.get(o) + 1);
                }
                level.set(w, lv);
            });
            // a widget overlapping one that isn't packed is not packed either (until nothing changes)
            for (let again = true; again;) {
                again = false;
                list.forEach((w) => {
                    if (level.has(w) && list.some((o) => o !== w && !level.has(o) && hit(o, w))) { level.delete(w); again = true; }
                });
            }
        });
        return level;
    }

    /**
     * Packs the free image widgets (see _freeImages) into as few pixels as the spare layer slots allow: every widget
     * starts as a sheet of its own, and the pair whose joint box costs the least extra area is joined, until the
     * sheets fit the spare slots and no join costs less than PACK_JOIN_PX. A box never reaches over BMW's gear window
     * (the panel's bottom strip). Each sheet then goes on the connection with the most room left.
     */
    _packFree(plan, widgets, level, spare, room, compact) {
        const gw = this.target === 'panel' ? GEAR_WIN : null;
        const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        const groups = new Map();
        widgets.forEach((w) => {
            const k = (w.class || 'content') + '|' + (w.z || 0) + '|' + level.get(w) + '|' + w.mapLive;
            if (!groups.has(k)) groups.set(k, { klass: w.class || 'content', z: w.z || 0, level: level.get(w), list: [] });
            groups.get(k).list.push(w);
        });
        const sheets = [];
        groups.forEach((g) => {
            // Upper levels tie all the sheets they overlap to a single
            // connection. Keep their bounds tighter to avoid >8 layers.
            const joinPx = compact ? (g.level ? 20000 : 27000) : PACK_JOIN_PX;
            let cl = g.list.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, members: [w] }));
            for (;;) {
                let best = null;
                for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) {
                    const a = cl[i], b = cl[j], x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
                    const u = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
                    if (gw && hit(u, gw)) continue;
                    const extra = u.w * u.h - a.w * a.h - b.w * b.h;
                    if (!best || extra < best.extra) best = { i, j, u, extra };
                }
                if (!best) break;
                const total = plan.length + sheets.length + cl.length + (groups.size - 1);   // layers if nothing more is joined (a lower bound: later groups count one each)
                if (best.extra > joinPx && (compact || total <= PACK_SOFT_LAYERS || best.extra > PACK_FORCE_PX) && total - 1 <= plan.length + room) break;
                const a = cl[best.i], b = cl[best.j];
                const m = Object.assign({}, best.u, { members: a.members.concat(b.members).sort((p, q) => widgets.indexOf(p) - widgets.indexOf(q)) });
                cl = cl.filter((_, k) => k !== best.i && k !== best.j).concat([m]);
            }
            cl.forEach((c) => sheets.push(Object.assign(c, { kind: 'sheet', klass: g.klass, z: g.z, level: g.level })));
        });
        // Sheets that stack on each other (a member of one overlaps a member of another) go on ONE connection: they are made in level
        // order, and within a class and z the newer layer is on top only for layers of one connection (the order two connections'
        // messages arrive in is not ours to rely on). Each such group, biggest first, goes where there is the most room.
        const hit2 = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        const parent = sheets.map((_, i) => i);
        const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
        for (let i = 0; i < sheets.length; i++) for (let j = i + 1; j < sheets.length; j++) {
            if (sheets[i].klass === sheets[j].klass && sheets[i].z === sheets[j].z && sheets[i].members.some((a) => sheets[j].members.some((b) => hit2(a, b)))) parent[find(i)] = find(j);
        }
        const groups2 = new Map();
        sheets.forEach((sh, i) => { const r = find(i); if (!groups2.has(r)) groups2.set(r, []); groups2.get(r).push(sh); });
        const conns = new Map();
        Array.from(groups2.values()).sort((a, b) => b.reduce((n, x) => n + x.w * x.h, 0) - a.reduce((n, x) => n + x.w * x.h, 0)).forEach((grp) => {
            let ci = 0;
            for (let k = 1; k < MAX_CONN; k++) if (spare[k] > spare[ci]) ci = k;
            spare[ci] -= grp.length;
            grp.forEach((sh) => conns.set(sh, ci));
        });
        sheets.forEach((sh, i) => { sh.seq = i; });
        sheets.sort((a, b) => a.level - b.level || a.seq - b.seq);       // (Node 8's sort isn't stable)
        sheets.forEach((sh) => {
            const ci = conns.get(sh);
            plan.push(Object.assign(sh, { conn: ci, ref: 0, c: null, ci, buf: null }));
        });
    }

    _planSeq(widgets, maxPx0, waste0) {
        // maxPx / waste: one number for every connection, or { conns: [per connection], def } (a connection that is over the
        // layer budget is relaxed alone, so the others keep their small sheets)
        const lim = (v, conn) => (v && typeof v === 'object' ? (isNum(v.conns[conn]) ? v.conns[conn] : v.def) : v);
        const plan = [];
        const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        const union = (s, w) => {
            const x = Math.min(s.x, w.x), y = Math.min(s.y, w.y);
            return { x, y, w: Math.max(s.x + s.w, w.x + w.w) - x, h: Math.max(s.y + s.h, w.y + w.h) - y };
        };
        widgets.forEach((w) => {
            const klass = w.class || 'content', z = w.z || 0, conn = this._connOf(w);
            if (!IMAGE_TYPES[w.type] || w.own === true || w.type === 'nav') { plan.push({ kind: 'layer', w, klass, z, conn }); return; }
            const maxPx = lim(maxPx0, conn);
            let waste = lim(waste0, conn);
            if (!isNum(waste)) waste = Infinity;
            let after = -1;
            plan.forEach((e, i) => {
                if (e.klass !== klass || e.z !== z || e.conn !== conn) return;
                if (e.kind === 'layer' ? hit(e.w, w) : e.members.some((m) => hit(m, w))) after = i;
            });
            let sheet = null, box = null;
            for (let i = after + 1; i < plan.length && !sheet; i++) {
                const s = plan[i];
                if (s.kind !== 'sheet' || s.klass !== klass || s.z !== z || s.conn !== conn) continue;
                if (s.members[0].mapLive !== w.mapLive) continue;
                const u = union(s, w);
                const own = s.members.reduce((a, m) => a + m.w * m.h, 0) + w.w * w.h;
                // the strip row: one sheet a side of BMW's gear window, never shared with the rest (a sheet's box must not
                // reach over the window: car test Nov 14 2026, BMW blacks out its gear slot while its strip is covered)
                if (!s.members.every((m) => (m.stripRow || '') === (w.stripRow || ''))) continue;
                if (u.w * u.h <= maxPx && (u.w * u.h <= waste * own || w.stripRow)) { sheet = s; box = u; }
            }
            if (!sheet) { sheet = { kind: 'sheet', klass, z, conn, x: w.x, y: w.y, w: w.w, h: w.h, members: [], ref: 0, c: null, ci: conn, buf: null }; plan.push(sheet); }
            else { sheet.x = box.x; sheet.y = box.y; sheet.w = box.w; sheet.h = box.h; }
            sheet.members.push(w);
        });
        return plan;
    }

    /** One image layer for a sheet: every member painted into a local buffer, then sent whole once. */
    _createSheet(s) {
        const c = this._clientAt(s.conn);
        const ref = c.image({ target: this.target, klass: s.klass, z: s.z, x: s.x, y: s.y, w: s.w, h: s.h, iw: s.w, ih: s.h,
            visible: this._mapVariantVisible(s.members[0].mapLive), opacity: this.stageDials ? 0 : 1 });
        if (!ref) { this.log.warn('sheet ' + s.klass + '/' + s.z + ' at ' + s.x + ',' + s.y + ' ' + s.w + 'x' + s.h + ': layer refused'); return; }
        s.ref = ref; s.c = c; s.ci = s.conn;
        this.placed.push({ c, ref, x: s.x, y: s.y, w: s.w, h: s.h });
        s.buf = Buffer.alloc(s.w * s.h * 4, 0);
        this.sheets.push(s);
        s.members.forEach((w) => this._guard('widget ' + w.id, () => this._create(w, s)));
        const buf = s.buf;
        s.buf = null;                    // from here on _blit sends dirty rects
        c.pixels(ref, null, buf);
    }

    /**
     * Every pixel painter goes through here: the widget's pixels (rects in the widget's own px, or null for
     * the whole widget) to its own layer, or into its sheet: the local buffer while the sheet is being
     * filled on create, else dirty rects translated by the sheet's offset.
     */
    _blit(x, rects, buf) {
        const w = x.w, s = x.sheet;
        if (!s) { x.c.pixels(x.ref, rects, buf); return; }
        const rs = rects && rects.length ? rects : [{ x: 0, y: 0, w: w.w, h: w.h }];
        const dx = w.x - s.x, dy = w.y - s.y;
        const moved = rs.map((r) => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h }));
        if (!s.buf) { s.c.pixels(s.ref, moved, buf); return; }
        let off = 0;
        moved.forEach((r) => {
            for (let y = 0; y < r.h; y++) {
                buf.copy(s.buf, ((r.y + y) * s.w + r.x) * 4, off, off + r.w * 4);
                off += r.w * 4;
            }
        });
    }

    /**
     * A whole repaint of an image widget: the first time (or while its sheet is being filled) the whole widget
     * goes up; after that only the one rectangle around the pixels that changed, or nothing at all.
     */
    /** A text widget's flat raster made ready to send: swollen by "grow" (a new buffer), then turned by "angle" (clockwise about the box's centre, a number on a dial). */
    _textFinish(w, buf, grow) {
        const b = grow !== 1 ? textRaster.scale(buf, w.w, w.h, grow) : buf;
        return w.angle ? textRaster.rotate(b, w.w, w.h, w.angle) : b;
    }

    _blitDiff(x, buf) {
        const w = x.w, was = x.px;
        x.px = buf;
        if (!was || (x.sheet && x.sheet.buf)) { this._blit(x, null, buf); return; }
        const c = changes(was, buf, w.w, w.h);
        if (c) this._blit(x, [c.rect], c.px);
    }

    /** "key" is on while that bool setting is on; "!key" while it is off; "a&b" while both are. */
    _toggleOn(t) {
        if (t.indexOf('&') >= 0) return t.split('&').every((part) => this._toggleOn(part));
        const not = t.charAt(0) === '!';
        const k = not ? t.slice(1) : t, eq = k.indexOf('=');
        const on = eq > 0 ? k.slice(eq + 1).split('|').indexOf(String(this.setting(k.slice(0, eq)))) >= 0 : this.setting(k) !== false;
        return not ? !on : on;
    }

    /** An icon's colour: its own "color", or the tyre band when the widget names a corner ("grade": "tyre"). */
    _iconColor(w) {
        if (w.grade === 'tyre' && w.corner) return tyreGrade.rgba(tyreGrade.of(this, w.corner));
        return color(this.theme, w.color || 'fg');
    }

    _paintIcon(x) {
        const w = x.w;
        x.blit = this._iconColor(w);
        this._blit(x, null, paintIcon(w.icon, w.w, w.h, x.blit));
    }

    /** A bitmap from hud/sprites (the car, the wheel), tinted with the widget's colour when it is a mask. */
    _paintSprite(x) {
        const w = x.w;
        x.blit = this._iconColor(w);
        // "showWhen" (as a text's: "!engineOff" for M Dials' road): blank while it doesn't hold
        x.shown = this._shownNow(w);
        const buf = x.shown ? sprites.paint(w.name, w.w, w.h, x.blit) : Buffer.alloc(w.w * w.h * 4);
        if (!buf) { this.log.warn('widget "' + w.id + '": no sprite "' + w.name + '"'); return; }
        this._blit(x, null, buf);
    }

    /** A widget: on its own layer (sheet null: an effect, or an image widget with "own": true), or a member of a sheet. */
    _create(w, sheet) {
        let ref, c, nativeText = false, alpinaLookup = null;
        if (sheet) { ref = sheet.ref; c = sheet.c; }
        else {
            c = this._clientAt(this._connOf(w));
            const base = { target: this.target, klass: w.class || 'content', z: w.z || 0, x: w.x, y: w.y, w: w.w, h: w.h };
            // "rotate" (degrees clockwise about the box's centre; an "own" layer): the M Dials' upright km/h and 1/min x 1000
            if (isNum(w.rotate) && w.rotate) base.rotate = w.rotate;
            if (!this._mapVariantVisible(w.mapLive)) base.visible = false;
            if (this.stageDials) {
                if (IMAGE_TYPES[w.type]) base.opacity = 0;
                else base.color_mask = 'none';
            }
            if (w.nativeDigits && c.texts && !this.stageDials) {
                ref = this._createDigits(w, c, base);
                nativeText = !!ref;
            }
            if (w.type === 'aview') {
                alpinaLookup = this._alpinaLookup(w, this._connOf(w));
                if (alpinaLookup) ref = c.effect(Object.assign({ fs: '#define ALPINA_LOOKUP\n' + shaders.aview }, base));
                if (!ref) alpinaLookup = null;
            }
            if (!ref && IMAGE_TYPES[w.type]) ref = c.image(Object.assign({ iw: w.w, ih: w.h }, w.type === 'nav' ? this._navImage(w) : null, base));
            // the E36's needles read the renderer's clock (u_time): they are sent as paths in it
            else if (!ref) ref = c.effect(Object.assign({ fs: w.type === 'swatch' ? calibration.SWATCH : w.type === 'adial' && w.art ? shaders.m5dial : w.type === 'adial' && w.needleOnly ? shaders.m5needle : shaders[w.type] }, w.type === 'e36needles' || (w.type === 'adial' && w.path) ? { time: true } : null, base));
            if (!ref) { this.log.warn('widget "' + w.id + '": layer refused'); return; }
            this.placed.push({ c, ref, x: w.x, y: w.y, w: w.w, h: w.h });
        }
        const x = { w, ref, c, ci: sheet ? sheet.ci : this._connOf(w), sheet: sheet || null, last: null, lastPaint: 0, px: null, nativeText };
        this.widgets.set(w.id, x);
        const t = this.theme;
        if (w.type === 'atext') {
            const a = this._atlas(w.font, x.ci);
            x.atlas = a;
            x.cells = Math.max(1, Math.min(32, isNum(w.cells) ? Math.floor(w.cells) : Math.floor(w.w / a.cellW)));
            c.bind(ref, 'u_font', a.ref);
            c.uniform(ref, 'u_cells', [x.cells]);
            c.uniform(ref, 'u_grid', [a.cols, a.rows]);
            c.uniform(ref, 'u_color', rgba(color(t, w.color || 'fg')));
            c.uniform(ref, 'u_text', this._atlasCodes(x, ''), { type: 'vec4' });
            if (w.w !== x.cells * a.cellW || w.h !== a.cellH) {
                this.log.info('widget "' + w.id + '": ' + x.cells + ' cells of ' + (w.w / x.cells).toFixed(1) + 'x' + w.h +
                    ' px; the glyphs keep their shape at w ' + x.cells * a.cellW + ', h ' + a.cellH);
            }
        } else if (w.type === 'gridlabels') this._paintGridLabels(x);
        else if (w.type === 'nav') this._navCreate(x);
        else if (w.type === 'garland') { x.tw = new Garland.Twinkle(w); this._blit(x, null, Garland.paint(w, x.tw.lvl, null)); }
        else if (w.type === 'icon') this._paintIcon(x);
        else if (w.type === 'sprite') this._paintSprite(x);
        else if (w.type === 'sdash') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_geo', w.geo);
            c.uniform(ref, 'u_k', w.k);
            c.uniform(ref, 'u_w', [w.band]);
            c.uniform(ref, 'u_inner', [w.inner || w.band + 18]);
            c.uniform(ref, 'u_scale', w.scale || [w.geo[2], w.geo[0]]);
            c.uniform(ref, 'u_ticks', w.ticks);
            const [redFrom, orange] = this._redMarks(w.rpmMax || 8000);
            c.uniform(ref, 'u_redFrom', [redFrom]);
            c.uniform(ref, 'u_orange', [orange]);
            c.uniform(ref, 'u_fuelSeg', w.fuelSeg);
            c.uniform(ref, 'u_oilSeg', w.oilSeg);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeR', [this._holeRadius(w)]);
            c.uniform(ref, 'u_strip', w.strip);
            c.uniform(ref, 'u_topEnd', [w.topEnd]);
            c.uniform(ref, 'u_road', w.road ? [w.road[0], w.road[1], 0, 1] : [0, 1, 0, 0]);
        } else if (w.type === 'mview') {
            // the left scale's line: the points where its pieces meet (layer px), each piece straight or an arc ("arcs":
            // [centre x, y, radius, sweep radians], radius 0 = straight), and the arc length at each point (the shader
            // mirrors it for the right)
            const path = w.path.slice(0, 16), pts = [], arc = [], cum = [];
            let acc = 0;
            path.forEach((pt, i) => {
                if (i) {
                    const g = (w.arcs || [])[i - 1];
                    acc += g && g[2] ? Math.abs(g[2] * g[3]) : Math.hypot(pt[0] - path[i - 1][0], pt[1] - path[i - 1][1]);
                }
                const g = (w.arcs || [])[i];
                pts.push(pt[0] - w.x, pt[1] - w.y); cum.push(acc);
                arc.push(g && g[2] ? g[0] - w.x : 0, g && g[2] ? g[1] - w.y : 0, g && g[2] ? g[2] : 0, g && g[2] ? g[3] : 0);
            });
            while (pts.length < 32) pts.push(0);
            while (arc.length < 64) arc.push(0);
            while (cum.length < 16) cum.push(0);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_path', pts, { type: 'vec2' });
            c.uniform(ref, 'u_arc', arc, { type: 'vec4' });
            c.uniform(ref, 'u_cum', cum, { type: 'float' });
            c.uniform(ref, 'u_n', [path.length]);
            c.uniform(ref, 'u_scale', [w.scale[0], w.scale[1], 0, acc]);
            const us = this.setting('units') === 'us';
            c.uniform(ref, 'u_ticks', us ? [10, 2, 8, 2] : [11, 3, 8, 2]);   // a mark every 10 mph / 10 km/h; every 500 rpm
            const [redFrom, orange] = this._redMarks(MVIEW_RPM);
            c.uniform(ref, 'u_redFrom', [redFrom]);
            c.uniform(ref, 'u_orange', [orange]);
            c.uniform(ref, 'u_dial', [w.dial[0] - w.x, w.dial[1] - w.y, w.dial[2], 0]);
            c.uniform(ref, 'u_dialAng', w.dialAng);
            c.uniform(ref, 'u_line', [w.line[0] - w.x, w.line[1] - w.x, w.line[2] - w.y, w.line[3] - w.x]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeR', [this._holeRadius(w)]);
            const pn = w.panel;     // [[top x, y], [middle x, y], [bottom x, y], inset]
            c.uniform(ref, 'u_panel', pn ? [pn[0][0] - w.x, pn[0][1] - w.y, pn[1][0] - w.x, pn[1][1] - w.y] : [0, 0, 0, 1]);
            c.uniform(ref, 'u_panelB', pn ? [pn[2][0] - w.x, pn[2][1] - w.y, pn[3], 0] : [0, 2, 0, 0]);
            c.uniform(ref, 'u_oval', [isNum(w.holeOval) ? w.holeOval : 0]);
        } else if (w.type === 'aview') {
            const seg = (a) => [a[0] - w.x, a[1] - w.y, a[2] - w.x, a[3] - w.y];
            x.alpinaPath = alpinaGeometry.localPath(w);
            x.alpinaLookup = !!alpinaLookup;
            c.uniform(ref, 'u_size', [w.w, w.h]);
            if (alpinaLookup) {
                const a = alpinaLookup.a;
                c.bind(ref, 'u_lookup', a.ref);
                c.uniform(ref, 'u_lookupSize', [a.w, a.h]);
                c.uniform(ref, 'u_pathRect', alpinaLookup.path);
                c.uniform(ref, 'u_styleRect', alpinaLookup.style);
                c.uniform(ref, 'u_wordRect', alpinaLookup.word);
                c.uniform(ref, 'u_marksL', w.ticksL.slice(1, 5));
                c.uniform(ref, 'u_marksR', w.ticksR.slice(1, 5));
                c.uniform(ref, 'u_marksEnd', w.ticksL.slice(5, 7).concat(w.ticksR.slice(5, 7)));
                this.log.info('Alpina: baked geometry, ' + mib(a.bytes) + ' texture');
            } else {
                const { path, cum } = x.alpinaPath;
                const pad = (a, n) => a.concat(new Array(n - a.length).fill(0));
                const flat = (a, n) => pad((a || []).slice(0, n).reduce((out, pt) => out.concat(pt[0] - w.x, pt[1] - w.y), []), n * 2);
                const box = (a, dx, dy) => {
                    const xs = a.map((pt) => pt[0] - w.x), ys = a.map((pt) => pt[1] - w.y);
                    return [Math.min.apply(null, xs) - dx, Math.min.apply(null, ys) - dy,
                        Math.max.apply(null, xs) + dx, Math.max.apply(null, ys) + dy];
                };
                c.uniform(ref, 'u_path', flat(w.path, 16), { type: 'vec2' });
                c.uniform(ref, 'u_cum', pad(cum, 16), { type: 'float' });
                c.uniform(ref, 'u_n', [path.length]);
                c.uniform(ref, 'u_labL', flat(w.labelsL, 8), { type: 'vec2' });
                c.uniform(ref, 'u_labR', flat(w.labelsR, 8), { type: 'vec2' });
                c.uniform(ref, 'u_navy', flat(w.navy, 8), { type: 'vec2' });
                c.uniform(ref, 'u_pR', flat(w.panel, 8), { type: 'vec2' });
                c.uniform(ref, 'u_pn', [w.navy.length, w.panel.length, 0, w.panelRadius]);
                c.uniform(ref, 'u_mark', [w.mark[0] - w.x, w.mark[1] - w.y, w.mark[2]]);
                c.uniform(ref, 'u_tkL', w.ticksL, { type: 'float' });
                c.uniform(ref, 'u_tkR', w.ticksR, { type: 'float' });
                c.uniform(ref, 'u_bb', box(w.path.slice(0, 16), w.band + 16, w.band + 16));
                c.uniform(ref, 'u_bbN', box(w.navy, 2, 2));
                c.uniform(ref, 'u_bbP', box(w.panel, w.panelRadius + 4, w.panelRadius + 4));
                c.uniform(ref, 'u_bbL', box((w.labelsL || []).concat(w.labelsR || []), 48, 32));
            }
            c.uniform(ref, 'u_geo', [w.band, w.cornerArc, w.thinX - w.x, w.topY - w.y]);
            c.uniform(ref, 'u_l1', seg(w.line1));
            c.uniform(ref, 'u_l2', seg(w.line2));
            c.uniform(ref, 'u_bl', [w.bottom[0] - w.x, w.bottom[1] - w.y, w.bottom[2] - w.x, 0]);
            c.uniform(ref, 'u_nd', [w.needle[0], w.needle[1], 0, 0]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_oval', [isNum(w.holeOval) ? w.holeOval : 0]);
            c.uniform(ref, 'u_halo', [w.halo[0] - w.x, w.halo[1] - w.y, w.halo[2], w.halo[3]]);
        } else if (w.type === 'cmap') {
            // the Concept theme's middle (shaders.js CMAP): black, a few grey dashes; the map window ("hole") for Waze
            const v4 = (r, n) => { const o = []; (r || []).slice(0, n).forEach((q) => o.push(q[0] - w.x, q[1] - w.y, q[2] - w.x, q[3] - w.y)); while (o.length < n * 4) o.push(0); return o; };
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_oval', [isNum(w.holeOval) ? w.holeOval : 0]);
            c.uniform(ref, 'u_bar', v4(w.bars, 6), { type: 'vec4' });
        } else if (w.type === 'cview') {
            // one of the Concept theme's gauges (shaders.js CVIEW): the line, its arc lengths, the swoosh bands, the panel (target px)
            const line4 = (path, n) => {
                const o = []; let acc = 0;
                path.slice(0, n).forEach((pt, i) => { if (i) acc += Math.hypot(pt[0] - path[i - 1][0], pt[1] - path[i - 1][1]); o.push(pt[0] - w.x, pt[1] - w.y, acc, 0); });
                while (o.length < n * 4) o.push(0);
                return o;
            };
            const pack = (a, n) => { const o = a.slice(0, n); while (o.length < n) o.push(0); return o; };
            const prof = (a, n) => { const o = []; a.slice(0, n).forEach((r) => o.push(r[0], r[1], r[2], 0)); while (o.length < n * 4) o.push(0); return o; };
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_flip', [w.flip]);
            c.uniform(ref, 'u_path', line4(w.path, 24), { type: 'vec4' });
            c.uniform(ref, 'u_n', [Math.min(24, w.path.length)]);
            c.uniform(ref, 'u_lwS', w.lineW.map((r) => r[0]));
            c.uniform(ref, 'u_lwW', w.lineW.map((r) => r[1]));
            c.uniform(ref, 'u_tk', pack(w.ticks, 28), { type: 'vec4' });
            c.uniform(ref, 'u_sw', prof(w.swoosh, 12), { type: 'vec4' });
            c.uniform(ref, 'u_cn', [Math.min(12, w.swoosh.length), Math.min(36, w.panel.length), Math.min(12, w.mini.length), Math.min(14, w.miniBand.length)]);
            const pp = []; w.panel.slice(0, 36).forEach((pt) => pp.push(pt[0] - w.x, pt[1] - w.y)); while (pp.length < 72) pp.push(0);
            c.uniform(ref, 'u_pan', pp, { type: 'vec2' });
            c.uniform(ref, 'u_mp', line4(w.mini, 12), { type: 'vec4' });
            c.uniform(ref, 'u_msw', prof(w.miniBand, 14), { type: 'vec4' });
            c.uniform(ref, 'u_ul', [w.underline[0] - w.x, w.underline[1] - w.x, w.underline[2] - w.y, w.underline[3]]);
            c.uniform(ref, 'u_star', w.star);
            c.uniform(ref, 'u_sorg', [w.starOrigin[0] - w.x, w.starOrigin[1] - w.y]);
            // boxes the shader tests a pixel against before the costly parts (shaders.js CVIEW): the line plus its glow's reach
            // (190 px past the swoosh's depth, where it falls under 1/255), the panel, the little gauge plus its band
            const box = (a, pad) => {
                const xs = a.map((pt) => pt[0] - w.x), ys = a.map((pt) => pt[1] - w.y);
                return [Math.min.apply(null, xs) - pad, Math.min.apply(null, ys) - pad, Math.max.apply(null, xs) + pad, Math.max.apply(null, ys) + pad];
            };
            const depth = (r) => r.reduce((m, e) => Math.max(m, Math.abs(e[1]), Math.abs(e[2])), 0);
            c.uniform(ref, 'u_bb', box(w.path, 190 + depth(w.swoosh)));
            c.uniform(ref, 'u_bbP', box(w.panel, 2));
            c.uniform(ref, 'u_bbM', box(w.mini, 40 + depth(w.miniBand)));
        } else if (w.type === 'lstrip') {
            // the Live Cockpit theme's bottom strip (shaders.js LSTRIP): the blue / red strip and the Waze map's window ("win", opened by "holeWhen")
            const v2 = (a, n) => { const o = []; (a || []).slice(0, n).forEach((pt) => o.push(pt[0] - w.x, pt[1] - w.y)); while (o.length < n * 2) o.push(0); return o; };
            const v4 = (r, n) => { const o = []; (r || []).slice(0, n).forEach((q) => o.push(q[0] - w.x, q[1] - w.y, q[2] - w.x, q[3] - w.y)); while (o.length < n * 4) o.push(0); return o; };
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_win', v2(w.win, 8), { type: 'vec2' });
            c.uniform(ref, 'u_cnt', [Math.min(8, w.win.length), Math.min(6, w.strip.length), 0, 0]);
            c.uniform(ref, 'u_strip', v2(w.strip, 6), { type: 'vec2' });
            c.uniform(ref, 'u_sy', [w.stripY[0] - w.y, w.stripY[1] - w.y, w.stripMid - w.x, 0]);
            c.uniform(ref, 'u_cl', rgb(w.blue[0]).concat([0]));
            c.uniform(ref, 'u_cl1', rgb(w.blue[1]));
            c.uniform(ref, 'u_cr0', rgb(w.red[0]));
            c.uniform(ref, 'u_cr1', rgb(w.red[1]));
            const bx = (pts, pad) => {
                if (!pts.length) return [0, 0, 0, 0];
                const xs = pts.map((pt) => pt[0] - w.x), ys = pts.map((pt) => pt[1] - w.y);
                return [Math.min.apply(null, xs) - pad, Math.min.apply(null, ys) - pad, Math.max.apply(null, xs) + pad, Math.max.apply(null, ys) + pad];
            };
            c.uniform(ref, 'u_bs', bx((w.strip || []).slice(0, 6), 3));
            c.uniform(ref, 'u_bw', bx((w.win || []).slice(0, 8), 3));
            c.uniform(ref, 'u_div', v4(w.dividers, 8), { type: 'vec4' });
            c.uniform(ref, 'u_bl', [w.bottomLine[0] - w.x, w.bottomLine[1] - w.x, w.bottomLine[2] - w.y, w.bottomLine[3]]);
            c.uniform(ref, 'u_blc', rgb(w.bottomColors[0]));
            c.uniform(ref, 'u_brc', rgb(w.bottomColors[1]));
            c.uniform(ref, 'u_dvl', rgb(w.dividerColors[0]));
            c.uniform(ref, 'u_dvr', rgb(w.dividerColors[1]));
        } else if (w.type === 'lgauge') {
            // one of the Live Cockpit theme's gauges (shaders.js LGAUGE): the lines, the band, the ticks, the marks, the bar (target px)
            const v2 = (a, n) => { const o = []; (a || []).slice(0, n).forEach((pt) => o.push(pt[0] - w.x, pt[1] - w.y)); while (o.length < n * 2) o.push(0); return o; };
            const v4 = (r, n) => { const o = []; (r || []).slice(0, n).forEach((q) => o.push(q[0] - w.x, q[1] - w.y, q[2] - w.x, q[3] - w.y)); while (o.length < n * 4) o.push(0); return o; };
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_op', v2(w.outer, 20), { type: 'vec2' });
            c.uniform(ref, 'u_ip', v2(w.inner, 12), { type: 'vec2' });
            c.uniform(ref, 'u_bp', v2(w.band, 40), { type: 'vec2' });
            c.uniform(ref, 'u_cn', [Math.min(20, w.outer.length), Math.min(12, w.inner.length), Math.min(40, w.band.length), Math.min(10, w.ticks.length)]);
            c.uniform(ref, 'u_tk', v4(w.ticks, 10), { type: 'vec4' });
            const marks = (w.marks || []).slice(0, 10);
            c.uniform(ref, 'u_mk', v4(marks.map((m) => m.seg), 10), { type: 'vec4' });
            const mc = []; marks.forEach((m) => mc.push(m.color[0] / 255, m.color[1] / 255, m.color[2] / 255, m.half)); while (mc.length < 40) mc.push(0);
            c.uniform(ref, 'u_mc', mc, { type: 'vec4' });
            c.uniform(ref, 'u_oc', rgb(w.outerColor));
            c.uniform(ref, 'u_ic', rgb(w.innerColor));
            c.uniform(ref, 'u_bu', rgb(w.unlit));
            c.uniform(ref, 'u_l0', rgb(w.lit[0]));
            c.uniform(ref, 'u_l1', rgb(w.lit[1]));
            c.uniform(ref, 'u_w', w.lineW.concat(w.glow));
            c.uniform(ref, 'u_b0', [w.bar.top[0] - w.x, w.bar.top[1] - w.y, w.bar.bottom[0] - w.x, w.bar.bottom[1] - w.y]);
            c.uniform(ref, 'u_gt', rgb(w.bar.track));
            c.uniform(ref, 'u_cold', rgb(w.bar.cold));
            c.uniform(ref, 'u_thin', rgb(w.bar.thin));
            c.uniform(ref, 'u_cm', [marks.length, w.bandY[0] - w.y, w.bandY[1] - w.y, 1.6]);
            c.uniform(ref, 'u_b1', [w.bar.radius, 0, w.bar.coldFrac, w.bar.thinOffset]);
            // boxes the shader tests a pixel against before the costly parts (shaders.js LGAUGE); empty box = nothing there
            const box = (pts, pad) => {
                if (!pts.length) return [0, 0, 0, 0];
                const xs = pts.map((pt) => pt[0] - w.x), ys = pts.map((pt) => pt[1] - w.y);
                return [Math.min.apply(null, xs) - pad, Math.min.apply(null, ys) - pad, Math.max.apply(null, xs) + pad, Math.max.apply(null, ys) + pad];
            };
            const segs = (r) => r.reduce((o, q) => o.concat([[q[0], q[1]], [q[2], q[3]]]), []);
            c.uniform(ref, 'u_bO', box(w.outer, Math.ceil(8 * (w.glow[0] || 1)) + 2));
            c.uniform(ref, 'u_bI', box(w.inner, Math.ceil(w.lineW[1]) + 2));
            c.uniform(ref, 'u_bB', box(w.band, 2));
            c.uniform(ref, 'u_bT', box(segs(w.ticks.slice(0, 10)), 3));
            c.uniform(ref, 'u_bK', box(segs(marks.map((m) => m.seg)), Math.ceil(Math.max.apply(null, [0].concat(marks.map((m) => m.half)))) + 2));
        } else if (w.type === 'efloor') {
            // the Eco theme's perspective floor (shaders.js EFLOOR): "vp" [x, y] (target px), "half" the floor's half width at the bottom
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_vp', [w.vp[0] - w.x, w.vp[1] - w.y, w.half, 0]);
            c.uniform(ref, 'u_col', rgb(w.color));
            c.uniform(ref, 'u_glow', rgb(w.glow));
        } else if (w.type === 'adial') {
            // the Classic theme's round dial (shaders.js ADIAL): the centre is the layer's middle, "radius", "hub", "start" / "sweep", "majors" / "minors" /
            // "tickLen", "redFrom", "needle" [length, tail, width, glow], "ring" [radius, half width, bezel, dashes (0: one line)], "finish" [glass, edge glow, depth, bezel shine] (0..1, default none), colours as rgb; the numbers and the unit-dependent
            // numbers ({ us, metric }) are chosen at build time
            const us = this.setting('units') === 'us';
            const pick = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? (us ? v.us : v.metric) : v);
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            // "center" [x, y] (target px, JittersCluster): a dial whose box is cut off above BMW's strip keeps its centre (M5's rev dial)
            const ac = Array.isArray(w.center) ? [w.center[0] - w.x, w.center[1] - w.y] : [w.w / 2, w.h / 2];
            c.uniform(ref, 'u_c', [ac[0], ac[1], w.radius, w.hub]);
            c.uniform(ref, 'u_a', [w.start, pick(w.sweep), 0, w.redFrom === undefined || w.redFrom === null ? 2 : w.redFrom]);
            c.uniform(ref, 'u_t', [pick(w.majors), pick(w.minors), w.tickLen[0], w.tickLen[1]]);
            c.uniform(ref, 'u_n', w.needle);
            c.uniform(ref, 'u_tc', rgb(w.tickColor));
            if (w.needleOnly) {
                // "needleOnly": true with "needleSprite" (M Dials, 1.3.13): only the needle's picture and the hub (shaders.js M5NEEDLE), a light
                // layer over the scale numbers; the dial under it has m5[1] -1
                const ns = this._spriteAsset(w.needleSprite, x.ci);
                if (ns) {
                    const sc = w.needleScale || [1, 1], len = w.radius / (ns.front - ns.pivot[0]);
                    c.bind(ref, 'u_ntex', ns.ref);
                    c.uniform(ref, 'u_nt', [1, ns.pivot[0], len * sc[0], len * ns.aspect]);
                    c.uniform(ref, 'u_nt2', [len * sc[1], 0, 0, 0]);
                }
                this._update(x, tnow(), true);
                return;
            }
            if (w.art) {
                // "art": "<hud/art name>" (or { us, metric }; M Dials, 1.3.13): the still parts are that baked picture (tools/bake_m5.js) and
                // the shader is shaders.js M5DIAL (only the needle, the hub, the redline and the marks' colour are drawn); it takes only these
                const a = this._art(pick(w.art), x.ci, 8);
                if (a) c.bind(ref, 'u_art', a.ref);
                c.uniform(ref, 'u_artWidth', a ? [a.sourceWidth, a.width] : [1, 1]);
                c.uniform(ref, 'u_rc', rgb(w.redColor || w.tickColor));
                c.uniform(ref, 'u_r', [w.ring[0], w.ring[1], w.ring[2], pick(w.ring[3]) || 0]);
                c.uniform(ref, 'u_bc', rgb(w.bezelColor || [176, 188, 206]));
                c.uniform(ref, 'u_fc', rgb(w.faceColor));
                c.uniform(ref, 'u_m5', w.m5 || [1, 0, 0, 0]);
                this._update(x, tnow(), true);
                return;
            }
            c.uniform(ref, 'u_nc', rgb(w.needleColor));
            c.uniform(ref, 'u_rc', rgb(w.redColor || w.tickColor));
            c.uniform(ref, 'u_fc', rgb(w.faceColor));
            c.uniform(ref, 'u_fe', rgb(w.faceEdge));
            c.uniform(ref, 'u_r', [w.ring[0], w.ring[1], w.ring[2], pick(w.ring[3]) || 0]);
            c.uniform(ref, 'u_bc', rgb(w.bezelColor || [176, 188, 206]));
            c.uniform(ref, 'u_sh', w.shadow ? [w.shadow[0], w.shadow[1], w.shadow[2], w.shadow[3] || 0] : [0, 0, 6, 0]);
            c.uniform(ref, 'u_id', w.innerDisc ? [w.innerDisc[0]].concat(rgb(w.innerDisc.slice(1))) : [0, 0, 0, 0]);
            c.uniform(ref, 'u_gl', w.finish || [0, 0, 0, 0]);
            // "path": true: the needle moves by the renderer's own clock along paths we send (u_pt, u_pv; as the E36's), on every
            // display frame; else (u_pt never set) u_a's value as sent
            // "m5" [minor ticks red (1), trail strength, trail fade (degrees), -] (JittersCluster's M Dials): default none
            c.uniform(ref, 'u_m5', w.m5 || [0, 0, 0, 0]);
            // "rim" [radius (fraction of the scale's), from, to (degrees clockwise from 12 o'clock), brightness] (M Dials): the metal rim outside the scale
            c.uniform(ref, 'u_rim', w.rim || [0, 0, 0, 0]);
            // "needleSprite": "<hud/sprites name>" (M Dials): the needle as a picture, turned to the value (an RGBA asset, smooth); its json's
            // "pivot" [u, v] is the centre of turning, "front" the u of the needle's end and "aspect" its height over its length. The tip
            // lands at needle[0] x the radius
            const ns = w.needleSprite ? this._spriteAsset(w.needleSprite, x.ci) : null;
            if (ns) {
                // "needleScale" [front, tail]: the picture's natural size puts its end at the radius; front 0.94 brings the end in to
                // the inner end of the 0 tick (M5 press photo) and the tail keeps its size
                const sc = w.needleScale || [1, 1], len = w.radius / (ns.front - ns.pivot[0]);
                c.bind(ref, 'u_ntex', ns.ref);
                c.uniform(ref, 'u_nt', [1, ns.pivot[0], len * sc[0], len * ns.aspect]);
                c.uniform(ref, 'u_nt2', [len * sc[1], 0, 0, 0]);
            } else { c.uniform(ref, 'u_nt', [0, 0, 1, 1]); c.uniform(ref, 'u_nt2', [1, 0, 0, 0]); }
        } else if (w.type === 'apanel') {
            // the Classic theme's lit display (shaders.js APANEL): "rect" [x, y, w, h] and "radius" in target px, "top" / "bottom" colours, "ribs" [count, strength, first, dark top]
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_rect', [w.rect[0] - w.x, w.rect[1] - w.y, w.rect[2], w.rect[3]]);
            c.uniform(ref, 'u_col', rgb(w.top).concat([w.radius]));
            c.uniform(ref, 'u_col1', rgb(w.bottom));
            c.uniform(ref, 'u_rib', w.ribs);
        } else if (w.type === 'mband') {
            // the M Digital theme's rev bands (shaders.js MBAND): "band" the left band's centre line (target px, bottom to top), "axis" the mirror x,
            // "halfWidth", "inner" the thin arc beside it, "lines" [{ seg, color, half }] brackets and the divider, "redFrom" (0..1)
            const v2 = (a, n) => { const o = []; (a || []).slice(0, n).forEach((pt) => o.push(pt[0] - w.x, pt[1] - w.y)); while (o.length < n * 2) o.push(0); return o; };
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_cl', v2(w.band, 10), { type: 'vec2' });
            c.uniform(ref, 'u_pb', [Math.min(10, w.band.length), w.axis - w.x, w.halfWidth, 0]);
            c.uniform(ref, 'u_q', [w.redFrom, w.tickSpacing, w.edge, Math.min(8, w.inner.length)]);
            c.uniform(ref, 'u_oc', rgb(w.orange));
            c.uniform(ref, 'u_fc', rgb(w.fill));
            c.uniform(ref, 'u_ia', v2(w.inner, 8), { type: 'vec2' });
            const lines = (w.lines || []).slice(0, 24);
            const ln = [], lc = [];
            lines.forEach((l) => { ln.push(l.seg[0] - w.x, l.seg[1] - w.y, l.seg[2] - w.x, l.seg[3] - w.y); lc.push(l.color[0] / 255, l.color[1] / 255, l.color[2] / 255, l.half); });
            while (ln.length < 96) ln.push(0);
            while (lc.length < 96) lc.push(0);
            c.uniform(ref, 'u_ln', ln, { type: 'vec4' });
            c.uniform(ref, 'u_lc', lc, { type: 'vec4' });
            c.uniform(ref, 'u_nl', [lines.length]);
        } else if (w.type === 'aclock') {
            // an analog clock (shaders.js ACLOCK): "radius" (px) of the ticks' outer end, "tick" [length, half width, fine length], "hands" / "ticks" colours (rgb)
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_c', [w.radius, w.tick[0], w.tick[1], w.tick[2]]);
            c.uniform(ref, 'u_hc', rgb(w.hands));
            c.uniform(ref, 'u_tc', rgb(w.ticks));
            const tm = this._now(), mi = tm.getMinutes(), hr = tm.getHours() % 12;
            c.uniform(ref, 'u_t', [(hr + mi / 60) * 30, mi * 6]);
        } else if (w.type === 'mrain') {
            // falling glyph columns (shaders.js MRAIN): "cell" [w, h] px, "color", "brightness", "clear" [[x, y, w, h]] dimmed rectangles (target px),
            // "clearDim", "feather", "tail"; the rain runs faster with the car's speed ("speedGain")
            const rgb = (a) => a.map((v) => v / 255);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_g', [w.cell[0], w.cell[1], 0, w.brightness]);
            c.uniform(ref, 'u_col', rgb(w.color));
            const cl = []; (w.clear || []).slice(0, 6).forEach((r) => cl.push(r[0] - w.x, r[1] - w.y, r[2], r[3])); while (cl.length < 24) cl.push(0);
            c.uniform(ref, 'u_clear', cl, { type: 'vec4' });
            c.uniform(ref, 'u_cc', [Math.min(6, (w.clear || []).length), w.clearDim, w.feather, w.tail]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_hr', [this._holeRadius(w)]);
            x.phase = 0; x.phaseAt = tnow();
        } else if (w.type === 'csky') {
            // a night-city skyline (shaders.js CSKY): "baseY" (fraction of the layer height), "building" px, "brightness", "clear" dimmed rectangles, "hole"
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_g', [0, w.brightness, w.baseY, w.building]);
            const cl = []; (w.clear || []).slice(0, 4).forEach((r) => cl.push(r[0] - w.x, r[1] - w.y, r[2], r[3])); while (cl.length < 16) cl.push(0);
            c.uniform(ref, 'u_clear', cl, { type: 'vec4' });
            c.uniform(ref, 'u_cc', [Math.min(4, (w.clear || []).length), w.clearDim, w.feather, 0]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_hr', [this._holeRadius(w)]);
            x.t0 = tnow();
        } else if (w.type === 'neon') {
            // neon lines and the slanted rev strip (shaders.js NEON): "lines" [{ seg, color, half }], "strip" { rect, cells, slant, gap, orange, magenta }
            const lines = (w.lines || []).slice(0, 32), ln = [], lc = [];
            lines.forEach((l) => { ln.push(l.seg[0] - w.x, l.seg[1] - w.y, l.seg[2] - w.x, l.seg[3] - w.y); lc.push(l.color[0] / 255, l.color[1] / 255, l.color[2] / 255, l.half); });
            while (ln.length < 128) ln.push(0);
            while (lc.length < 128) lc.push(0);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_ln', ln, { type: 'vec4' });
            c.uniform(ref, 'u_lc', lc, { type: 'vec4' });
            c.uniform(ref, 'u_nl', [lines.length]);
            const s = w.strip;
            c.uniform(ref, 'u_s', [s.rect[0] - w.x, s.rect[1] - w.y, s.rect[2], s.rect[3]]);
            c.uniform(ref, 'u_s2', [s.cells, s.slant, s.gap, 0]);
            c.uniform(ref, 'u_s3', [s.orange, s.magenta, 0, 0]);
        } else if (w.type === 'm5mid') {
            // M Dials' middle (shaders.js M5MID): "lines" [{ seg [x0, y0, x1, y1], color, half, fade [at a, at b] (default 1, 1),
            // glow [radius, strength] }] in target px, "ellipse" { center, radii, color } (the light under the road's red bar)
            const lines = (w.lines || []).slice(0, 32), ln = [], lc = [], lf = [];
            lines.forEach((l) => {
                ln.push(l.seg[0] - w.x, l.seg[1] - w.y, l.seg[2] - w.x, l.seg[3] - w.y);
                lc.push(l.color[0] / 255, l.color[1] / 255, l.color[2] / 255, l.half);
                const f = l.fade || [1, 1], g = l.glow || [0, 0];
                lf.push(f[0], f[1], g[0], g[1]);
            });
            [ln, lc, lf].forEach((a) => { while (a.length < 128) a.push(0); });
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_ln', ln, { type: 'vec4' });
            c.uniform(ref, 'u_lc', lc, { type: 'vec4' });
            c.uniform(ref, 'u_lf', lf, { type: 'vec4' });
            c.uniform(ref, 'u_nl', [lines.length]);
            x.m5off = null;
            const e = w.ellipse;
            c.uniform(ref, 'u_el', e ? [e.center[0] - w.x, e.center[1] - w.y, e.radii[0], e.radii[1]] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_ec', e ? e.color.map((v) => v / 255) : [0, 0, 0]);
            // "floor" { color, horizon [x0, y0, x1, y1], edge [x0, y0, x1, y1] (the left side, target px), fall [from the edge,
            // from the horizon, level], bottom, mid }: the lit floor outside the road, mirrored about mid
            const fl = w.floor, lx = (a) => [a[0] - w.x, a[1] - w.y, a[2] - w.x, a[3] - w.y];
            c.uniform(ref, 'u_fc', fl ? fl.color.map((v) => v / 255) : [0, 0, 0]);
            c.uniform(ref, 'u_fh', fl ? lx(fl.horizon) : [0, 0, 1, 0]);
            c.uniform(ref, 'u_fe', fl ? lx(fl.edge) : [0, 0, 0, 1]);
            c.uniform(ref, 'u_fr', fl ? [fl.fall[0], fl.fall[1], fl.fall[2], fl.bottom - w.y] : [1, 1, 0, 0]);
            c.uniform(ref, 'u_fcx', [fl ? fl.mid - w.x : 0]);
        } else if (w.type === 'artmask') {
            // a baked one-channel picture (shaders.js ARTMASK): "art" names hud/art/<art>.json, "color" its colour
            const a = this._art(w.art, x.ci);
            c.uniform(ref, 'u_col', rgba(color(t, w.color || 'fg')));
            if (a) c.bind(ref, 'u_tex', a.ref);
        } else if (w.type === 'gaugemask') {
            // a gauge of any shape (shaders.js GAUGEMASK): "art" is where it is, "art2" how far along each pixel is (hud/art/*.json),
            // "signal" with "min" / "max" the value, "color" lit, "trackColor" unlit
            const a = this._art(w.art, x.ci), b = this._art(w.art2, x.ci);
            x.lit = rgb(color(t, w.color || 'accent'));
            c.uniform(ref, 'u_lit', [...x.lit, 0]);
            c.uniform(ref, 'u_trk', rgba(color(t, w.trackColor || 'track')));
            if (a) c.bind(ref, 'u_cov', a.ref);
            if (b) c.bind(ref, 'u_par', b.ref);
        } else if (w.type === 'pneedle') {
            // a needle at the scale's point for a signal (shaders.js PNEEDLE): "marks" [[value, x, y], ...] in target px (a value runs
            // through them as a polyline), "metric" / "us" mark sets when the units differ, "length", "width", "toward" [x, y] (it points there)
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_b', [w.length || 70, w.width || 3, w.glow || 12, 0]);
            c.uniform(ref, 'u_col', rgb(color(t, w.color || 'hot')));
            c.uniform(ref, 'u_a', [0, 0, 0, -1]);
        } else if (w.type === 'stars') {
            // the Starlight theme's sky (shaders.js STARS): "sky" [y where it thins, y where it is gone, y of the bright edge at the top] (px of the layer)
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_k', [w.sky[0], w.sky[1], w.sky[2], 0]);
            c.uniform(ref, 'u_t', [0]);
        } else if (w.type === 'ringfx') {
            // the ring round the speed (shaders.js RINGFX): "ring" [centre x, centre y (target px), radius, strength of the dark disc]
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_r', [w.ring[0] - w.x, w.ring[1] - w.y, w.ring[2], w.ring[3]]);
        } else if (w.type === 'creamdial') {
            // the Cream theme's cream-faced dial (shaders.js CREAMDIAL): "dial" { center [x, y] (target px), radius, start / sweep (degrees, start clockwise from up),
            // band [in, out, fill out] (fractions of the radius), minors (tick intervals), majorEvery, red [from fraction, 1 = none] }, "signal" with "min" / "max" (or { metric, us })
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const d = w.dial;
            c.uniform(ref, 'u_c', [d.center[0] - w.x, d.center[1] - w.y, d.radius, d.age === undefined ? 1 : d.age]);
            c.uniform(ref, 'u_s', [d.start, d.sweep, 0, d.red === undefined ? 2 : d.red]);
            c.uniform(ref, 'u_b', [d.band[0], d.band[1], d.band[2], d.minors]);
            c.uniform(ref, 'u_mt', [d.majorEvery || 2, d.hot === undefined ? 0 : d.hot, 0, 0]);
            c.uniform(ref, 'u_n', [this.nightOn ? 1 : 0, d.shine === undefined ? 1 : d.shine, 0, 0]);       // night (nightDim on Auto, after sunset): a dimmer amber face
        } else if (w.type === 'lcside') {
            // a chevron scale of the Live Hybrid theme (shaders.js LCSIDE), all points in target px: "outline" (<= 24), "panel" (the polygon, <= 16), "leaders" (<= 12: [root x, y, end x, y]), "focus" [x, y] (a point inside the scale), "lead" (their strength), "width", "tickStep" (px), "glow" (strength) and
            // "glowBox" [x0, y0, x1, y1], "panelColor" [r, g, b] 0..255
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const rel = (q) => [q[0] - w.x, q[1] - w.y];
            const pad = (arr, n) => { const o = arr.map(rel).slice(0, n); while (o.length < n) o.push([0, 0]); return o.reduce((a, r) => a.concat(r), []); };
            const ol = w.outline.slice(0, 24).map(rel);
            let cum = 0;
            const ov = ol.map((q, i) => { if (i) cum += Math.hypot(q[0] - ol[i - 1][0], q[1] - ol[i - 1][1]); return [q[0], q[1], cum, 0]; });
            while (ov.length < 24) ov.push([0, 0, 0, 0]);
            c.uniform(ref, 'u_o', ov.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
            c.uniform(ref, 'u_pg', pad(w.panel, 16), { type: 'vec2' });
            const rr = [];
            for (let i = 0; i < 12; i++) { const g = w.leaders[i]; rr.push(g ? [g[0] - w.x, g[1] - w.y, g[2] - w.x, g[3] - w.y] : [-999, -999, -999, -999]); }
            c.uniform(ref, 'u_r', rr.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
            c.uniform(ref, 'u_f', [w.focus[0] - w.x, w.focus[1] - w.y, Math.min(24, w.outline.length), Math.min(16, w.panel.length)]);
            c.uniform(ref, 'u_k', [w.lead === undefined ? 1 : w.lead, w.width || 3.2, w.glow || 0, w.tickStep || 34]);
            const gb = w.glowBox || [0, 0, 0, 0];
            c.uniform(ref, 'u_g', [gb[0] - w.x, gb[1] - w.y, gb[2] - w.x, gb[3] - w.y]);
            const pcol = w.panelColor || [64, 67, 74];
            c.uniform(ref, 'u_c', [pcol[0] / 255, pcol[1] / 255, pcol[2] / 255, 1]);
        } else if (w.type === 'lcmid') {
            // the dark middle display (shaders.js LCMID): "poly" (<= 16 points, target px), "color" [r, g, b] 0..255, "light" (0..1), the map window as fill ("hole", "holeWhen")
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const pg = w.poly.slice(0, 16).map((q) => [q[0] - w.x, q[1] - w.y]);
            const n = pg.length;
            while (pg.length < 16) pg.push([0, 0]);
            c.uniform(ref, 'u_pg', pg.reduce((a, r) => a.concat(r), []), { type: 'vec2' });
            c.uniform(ref, 'u_n', [n, w.light === undefined ? 1 : w.light, 0, 0]);
            const mc = w.color || [74, 82, 94];
            c.uniform(ref, 'u_c', [mc[0] / 255, mc[1] / 255, mc[2] / 255, 1]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeR', [this._holeRadius(w)]);
        } else if (w.type === 'lcband') {
            // a gauge band (shaders.js LCBAND): "poly" (<= 32 points, target px), "lines" [[from, to], [from, to]] (edge ranges that get a white outline), "lineW" [w1, w2],
            // "double" (px: a second thin line that far outside the first range), "fade" (px: the fill fades out that far from the first range of edges), "axis" [x0, y0, x1, y1] (the value runs along it), "zones" [from, to, from, to] (red, 0..1
            // along the axis), "marks" [[x0, y0, x1, y1, width, kind (0 white, 1 dark, 2 red)], ... <= 6], "signal" with "min" / "max", "color" / "track" (rgb 0..255, alpha 0..1
            // as a 4th), "edgeDark" (the lit part's darker lower edge)
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const pg = w.poly.slice(0, 32).map((q) => [q[0] - w.x, q[1] - w.y]);
            const n = pg.length;
            while (pg.length < 32) pg.push([0, 0]);
            c.uniform(ref, 'u_pg', pg.reduce((a, r) => a.concat(r), []), { type: 'vec2' });
            c.uniform(ref, 'u_n', [n, 0, 0, 0]);
            c.uniform(ref, 'u_a', [w.axis[0] - w.x, w.axis[1] - w.y, w.axis[2] - w.x, w.axis[3] - w.y]);
            const lc = rgb(color(t, w.color || 'accent')), tk = w.track || [60, 64, 70, 1];
            c.uniform(ref, 'u_c', [lc[0], lc[1], lc[2], 1]);
            c.uniform(ref, 'u_t', [tk[0] / 255, tk[1] / 255, tk[2] / 255, tk[3] === undefined ? 1 : tk[3]]);
            const zn = w.zones || [0, 0, 0, 0];
            c.uniform(ref, 'u_z', [zn[0], zn[1], zn[2] === undefined ? 0 : zn[2], zn[3] === undefined ? 0 : zn[3]]);
            const ln = w.lines || [], l1 = ln[0] || [0, 0], l2 = ln[1] || [0, 0], lw = w.lineW || [3, 1.4];
            c.uniform(ref, 'u_lr', [l1[0], l1[1], l2[0], l2[1]]);
            c.uniform(ref, 'u_lw', [lw[0], lw[1], w.double || 0, w.fade || 0]);
            const mk = [], mw = [];
            for (let i = 0; i < 6; i++) {
                const m = (w.marks || [])[i];
                mk.push(m ? [m[0] - w.x, m[1] - w.y, m[2] - w.x, m[3] - w.y] : [0, 0, 0, 0]);
                mw.push(m ? [m[4], m[5] || 0, 0, 0] : [0, 0, 0, 0]);
            }
            c.uniform(ref, 'u_mk', mk.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
            c.uniform(ref, 'u_mw', mw.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
            c.uniform(ref, 'u_k', [w.edgeDark || 0, 0, 0, 0]);
        } else if (w.type === 'musiccard') {
            // the Navi theme's glass music card (shaders.js MUSICCARD): "card" { rect [x, y, w, h] (target px), radius, art [x, y, size], bar [x0, x1, y] }, the map window as fill ("hole",
            // "holeWhen"); the bar follows the song's progress (mediaPct)
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const k = w.card;
            c.uniform(ref, 'u_card', [k.rect[0] - w.x, k.rect[1] - w.y, k.rect[2], k.rect[3]]);
            c.uniform(ref, 'u_art', [k.art[0] - w.x, k.art[1] - w.y, k.art[2], 0]);
            c.uniform(ref, 'u_bar', [k.bar[0] - w.x, k.bar[1] - w.x, k.bar[2] - w.y, 0]);
            c.uniform(ref, 'u_t', [0, k.radius, 0, 0]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeR', [this._holeRadius(w)]);
        } else if (w.type === 'speedarc') {
            // the Navi theme's speed arc (shaders.js SPEEDARC): "arc" { center [x, y] (target px), radius, depth (the wedge, px), start, sweep (degrees), ticks }, "signal" with "min" / "max"
            // ({ metric, us }), "glide" (0..1, how fast the fill follows the value)
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const a = w.arc;
            c.uniform(ref, 'u_c', [a.center[0] - w.x, a.center[1] - w.y, a.radius, a.depth]);
            c.uniform(ref, 'u_a', [a.start, a.sweep, 0, 0]);
            c.uniform(ref, 'u_t', [a.ticks || 12, 0, 0, 0]);
        } else if (w.type === 'radar') {
            // the Radar theme's rev gauge (shaders.js RADAR): "radar" { center [x, y] (target px), radius }, the revs of "rpmMax" (10000) and the load (powerPct) are the live values
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_c', [w.radar.center[0] - w.x, w.radar.center[1] - w.y, w.radar.radius, 0]);
            c.uniform(ref, 'u_s', [0, 0, 0, 0]);
            c.uniform(ref, 'u_tint', [w.tint || 0]);
        } else if (w.type === 'neonarc') {
            // a big neon arc (shaders.js NEONARC): "ellipse" { center [x, y] (target px), axes [a, b], half (px, the part that shows), core }
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_e', [w.ellipse.center[0] - w.x, w.ellipse.center[1] - w.y, w.ellipse.axes[0], w.ellipse.axes[1]]);
            c.uniform(ref, 'u_f', [w.ellipse.half, w.ellipse.core === undefined ? 1 : w.ellipse.core, 0, 0]);
            c.uniform(ref, 'u_tint', [w.tint || 0]);
        } else if (w.type === 'neonlamp') {
            // neon lines (shaders.js NEONLAMP): "chains" [[[x, y, width, brightness (negative: amber)], ...], ...] in target px (at most 28 vertices in all; a chain's
            // first vertex only starts it), "rings" [[x, y, radius, width (100 and over: a hexagon), brightness] x4], "fill" [[x, y] x8] (a dark glossy body), "haze" (0..1)
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const vs = [];
            (w.chains || []).forEach((ch) => ch.forEach((v, i) => { if (vs.length < 28) vs.push([v[0] - w.x, v[1] - w.y, i === 0 ? 0 : v[2], v[3]]); }));
            const nv = vs.length;
            while (vs.length < 28) vs.push([0, 0, 0, 0]);
            c.uniform(ref, 'u_vx', vs.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
            const rg = [], rb = [];
            for (let i = 0; i < 4; i++) {
                const g = (w.rings || [])[i];
                rg.push(g ? [g[0] - w.x, g[1] - w.y, g[2], g[3]] : [0, 0, 0, 0]);
                rb.push(g ? g[4] : 0);
            }
            c.uniform(ref, 'u_r', rg.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
            c.uniform(ref, 'u_rb', rb.reduce((a, v) => a.concat([v, 0, 0, 0]), []), { type: 'vec4' });
            const fl = (w.fill || []).slice(0, 8).map((q) => [q[0] - w.x, q[1] - w.y, 0, 0]);
            const nf = fl.length;
            while (fl.length < 8) fl.push([0, 0, 0, 0]);
            c.uniform(ref, 'u_f', fl.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
            c.uniform(ref, 'u_n', [nv, Math.min(4, (w.rings || []).length), w.haze || 0, nf]);
            c.uniform(ref, 'u_t', [0]);
            c.uniform(ref, 'u_tint', [w.tint || 0]);
        } else if (w.type === 'dewdrops') {
            // the Dewdrop theme's rings of water drops (shaders.js DEWDROPS): "drops" { center [x, y] (target px), rings [[outer radius, inner radius, drops per ring, biggest drop radius], [rings (at most 6), seconds a drop takes to travel, wobble, 1: outwards from the speed (0: inwards)], [0..], [0..]] }
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_c', [w.drops.center[0] - w.x, w.drops.center[1] - w.y, 0, 0]);
            c.uniform(ref, 'u_ring', w.drops.rings.reduce((a, r) => a.concat(r), []), { type: 'vec4' });
        } else if (w.type === 'slant') {
            // a slanted glass panel (shaders.js SLANT): "line" [x0, y0, x1, y1] in target px (the panel is to its right), "fill" [r, g, b, strength], "edge" [strength, width]
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_l', [w.line[0] - w.x, w.line[1] - w.y, w.line[2] - w.x, w.line[3] - w.y]);
            c.uniform(ref, 'u_f', w.fill);
            c.uniform(ref, 'u_e', [w.edge[0], w.edge[1], 0, 0]);
        } else if (w.type === 'rails') {
            // the rails into the ring (shaders.js RAILS), both sides at once: "segs" four [x0, y0, x1, y1] in the left side's target px (the first two
            // are the outer rail, which turns red over "red" px towards the edge), "width"
            c.uniform(ref, 'u_size', [w.w, w.h]);
            w.segs.forEach((g, i) => c.uniform(ref, 'u_s' + i, [g[0] - w.x, g[1] - w.y, g[2] - w.x, g[3] - w.y]));
            c.uniform(ref, 'u_r', [w.red || 150, w.width || 1.6, 0, 0]);
        } else if (w.type === 'beam') {
            // a light curtain that follows the revs (shaders.js BEAM), drawn in the LEFT side's coordinates ("mirror": the right side): "rail" y, "edge"
            // [top y, bottom y], "floor" [x0, y0, x1, y1], "tip" x, "marks" [[thousand rpm, edge x], ...], "red" [x of the 7, x of the 8]: it turns violet, then red, over that stretch
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_a', [0, w.rail - w.y, w.edge[0] - w.y, w.edge[1] - w.y]);
            c.uniform(ref, 'u_b', [w.floor[0], w.floor[1] - w.y, w.floor[2], w.floor[3] - w.y]);
            c.uniform(ref, 'u_c', [w.red[0], w.mirror ? 1 : 0, w.tip, w.red[1]]);
        } else if (w.type === 'segarc') {
            // the Arc Digital theme's rev arc (shaders.js SEGARC): "center" [x, y] (target px), "radii" [slat in, slat out, tick in, tick out],
            // "tick" [half tick length, width, red block reach], "zones" [yellow, orange, red from, end] (thousands), "angles" degrees at 0..10 thousand
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_c', [w.center[0] - w.x, w.center[1] - w.y]);
            c.uniform(ref, 'u_r', w.radii);
            c.uniform(ref, 'u_t', [w.tick[0], w.tick[1], w.tick[2], 0]);
            c.uniform(ref, 'u_z', w.zones);
            const ang = w.angles.map((d) => d * Math.PI / 180);
            while (ang.length < 12) ang.push(ang[ang.length - 1] + 0.2);
            c.uniform(ref, 'u_ang', ang, { type: 'float' });
            c.uniform(ref, 'u_rv', [0]);
        } else if (w.type === 'gdial') {
            // the Glass theme's dial (shaders.js GDIAL): "rings" [outer white, glass inner, glass outer, ticks outer], "start" / "sweep", "tail" (comet degrees), "majors" / "minors" /
            // "tickLen", "level" { radius, width, start, sweep, signal, min, max }, "redBand" [from, to] (fractions), "needle" { length, tail, width }, "glow" rgb
            const rgb = (a) => a.map((v) => v / 255);
            const lv = w.level || { radius: 0, width: 0, start: 0, sweep: 0 };
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_c', w.rings);
            c.uniform(ref, 'u_a', [w.start, w.sweep, 0, w.tail]);
            c.uniform(ref, 'u_t', [w.majors, w.minors, w.tickLen[0], w.tickLen[1]]);
            c.uniform(ref, 'u_ga', [lv.radius, lv.width, lv.start, lv.sweep]);
            const rb = w.redBand || [0, 0];
            c.uniform(ref, 'u_gv', [0, rb[0], rb[1], w.needle.length]);
            c.uniform(ref, 'u_nd', [w.needle.tail, w.needle.width, w.redDash || 4, 0]);
            c.uniform(ref, 'u_gl', rgb(w.glow));
        } else if (w.type === 'gpoly') {
            // soft polygons with a vertical gradient plus glowing lines (shaders.js GPOLY): "polys" [{ pts, top, bottom, rgba [r, g, b, a] x2, fade }], "lines", "hole"
            const polys = (w.polys || []).slice(0, 7), pv = [], pn = [], pt = [], pb = [];
            polys.forEach((p) => {
                const pts = p.pts.slice(0, 8);
                pts.forEach((q) => pv.push(q[0] - w.x, q[1] - w.y)); for (let i = pts.length; i < 8; i++) pv.push(0, 0);
                pn.push(pts.length, p.top - w.y, p.bottom - w.y, p.fade || 0);
                pt.push(p.topColor[0] / 255, p.topColor[1] / 255, p.topColor[2] / 255, p.topColor[3]);
                pb.push(p.bottomColor[0] / 255, p.bottomColor[1] / 255, p.bottomColor[2] / 255, p.bottomColor[3]);
            });
            while (pv.length < 112) pv.push(0);
            while (pn.length < 28) pn.push(0);
            while (pt.length < 28) pt.push(0);
            while (pb.length < 28) pb.push(0);
            const lines = (w.lines || []).slice(0, 16), ln = [], lc = [];
            lines.forEach((l) => { ln.push(l.seg[0] - w.x, l.seg[1] - w.y, l.seg[2] - w.x, l.seg[3] - w.y); lc.push(l.color[0] / 255, l.color[1] / 255, l.color[2] / 255, l.half); });
            while (ln.length < 64) ln.push(0);
            while (lc.length < 64) lc.push(0);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_pv', pv, { type: 'vec2' });
            c.uniform(ref, 'u_pn', pn, { type: 'vec4' });
            c.uniform(ref, 'u_pt', pt, { type: 'vec4' });
            c.uniform(ref, 'u_pb', pb, { type: 'vec4' });
            c.uniform(ref, 'u_ln', ln, { type: 'vec4' });
            c.uniform(ref, 'u_lc', lc, { type: 'vec4' });
            c.uniform(ref, 'u_cnt', [polys.length, lines.length, 0, 0]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_hr', [this._holeRadius(w)]);
        } else if (w.type === 'wdial') {
            // the E46 theme's white dial (shaders.js WDIAL): "rings" [bezel, face, scale line, hub], "start" / "sweep", "needleLength", "notch" [major intervals, minors, depth, half width deg],
            // "inner" { radius, start, sweep, ticks, minors, majorLen, minorLen } (the mph arc), "zones" [{ from, to, color }] (fractions of the sweep), "band", "gap", "dashes", "cap" (deg), "needleColor"
            const rgb = (a) => a.map((v) => v / 255);
            const inn = w.inner, z = w.zones || [];
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_c', w.rings);
            c.uniform(ref, 'u_a', [w.start, w.sweep, 0, w.needleLength]);
            c.uniform(ref, 'u_n', w.notch);
            c.uniform(ref, 'u_i', inn ? [inn.radius, inn.start, inn.sweep, inn.ticks] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_i2', inn ? [inn.minors, inn.majorLen, inn.minorLen, 1] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_z', z[0] ? [z[0].from, z[0].to, 0, 0] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_z2', z[1] ? [z[1].from, z[1].to, 0, 0] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_zc', rgb((z[0] || { color: [0, 0, 0] }).color));
            c.uniform(ref, 'u_zc2', rgb((z[1] || { color: [0, 0, 0] }).color));
            c.uniform(ref, 'u_h', [w.cap, w.band, w.gap, w.dashes ? 1 : 0]);
            c.uniform(ref, 'u_nc', rgb(w.needleColor));
            c.uniform(ref, 'u_cut', [w.cut === undefined ? 100000 : w.cut, w.chamfer === undefined ? 100000 : w.chamfer]);
            c.uniform(ref, 'u_lt', w.line || [0, w.sweep + 0.4]);
        } else if (w.type === 'wgauge') {
            // a small white gauge (shaders.js WGAUGE): "pivot" [x, y] (target px), "arc" { radius, half, start, sweep }, "ticks" { angles, length, width }, "blocks" [{ from, to, rin, rout, color }],
            // "face" { center, radius, clipY, rim } (omitted: only the arc, ticks and needle), "needle" { length, from, to, signal, min, max } (angles at the signal's min and max), "pivotRadius"
            const rgb = (a) => a.map((v) => v / 255);
            const ar = w.arc, tk = w.ticks, bl = w.blocks || [], f = w.face;
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_pv', [w.pivot[0] - w.x, w.pivot[1] - w.y, ar.radius, ar.half]);
            c.uniform(ref, 'u_ar', [ar.start, ar.sweep, w.needle.from, w.needle.length]);
            const ac = ar.center || w.pivot;
            c.uniform(ref, 'u_ac', [ac[0] - w.x, ac[1] - w.y, ar.hook || 0, ar.hook ? 1 : 0]);
            c.uniform(ref, 'u_tk', [tk.angles.length, tk.length, tk.width, w.pivotRadius]);
            const ta = tk.angles.slice(0, 8); while (ta.length < 8) ta.push(0);
            c.uniform(ref, 'u_ta', ta, { type: 'vec4' });
            const bb = (b) => (b ? [b.from, b.to, b.rin, b.rout] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_b0', bb(bl[0]));
            c.uniform(ref, 'u_b1', bb(bl[1]));
            c.uniform(ref, 'u_c0', rgb(bl[0] ? bl[0].color : [0, 0, 0]));
            c.uniform(ref, 'u_c1', rgb(bl[1] ? bl[1].color : [0, 0, 0]));
            c.uniform(ref, 'u_f', f ? [f.center[0] - w.x, f.center[1] - w.y, f.radius, 1] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_fc', f ? [f.clipY - w.y, f.rim, 0, 1] : [0, 0, 0, 0]);
        } else if (w.type === 'eside') {
            // a side gauge (shaders.js ESIDE): "center" [x, y] (target px), "radius", "half", "start" / "sweep", "needle" { inner, outer, half, glow }, "ticks" { n, every, long, short }, "block" [from, to, rin, rout] (red), "fill" { inner }
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_c', [w.center[0] - w.x, w.center[1] - w.y, w.radius, w.half]);
            c.uniform(ref, 'u_a', [w.start, w.sweep, 0, w.needle.outer]);
            c.uniform(ref, 'u_t', [w.ticks.n, w.ticks.every, w.ticks.long, w.ticks.short]);
            c.uniform(ref, 'u_n', [w.needle.inner, w.needle.half, w.needle.glow, w.fill ? 1 : 0]);
            c.uniform(ref, 'u_r', w.block || [0, 0, 0, 0]);
            c.uniform(ref, 'u_f', [w.fill ? w.fill.inner : 0, 0, 0, 0]);
        } else if (w.type === 'e36dash') {
            // the E36 cluster (tools/gen_e36.py): every position in target px, the layer's own top-left in u_origin
            const pad = (arr, n, fill) => { const out = arr.slice(0, n); while (out.length < n) out.push(fill); return out; };
            const flat = (rows) => [].concat.apply([], rows);
            const F = w.face, D = pad(w.dials || [], 4, null);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_origin', [w.x, w.y]);
            // "needleColor": another role for the needles (the M3 face's red ones)
            c.uniform(ref, 'u_col', flat(E36_ROLES.map((r) => rgb(color(t, r === 'needle' && w.needleColor ? w.needleColor : r)))), { type: 'vec3' });
            c.uniform(ref, 'u_face', F.box);
            c.uniform(ref, 'u_faceB', [F.radius, F.arch[0], F.arch[1], F.arch[2]]);
            c.uniform(ref, 'u_bezel', [F.bezel || 0]);
            c.uniform(ref, 'u_dial', flat(D.map((d) => (d ? [d.c[0], d.c[1], d.r, d.cut || 0] : [0, 0, 0, 0]))), { type: 'vec4' });
            c.uniform(ref, 'u_piv', flat(D.map((d) => (d ? [d.pivot[0], d.pivot[1]] : [0, 0]))), { type: 'vec2' });
            const R = this._e36Revs(w);
            const T = pad((w.ticks || []).concat(R.ticks), 10, null);    // [dial, first angle, last angle, count, outer r, length, width]
            c.uniform(ref, 'u_tick', flat(T.map((g) => (g ? [g[1], g[2], g[3], g[4]] : [0, 0, 0, 0]))), { type: 'vec4' });
            c.uniform(ref, 'u_tickB', flat(T.map((g) => (g ? [g[5], g[6], g[0], 0] : [0, 0, -1, 0]))), { type: 'vec4' });
            const Z = pad((w.zones || []).concat(R.zones), 6, null);    // [dial, from angle, to angle, inner r, outer r, colour, stripes]
            c.uniform(ref, 'u_zone', flat(Z.map((z) => (z ? [z[1], z[2], z[3], z[4]] : [0, 0, 0, 0]))), { type: 'vec4' });
            c.uniform(ref, 'u_zoneB', flat(Z.map((z) => (z ? [z[0], E36_ZONE_COLORS.indexOf(z[5]) + 4 * (z[6] || 0)] : [-1, -1]))), { type: 'vec2' });
            const Wn = pad(w.windows || [], 3, null);   // [x, y, w, h, radius]
            c.uniform(ref, 'u_win', flat(Wn.map((g) => (g ? g.slice(0, 4) : [0, 0, 0, 0]))), { type: 'vec4' });
            c.uniform(ref, 'u_winR', Wn.map((g) => (g ? g[4] : 0)));
            c.uniform(ref, 'u_light', [this.nightOn ? 0 : 1]);     // the glass's glare by day only
            c.uniform(ref, 'u_strip', flat(pad(w.strips || [], 3, [0, 0, 0, 0])), { type: 'vec4' });
            c.uniform(ref, 'u_stripR', [w.stripR || 0]);
        } else if (w.type === 'e36econ') {
            // the E36 economy (or the M3's oil temperature) gauge: its own small layer over the rev counter's lower cut
            const E = w.econ, T = w.tach, tk = E.ticks.slice(0, 16);     // [x0, y0, x1, y1, width]
            while (tk.length < 16) tk.push([0, 0, 0, 0, 0]);
            const ch = E.cham || [-1e5, 0, 1e5, 0];
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_origin', [w.x, w.y]);
            c.uniform(ref, 'u_mark', rgb(color(t, 'mark')));
            c.uniform(ref, 'u_line', rgb(color(t, 'face')));
            c.uniform(ref, 'u_econ', [0, 0, 0, E.top]);
            c.uniform(ref, 'u_cham', ch);
            c.uniform(ref, 'u_tach', [T[0], T[1], T[2], T[3] || 1e5]);
            c.uniform(ref, 'u_econT', [].concat.apply([], tk.map((k) => k.slice(0, 4))), { type: 'vec4' });
            c.uniform(ref, 'u_econW', tk.map((k) => k[4]), { type: 'vec4' });
        } else if (w.type === 'e36needles') {
            // the E36 needles, on top of the face, the economy gauge and the print: the four dials' and the economy's
            // (or the M3's oil gauge's), in its window ("econ": pivot, len, width, top, cham, tach)
            const flat = (rows) => [].concat.apply([], rows);
            const D = [0, 1, 2, 3].map((i) => (w.dials || [])[i]), E = w.econ, T = E ? E.tach : null;
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_origin', [w.x, w.y]);
            c.uniform(ref, 'u_col', flat([w.needleColor || 'needle', 'hub', 'bezel'].map((r) => rgb(color(t, r)))), { type: 'vec3' });
            c.uniform(ref, 'u_piv', flat(D.map((d) => (d ? [d.pivot[0], d.pivot[1], d.hub, d.tail || 0] : [0, 0, 0, 0]))), { type: 'vec4' });
            c.uniform(ref, 'u_ndl', flat(D.map((d) => (d ? [d.needle[0], d.needle[1]] : [0, 0]))), { type: 'vec2' });
            c.uniform(ref, 'u_econ', E ? [E.pivot[0], E.pivot[1], E.len, E.top] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_cham', (E && E.cham) || [-1e5, 0, 1e5, 0]);
            c.uniform(ref, 'u_tach', T ? [T[0], T[1], T[2], T[3] || 1e5] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_light', [this.nightOn ? 0 : 1]);     // softer needle shadows at night
            x.econ = new e36.Smooth(1000);
        } else if (w.type === 'vdash') {
            // the bracket lines (target px): [x0, y0, x1, y1, width, brightness 0..1]
            const seg = [], segW = [];
            (w.segs || []).slice(0, 20).forEach((g) => {
                seg.push(g[0] - w.x, g[1] - w.y, g[2] - w.x, g[3] - w.y);
                segW.push(Math.max(1, Math.floor(g[4] || 2)) + Math.min(0.99, Math.max(0, isNum(g[5]) ? g[5] : 0.99)));
            });
            const nseg = segW.length;
            while (seg.length < 80) seg.push(0);
            while (segW.length < 20) segW.push(0);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_seg', seg, { type: 'vec4' });
            c.uniform(ref, 'u_segW', segW, { type: 'float' });
            c.uniform(ref, 'u_nseg', [nseg]);
            const T = w.tach;      // [cx, cy, inner r, outer r, start deg, sweep deg, segments]
            c.uniform(ref, 'u_tach', [T[0] - w.x, T[1] - w.y, T[2], T[3]]);
            c.uniform(ref, 'u_redFrom', [this._redMarks(VDASH_RPM)[0]]);
            const rc = [];
            [0, 1, 2, 3].forEach((i) => { const g = (w.rings || [])[i]; rc.push.apply(rc, g && g.color ? g.color : [1, 1, 1]); });
            c.uniform(ref, 'u_ringC', rc, { type: 'vec3' });
            const pn = w.panel, vn = w.vinyl, pr = w.prog;
            c.uniform(ref, 'u_panel', pn ? [pn[0] - w.x, pn[1] - w.y, pn[2], pn[3]] : [0, 0, 0, 0]);
            x.vinyl = vn ? [vn[0] - w.x, vn[1] - w.y, vn[2]] : [0, 0, 0];
            x.prog = pr ? [pr[0] - w.x, pr[1] - w.y, pr[2]] : [0, 0, 0];
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeC', [isNum(w.holeCut) ? w.holeCut : 40]);
        } else if (w.type === 'mdash') {
            const ty = w.tyres || [0, 0, 0], L = w.gaugeL || {}, R = w.gaugeR || {}, b = w.blade || {};
            const bars = Array.isArray(w.segbars) ? w.segbars.slice(0, 4) : [];
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_card', w.card || [0, 0, 0, 0]);
            c.uniform(ref, 'u_cardTop', w.cardTop || [0, 0, -99999]);
            c.uniform(ref, 'u_cardCutR', w.cardCutR || [0, 0, 0]);
            c.uniform(ref, 'u_cardFill', [isNum(w.cardFill) ? w.cardFill : 0]);
            c.uniform(ref, 'u_blade', [isNum(b.xm) ? b.xm - w.x : 99999, (b.ym || 0) - w.y, b.kTop || 0, b.kBot || 0]);
            c.uniform(ref, 'u_bladeB', [b.round || 40, isNum(w.bladeGap) ? w.bladeGap : 14]);
            c.uniform(ref, 'u_line', w.line || [0, -99, 0, 1]);
            c.uniform(ref, 'u_tyre', [ty[0] - w.x, ty[1] - w.y, ty[2] || 0]);
            c.uniform(ref, 'u_mark', w.mark && !this._cameraOn() ? w.mark : [0, 0, 0]);   // no M stripes where the driver camera sits
            c.uniform(ref, 'u_red', rgb(t.hot));
            [0, 1, 2, 3].forEach((i) => {
                const s = bars[i];
                c.uniform(ref, 'u_seg' + i, s ? [s.x - w.x, s.y - w.y, s.w, s.h] : [0, 0, 0, 0]);
            });
            c.uniform(ref, 'u_segMax', [0, 1, 2, 3].map((i) => (bars[i] && bars[i].max) || 1));
            c.uniform(ref, 'u_segSlant', [isNum(w.segSlant) ? w.segSlant : 9]);
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeR', [this._holeRadius(w)]);
            c.uniform(ref, 'u_style', [w.style === 'm3' ? 1 : 0]);   // the M3's spine + tick ladder instead of the M8's bezel
            c.uniform(ref, 'u_inner', [isNum(w.inner) ? w.inner : 180]);   // >180 = a slimmer band
            c.uniform(ref, 'u_band', [isNum(w.band) ? w.band : 9]);   // the M3 cell's width px
            c.uniform(ref, 'u_fillOnly', [w.fillOnly ? 1 : 0]);
            c.uniform(ref, 'u_level', [isNum(w.level) ? w.level : 1.2]);
            x.gauges = [['u_gaugeL', L], ['u_gaugeR', R]];
            x.bars = bars;
        } else if (w.type === 'mtach') {
            const max = w.max || 8000, marks = this._redMarks(max);
            // A layout may place the red band itself (`redFrom`, 0..1 along the dial), for dials whose
            // scale does not follow the car's redline setting; otherwise the setting decides.
            const redFrom = isNum(w.redFrom) ? w.redFrom : marks[0];
            const orange = isNum(w.redFrom) ? w.redFrom - 700 / max : marks[1];
            const right = w.side === 'right';
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_side', [right ? 1 : -1]);
            c.uniform(ref, 'u_geoA', [w.y0 - w.y, w.y8 - w.y, w.ym - w.y, right ? w.x + w.w - w.xm : w.xm - w.x]);
            c.uniform(ref, 'u_geoB', [w.kTop, w.kBot, w.round || 40]);
            c.uniform(ref, 'u_wid', [w.wBot, w.wTop, w.wBend || 0]);
            c.uniform(ref, 'u_ticks', [max / 1000]);
            c.uniform(ref, 'u_orange', [orange]);
            c.uniform(ref, 'u_redFrom', [redFrom]);
            c.uniform(ref, 'u_red', rgb(t.hot));
            c.uniform(ref, 'u_style', [w.style === 'm3' ? 1 : (w.style === 'needle' ? 2 : 0)]);   // 0 M8, 1 M3, 2 needle only
        }
        else if (w.type === 'grid') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_step', [w.step || 50]);
            c.uniform(ref, 'u_major', [w.major || 2]);
            c.uniform(ref, 'u_minor', rgba([255, 255, 255, 90]));
            c.uniform(ref, 'u_majorC', rgba([0, 255, 140, 255]));
        } else if (w.type === 'stripe') this._paintStripe(x);
        else if (w.type === 'scale') this._paintScale(x);
        else if (w.type === 'shiftbar') {
            const max = this._barMax(), red = this.setting('redline');
            const midAt = t.bar.midAt === 'shift' ? (red - 1500) / max : t.bar.midAt;
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const wg = this._wings(w);         // driver camera wings: half the segments on each side
            c.uniform(ref, 'u_segs', [wg ? Math.round((w.segments || 40) / 2) : w.segments || 40]);
            c.uniform(ref, 'u_skip', wg ? [wg.s, wg.e] : [0, 0]);
            c.uniform(ref, 'u_low', rgb(t.bar.low));
            c.uniform(ref, 'u_mid', rgb(t.bar.mid));
            c.uniform(ref, 'u_high', rgb(t.bar.high));
            c.uniform(ref, 'u_midAt', [midAt]);
            c.uniform(ref, 'u_highAt', [(red - 500) / max]);
            c.uniform(ref, 'u_track', rgba(t.track));
            c.uniform(ref, 'u_flash', [0]);
        } else if (w.type === 'gmeter') {
            // 14 uniform vectors (shaders.js gmeter): u_geo [w, h, range, step] and u_dot [x, y, trail points, envelope
            // on] go from the update below; the dot's amber [255, 176, 40] and its 0.5 / 0.8 g marks are constants in the shader;
            // the envelope is the R8 asset _gEnvAsset() bound to u_env
            const L = color(t, w.line || 'dim');
            c.uniform(ref, 'u_line', rgba([L[0], L[1], L[2], isNum(w.lineAlpha) ? w.lineAlpha : 150]));
            c.uniform(ref, 'u_c1', rgb(color(t, w.dot || 'fg')));
            c.uniform(ref, 'u_c3', rgb(t.hot));
            c.uniform(ref, 'u_envC', rgb(color(t, w.envColor || 'fg')));
            c.uniform(ref, 'u_trail', new Array(32).fill(0), { type: 'vec4' });
            x.gEnv = this._gEnvAsset(x);
            if (x.gEnv) c.bind(ref, 'u_env', x.gEnv);
        } else if (w.type === 'revarc') {
            const max = this._barMax(), red = this.setting('redline');
            const midAt = t.bar.midAt === 'shift' ? (red - 1500) / max : t.bar.midAt;
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_profile', w.raceProfile || [0, 0, 0, 0]);
            c.uniform(ref, 'u_center', w.center);
            c.uniform(ref, 'u_r', [w.r]);
            c.uniform(ref, 'u_w', [w.band || 40]);
            c.uniform(ref, 'u_start', [w.start * Math.PI / 180]);
            c.uniform(ref, 'u_sweep', [w.sweep * Math.PI / 180]);
            const wa = this._arcWing(w);       // driver camera wings: half the segments on each side
            c.uniform(ref, 'u_segs', [wa ? Math.round((w.segments || 30) / 2) : w.segments || 30]);
            c.uniform(ref, 'u_wing', [wa]);
            c.uniform(ref, 'u_low', rgb(t.bar.low));
            c.uniform(ref, 'u_mid', rgb(t.bar.mid));
            c.uniform(ref, 'u_high', rgb(t.bar.high));
            c.uniform(ref, 'u_midAt', [midAt]);
            c.uniform(ref, 'u_highAt', [(red - 500) / max]);
            c.uniform(ref, 'u_track', rgba(t.track));
            c.uniform(ref, 'u_flash', [0]);
            c.uniform(ref, 'u_value', [0]);
        } else if (w.type === 'meter') {
            const cs = w.colors || ['fg', 'fg', 'hot'];
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_segs', [w.segments || 20]);
            c.uniform(ref, 'u_gap', [isNum(w.gap) ? w.gap : 4]);
            c.uniform(ref, 'u_vertical', [w.vertical ? 1 : 0]);
            c.uniform(ref, 'u_c1', rgb(color(t, cs[0])));
            c.uniform(ref, 'u_c2', rgb(color(t, cs[1] || cs[0])));
            c.uniform(ref, 'u_c3', rgb(color(t, cs[2] || cs[1] || cs[0])));
            c.uniform(ref, 'u_at', w.at || [1, 1]);
            c.uniform(ref, 'u_track', rgba(color(t, w.trackColor || 'track')));
            c.uniform(ref, 'u_peak', [-1]);
            c.uniform(ref, 'u_peakC', rgb(color(t, w.peakColor || 'fg')));
        } else if (w.type === 'arc') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_peak', [-1]);
            c.uniform(ref, 'u_peakC', rgb(color(t, w.peakColor || 'fg')));
            c.uniform(ref, 'u_color', rgb(color(t, w.color || 'arc')));
            c.uniform(ref, 'u_track', rgba(t.track));
            c.uniform(ref, 'u_width', [w.width || 7]);
            c.uniform(ref, 'u_start', [(w.start === undefined ? 225 : w.start) * Math.PI / 180]);
            c.uniform(ref, 'u_sweep', [(w.sweep === undefined ? 270 : w.sweep) * Math.PI / 180]);
        } else if (w.type === 'segbar') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_segs', [w.max]);
            c.uniform(ref, 'u_on', rgba(color(t, w.color || 'hot')));
            c.uniform(ref, 'u_offC', rgba(color(t, 'track')));
            c.uniform(ref, 'u_slant', [w.slant || 0]);
        } else if (w.type === 'revbar') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_top', [w.top || 8]);
            c.uniform(ref, 'u_barH', [w.barH]);
            c.uniform(ref, 'u_slant', [w.slant || 12]);
            c.uniform(ref, 'u_max', [this._barMax(w)]);
            c.uniform(ref, 'u_red', [this.setting('redline')]);
            c.uniform(ref, 'u_from', rgb(t.rev.from));
            c.uniform(ref, 'u_to', rgb(t.rev.to));
            c.uniform(ref, 'u_hot', rgb(t.hot));
            c.uniform(ref, 'u_track', rgba(t.track));
            c.uniform(ref, 'u_tick', rgba(t.dim));
            c.uniform(ref, 'u_fg', rgba(t.fg));
        } else if (w.type === 'lights') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            // driver camera wings: half the lights (and the blue tail) on each side, filling in towards the camera
            const wg = this._wings(w), n = w.count || 12;
            c.uniform(ref, 'u_n', [wg ? Math.ceil(n / 2) : n]);
            c.uniform(ref, 'u_tail', [wg ? Math.ceil((w.tail || 0) / 2) : w.tail || 0]);
            c.uniform(ref, 'u_skip', wg ? [wg.s, wg.e] : [0, 0]);
            // a holiday string of bulbs (hud_holiday.js "lightBulbs" [red, green, gold, blue]): u_round 2 = round lights in
            // those colours in turn, through the same four colour uniforms
            const B = t.lightBulbs;
            c.uniform(ref, 'u_round', [B ? 2 : w.round ? 1 : 0]);
            c.uniform(ref, 'u_green', rgb(B ? B[1] : LIGHTS.green));
            c.uniform(ref, 'u_yellow', rgb(B ? B[2] : LIGHTS.yellow));
            c.uniform(ref, 'u_red', rgb(B ? B[0] : LIGHTS.red));
            c.uniform(ref, 'u_blue', rgb(B ? B[3] : LIGHTS.blue));
            c.uniform(ref, 'u_off', [w.off === undefined ? 0.14 : w.off]);
        } else if (w.type === 'ribbon') {
            const R = t.ribbon || { stops: [t.fg, t.fg, t.fg, t.hot, t.hot], at: [0.5, 0.8, 0.9, 1] };
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_org', [w.x, w.y]);
            c.uniform(ref, 'u_curve', w.curve.concat([this._cameraOn() ? w.dip || 0 : 0]));
            c.uniform(ref, 'u_span', w.span);
            [0, 1, 2, 3, 4].forEach((i) => c.uniform(ref, 'u_c' + i, rgb(R.stops[i])));
            c.uniform(ref, 'u_at', R.at);
            c.uniform(ref, 'u_track', rgba(t.track));
            c.uniform(ref, 'u_dot', rgb(t.dim));
            c.uniform(ref, 'u_red', rgb(t.hot));
            c.uniform(ref, 'u_wire', rgb(t.wire || t.dim));
            c.uniform(ref, 'u_n', [this._barMax() / 1000]);
            c.uniform(ref, 'u_bulbs', [t.bulbs ? 1 : 0]);
            c.uniform(ref, 'u_value', [0]);
            c.uniform(ref, 'u_flash', [0]);
        } else if (w.type === 'deco') {
            const D = t.decoColors || [t.accent, t.fg, t.dim], keep = (w.keep || []).slice(0, 4);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_mode', [t.deco || 0]);
            c.uniform(ref, 'u_bg', rgba(color(t, w.color || 'bg')));
            c.uniform(ref, 'u_a', rgb(D[0]));
            c.uniform(ref, 'u_b', rgb(D[1]));
            c.uniform(ref, 'u_c', rgb(D[2]));
            c.uniform(ref, 'u_pill', w.pill ? [w.pill[0] - w.x, w.pill[1] - w.y, w.pill[2], w.pill[3]] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_pc', rgb(color(t, 'accent')));
            [0, 1, 2, 3].forEach((i) => {
                const k = keep[i];
                c.uniform(ref, 'u_k' + i, k ? [k[0] - w.x, k[1] - w.y, k[2] - w.x, k[3] - w.y] : [0, 0, 0, 0]);
            });
        } else if (w.type === 'fill') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_color', rgba(color(t, w.color || 'bg')));
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeR', [this._holeRadius(w)]);
            // "glow" { center, radii, color }: a soft light added to the fill (M Dials' slate background, lighter low in the middle)
            const g = w.glow;
            c.uniform(ref, 'u_glow', g ? [g.center[0] - w.x, g.center[1] - w.y, g.radii[0], g.radii[1]] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_glowC', g ? g.color.map((v) => v / 255) : [0, 0, 0]);
            const g2 = w.glow2;
            c.uniform(ref, 'u_glow2', g2 ? [g2.center[0] - w.x, g2.center[1] - w.y, g2.radii[0], g2.radii[1]] : [0, 0, 0, 0]);
            c.uniform(ref, 'u_glowC2', g2 ? g2.color.map((v) => v / 255) : [0, 0, 0]);
        } else if (w.type === 'box') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_fill', rgba(color(t, w.fill || 'panel')));
            c.uniform(ref, 'u_line', rgba(color(t, w.line || 'line')));
            c.uniform(ref, 'u_head', rgba(color(t, w.headColor || 'head')));
            c.uniform(ref, 'u_headH', [w.head || 0]);
            c.uniform(ref, 'u_border', [w.border === undefined ? 2 : w.border]);
            c.uniform(ref, 'u_radius', [w.radius || 0]);
        } else if (w.type === 'swatch') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_n', [w.steps || 11]);
        } else if (w.type === 'swatchimg') this._blit(x, null, calibration.swatchImage(w.w, w.h, w.steps || 11));
        else if (w.type === 'boxes') {
            // the box list goes up as two vec4 arrays (x, y, w, h and headH, border, radius, headKind), 12 slots
            const list = (Array.isArray(w.boxes) ? w.boxes : []).filter((b) => b && isNum(b.x) && isNum(b.y) && isNum(b.w) && isNum(b.h)
                && !(b.toggle && !this._toggleOn(b.toggle))).slice(0, 12);
            const rects = [], styles = [];
            for (let i = 0; i < 12; i++) {
                const b = list[i];
                rects.push(b ? b.x - w.x : 0, b ? b.y - w.y : 0, b ? b.w : 0, b ? b.h : 0);
                styles.push(b ? b.head || 0 : 0, b ? (b.border === undefined ? 2 : b.border) : 0, b ? b.radius || 0 : 0, b && b.headColor === 'accent' ? 1 : 0);
            }
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_bg', rgba(color(t, w.color || 'bg')));
            c.uniform(ref, 'u_hole', this._hole(w));
            c.uniform(ref, 'u_holeR', [this._holeRadius(w)]);
            c.uniform(ref, 'u_n', [list.length]);
            c.uniform(ref, 'u_box', rects, { type: 'vec4' });
            c.uniform(ref, 'u_boxStyle', styles, { type: 'vec4' });
            c.uniform(ref, 'u_fill', rgba(color(t, w.fill || 'panel')));
            c.uniform(ref, 'u_line', rgba(color(t, w.line || 'line')));
            c.uniform(ref, 'u_head', rgba(color(t, w.head || 'head')));
            c.uniform(ref, 'u_accent', rgba(color(t, w.accent || 'accent')));
        } else if (w.type === 'tiles') {
            const list = this._tiles(w), rects = [];
            for (let i = 0; i < TILE_MAX; i++) {
                const b = list[i];
                rects.push(b ? b.x - w.x : 0, b ? b.y - w.y : 0, b ? b.w : 0, b ? b.h : 0);
            }
            const zc = w.colors || ['bar1', 'bar2', 'hot'];
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_bg', rgba(color(t, w.color || 'bg')));
            c.uniform(ref, 'u_n', [list.length]);
            c.uniform(ref, 'u_tile', rects, { type: 'vec4' });
            c.uniform(ref, 'u_geo', [isNum(w.radius) ? w.radius : 8, isNum(w.border) ? w.border : 1.5, isNum(w.strip) ? w.strip : 3, w.barH || 6]);
            c.uniform(ref, 'u_fill', rgba(color(t, w.fill || 'panel')));
            c.uniform(ref, 'u_warn', rgba(color(t, w.warn || 'warn')));
            c.uniform(ref, 'u_line', rgba(color(t, w.line || 'line')));
            c.uniform(ref, 'u_track', rgba(color(t, w.trackColor || 'track')));
            c.uniform(ref, 'u_accent', rgb(color(t, w.accent || 'accent')));
            c.uniform(ref, 'u_c1', rgb(color(t, zc[0])));
            c.uniform(ref, 'u_c2', rgb(color(t, zc[1] || zc[0])));
            c.uniform(ref, 'u_c3', rgb(color(t, zc[2] || zc[1] || zc[0])));
            c.uniform(ref, 'u_at', w.at || [0.6, 0.85]);
        }
        this._update(x, tnow(), true);
    }

    /** A tiles widget's tiles in use: [{ x, y, w, h, slot, bar }], the ones with a valid rect, toggles on, TILE_MAX at most. */
    _tiles(w) {
        return (Array.isArray(w.tiles) ? w.tiles : []).filter((b) => b && isNum(b.x) && isNum(b.y) && isNum(b.w) && isNum(b.h)
            && !(b.toggle && !this._toggleOn(b.toggle))).slice(0, TILE_MAX);
    }

    /** The logo alone in a badge spot: BADGE_LOGO_SCALE of the box, kept in proportion, placed by the widget's align. */
    _badgeLogoOnly(w, logo) {
        const bw = Math.max(1, Math.round(w.w * BADGE_LOGO_SCALE)), bh = Math.max(1, Math.round(w.h * BADGE_LOGO_SCALE));
        const inner = pngFit(logo.img, bw, bh, w.align), out = Buffer.alloc(w.w * w.h * 4);
        const dx = w.align === 'left' ? 0 : w.align === 'right' ? w.w - bw : Math.round((w.w - bw) / 2), dy = Math.round((w.h - bh) / 2);
        for (let y = 0; y < bh; y++) inner.copy(out, ((dy + y) * w.w + dx) * 4, y * bw * 4, (y + 1) * bw * 4);
        return out;
    }

    /**
     * The badge with its logo beside the name: the logo (as tall as the box, at most half its width), a gap, then the name,
     * the pair placed by the widget's align. text(w, h, align, offsetY) draws the name.
     */
    _badgeBoth(w, name, logo, text) {
        const img = logo.img, gap = 10;
        const cell = textRaster.loadFont(w.font).metrics.cellHeight;
        const tw = Math.min(w.w - 20, Math.ceil(textRaster.measure(name, w.font, w.spacing)) + 2);
        // no room for the name beside a logo that can still be seen (a narrow spot): the logo alone
        if (tw + gap + Math.round(img.w * w.h * 0.6 / img.h) > w.w) return this._badgeLogoOnly(w, logo);
        let lh = Math.round(w.h * BADGE_LOGO_SCALE), lw = Math.round(img.w * lh / img.h);
        const room = Math.max(20, w.w - gap - tw);
        if (lw > room) { lw = room; lh = Math.max(1, Math.round(img.h * lw / img.w)); }
        lh = Math.min(lh, Math.round(w.h * BADGE_LOGO_SCALE));
        const total = lw + gap + tw, x0 = w.align === 'left' ? 0 : w.align === 'right' ? Math.max(0, w.w - total) : Math.max(0, Math.round((w.w - total) / 2));
        const out = Buffer.alloc(w.w * w.h * 4);
        const put = (src, sw, sh, dx, dy) => {
            for (let y = 0; y < sh; y++) {
                if (dy + y < 0 || dy + y >= w.h) continue;
                const n = Math.min(sw, w.w - dx);
                if (n > 0) src.copy(out, ((dy + y) * w.w + dx) * 4, y * sw * 4, (y * sw + n) * 4);
            }
        };
        put(pngFit(img, lw, lh, 'center'), lw, lh, x0, Math.round((w.h - lh) / 2));
        put(text(tw, w.h, 'left', Math.round((w.h - cell) / 2)), tw, w.h, x0 + lw + gap, 0);
        return out;
    }

    /** A widget's map hole in layer px, inset by "holeInset" (6) a side, while "holeWhen" is on; else no hole. */
    _hole(w) {
        const on = w.holeWhen === true || (w.holeWhen && this.setting(w.holeWhen) === true);   // true: always cut
        let h = w.hole && on ? w.hole : null;
        if (!h) return [0, 0, 0, 0];
        // Waze on Cluster draws its map in the stock map's rect only (1088x480 at 416,120 on the panel), and what lies outside
        // it under a hole is BMW's own cluster, not black: so the window is cut to that rect (and not at all when too little
        // of it is left to show a map)
        if (this.target === 'panel' && w.holeClamp !== false) {
            const x0 = Math.max(h[0], MAP_RECT[0]), y0 = Math.max(h[1], MAP_RECT[1]);
            const x1 = Math.min(h[0] + h[2], MAP_RECT[0] + MAP_RECT[2]), y1 = Math.min(h[1] + h[3], MAP_RECT[1] + MAP_RECT[3]);
            h = x1 - x0 >= 160 && y1 - y0 >= 120 ? [x0, y0, x1 - x0, y1 - y0] : null;
            if (!h) return [0, 0, 0, 0];
        }
        const inset = isNum(w.holeInset) ? w.holeInset : 6;
        return [h[0] + inset - w.x, h[1] + inset - w.y, Math.max(0, h[2] - 2 * inset), Math.max(0, h[3] - 2 * inset)];
    }

    _holeRadius(w) { return isNum(w.holeRadius) ? w.holeRadius : 28; }

    /**
     * Now playing from HmiMediaState: playerMetadata (two lines, each tagged TITLE / ARTIST / ALBUM, or three rows)
     * and trackProgress (elapsed, total). Only the front screen's (sink FRONT). The first few values are logged, so a
     * car's log shows what it really sends (the time unit, which source fills it).
     */
    _mediaFeed(kind, v) {
        if (!v || typeof v !== 'object') return;
        if (v.sink !== undefined && v.sink !== 0 && v.sink !== 'FRONT') return;
        const m = this.media || (this.media = { title: '', artist: '', elapsed: 0, total: 0, at: 0, moved: 0 });
        this.mediaLogged = (this.mediaLogged || 0) + 1;
        if (this.mediaLogged <= 6) this.log.info('front media ' + kind + ' received');
        if (kind === 'meta') {
            const type = (t) => MEDIA_TYPES[t] || String(t || '').toUpperCase();
            const lines = [[mediaText(v.firstLineText), type(v.firstLineType)], [mediaText(v.secondLineText), type(v.secondLineType)]];
            let title = '', artist = '';
            lines.forEach(([t, k]) => { if (!t) return; if (k === 'TITLE' && !title) title = t; else if (k === 'ARTIST' && !artist) artist = t; });
            if (!title) title = (lines.find(([t, k]) => t && k !== 'ARTIST' && t !== artist) || [''])[0];
            if (!artist) artist = (lines.find(([t]) => t && t !== title) || [''])[0];
            if (!title && v.threeRowText) {
                const rows = String(v.threeRowText).split(/[\r\n]+/).map(mediaText).filter(Boolean);
                title = rows[0] || ''; artist = rows[1] || '';
            }
            if (v.trackId !== m.trackId || title !== m.title || artist !== m.artist) { m.elapsed = 0; m.total = 0; m.moved = 0; }
            m.trackId = v.trackId; m.title = title; m.artist = artist;
        } else {
            if (v.trackId !== undefined && m.trackId !== undefined && v.trackId !== m.trackId) return;
            const e = Number(v.elapsed), t = Number(v.total);
            if (!isFinite(e) || !isFinite(t) || v.hasProgress === false) { m.total = 0; return; }
            // milliseconds or seconds: a track over ~3 hours in seconds is unlikely, so a big total is ms
            const k = t > 10800 ? 1000 : 1;
            if (e / k !== m.elapsed) m.moved = tnow();
            m.elapsed = e / k; m.total = t / k; m.at = tnow();
        }
    }

    /** Something is playing that has a title (the music panel shows it; "showWhen": "media"). */
    _mediaOn() { return !!(this.media && this.media.title); }

    /** The track's elapsed seconds now: carried on from the last value while it was still moving (playing). */
    _mediaElapsed() {
        const m = this.media;
        if (!m || !m.total) return null;
        const run = tnow() - m.moved < 2500 ? (tnow() - m.at) / 1000 : 0;
        return Math.min(m.total, m.elapsed + run);
    }

    /** "showWhen": "media" / "!media" (the music panel or what shows instead), "mapUp" / "!mapUp": empty otherwise. */
    _shownNow(w) {
        const sw = w.showWhen;
        if (sw === 'media') return this._mediaOn();
        if (sw === '!media') return !this._mediaOn();
        if (sw === 'mapUp') return this.setting('mapUp') === true;
        if (sw === '!mapUp') return this.setting('mapUp') !== true;
        if (sw === 'modePop') return this._modePop() >= 0;
        if (sw === '!modePop') return this._modePop() < 0;
        if (sw === 'engineOff') return this._engineOff();
        if (sw === '!engineOff') return !this._engineOff();
        return true;
    }

    /** The engine is off: no engine speed, or under 100 rpm (the ignition on, the M5's OFF on its rev dial). */
    _engineOff() {
        const rpm = this._raw('rpm');
        return !(isNum(rpm) && rpm >= 100);
    }

    _mapVariantVisible(variant) {
        return !this.mapLive || typeof variant !== 'boolean' || variant === this.mapShown;
    }

    /** Keep the map host and layout layers, moving between the two map states via layer visibility. */
    _mapLive() {
        this.mapShown = this.setting('mapUp');
        const layers = this._layerRefs().filter((r) => typeof r.mapLive === 'boolean');
        layers.forEach((r) => {
            if (!this._mapVariantVisible(r.mapLive)) r.c.set(r.ref, { visible: false });
        });
        const now = tnow();
        this.widgets.forEach((x) => {
            if (!x.sheet && x.w.holeWhen === 'mapUp') x.c.uniform(x.ref, 'u_hole', this._hole(x.w));
            if (typeof x.w.mapLive === 'boolean' && this._mapVariantVisible(x.w.mapLive)) {
                this._guard('widget ' + x.w.id, () => this._update(x, now, true));
            }
        });
        layers.forEach((r) => {
            if (this._mapVariantVisible(r.mapLive)) r.c.set(r.ref, { visible: true });
        });
        this._status();
    }

    /**
     * Every 30 s while a theme is up: how many updates really ran a second against the setting's rate, the longest gap
     * between two (anything else on the app's thread, the head unit's page among it, delays them) and how often the rpm
     * changed. A steppy needle with few updates is the app; with many, the cluster.
     */
    _tickPeriod() {
        const heavy = this.activeName === 'alpina' && this.alpinaBaked ? 0 : (HEAVY_TICK[this.activeName] || 0);
        return Math.max(TICK_RATES[this.setting('updateRate')] || TICK_MS, heavy);
    }

    _tickStats() {
        const t = mono(), st = this.tickStats || (this.tickStats = { t0: t, last: t, n: 0, max: 0, rpm: 0, prev: null, work: 0, workMax: 0 });
        if (this.buildTiming) this._guard('panel startup', () => this._shownTiming());
        if (!st.gaps) st.gaps = [];
        if (st.n) {
            const gap = t - st.last;
            st.gaps.push(gap);
            // a long gap, and what it was made of: the update before it (its own work), and how late the timer came after
            // that (the thread held by something else: the page, a file, a collection). One line at once for the worst ones.
            if (gap > 100 && this.activeName && this.activeName !== 'off') {
                const late = isNum(this.tickPlanned) ? Math.max(0, t - this.tickPlanned) : null;
                st.long = (st.long || 0) + 1;
                if (!(st.worst && st.worst.gap >= gap)) st.worst = { gap, work: this.tickLastWork || 0, late };
                if (gap > 200 && !(this.stallLogAt && t - this.stallLogAt < 10000)) {
                    this.stallLogAt = t;
                    this.log.warn('cluster update held up ' + Math.round(gap) + ' ms: the update before took ' + Math.round(this.tickLastWork || 0) +
                        ' ms, the timer came ' + (late === null ? '?' : Math.round(late)) + ' ms late; theme ' + this.activeName);
                }
            }
        }
        st.max = Math.max(st.max, t - st.last);
        st.last = t;
        st.n++;
        const rpm = this.car.data().rpm;
        if (rpm !== st.prev) { st.rpm++; st.prev = rpm; }
        const span = (t - st.t0) / 1000;
        if (span < 30) return;
        const ms = this._tickPeriod();
        if (this.activeName && this.activeName !== 'off') {
            const gaps = st.gaps.sort((a, b) => a - b);
            const q = p => (gaps[Math.max(0, Math.ceil(p * gaps.length) - 1)] || 0).toFixed(1);
            if (this.activeName === 'highway') this.log.info('cruise DDS2 ' + this.cruise.summary());
            this.log.info('JS gaps p95/p99 ' + q(.95) + '/' + q(.99) + ' ms, RSS ' + mib(process.memoryUsage().rss) +
                ', pixels ' + mib(this.pixelBytes || 0) + ', sockets blocked now ' + this.clients.filter(c => c.blocked).length +
                ', disconnects ' + (this.dropCount || 0) + ', MAIN ' + (this.ctx.ui && this.ctx.ui.isVisible && this.ctx.ui.isVisible('MAIN') ? 'open' : 'closed'));
            this.log.info('updates: ' + (st.n / span).toFixed(1) + ' a second (asked ' + (1000 / ms).toFixed(1) + '), longest gap ' + Math.round(st.max) +
                ' ms, rpm changed ' + (st.rpm / span).toFixed(1) + ' times a second, theme ' + this.activeName +
                '; an update itself ' + (st.work / Math.max(1, st.n)).toFixed(1) + ' ms (max ' + Math.round(st.workMax) + ')' +
                (st.long ? '; gaps over 100 ms: ' + st.long + ' (worst ' + Math.round(st.worst.gap) + ' ms: the update before ' + Math.round(st.worst.work) +
                    ' ms, timer late ' + (st.worst.late === null ? '?' : Math.round(st.worst.late)) + ' ms)' : ''));
        }
        this.tickStats = { t0: t, last: t, n: 0, max: 0, rpm: 0, prev: rpm, work: 0, workMax: 0 };
    }

    _tick() {
        // One synchronous batch per ready socket. Keep layer management
        // outside backpressure filtering; widgets read current data on drain.
        const batch = [];
        try {
            this.clients.forEach((c) => {
                if (c.ready && c.sock && !c.blocked) {
                    c.sock.cork();
                    batch.push(c.sock);
                }
            });
            this._tickInner();
        } finally {
            batch.forEach((s) => s.uncork());
        }
    }

    _tickInner() {
        const now = tnow();
        // the car's clock set back (its time sync steps it, by seconds or more): every "repaint at most every N ms" stamp below is
        // in the clock's future, and the text widgets (the M Dials' speed and gear digits) stood still until the clock caught up
        // with them while the needles, on the monotonic clock, moved on (Dec 13 2026). Forget the stamps.
        if (this.wallAt && now < this.wallAt - 1000) {
            this.log.info('the car\'s clock went back ' + Math.round((this.wallAt - now) / 1000) + ' s: the readouts repaint now');
            this.widgets.forEach((x) => { x.lastPaint = 0; });
            this.bumpAt = 0;
        }
        this.wallAt = now;
        this._smoothRpm(now);
        this._recupTick(now);
        if (this.charging === true || (this.car.data().demo && process.env.KB_CHARGING && !this.charging)) this._chargeUpdate(now, null);
        this._cueTick(now);
        if (now - (this.bumpAt || 0) >= 1000) { this.bumpAt = now; smartTemps.bumpTick(this); }
        // the 0-60 timer only on the car's own data (the demo drive would set a best time)
        if (!this.car.data().demo) this.runs.update(this.car.data().speed, now, this.setting('units') === 'us' ? 'us' : 'metric');
        this._trip(now);
        this._gTick(now);
        const b = this._boost();
        if (isNum(b) && (!isNum(this.boostPeak) || b > this.boostPeak)) this.boostPeak = b;
        if (!this.client.ready) return;
        // shift light: blink the whole bar at 8 Hz once the rpm reaches the redline
        const rpm = this._raw('rpm');
        const flashing = isNum(rpm) && rpm >= this.setting('redline') - 150;
        this.flash = flashing ? Math.floor(now / 62.5) % 2 === 0 : false;
        // the count-in's latched flash: the shift bars and arcs flash with it at 5 Hz (shift_cue.js)
        if (!flashing && this._countIn() && this.cue.now.shift) this.flash = this.cue.blink(now);
        if (process.env.KB_PROF) {            // the bench: KB_PROF=1 logs where the update time goes, by widget type, every 10 s
            const pf = this.prof || (this.prof = { t0: tnow(), n: 0, by: {}, rest: 0 });
            const tt = process.hrtime();
            this.widgets.forEach((x) => { const h = process.hrtime(); this._guard('widget ' + x.w.id, () => this._update(x, now, false)); const d = process.hrtime(h); pf.by[x.w.type] = (pf.by[x.w.type] || 0) + d[0] * 1e3 + d[1] / 1e6; });
            pf.n++;
            if (tnow() - pf.t0 > 10000) {
                this.log.info('PROF ' + pf.n + ' ticks: ' + Object.keys(pf.by).map((k) => k + ' ' + (pf.by[k] / pf.n).toFixed(2)).sort().join(', ') + ' ms per tick');
                this.prof = null;
            }
            return;
        }
        this.widgets.forEach((x) => this._guard('widget ' + x.w.id, () => this._update(x, now, false)));
    }

    /** The engine speed as it comes: the shift test's sweep while it runs, else the car's own (rpm, unfiltered). */
    _rpmIn(now) {
        const test = this._testRpm(now);
        return isNum(test) ? test : this.car.data().rpm;
    }

    /** This drive's distance and moving time (the car's own data only; standing still doesn't count). */
    _trip(now) {
        const d = this.car.data(), dt = this.tripT ? Math.min(1000, now - this.tripT) : 0;
        this.tripT = now;
        if (d.demo || !isNum(d.speed) || d.speed < 2) return;
        this.tripKm += d.speed * dt / 3600000;
        this.tripMs += dt;
    }

    /** km/h: the average moving speed this drive, from the first minute on (null before it, 54 on the demo). */
    _avgSpeed() {
        if (this.car.data().demo) return 54;
        return this.tripMs >= 60000 ? this.tripKm / (this.tripMs / 3600000) : null;
    }

    /**
     * Plugged in and charging, worked out from the battery charge (the car's charger unit isn't read): parked (no speed, the
     * engine off) and the charge rising by CHARGE_MIN_RATE %/min or more over the last minutes. chargeKw (from the battery size
     * setting) and chargeEta ("1h 20m" to full) follow the same rate, smoothed over the window. A change of state rebuilds a
     * theme that has a charging view (its "centre" toggles). Needs a few minutes after plugging in before it shows.
     */
    _chargeUpdate(now, soc) {
        const hist = this.hvHist || (this.hvHist = []);
        if (isNum(soc)) hist.push({ t: now, v: soc });
        while (hist.length && now - hist[0].t > CHARGE_WINDOW_MS) hist.shift();
        const d = this.car.data();
        const still = (!isNum(d.speed) || d.speed <= 1) && (!isNum(d.rpm) || d.rpm < 100);
        let on = false, kw = null, eta = null;
        if (d.demo && process.env.KB_CHARGING) { on = true; kw = 7.2; eta = '1h 25m'; }
        else if (still && hist.length >= 3 && hist[hist.length - 1].t - hist[0].t >= CHARGE_SPAN_MS) {
            const a = hist[0], b = hist[hist.length - 1];
            const rate = (b.v - a.v) / ((b.t - a.t) / 60000);                      // % per minute
            on = rate >= (this.charging ? CHARGE_MIN_RATE / 3 : CHARGE_MIN_RATE);   // stays on until it almost stops
            if (on) {
                kw = rate * 60 / 100 * (Number(this.setting('batteryKwh')) || 12);
                const mins = b.v < 100 ? (100 - b.v) / rate : 0;
                eta = mins >= 1 ? (mins >= 60 ? Math.floor(mins / 60) + 'h ' : '') + Math.round(mins % 60) + 'm' : '';
            }
        }
        this.chargeKw = kw; this.chargeEta = eta;
        if (on !== (this.charging === true)) {
            this.charging = on;
            this.log.info('charging ' + (on ? 'detected (' + (kw === null ? '?' : kw.toFixed(1)) + ' kW estimated)' : 'stopped'));
            if (this.chargeLayout) this._autoRebuild('charging ' + (on ? 'started' : 'stopped'));
        }
    }

    /**
     * Recharging a mild hybrid's 48 V battery, estimated 0..100 (the car sends no charge current we can read): it recovers
     * while the engine drags on the overrun and under braking, so the engine's negative crankshaft torque (full at
     * RECUP_NM) stands for it, else the braking g (full at RECUP_G) while moving. Smoothed over about 0.4 s. Nothing
     * (null) while neither is known.
     */
    _recupTick(now) {
        const d = this.car.data();
        let target = null;
        if (d.demo) target = Math.max(0, Math.sin(now / 2600)) * 75;
        else if (isNum(d.torqueRaw)) target = d.torqueRaw < 0 ? Math.min(100, -d.torqueRaw / RECUP_NM * 100) : 0;
        else if (isNum(d.gLong) && isNum(d.speed)) target = d.speed > 3 && d.gLong < -0.03 ? Math.min(100, -d.gLong / RECUP_G * 100) : 0;
        const dt = this.recupT ? Math.min(500, now - this.recupT) : 0;
        this.recupT = now;
        if (!isNum(target)) { this.recupPct = null; return; }
        this.recupPct = isNum(this.recupPct) ? this.recupPct + (target - this.recupPct) * (1 - Math.exp(-dt / 400)) : target;
    }

    /** BMW-like tach: a 120 ms filter, and a readout that moves in 50 rpm steps, only by 40 rpm or more. */
    _smoothRpm(now) {
        const raw = this._rpmIn(now);
        const dt = this.lastTickT ? Math.max(0, Math.min(500, now - this.lastTickT)) : 0;
        this.lastTickT = now;
        if (!isNum(raw)) { this.rpmF = null; this.rpmShown = null; return; }
        this.rpmF = isNum(this.rpmF) ? this.rpmF + (raw - this.rpmF) * (1 - Math.exp(-dt / 120)) : raw;
        if (!isNum(this.rpmShown) || Math.abs(this.rpmF - this.rpmShown) >= 40) this.rpmShown = Math.max(0, Math.round(this.rpmF / 50) * 50);
    }

    /**
     * A moving value (a needle's angle, a bar's fill) to an effect layer: not set at once but played by the renderer from where
     * it is now to the new value over the time since the last one (SMOOTH_MIN_MS..SMOOTH_MAX_MS), so it moves on every frame
     * the display draws (30 or 60 a second) however often we send (8 to 20 a second): animate() replaces the layer's one
     * animation of that uniform (PROTOCOL.md "Animations"). "Where it is now" is worked out here, SMOOTH_LAG_MS behind (the
     * renderer starts an animation at its next flush). Only to a service with cheap replacements (hello curves, cluster-render
     * 0.8.5+: on iDrive 7 older ones made every animation of the target again each time) and only for 1, 3 or 4 numbers;
     * otherwise, or with "smoothNeedles" off, a plain uniform as before. An unchanged value sends nothing.
     */
    _su(x, name, v, immediate) {
        const c = x.c, a = Array.isArray(v) ? v : [v];
        const S = x.su || (x.su = {}), s = S[name];
        if (immediate || !c.curves || this.setting('smoothNeedles') === false || !(a.length === 1 || a.length === 3 || a.length === 4) || !a.every(isNum)) {
            if (s) { if (s.anim) c.stop(x.ref, s.anim); delete S[name]; }
            c.uniform(x.ref, name, v);
            return;
        }
        const now = mono();
        if (!s) { S[name] = { from: a, to: a, t0: now, dur: 1, last: now, anim: 0 }; c.uniform(x.ref, name, v); return; }
        if (a.every((n, i) => n === s.to[i])) { s.last = now; return; }
        const k = Math.max(0, Math.min(1, (now - s.t0 - SMOOTH_LAG_MS) / s.dur));
        const cur = s.from.map((f, i) => f + (s.to[i] - f) * k);
        const dur = Math.round(Math.max(SMOOTH_MIN_MS, Math.min(SMOOTH_MAX_MS, now - s.last)));
        const num = (n) => +n.toFixed(5);
        s.from = cur; s.to = a; s.t0 = now; s.dur = dur; s.last = now;
        s.anim = c.animate(x.ref, { anim: s.anim, property: 'uniform', name, keys: '0:' + cur.map(num).join(',') + ' ' + dur + ':' + a.map(num).join(',') });
        if (!s.anim) { delete S[name]; c.uniform(x.ref, name, v); }
    }

    /**
     * The welcome sweep of a layout with "welcome": true (M Dials, as the M5's own cluster when the car starts): its dials' needles
     * run to the end of the scale and back to their value (WELCOME_MS), once each time the theme comes up (after the loading
     * screen), not while the car moves, not with "startAnim" off. v: the dial's own value 0..1; returns the one to draw.
     */
    _welcome(v) {
        const t0 = this.welcomeAt;
        if (!t0) return v;
        if (t0 === -1) return 0;                 // waiting for the loading screen to go: at rest
        const t = mono() - t0, [up, hold, down] = WELCOME_MS;
        if (t < 0) return 0;
        if (t >= up + hold + down) { this.welcomeAt = 0; return v; }
        if (t < up) { const k = t / up; return 1 - (1 - k) * (1 - k) * (1 - k); }          // out fast, slowing at the end
        if (t < up + hold) return 1;
        const k = (t - up - hold) / down;
        return 1 + (v - 1) * (k * k * (3 - 2 * k));
    }
    _welcomeStart(layout) {
        const d = this.car.data();
        this.welcomeAt = layout && layout.welcome === true && this.setting('startAnim') !== false && !(isNum(d.speed) && d.speed > 5 && !d.demo) ? -1 : 0;
        if (this.welcomeAt && !this.curtain) this.welcomeAt = mono();       // else when the loading screen goes (_curtainDown)
    }

    _update(x, now, force) {
        // Do not advance dedup or animation state for unsent updates.
        if (!force && x.c && (x.c.blocked || !x.c.ready)) return;
        const w = x.w;
        if (!force && !this._mapVariantVisible(w.mapLive)) return;
        if (x.nativeText) {
            x.c.setText(x.ref, this._resolve(w.text));
            return;
        }
        if (x.lastPaint > now) x.lastPaint = 0;          // painted "in the future": the car's clock was set back since (see _tick)
        if (w.type === 'atext') {
            if (!force && now - x.lastPaint < (w.rate || TEXT_MS)) return;
            const s = this._resolve(w.text);
            if (!force && s === x.last) return;
            x.last = s; x.lastPaint = now;
            x.c.uniform(x.ref, 'u_text', this._atlasCodes(x, s), { type: 'vec4' });
        } else if (w.type === 'icon' || w.type === 'sprite') {
            if (w.type === 'sprite' && w.showWhen) { if (this._shownNow(w) !== x.shown) this._paintSprite(x); return; }
            if (w.grade !== 'tyre' || !w.corner) return;
            const c = this._iconColor(w);
            if (x.blit && c.join() === x.blit.join()) return;   // still the same band: nothing to redraw
            if (w.type === 'sprite') this._paintSprite(x); else this._paintIcon(x);
        } else if (w.type === 'nav') this._navUpdate(x, now, force);
        else if (w.type === 'garland') this._garlandTick(x, now);
        else if (w.type === 'text') {
            if (!force && now - x.lastPaint < (w.rate || TEXT_MS) && !/^ccm?_/.test(w.id)) return;
            let s = (w.navHide && this.navShown) || smartTemps.hidden(this, w) || !this._shownNow(w) ? '' : this._resolve(w.text);   // nav turn showing / "showWhen"
            // "titleCase": SPORT PLUS -> Sport Plus (the M Dials' setup labels, as the M5's)
            if (w.titleCase) s = s.toLowerCase().replace(/(^|[\s/])([a-z])/g, (m, a, b) => a + b.toUpperCase());
            let role = w.color || 'fg';
            if (w.colorBy === 'verdict' && this.score.last) role = VERDICT[this.score.last.verdict] || role;
            // the cruise control's set speed and word (Highway): their own colour while it holds the speed, "pausedColor"
            // (role paused) while it is set but not holding
            if (w.colorBy === 'modePop') role = this._modePop() === w.pick ? 'fg' : w.pickOff || 'dim';     // the chosen setting white, the others grey
            if (w.colorBy === 'cruise') { const c = this._cruiseNow(); if (c && !c.active) role = w.pausedColor || 'paused'; }
            // a tyre that is fine keeps the widget's own white: only an out of band corner is coloured
            if (w.colorBy === 'tyre' && w.corner) {
                const g = tyreGrade.of(this, w.corner);
                if (g !== 'ok') role = tyreGrade.rgba(g);
            }
            if (w.near && this._nearMark(w.near[0]) === w.near[1]) role = w.nearColor || 'fg';
            // a readout slot goes red / blue at the shift point only while it shows engine speed or the shift point
            const shiftish = !w.slot || ['rpm', 'shiftAt'].indexOf((this.slotSensor(this.activeName, w.slot, this.layoutSlots) || {}).id) >= 0;
            if ((w.hotWhen || w.coldWhen) && shiftish) {
                const sp = this._shift();
                if (w.coldWhen && sp[w.coldWhen]) role = VERDICT.COLD;
                if (w.hotWhen && sp[w.hotWhen]) role = 'hot';
            }
            role = smartTemps.role(this, w, role);       // temperature bands (cold, warming, hot), outside ice
            if (w.offColor && role === (w.color || 'fg') && this._engineOff()) role = w.offColor;        // "offColor": dimmer with the engine off (the M5's scale numbers)
            // over its warning limit: the value flashes in the shift red
            // ("warnFlash": false: not on a tile that turns red itself, the Dyno theme's)
            if (w.warnFlash !== false && this._warning(w) && Math.floor(now / WARN_FLASH_MS) % 2 === 0) role = 'hot';
            const grow = w.grow ? this._grow(w) : 1;
            const key = s + '|' + role + '|' + grow;
            if (!force && key === x.last) return;
            x.last = key; x.lastPaint = now;
            // the flat raster before "grow" depends only on the text and its colour: while a scale number swells or shrinks
            // with the needle (M Dials, a new size every 0.02) only the cheap scale below runs again, not the glyphs
            const baseKey = s + '|' + color(this.theme, role).join(',');
            if (x.baseKey === baseKey && x.base) { this._blitDiff(x, this._textFinish(w, x.base, grow)); return; }
            // "fit": smaller fonts to fall back on when the text is wider than the box (a readout slot showing a
            // longer value than its default) or has a character the font lacks (Retro's seven-segment digits have no
            // letters, + or °), on the same baseline
            let font = w.font, offsetY = 0;
            // "ellipsis": a longer text (a song title) is cut to fit, ending in ...
            if (w.ellipsis && textRaster.measure(s, font, w.spacing) > w.w) {
                let t = s;
                while (t.length > 1 && textRaster.measure(t.replace(/\s+$/, '') + '...', font, w.spacing) > w.w) t = t.slice(0, -1);
                s = t.replace(/\s+$/, '') + '...';
            }
            const has = (n) => { const g = textRaster.loadFont(n).metrics.glyphs; return s.split('').every((ch) => ch === ' ' || g[ch]); };
            if (w.fit && (textRaster.measure(s, font, w.spacing) > w.w || !has(font))) {
                const f = w.fit.find((n) => has(n) && textRaster.measure(s, n, w.spacing) <= w.w) || w.fit[w.fit.length - 1];
                offsetY = textRaster.loadFont(w.font).metrics.baseline - textRaster.loadFont(f).metrics.baseline;
                font = f;
            }
            if (w.vcenter) offsetY += Math.round((w.h - textRaster.loadFont(font).metrics.cellHeight) / 2);      // "vcenter": the text in the middle of a taller box (a number to turn about its centre)
            const topts = {
                font, offsetY, color: color(this.theme, role), align: w.align, spacing: w.spacing,
                color2: w.color2 && role !== 'hot' ? color(this.theme, w.color2) : null,
                glow: w.glow ? this.theme.glow : 0,
            };
            // "bend" { center [x, y] (target px), radius, angle, w, h }: the text laid out flat in a w x h box, then bent round that
            // circle into the widget's box, reading clockwise with the tops outward (the M Dials' km/h and 1/min x 1000)
            const bd = w.bend;
            const buf = bd ? textRaster.tint(textRaster.bend(textRaster.mask(bd.w, bd.h, s, { ...topts, align: 'center' }), bd.w, bd.h, w.w, w.h,
                bd.center[0] - w.x, bd.center[1] - w.y, bd.radius, bd.angle), w.w, w.h, topts) : textRaster.drawText(w.w, w.h, s, topts);
            if (w.lead && s) this._leadIcon(buf, w, s, font, color(this.theme, role));
            x.baseKey = baseKey; x.base = buf;         // kept as drawn: nothing below or after writes into it
            this._blitDiff(x, this._textFinish(w, buf, grow));
        } else if (w.type === 'lamp') {
            // a warning lamp (Arc Digital): its icon or text in the lit colour while _lamp(id) says so, else in the dim one
            if (!force && now - x.lastPaint < 200) return;
            const on = !!this._lamp(w.lamp);
            if (!force && on === x.last) return;
            x.last = on; x.lastPaint = now;
            const col = color(this.theme, on ? w.color : w.dim);
            this._blitDiff(x, w.icon ? paintIcon(w.icon, w.w, w.h, col) : textRaster.drawText(w.w, w.h, w.text, { font: w.font, color: col, align: w.align, spacing: w.spacing }));
        } else if (w.type === 'badgemark') {
            // the badge: "badgeStyle" Logo + text (the logo beside the name), Logo, or Text. The logo is the owner's PNG for the model
            // (logos.js); none there, or an empty name: the text alone.
            if (!force && now - x.lastPaint < 1000) return;
            const model = this.setting('badge'), name = badges.text(model, this.setting('badgeBMW') === true), style = this.setting('badgeStyle');
            const logo = style === 'text' || !name ? null : this.logos.find(model);
            const role = w.color || 'dim';
            const key = logo ? 'L:' + style + ':' + logo.name + ':' + logo.mtime + ':' + name + '|' + role : 'T:' + name + '|' + role;
            if (!force && key === x.last) return;
            x.last = key; x.lastPaint = now;
            const text = (bw, bh, align, offsetY) => textRaster.drawText(bw, bh, name, { font: w.font, color: color(this.theme, role), align, spacing: w.spacing, offsetY: offsetY || 0 });
            let buf;
            if (!logo) buf = text(w.w, w.h, w.align);
            else if (style === 'logo') buf = this._badgeLogoOnly(w, logo);
            else buf = this._badgeBoth(w, name, logo, text);
            this._blitDiff(x, buf);
        } else if (w.type === 'badge') {
            if (!force && now - x.lastPaint < TEXT_MS) return;
            const s = (w.navHide && this.navShown) || (w.tone === 'demo' && !(this.demo && this.demo.playing())) ? '' : this._resolve(w.text);
            let tone = VERDICT.COLD, fresh = false;
            if (w.tone === 'demo') { tone = DEMO_AMBER; fresh = true; }  // the demo show's DEMO tag
            if (w.tone === 'verdict' && this.score.last) {
                tone = VERDICT[this.score.last.verdict] || this.theme.fg;
                fresh = now - this.score.last.at < 2500;
            }
            const key = s + '|' + tone + '|' + fresh;
            if (!force && key === x.last) return;
            x.last = key; x.lastPaint = now;
            this._blitDiff(x, this._paintBadge(w, s, tone, fresh));
        } else if (w.type === 'tiles') {
            // per tile: its bar (the slot's sensor, TILE_BAR) and whether that reading is over its warning limit
            const list = this._tiles(w), vals = [];
            let key = '';
            for (let i = 0; i < TILE_MAX; i++) {
                const b = list[i];
                let v = -1, warn = 0, z = 0;
                if (b) {
                    const sn = b.slot ? this.slotSensor(this.activeName, b.slot, this.layoutSlots) : null;
                    const bar = sn && b.bar !== false ? TILE_BAR[sn.id] : null;
                    if (bar) {
                        let raw = this._raw(bar.raw);
                        if (bar.abs && isNum(raw)) raw = Math.abs(raw);
                        const max = bar.max === 'rpm' ? this._barMax() : bar.max;
                        v = isNum(raw) ? Math.round(Math.min(1, Math.max(0, (raw - bar.min) / (max - bar.min))) * 200) / 200 : 0;
                        z = bar.z ? 1 : 0;
                    }
                    warn = sn && this._overLimit(sn.id) ? 1 : 0;
                }
                vals.push(v, warn, z, 0);
                key += v + ',' + warn + ',' + z + ';';
            }
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_tileV', vals, { type: 'vec4' });
        } else if (w.type === 'gmeter') {
            // the car's lateral g is + turning left, longitudinal + speeding up (G-Force's labels). Drawn as G-Force
            // draws it: the dot moves the way the car accelerates, into the turn and up when speeding up (the shader
            // draws + x right, + y down). The settings "gFlipLat" / "gFlipLong" swap left / right and accel / brake;
            // a layout's "flipX" / "flipY" swap again on top
            // range and envelope go only when they change; the trail with every move of the dot (its first point)
            const S = this._gSigns(w), gx = this._raw('gLat'), gy = this._raw('gLong');
            const q = (v) => Math.round(v * 50) / 50;
            const qx = isNum(gx) ? q(S[0] * gx) : 0, qy = isNum(gy) ? q(S[1] * gy) : 0;
            const max = this._gRange(w), step = max > 1.2 ? 0.5 : 0.25;
            const envKey = this.gEnvAt + '|' + S.join(',') + '|' + max;
            const tr = this.gTrail, trKey = tr.length ? qx + ',' + qy + '|' + tr[0][0] + '|' + tr.length + '|' + S.join(',') : 'none';
            const key = qx + '|' + qy + '|' + max + '|' + envKey + '|' + trKey;
            if (!force && key === x.last) return;
            x.last = key;
            const n = tr.length ? tr.length + 1 : 0;
            this._su(x, 'u_dot', [qx, qy, n, x.w.envelope === false ? 0 : 1]);
            if (force || x.gMax !== max) { x.gMax = max; x.c.uniform(x.ref, 'u_geo', [x.w.w, x.w.h, max, step]); }
            if ((force || x.gEnvKey !== envKey) && x.gEnv) {
                // one byte a sector: its radius capped at the range, / the range (under 0.2 px off on a 210 px meter)
                x.gEnvKey = envKey;
                const env = this._gEnvDrawn(S), px = Buffer.alloc(G_ENV_TEX, 0);
                for (let m = 0; m < G_SECTORS; m++) px[m] = Math.round(Math.min(1, Math.max(0, (env[m] || 0) / max)) * 255);
                x.c.pixels(x.gEnv, null, px);
            }
            if (force || x.gTrKey !== trKey) {
                // point 0 is the dot itself, so the trail joins it; then the samples, newest first
                x.gTrKey = trKey;
                const pts = [qx, qy];
                tr.forEach((p) => pts.push(q(S[0] * p[1]), q(S[1] * p[2])));
                while (pts.length < 32) pts.push(0);
                x.c.uniform(x.ref, 'u_trail', pts, { type: 'vec4' });
            }
        } else if (w.type === 'ribbon') {
            const rpm = this._raw('rpm');
            const v = isNum(rpm) ? Math.min(1, Math.max(0, rpm / this._barMax())) : 0;
            const q = Math.round(v * 400) / 400;                    // 400 steps along the line: smooth, few messages
            const key = q + (this.flash ? 'f' : '');
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_value', [q]);
            x.c.uniform(x.ref, 'u_flash', [this.flash ? 1 : 0]);
        } else if (w.type === 'shiftbar' || w.type === 'revarc') {
            const rpm = this._raw('rpm');
            const segs = w.segments || (w.type === 'revarc' ? 30 : 40);
            const v = isNum(rpm) ? Math.min(1, Math.max(0, rpm / this._barMax())) : 0;
            const q = Math.round(v * segs * 2) / (segs * 2);        // only resend on half-segment steps
            const key = q + (this.flash ? 'f' : '');
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_value', [q]);
            x.c.uniform(x.ref, 'u_flash', [this.flash ? 1 : 0]);
        } else if (w.type === 'arc' || w.type === 'meter') {
            // a meter with a "slot" (Dyno) shows the bar of whatever sensor that readout slot shows (TILE_BAR)
            let sig = w.signal, mn = w.min, mx = w.max, ab = false;
            if (w.slot) {
                const sn = this.slotSensor(this.activeName, w.slot, this.layoutSlots);
                const bar = sn ? TILE_BAR[sn.id] : null;
                sig = bar ? bar.raw : null; mn = bar ? bar.min : 0; mx = bar ? (bar.max === 'rpm' ? this._barMax() : bar.max) : 1; ab = !!(bar && bar.abs);
            }
            const usU = this.setting('units') === 'us';
            if (mn && typeof mn === 'object') mn = usU ? mn.us : mn.metric;          // { metric, us } ends (the speed of the Navi theme's arc)
            if (mx && typeof mx === 'object') mx = usU ? mx.us : mx.metric;
            let raw = sig ? this._raw(sig) : null;
            if (usU && sig === 'speed' && isNum(raw) && w.max && typeof w.max === 'object') raw = raw * 0.621371;
            if (ab && isNum(raw)) raw = Math.abs(raw);
            let v = isNum(raw) && mx !== mn ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0;
            if (w.glide) {          // "glide" (0..1): the bar eases towards the value a little each update, so it flows instead of stepping
                const g = x.glide === undefined ? v : x.glide + (v - x.glide) * w.glide;
                x.glide = Math.abs(v - g) < 0.004 ? v : g;
                v = x.glide;
            }
            const q = Math.round(v * 200) / 200;
            const pk = w.peak ? this._peakHold(x, q, now, w.peak) : -1;
            const key = q + '|' + pk;
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_value', [q], sig === 'cruiseOn' || sig === 'cruisePause');
            if (w.peak) x.c.uniform(x.ref, 'u_peak', [pk > q ? pk : -1]);
        } else if (w.type === 'sdash') {
            const us = this.setting('units') === 'us';
            const sp = this._raw('speed'), rpm = this._raw('rpm'), fuel = this._raw('fuel'), oil = this._raw('oil');
            const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 500) / 500;
            const vals = [
                q(isNum(sp) ? scaleFrac(us ? sp * 0.621371 : sp, SPEED_SCALE[us ? 'us' : 'metric']) : 0),
                q(isNum(rpm) ? rpm / (w.rpmMax || 8000) : 0),
                q(isNum(fuel) ? fuel : 0),
                q(isNum(oil) ? (oil - 50) / 100 : 0),
            ];
            // the road's dashes: one dash and gap per ROAD_DASH_M metres driven, 1/64 steps (so standing still writes nothing)
            if (w.road) {
                const now = tnow(), dt = x.roadT ? Math.min(1, (now - x.roadT) / 1000) : 0;
                x.roadT = now;
                x.roadPhase = ((x.roadPhase || 0) + (isNum(sp) ? Math.max(0, sp) / 3.6 : 0) * dt / ROAD_DASH_M) % 1;
                vals.push(Math.round(x.roadPhase * 64) / 64);
            }
            const key = vals.join('|');
            if (!force && key === x.last) return;
            x.last = key;
            if (w.road) x.c.uniform(x.ref, 'u_road', [w.road[0], w.road[1], vals[4], 1]);
            this._su(x, 'u_speed', [vals[0]]);
            this._su(x, 'u_rpm', [vals[1]]);
            this._su(x, 'u_fuel', [vals[2]]);
            this._su(x, 'u_oil', [vals[3]]);
        } else if (w.type === 'e36needles') {
            // the needles: each dial's value read off its traced scale ([value, angle] pairs); no data parks it on its pin.
            // Each follows its angle with inertia (e36.Needle), the rev needle from the unfiltered rpm: the follower is
            // its only smoothing. Sent as paths in the renderer's clock (see NEEDLE_W): t0 from when the layer showed
            const sp = this._raw('speed'), R = this._e36Revs(w);
            const val = (sig) => (sig === 'speed' ? (isNum(sp) && w.mph ? sp * 0.621371 : sp) : sig === 'rpm' ? this._rpmIn(now) : this._raw(sig));
            const tm = mono();
            if (!isNum(x.t0)) x.t0 = tm;
            const ts = (tm - x.t0) / 1000;
            if (!x.ndl) { x.ndl = [0, 1, 2, 3].map(() => new e36.Needle(NEEDLE_W)); x.path = null; }
            const paths = [0, 1, 2, 3].map((i) => {
                const d = (w.dials || [])[i];
                const a = d ? e36.frac(val(d.signal), i === R.dial && R.map ? R.map : d.map) : 0;
                const to = d ? (a === null ? d.rest : a) : 0;
                x.ndl[i].step(to, now);
                return e36.nextPath(x.path && x.path[i], ts, PATH_KEEP, PATH_AHEAD, x.ndl[i].ahead(to, (PATH_KEEP + PATH_AHEAD) * 1000), { coast: PATH_COAST, k: PATH_COAST_K });
            });
            // the economy needle: the M3's oil temperature (its scale in F on the mph face), or the economy estimated
            // from the engine's power (shared/e36.js): the car has no fuel-flow signal
            const E = w.econ;
            let ea = 0;
            if (E) {
                let raw;
                if (E.signal === 'oil') {
                    const oil = this._raw('oil');
                    raw = isNum(oil) && w.mph ? oil * 9 / 5 + 32 : oil;
                } else {
                    const pw = this._raw('powerPct'), peak = (this.config.engine || {}).powerKw;
                    const flow = isNum(pw) && isNum(peak) ? e36.flowLph(pw / 100 * peak) : null;
                    raw = e36.economy(this._raw('speed'), flow, !!w.mph);
                }
                const a = e36.frac(x.econ.step(raw, now), E.map);
                ea = Math.round((a === null ? E.rest : a) * 10) / 10;
            }
            // still needles send nothing: the same angles (a path's times move on, its angles don't)
            const key = paths.map((P) => P.a.map((v) => v.toFixed(2)).join(',')).join('|') + '|' + ea;
            if (!force && key === x.last) return;
            x.last = key;
            x.path = paths;
            // u_path: per needle its keys' times (the first wrapped as u_time is, 0 .. 3600) and their angles
            x.c.uniform(x.ref, 'u_path', [].concat.apply([], paths.map((P) => [P.t[0] % 3600, P.t[1], P.t[2], P.t[3]].map((v) => Math.round(v * 1e4) / 1e4)
                .concat(P.a.map((v) => Math.round(v * 100) / 100)))), { type: 'vec4' });
            if (E) x.c.uniform(x.ref, 'u_econB', [ea, E.width]);
        } else if (w.type === 'vdash') {
            const T = w.tach, q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 400) / 400;
            const frac = (g) => { const v = g && g.signal ? this._raw(g.signal) : null; return isNum(v) ? q((v - g.min) / (g.max - g.min)) : 0; };
            const rpm = this._raw('rpm');
            const rings = [0, 1, 2, 3].map((i) => (w.rings || [])[i]), bars = [0, 1, 2].map((i) => (w.bars || [])[i]);
            const rv = rings.map(frac), bv = bars.map(frac);
            const on = this._mediaOn() ? 1 : 0, e = this._mediaElapsed();
            const pv = on && e !== null && this.media.total > 0 ? q(e / this.media.total) : 0;
            const key = [isNum(rpm) ? q(rpm / VDASH_RPM) : 0].concat(rv, bv, [on, pv, this.setting('mapUp') ? 1 : 0]).join('|');
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_tachA', [T[4], T[5], T[6], isNum(rpm) ? q(rpm / VDASH_RPM) : 0]);
            const ru = [], bu = [];
            rings.forEach((g, i) => ru.push(g ? g.cx - w.x : 0, g ? g.cy - w.y : 0, g ? g.r : 0, rv[i]));
            // the bars sit under the map window: gone while the map shows
            const mapUp = this.setting('mapUp') === true;
            bars.forEach((b, i) => bu.push(b ? b.x - w.x : 0, b ? b.y - w.y : 0, b && !mapUp ? b.w : 0, bv[i]));
            x.c.uniform(x.ref, 'u_ring', ru, { type: 'vec4' });
            x.c.uniform(x.ref, 'u_bar', bu, { type: 'vec4' });
            x.c.uniform(x.ref, 'u_vinyl', x.vinyl.concat([on]));
            x.c.uniform(x.ref, 'u_prog', x.prog.concat([pv]));
        } else if (w.type === 'mview') {
            const us = this.setting('units') === 'us';
            const sp = this._raw('speed'), rpm = this._raw('rpm'), fuel = this._raw('fuel'), oil = this._raw('oil');
            const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
            const vals = [q(isNum(sp) ? (us ? sp * 0.621371 : sp) / MVIEW_SPEED[us ? 'us' : 'metric'] : 0),
                q(isNum(rpm) ? rpm / MVIEW_RPM : 0), q(isNum(fuel) ? fuel : 0), q(isNum(oil) ? (oil - 50) / 100 : 0)];
            const key = vals.join('|');
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_speed', [vals[0]]);
            this._su(x, 'u_rpm', [vals[1]]);
            this._su(x, 'u_fuel', [vals[2]]);
            this._su(x, 'u_oil', [vals[3]]);
        } else if (w.type === 'aview') {
            const us = this.setting('units') === 'us';
            const sp = this._raw('speed'), rpm = this._raw('rpm');
            const bp = (us ? w.speedSteps.us : w.speedSteps.metric);
            const kmh = isNum(sp) ? (us ? sp * 0.621371 : sp) : 0;
            let su = 7;     // the speed in number steps: the numbers are not evenly spaced in speed
            for (let i = 0; i < 7; i++) if (kmh <= bp[i + 1]) { su = i + Math.max(0, kmh - bp[i]) / (bp[i + 1] - bp[i]); break; }
            const q = (v) => Math.round(Math.min(7, Math.max(0, v)) * 500) / 500;
            const vals = [q(su), q(isNum(rpm) ? rpm / 1000 : 0), q(this.setting('redline') / 1000)];
            const key = vals.join('|');
            if (!force && key === x.last) return;
            x.last = key;
            // the values as arc lengths of the line and the needle's points (what the shader used to work out per pixel)
            const { path, cum } = x.alpinaPath;
            const arcAt = (u, tk) => {
                let res = tk[0];
                for (let i = 0; i < 7; i++) if (u >= i) res = tk[i] + (tk[i + 1] - tk[i]) * Math.min(1, Math.max(0, u - i));
                return res;
            };
            const pathAt = (sv) => {
                let r = path[0];
                for (let i = 0; i < 15 && i < path.length - 1; i++) {
                    if (sv >= cum[i]) {
                        const L = Math.max(cum[i + 1] - cum[i], 0.001), t = Math.min(1, Math.max(0, (sv - cum[i]) / L));
                        r = [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
                    }
                }
                return r;
            };
            const svL = arcAt(vals[0], w.ticksL), svR = arcAt(vals[1], w.ticksR), npL = pathAt(svL), npR = pathAt(svR);
            x.c.uniform(x.ref, 'u_sv', [svL, svR]);
            this._su(x, 'u_np', [npL[0], npL[1], npR[0], npR[1]]);
            x.c.uniform(x.ref, 'u_sred', [arcAt(vals[2], w.ticksR)]);
        } else if (w.type === 'cview') {
            // the gauge's value -> an arc length of its line through the numbers' own positions (not evenly spaced in value)
            const arcOf = (v, bp, arcs) => {
                if (!(v > bp[0])) return arcs[0];
                for (let i = 0; i < bp.length - 1; i++) if (v <= bp[i + 1]) return arcs[i] + (v - bp[i]) / (bp[i + 1] - bp[i]) * (arcs[i + 1] - arcs[i]);
                return arcs[arcs.length - 1];
            };
            const frac = (v, a, b) => (isNum(v) ? Math.min(1, Math.max(0, (v - a) / (b - a))) : 0);
            let main, mini;
            if (w.quantity === 'speed') {
                const us = this.setting('units') === 'us', sp = this._raw('speed');
                main = arcOf(isNum(sp) ? (us ? sp * 0.621371 : sp) : 0, us ? w.steps.us : w.steps.metric, w.arcs);
                mini = w.miniArcs[0] + frac(this._raw('fuel'), 0, 1) * (w.miniArcs[1] - w.miniArcs[0]);
            } else {
                const rpm = this._raw('rpm');
                main = arcOf(isNum(rpm) ? rpm / 1000 : 0, w.steps, w.arcs);
                mini = w.miniArcs[0] + frac(this._raw('coolant'), 50, 120) * (w.miniArcs[1] - w.miniArcs[0]);
            }
            const vals = [main, mini].map((v) => Math.round(v * 2) / 2);
            const key = vals.join('|');
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_val', [vals[0], vals[1], 0, 0]);
        } else if (w.type === 'lgauge') {
            // the band's cut: the value -> a row through the numbers' own positions (not evenly spaced in value); the bar's lit part
            const rows = (tbl, v) => {
                if (!(v > tbl[0][0])) return tbl[0][1];
                for (let i = 0; i < tbl.length - 1; i++) if (v <= tbl[i + 1][0]) return tbl[i][1] + (v - tbl[i][0]) / (tbl[i + 1][0] - tbl[i][0]) * (tbl[i + 1][1] - tbl[i][1]);
                return tbl[tbl.length - 1][1];
            };
            let v;
            if (w.quantity === 'speed') {
                const us = this.setting('units') === 'us', sp = this._raw('speed');
                v = rows(us ? w.scale.us : w.scale.metric, isNum(sp) ? (us ? sp * 0.621371 : sp) : 0);
            } else {
                const rpm = this._raw('rpm');
                v = rows(w.scale, isNum(rpm) ? rpm / 1000 : 0);
            }
            const raw = this._raw(w.bar.signal);
            const lvl = isNum(raw) ? Math.min(1, Math.max(0, (raw - w.bar.min) / (w.bar.max - w.bar.min))) : 0;
            const cut = Math.round(v * 2) / 2, q = Math.round(lvl * 100) / 100;
            const key = cut + '|' + q;
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_cm', [(w.marks || []).length, cut - w.y, w.bandY[1] - w.y, 1.6]);
            x.c.uniform(x.ref, 'u_b1', [w.bar.radius, q, w.bar.coldFrac, w.bar.thinOffset]);
        } else if (w.type === 'm5mid') {
            // "offLines": with the engine off only the first that many lines stay (the road goes: the M5 F90's middle is black then)
            if (!isNum(w.offLines)) return;
            const off = this._engineOff();
            if (x.m5off === off) return;
            x.m5off = off;
            const e = w.ellipse;
            x.c.uniform(x.ref, 'u_nl', [off ? w.offLines : Math.min(32, (w.lines || []).length)]);
            x.c.uniform(x.ref, 'u_el', e && !off ? [e.center[0] - w.x, e.center[1] - w.y, e.radii[0], e.radii[1]] : [0, 0, 0, 0]);
            if (w.floor) x.c.uniform(x.ref, 'u_fc', off ? [0, 0, 0] : w.floor.color.map((v) => v / 255));
        } else if (w.type === 'adial') {
            const us = this.setting('units') === 'us';
            const pick = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? (us ? v.us : v.metric) : v);
            const raw = this._raw(w.signal), mn = pick(w.min), mx = pick(w.max);
            // "off" (degrees): with the engine off the needle rests that far below the scale's start, and the redline goes (the M5 F90's rev dial)
            const off = isNum(w.off) && this._engineOff();
            const red = off || w.redFrom === undefined || w.redFrom === null ? 2 : w.redFrom;
            const v = off ? -w.off / pick(w.sweep) : this._welcome(isNum(raw) ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0);
            const q = Math.round(v * 500) / 500;
            const snap = off || !isNum(raw) || (x.red !== undefined && x.red !== red);
            const changed = x.red !== red || x.snap !== snap;
            x.red = red; x.snap = snap;
            if (changed && w.path) this._su(x, 'u_a', [w.start, pick(w.sweep), q, red], true);
            // "offGrey": the inner ring's marks grey with the engine off (u_m5.x 2), red with it running (the M5 F90)
            if (w.offGrey && w.m5) { const k = this._engineOff() ? 2 : 1; if (x.m5k !== k) { x.m5k = k; x.c.uniform(x.ref, 'u_m5', [k].concat(w.m5.slice(1))); } }
            if (w.path) {
                // as the E36's needles (e36.nextPath): a path in the renderer's clock, played on every display frame, whatever the
                // renderer's version (the M Dials' needles stepped at our 12 updates a second on the car, Dec 13 2026)
                const tm = mono();
                if (!isNum(x.t0)) x.t0 = tm;
                // M Dials: restart at the current angle, with no extrapolation.
                const ts = (tm - x.t0) / 1000;
                const P = this.activeName === 'm5' ? e36.nextPath(snap ? null : x.path, ts, 0, PATH_AHEAD, q)
                    : e36.nextPath(x.path, ts, PATH_KEEP, PATH_AHEAD, q, { coast: PATH_COAST, k: PATH_COAST_K, lo: Math.min(0, q), hi: 1 });
                if (!force && q === x.last && x.path && x.path.a.every((a) => a === q)) return;
                x.last = q; x.path = P;
                x.c.uniform(x.ref, 'u_pt', [P.t[0] % 3600, P.t[1], P.t[2], Math.max(1e-3, P.t[3])].map((t) => Math.round(t * 1e4) / 1e4));
                x.c.uniform(x.ref, 'u_pv', P.a.map((a) => Math.round(a * 1e4) / 1e4));
                return;
            }
            if (!force && !changed && q === x.last) return;
            x.last = q;
            this._su(x, 'u_a', [w.start, pick(w.sweep), q, red], snap);
        } else if (w.type === 'mband') {
            const rpm = this._raw('rpm');
            const v = isNum(rpm) ? Math.min(1, Math.max(0, rpm / 8000)) : 0;
            const q = Math.round(v * 500) / 500;
            if (!force && q === x.last) return;
            x.last = q;
            x.c.uniform(x.ref, 'u_pb', [Math.min(10, w.band.length), w.axis - w.x, w.halfWidth, q]);
        } else if (w.type === 'aclock') {
            const tm = this._now(), mi = tm.getMinutes(), key = tm.getHours() + ':' + mi;
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_t', [(tm.getHours() % 12 + mi / 60) * 30, mi * 6]);
        } else if (w.type === 'mrain') {
            const sp = this._raw('speed'), dt = Math.min(1, (now - (x.phaseAt || now)) / 1000);
            x.phaseAt = now;
            x.phase = (x.phase || 0) + dt * (4.0 + (isNum(sp) ? Math.min(sp, 250) * (w.speedGain || 0.02) : 0));
            let br = w.brightness;
            if (w.heat) {
                // sport: the rain heats up with the revs: green, then amber from 62 % of the redline, red from 88 %, faster and brighter
                const rpm = this._raw('rpm'), red = this.setting('redline') || 7000;
                const f = isNum(rpm) ? Math.min(1.1, Math.max(0, rpm / red)) : 0;
                const lerp = (a, b, k) => a.map((v, i) => (v + (b[i] - v) * k) / 255);
                const col = f < w.heat.at[0] ? lerp(w.color, w.color, 0) : f < w.heat.at[1] ? lerp(w.color, w.heat.mid, (f - w.heat.at[0]) / (w.heat.at[1] - w.heat.at[0]))
                    : lerp(w.heat.mid, w.heat.hot, Math.min(1, (f - w.heat.at[1]) / (1 - w.heat.at[1])));
                x.c.uniform(x.ref, 'u_col', col);
                br = Math.min(1, br + f * 0.25);
                x.phase += dt * f * (w.heat.rush || 0);
            }
            x.c.uniform(x.ref, 'u_g', [w.cell[0], w.cell[1], x.phase % 100000, br]);
        } else if (w.type === 'csky') {
            const sp = this._raw('speed');
            x.tt = (x.tt || 0) + Math.min(1, (now - (x.last2 || now)) / 1000) * (1 + (isNum(sp) ? Math.min(sp, 250) / 60 : 0));
            x.last2 = now;
            x.c.uniform(x.ref, 'u_g', [x.tt % 100000, w.brightness, w.baseY, w.building]);
        } else if (w.type === 'neon') {
            const rpm = this._raw('rpm');
            const s = w.strip, v = isNum(rpm) ? Math.min(1, Math.max(0, rpm / s.max)) : 0;
            const pk = this._peakHold ? this._peakHold(x, Math.round(v * 200) / 200, now, 2500) : -1;
            const q = Math.round(v * 200) / 200, key = q + '|' + pk;
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_s2', [s.cells, s.slant, s.gap, q]);
            x.c.uniform(x.ref, 'u_s3', [s.orange, s.magenta, pk > q ? pk : 0, 0]);
        } else if (w.type === 'gaugemask') {
            const raw = this._raw(w.signal), mn = w.min === undefined ? 0 : w.min, mx = w.max === undefined ? 100 : w.max;
            const q = Math.round((isNum(raw) ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0) * 200) / 200;
            if (!force && q === x.last) return;
            x.last = q;
            x.c.uniform(x.ref, 'u_lit', [...x.lit, q]);
        } else if (w.type === 'pneedle') {
            const us = this.setting('units') === 'us';
            const marks = (us && w.marksUs) || w.marks;
            const raw = this._raw(w.signal);
            const v = !isNum(raw) ? 0 : w.signal === 'rpm' ? raw / 1000 : (us && w.marksUs ? raw * 0.621371 : raw);
            let i = 0;
            while (i < marks.length - 2 && v > marks[i + 1][0]) i++;
            const a = marks[i], b = marks[Math.min(marks.length - 1, i + 1)];
            const t = b[0] === a[0] ? 0 : Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
            const px = a[1] + (b[1] - a[1]) * t, py = a[2] + (b[2] - a[2]) * t;
            const key = Math.round(px * 2) + '|' + Math.round(py * 2);
            if (!force && key === x.last) return;
            x.last = key;
            const tx = (w.toward || [960, 400]), dx = tx[0] - px, dy = tx[1] - py, n = Math.hypot(dx, dy) || 1;
            x.c.uniform(x.ref, 'u_a', [px - w.x, py - w.y, dx / n, dy / n]);
        } else if (w.type === 'creamdial') {
            const us = this.setting('units') === 'us', pick = (v) => (v && typeof v === 'object' ? (us ? v.us : v.metric) : v);
            let raw = this._raw(w.signal);
            if (us && w.signal === 'speed' && isNum(raw)) raw = raw * 0.621371;
            const mn = pick(w.min), mx = pick(w.max);
            const q = Math.round((isNum(raw) && mx !== mn ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0) * 400) / 400;
            if (!force && q === x.last) return;
            x.last = q;
            const d = w.dial;
            this._su(x, 'u_s', [d.start, d.sweep, q, d.red === undefined ? 2 : d.red]);
        } else if (w.type === 'neonlamp') {
            // the glow breathes: seconds in steps of 1 / "fps" (6), wrapping every 20 minutes
            const q = Math.floor(now / 1000 * (w.fps || 4)) / (w.fps || 4) % 1200;
            if (!force && q === x.last) return;
            x.last = q;
            x.c.uniform(x.ref, 'u_t', [q]);
        } else if (w.type === 'lcband') {
            const raw = this._raw(w.signal), mn = w.min === undefined ? 0 : w.min, mx = w.max === undefined ? 100 : w.max;
            const q = Math.round((isNum(raw) ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0) * 200) / 200;
            if (!force && q === x.last) return;
            x.last = q;
            this._su(x, 'u_n', [Math.min(32, w.poly.length), q, 0, 0]);
        } else if (w.type === 'musiccard') {
            const pr = this._raw('mediaPct'), v = Math.round(Math.min(1, Math.max(0, isNum(pr) ? pr / 100 : 0)) * 300) / 300;
            if (!force && v === x.last) return;
            x.last = v;
            const k = w.card;
            this._su(x, 'u_bar', [k.bar[0] - w.x, k.bar[1] - w.x, k.bar[2] - w.y, v]);
        } else if (w.type === 'speedarc') {
            const us = this.setting('units') === 'us', pick = (v) => (v && typeof v === 'object' ? (us ? v.us : v.metric) : v);
            let raw = this._raw(w.signal);
            if (us && isNum(raw)) raw = raw * 0.621371;
            const mn = pick(w.min) || 0, mx = pick(w.max) || 1;
            let v = isNum(raw) ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0;
            const g = x.glide === undefined ? v : x.glide + (v - x.glide) * (w.glide || 0.2);
            x.glide = Math.abs(v - g) < 0.003 ? v : g;
            const q = Math.round(x.glide * 400) / 400, tt = Math.floor(now / 1000 * 6) / 6 % 1200, key = q + '|' + tt;
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_a', [w.arc.start, w.arc.sweep, q, tt]);
        } else if (w.type === 'radar') {
            const rpm = this._raw('rpm'), pw = this._raw('powerPct');
            const v = Math.round(Math.min(1, Math.max(0, isNum(rpm) ? rpm / (w.rpmMax || 10000) : 0)) * 400) / 400, ld = Math.round(Math.min(1, Math.max(0, isNum(pw) ? pw / 100 : 0)) * 100) / 100;
            const key = v + '|' + ld;
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_s', [v, ld, 0, 0]);
        } else if (w.type === 'dewdrops') {
            const rpm = this._raw('rpm'), v = Math.round(Math.min(1, Math.max(0, isNum(rpm) ? rpm / (w.rpmMax || 8000) : 0)) * 100) / 100;
            const q = Math.floor(now / 1000 * (w.fps || 6)) / (w.fps || 6) % 2520;
            const key = v + '|' + q;
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_c', [w.drops.center[0] - w.x, w.drops.center[1] - w.y, v, q]);
        } else if (w.type === 'stars') {
            // the twinkle: the time in seconds, in steps of 1 / "fps" (6) of a second, repeating every 20 minutes
            const q = Math.floor(now / 1000 * (w.fps || 6)) / (w.fps || 6) % 1200;
            if (!force && q === x.last) return;
            x.last = q;
            x.c.uniform(x.ref, 'u_t', [q]);
        } else if (w.type === 'beam') {
            const rpm = this._raw('rpm'), k = isNum(rpm) ? Math.min(8, Math.max(0, rpm / 1000)) : 0;
            const m = w.marks;
            let i = 0;
            while (i < m.length - 2 && k > m[i + 1][0]) i++;
            const a = m[i], b = m[Math.min(m.length - 1, i + 1)];
            const f = b[0] === a[0] ? 0 : Math.min(1, Math.max(0, (k - a[0]) / (b[0] - a[0])));
            const ex = Math.round((a[1] + (b[1] - a[1]) * f) * 2) / 2;
            if (!force && ex === x.last) return;
            x.last = ex;
            this._su(x, 'u_a', [ex, w.rail - w.y, w.edge[0] - w.y, w.edge[1] - w.y]);
        } else if (w.type === 'segarc') {
            const rpm = this._raw('rpm'), q = Math.round((isNum(rpm) ? Math.max(0, rpm) / 1000 : 0) * 100) / 100;
            if (!force && q === x.last) return;
            x.last = q;
            this._su(x, 'u_rv', [q]);
        } else if (w.type === 'gdial') {
            const us = this.setting('units') === 'us';
            const pick = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? (us ? v.us : v.metric) : v);
            const raw = this._raw(w.signal), mn = pick(w.min), mx = pick(w.max);
            const v = isNum(raw) ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0;
            const lv = w.level;
            let lvv = 0;
            if (lv && lv.signal) { const r2 = this._raw(lv.signal); lvv = isNum(r2) ? Math.min(1, Math.max(0, (r2 - lv.min) / (lv.max - lv.min))) : 0; }
            const q = Math.round(v * 500) / 500, ql = Math.round(lvv * 100) / 100, key = q + '|' + ql + '|' + us;
            if (!force && key === x.last) return;
            x.last = key;
            const rb = w.redBand || [0, 0];
            this._su(x, 'u_a', [w.start, w.sweep, q, w.tail]);
            this._su(x, 'u_gv', [ql, rb[0], rb[1], w.needle.length]);
        } else if (w.type === 'wdial') {
            const us = this.setting('units') === 'us';
            const pick = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? (us ? v.us : v.metric) : v);
            const raw = this._raw(w.signal), mn = pick(w.min), mx = pick(w.max);
            const v = isNum(raw) ? Math.min(1, Math.max(0, (raw - mn) / (mx - mn))) : 0;
            const q = Math.round(v * 500) / 500;
            if (!force && q === x.last) return;
            x.last = q;
            this._su(x, 'u_a', [w.start, w.sweep, q, w.needleLength]);
        } else if (w.type === 'wgauge') {
            const nd = w.needle, raw = this._raw(nd.signal);
            const v = isNum(raw) ? Math.min(1, Math.max(0, (raw - nd.min) / (nd.max - nd.min))) : 0;
            const ang = Math.round((nd.from + (nd.to - nd.from) * v) * 4) / 4;
            if (!force && ang === x.last) return;
            x.last = ang;
            x.c.uniform(x.ref, 'u_ar', [w.arc.start, w.arc.sweep, ang, nd.length]);
        } else if (w.type === 'eside') {
            const raw = this._raw(w.signal);
            const v = isNum(raw) ? Math.min(1, Math.max(0, (raw - w.min) / (w.max - w.min))) : 0;
            const q = Math.round(v * 300) / 300;
            if (!force && q === x.last) return;
            x.last = q;
            this._su(x, 'u_a', [w.start, w.sweep, q, w.needle.outer]);
        } else if (w.type === 'mdash') {
            const vals = x.gauges.map(([u, G]) => {
                const v = G.signal ? this._raw(G.signal) : null;
                // -1: no value from the car, so the shader draws the bracket without a level line
                return [u, G, isNum(v) ? Math.round(Math.min(1, Math.max(0, (v - G.min) / (G.max - G.min))) * 200) / 200 : -1];
            });
            // the setup level bars: the segment at round(signal) is lit (1-based; 0 = none)
            const lit = [0, 1, 2, 3].map((i) => {
                const s = x.bars[i], v = s && s.signal ? this._raw(s.signal) : null;
                return s && isNum(v) ? Math.max(0, Math.min(s.max || 1, Math.round(v))) : 0;
            });
            const key = vals.map((v) => v[2]).join('|') + '|' + lit.join('|');
            if (!force && key === x.last) return;
            x.last = key;
            vals.forEach(([u, G, v]) => x.c.uniform(x.ref, u, [G.cx || 0, G.cy || 0, G.r || 0, v]));
            x.c.uniform(x.ref, 'u_segLit', lit);
        } else if (w.type === 'mtach') {
            const rpm = this._raw('rpm'), sp = this._shift();
            const v = isNum(rpm) ? Math.min(1, Math.max(0, rpm / (w.max || 8000))) : 0;
            const key = Math.round(v * 600) + '|' + sp.now;
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_value', [v]);
            x.c.uniform(x.ref, 'u_shiftNow', [sp.now ? 1 : 0]);
        } else if (w.type === 'segbar') {
            const v = this._raw(w.signal);
            const lit = isNum(v) ? Math.max(0, Math.min(w.max, Math.round(v))) : 0;
            if (!force && lit === x.last) return;
            x.last = lit;
            x.c.uniform(x.ref, 'u_lit', [lit]);
        } else if (w.type === 'revbar') {
            const rpm = this._raw('rpm'), sp = this._shift();
            const v = isNum(rpm) ? Math.round(Math.max(0, rpm) / 10) * 10 : 0;
            const peak = Math.round(this.score.peak / 10) * 10;
            const key = v + '|' + sp.rpm + '|' + peak + '|' + sp.now;
            if (!force && key === x.last) return;
            x.last = key;
            this._su(x, 'u_value', [v]);
            x.c.uniform(x.ref, 'u_shift', [sp.rpm]);
            x.c.uniform(x.ref, 'u_peak', [peak]);
            x.c.uniform(x.ref, 'u_shiftNow', [sp.now ? 1 : 0]);
        } else if (w.type === 'lights') {
            const rpm = this._raw('rpm'), sp = this._shift(), n = this._wings(w) ? Math.ceil((w.count || 12) / 2) : w.count || 12;
            let lit, strobe;
            if (this._countIn()) {
                // the count-in: lit over the cue's span up to its flash point, then all red at 5 Hz while it is latched
                lit = Math.floor(this.cue.fraction(rpm) * n);
                strobe = this.cue.now.shift ? (this.cue.blink(now) ? 1 : 0) : 0;
                if (this.cue.now.shift && !strobe) lit = 0;
            } else {
                // the lights fill from "from" rpm (3000) up to the shift point; a "from" at or past it means the last 500 rpm
                const from = Math.min(isNum(w.from) ? w.from : 3000, sp.rpm - 500);
                lit = isNum(rpm) ? Math.floor(Math.min(1, Math.max(0, (rpm - from) / (sp.rpm - from))) * n) : 0;
                strobe = sp.now ? 1 : 0;
            }
            const key = lit + '|' + strobe;
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_lit', [lit]);
            x.c.uniform(x.ref, 'u_strobe', [strobe]);
        }
    }

    /* ---------------- directions: the "nav" widget (nav.js, hud_nav.js: Redline's, MIT) ---------------- */

    /** The directions' modules, loaded on the first nav widget (an app without one never loads them). */
    _navMods() {
        if (!this.navMods) this.navMods = { Nav: require('./nav'), Pic: require('./hud_nav'), Canvas: require('./kit/canvas').Canvas };
        return this.navMods;
    }
    /** The directions' source (subscriptions, the event list), started with the first nav widget, kept until stop(). */
    _navSource() {
        if (!this.directions) {
            const shown = () => { let on = false; this.widgets.forEach((x) => { if (x.w.type === 'nav') on = true; }); return on; };
            this.directions = this._navMods().Nav.start(this.ctx, this.log, { wanted: () => this._navMode() !== 'off' && shown() });
        }
        return this.directions;
    }
    /** "navDirections": 'route' (the default), 'near' or 'off'. */
    _navMode() { const m = this.setting('navDirections'); return m === 'off' || m === 'near' ? m : 'route'; }
    /** The nav widget's image: the picture's own size, scaled into the widget's box when that is another size. */
    _navImage(w) {
        const P = this._navMods().Pic;
        return { iw: P.NW, ih: P.NH, sampling: w.w === P.NW && w.h === P.NH ? 'nearest' : 'bilinear' };
    }
    _navCreate(x) {
        const M = this._navMods();
        x.cv = new M.Canvas(M.Pic.NW, M.Pic.NH);
        this._navSource();
    }
    /** At most every TEXT_MS: what to show now; the picture redrawn only when that changed, only the changed rect sent. */
    _navUpdate(x, now, force) {
        if (!force && now - x.lastPaint < TEXT_MS) return;
        x.lastPaint = now;
        const M = this._navMods(), v = this._navSource().view(this._navMode()), m = v && v.show;
        const opts = { color: color(this.theme, x.w.color || 'fg'), align: x.w.align === 'left' ? 'left' : 'right' };
        this.navShown = !!m;
        const key = m ? M.Pic.navKey(m, opts) : '';
        if (!force && key === x.last) return;
        x.last = key;
        M.Pic.drawNav(x.cv, m || null, opts);
        const buf = Buffer.from(x.cv.d), was = x.px;
        x.px = buf;
        if (!was) { x.c.pixels(x.ref, null, buf); return; }
        const c = changes(was, buf, M.Pic.NW, M.Pic.NH);
        if (c) x.c.pixels(x.ref, [c.rect], c.px);
    }

    /** A rounded tag: fill in the tone colour (bright for a fresh grade), text centred on it. Empty text: nothing. */
    _paintBadge(w, s, tone, fresh) {
        const W = w.w, H = w.h, buf = Buffer.alloc(W * H * 4, 0);
        if (!s) return buf;
        const r = Math.min(6, H / 2), fillA = fresh ? 0.45 : 0.2;
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                // rounded-rect coverage, 1 px soft edge
                const qx = Math.max(Math.abs(x + 0.5 - W / 2) - (W / 2 - r), 0), qy = Math.max(Math.abs(y + 0.5 - H / 2) - (H / 2 - r), 0);
                const cov = Math.min(1, Math.max(0, r + 0.5 - Math.sqrt(qx * qx + qy * qy)));
                if (cov <= 0) continue;
                const o = (y * W + x) * 4;
                buf[o] = tone[0]; buf[o + 1] = tone[1]; buf[o + 2] = tone[2]; buf[o + 3] = Math.round(255 * fillA * cov);
            }
        }
        const font = textRaster.loadFont(w.font);
        const ty = Math.round((H - font.metrics.cellHeight) / 2);
        const m = textRaster.mask(W, H, s, { font: w.font, align: 'center', spacing: w.spacing, offsetY: ty });
        const tc = fresh ? this.theme.fg : tone;
        for (let i = 0; i < m.length; i++) {
            if (!m[i]) continue;
            const a = m[i] / 255, o = i * 4, ba = buf[o + 3] / 255;
            const outA = a + ba * (1 - a);
            for (let c = 0; c < 3; c++) buf[o + c] = Math.round((tc[c] * a + buf[o + c] * ba * (1 - a)) / outA);
            buf[o + 3] = Math.round(outA * 255);
        }
        return buf;
    }

    /** "x/y" at every step, uploaded as small rects (not the whole, mostly empty, image). */
    _paintGridLabels(x) {
        const w = x.w, W = w.w, H = w.h, step = w.step || 100, font = w.font;
        const cell = textRaster.loadFont(font).metrics.cellHeight;
        const rects = [], parts = [];
        for (let gy = 0; gy < H; gy += step) {
            for (let gx = 0; gx < W; gx += step) {
                const label = (w.x + gx) + '/' + (w.y + gy);
                const lw = Math.min(W - gx - 2, textRaster.measure(label, font, 0) + 2);
                const lh = Math.min(H - gy - 2, cell);
                if (lw <= 0 || lh <= 0) continue;
                const buf = textRaster.drawText(lw, lh, label, { font, color: [255, 230, 0, 255] });
                rects.push({ x: gx + 2, y: gy + 2, w: lw, h: lh });
                parts.push(buf);
            }
        }
        this._blit(x, rects, Buffer.concat(parts));
    }

    _paintStripe(x) {
        const w = x.w, buf = Buffer.alloc(w.w * w.h * 4, 0);
        for (let px = 0; px < w.w; px++) {
            const c = (this.theme.stripeColors || M_STRIPE)[Math.min(2, Math.floor(px * 3 / w.w))];
            for (let py = 0; py < w.h; py++) c.forEach((v, i) => { buf[(py * w.w + px) * 4 + i] = v; });
        }
        this._blit(x, null, buf);
    }

    _paintScale(x) {
        const w = x.w, n = this._barMax(w) / 1000 + 1, red = this.setting('redline');
        const m = Buffer.alloc(w.w * w.h, 0), hot = Buffer.alloc(w.w * w.h, 0);
        // the rev bar right above this scale (same x and width) in driver camera wings: no numbers (they'd only fit one wing)
        const bar = (this.shown || []).filter((b) => b.type === 'shiftbar' && b.x === w.x && b.w === w.w && b.y < w.y)
            .sort((a, b) => b.y - a.y)[0];
        if (bar && this._wings(bar)) { this._blit(x, null, Buffer.alloc(w.w * w.h * 4, 0)); return; }
        for (let i = 0; i < n; i++) {
            const label = String(i);
            const lw = textRaster.measure(label, w.font, 0);
            const cx = i / (n - 1) * w.w;
            const left = Math.round(Math.max(0, Math.min(w.w - lw, cx - lw / 2)));
            const one = textRaster.mask(w.w, w.h, label, { font: w.font, x: left });
            const into = w.redFrom && i * 1000 >= red ? hot : m;
            for (let k = 0; k < m.length; k++) if (one[k] > into[k]) into[k] = one[k];
        }
        const buf = textRaster.tint(m, w.w, w.h, { color: color(this.theme, w.color || 'dim'), font: w.font });
        if (w.redFrom) {
            const hb = textRaster.tint(hot, w.w, w.h, { color: this.theme.hot, font: w.font });
            for (let k = 0; k < hot.length; k++) if (hot[k]) hb.copy(buf, k * 4, k * 4, k * 4 + 4);
        }
        this._blit(x, null, buf);
    }
}

/** A theme with its whites and greys (any colour with little tint) at k brightness; colours keep theirs. */
function pad2(n) { return n < 10 ? '0' + n : String(n); }
function mib(bytes) { return (bytes / 1048576).toFixed(1) + ' MiB'; }

module.exports = HudApp;
