#!/usr/bin/env python3
"""The M Dials badge's digits and letters (5, 3, X) as polygons, from Russo One (OFL, tools/fonts-src), the face of the
dials' own numbers: each glyph's contours flattened, at a cap height of 28 units, y down, its left side at x 0.
Prints the GLYPHS table for shared/icons.js.  python3 tools/bake_logo_glyphs.py"""
import os, json
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import RecordingPen

HERE = os.path.dirname(os.path.abspath(__file__))
font = TTFont(os.path.join(HERE, 'fonts-src', 'RussoOne-Regular.ttf'))
gs, cmap = font.getGlyphSet(), font.getBestCmap()
cap = font['OS/2'].sCapHeight or 700
K = 28.0 / cap

def flat(name, steps=6):
    pen = RecordingPen(); gs[name].draw(pen)
    out, cur, start = [], [], None
    for op, args in pen.value:
        if op == 'moveTo': cur = [args[0]]
        elif op == 'lineTo': cur.append(args[0])
        elif op == 'qCurveTo':
            pts = list(args); p0 = cur[-1]
            # implied on-curve points between consecutive off-curve ones
            offs, end = pts[:-1], pts[-1]
            segs = []
            for i, c in enumerate(offs):
                e = end if i == len(offs) - 1 else ((c[0] + offs[i + 1][0]) / 2, (c[1] + offs[i + 1][1]) / 2)
                segs.append((c, e))
            for c, e in segs:
                for s in range(1, steps + 1):
                    t = s / steps
                    cur.append(((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * e[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * e[1]))
                p0 = e
        elif op == 'curveTo':
            p0 = cur[-1]; c1, c2, e = args
            for s in range(1, steps + 1):
                t = s / steps; u = 1 - t
                cur.append((u**3*p0[0] + 3*u*u*t*c1[0] + 3*u*t*t*c2[0] + t**3*e[0], u**3*p0[1] + 3*u*u*t*c1[1] + 3*u*t*t*c2[1] + t**3*e[1]))
        elif op in ('closePath', 'endPath'):
            if len(cur) > 2: out.append(cur)
            cur = []
    return out

res = {}
for ch in '53X':
    name = cmap[ord(ch)]
    cs = flat(name)
    x0 = min(p[0] for c in cs for p in c)
    x1 = max(p[0] for c in cs for p in c)
    cl = []
    for c in cs:
        pts = []
        for p in c:
            q = [round((p[0] - x0) * K, 2), round(28 - p[1] * K, 2)]
            if not pts or q != pts[-1]: pts.append(q)      # no zero-length edges (poly() divides by an edge's length)
        if pts[0] == pts[-1]: pts.pop()
        cl.append(pts)
    res[ch] = {'w': round((x1 - x0) * K, 2), 'c': cl}
print('// tools/bake_logo_glyphs.py: Russo One (OFL) at a cap height of 28, y down; w: the ink\'s width')
print('const GLYPHS = ' + json.dumps(res, separators=(',', ':')) + ';')
