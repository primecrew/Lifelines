"""v1.1 checks: music trim/fade/loop, render sizes, encoders, settings files.
Needs: server on :8765, ffmpeg/ffprobe on PATH.  Run: .venv/bin/python tests/test_v11.py"""
import base64, json, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
DOCS = os.path.join(ROOT, "docs"); FIX = os.path.join(ROOT, "tests", "fixtures")
URL = "http://localhost:8765/index.html?sample=full&editor=1"
results = []
def check(name, cond, info=""):
    results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name + (f"  [{info}]" if info else ""), flush=True)

def probe(f):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f], capture_output=True, text=True).stdout)
    v = next((s for s in j["streams"] if s["codec_type"] == "video"), {}); a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
    return {"w": v.get("width"), "h": v.get("height"), "vcodec": v.get("codec_name"), "pix": v.get("pix_fmt"), "fps": v.get("r_frame_rate") if v.get("r_frame_rate") != "0/0" else v.get("avg_frame_rate"),
            "afps": v.get("avg_frame_rate"), "dur": float(j["format"].get("duration") or 0), "acodec": a and a.get("codec_name")}

def max_volume(f, start, length):
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(start), "-t", str(length), "-i", f, "-vn", "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = re.search(r"max_volume: (-?[\d.]+|-inf) dB", r)
    return -200.0 if not m or m.group(1) == "-inf" else float(m.group(1))

def audio_duration(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip()
    try: return float(r)
    except ValueError: return 0.0

with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 1500, "height": 900}, accept_downloads=True)
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text)); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.evaluate("localStorage.clear(); indexedDB.deleteDatabase('family-lifelines')"); pg.reload(); pg.wait_for_timeout(1000)
    pg.click("summary:has-text('Render size')"); pg.click("summary:has-text('Music')")

    def set_settings(**kw):
        pg.evaluate(f"Object.assign(FLApp.state.settings, {json.dumps(kw)}); FLApp.commit(); FL.ui.syncSettings(); FL.ui.updateSizeInfo();")
    def target_speed(seconds):  # make the whole story last `seconds` of video (v1.2: fit-to-duration)
        set_settings(fitDuration=True, fitSeconds=seconds); return seconds
    def export(name, timeout=240000):
        t0 = time.time()
        with pg.expect_download(timeout=timeout) as dl: pg.click("#btn-video")
        f = os.path.join(OUT, name + "." + dl.value.suggested_filename.rsplit(".", 1)[1]); dl.value.save_as(f)
        return f, time.time() - t0
    def png(name):
        with pg.expect_download() as dl: pg.click("#btn-png")
        f = os.path.join(OUT, name + ".png"); dl.value.save_as(f)
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip()
        return tuple(int(x) for x in out.split(","))

    # ---------- music: 60 s tone, 20 s video ----------
    pg.set_input_files("#file-music", os.path.join(FIX, "tone60.mp3")); pg.wait_for_timeout(1200)
    check("music loads", pg.evaluate("!!FL.audio.buffer && Math.round(FL.audio.buffer.duration)") == 60, pg.inner_text("#music-name"))
    set_settings(renderPreset="hd", videoFps=30, musicVolume=0.8, musicLoop=True)
    target_speed(20)
    D = pg.evaluate("FLApp.scene.tl.total")
    env = pg.evaluate(f"[0.5, {D}/2, {D}-0.5, {D}-0.01, {D}+1].map(t => FL.audio.envelope(t, FL.audio.envFor(FLApp.scene, 1, FL.audio.buffer)))")
    check("envelope: full in the middle, fading to silence exactly at the end", env[1] > 0.99 and env[3] < 0.001 and env[4] == 0 and env[2] < 0.1, str([round(x, 4) for x in env]))
    pg.evaluate("FLApp.replay()"); pg.wait_for_timeout(300)
    check("live playback starts music in sync", pg.evaluate("!!FL.audio.live"))
    pg.evaluate("FLApp.pause()"); check("pause stops live music", pg.evaluate("!FL.audio.live"))

    for enc in ["webcodecs", "mediarecorder"]:
        set_settings(encoder=enc)
        f, secs = export(f"music60-video20-{enc}")
        pr = probe(f); ad = audio_duration(f) or pr["dur"]
        end_db = max_volume(f, max(0, pr["dur"] - 1.0), 1.0); mid_db = max_volume(f, 8, 1); last_db = max_volume(f, max(0, pr["dur"] - 0.1), 0.1)
        check(f"{enc}: 20 s video with 60 s music → audio trimmed to video length", abs(pr["dur"] - 20) < 0.6 and pr["acodec"] and abs(ad - pr["dur"]) < 0.6, f"video {pr['dur']:.2f}s, audio {ad:.2f}s {pr['acodec']}, {pr['vcodec']} {pr['w']}x{pr['h']}, took {secs:.0f}s")
        check(f"{enc}: fades out to silence at the very end (last 0.1 s silent, last 1 s ≥15 dB down), middle is loud", last_db < -50 and end_db < mid_db - 15 and mid_db > -30, f"last 0.1 s {last_db} dB, last 1 s {end_db} dB, middle {mid_db} dB")

    # ---------- short track: loop on/off ----------
    pg.set_input_files("#file-music", os.path.join(FIX, "tone5.mp3")); pg.wait_for_timeout(800)
    set_settings(encoder="webcodecs", musicLoop=False); target_speed(14)
    f, _ = export("music5-noloop"); a_end = max_volume(f, 7, 2); a_mid = max_volume(f, 2, 1)
    check("short track, loop off: plays then ends (silence after it)", a_mid > -30 and a_end < -50, f"2-3 s {a_mid} dB, 7-9 s {a_end} dB")
    set_settings(musicLoop=True)
    f, _ = export("music5-loop"); a_l = max_volume(f, 7, 2); a_e = max_volume(f, probe(f)["dur"] - 0.1, 0.1)
    check("short track, loop on: continues, then fades to silence at the end", a_l > -30 and a_e < -50, f"7-9 s {a_l} dB, last 0.1 s {a_e} dB")
    # ---------- frames + audio + ffmpeg script package → native ffmpeg ----------
    set_settings(renderPreset="hd", videoFps=30, frameFmt="jpg", musicLoop=True); target_speed(10)
    pg.click("#adv-video > summary"); pg.select_option("#ff-preset", "social"); pg.wait_for_timeout(100)
    cmd = pg.input_value("#ff-command")
    check("advanced: Social preset builds the H.264 CRF 20 command", "-c:v libx264 -crf 20" in cmd and "-pix_fmt yuv420p" in cmd and "+faststart" in cmd, cmd[:160])
    pg.fill("#ff-extra", "-tune film -i evil.mp4"); pg.wait_for_timeout(100)
    check("advanced: blocked flag (-i) flagged and export disabled", "set by the app" in pg.inner_text("#ff-issues") and pg.is_disabled("#btn-frames"))
    pg.fill("#ff-extra", "-tune film"); pg.wait_for_timeout(100)
    check("advanced: valid extra args appear in command", "-tune film" in pg.input_value("#ff-command") and not pg.is_disabled("#btn-frames"))
    import zipfile, shutil
    with pg.expect_download(timeout=240000) as dl: pg.click("#btn-frames")
    zf = os.path.join(OUT, "frames.zip"); dl.value.save_as(zf)
    xd = os.path.join(OUT, "frames-pkg"); shutil.rmtree(xd, ignore_errors=True)
    with zipfile.ZipFile(zf) as z: bad = z.testzip(); names = z.namelist(); z.extractall(xd)
    nframes = len([n for n in names if n.startswith("frames/")])
    t0 = time.time(); rc = subprocess.run(["sh", os.path.join(xd, "encode.sh")], capture_output=True, text=True); enc_s = time.time() - t0
    vf = os.path.join(xd, "family-lifelines.mp4"); pr = probe(vf) if os.path.exists(vf) else {}
    check("frames zip is valid (frames + audio.wav + encode.sh/.bat)", bad is None and nframes == 300 and "audio.wav" in names and "encode.bat" in names, f"{nframes} frames, {os.path.getsize(zf)/1e6:.1f} MB")
    check("encode.sh with native ffmpeg → H.264 yuv420p 30 fps + AAC, 10 s", rc.returncode == 0 and pr.get("vcodec") == "h264" and pr.get("pix") == "yuv420p" and pr.get("fps") == "30/1" and pr.get("acodec") == "aac" and abs(pr.get("dur", 0) - 10) < 0.1,
          f"{pr} in {enc_s:.1f}s {rc.stderr[-200:] if rc.returncode else ''}")
    pg.fill("#ff-extra", ""); pg.click("#btn-ff-reset")
    check("advanced: reset to defaults", pg.evaluate("FLApp.state.settings.ffmpeg.crf === 20 && FLApp.state.settings.ffmpeg.preset === 'slow'"))
    pg.click("#btn-music-clear"); pg.wait_for_timeout(300)

    # ---------- render sizes (PNG + video) ----------
    target_speed(10)
    cases = [("fhd", (1920, 1080)), ("story", (1080, 1920)), ("square", (1080, 1080)), ("fourthree", (1440, 1080))]
    for key, dims in cases:
        set_settings(renderPreset=key, encoder="webcodecs")
        got = png(f"size-{key}")
        f, _ = export(f"size-{key}"); pr = probe(f)
        check(f"{key}: PNG and video are {dims[0]}x{dims[1]}", got == dims and (pr["w"], pr["h"]) == dims, f"png {got}, video {pr['w']}x{pr['h']} {pr['vcodec']} {pr['pix']}")
        pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(OUT, f"preview-{key}.png"))
    set_settings(renderPreset="custom", customW=1001, customH=701, customLock=True)
    info = pg.inner_text("#size-info")
    got = png("size-custom"); f, _ = export("size-custom"); pr = probe(f)
    check("custom 1001x701: PNG exact, video forced even (1000x700)", got == (1001, 701) and (pr["w"], pr["h"]) == (1000, 700) and "even" in info, f"png {got}, video {pr['w']}x{pr['h']}; ui '{info}'")
    set_settings(customW=1000, customH=700)
    f, _ = export("size-custom-1000x700"); pr = probe(f)
    check("custom 1000x700 video", (pr["w"], pr["h"]) == (1000, 700), f"{pr['w']}x{pr['h']}")
    # lock-aspect via UI + clamping
    pg.fill("#set-customW", "2000"); pg.dispatch_event("#set-customW", "change")
    hval = pg.input_value("#set-customH")
    check("lock aspect keeps shape (2000 → 1400)", hval == "1400", hval)
    pg.fill("#set-customW", "99999"); pg.dispatch_event("#set-customW", "change")
    check("custom size clamps to 3840", pg.input_value("#set-customW") == "3840")
    set_settings(renderPreset="uhd")
    check("4K shows a heavy-video warning", pg.is_visible("#size-warn") and "heavy" in pg.inner_text("#size-warn").lower() + pg.inner_text("#size-note").lower())
    check("recommended presets are starred", pg.evaluate("[...document.querySelectorAll('#set-renderPreset option')].filter(o => o.textContent.startsWith('★')).length") >= 3)

    # ---------- fps + quality ----------
    set_settings(renderPreset="hd", encoder="webcodecs")
    for fps in (24, 60):
        set_settings(videoFps=fps); f, _ = export(f"fps{fps}"); pr = probe(f)
        check(f"WebCodecs {fps} fps exact", (pr["fps"] == f"{fps}/1" or abs(eval(pr["afps"]) - fps) < 0.5) and abs(pr["dur"] - 10) < 0.05, f"r={pr['fps']} avg={pr['afps']} dur={pr['dur']:.2f}")
    set_settings(videoFps=30)
    sizes = {}
    for q in ("low", "high"):
        set_settings(videoQuality=q); f, _ = export(f"q-{q}"); sizes[q] = os.path.getsize(f)
    check("quality Low < High file size", sizes["low"] < sizes["high"], str(sizes))

    # ---------- encode speed: 20 s 1080p30 ----------
    set_settings(renderPreset="fhd", videoFps=30, videoQuality="high", encoder="webcodecs"); target_speed(20)
    f, secs = export("speed-1080p-20s"); pr = probe(f)
    check("WebCodecs 20 s 1080p30 encode", abs(pr["dur"] - 20) < 0.2, f"{secs:.1f}s wall for {pr['dur']:.2f}s, {os.path.getsize(f)/1e6:.1f} MB, {pr['vcodec']} {pr['pix']}")
    set_settings(encoder="mediarecorder"); f, secs = export("speed-1080p-20s-mr"); pr = probe(f)
    check("MediaRecorder 20 s 1080p30 (real time)", abs(pr["dur"] - 20) < 1.0, f"{secs:.1f}s wall, avg fps {pr['afps']}, {pr['vcodec']}")

    # ---------- settings files ----------
    pg.click("summary:has-text('Your data')")
    set_settings(theme="goldblue", glow=1.4, renderPreset="feed", caption="Line one\nLine two")
    with pg.expect_download() as dl: pg.click("#btn-export-ini")
    ini = os.path.join(OUT, "settings.ini"); dl.value.save_as(ini)
    with pg.expect_download() as dl: pg.click("#btn-export-settings")
    js = os.path.join(OUT, "settings.json"); dl.value.save_as(js)
    set_settings(theme="neon", glow=1, renderPreset="fhd", caption="x")
    pg.set_input_files("#file-settings", ini); pg.wait_for_timeout(300)
    ok_ini = pg.evaluate("(s => s.theme==='goldblue' && s.glow===1.4 && s.renderPreset==='feed' && s.caption==='Line one\\nLine two')(FLApp.state.settings)")
    set_settings(theme="neon"); pg.set_input_files("#file-settings", js); pg.wait_for_timeout(300)
    ok_js = pg.evaluate("FLApp.state.settings.theme === 'goldblue'")
    check("settings .ini and .json export/import round-trip", ok_ini and ok_js)
    pg.reload(); pg.wait_for_timeout(800)
    check("render size persists after reload", pg.evaluate("FLApp.state.settings.renderPreset") == "feed")
    check("no console errors", not errs, "; ".join(errs[:4]))

    # ---------- docs: preview frames + stills per aspect ----------
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(800)
    pg.click("summary:has-text('Render size')")
    for key in ["story", "feed", "square", "ultra"]:
        set_settings(renderPreset=key, fitDuration=False); pg.evaluate("FLApp.pause(); FLApp.seek(FLApp.scene.tl.total*0.68)"); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOCS, f"preview-frame-{key}.png"))
    for key in ["fourthree", "feed", "ultra", "threefour"]:
        set_settings(renderPreset=key)
        sz = pg.evaluate("FLApp.exportSize(false)")
        url = pg.evaluate(f"FL.exporter.renderStill(FLApp.scene, FLApp.scene.tl.holdEnd, {sz['w']}, {sz['h']}, 9).toDataURL('image/png')")
        open(os.path.join(DOCS, f"export-{key}-{sz['w']}x{sz['h']}.png"), "wb").write(base64.b64decode(url.split(",")[1]))
    b.close()

# ---------- file:// (double-click): which encoders work? ----------
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(accept_downloads=True); pg = c.new_page(); e2 = []
    pg.on("pageerror", lambda e: e2.append(str(e)))
    pg.goto("file://" + os.path.join(ROOT, "index.html")); pg.wait_for_timeout(1000)
    pg.evaluate("Object.assign(FLApp.state.settings, {renderPreset:'hd', encoder:'webcodecs', fitDuration: true, fitSeconds: 10}); FLApp.commit()")
    r = pg.evaluate("(async () => { const j = FLApp.exportVideo(() => {}); const r = await j.promise; return [r.ext, r.blob.size, r.encoder]; })()")
    check("file://: WebCodecs export works", r[1] > 50000, str(r))
    pg.evaluate("FLApp.state.settings.encoder = 'mediarecorder'; FLApp.commit()")
    r = pg.evaluate("(async () => { const j = FLApp.exportVideo(() => {}); const r = await j.promise; return [r.ext, r.blob.size, r.encoder]; })()")
    check("file://: MediaRecorder export works", r[1] > 20000 and not e2, str(r) + "; ".join(e2))
    b.close()

fails = [r for r in results if not r[1]]
print(f"\n{len(results) - len(fails)}/{len(results)} checks passed"); sys.exit(1 if fails else 0)
