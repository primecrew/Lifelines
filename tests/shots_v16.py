"""Screenshots for v1.6 review: renders stills of a family file at chosen moments.
Usage: .venv/bin/python tests/shots_v16.py [family.json] [prefix]"""
import base64, json, os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
fam = sys.argv[1] if len(sys.argv) > 1 else None
prefix = sys.argv[2] if len(sys.argv) > 2 else "shot"
extra = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
moments = json.loads(sys.argv[4]) if len(sys.argv) > 4 else None
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1440, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8765/index.html?sample=full&editor=1"); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(800)
    if fam:
        data = open(fam).read()
        pg.evaluate("(t) => { const n = FL.model.deserialize(JSON.parse(t)); FLApp.state.people = n.people; FLApp.state.settings = n.settings; FLApp.commit(); }", data)
    pg.evaluate("(o) => { Object.assign(FLApp.state.settings, o); FLApp.commit(); FLApp.pause(); }", extra)
    tl = pg.evaluate("({start: FLApp.scene.tl.start, end: FLApp.scene.tl.end, total: FLApp.scene.tl.total, storyS: FLApp.scene.tl.storyS, holdEnd: FLApp.scene.tl.holdEnd})")
    print(tl)
    ms = moments or [["y", tl["start"] + (tl["end"] - tl["start"]) * k] for k in (0.3, 0.6, 0.9)] + [["s", tl["holdEnd"] - 0.2]]
    for i, (kind, v) in enumerate(ms):
        for shape, (W, H) in (("land", (1920, 1080)), ("vert", (1080, 1920))):
            url = pg.evaluate("""([kind, v, W, H]) => { const sc = FLApp.scene; const s = kind === 'y' ? sc.tl.timeOfYear(v) : v;
                return FL.exporter.renderStill(sc, s, W, H, 12).toDataURL('image/png'); }""", [kind, v, W, H])
            fn = os.path.join(OUT, f"{prefix}-{i}-{shape}.png")
            open(fn, "wb").write(base64.b64decode(url.split(",")[1])); print(fn, kind, v)
    print("errors:", errs)
    b.close()
