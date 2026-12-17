"""Optional Chromium window measurement. Run against a started bench with Playwright installed."""
import json
import os
import time
import urllib.request
from playwright.sync_api import sync_playwright

url = 'http://127.0.0.1:' + os.getenv('BENCH_PORT', '8078') + '/'


def post(endpoint, **payload):
    with urllib.request.urlopen(url + endpoint, json.dumps(payload).encode(), timeout=5) as r:
        assert r.status == 204


for key, value in [('byMode', False), ('keepStrip', False), ('updateRate', 'fast'), ('hudLayout', 'm5')]:
    post('setting', key=key, value=value)
post('signals', mode='manual', values={'rpm': 900, 'speed': 0})
time.sleep(3)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'),
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1920, 'height': 720})
    page.on('pageerror', lambda error: print('page error', error))
    page.goto(url + '?only=1&clean=1&car=0')
    page.wait_for_timeout(4000)
    # Count completed canvas compositions via the existing frame() clear.
    # Software WebGL and browser scheduling are not a model of the KOMBI.
    page.evaluate("""() => {
        const c = document.querySelector('#hud').getContext('2d'), clear = c.clearRect;
        window.redraw = [];
        c.clearRect = function(...args) {
            redraw.push(performance.now());
            return clear.apply(this, args);
        };
    }""")
    start = time.monotonic()
    for i in range(200):
        x = abs(i % 60 - 30) / 30
        post('signals', mode='manual', values={'rpm': 800+6000*x, 'speed': 180*x, 'gear': 3})
        time.sleep(max(0, start+(i+1)*0.05-time.monotonic()))
    t = page.evaluate('redraw')
    assert len(t) > 1
    gaps = sorted(b-a for a, b in zip(t, t[1:]))
    print('browser canvas redraw/s', round(1000*len(gaps)/(t[-1]-t[0]), 2),
          'p50/p95/max ms', [round(gaps[int((len(gaps)-1)*q)], 1) for q in (.5, .95, 1)])
    browser.close()
