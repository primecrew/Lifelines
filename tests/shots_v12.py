"""Render v1.2 stills (exact export sizes) into docs/ or tests/out/."""
import base64, json, sys, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else "tests/out"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 900})
    pg.goto("http://localhost:8765/index.html?editor=1"); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(800)
    def still(name, w, h, when, settings=None):
        if settings: pg.evaluate(f"Object.assign(FLApp.state.settings, {json.dumps(settings)}); FLApp.commit()")
        url = pg.evaluate(f"(() => {{ const tl = FLApp.scene.tl; const s = {when}; return FL.exporter.renderStill(FLApp.scene, s, {w}, {h}, 9).toDataURL('image/png'); }})()")
        open(os.path.join(OUT, name + ".png"), "wb").write(base64.b64decode(url.split(",")[1]))
    for tag, w, h in [("1920x1080", 1920, 1080), ("1080x1920", 1080, 1920)]:
        still(f"v12-a-1999-{tag}", w, h, "tl.timeOfYear(1999)")
        still(f"v12-b-2014-drift-{tag}", w, h, "tl.timeOfYear(2014.5)")
        still(f"v12-c-2021-{tag}", w, h, "tl.timeOfYear(2021.3)")
        still(f"v12-d-whole-sky-{tag}", w, h, "tl.holdEnd - 0.3")
    still("v12-e-caption-after-fade-1920x1080", 1920, 1080, "tl.fadeEnd + tl.capS * 0.45", {"captionMode": "after"})
    still("v12-e-caption-after-fade-1080x1920", 1080, 1920, "tl.fadeEnd + tl.capS * 0.45")
    still("v12-f-caption-styled-1920x1080", 1920, 1080, "tl.holdEnd - 0.3", {"captionMode": "end", "captionFont": "sans", "captionItalic": False, "captionWeight": "light", "captionColor": "#ffd9a0", "captionAlign": "left", "captionEffect": "glow", "captionY": 0.12})
    b.close()
