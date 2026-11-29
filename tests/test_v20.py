"""v2.0 checks: the guided setup (Welcome, You, Family, Connections, Life events, Look & feel, Music & words,
Preview, Export, and the summary), over the same state and JSON schema. Old files load unchanged and
unknown fields pass through. Keyboard, aria, phone bottom sheet, and the 1.6.3 undo/backup behaviors.
Uses only the fictional example family (tests/fixtures) and made-up example names.
Saves screenshots tests/out/v20-*.png.  Needs: server on :8765.  Run: .venv/bin/python tests/test_v20.py"""
import json, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
URL = "http://localhost:8765/index.html"
FAMILY = os.environ.get("FL_FAMILY", os.path.join(ROOT, "tests", "fixtures", "example-family-tests.json"))  # fictional example family
res = []
def check(n, c, info=""): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n + (f"  [{info}]" if info else ""), flush=True)
shots = []
def shot(pg, name):
    fn = os.path.join(OUT, name); pg.screenshot(path=fn); shots.append(fn)

def fresh_page(b, w, h, url=URL):
    ctx = b.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(url); pg.evaluate("localStorage.clear(); sessionStorage.clear()"); pg.reload(); pg.wait_for_timeout(1000)
    return ctx, pg, errs

def person(pg, role):
    return pg.evaluate(f"FLApp.state.people.find(p => p.role === {json.dumps(role)})")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx, pg, errs = fresh_page(b, 1280, 800); ev = pg.evaluate
    cur = lambda: ev("FL.wizard.current()")
    W = lambda sel: pg.locator("#wizard " + sel)

    check("version 2.0.0 (model + footer), branded PrimeCrew Software", ev("FL.model.VERSION") == "2.0.0" and "v2.0" in pg.text_content("footer.panel-foot") and "PrimeCrew Software" in pg.text_content("footer.panel-foot"))

    # ---------- 1 Welcome ----------
    check("first visit opens the guide at Welcome", pg.is_visible("#wizard") and cur() == "welcome" and not pg.is_visible("#panel"))
    wt = pg.inner_text("#wz-body")
    check("Welcome: Start with me / See the example / Import a file", all(pg.is_visible(s) for s in ["#gs-me", "#gs-example", "#gs-import"]))
    check("…the example is labeled example data, and a privacy line says everything stays on this device", "Example data, not a real family" in wt and "Everything stays on this device" in wt, wt[:120])
    check("…the heading has focus, the steps are a labeled list with the current step marked",
          ev("document.activeElement.id") == "wz-title" and ev("document.querySelector('#wizard nav').getAttribute('aria-label')") == "Steps"
          and ev("document.querySelector('#wz-steps [aria-current=step]').dataset.step") == "welcome" and ev("document.querySelectorAll('#wz-steps button').length") == 10)
    check("…Back and Next are hidden on a first visit (pick a way in)", not pg.is_visible("#wz-back") and not pg.is_visible("#wz-next"))
    check("'Advanced · Open full editor' is offered", pg.is_visible("#wz-editor"))
    shot(pg, "v20-welcome-1280.png")

    # ---------- 2 You ----------
    pg.click("#gs-me"); pg.wait_for_timeout(300)
    check("Start with me → You, with one empty Me", cur() == "you" and ev("FLApp.state.people.length") == 1 and ev("FLApp.state.isSample") is False)
    check("…and it can be undone (1.6.3 behavior kept, shown in the guide)", pg.is_visible("#wizard #btn-undo-replace") and pg.inner_text("#btn-undo-replace") == "Undo start fresh")
    W("[data-k=me-birth]").fill("3020"); pg.wait_for_timeout(100)
    check("You: a bad year is marked (aria-invalid) with a message under it", W("[data-k=me-birth]").get_attribute("aria-invalid") == "true" and "between 1800" in pg.inner_text("#wz-me-err"))
    W("[data-k=me-birth]").fill("1964"); W("[data-k=me-name]").fill("Sam"); pg.wait_for_timeout(100)
    check("…fixing it clears the mark; the live sky follows (birth and name)", W("[data-k=me-birth]").get_attribute("aria-invalid") is None and ev("FLApp.scene.me.birth") == 1964 and person(pg, "Me")["name"] == "Sam")
    W("[data-k=present]").fill("2026"); W("[data-k=present]").press("Tab"); pg.wait_for_timeout(100)
    check("…Today (year) sets the present year", ev("FLApp.state.settings.presentYear") == 2026)

    # ---------- 3 Family ----------
    pg.click("#wz-next"); pg.wait_for_timeout(200)
    check("Next → Family (step 3 of 9)", cur() == "family" and "Step 3 of 9" in pg.inner_text("#wz-count"))
    chips = pg.locator("#wizard .chip").all_inner_texts()
    check("quick-add chips: Mom, Dad, Partner, Child, Sibling, Grandparent, Pet, Friend", [c.replace("＋", "").strip() for c in chips] == ["Mom", "Dad", "Partner", "Child", "Sibling", "Grandparent", "Pet", "Friend"], str(chips))
    for i in range(8):
        pg.locator("#wizard .chip").nth(i).click(); pg.wait_for_timeout(60)
    check("…a new row's name field gets focus", ev("document.activeElement.dataset.k") == "name")
    pp = ev("FLApp.state.people.filter(p => p.role !== 'Me').map(p => [p.role, p.type, p.side])")
    check("…each chip adds a person; type and side are set automatically", pp == [["Mom", "family", "auto"], ["Dad", "family", "auto"], ["Partner", "partner", "auto"], ["Child", "family", "auto"],
          ["Sibling", "family", "auto"], ["Grandma", "family", "auto"], ["Pet", "pet", "auto"], ["Friend", "friend", "auto"]], str(pp))
    rows = pg.locator("#wizard .wz-person")
    def row(i): return rows.nth(i)
    row(0).locator("[data-k=year]").fill("1944"); row(1).locator("[data-k=year]").fill("1939")
    row(2).locator("[data-k=name]").fill("Nora"); row(2).locator("[data-k=year]").fill("1989")
    row(3).locator("[data-k=name]").fill("Ivy"); row(3).locator("[data-k=year]").fill("1992")
    row(4).locator("[data-k=year]").fill("1969"); row(5).locator("[data-k=year]").fill("1912")
    row(6).locator("[data-k=name]").fill("Pepper"); row(6).locator("[data-k=year]").fill("2011")
    row(7).locator("[data-k=name]").fill("Robin"); row(7).locator("[data-k=year]").fill("1985")
    pg.wait_for_timeout(150)
    labels = [row(i).locator(".wz-f-year").inner_text().strip() for i in (0, 2, 6)]
    check("year field: 'Born' for family, 'Year you met' for a partner, 'Year they joined' for a pet", labels == ["Born", "Year you met", "Year they joined"], str(labels))
    check("…written to birth or joined accordingly", person(pg, "Mom")["birth"] == 1944 and person(pg, "Partner")["joined"] == 1989 and person(pg, "Partner")["birth"] is None and person(pg, "Pet")["joined"] == 2011)
    row(3).locator("[data-k=role]").select_option("Daughter"); pg.wait_for_timeout(150)
    check("changing the role updates the type (Child → Daughter keeps family)", person(pg, "Daughter")["type"] == "family" and person(pg, "Daughter")["name"] == "Ivy")
    check("the sky shows everyone (all valid)", ev("FLApp.scene.people.length") == 9)
    ev("FLApp.pause(); FLApp.seek(FLApp.scene.tl.storyS * 0.85)"); pg.wait_for_timeout(250)
    shot(pg, "v20-family-1280.png"); ev("FLApp.play()")
    rows.nth(7).locator("[data-k=remove]").click(); pg.wait_for_timeout(150)
    check("✕ removes someone (with Undo in the message)", ev("FLApp.state.people.length") == 8 and "Undo" in pg.inner_text("#toast"))
    pg.click("#toast button"); pg.wait_for_timeout(150)
    check("…Undo brings them back", ev("FLApp.state.people.some(p => p.name === 'Robin')"))
    check("remove buttons have names for screen readers", rows.nth(7).locator("[data-k=remove]").get_attribute("aria-label") == "Remove Robin")

    # ---------- 4 Connections ----------
    pg.click("#wz-next"); pg.wait_for_timeout(200)
    ct = pg.inner_text("#wz-body")
    check("Connections (one partner): asks whose pet and when Mom and Dad got together, not the child's other parent",
          cur() == "connections" and "Whose pet is Pepper?" in ct and "Mom and Dad got together" in ct and "other parent" not in ct, ct[:200])
    pg.select_option("#wizard [data-k=owner]", label="Nora"); W("[data-k=together]").fill("1962"); pg.wait_for_timeout(100)
    check("…pet owner is saved as 'via' (kinship joins the pet to Nora); the year goes to both parents",
          person(pg, "Pet")["via"] == person(pg, "Partner")["id"] and person(pg, "Mom")["together"] == 1962 and person(pg, "Dad")["together"] == 1962
          and ev("FL.kin.ownerOf ? (FL.kin.ownerOf(FLApp.state.people.find(p => p.role === 'Pet'), FLApp.state.people) || {}).name : 'Nora'") == "Nora")
    # a second partner → the child's other parent and partner's relatives are asked
    ev("FLApp.state.people.push(FL.model.makePerson({ role: 'Wife', name: 'Ada', joined: 2000, colorIdx: 20 })); FLApp.commit(); FL.wizard.refresh()"); pg.wait_for_timeout(150)
    ct2 = pg.inner_text("#wz-body")
    check("…with two partners it also asks Ivy's other parent (Automatic / a partner / Not in this sky)", "Ivy’s other parent" in ct2 and pg.locator("#wizard [data-k=otherParent] option").count() == 4, ct2[:160])
    pg.select_option("#wizard [data-k=otherParent]", label="Nora"); pg.wait_for_timeout(100)
    check("…and saves it", person(pg, "Daughter")["otherParent"] == person(pg, "Partner")["id"])
    ev("FLApp.state.people = FLApp.state.people.filter(p => p.name !== 'Ada'); FLApp.commit(); FL.wizard.refresh()")

    # ---------- 5 Life events ----------
    pg.click("#wz-next"); pg.wait_for_timeout(200)
    check("Life events: one group per person (not Me), four choices each", cur() == "events" and pg.locator("#wizard .wz-event").count() == 8 and pg.locator("#wizard .wz-event").first.locator("input[type=radio]").count() == 4)
    ev_ = lambda name: pg.locator("#wizard .wz-event").filter(has_text=name).first
    g = pg.locator("#wizard .wz-event").nth(5)  # Grandma
    g.locator("input[value=passed]").check(); pg.wait_for_timeout(150)
    g = pg.locator("#wizard .wz-event").nth(5)
    check("Passed away asks the year; without it the field is marked", g.locator("[data-k=death]").get_attribute("aria-invalid") == "true" and "year of passing" in g.inner_text().lower())
    g.locator("[data-k=death]").fill("1995"); pg.wait_for_timeout(100)
    check("…the year is saved and the mark clears", person(pg, "Grandma")["death"] == 1995 and g.locator("[data-k=death]").get_attribute("aria-invalid") is None)
    s4 = pg.locator("#wizard .wz-event").nth(4)  # Sibling
    s4.locator("input[value=reconnected]").check(); pg.wait_for_timeout(150)
    s4 = pg.locator("#wizard .wz-event").nth(4)
    s4.locator("[data-k=left]").fill("2000"); s4.locator("[data-k=back]").fill("2017"); pg.wait_for_timeout(100)
    sib = person(pg, "Sibling")
    check("Reconnected asks when you drifted apart and when they came back", sib["ending"] == "reconnected" and sib["left"] == 2000 and sib["back"] == 2017)
    pet = pg.locator("#wizard .wz-event").nth(6)
    pet.locator("input[value=passed]").check(); pg.wait_for_timeout(150)
    pet = pg.locator("#wizard .wz-event").nth(6); pet.locator("[data-k=death]").fill("2009"); pg.wait_for_timeout(100)
    check("a year before they joined is flagged in words", "before" in pet.inner_text() and pet.locator("[data-k=death]").get_attribute("aria-invalid") == "true", pet.inner_text()[-80:])
    check("…and the step shows ⚠ in the step list", ev("!!document.querySelector('#wz-steps [data-step=events] .wz-dotwarn')"))
    pg.locator("#wizard .wz-event").nth(6).locator("[data-k=death]").fill("2019"); pg.wait_for_timeout(100)
    pg.locator("#wizard .wz-event").nth(0).locator("input[value=passed]").check(); pg.wait_for_timeout(150)
    pg.locator("#wizard .wz-event").nth(0).locator("[data-k=death]").fill("2016"); pg.wait_for_timeout(150)
    fit = ev("(() => { const w = document.getElementById('wizard').getBoundingClientRect(); return [w.top, w.bottom, document.scrollingElement.scrollTop, document.getElementById('app').scrollTop]; })()")
    check("a long step scrolls inside the guide; the page itself never shifts", fit[0] == 0 and fit[1] <= 800 and fit[2] == 0 and fit[3] == 0, str(fit))
    ev("FLApp.pause(); FLApp.seek(FLApp.scene.tl.storyS * 0.8)"); pg.wait_for_timeout(250)
    shot(pg, "v20-life-events-1280.png")

    # ---------- 6 Look & feel ----------
    pg.click("#wz-next"); pg.wait_for_timeout(200)
    check("Look & feel: four moods", cur() == "look" and pg.locator("#wizard [name=wz-look]").count() == 4)
    pg.locator("#wizard .wz-look").nth(1).click(); pg.wait_for_timeout(150)
    check("…Soft dawn sets the pastel palette and gentler glow and sway", ev("[FLApp.state.settings.theme, FLApp.state.settings.glow, FLApp.state.settings.sway]") == ["pastel", 0.8, 0.8])
    W("[data-k=glow]").fill("1.5"); W("[data-k=labelScale]").fill("1.2"); pg.wait_for_timeout(100)
    check("…sliders for glow, sway and name size", ev("FLApp.state.settings.glow") == 1.5 and ev("FLApp.state.settings.labelScale") == 1.2 and W("[data-k=sway]").count() == 1)

    # ---------- 7 Music & words ----------
    pg.click("#wz-next"); pg.wait_for_timeout(200)
    W("input[value=ambient]").check(); pg.wait_for_timeout(150)
    W("[data-k=chimes]").check(); pg.wait_for_timeout(100)
    check("Music: None / Built-in ambient / My own music, plus chimes", cur() == "music" and ev("FLApp.state.settings.musicSource") == "ambient" and ev("FLApp.state.settings.chimes") is True and pg.locator("#wizard [data-k=sound]").count() == 3)
    pg.select_option("#wizard [data-k=preset]", index=1); pg.wait_for_timeout(150)
    check("…a closing words preset fills title and line", ev("FLApp.state.settings.closingTitle") == ev("FL.model.CLOSING_WORDS[0][0]") and W("[data-k=title]").input_value() == ev("FL.model.CLOSING_WORDS[0][0]"))
    W("[data-k=title]").fill("Our sky"); pg.wait_for_timeout(100)
    check("…or your own words", ev("FLApp.state.settings.closingTitle") == "Our sky" and ev("FLApp.state.settings.captionMode") != "off")

    # ---------- 8 Preview ----------
    pg.keyboard.press("Alt+ArrowRight"); pg.wait_for_timeout(200)
    check("Alt+→ moves to the next step (Preview)", cur() == "preview")
    opts = pg.locator("#wizard [data-k=storyOf] option").all_inner_texts()
    check("'Tell it from…' lists people with birth years", opts[0] == "Me (you)" and any(o.startswith("Ivy (Daughter), b. 1992") for o in opts), str(opts))
    pg.select_option("#wizard [data-k=storyOf]", label="Ivy (Daughter), b. 1992"); pg.wait_for_timeout(200)
    check("…and retells the sky from them", ev("FLApp.scene.me.name") == "Ivy" and ev("FLApp.state.settings.storyOf") == person(pg, "Daughter")["id"])
    pg.select_option("#wizard [data-k=storyOf]", index=0)
    pg.click("#wizard [data-k=replay]"); pg.wait_for_timeout(200)
    check("…Play from the start", ev("FLApp.playing") is True and ev("FLApp.s") < 2)

    # ---------- 9 Export ----------
    pg.click("#wz-next"); pg.wait_for_timeout(200)
    W("input[value=story]").check(); pg.wait_for_timeout(150)
    check("Export: Vertical 9:16 sets 1080×1920", cur() == "export" and ev("FLApp.state.settings.renderPreset") == "story" and ev("FLApp.exportSize(false)")["h"] == 1920)
    pg.select_option("#wizard [data-k=quality]", "medium")
    check("…video quality", ev("FLApp.state.settings.videoQuality") == "medium")
    with pg.expect_download() as dl: pg.click("#wizard [data-k=png]")
    check("…Save image downloads a PNG", dl.value.suggested_filename.endswith(".png") and "1080x1920" in dl.value.suggested_filename, dl.value.suggested_filename)
    with pg.expect_download() as dl: pg.click("#wizard [data-k=backup]")
    data = json.load(open(dl.value.path()))
    check("…Back up (JSON): same schema v2, branded, with everything entered in the guide",
          data["version"] == 2 and data["publisher"] == "PrimeCrew Software" and data["appVersion"] == "2.0.0" and len(data["people"]) == 9
          and data["settings"]["theme"] == "pastel" and data["settings"]["closingTitle"] == "Our sky" and any(p_["role"] == "Pet" and p_["via"] for p_ in data["people"]))
    check("…Advanced is tucked away", not pg.is_visible("#wizard [data-k=advanced]"))
    pg.click("#wizard .adv summary"); pg.click("#wizard [data-k=advanced]"); pg.wait_for_timeout(300)
    check("…'Open export settings' leaves the guide for the full editor at Render size & export",
          not pg.is_visible("#wizard") and pg.is_visible("#panel") and ev("document.getElementById('sec-share').open") and pg.is_visible("#ff-command") is False)

    # ---------- full editor ↔ guide, keyboard ----------
    check("the full editor shows the same people", pg.locator("#people > li").count() == 9)
    pg.click("#btn-guide-panel"); pg.wait_for_timeout(200)
    check("✦ Guided setup reopens the guide at the summary", pg.is_visible("#wizard") and cur() == "summary")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check("Esc closes the guide into the full editor", not pg.is_visible("#wizard") and pg.is_visible("#panel"))
    ev("document.activeElement.blur()"); pg.keyboard.press("g"); pg.wait_for_timeout(200)
    check("G opens the guide again", pg.is_visible("#wizard"))
    pg.click("#wizard [data-go=family]"); pg.wait_for_timeout(150)
    playing = ev("FLApp.playing"); pg.focus("#wz-next"); pg.keyboard.press("Space"); pg.wait_for_timeout(200)
    check("Space on a focused button presses it (Next) and leaves playback alone", cur() == "connections" and ev("FLApp.playing") == playing)
    every = []
    for sid in ev("FL.wizard.STEPS"):
        ev(f"FL.wizard.go('{sid}')"); pg.wait_for_timeout(80)
        every.append(pg.is_visible("#wz-editor") and ev("document.activeElement.id") == "wz-title" and len(pg.inner_text("#wz-title")) > 2)
    check("every step: a heading that gets focus, and 'Open full editor'", all(every), str(every))

    # ---------- reopening: summary page ----------
    ev("FLApp.state.people.push(FL.model.makePerson({ role: 'Cousin', colorIdx: 30 })); FLApp.commit()")  # no year → a warning
    pg.reload(); pg.wait_for_timeout(900)
    st = ev("FL.wizard.summaryText()")
    check("reopening a saved sky shows the summary with a card per step", cur() == "summary" and pg.locator("#wizard .wz-card").count() == 8 and st[0] == "You · Sam, born 1964", str(st))
    check("…counts and warnings, e.g. 'Family · 9 people ⚠1'", "Family · 9 people ⚠1" in st and any(s.startswith("Life events · 3 passed · 1 drifted apart") for s in st), str(st))
    check("…cards have readable names for screen readers", "1 to check" in pg.locator("#wizard .wz-card[data-go=family]").get_attribute("aria-label"))
    ev("FLApp.pause(); FLApp.seek(FLApp.scene.tl.total - 0.5)"); pg.wait_for_timeout(250)
    shot(pg, "v20-summary-1280.png")
    pg.click("#wizard .wz-card[data-go=events]"); pg.wait_for_timeout(150)
    check("clicking a card jumps to that step", cur() == "events")
    ev("FLApp.state.people = FLApp.state.people.filter(p => p.role !== 'Cousin'); FLApp.commit()")

    # ---------- files: same schema, old files unchanged, unknown fields kept ----------
    fam = json.load(open(FAMILY))
    fam2 = json.loads(json.dumps(fam)); fam2["futureThing"] = {"keep": True}; fam2["people"][0]["mood"] = "calm"; fam2["settings"] = dict(fam2.get("settings", {}), someNewOption=7)
    tmp = os.path.join(OUT, "v20-unknown-fields.json"); json.dump(fam2, open(tmp, "w"))
    ev("FL.wizard.go('welcome')"); pg.wait_for_timeout(100)
    pg.set_input_files("#file-import", tmp); pg.wait_for_timeout(400)
    check("importing over your own sky still asks first (Back up / Replace / Cancel)", ev("document.getElementById('confirm-replace').open"))
    pg.click("#cr-replace"); pg.wait_for_timeout(400)
    check("an imported file opens the summary, with Undo import in the guide", cur() == "summary" and pg.is_visible("#wizard #btn-undo-replace") and pg.inner_text("#btn-undo-replace") == "Undo import")
    rt = ev("JSON.parse(JSON.stringify(FL.model.serialize(FLApp.state)))")
    check("unknown fields pass through (file, person, settings)", rt.get("futureThing") == {"keep": True} and rt["people"][0].get("mood") == "calm" and rt["settings"].get("someNewOption") == 7 and rt.get("_note") == fam.get("_note"))
    same = ev("(t) => { const o = JSON.parse(t), n = FL.model.deserialize(o); const keys = ['id','name','role','birth','joined','ending','death','left','back','colorIdx']; return n.people.length === o.people.length && n.people.every((p, i) => keys.every(k => (o.people[i][k] ?? null) === (p[k] ?? null))); }", json.dumps(fam))
    check("the old example file (app 1.2.0) loads unchanged", same)
    pg.click("#btn-undo-replace"); pg.wait_for_timeout(300)
    check("…and Undo import brings back the guided family", ev("FLApp.state.people.some(p => p.name === 'Pepper' && p.via)") and ev("FLApp.state.people.length") == 9)
    check("no console errors (desktop)", not errs, "; ".join(errs[:3]))
    ctx.close()

    # ---------- About / Help: Check for updates (a plain link; the app makes no network calls) ----------
    ctx = b.new_context(viewport={"width": 1280, "height": 800}); pg = ctx.new_page(); ev = pg.evaluate
    reqs = []; pg.on("request", lambda r: reqs.append(r.url))
    pg.goto(URL + "?sample=full&editor=1"); pg.wait_for_timeout(1500)
    REL = "https://github.com/primecrew/Lifelines/releases"
    for sel in ["#about-updates", "#help-updates"]:
        a = ev(f"(() => {{ const a = document.querySelector('{sel}'); return a && [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel'), a.textContent]; }})()")
        check(f"{sel}: href, target=_blank, rel=noopener noreferrer", a and a[0] == REL and a[1] == "_blank" and set(a[2].split()) == {"noopener", "noreferrer"} and "Check for updates" in a[3], str(a))
    pg.click("#about > summary"); pg.wait_for_timeout(150)
    ab = pg.inner_text("#about")
    check("About shows 'You have v2.0.0 · Check for updates on GitHub'", "You have v2.0.0 · Check for updates on GitHub" in ab, ab)
    shot(pg, "v20-about-updates-1280.png")
    ext = [u for u in reqs if not u.startswith(("http://localhost:8765/", "data:", "blob:"))]
    check("the app itself makes no network calls beyond its own files", not ext, str(ext[:3]))
    ctx.close()

    # ---------- phone: bottom sheet with a peek of the sky ----------
    ctx, pg, errs = fresh_page(b, 390, 844); ev = pg.evaluate
    wb = pg.locator("#wizard").bounding_box(); sb = pg.locator("#sky").bounding_box()
    check("phone: the guide is a bottom sheet under a peek of the sky", wb["y"] > 200 and abs(wb["y"] + wb["height"] - 844) <= 1 and wb["width"] == 390 and sb["height"] >= 200 and sb["y"] + sb["height"] <= wb["y"] + 1, f"{wb} {sb}")
    check("…the playback bar steps aside, and the welcome fits", not pg.is_visible("#controls") and pg.is_visible("#gs-import"))
    shot(pg, "v20-welcome-390.png")
    pg.set_input_files("#file-import", FAMILY); pg.wait_for_timeout(600)
    check("phone: importing opens the summary", ev("FL.wizard.current()") == "summary")
    ev("FL.wizard.go('family')"); pg.wait_for_timeout(200)
    over = ev("(() => { const b = document.getElementById('wz-body'); return b.scrollWidth - b.clientWidth; })()")
    check("phone: Family rows fit (no sideways scrolling)", over <= 0, str(over))
    ev("FLApp.pause(); FLApp.seek(FLApp.scene.tl.storyS * 0.85)"); pg.wait_for_timeout(250)
    shot(pg, "v20-family-390.png")
    ev("FL.wizard.go('summary')"); pg.wait_for_timeout(200)
    shot(pg, "v20-summary-390.png")
    pg.click("#wz-editor"); pg.wait_for_timeout(400)
    check("phone: Open full editor shows the panel", pg.is_visible("#panel") and not pg.is_visible("#wizard") and pg.is_visible("#controls"))
    check("no console errors (phone)", not errs, "; ".join(errs[:3]))
    ctx.close()
    b.close()
print("screenshots:\n  " + "\n  ".join(shots))
print(f"{sum(res)}/{len(res)} checks passed"); sys.exit(0 if all(res) else 1)
