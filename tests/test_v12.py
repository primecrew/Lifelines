"""v1.2 checks: joined years, endings (drift / reconnect), friends, family-tree layout, playback pacing,
end year, fade colour, caption control + timing, music fade-in/offset/end, schema v2 + v1 import.
Needs: server on :8765, ffmpeg/ffprobe on PATH.  Run: .venv/bin/python tests/test_v12.py"""
import json, os, re, subprocess, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
FIX = os.path.join(ROOT, "tests", "fixtures")
URL = "http://localhost:8765/index.html?sample=full&editor=1"
results = []
def check(name, cond, info=""):
    results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name + (f"  [{info}]" if info else ""), flush=True)

def probe(f):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f], capture_output=True, text=True).stdout)
    v = next((s for s in j["streams"] if s["codec_type"] == "video"), {}); a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
    return {"w": v.get("width"), "h": v.get("height"), "pix": v.get("pix_fmt"), "dur": float(j["format"].get("duration") or 0), "acodec": a and a.get("codec_name")}

def max_volume(f, start, length):
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(start), "-t", str(length), "-i", f, "-vn", "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = re.search(r"max_volume: (-?[\d.]+|-inf) dB", r)
    return -200.0 if not m or m.group(1) == "-inf" else float(m.group(1))

def frame_stats(f, t, w=320, h=180):
    """Mean RGB of a downscaled frame at time t, plus the brightest pixel's luma."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", f, "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    px = [raw[i:i + 3] for i in range(0, len(raw), 3)]
    mean = [sum(p[c] for p in px) / len(px) for c in range(3)]
    return mean, max(sum(p) / 3 for p in px)

JS_HELPERS = r"""
window.T = {
  scene: () => FLApp.scene,
  byName: (n) => FLApp.scene.people.find(p => (p.name || p.role) === n),
  // brightness of a person's column just below the 'now' head (follow camera), 1280x720 still
  colLum(name, year, mean, dx = 0) {
    const sc = FLApp.scene, p = sc.people.find(q => (q.name || q.role) === name); if (!p) return -1;
    const W = 1280, H = 720, c = FL.exporter.renderStill(sc, sc.tl.timeOfYear(year), W, H, 9), g = c.getContext('2d');
    const st = sc.settings, axisX = Math.max(46 * 0.72, W * 0.075), left = (st.showScale ? axisX : 0) + W * 0.06, right = W * 0.95;
    const x = Math.round(left + (right - left) * sc.layout.get(p.id).frac) + dx;
    const d = g.getImageData(x - 10, Math.round(H * 0.5) + 30, 20, 120).data; let m = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; m = Math.max(m, l); sum += l; }
    return mean ? sum / (d.length / 4) : m;
  },
  // line energy above the local sky: column mean minus the mean of two neighbouring empty strips
  colLine(name, year) { const bg = Math.min(this.colLum(name, year, true, -24), this.colLum(name, year, true, 24)); return this.colLum(name, year, true) - bg; },
  stillStats(s, W = 640, H = 360) {
    const c = FL.exporter.renderStill(FLApp.scene, s, W, H, 9), d = c.getContext('2d').getImageData(0, 0, W, H).data;
    let r = 0, gg = 0, b = 0, mx = 0, red = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > mx) mx = l; if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) red++; }
    const n = d.length / 4; return { r: r / n, g: gg / n, b: b / n, max: mx, red };
  },
};
"""

with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width": 1400, "height": 900}, accept_downloads=True)
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(900)
    pg.evaluate(JS_HELPERS)
    pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
    def S(**kw): pg.evaluate(f"Object.assign(FLApp.state.settings, {json.dumps(kw)}); FLApp.commit(); FL.ui.syncSettings();")
    def ev(js): return pg.evaluate(js)

    # ---------- version + sample ----------
    check("version 2.0 in footer + model", "v2.0" in pg.inner_text("footer.panel-foot") and ev("FL.model.VERSION") == "2.0.0", pg.inner_text("footer.panel-foot"))
    names = ev("FLApp.state.people.map(p => FL.model.displayName(p))")
    check("example family: 13 people, labelled as example", len(names) == 13 and pg.is_visible("#sample-note"), ", ".join(names))
    sp = ev("FLApp.state.people.map(p => ({n: p.name || p.role, t: p.type, e: p.ending, j: p.joined, b: p.birth}))")
    d = {x["n"]: x for x in sp}
    check("sample: Me b.1985, wife with marriage year, friends passed + drifted, estranged relative, both grandparent sides",
          d["Me"]["b"] == 1985 and d["Wife"]["j"] == 2009 and d["Sam"]["t"] == "friend" and d["Sam"]["e"] == "passed" and d["Alex"]["e"] == "drifted"
          and d["Uncle Rick"]["e"] == "drifted" and ev("FLApp.state.people.filter(p => /Grand/.test(p.role)).length") == 4)

    # ---------- auto family-tree layout ----------
    order = ev("FLApp.scene.people.slice().sort((a, b) => FLApp.scene.layout.get(a.id).frac - FLApp.scene.layout.get(b.id).frac).map(p => p.role + ':' + p.name)")
    roles = [o.split(":")[0] for o in order]
    me_i = roles.index("Me")
    check("auto layout: Me in the center", abs(ev("FLApp.scene.layout.get(FLApp.scene.me.id).frac") - 0.5) < 1e-9, " | ".join(order))
    check("auto layout: maternal side left of Me, paternal side right",
          all(roles.index(r) < me_i for r in ["Maternal Grandma", "Maternal Grandpa", "Mom"]) and all(roles.index(r) > me_i for r in ["Paternal Grandma", "Paternal Grandpa", "Dad", "Uncle"]))
    check("auto layout: oldest generation outside parents", roles.index("Maternal Grandma") < roles.index("Mom") and roles.index("Paternal Grandma") > roles.index("Dad"))
    check("auto layout: partner + kids next to Me, friends in the outer lanes",
          abs(roles.index("Wife") - me_i) == 1 and abs(roles.index("Son") - me_i) <= 2 and {roles[0], roles[-1]} == {"Best friend", "Friend"})
    rick = ev("T.byName('Uncle Rick').id")
    before = ev(f"FLApp.scene.layout.get('{rick}').frac")
    ev(f"FLApp.state.people.find(p => p.id === '{rick}').side = 'mom'; FLApp.commit()")
    after = ev(f"FLApp.scene.layout.get('{rick}').frac")
    check("per-person Side override moves Uncle Rick to Mom's side", before > 0.5 and after < 0.5, f"{before:.2f} → {after:.2f}")
    ev(f"FLApp.state.people.find(p => p.id === '{rick}').side = 'auto'; FLApp.commit()")
    S(layout="manual")
    man = ev("FLApp.scene.people.map(p => FLApp.scene.layout.get(p.id).frac)")
    check("manual layout follows list order", man == sorted(man) and len(set(man)) == len(man))
    S(layout="auto")
    S(showFriends=False)
    check("'Show friends' off hides friends", ev("FLApp.scene.people.length") == 11 and not ev("!!T.byName('Sam')"))
    S(showFriends=True)

    # ---------- person card UI ----------
    pg.click("#btn-add"); pg.wait_for_timeout(200)
    card = pg.locator("#people > li").last
    card.locator("[data-f=role]").select_option("Partner")
    check("partner card: joined label is 'Marriage / met year'", "Marriage / met year" in card.inner_text())
    card.locator("[data-f=role]").select_option("Friend")
    check("friend card: type defaults to Friend, label 'Joined my sky'", card.locator("[data-f=type]").input_value() == "friend" and "Joined my sky" in card.inner_text())
    card.locator("[data-f=name]").fill("Kim"); card.locator("[data-f=joined]").fill("2005")
    pg.wait_for_timeout(200)
    check("friend with joined year and no birth year is valid (age omitted)", ev("!!T.byName('Kim')") and ev("FL.model.validatePerson(T.byName('Kim'), FLApp.state.settings.presentYear, FLApp.state.people).length") == 0)
    card.locator("[data-f=ending]").select_option("drifted")
    check("'Drifted apart' shows 'Left my sky'", card.locator("[data-f=left]").is_visible() and not card.locator("[data-f=back]").is_visible())
    card.locator("[data-f=ending]").select_option("reconnected")
    check("'Reconnected' shows 'Back in my sky'", card.locator("[data-f=back]").is_visible())
    card.locator("[data-f=left]").fill("2003"); pg.wait_for_timeout(200)
    check("year validation: left before joined is flagged", "before" in card.inner_text().lower() or card.locator(".err").count() > 0, card.locator(".err").all_inner_texts() if card.locator(".err").count() else "")
    card.locator("[data-f=left]").fill("2010"); card.locator("[data-f=back]").fill("2008"); pg.wait_for_timeout(200)
    check("year validation: back before left is flagged", ev("FL.model.validatePerson(FLApp.state.people.find(p => p.name === 'Kim'), FLApp.state.settings.presentYear, FLApp.state.people).length") > 0)
    card.locator("[data-f=ending]").select_option("passed"); pg.wait_for_timeout(100)
    check("'Passed away' shows year of passing", card.locator("[data-f=death]").is_visible() and not card.locator("[data-f=left]").is_visible())
    v = ev("""(() => { const P = (o) => Object.assign(FL.model.makePerson({}), o), V = (o) => FL.model.validatePerson(P(o), FLApp.state.settings.presentYear, []).length;
      return [V({role:'Me', name:'x'}), V({role:'Spouse', birth:1990, joined:1985}), V({role:'Friend', joined: 2000, ending:'passed', death: 1999}), V({role:'Friend', joined: 2000}), V({role:'Mom', birth: 1960, ending:'passed', death: 2400})]; })()""")
    check("year validation: Me needs birth, joined ≥ birth, passing ≥ start, future years rejected", v[0] > 0 and v[1] > 0 and v[2] > 0 and v[3] == 0 and v[4] > 0, str(v))
    pg.locator("#people > li").last.locator(".remove, [data-act=remove], button[title*=Remove]").first.click(); pg.wait_for_timeout(200)
    check("test friend removed again", not ev("FLApp.state.people.some(p => p.name === 'Kim')"))

    # ---------- drift / reconnect / friend rendering ----------
    a0, a1 = ev("T.colLine('Alex', 2011)"), ev("T.colLine('Alex', 2022)")
    check("drifted friend: line visible before, gone well after 'left my sky'", a0 > 5 and a1 < 1.5, f"line energy {a0:.1f} → {a1:.1f}")
    r0, r1 = ev("T.colLine('Uncle Rick', 2004)"), ev("T.colLine('Uncle Rick', 2015)")
    check("estranged relative drifts away (no line, no star)", r0 > 5 and r1 < 1.5, f"{r0:.1f} → {r1:.1f}")
    l0, l1, l2 = ev("T.colLine('Lena', 2010)"), ev("T.colLine('Lena', 2017.9)"), ev("T.colLine('Lena', 2024)")
    check("reconnected sister: visible, drifts out, fades back in", l0 > 5 and l1 < 1.5 and l2 > 5, f"{l0:.1f} → {l1:.1f} → {l2:.1f}")
    stars = ev("(() => { const sc = FLApp.scene; return sc.people.filter(p => p.ending === 'passed').map(p => p.name); })()")
    check("only 'passed away' people become stars", "Alex" not in stars and "Uncle Rick" not in stars and "Sam" in stars, ", ".join(stars))
    s_l, g_l = ev("T.colLum('Sam', 2010, true)"), ev("T.colLum('Mom', 2010, true)")
    check("friends drawn subtler than family", 0 < s_l < g_l * 0.9, f"friend {s_l:.0f} vs family {g_l:.0f}")

    # ---------- playback pacing ----------
    opts = ev("[...document.querySelectorAll('#speed option')].map(o => o.value)")
    check("speed menu 0.2–2.0 in 0.1 steps, default 1.0", opts == [f"{x / 10:.1f}" for x in range(2, 21)] and pg.input_value("#speed") == "1.0", f"{opts[0]}…{opts[-1]} ({len(opts)})")
    st1 = ev("FLApp.scene.tl.storyS"); pg.select_option("#speed", "2.0"); st2 = ev("FLApp.scene.tl.storyS"); pg.select_option("#speed", "0.5"); st05 = ev("FLApp.scene.tl.storyS")
    check("speed scales the story (2.0× half, 0.5× double)", abs(st2 * 2 - st1) < 1e-6 and abs(st05 - st1 * 2) < 1e-6, f"{st1:.1f}s / {st2:.1f}s / {st05:.1f}s")
    pg.select_option("#speed", "1.0")
    tots = []
    for sec in (10, 45, 300):
        S(fitDuration=True, fitSeconds=sec); tots.append(round(ev("FLApp.scene.tl.total"), 3))
    check("fit to duration: total is exactly 10 / 45 / 300 s", tots == [10, 45, 300], str(tots))
    S(fitSeconds=5); lo = ev("FLApp.scene.tl.total"); S(fitSeconds=999); hi = ev("FLApp.scene.tl.total")
    check("fit to duration clamps to 10–300 s", abs(lo - 10) < 1e-6 and abs(hi - 300) < 1e-6, f"{lo} / {hi}")
    check("duration info shown", "s" in pg.inner_text("#duration-info"), pg.inner_text("#duration-info"))
    S(fitDuration=False, captionMode="end", endYear=None)
    pres = ev("FLApp.scene.tl.present")
    check("end year defaults to present", ev("FLApp.scene.tl.end") == pres)
    S(endYear=pres + 60); e60 = ev("FLApp.scene.tl.end"); S(endYear=pres + 99); e99 = ev("FLApp.scene.tl.end")
    check("end year allowed up to present+60 (clamped beyond)", e60 == pres + 60 and e99 == pres + 60, f"{e60}, {e99}")
    S(endYear=pres + 20)
    ease = ev("(() => { const tl = FLApp.scene.tl, S = tl.storyS, y = tl.yearAt, d = 0.05; return [y(S) - tl.end, (y(S*0.5+d) - y(S*0.5-d)) / (2*d), (y(S-0.01) - y(S-0.03)) / 0.02, y(S + 2) - tl.end]; })()")
    check("eased stop: reaches end year, slows to a halt, then holds", abs(ease[0]) < 1e-6 and ease[2] < ease[1] * 0.2 and abs(ease[3]) < 1e-6, str([round(x, 3) for x in ease]))
    check("living lines keep rising into a future end year", ev("T.colLum('Me', FLApp.state.settings.presentYear + 10)") > 120)
    S(endYear=None)

    # ---------- fade colour + length ----------
    S(fadeColor="#ffffff", fadeSeconds=3, captionMode="end")
    w = ev("T.stillStats(FLApp.scene.tl.total - 0.001)")
    check("fade-out to custom colour (white)", min(w["r"], w["g"], w["b"]) > 245, str({k: round(v) for k, v in w.items()}))
    S(fadeColor="#000000"); k = ev("T.stillStats(FLApp.scene.tl.total - 0.001)")
    check("default fade-out is black", max(k["r"], k["g"], k["b"]) < 3)
    S(fadeSeconds=0.5); f05 = ev("FLApp.scene.tl.fadeS"); S(fadeSeconds=10); f10 = ev("FLApp.scene.tl.fadeS"); S(fadeSeconds=30); f30 = ev("FLApp.scene.tl.fadeS")
    check("fade length 0.5–10 s", f05 == 0.5 and f10 == 10 and f30 == 10, f"{f05}, {f10}, {f30}")
    S(fadeSeconds=3)

    # ---------- caption ----------
    S(captionMode="after", captionHold=4, captionFadeIn=1.5, captionFadeOut=1.5)
    tl = ev("(({storyS, finaleS, fadeS, capS, holdEnd, fadeEnd, total}) => ({storyS, finaleS, fadeS, capS, holdEnd, fadeEnd, total}))(FLApp.scene.tl)")
    check("caption after fade: duration = story + finale + fade + (in + hold + out)", abs(tl["capS"] - 7) < 1e-9 and abs(tl["total"] - (tl["storyS"] + tl["finaleS"] + tl["fadeS"] + 7)) < 1e-9, str({k: round(v, 2) for k, v in tl.items()}))
    check("caption-after controls visible", pg.is_visible("#caption-after"))
    mid = ev("T.stillStats(FLApp.scene.tl.fadeEnd + 3.5)"); pre = ev("T.stillStats(FLApp.scene.tl.fadeEnd + 0.01)"); end = ev("T.stillStats(FLApp.scene.tl.total - 0.001)")
    check("caption appears on the fade colour, fades in and out", mid["max"] > 150 and pre["max"] < 20 and end["max"] < 20, f"pre {pre['max']:.0f}, mid {mid['max']:.0f}, end {end['max']:.0f}")
    S(captionColor="#ff2020"); red = ev("T.stillStats(FLApp.scene.tl.fadeEnd + 3.5)")["red"]
    check("caption colour applies", red > 200, f"{red} red px")
    S(captionText="Line one\nLine two\nLine three", captionFont="mono", captionWeight="bold", captionItalic=False, captionAlign="left", captionEffect="glow", captionSize=1.4, captionY=0.3)
    pngf = os.path.join(OUT, "v12-caption-custom.png")
    import base64
    url = ev("FL.exporter.renderStill(FLApp.scene, FLApp.scene.tl.fadeEnd + 3.5, 1280, 720, 9).toDataURL('image/png')")
    open(pngf, "wb").write(base64.b64decode(url.split(",")[1]))
    rows = ev("""(() => { const c = FL.exporter.renderStill(FLApp.scene, FLApp.scene.tl.fadeEnd + 3.5, 640, 360, 9), d = c.getContext('2d').getImageData(0, 0, 640, 360).data;
      let ys = [], xs = []; for (let y = 0; y < 360; y++) for (let x = 0; x < 640; x++) { const i = (y * 640 + x) * 4; if (d[i] > 150) { ys.push(y); xs.push(x); } }
      return [Math.min(...ys), Math.max(...ys), Math.min(...xs), Math.max(...xs)]; })()""")
    check("multi-line caption honours vertical position + left align", rows[0] < 0.3 * 360 < rows[1] and rows[2] < 640 * 0.35, str(rows))
    S(captionMode="end", captionY=0.85); onst = ev("T.stillStats(FLApp.scene.tl.holdEnd - 0.1)")["red"]
    S(captionMode="off"); off = ev("FLApp.scene.tl.capS"); offst = ev("T.stillStats(FLApp.scene.tl.holdEnd - 0.1)")["red"]
    check("caption 'None' draws nothing and adds no time", off == 0 and offst < onst * 0.5, f"red px {onst} → {offst}")
    S(captionMode="end", captionText=ev("FL.model.defaultSettings().captionText"), captionFont="serif", captionWeight="regular", captionItalic=True, captionAlign="center", captionEffect="shadow", captionSize=1, captionY=None, captionColor="#e9ecff")
    check("caption 'over the sky' adds no time after the fade", ev("FLApp.scene.tl.capS") == 0)

    # ---------- music options ----------
    pg.set_input_files("#file-music", os.path.join(FIX, "tone60.mp3")); pg.wait_for_timeout(1200)
    S(captionMode="after", captionHold=2, captionFadeIn=0.5, captionFadeOut=0.5, musicEnd="end", musicFadeIn=0, musicOffset=0, musicFadeOut=3)
    check("music ends 'at the very end' by default", ev("FL.model.defaultSettings().musicEnd") == "end" and abs(ev("FLApp.scene.tl.musicEndAt - FLApp.scene.tl.total")) < 1e-9)
    S(musicEnd="fade"); check("music ends 'at sky fade' option", abs(ev("FLApp.scene.tl.musicEndAt - FLApp.scene.tl.fadeEnd")) < 1e-9)
    S(musicEnd="end", musicFadeIn=2, musicOffset=12.5)
    envs = ev("(() => { const e = FL.audio.envFor(FLApp.scene, 1, FL.audio.buffer); return [FL.audio.envelope(0.2, e), FL.audio.envelope(1, e), FL.audio.envelope(3, e), e.trackOffset]; })()")
    check("music fade-in ramps up, start offset carried", envs[0] < 0.15 and 0.4 < envs[1] < 0.6 and envs[2] > 0.99 and envs[3] == 12.5, str([round(x, 3) for x in envs]))
    S(musicFadeIn=0, musicOffset=0)

    # ---------- video: caption-after segment, fade colour, music end ----------
    check("WebCodecs (frame-exact) is the default encoder", ev("FL.model.defaultSettings().encoder") == "webcodecs" and pg.eval_on_selector("#set-encoder", "e => e.options[0].value") == "webcodecs")
    hint = pg.inner_text("#opus-hint") if pg.is_visible("#opus-hint") else ""
    plan = ev("FL.exporter.audioPlan('webcodecs')")
    check("gentle Opus-in-MP4 hint when AAC is unavailable", (plan and plan.get("audio") == "opus" and "Opus" in hint) or (plan and plan.get("audio") == "aac" and not hint), f"{plan} / {hint[:80]}")
    S(renderPreset="hd", videoFps=30, encoder="webcodecs", fitDuration=True, fitSeconds=16, fadeColor="#203a60", musicEnd="fade")
    T = ev("(({fadeEnd, total}) => [fadeEnd, total])(FLApp.scene.tl)")
    with pg.expect_download(timeout=240000) as dl: pg.click("#btn-video")
    vf = os.path.join(OUT, "v12-caption-after." + dl.value.suggested_filename.rsplit(".", 1)[1]); dl.value.save_as(vf)
    pr = probe(vf)
    check("video length includes the caption segment", abs(pr["dur"] - T[1]) < 0.1, f"{pr['dur']:.2f}s vs {T[1]:.2f}s ({pr['w']}x{pr['h']} {pr['pix']} {pr['acodec']})")
    m_mid, mx_mid = frame_stats(vf, T[0] + 1.5); m_end, mx_end = frame_stats(vf, T[1] - 0.05)
    check("video: caption visible after the fade, on the chosen fade colour", mx_mid > 110 and abs(m_end[0] - 0x20) < 8 and abs(m_end[1] - 0x3a) < 8 and abs(m_end[2] - 0x60) < 8, f"mid max {mx_mid:.0f}, end mean {[round(x) for x in m_end]}")
    a_story, a_cap = max_volume(vf, 3, 2), max_volume(vf, T[0] + 0.1, T[1] - T[0] - 0.2)
    check("music 'ends at sky fade': silent during the caption", a_story > -30 and a_cap < -50, f"story {a_story} dB, caption {a_cap} dB")
    S(fadeColor="#000000", musicEnd="end", captionMode="end", fitDuration=False, captionHold=4, captionFadeIn=1.5, captionFadeOut=1.5)

    # ---------- schema v2 + v1 compatibility ----------
    data = ev("FL.model.serialize(FLApp.state)")
    data = json.loads(data) if isinstance(data, str) else data
    pe = data["people"][0]
    check("export is schema v2 with new fields", data["version"] == 2 and data.get("appVersion", "").startswith("2.") and all(k in pe for k in ("type", "side", "joined", "ending")))
    v1 = {"app": "family-lifelines", "version": 1, "people": [
        {"id": "a", "name": "Me", "role": "Me", "birth": 1980, "death": None, "colorIdx": 0},
        {"id": "b", "name": "Oma", "role": "Grandma", "birth": 1920, "death": 2001, "colorIdx": 1},
        {"id": "c", "name": "Biscuit", "role": "Pet", "birth": 2010, "death": None, "colorIdx": 2}],
        "settings": {"theme": "pastel", "speed": 1.5, "encoder": "mediarecorder", "captionMode": "end"}}
    imp = ev(f"(() => {{ const st = FL.model.deserialize({json.dumps(v1)}); return st.people.map(p => [p.name, p.ending, p.type, p.side]).concat([[st.settings.theme, st.settings.encoder, st.settings.speed, st.settings.endYear]]); }})()")
    check("v1 JSON imports: passing → star ending, types inferred, settings kept", imp[1][1] == "passed" and imp[0][1] == "present" and imp[2][2] == "pet" and imp[3][0] == "pastel" and imp[3][1] == "webcodecs" and imp[3][2] == 1.5, str(imp))
    pg.goto(URL); pg.wait_for_timeout(700)
    check("state survives reload (localStorage)", ev("FLApp.state.people.length") == 13 and ev("FLApp.state.settings.encoder") == "webcodecs")
    check("no console errors", not errors, "; ".join(errors[:3]))
    b.close()

ok = sum(1 for _, c in results if c)
print(f"\n{ok}/{len(results)} checks passed")
sys.exit(0 if ok == len(results) else 1)
