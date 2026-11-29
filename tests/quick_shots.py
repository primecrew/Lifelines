"""Render stills at chosen story times via the app's own exporter (exact pixel sizes)."""
import base64, sys
from playwright.sync_api import sync_playwright
URL = "http://localhost:8765/index.html?editor=1"
out = sys.argv[1] if len(sys.argv) > 1 else "tests/out"
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    errs = []
    pg.on("console", lambda m: m.type in ("error", "warning") and errs.append(m.text))
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(1500)
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    total = pg.evaluate("FLApp.scene.tl.total")
    for name, frac, w, h in [("early", 0.12, 1920, 1080), ("mid", 0.55, 1920, 1080), ("late", 0.85, 1920, 1080), ("end", 1.0, 1920, 1080), ("vertical-mid", 0.6, 1080, 1920), ("vertical-end", 1.0, 1080, 1920)]:
        url = pg.evaluate(f"FL.exporter.renderStill(FLApp.scene, {frac}*FLApp.scene.tl.total, {w}, {h}, 12.3).toDataURL('image/png')")
        open(f"{out}/{name}.png", "wb").write(base64.b64decode(url.split(",")[1]))
    pg.screenshot(path=f"{out}/page.png")
    print("total", total, "errors", errs)
    b.close()
