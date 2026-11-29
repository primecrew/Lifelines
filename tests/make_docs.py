"""Generate docs/ screenshots (v1.2) and a short sample animation (frame-accurate capture → ffmpeg)."""
import base64, os, subprocess, shutil
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs"); FR = "/tmp/fl-frames"
subprocess.run([os.path.join(ROOT, ".venv", "bin", "python"), os.path.join(ROOT, "tests", "shots_v12.py"), DOCS], check=True)
shutil.rmtree(FR, ignore_errors=True); os.makedirs(FR)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto("http://localhost:8765/index.html?editor=1"); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(800)
    # panel: open a drifted + reconnected card, Story and Caption sections
    pg.evaluate("FLApp.pause && FLApp.pause(); FLApp.seek ? FLApp.seek(FLApp.scene.tl.timeOfYear(2016)) : 0")
    pg.evaluate("document.querySelectorAll('#sec-story, #sec-caption').forEach(d => d.open = true)")
    pg.screenshot(path=f"{DOCS}/v12-panel-1440x900.png")
    pg.click("#people > li:nth-child(11) .person-head"); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#people > li:nth-child(11)').scrollIntoView({block: 'start'})")
    pg.screenshot(path=f"{DOCS}/v12-panel-person-card-1440x900.png")
    pg.evaluate("document.querySelector('#sec-caption').scrollIntoView()")
    pg.screenshot(path=f"{DOCS}/v12-panel-caption-1440x900.png")
    # sample video: 720x1280, 30 fps, fit to 24 s, caption after the fade
    pg.evaluate("Object.assign(FLApp.state.settings, {fitDuration: true, fitSeconds: 24, captionMode: 'after', captionHold: 2.5, captionFadeIn: 1, captionFadeOut: 1}); FLApp.commit()")
    pg.evaluate("""window.__cap = (() => { const c = document.createElement('canvas'); c.width = 720; c.height = 1280;
      const ctx = c.getContext('2d'); const r = new FL.Renderer(); const sc = FL.model.buildScene(FLApp.state);
      return { total: sc.tl.total, frame(i) { const t = i / 30; r.render(ctx, 720, 1280, sc, Math.min(sc.tl.total, t), t, { pr: 1, playing: t < sc.tl.total, dt: 1 / 30 }); return c.toDataURL('image/jpeg', 0.9); } }; })()""")
    n = int(round(pg.evaluate("__cap.total") * 30))
    for i in range(n):
        d = pg.evaluate(f"__cap.frame({i})")
        open(f"{FR}/f{i:05d}.jpg", "wb").write(base64.b64decode(d.split(",")[1]))
    b.close()
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "30", "-i", f"{FR}/f%05d.jpg", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart", f"{DOCS}/sample-animation-720x1280.mp4"], check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{DOCS}/sample-animation-720x1280.mp4", "-vf", "setpts=PTS/2,fps=10,scale=270:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", f"{DOCS}/sample-animation.gif"], check=True)
print("frames", n)
