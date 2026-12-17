#!/usr/bin/env python3
"""Bake the HUD's bitmap font atlases from the TTFs in tools/fonts-src/ (Barlow, Michroma, Orbitron, DSEG7, Outfit, Russo One, Titillium Web, Roboto Condensed).

    UV_CACHE_DIR=... uv run --no-project --with pillow python tools/bake_fonts.py [app_id ...]

Runs on the Mac only (needs Pillow). The car never rasterizes fonts: it blits
these pre-drawn glyphs (shared/hud_text.js). Each app has its own set (FONTS below); output per
font, in apps/<app_id>/hud/fonts/<name>.json: the metrics plus the atlas as
one alpha byte per pixel (coverage), base64 in "alpha". JSON because the kit's
build packs the app's data folders into hud.pack, which holds JSON only, and
because then the car needs no PNG decoder. Barlow is SIL OFL 1.1; the licence
ships in each app's NOTICE.

Metrics: every glyph cell is the same height, from the highest ink to the lowest
ink across the font's glyph set, so a widget's y is the top of its tallest
character. `ox` shifts a cell from the pen position (ink overhang), `advance`
moves the pen. Digits get one shared advance (tabular), so a changing number
doesn't shift sideways.
"""
import base64, json, os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'fonts-src')
APPS = os.path.join(HERE, '..', 'apps')

UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
DIGITS = '0123456789'
LOWER = 'abcdefghijklmnopqrstuvwxyz'
# HUD Widgets, fitted to the part of the 800x480 HUD the driver can see (485x278 from the Nov 5 2026 grid
# photo; 560x280 since Nov 9, the sizes stayed): hero 140 -> 96, big 42 -> 34, mid 30 -> 24; label and small stay, BMW's own "mph" is that size.
HUD_FONTS = [
    # name, file, px size, characters
    ('hero', 'BarlowSemiCondensed-SemiBold.ttf', 96, DIGITS + 'PRND-'),
    ('big', 'BarlowSemiCondensed-Medium.ttf', 34, DIGITS + ':.-° PRNDSM'),
    ('mid', 'BarlowSemiCondensed-Medium.ttf', 24, DIGITS + ':.-° ' + UPPER),
    ('label', 'Barlow-Medium.ttf', 15, UPPER + DIGITS + '/.:-°%>· '),
    ('small', 'Barlow-Medium.ttf', 13, UPPER + DIGITS + '/.:-°%>· '),
    # Retro: seven-segment digits (DSEG7 Classic, SIL OFL; the unlit 8s behind are the same font in "track")
    ('d7_hero', 'DSEG7Classic-Bold.ttf', 76, DIGITS + 'PRN-', 0, None, {'R': 'r', 'N': 'n'}),   # r and n: seven segments can't draw R or N
    ('d7_mid', 'DSEG7Classic-Bold.ttf', 26, DIGITS + '-.:'),
    # Vector: now playing (any printable ASCII: a song's text is folded to it, hud.js mediaText)
    ('np_title', 'BarlowSemiCondensed-SemiBold.ttf', 22, ''.join(chr(i) for i in range(32, 127))),
    ('np_small', 'Barlow-Medium.ttf', 16, ''.join(chr(i) for i in range(32, 127))),
]
# Cluster Themes, 1920x720 LCD. GT3: the race-dash look, Barlow Condensed.
CLUSTER_FONTS = [
    ('gear', 'BarlowCondensed-Bold.ttf', 330, DIGITS + 'PRND-'),
    ('big', 'BarlowCondensed-Bold.ttf', 124, DIGITS + '.:-'),   # 124: "20.3 PSI" fits a 280 px box beside the hood; ':' for a clock in a readout slot
    ('value', 'BarlowCondensed-Bold.ttf', 92, DIGITS + '.:- PRND°', 0, None, None, '°'),   # °: a readout slot showing a temperature (tucked: the cell keeps its height)
    ('small', 'BarlowCondensed-Bold.ttf', 50, DIGITS + '.:-° '),
    ('unit', 'BarlowCondensed-SemiBold.ttf', 34, UPPER + DIGITS + '/°%>·.: -'),
    ('head', 'BarlowCondensed-SemiBold.ttf', 24, UPPER + DIGITS + '/°%>·.: -'),
    ('scale', 'BarlowCondensed-SemiBold.ttf', 30, DIGITS),
    ('badge', 'BarlowCondensed-SemiBold.ttf', 30, UPPER + LOWER + DIGITS + ' -'),   # the model badge (shared/badges.js)
    # M Dials (the M5 F90's cluster), both SIL OFL, the nearest open faces to BMW's own (which can't be shipped): Russo One,
    # heavy and squared, for the scale numbers, the speed and the gear; Titillium Web Bold, narrow, for the small print and the strip
    ('m5_num', 'RussoOne-Regular.ttf', 38, DIGITS, 0, None, None, '', True, 1.11, {'one': 0.6}),
    ('m5_snum', 'RussoOne-Regular.ttf', 21, DIGITS + '/', 0, None, None, '', True, 1.11, {'one': 0.6}),    # the side gauges' numbers (1, 1/2, 0, 170 ...)
    ('m5_rng', 'RussoOne-Regular.ttf', 27, DIGITS + '-', 0, None, None, '', True, 1.11, {'one': 0.6}),     # the range under the fuel gauge
    ('m5_rnum', 'RussoOne-Regular.ttf', 45, '12345678', 0, None, None, '', True, 1.52, {'one': 0.52}),   # the rev dial's digits: a little taller and much wider (photo)
    ('m5_speed', 'RussoOne-Regular.ttf', 48, DIGITS + '-', 0, None, None, '', False, 1.46, {'one': 0.6}),
    ('m5_gearb', 'RussoOne-Regular.ttf', 66, 'PRNDSM-' + DIGITS, 0, None, None, '', False, 1.0, {'one': 0.76, 'oneFlag': 0.25, 'oneCut': False}),
    # the small print: Roboto Condensed (SIL OFL) drawn a little wider where BMW Type Next is (the setup row, the strip, the mode list)
    ('m5_lab', 'RobotoCondensed[wght].ttf', 29, UPPER + LOWER + DIGITS + ' ./+-:°', 0, [600]),
    ('m5_set', 'RobotoCondensed[wght].ttf', 21, UPPER + LOWER + DIGITS + ' -/', 0, [600], None, '', False, 1.14),        # the setup row (Sport, Comfort ...)
    ('m5_small', 'RobotoCondensed[wght].ttf', 24, UPPER + LOWER + DIGITS + ' ./x°', 0, [700]),   # km/h, 1/min x 1000, TOTAL, TRIP, the units
    ('m5_val', 'RobotoCondensed[wght].ttf', 40, DIGITS + ' .:+-°C', 0, [740], None, '', False, 0.97),                 # the strip's distances
    ('m5_clk', 'RobotoCondensed[wght].ttf', 32, DIGITS + ' .:+-°CF', 0, [650], None, '', False, 1.05, {'space': 0.14}),   # the clock and the temperature
    ('m5_tag', 'RobotoCondensed[wght].ttf', 22, UPPER + LOWER + ' °', 0, [650], None, '', False, 0.98),
    ('m5_unit', 'RobotoCondensed[wght].ttf', 16, 'kmi°CF/h', 0, [700]),                       # the side gauges' small units
    ('m5_pop', 'RobotoCondensed[wght].ttf', 29, UPPER + LOWER + ' ', 0, [420], None, '', False, 1.15),   # the drive mode list: regular, wider               # TOTAL, TRIP, the strip's units
    # M: the wide squared numbers (Michroma, SIL OFL) and Barlow for the small print
    ('m_num', 'Orbitron[wght].ttf', 36, DIGITS, 0, 'Black', {'0': 'O'}),
    ('m_gear', 'Orbitron[wght].ttf', 125, 'PRNDSM-' + DIGITS, 3, 'Black', {'0': 'O'}),
    ('m_speed', 'Orbitron[wght].ttf', 78, DIGITS + '-', 3, 'Black', {'0': 'O'}),
    ('m_gl', 'Orbitron[wght].ttf', 25, DIGITS + '/.-', 0, 'Black', {'0': 'O'}),
    ('m_val', 'Barlow-Medium.ttf', 54, DIGITS + ':+-.'),
    ('m_mid', 'Orbitron[wght].ttf', 34, DIGITS + ':+-.', 0, 'Bold', {'0': 'O'}),
    ('m_tyre', 'Orbitron[wght].ttf', 25, DIGITS + '.-:', 0, 'Bold', {'0': 'O'}),   # ':' for M's map-view clock (fit)
    ('m_unit', 'Barlow-Medium.ttf', 30, LOWER + UPPER + '°/-.'),
    ('m_label', 'Orbitron[wght].ttf', 20, UPPER + DIGITS + ' -/%°', 0, 'Bold'),   # digits, / % °: the M readout slots' names and units
    ('m_tiny', 'Barlow-Medium.ttf', 26, LOWER + DIGITS + 'CF./ -°'),
    ('m_badge', 'Barlow-Medium.ttf', 26, UPPER + LOWER + DIGITS + ' -'),
    # Sport: BMW Live Cockpit style, the wide numbers in Michroma like BMW's own
    ('s_scale', 'Michroma-Regular.ttf', 27, DIGITS, 1),
    ('s_speed', 'Michroma-Regular.ttf', 74, DIGITS + '-', 3),
    ('s_hero', 'Michroma-Regular.ttf', 132, DIGITS + '-', 3),   # the big speed in the middle while no map shows (Nov 13 2026)
    ('s_gear', 'Michroma-Regular.ttf', 70, DIGITS + 'PRNDSM-', 3),
    ('s_val', 'Michroma-Regular.ttf', 26, DIGITS + ':+-.', 1),
    ('s_unit', 'Barlow-Medium.ttf', 24, LOWER + UPPER + DIGITS + '°/-. '),
    ('s_label', 'BarlowSemiCondensed-SemiBold.ttf', 30, UPPER + DIGITS + ' .'),
    ('s_gl', 'Michroma-Regular.ttf', 21, DIGITS + '/', 1),
    # Vector: the music panel's song title and artist (any printable ASCII: a song's text is folded to it, hud.js
    # mediaText), the ring gauges' numbers and labels, the track time
    ('v_title', 'BarlowSemiCondensed-SemiBold.ttf', 38, ''.join(chr(i) for i in range(32, 127))),
    ('v_artist', 'Barlow-Medium.ttf', 26, ''.join(chr(i) for i in range(32, 127))),
    ('v_val', 'Michroma-Regular.ttf', 22, DIGITS + '.-+', 1),
    ('v_label', 'BarlowSemiCondensed-SemiBold.ttf', 19, UPPER + LOWER + DIGITS + ' °%/.-'),
    ('v_time', 'Michroma-Regular.ttf', 16, DIGITS + ':-', 1),
    # Minimal: one huge speed, the gear, small print
    ('n_speed', 'BarlowSemiCondensed-Medium.ttf', 260, DIGITS + '-'),
    ('n_gear', 'BarlowSemiCondensed-SemiBold.ttf', 110, DIGITS + 'PRNDSM-'),
    ('n_unit', 'Barlow-Medium.ttf', 34, LOWER + UPPER + '/'),
    # Cruise and Minimal labels (r_label: the Roadster theme's, kept when Roadster was removed in 0.17.8)
    ('r_label', 'BarlowSemiCondensed-SemiBold.ttf', 24, UPPER + LOWER + DIGITS + '/°%.: -'),
    # Drag: the 0-60 clock
    ('timer', 'BarlowCondensed-Bold.ttf', 220, DIGITS + '.-'),
    # Rally: the huge gear and the readouts in the arc
    ('y_gear', 'BarlowCondensed-Bold.ttf', 300, DIGITS + 'PRNDSM-'),
    ('y_val', 'BarlowCondensed-Bold.ttf', 76, DIGITS + '.:-+°', 0, None, None, '°'),
    # Retro 80s: seven-segment digits (DSEG7 Classic, SIL OFL; the unlit 8s behind are the same font in "track")
    ('d7_big', 'DSEG7Classic-Bold.ttf', 170, DIGITS + '-'),
    ('d7_val', 'DSEG7Classic-Bold.ttf', 60, DIGITS + '-.:'),
    ('d7_sm', 'DSEG7Classic-Bold.ttf', 42, DIGITS + '-.:'),
    ('d7_gear', 'DSEG7Classic-Bold.ttf', 190, DIGITS + 'PRN-', 0, None, {'R': 'r', 'N': 'n'}),   # r and n: seven segments can't draw R or N
    # Cruise: calm, light numbers
    ('c_speed', 'BarlowSemiCondensed-Medium.ttf', 150, DIGITS + '-'),
    ('c_val', 'BarlowSemiCondensed-Medium.ttf', 62, DIGITS + '.:-+°'),
    # Ribbon: Outfit (SIL OFL), thin and calm: the huge speed, the side readouts, small spaced labels
    ('b_speed', 'Outfit[wght].ttf', 250, DIGITS + '-', 0, 'ExtraLight'),
    ('b_val', 'Outfit[wght].ttf', 44, DIGITS + '.:-+°% ' + LOWER + UPPER, 0, 'Light'),
    ('b_label', 'Outfit[wght].ttf', 20, UPPER + DIGITS + "' .-", 0, 'SemiBold'),
    ('b_unit', 'Outfit[wght].ttf', 26, UPPER + LOWER + '/', 0, 'Medium'),
    ('b_gear', 'Outfit[wght].ttf', 32, DIGITS + 'PRNDSM-', 0, 'SemiBold'),
    ('b_scale', 'Outfit[wght].ttf', 20, DIGITS, 0, 'Medium'),
    # Highway (layout highway.json, Dec 12 2026): the race-dash Barlow Condensed, sized for a glance on the motorway: the huge
    # speed beside the map (the one in the middle without a map is "gear"), the clock, the gear and outside temperature,
    # the cruise control's set speed and its word
    ('hw_speed', 'BarlowCondensed-Bold.ttf', 250, DIGITS + '-'),
    ('hw_clock', 'BarlowCondensed-Bold.ttf', 150, DIGITS + ':-'),
    ('hw_val', 'BarlowCondensed-Bold.ttf', 96, DIGITS + 'PRNDSM-+°'),
    ('hw_set', 'BarlowCondensed-Bold.ttf', 66, DIGITS + '-'),
    ('hw_word', 'BarlowCondensed-SemiBold.ttf', 38, UPPER + DIGITS + ' /.'),
]
FONTS = {'jitters_cluster': CLUSTER_FONTS}     # (HUD_FONTS: the HUD Widgets app, not in JittersCluster)
PAD = 2
ATLAS_W = 1024


def one_glyph(font, glyph, stroke, top, height, adv, width, flag=0.30, cut=True):
    """The M figures' 1 (BMW M5 F90 cluster photo): a stem with a long flat flag to the left, its lower corner cut, no foot.
    Drawn 4x and scaled down; the stem as wide as the face's own 1, the figure as tall as its 0."""
    b0 = font.getbbox(glyph('0'), anchor='ls', stroke_width=stroke)
    H = b0[3] - b0[1]
    m = Image.new('L', (int(H * 2), int(H * 2)), 0)
    ImageDraw.Draw(m).text((int(H * 0.5), int(H * 1.5)), glyph('1'), font=font, fill=255, anchor='ls', stroke_width=stroke)
    cols = [x for x in range(m.width) if m.getpixel((x, int(H * 1.5) - max(2, int(H * 0.25)))) > 128]
    stem = (max(cols) - min(cols) + 1) if cols else H * 0.3
    Wd = width if width is not True else 0.76             # flag + stem, in heights (the photo's gear 1 is 0.76 H wide)
    # flag: its thickness in heights; cut: its lower left corner cut (the scale's 1s), else square (the gear's 1)
    poly = [(0, 0), (Wd, 0), (Wd, 1), (Wd - stem / H, 1), (Wd - stem / H, flag)] + ([(0.10, flag), (0, flag - 0.13)] if cut else [(0, flag)])
    S = 4
    pad = PAD
    wpx = int(round(Wd * H)) + 2 * pad
    big = Image.new('L', (wpx * S, height * S), 0)
    y0 = (b0[1] - top) + pad                              # the 0's top in the cell
    ImageDraw.Draw(big).polygon([((pad + x * H) * S, (y0 + y * H) * S) for x, y in poly], fill=255)
    img = big.resize((wpx, height), Image.LANCZOS)
    side = max(0.0, (adv - Wd * H) / 2)
    return img, side, max(adv, Wd * H + 2 * side)


def bake(out, name, file, size, chars, stroke=0, weight=None, subs=None, tuck='', prop=False, sx=1.0, opts=None):
    """stroke: px of extra weight round every glyph (Michroma has one weight). weight: a named instance of a
    variable font (Orbitron: Regular .. Black), for the M theme's squared BMW-style gear, speed and numbers.
    subs: {char: glyph drawn for it} (Orbitron's zero is slashed; the M8's is plain, so its O stands in).
    tuck: characters added to a font after layouts were built on its cell height (° on value / y_val, Nov 7 2026):
    they don't count towards the cell, and one that rises above it is drawn lower so its top meets the cell's.
    sx: the glyphs drawn this much wider than the face's own (the M5's numbers are wider than any open face's).
    opts: {'one': True} draws the 1 as BMW's M figures have it (a long flat flag to the left with its lower corner cut, no foot),
    as tall as the 0 and as heavy as the face's own stem; {'one': w} makes it w heights wide; 'oneFlag' its flag's thickness (heights),
    'oneCut': False a square flag."""
    opts = opts or {}
    font = ImageFont.truetype(os.path.join(SRC, file), size)
    if isinstance(weight, (list, tuple)): font.set_variation_by_axes(list(weight))     # axes in the font's order (e.g. weight, width)
    elif weight: font.set_variation_by_name(weight)
    subs = subs or {}
    glyph = lambda c: subs.get(c, c)
    ink = [c for c in chars if c != ' ']
    boxes = {c: font.getbbox(glyph(c), anchor='ls', stroke_width=stroke) for c in ink}
    top = min(b[1] for c, b in boxes.items() if c not in tuck)
    bottom = max(b[3] for c, b in boxes.items() if c not in tuck)
    drop = {c: max(0, top - boxes[c][1]) for c in tuck if c in boxes}
    height = bottom - top + 2 * PAD
    # prop: the digits keep their own widths (a scale's fixed numbers, the M5's "210"), not one shared advance
    tab = 0 if prop else (max(font.getlength(glyph(d)) for d in DIGITS if d in chars) + 2 * stroke) * sx if any(d in chars for d in DIGITS) else 0

    cells = []
    for c in chars:
        adv = font.getlength(glyph(c)) + (2 * stroke if c != ' ' else 0)
        if c == ' ':
            if opts.get('space'): adv = size * opts['space']           # a narrower space (the M5 strip's "+ 17.5")
            cells.append((c, None, 0, round((adv if adv else size * 0.25) * sx)))
            continue
        l, _, r, _ = boxes[c]
        w = r - l + 2 * PAD
        img = Image.new('L', (w, height), 0)
        ImageDraw.Draw(img).text((PAD - l, PAD - top + drop.get(c, 0)), glyph(c), font=font, fill=255, anchor='ls', stroke_width=stroke, stroke_fill=255)
        if c == '1' and opts.get('one'):
            img, l, adv = one_glyph(font, glyph, stroke, top, height, adv, opts['one'], opts.get('oneFlag', 0.30), opts.get('oneCut', True))
            w = img.width
        if sx != 1.0:
            img = img.resize((max(1, round(w * sx)), height), Image.LANCZOS)
            l, adv = l * sx, adv * sx
        shift = (tab - adv) / 2 if c in DIGITS and tab else 0
        cells.append((c, img, round(l - PAD + shift), round(tab if c in DIGITS and tab else adv)))

    # simple row packing
    x = y = 0
    placed = {}
    for c, img, ox, adv in cells:
        if img is None:
            continue
        if x + img.width > ATLAS_W:
            x, y = 0, y + height
        placed[c] = (x, y)
        x += img.width
    atlas_h = y + height
    atlas = Image.new('L', (ATLAS_W, atlas_h), 0)
    glyphs = {}
    for c, img, ox, adv in cells:
        if img is None:
            glyphs[c] = {'x': 0, 'y': 0, 'w': 0, 'h': 0, 'ox': 0, 'advance': adv}
            continue
        gx, gy = placed[c]
        atlas.paste(img, (gx, gy))
        glyphs[c] = {'x': gx, 'y': gy, 'w': img.width, 'h': img.height, 'ox': ox, 'advance': adv}
    meta = {'source': file, 'size': size, 'cellHeight': height, 'baseline': PAD - top, 'glyphs': glyphs,
            'width': ATLAS_W, 'height': atlas_h, 'alpha': base64.b64encode(atlas.tobytes()).decode('ascii')}
    with open(os.path.join(out, name + '.json'), 'w') as f:
        json.dump(meta, f, separators=(',', ':'), ensure_ascii=False)
    print('%-6s %3dpx  cell height %3d  atlas %dx%d  %d glyphs' % (name, size, height, ATLAS_W, atlas_h, len(glyphs)))


if __name__ == '__main__':
    import sys
    for app in sys.argv[1:] or sorted(FONTS):
        out = os.path.join(APPS, app, 'hud', 'fonts')
        os.makedirs(out, exist_ok=True)
        print(app)
        for spec in FONTS[app]:
            bake(out, *spec)
