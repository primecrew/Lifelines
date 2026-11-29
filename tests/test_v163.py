"""v1.6.3 checks: snapshot Undo/Redo for Import, Start fresh and Load example (people + settings, survives a
reload), the Import confirmation with Back up, the panel's save status and a once-per-session backup nudge,
the first-run Get started card (and 9:16 on phones), the Export button and export overlay with a leave-page
warning, order buttons only in manual layout, field-level validation, birth years in Whose story,
plain-language labels, toast placement, and the calmer whole-sky ending.
Uses only the fictional example family (tests/fixtures). Saves screenshots tests/out/v163-*.png.
Needs: server on :8765.  Run: .venv/bin/python tests/test_v163.py"""
import json, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
URL = "http://localhost:8765/index.html"
URL_ED = URL + "?editor=1"  # 2.0: straight to the full editor (no guided setup)
FAMILY = os.environ.get("FL_FAMILY", os.path.join(ROOT, "tests", "fixtures", "example-family-tests.json"))  # fictional example family
res = []
def check(n, c, info=""): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n + (f"  [{info}]" if info else ""), flush=True)

def fresh_page(b, w, h, url=URL):
    ctx = b.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(url); pg.evaluate("localStorage.clear(); sessionStorage.clear()"); pg.reload(); pg.wait_for_timeout(900)
    return ctx, pg, errs

shots = []
def shot(pg, name):
    fn = os.path.join(OUT, name); pg.screenshot(path=fn); shots.append(fn)

def open_card(pg, idx):
    pg.locator(f"#people > li:nth-child({idx + 1}) .person-head").click(); pg.wait_for_timeout(100)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx, pg, errs = fresh_page(b, 1280, 800)
    ev = pg.evaluate

    check("version 2.0 (model + footer)", ev("FL.model.VERSION") == "2.0.0" and "v2.0" in pg.text_content("footer.panel-foot") and "PrimeCrew Software" in pg.text_content("footer.panel-foot"))

    # ---------- first run: Get started (2.0: the guided setup's Welcome step) ----------
    gs_txt = pg.inner_text("#wizard") if pg.is_visible("#wizard") else ""
    check("first run shows the Welcome step with three choices", pg.is_visible("#gs-me") and pg.is_visible("#gs-example") and pg.is_visible("#gs-import"), gs_txt[:60])
    check("…the example is clearly labeled as example data", "example data" in gs_txt.lower() and "example data" in pg.text_content("#sample-note").lower())
    check("header status says it is example data, saved on this device", pg.inner_text("#save-status") == "Example data · saved on this device" and pg.is_visible("#btn-backup"))
    shot(pg, "v163-get-started-1280.png")
    pg.click("#gs-example"); pg.wait_for_timeout(150)
    check("'See the example' moves on to the preview and keeps the example", ev("FL.wizard.current()") == "preview" and ev("FLApp.state.isSample") is True)
    pg.reload(); pg.wait_for_timeout(700)
    check("Welcome does not come back once something is saved (the summary does)", ev("FL.wizard.current()") == "summary" and not pg.is_visible("#gs-me"))
    pg.goto(URL_ED); pg.wait_for_timeout(700)  # the rest uses the full editor

    # ---------- Import (nothing to lose: no confirm), then Undo / Redo ----------
    v0 = ev("FLApp.state.people.length")
    pg.set_input_files("#file-import", FAMILY); pg.wait_for_timeout(400)
    n_fam = ev("FLApp.state.people.length")
    check("importing over the example needs no confirmation", not ev("document.getElementById('confirm-replace').open") and n_fam == 15 and ev("FLApp.state.isSample") is False, str(n_fam))
    check("an Undo button appears at the top of the panel", pg.is_visible("#btn-undo-replace") and pg.inner_text("#btn-undo-replace") == "Undo import")
    pg.wait_for_timeout(6500)  # longer than the toast
    check("…and stays after the toast is gone", pg.is_visible("#btn-undo-replace") and not pg.is_visible("#toast"))
    pg.reload(); pg.wait_for_timeout(700)
    check("…and survives a reload", pg.is_visible("#btn-undo-replace"))
    pg.click("#btn-undo-replace"); pg.wait_for_timeout(300)
    check("Undo brings the earlier sky back (the example)", ev("FLApp.state.isSample") is True and ev("FLApp.state.people.length") == v0)
    check("…and offers Redo", pg.inner_text("#btn-undo-replace") == "Redo")
    pg.click("#btn-undo-replace"); pg.wait_for_timeout(300)
    check("Redo puts the imported family back", ev("FLApp.state.people.length") == 15 and pg.inner_text("#btn-undo-replace") == "Undo import")

    # ---------- the snapshot includes settings ----------
    ev("Object.assign(FLApp.state.settings, { theme: 'goldblue', glow: 1.7 }); FLApp.commit(); FL.ui.syncSettings(); document.getElementById('sec-data').open = true")
    pg.click("#btn-fresh"); pg.wait_for_timeout(300)
    check("Start fresh leaves one empty Me", ev("FLApp.state.people.length === 1 && FLApp.state.people[0].role === 'Me'"))
    check("…with an 'Undo start fresh' button", pg.inner_text("#btn-undo-replace") == "Undo start fresh")
    pg.click("#btn-undo-replace"); pg.wait_for_timeout(300)
    check("Undo start fresh restores people and settings", ev("FLApp.state.people.length") == 15 and ev("FLApp.state.settings.theme") == "goldblue" and ev("FLApp.state.settings.glow") == 1.7)
    pg.click("#btn-sample"); pg.wait_for_timeout(300)
    check("Load example is undoable too", pg.inner_text("#btn-undo-replace") == "Undo example" and ev("FLApp.state.isSample") is True)
    pg.click("#btn-undo-replace"); pg.wait_for_timeout(300)
    check("…back to the family", ev("FLApp.state.people.length") == 15 and ev("FLApp.state.isSample") is False)

    # ---------- Import with your own sky: confirm first ----------
    pg.set_input_files("#file-import", FAMILY); pg.wait_for_timeout(400)
    dlg_open = ev("document.getElementById('confirm-replace').open")
    dtxt = pg.inner_text("#confirm-replace") if dlg_open else ""
    check("importing over your own sky asks first: 'Replace your current sky? Back it up first.'", dlg_open and "Replace your current sky?" in dtxt and "Back it up first." in dtxt, dtxt[:90])
    shot(pg, "v163-import-confirm-1280.png")
    with pg.expect_download() as dl: pg.click("#cr-backup")
    data = json.load(open(dl.value.path()))
    check("…its Back up button saves the JSON first and keeps the question open", dl.value.suggested_filename == "family-lifelines.json" and len(data["people"]) == 15 and data["publisher"] == "PrimeCrew Software" and ev("document.getElementById('confirm-replace').open"))
    ev("FLApp.state.people[1].name = 'Changed'; FLApp.commit()")
    pg.click("#cr-cancel"); pg.wait_for_timeout(300)
    check("Cancel changes nothing", not ev("document.getElementById('confirm-replace').open") and ev("FLApp.state.people[1].name") == "Changed" and "Nothing changed" in pg.inner_text("#toast"))
    pg.set_input_files("#file-import", FAMILY); pg.wait_for_timeout(300)
    pg.click("#cr-replace"); pg.wait_for_timeout(400)
    check("Replace imports the file", ev("FLApp.state.people[1].name") != "Changed" and ev("FLApp.state.people.length") == 15)
    pg.click("#btn-undo-replace"); pg.wait_for_timeout(300)
    check("…and Undo brings back the edit from before the import", ev("FLApp.state.people[1].name") == "Changed")
    ev("FLApp.state.people[1].name = ''; FLApp.commit(); FL.ui.renderPeople()")
    bad = os.path.join(OUT, "v163-bad.json"); open(bad, "w").write("{oops")
    pg.set_input_files("#file-import", bad); pg.wait_for_timeout(300)
    check("a broken file is rejected before asking anything", not ev("document.getElementById('confirm-replace').open") and "valid JSON" in pg.inner_text("#toast"))

    # ---------- save status + Back up ----------
    check("header status: 'Saved on this device · Back up'", pg.inner_text("#save-status") == "Saved on this device" and pg.inner_text("#btn-backup") == "Back up")
    with pg.expect_download() as dl: pg.click("#btn-backup")
    check("Back up downloads family-lifelines.json", dl.value.suggested_filename == "family-lifelines.json" and "Last backup" in pg.get_attribute("#btn-backup", "title"))

    # ---------- backup nudge: after a few edits, once per session ----------
    ev("sessionStorage.clear()")
    check("no nudge right after a backup", not pg.is_visible("#backup-nudge"))
    ev("document.getElementById('sec-data').open = false")
    for i in (1, 2, 3):
        open_card(pg, i); pg.locator(f"#people > li:nth-child({i + 1}) [data-f=name]").fill(f"Example {i}"); open_card(pg, i)
    check("a gentle backup nudge after edits to a few people", pg.is_visible("#backup-nudge") and "Back up" in pg.inner_text("#backup-nudge"))
    pg.click("#btn-nudge-dismiss")
    for i in (4, 5, 6):
        open_card(pg, i); pg.locator(f"#people > li:nth-child({i + 1}) [data-f=name]").fill(f"Example {i}"); open_card(pg, i)
    check("…dismissible, and only once per session", not pg.is_visible("#backup-nudge"))
    ev("FLApp.state.people.forEach((p, i) => { if (i >= 1 && i <= 6) p.name = ''; }); FLApp.commit(); FL.ui.renderPeople()")

    # ---------- order buttons only in manual layout ----------
    n = ev("FLApp.state.people.length")
    check("auto layout: no ←/→ buttons (and no extra tab stops)", ev("document.querySelectorAll('#people .mini button').length") == 0)
    ev("FLApp.state.settings.layout = 'manual'; FLApp.commit(); FL.ui.syncSettings(); FL.ui.renderPeople()")
    check("manual layout: ←/→ on every card", ev("document.querySelectorAll('#people .mini button').length") == 2 * n)
    ev("FLApp.state.settings.layout = 'auto'; FLApp.commit(); FL.ui.syncSettings(); FL.ui.renderPeople()")

    # ---------- validation next to the field ----------
    open_card(pg, 0)
    card = pg.locator("#people > li:nth-child(1)")
    card.locator("[data-f=birth]").fill("3020"); pg.wait_for_timeout(150)
    v = ev("""(() => { const li = document.querySelector('#people > li:nth-child(1)'), i = li.querySelector('[data-f=birth]'), d = document.getElementById(i.getAttribute('aria-describedby') || 'x');
      return { inv: i.getAttribute('aria-invalid'), bad: i.classList.contains('bad'), border: getComputedStyle(i).borderTopColor, msg: d ? d.textContent : '', next: i.nextElementSibling === d,
               badge: !li.querySelector('.warn-badge').hidden, list: li.querySelector('.errors').textContent }; })()""")
    check("a bad year: aria-invalid + red border + the message right under the field", v["inv"] == "true" and v["bad"] and "255, 138, 138" in v["border"] and "between 1800" in v["msg"] and v["next"], str(v))
    check("…a ⚠ in the card header, and no duplicate at the bottom", v["badge"] and v["list"] == "", str(v))
    pg.evaluate("document.querySelector('#people > li:nth-child(1)').scrollIntoView()")
    shot(pg, "v163-validation-1280.png")
    open_card(pg, 0)
    check("…the ⚠ stays visible on the collapsed card", pg.is_visible("#people > li:nth-child(1) .warn-badge"))
    open_card(pg, 0)
    card.locator("[data-f=birth]").fill("1964"); pg.wait_for_timeout(150)
    v2 = ev("""(() => { const li = document.querySelector('#people > li:nth-child(1)'), i = li.querySelector('[data-f=birth]');
      return [i.getAttribute('aria-invalid'), li.querySelectorAll('.field-err').length, li.querySelector('.warn-badge').hidden]; })()""")
    check("fixing it clears the field error and the ⚠", v2 == [None, 0, True], str(v2))
    open_card(pg, 0)
    k = ev("FLApp.state.people.findIndex(p => p.ending === 'drifted')")
    open_card(pg, k); pg.locator(f"#people > li:nth-child({k + 1}) [data-f=ending]").select_option("passed"); pg.wait_for_timeout(150)
    dm = ev(f"(() => {{ const li = document.querySelector('#people > li:nth-child({k + 1})'), i = li.querySelector('[data-f=death]'); return [i.getAttribute('aria-invalid'), (document.getElementById(i.getAttribute('aria-describedby')) || {{}}).textContent]; }})()")
    check("'Passed away' without a year flags the Year of passing field", dm[0] == "true" and "year of passing" in (dm[1] or "").lower(), str(dm))
    pg.locator(f"#people > li:nth-child({k + 1}) [data-f=ending]").select_option("drifted"); open_card(pg, k)
    check("validatePerson keeps its plain list of messages (older callers)", ev("FL.model.validatePerson({ role: 'Me', birth: null, ending: 'present' }, 2026, [])[0]").startswith("Add your birth year"))

    # ---------- Whose story with birth years ----------
    opts = ev("[...document.querySelectorAll('#set-storyOf option')].map(o => o.textContent)")
    others = opts[1:]
    check("Whose story shows birth years, so same-role people are told apart", all(", b. " in o for o in others) and len(set(opts)) == len(opts) and sum(o.startswith("Grandpa, b. ") for o in others) == 2, str(opts))

    # ---------- plain-language labels; encoder names fit ----------
    ev("document.getElementById('sec-look').open = true")
    look = pg.inner_text("#sec-look")
    check("plain labels: Age ruler, Trail length, Ruler brightness (no 'Side scale', 'Line persistence')",
          all(w in look for w in ["Age ruler", "Trail length", "Ruler brightness"]) and "Side scale" not in look and "Line persistence" not in look)
    check("JSON keys unchanged (showScale, linePersist, axisOpacity)", all(k in ev("Object.keys(FL.model.serialize(FLApp.state).settings)") for k in ["showScale", "linePersist", "axisOpacity", "encoder"]))
    ev("document.getElementById('sec-look').open = false; document.getElementById('sec-share').open = true")
    enc = ev("""(() => { const s = document.getElementById('set-encoder'); const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(s).font;
      return { w: s.clientWidth, need: Math.max(...[...s.options].map(o => c.measureText(o.text).width)) + 40, texts: [...s.options].map(o => o.text), vals: [...s.options].map(o => o.value) }; })()""")
    check("encoder select is wide enough for its plain names", enc["w"] >= enc["need"] and enc["texts"][0].startswith("Frame by frame") and enc["vals"][0] == "webcodecs", str(enc))
    ev("document.getElementById('sec-share').open = false")

    # ---------- Export button, overlay, leave-page warning ----------
    ev("document.body.classList.add('panel-hidden')"); pg.wait_for_timeout(400)
    check("Export button in the playback bar", pg.is_visible("#controls #btn-export-open"))
    pg.click("#btn-export-open"); pg.wait_for_timeout(500)
    check("…opens the panel at Render size & export, focused on Export video",
          not ev("document.body.classList.contains('panel-hidden')") and ev("document.getElementById('sec-share').open") and ev("document.activeElement.id") == "btn-video")
    check("export progress lives outside the panel", ev("!document.getElementById('panel').contains(document.getElementById('rec'))"))
    ev("FLApp.state.settings.fitDuration = true; FLApp.state.settings.fitSeconds = 12; FLApp.state.settings.renderPreset = 'story720'; FLApp.state.settings.videoQuality = 'low'; FLApp.commit(); FL.ui.syncSettings(); FL.ui.updateSizeInfo()")
    pg.click("#btn-video"); pg.wait_for_timeout(200)
    ev("document.body.classList.add('panel-hidden')"); pg.wait_for_timeout(900)
    box = pg.locator("#rec").bounding_box()
    check("with the panel closed, the export overlay is visible on screen with progress", pg.is_visible("#rec") and box and box["y"] >= 0 and box["x"] >= 0 and box["x"] + box["width"] <= 1280 and "%" in pg.inner_text("#rec-text"), pg.inner_text("#rec-text"))
    bu = ev("(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()")
    check("leaving the page during an export asks first (beforeunload)", bu is True)
    shot(pg, "v163-export-overlay-1280.png")
    pg.click("#btn-rec-cancel"); pg.wait_for_timeout(800)
    bu2 = ev("(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()")
    check("…and not once it is done or cancelled", bu2 is False and not pg.is_visible("#rec"))
    ev("FLApp.state.settings.fitDuration = false; FLApp.state.settings.renderPreset = 'fhd'; FLApp.commit(); FL.ui.syncSettings(); FL.ui.updateSizeInfo(); document.body.classList.remove('panel-hidden')")
    pg.wait_for_timeout(400)

    # ---------- toast sits over the sky, not the panel title ----------
    ev("FL.ui.toast('A test message for placement')"); pg.wait_for_timeout(100)
    tb = pg.locator("#toast").bounding_box(); pb = pg.locator("#panel").bounding_box()
    check("desktop: the toast stays left of the panel", tb["x"] + tb["width"] <= pb["x"] + 1, f"toast {tb} panel x {pb['x']}")

    # ---------- the whole-sky ending has no hard sideways steps ----------
    step = ev("""(() => { const sc = FLApp.scene, W = 1920, H = 1080, g = document.createElement('canvas'); g.width = W; g.height = H; const c = g.getContext('2d');
      const measure = (s) => { const r = new FL.Renderer(); r.render(c, W, H, sc, s, 10, { pr: 1, playing: false }); const G = r.geom; let worst = 0;
        sc.people.forEach((p) => { const st = FL.model.startOf(p); if (st == null) return; for (let y = st; y < sc.tl.present; y += 0.25) worst = Math.max(worst, Math.abs(G.xAt(p.id, y + 0.25) - G.xAt(p.id, y))); });
        return worst; };
      return { mid: measure(sc.tl.storyS * 0.5), end: measure(sc.tl.holdEnd) }; })()""")
    check("ending: sideways moves relax as the camera pulls back (no horizontal steps)", step["end"] < 3 and step["mid"] > step["end"] * 3, str(step))
    check("old files still load unchanged (fixture schema v2, app 1.2.0)", ev("(t) => { const n = FL.model.deserialize(JSON.parse(t)); return n.people.length === 15 && n.people.filter(p => p.role === 'Me').length === 1; }", open(FAMILY).read()))
    check("no console errors (desktop)", not errs, "; ".join(errs[:3]))
    ctx.close()

    # ---------- phone ----------
    ctx, pg, errs = fresh_page(b, 390, 844); ev = pg.evaluate
    check("phone first run: 9:16 preview and the Welcome step", ev("FLApp.state.settings.renderPreset") == "story" and pg.is_visible("#wizard #gs-me"))
    bx = pg.locator("#wizard").bounding_box()
    check("…the guide fits the screen", bx["x"] >= 0 and bx["x"] + bx["width"] <= 390 and bx["y"] >= 0 and bx["y"] + bx["height"] <= 844, str(bx))
    shot(pg, "v163-get-started-390.png")
    pg.click("#gs-me"); pg.wait_for_timeout(500)
    check("'Start with me' goes to the You step with an empty Me", ev("FL.wizard.current()") == "you" and ev("FLApp.state.people.length") == 1 and not pg.is_visible("#gs-me"))
    pg.click("#wz-editor"); pg.wait_for_timeout(500)
    check("…and 'Open full editor' shows the panel with the Me card", pg.is_visible("#panel") and not pg.is_visible("#wizard") and pg.is_visible("#people > li:nth-child(1)"))
    pg.locator("#people > li:nth-child(1) [data-f=birth]").fill("3020"); pg.wait_for_timeout(150)
    shot(pg, "v163-validation-390.png")
    pg.locator("#people > li:nth-child(1) [data-f=birth]").fill("1980")
    ev("document.querySelectorAll('details.section').forEach(d => d.open = false); const s = document.getElementById('sec-caption'); s.open = true; s.scrollIntoView()")
    pg.wait_for_timeout(200)
    cl = ev("""(() => { const i = document.getElementById('set-captionColor'), l = i.closest('label'), f = document.getElementById('set-captionFont');
      const r = i.getBoundingClientRect(), lr = l.getBoundingClientRect(), fr = f.getBoundingClientRect(); return { top: Math.round(r.top - fr.top), left: Math.round(r.left - lr.left), w: Math.round(r.width), lw: Math.round(lr.width) }; })()""")
    check("phone: Closing words Color sits under its label like Font and Weight", abs(cl["top"]) <= 2 and abs(cl["left"]) <= 1 and abs(cl["w"] - cl["lw"]) <= 2, str(cl))
    ev("FL.ui.toast('A test message for placement')"); pg.wait_for_timeout(100)
    tb = pg.locator("#toast").bounding_box(); hb = pg.locator(".panel-head h1").bounding_box()
    check("phone: the toast no longer covers the panel title", tb["y"] > hb["y"] + hb["height"], f"toast y {tb['y']}, title bottom {hb['y'] + hb['height']}")
    pg.click("#btn-close"); pg.wait_for_timeout(500)
    ev("FLApp.state.settings.fitDuration = true; FLApp.state.settings.fitSeconds = 12; FLApp.state.settings.renderPreset = 'story720'; FLApp.state.settings.videoQuality = 'low'; FLApp.commit()")
    ev("document.getElementById('btn-video').click()"); pg.wait_for_timeout(1200)
    check("phone: export overlay visible with the panel closed", pg.is_visible("#rec") and pg.locator("#rec").bounding_box()["y"] >= 0)
    shot(pg, "v163-export-overlay-390.png")
    pg.click("#btn-rec-cancel"); pg.wait_for_timeout(500)
    check("no console errors (phone)", not errs, "; ".join(errs[:3]))
    ctx.close()
    b.close()
print("screenshots:\n  " + "\n  ".join(shots))
print(f"{sum(res)}/{len(res)} checks passed"); sys.exit(0 if all(res) else 1)
