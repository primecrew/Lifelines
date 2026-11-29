"""v1.6 checks: kinship lines, Whose story, imagined future, built-in ambient + chimes (in exported audio),
closing words, vertical 9:16 export, parents' lines joining at a birth, sway (and Reduce motion), help text.
Needs: server on :8765, ffmpeg/ffprobe on PATH.  Run: .venv/bin/python tests/test_v16.py"""
import base64, json, os, re, subprocess, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
URL = "http://localhost:8765/index.html?sample=full&editor=1"
FAMILY = os.environ.get("FL_FAMILY", os.path.join(ROOT, "tests", "fixtures", "example-family-tests.json"))  # fictional example family
res = []
def check(n, c, info=""): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n + (f"  [{info}]" if info else ""))

def probe(f):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f], capture_output=True, text=True).stdout)
    v = next((s for s in j["streams"] if s["codec_type"] == "video"), {}); a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
    return {"w": v.get("width"), "h": v.get("height"), "audio": a["codec_name"] if a else None, "dur": float(j["format"]["duration"])}
def volume(f, start=0, length=60):
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(start), "-t", str(length), "-i", f, "-vn", "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    g = lambda k: (lambda m: -200.0 if not m or m.group(1) == "-inf" else float(m.group(1)))(re.search(k + r": (-?[\d.]+|-inf) dB", r))
    return g("mean_volume"), g("max_volume")

# A fresh renderer at a given story time; returns what it drew (kinship lines, geometry, caption, future chunks).
JS = r"""
window.V = {
  frame(s, W = 1280, H = 720, scene) {
    const sc = scene || FLApp.scene, c = document.createElement('canvas'); c.width = W; c.height = H;
    const r = new FL.Renderer(), g = c.getContext('2d');
    for (let i = 6; i >= 0; i--) r.render(g, W, H, sc, Math.max(0, s - i / 30), 10 - i / 30, { pr: 1, playing: i > 0 });
    return { r, c };
  },
  png(c) { return c.toDataURL('image/png'); },
  diff(a, b) { const A = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, B = b.getContext('2d').getImageData(0, 0, b.width, b.height).data; let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i+1] - B[i+1]) + Math.abs(A[i+2] - B[i+2]) > 24) n++; return n; },
  byRole: (r, list) => (list || FLApp.state.people).find(p => p.role === r),
  set(o) { Object.assign(FLApp.state.settings, o); FLApp.commit(); FL.ui.syncSettings(); },
  load(text) { const n = FL.model.deserialize(JSON.parse(text)); FLApp.state.people = n.people; FLApp.state.settings = n.settings; FLApp.state.isSample = false; FLApp.commit(); FL.ui.renderPeople(); FL.ui.syncSettings(); },
};
"""

def save_png(pg, js, name):
    url = pg.evaluate(js); fn = os.path.join(OUT, name)
    open(fn, "wb").write(base64.b64decode(url.split(",")[1])); return fn

with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1000)
    pg.evaluate(JS); pg.evaluate("FLApp.pause(); document.querySelectorAll('details').forEach(d => d.open = true)")
    ev = pg.evaluate

    # ---------- version + defaults ----------
    check("version 2.0 (model + footer)", ev("FL.model.VERSION") == "2.0.0" and "v2.0" in pg.inner_text("footer.panel-foot"))
    d = ev("FL.model.defaultSettings()")
    check("new options default so older files look the same", d["kinshipLines"] is True and d["parentsJoin"] == 0.3 and d["imaginedFuture"] is False and d["storyOf"] is None
          and d["musicSource"] == "file" and d["chimes"] is False and d["closingTitle"] == "" and d["sway"] == 1)
    fam = open(FAMILY).read()
    imp = ev("(t) => { const n = FL.model.deserialize(JSON.parse(t)); return [n.people.length, n.settings.kinshipLines, n.settings.storyOf, n.settings.musicSource, n.settings.imaginedFuture, n.settings.reduceMotion, n.people.every(p => p.otherParent === null)]; }", fam)
    check("v1.5 family file imports with 1.6 defaults (schema v2)", imp == [15, True, None, "file", False, True, True], str(imp))

    # ---------- settings round trip ----------
    rt = ev("""(() => { const st = FLApp.state.settings, mom = V.byRole('Mom'), son = V.byRole('Son'), wife = V.byRole('Wife');
      Object.assign(st, { kinshipLines: false, parentsJoin: 0, sway: 1.35, imaginedFuture: true, storyOf: mom.id, musicSource: 'ambient', chimes: true, closingTitle: 'Our constellation' });
      son.otherParent = wife.id; FLApp.commit();
      const back = FL.model.deserialize(JSON.parse(JSON.stringify(FL.model.serialize(FLApp.state))));
      const ini = FL.model.parseSettings(FL.model.settingsToINI(st)), js = FL.model.parseSettings(FL.model.settingsToJSON(st));
      const keys = ['kinshipLines', 'parentsJoin', 'sway', 'imaginedFuture', 'storyOf', 'musicSource', 'chimes', 'closingTitle'];
      const same = (o) => keys.every(k => o[k] === st[k]);
      const r = [same(back.settings), same(ini), same(js), back.people.find(p => p.role === 'Son').otherParent === wife.id];
      Object.assign(st, FL.model.defaultSettings(), { reduceMotion: st.reduceMotion }); son.otherParent = null; FLApp.commit(); FL.ui.syncSettings();
      return r; })()""")
    check("1.6 settings survive JSON export/import, settings .json and .ini", rt == [True, True, True, True], str(rt))
    bad = ev("""(() => { const o = FL.model.serialize(FLApp.state); o.settings = Object.assign({}, o.settings, { storyOf: 'nobody', musicSource: 'radio', sway: 'lots', kinshipLines: 'yes', closingTitle: 42 });
      o.people = o.people.map((p, i) => i === 0 ? Object.assign({}, p, { otherParent: 'ghost' }) : p);
      const n = FL.model.deserialize(JSON.parse(JSON.stringify(o))); return [n.settings.storyOf, n.settings.musicSource, n.settings.sway, n.settings.kinshipLines, n.settings.closingTitle, n.people[0].otherParent]; })()""")
    check("invalid 1.6 values fall back to defaults", bad == [None, "file", 1, True, "", None], str(bad))

    # ---------- kinship lines ----------
    k = ev("""(() => { const tl = FLApp.scene.tl, s = tl.holdEnd - 0.1; const a = V.frame(s); V.set({ kinshipLines: false }); const b = V.frame(s); V.set({ kinshipLines: true });
      const kd = a.r.kinDrawn; return { n: kd.length, partnerStars: kd.filter(e => e.kind === 'partner' && e.stars === 2).length, toLiving: kd.filter(e => e.stars === 1).length, off: b.r.kinDrawn.length, diff: V.diff(a.c, b.c) }; })()""")
    check("kinship lines at the end: partners among the stars + stars to living family", k["partnerStars"] >= 2 and k["toLiving"] >= 1, str(k))
    check("'Kinship lines' off removes them (visibly)", k["off"] == 0 and k["diff"] > 150, str(k))
    early = ev("(() => { const y = 1950, f = V.frame(FLApp.scene.tl.timeOfYear(y)); return f.r.kinDrawn.length; })()")
    check("no kinship lines before anyone has become a star", early == 0, str(early))

    # ---------- parents' lines join (child grows out of both lines) ----------
    g = ev("""(() => { const sc = FLApp.scene, me = sc.me, son = V.byRole('Son', sc.people), wife = V.byRole('Wife', sc.people), B = son.birth;
      const birth = sc.births.find(b => b.id === son.id);
      const f = V.frame(sc.tl.timeOfYear(B + 2)), G = f.r.geom;
      const at = (id, y) => G.xAt(id, y);
      return { birth: !!birth && [birth.a, birth.b].sort().join() === [me.id, wife.id].sort().join(), child: at(son.id, B), mean: (at(me.id, B) + at(wife.id, B)) / 2,
        gapAt: Math.abs(at(me.id, B) - at(wife.id, B)), gapBefore: Math.abs(at(me.id, B - 12) - at(wife.id, B - 12)), later: Math.abs(at(son.id, B + 13) - G.colX(son.id)), meBirth: sc.births.some(b => b.id === me.id) }; })()""")
    check("child's birth is joined to both parents (Me + auto other parent)", g["birth"] and g["meBirth"], str(g))
    check("child's line starts at the parents' mean x at birth (1.6.1: parents lean, they don't fuse)", abs(g["child"] - g["mean"]) < 0.5 and 0.5 * g["gapBefore"] < g["gapAt"] < g["gapBefore"], f"child {g['child']:.1f} mean {g['mean']:.1f} gap {g['gapAt']:.2f} (before {g['gapBefore']:.1f})")
    check("parents apart before, child settles into its own lane after", g["gapBefore"] > 20 and g["later"] < 30, str(g))
    off = ev("""(() => { V.set({ parentsJoin: false }); const sc = FLApp.scene, son = V.byRole('Son', sc.people), me = sc.me, wife = V.byRole('Wife', sc.people);
      const G = V.frame(sc.tl.timeOfYear(son.birth + 1)).r.geom, r = [sc.births.length, Math.abs(G.xAt(son.id, son.birth) - (G.xAt(me.id, son.birth) + G.xAt(wife.id, son.birth)) / 2)]; V.set({ parentsJoin: true }); return r; })()""")
    check("'Parents’ lines join' off: no merge, child starts in its own lane", off[0] == 0 and off[1] > 20, str(off))
    # Other parent field on the child's card
    ev("FL.ui.renderPeople()")
    son_id = ev("V.byRole('Son').id")
    card = pg.locator(f"#people li[data-id='{son_id}']"); card.locator(".person-head").click()
    opts = card.locator("[data-f=otherParent] option").all_inner_texts()
    vis = card.locator(".row-otherparent").is_visible()
    others = ev("[...document.querySelectorAll('#people .row-otherparent')].filter(e => !e.hidden).length")
    check("child card has an 'Other parent' field (auto = partner that year); only children have it", vis and opts[0].startswith("Automatic (Wife") and "Not in this sky" in opts[-1] and others == 1, f"{opts}, visible on {others} cards")
    card.locator("[data-f=otherParent]").select_option("none"); pg.wait_for_timeout(100)
    check("'Not in this sky' → no Y for that child", not ev(f"FLApp.scene.births.some(b => b.id === '{son_id}')") and ev(f"FLApp.state.people.find(p => p.id === '{son_id}').otherParent") == "none")
    card.locator("[data-f=otherParent]").select_option(""); pg.wait_for_timeout(100)
    check("back to automatic", ev(f"FLApp.scene.births.some(b => b.id === '{son_id}')") and ev(f"FLApp.state.people.find(p => p.id === '{son_id}').otherParent") is None)
    card.locator(".person-head").click()

    # ---------- sway ----------
    sw = ev("""(() => { const st = Object.assign({}, FLApp.state.settings), f = FL.Renderer.swayFactor, P = FLApp.scene.people, by = (n) => P.find(p => (p.name || p.role) === n);
      const on = Object.assign({}, st, { reduceMotion: false, sway: 1 }), rm = Object.assign({}, on, { reduceMotion: true }), zero = Object.assign({}, on, { sway: 0 });
      return { friend: f(by('Alex'), on), son: f(by('Son'), on), mom: f(by('Mom'), on), rm: Math.max(...P.map(p => f(p, rm))), zero: Math.max(...P.map(p => f(p, zero))) }; })()""")
    check("sway: stronger for friends and children than family", sw["friend"] > sw["mom"] > 0 and sw["son"] > sw["mom"], str(sw))
    check("sway amplitude is zero with Reduce motion (and with the slider at 0)", sw["rm"] == 0 and sw["zero"] == 0, str(sw))
    det = ev("""(() => { V.set({ reduceMotion: true }); const sc = FLApp.scene, s = sc.tl.timeOfYear(2000), a = V.frame(s).r.geom, b = V.frame(s).r.geom, ids = sc.people.map(p => p.id);
      const r = [Math.max(...ids.map(id => a.sway(id))), ids.every(id => Math.abs(a.xAt(id, 1999) - b.xAt(id, 1999)) < 1e-9)]; V.set({ reduceMotion: false }); const c = V.frame(s).r.geom; r.push(Math.max(...ids.map(id => c.sway(id)))); return r; })()""")
    check("geometry: zero sway with Reduce motion, deterministic per person, non-zero otherwise", det[0] == 0 and det[1] and det[2] > 0, str(det))

    # ---------- Whose story ----------
    mom = ev("V.byRole('Mom').id"); me0 = ev("FLApp.scene.me.id")
    pg.select_option("#set-storyOf", mom); pg.wait_for_timeout(150)
    ws = ev("""(() => { const sc = FLApp.scene, P = sc.people, orig = (r) => P.find(p => p._origRole === r);
      return { center: sc.me.id, frac: sc.layout.get(sc.me.id).frac, meName: FL.model.displayName(sc.me), oldMe: orig('Me') && orig('Me').role, oldMeName: orig('Me') && FL.model.displayName(orig('Me')),
        gma: orig('Maternal Grandma') && orig('Maternal Grandma').role, gpa: orig('Maternal Grandpa') && orig('Maternal Grandpa').role, dad: orig('Dad') && orig('Dad').role, son: orig('Son') && orig('Son').customRole,
        rick: orig('Uncle') && orig('Uncle').role, lena: orig('Sister') && orig('Sister').role, births: sc.births.length, axisBirth: sc.me.birth, story: sc.storyOf, stored: FLApp.state.settings.storyOf }; })()""")
    check("Whose story: Mom becomes the centered 'Me' line", ws["center"] == mom and abs(ws["frac"] - 0.5) < 1e-9 and ws["story"] == mom and ws["stored"] == mom, str(ws))
    check("…everyone gets a role relative to her (parents, partner, children, grandchild, in-law)",
          ws["oldMe"] in ("Son", "Daughter", "Child") and ws["gma"] == "Mom" and ws["gpa"] == "Dad" and ws["dad"] in ("Husband", "Wife", "Partner") and ws["son"] in ("Grandson", "Grandchild") and ws["lena"] in ("Daughter", "Child") and ws["rick"] == "Brother-in-law", str(ws))
    check("…labels use names (unnamed: 'Mom' for her, 'You' for the original Me), ages from her birth", ws["meName"] == "Mom" and ws["oldMeName"] == "You" and ws["axisBirth"] == 1958, str(ws))
    ev("FLApp.seek(FLApp.scene.tl.timeOfYear(1990.5))")
    check("…the readout follows her", "Mom is 32" in pg.inner_text("#readout"), pg.inner_text("#readout"))
    lab = ev("""(() => { const f = V.frame(FLApp.scene.tl.timeOfYear(1990)); return f.r.geom.colX(FLApp.scene.me.id); })()""")
    check("…her line is drawn in the center lane", abs(lab - (0.075 * 1280 + 0.06 * 1280 + (1280 * 0.95 - (0.075 * 1280 + 0.06 * 1280)) * 0.5)) < 1, str(lab))
    persisted = ev("FL.model.deserialize(JSON.parse(JSON.stringify(FL.model.serialize(FLApp.state)))).settings.storyOf")
    check("…saved in the exported JSON", persisted == mom)
    pg.select_option("#set-storyOf", ""); pg.wait_for_timeout(100)
    check("back to Me: scene unchanged from the default", ev("FLApp.scene.me.id") == me0 and ev("FLApp.scene.storyOf") is None and ev("FLApp.scene.people.every(p => !p._origRole)") and "you’re" in pg.inner_text("#readout"))
    nob = ev("[...document.querySelectorAll('#set-storyOf option')].map(o => o.textContent)")
    check("Whose story lists people with a birth year (not pets, not birthless friends)", nob[0].startswith("Me") and "Alex (Friend)" not in nob and any("Mom" in o for o in nob), str(nob))

    # ---------- imagined future ----------
    fut = ev("""(() => { const pres = FLApp.scene.tl.present; V.set({ endYear: pres + 20, imaginedFuture: true }); const s = FLApp.scene.tl.timeOfYear(pres + 15);
      const a = V.frame(s), n1 = a.r.futureChunks, png = V.png(a.c); V.set({ imaginedFuture: false }); const n0 = V.frame(s).r.futureChunks;
      const before = (V.set({ imaginedFuture: true }), V.frame(FLApp.scene.tl.timeOfYear(pres - 3)).r.futureChunks); window._futPng = png; V.set({ imaginedFuture: false, endYear: null }); return [n1, n0, before]; })()""")
    check("imagined future: years after today drawn dashed (only when on, only after today)", fut[0] > 5 and fut[1] == 0 and fut[2] == 0, str(fut))
    save_png(pg, "window._futPng", "v16-imagined-future.png")

    # ---------- closing words ----------
    n_opts = ev("document.querySelectorAll('#closing-preset option').length")
    pg.select_option("#closing-preset", "1"); pg.wait_for_timeout(100)
    t1, l1 = pg.input_value("#set-closingTitle"), pg.input_value("#set-caption")
    C = ev("FL.model.CLOSING_WORDS")
    check("closing words: at least 6 ready-made pairs", n_opts - 1 >= 6 and len(C) >= 6, str(len(C)))
    check("choosing one fills the editable title + line", t1 == C[1][0] and l1 == C[1][1] and ev("FLApp.state.settings.closingTitle") == C[1][0] and ev("FLApp.state.settings.caption") == C[1][1], f"{t1} / {l1}")
    pg.fill("#set-closingTitle", "For everyone in our sky"); pg.wait_for_timeout(100)
    check("editing the words keeps them and marks 'My own words'", ev("FLApp.state.settings.closingTitle") == "For everyone in our sky" and pg.input_value("#closing-preset") == "")
    pg.select_option("#closing-preset", "0"); pg.wait_for_timeout(100)
    cap = ev("""(() => { const f = V.frame(FLApp.scene.tl.holdEnd - 0.1); return [f.r.captionDrawn, FL.model.fixedParts(Object.assign({}, FLApp.state.settings, { captionMode: 'after', caption: '' })).capAfter]; })()""")
    check("closing title + line drawn in the end sequence (shared caption timing)", cap[0] and cap[0]["title"] and cap[0]["lines"] == 1 and cap[0]["alpha"] > 0.9 and cap[1], str(cap))

    # ---------- screenshots: example test family (tests/fixtures) ----------
    ev("(t) => V.load(t)", fam)
    al = ev("""(() => { const sc = FLApp.scene, a = sc.people.find(p => p.name === 'Ivy'); const b = sc.births.find(x => x.id === a.id);
      return b && [b.a, b.b].map(id => sc.people.find(p => p.id === id).role).sort().join(); })()""")
    check("test family: Ivy grows out of Me's and Husband's lines (auto other parent)", al == "Husband,Me", str(al))
    check("test family keeps Reduce motion → no sway", ev("FLApp.scene.people.every(p => FL.Renderer.swayFactor(p, FLApp.state.settings) === 0)"))
    save_png(pg, "V.png(V.frame(FLApp.scene.tl.timeOfYear(1969.5), 1920, 1080).c)", "v16-child-merge.png")
    save_png(pg, "V.png(V.frame(FLApp.scene.tl.timeOfYear(1993.9), 1920, 1080).c)", "v16-child-merge-daughter.png")
    ev("V.set({ closingTitle: FL.model.CLOSING_WORDS[0][0], caption: FL.model.CLOSING_WORDS[0][1], captionMode: 'end' })")
    save_png(pg, "V.png(V.frame(FLApp.scene.tl.holdEnd - 0.2, 1920, 1080).c)", "v16-kinship-closing.png")
    save_png(pg, "V.png(V.frame(FLApp.scene.tl.holdEnd - 0.2, 1080, 1920).c)", "v16-vertical-closing.png")
    save_png(pg, "V.png(V.frame(FLApp.scene.tl.timeOfYear(1993.9), 1080, 1920).c)", "v16-vertical.png")

    # ---------- vertical 9:16 export ----------
    ev("V.set({ renderPreset: 'fhd' })")
    pg.select_option("#set-aspect", "vertical"); pg.wait_for_timeout(150)
    check("Shape: Vertical 9:16 selects a 9:16 render size", ev("FLApp.state.settings.renderPreset") == "story" and ev("FLApp.exportSize(false)") == {"w": 1080, "h": 1920, "adjusted": False, "preset": ev("FL.exporter.presetByKey('story')")})
    with pg.expect_download() as dl: pg.click("#btn-png")
    fn = os.path.join(OUT, "v16-vertical-export.png"); dl.value.save_as(fn)
    import struct
    hd = open(fn, "rb").read(24); W, H = struct.unpack(">II", hd[16:24])
    check("vertical PNG export is 1080×1920", (W, H) == (1080, 1920), f"{W}x{H}")
    pv = ev("(() => { const R = FLApp.previewRect(); return [R.framed, Math.round(R.w / R.h * 1000) / 1000]; })()")
    check("on-screen preview frame switches to 9:16", pv[0] and abs(pv[1] - 0.5625) < 0.01, str(pv))

    # ---------- built-in ambient + chimes in the exported video ----------
    ev("V.set({ renderPreset: 'story720', encoder: 'webcodecs', videoFps: 24, videoQuality: 'low', fitDuration: true, fitSeconds: 14, musicSource: 'ambient', chimes: true, musicVolume: 0.8 })")
    check("hasAudio: ambient/chimes count as sound, none+no chimes is silent", ev("FL.audio.hasAudio(FLApp.scene)") and ev("(() => { const sc = FL.model.buildScene({ people: FLApp.state.people, settings: Object.assign({}, FLApp.state.settings, { musicSource: 'none', chimes: false }) }); return !FL.audio.hasAudio(sc); })()"))
    with pg.expect_download(timeout=240000) as dl: pg.click("#btn-video")
    vf = os.path.join(OUT, "v16-ambient-vertical." + dl.value.suggested_filename.split(".")[-1]); dl.value.save_as(vf)
    pr = probe(vf); mean, mx = volume(vf, 1, 10)
    check("vertical video export is 720×1280", (pr["w"], pr["h"]) == (720, 1280), str(pr))
    check("built-in ambient pad is in the exported video's audio", pr["audio"] and mean > -45 and mx > -25, f"{pr['audio']}, mean {mean} dB, max {mx} dB")
    ev("V.set({ musicSource: 'none', chimes: true })")
    hits = ev("FL.audio.synthPlan(FLApp.scene).hits.map(h => h.t)")
    with pg.expect_download(timeout=240000) as dl: pg.click("#btn-video")
    cf = os.path.join(OUT, "v16-chimes." + dl.value.suggested_filename.split(".")[-1]); dl.value.save_as(cf)
    pr2 = probe(cf); _, c_hit = volume(cf, max(0, hits[0] - 0.05), 0.6); _, c_quiet = volume(cf, 0, max(0.2, hits[0] - 0.3))
    check("chimes only: a chime sounds as the first star appears, silence before", pr2["audio"] and c_hit > -30 and c_quiet < -60, f"{len(hits)} chimes, first at {hits[0]:.2f}s: {c_hit} dB vs before {c_quiet} dB")
    ev("V.set({ musicSource: 'file', chimes: false, fitDuration: false, renderPreset: 'fhd' })")

    # ---------- help ----------
    ht = pg.inner_text("#help")
    check("'How this works' help explains joined, left, passed, other parent, kinship lines, whose story",
          all(w in ht for w in ["Joined my sky", "Left my sky", "Passed away", "Other parent", "Kinship lines", "Whose story", "imagined"]), ht[:80])
    check("hints near new controls", all(pg.locator(sel).count() for sel in ["#story-hint", "#sound-hint", ".row-otherparent .hint"]))
    check("no console errors", not errs, "; ".join(errs[:3]))
    b.close()
print(f"{sum(res)}/{len(res)} checks passed"); sys.exit(0 if all(res) else 1)
