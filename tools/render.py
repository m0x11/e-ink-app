"""Render a studio layout and updated data with the same JS engine as the preview."""
import argparse, base64, json
from pathlib import Path
from playwright.sync_api import sync_playwright

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('layout',type=Path)
p.add_argument('values',type=Path)
p.add_argument('output',type=Path)
args=p.parse_args()
site=Path(__file__).resolve().parents[1]/'docs/index.html'
with sync_playwright() as context:
    browser=context.chromium.launch()
    page=browser.new_page()
    page.goto(site.as_uri())
    encoded=page.evaluate('([layout,values]) => window.MaxInk.render(layout,values)',
                         [json.loads(args.layout.read_text()),json.loads(args.values.read_text())])
    frame=base64.b64decode(encoded,validate=True)
    assert len(frame)==161280
    args.output.write_bytes(frame)
    browser.close()
