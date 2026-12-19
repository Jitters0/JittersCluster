"""Compile the panel shaders with the bench's own WebGL linker. No car or server."""
import json
import os
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
sources = json.loads(subprocess.check_output(['node', '-e', r"""
    const out = {};
    for (const file of ['shaders','z_shaders']) {
        for (const [name,src] of Object.entries(require('./shared/'+file))) {
            out[file+'.'+name] = src;
        }
    }
    out.alpinaLookup = '#define ALPINA_LOOKUP\n' + out['shaders.aview'];
    console.log(JSON.stringify(out));
"""], cwd=root))
# Use the same vertex shader and compiler as the emulator. Skip the
# event stream, frame loop and live images for this isolated check.
html = (root / 'bench/page.html').read_text()
compiler = html[html.index('const glCanvas ='):html.index('// asset key ->')]
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'),
        args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    errors = page.evaluate('(shaders) => {' + compiler + """
        const failures = {};
        for (const [name,src] of Object.entries(shaders)) {
            const result = compile(src);
            if (result.err) failures[name] = result.err;
        }
        return failures;
    }""", sources)
    browser.close()
if errors:
    raise SystemExit(json.dumps(errors, indent=2))
print(len(sources), 'WebGL programs linked')
