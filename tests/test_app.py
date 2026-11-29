"""End-to-end checks for Family Lifelines (Playwright, headless Chromium).
Run:  python3 -m http.server 8765  (in the project root), then
      .venv/bin/python tests/test_app.py
"""
import base64, json, os, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "http://localhost:8765/index.html?sample=full&editor=1"
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
DOCS = os.path.join(ROOT, "docs")
results = []

def check(name, cond, info=""):
    results.append((name, bool(cond), info)); print(("PASS " if cond else "FAIL ") + name + (f"  [{info}]" if info else ""))

with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1600, "height": 900}, accept_downloads=True, device_scale_factor=2)
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1200)

    # sample data renders
    n = pg.evaluate("FLApp.scene.people.length")
    check("sample family loads (13 valid people)", n == 13, f"n={n}")
    check("example-data note visible", pg.is_visible("#sample-note"))
    # canvas crisp on high-DPI
    dims = pg.evaluate("[document.getElementById('sky').width, document.getElementById('sky').clientWidth]")
    check("canvas backing store uses devicePixelRatio", dims[0] == dims[1] * 2, str(dims))

    # animation plays
    s1 = pg.evaluate("FLApp.s"); pg.wait_for_timeout(1000); s2 = pg.evaluate("FLApp.s")
    check("animation advances while playing", s2 > s1 + 0.5, f"{s1:.2f}->{s2:.2f}")
    # pixels: something bright is drawn
    bright = pg.evaluate("""(() => { const c=document.getElementById('sky'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let k=0; for(let i=0;i<d.length;i+=16){ if(d[i]+d[i+1]+d[i+2]>500) k++; } return k; })()""")
    check("lifelines/stars visible on canvas", bright > 200, f"bright px={bright}")

    # pause + scrub
    pg.click("#btn-play"); s3 = pg.evaluate("FLApp.s"); pg.wait_for_timeout(500)
    check("pause stops time", abs(pg.evaluate("FLApp.s") - s3) < 1e-6)
    pg.eval_on_selector("#scrub", "e => { e.value = 700; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }")
    total = pg.evaluate("FLApp.scene.tl.total"); s4 = pg.evaluate("FLApp.s")
    check("scrub seeks timeline", abs(s4 - 0.7 * total) < 0.05, f"s={s4:.2f}/{total:.2f}")
    check("readout shows year + age", "you’re" in pg.inner_text("#readout"), pg.inner_text("#readout"))

    # docs screenshot of the panel (UI) at a nice moment
    pg.evaluate("FLApp.seek(FLApp.scene.tl.total*0.62)"); pg.wait_for_timeout(600)
    pg.click("#people > li:nth-child(6) .person-head"); pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(DOCS, "app-with-panel.png"))
    pg.click("#people > li:nth-child(6) .person-head")

    # PNG export
    pg.click("summary:has-text('Render size')")
    pg.select_option("#set-renderPreset", "story")
    with pg.expect_download() as dl: pg.click("#btn-png")
    d = dl.value; fn = os.path.join(OUT, d.suggested_filename); d.save_as(fn)
    head = open(fn, "rb").read(24)
    import struct
    w, h = struct.unpack(">II", head[16:24])
    check("PNG export downloads a valid 1080x1920 PNG", head[:8] == b"\x89PNG\r\n\x1a\n" and (w, h) == (1080, 1920), f"{d.suggested_filename} {w}x{h}")

    # add / edit / remove
    pg.click("summary:has-text('The people in your sky')") if not pg.is_visible("#btn-add") else None
    pg.click("#btn-add")
    card = pg.locator("#people > li").last
    card.locator("[data-f=name]").fill("Biscuit")
    card.locator("[data-f=role]").select_option("Pet")
    card.locator("[data-f=birth]").fill("2012")
    card.locator("[data-f=ending]").select_option("passed")
    card.locator("[data-f=age]").fill("13")
    death = card.locator("[data-f=death]").input_value()
    check("age at passing computes year of passing", death == "2025", f"death={death}")
    pg.wait_for_timeout(100)
    check("new person appears in scene", pg.evaluate("FLApp.scene.people.some(p => p.name === 'Biscuit' && p.death === 2025)"))
    card.locator("[data-f=death]").fill("2005")
    errtxt = " ".join(card.locator(".errors, .field-err").all_inner_texts())  # 1.6.3: messages sit next to their field
    check("validation: death before birth is flagged", "before birth" in errtxt, errtxt.strip())
    check("invalid person excluded from sky", not pg.evaluate("FLApp.scene.people.some(p => p.name === 'Biscuit')"))
    card.locator("[data-f=death]").fill("2024")
    card.locator("[data-f=color]").evaluate("e => { e.value = '#ff00aa'; e.dispatchEvent(new Event('input', {bubbles:true})); }")
    check("per-person color picker applies", pg.evaluate("FLApp.state.people.find(p=>p.name==='Biscuit').color") == "#ff00aa")
    check("editing clears example-data flag", not pg.evaluate("FLApp.state.isSample"))

    # persistence
    pg.reload(); pg.wait_for_timeout(800)
    check("localStorage persists after reload", pg.evaluate("FLApp.state.people.some(p => p.name === 'Biscuit' && p.death === 2024 && p.color === '#ff00aa')"))

    # remove + undo
    pg.locator("#people > li").last.locator(".person-head").click()
    pg.locator("#people > li").last.locator("[data-act=remove]").click()
    check("remove person", not pg.evaluate("FLApp.state.people.some(p => p.name === 'Biscuit')"))
    pg.click("#toast button")
    check("undo restores removed person", pg.evaluate("FLApp.state.people.some(p => p.name === 'Biscuit')"))

    # export JSON
    pg.click("summary:has-text('Your data')")
    with pg.expect_download() as dl: pg.click("#btn-export")
    jf = os.path.join(OUT, "family.json"); dl.value.save_as(jf)
    data = json.load(open(jf))
    check("JSON export contains people + settings (schema v2)", len(data["people"]) == 14 and "settings" in data and data["version"] == 2, f"{len(data['people'])} people, v{data.get('version')}")

    # start fresh, then import JSON back
    pg.click("#btn-fresh"); pg.wait_for_timeout(200)
    check("start fresh leaves a single empty 'Me'", pg.evaluate("FLApp.state.people.length === 1 && FLApp.state.people[0].role === 'Me' && FLApp.scene.people.length === 0"))
    pg.set_input_files("#file-import", jf); pg.wait_for_timeout(400)
    check("JSON import restores family", pg.evaluate("FLApp.state.people.length") == 14 and pg.evaluate("FLApp.state.people.some(p=>p.name==='Biscuit')"))
    bad = os.path.join(OUT, "bad.json"); open(bad, "w").write("{oops")
    pg.set_input_files("#file-import", bad); pg.wait_for_timeout(300)
    check("bad JSON import shows a gentle message and keeps data", "valid JSON" in pg.inner_text("#toast") and pg.evaluate("FLApp.state.people.length") == 14)

    # settings: theme switch & toggles
    pg.click("summary:has-text('Look & feel')")
    pg.select_option("#set-theme", "goldblue"); pg.uncheck("#set-showScale"); pg.wait_for_timeout(200)
    check("theme + toggles saved", pg.evaluate("FLApp.state.settings.theme === 'goldblue' && FLApp.state.settings.showScale === false"))
    pg.select_option("#set-theme", "neon"); pg.check("#set-showScale")

    # video recording (MediaRecorder) — short run at 3x speed, square preset
    mime = pg.evaluate("FL.exporter.pickMime()")
    check("MediaRecorder available", bool(mime), str(mime))
    if mime:
        pg.click("#btn-sample"); pg.wait_for_timeout(300)
        pg.evaluate("FLApp.state.settings.fitDuration = true; FLApp.state.settings.fitSeconds = 12; FLApp.commit()")
        pg.click("summary:has-text('Render size')") if not pg.is_visible("#btn-video") else None
        pg.select_option("#set-renderPreset", "square")
        t0 = time.time()
        with pg.expect_download(timeout=120000) as dl:
            pg.click("#btn-video"); pg.wait_for_timeout(1500)
            prog = pg.inner_text("#rec-text")
        vf = os.path.join(OUT, dl.value.suggested_filename); dl.value.save_as(vf)
        check("video recording produces a file with progress", os.path.getsize(vf) > 100_000 and "%" in prog, f"{os.path.basename(vf)} {os.path.getsize(vf)/1e6:.1f}MB in {time.time()-t0:.0f}s, progress text '{prog}'")
        pg.evaluate("FLApp.state.settings.fitDuration = false; FLApp.commit()")

    # reduce motion & empty states shouldn't error
    pg.evaluate("FLApp.state.settings.reduceMotion = true; FLApp.commit()"); pg.wait_for_timeout(300)
    pg.evaluate("FLApp.state.settings.reduceMotion = false; FLApp.commit()")
    check("no console errors", not errs, "; ".join(errs[:5]))

    # mobile layout
    m = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3).new_page()
    m.goto(URL); m.wait_for_timeout(1500)
    check("mobile: panel starts hidden", m.evaluate("document.body.classList.contains('panel-hidden')"))
    m.screenshot(path=os.path.join(OUT, "mobile.png"))
    b.close()

# file:// (double-click) check
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); e2 = []
    pg.on("pageerror", lambda e: e2.append(str(e)))
    pg.goto("file://" + os.path.join(ROOT, "index.html")); pg.wait_for_timeout(1200)
    check("works from file:// (double-click)", pg.evaluate("!!window.FLApp && FLApp.scene.people.length > 0") and not e2, "; ".join(e2))
    b.close()

fails = [r for r in results if not r[1]]
print(f"\n{len(results) - len(fails)}/{len(results)} checks passed")
sys.exit(1 if fails else 0)
