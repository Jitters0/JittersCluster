#!/usr/bin/env python3
"""Write the Highway theme's layout (apps/jitters_cluster/hud/layouts/highway.json). Edit this and run it again:

    python3 tools/gen_highway.py

The motorway screen (Dec 12 2026, the owner's pick of eight sketches): the speed huge on the left with the cruise
control under it, the Waze map in the middle, the clock, the gear, the outside temperature and the fuel on the right.
Without the map (mapUp off) the speed and the cruise control move to the middle and the drive mode takes the left.

Rules the layout keeps (from the other themes and the car):
  - everything ends at y 660, above BMW's bottom strip, so "Leave BMW's bottom strip clear" changes nothing but the strip;
  - nothing reaches over BMW's gear letter (x 1380-1460, y 660 down), which makes BMW draw its black box;
  - clear of the hood's curve over the top corners (shared/visible.js);
  - the outside temperature is the car's own sensor ({{ambient}}), blue at 3 C and under (smart_temps.js);
  - the cruise control (shared/cruise.js, not yet confirmed on a car) shows only while the car says it is set: a green
    ring while it holds the speed, a grey one while paused, nothing while it is off or the car sends nothing.
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'apps', 'jitters_cluster', 'hud', 'layouts', 'highway.json')
FONTS = os.path.join(HERE, '..', 'apps', 'jitters_cluster', 'hud', 'fonts')


def cell(font):
    with open(os.path.join(FONTS, font + '.json')) as f:
        return json.load(f)['cellHeight']


def text(id, x, y, w, txt, font, color='fg', align='center', **kw):
    d = {'id': id, 'type': 'text', 'z': 5, 'x': x, 'y': y, 'w': w, 'h': cell(font), 'text': txt, 'font': font,
         'color': color, 'align': align}
    d.update(kw)
    return d


def ring(id, x, y, size, signal, color, **kw):
    """The cruise control's ring: a full-circle arc lit while its signal is 1; the theme's track is see-through."""
    d = {'id': id, 'type': 'arc', 'class': 'content', 'z': 2, 'x': x, 'y': y, 'w': size, 'h': size, 'signal': signal,
         'min': 0, 'max': 1, 'width': 10 if size >= 140 else 9, 'color': color, 'start': 0, 'sweep': 360, 'conn': 1}
    d.update(kw)
    return d


def cruise(prefix, rx, ry, size, wx, toggle):
    """Ring at (rx, ry), the set speed in it, mode, state and unit to its right from x wx."""
    set_font = 'hw_set'
    return [
        ring(prefix + 'ring_on', rx, ry, size, 'cruiseOn', 'arc', toggle=toggle),
        ring(prefix + 'ring_paused', rx, ry, size, 'cruisePause', 'paused', toggle=toggle),
        text(prefix + 'set', rx, ry + (size - cell(set_font)) // 2, size, '{{cruiseSet}}', set_font,
             colorBy='cruise', toggle=toggle),
        text(prefix + 'word', wx, ry + size // 2 - cell('hw_word') - 18, 136, '{{cruiseWord}}', 'hw_word', 'arc', 'left',
             colorBy='cruise', toggle=toggle),
        text(prefix + 'unit', wx, ry + size // 2 + 19, 136, '{{cruiseUnit}}', 'unit', 'fg', 'left', toggle=toggle),
        text(prefix + 'state', wx, ry + size // 2 - 18, 136, '{{cruiseState}}', 'unit', 'fg', 'left', toggle=toggle),
    ]


W = []
# Only the fill needs to cover the entire panel. Draw the two rules in small layers.
W.append({'id': 'frame', 'type': 'fill', 'class': 'content', 'z': 1, 'x': 0, 'y': 0, 'w': 1920, 'h': 660, 'color': 'bg',
          'hole': [424, 130, 1072, 470], 'holeWhen': 'mapUp', 'holeInset': 6, 'holeRadius': 28})
for part, y in [('clock', 350), ('fuel', 500)]:
    W.append({'id': 'rule_' + part, 'type': 'fill', 'z': 2, 'x': 1525, 'y': y,
              'w': 300, 'h': 2, 'color': 'line', 'conn': 2})
# the fuel bar: the reserve end red
W.append({'id': 'fuel', 'type': 'meter', 'class': 'content', 'z': 2, 'x': 1525, 'y': 586, 'w': 300, 'h': 10,
          'signal': 'fuel', 'min': 0, 'max': 1, 'segments': 60, 'gap': 0, 'colors': ['hot', 'fg', 'fg'], 'at': [0.15, 1],
          'trackColor': 'rule'})

# --- with the map: the speed and the cruise control on the left
W.append(text('speed', 60, 196, 360, '{{speed}}', 'hw_speed', nativeDigits=True, own=True, toggle='mapUp'))
W.append(text('speed_unit', 60, 400, 360, '{{u:speed}}', 'unit', 'dim', toggle='mapUp'))
W += cruise('cc_', 110, 466, 150, 280, 'mapUp')

# --- without the map: the speed and the cruise control in the middle, the drive mode on the left
W.append(text('speed_mid', 560, 150, 800, '{{speed}}', 'gear', nativeDigits=True, own=True, toggle='!mapUp'))
W.append(text('speed_mid_unit', 560, 412, 800, '{{u:speed}}', 'unit', 'dim', toggle='!mapUp'))
W += cruise('ccm_', 812, 470, 128, 958, '!mapUp')
W.append(text('mode_head', 90, 200, 320, 'MODE', 'head', 'dim', 'left', spacing=3, toggle='!mapUp'))
W.append(text('mode', 90, 236, 320, '{{mode}}', 'hw_word', 'fg', 'left', toggle='!mapUp'))

# --- the right column, the same with or without the map
W.append(text('clock', 1500, 186, 350, '{{time}}', 'hw_clock'))   # "00:00" is 333 px wide
W.append(text('ampm', 1520, 304, 310, '{{ampm}}', 'head', 'dim'))
W.append(text('gear', 1520, 385, 150, '{{gear}}', 'hw_val', hotWhen='now', fit=['value']))
W.append(text('outside', 1680, 385, 150, '{{ambient}}°', 'hw_val', fit=['c_val', 'b_val']))
W.append({'id': 'fuel_icon', 'type': 'icon', 'icon': 'fuel', 'z': 5, 'x': 1525, 'y': 529, 'w': 30, 'h': 35, 'color': 'dim'})
W.append(text('range', 1565, 530, 260, '{{range}} {{u:dist}}', 'unit', 'fg', 'right'))

W.append(text('badge', 810, 70, 300, '{{badge}}', 'badge', 'dim', toggle='!mapUp'))

# --- full screen ("Leave BMW's bottom strip clear" off): the theme's own strip row (the average speed and this drive's distance), BMW's gear letter left
# uncovered (x 1380-1460)
W.append({'id': 'strip_cover_l', 'type': 'fill', 'class': 'content', 'z': 0, 'x': 0, 'y': 660, 'w': 1380, 'h': 60, 'color': 'bg', 'stripRow': 'l'})
W.append({'id': 'strip_cover_r', 'type': 'fill', 'class': 'content', 'z': 0, 'x': 1460, 'y': 660, 'w': 460, 'h': 60, 'color': 'bg', 'stripRow': 'r'})
for d in [
    text('strip_avg', 760, 676, 400, 'AVG {{avgSpeed}} {{u:speed}}', 'r_label', 'dim'),
    text('strip_trip', 1560, 676, 260, '{{tripDist}} {{u:dist}}', 'r_label', 'dim', 'right'),
]:
    d['z'] = 3
    d['stripRow'] = 'r' if d['x'] >= 1460 else 'l'
    W.append(d)

for widget in W:
    if widget.get('toggle') in ('mapUp', '!mapUp'):
        widget['mapLive'] = widget.pop('toggle') == 'mapUp'

layout = {
    'schemaVersion': 2, 'name': 'Highway', 'packWaste': 3, 'theme': 'highway', 'mapLive': True,
    '_about': "Highway cluster, generated by tools/gen_highway.py (edit that and regenerate): the motorway screen. The speed huge "
              "on the left with the cruise control under it (a green ring with the set speed while it holds, grey while "
              "paused, nothing while off or the car sends nothing: shared/cruise.js, not yet confirmed on a car), the Waze "
              "map in the middle ('Show Waze map inside the theme'), the clock, the gear, the outside "
              "temperature (the car's sensor) and the fuel on the right. Without the map the speed and the cruise control "
              "move to the middle. Both layouts stay loaded while the map comes and goes. Everything ends at y 660, "
              "BMW's gear letter left uncovered; full screen adds the average "
              "speed and the trip along the bottom. Widget reference: shared/hud.js header.",
    'widgets': W,
}
with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
    json.dump(layout, f, indent=2, ensure_ascii=False)
    f.write('\n')
print('wrote', os.path.relpath(OUT), len(W), 'widgets')
