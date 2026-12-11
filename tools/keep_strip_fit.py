#!/usr/bin/env python3
"""
keep_strip_fit.py - JittersCluster: write the "keepStrip" overrides into the KurdBimmer layouts that draw past y 660.

"Leave BMW's bottom strip clear" (setting keepStrip) leaves out every widget marked "stripRow", so the theme ends at
y 660 and BMW's own strip (range, clock, street, drive mode, gear, outside temperature) shows under it. Most themes
already end there. Three KurdBimmer themes did not:

  cream     full-height backdrop, both big dials (faces down to about y 696), the middle panel and the LCD
  radar     full-height backdrop
  radarred  full-height backdrop

For those, each affected widget gets "keepStrip": { ...fields } that shared/hud.js puts in place of its own while the
switch is on. Cream's dials shrink about their top (each with its numbers and readouts), the panel ends above the
strip and the LCD moves up. Run it again after regenerating a layout:

    python tools/keep_strip_fit.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAYOUTS = os.path.join(ROOT, 'apps', 'jitters_cluster', 'hud', 'layouts')
STRIP_TOP = 660
GAP = 4                      # what is left between the theme and BMW's strip


def load(name):
    with open(os.path.join(LAYOUTS, name + '.json'), encoding='utf-8') as f:
        return json.load(f)


def save(name, layout):
    with open(os.path.join(LAYOUTS, name + '.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(layout, f, indent=2, ensure_ascii=False)
        f.write('\n')


def by_id(layout):
    return {w['id']: w for w in layout['widgets']}


def clamp_backdrop(w):
    """a fill that runs into the strip ends at its top"""
    if w['y'] + w['h'] > STRIP_TOP:
        w['keepStrip'] = {'h': STRIP_TOP - w['y']}


def scale_about(w, ox, oy, k):
    """the widget's box (whole px) and a dial's centre / radius scaled by k about (ox, oy)"""
    o = {
        'x': round(ox + (w['x'] - ox) * k), 'y': round(oy + (w['y'] - oy) * k),
        'w': round(w['w'] * k), 'h': round(w['h'] * k),
    }
    if 'dial' in w:
        d = dict(w['dial'])
        d['center'] = [round(ox + (d['center'][0] - ox) * k, 3), round(oy + (d['center'][1] - oy) * k, 3)]
        d['radius'] = round(d['radius'] * k, 2)
        o['dial'] = d
    if w['type'] == 'text':
        # the text keeps its baked font size: only its box moves, centred where the scaled box is
        o['w'], o['h'] = w['w'], w['h']
        o['x'] = round(ox + (w['x'] + w['w'] / 2 - ox) * k - w['w'] / 2)
        o['y'] = round(oy + (w['y'] + w['h'] / 2 - oy) * k - w['h'] / 2)
    w['keepStrip'] = o


def cream():
    L = load('cream')
    W = by_id(L)
    clamp_backdrop(W['bg'])
    # the dials: their faces reach about 1.02 radius below the centre (the bezel); shrink each about the top of its box
    # so the face ends GAP above the strip. The numbers and readouts of a dial move with it.
    for dial, members in (('rev_dial', ['rn', 'rev_']), ('spd_dial', ['sk', 'sm', 'spd_'])):
        d = W[dial]
        cx, cy, r = d['dial']['center'][0], d['dial']['center'][1], d['dial']['radius']
        bottom = cy + r * 1.02
        ox, oy = cx, d['y']
        k = (STRIP_TOP - GAP - oy) / (bottom - oy)
        for w in L['widgets']:
            if w['id'] == dial or (w['type'] == 'text' and any(w['id'].startswith(p) for p in members)):
                scale_about(w, ox, oy, k)
    # the middle panel ends above the strip; the LCD and its text move up by what it ran over
    lift = W['lcd']['y'] + W['lcd']['h'] - (STRIP_TOP - GAP - 8)
    for i in ('lcd', 'lcd_trip', 'lcd_odo', 'lcd_a', 'lcd_v1', 'lcd_v2'):
        W[i]['keepStrip'] = {'y': W[i]['y'] - lift}
    # the gear column (P R N D, a box and its letter each) and the lamps beside it close up so D ends above the LCD
    lcd_top = W['lcd']['y'] - lift
    p0 = W['gb_P']['y']
    top = W['panel']['boxes'][0]['y'] + 4
    step = (lcd_top - 5 - W['gb_D']['h'] - top) / 3
    for i, g in enumerate('PRND'):
        dy = round(top + i * step) - (p0 + i * (W['gb_R']['y'] - p0))
        for wid in ('gb_' + g, 'gt_' + g):
            W[wid]['keepStrip'] = {'y': W[wid]['y'] + dy}
    for wid, row in (('beam_a', 0), ('fog_a', 0), ('beam_b', 1), ('fog_b', 1)):
        W[wid]['keepStrip'] = {'y': W[wid]['y'] + round(top + row * step) - (p0 + row * (W['gb_R']['y'] - p0))}
    p = W['panel']
    p['keepStrip'] = {'h': STRIP_TOP - p['y'], 'boxes': [dict(b, h=STRIP_TOP - GAP - b['y']) for b in p['boxes']]}
    save('cream', L)
    print('cream: dials scaled, LCD up', lift, 'px')


def radar(name):
    L = load(name)
    clamp_backdrop(by_id(L)['bg'])
    save(name, L)
    print(name + ': backdrop ends at', STRIP_TOP)


if __name__ == '__main__':
    cream()
    radar('radar')
    radar('radarred')
