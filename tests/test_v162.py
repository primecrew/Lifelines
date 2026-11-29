"""v1.6.2 checks: PrimeCrew Software branding (footer, About, page metadata,
JSON publisher field, older files still import, PNG tEXt, ffmpeg metadata).
Saves tests/out/v162-about.png. Needs: server on :8765.
Run: .venv/bin/python tests/test_v162.py"""
import os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
URL = "http://localhost:8765/index.html?sample=full&editor=1"
res = []
def check(n, c, info=""):
    res.append(bool(c)); print(("PASS " if c else "FAIL ") + n + (f"  [{info}]" if info else ""))

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1440, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(900)
    ev = pg.evaluate

    check("version 2.0 (model)", ev("FL.model.VERSION") == "2.0.0")
    foot = pg.inner_text("footer.panel-foot")
    check("footer: Lifelines v2.0 · PrimeCrew Software",
          "Lifelines" in foot and "v2.0" in foot and "PrimeCrew Software" in foot, foot)
    check("footer still mentions nothing leaves the browser", "Nothing leaves your browser" in foot)

    pg.evaluate("document.querySelector('#about').open = true")
    about = pg.inner_text("#about")
    check("About: app name, version, by PrimeCrew Software",
          "Lifelines" in about and "v2.0" in about and "by PrimeCrew Software" in about, about)
    check("About: what it does, privacy line, © 2026 PrimeCrew Software",
          "night sky" in about and "Nothing leaves your browser" in about and "© 2026 PrimeCrew Software" in about, about)

    meta = ev("""({
      title: document.title,
      author: (document.querySelector('meta[name=author]') || {}).content || '',
      publisher: (document.querySelector('meta[name=publisher]') || {}).content || '',
      app: (document.querySelector('meta[name=application-name]') || {}).content || ''
    })""")
    check("page title is Lifelines · PrimeCrew Software", meta["title"] == "Lifelines · PrimeCrew Software", meta["title"])
    check("meta author and publisher are PrimeCrew Software", meta["author"] == "PrimeCrew Software" and meta["publisher"] == "PrimeCrew Software", str(meta))
    check("meta application-name is Lifelines", meta["app"] == "Lifelines", str(meta))

    exp = ev("FL.model.serialize(FLApp.state)")
    check("JSON export: app Lifelines and publisher PrimeCrew Software",
          exp.get("app") == "Lifelines" and exp.get("publisher") == "PrimeCrew Software" and exp.get("appVersion") == "2.0.0",
          str({k: exp.get(k) for k in ("app", "publisher", "appVersion", "version")}))

    # older family-lifelines files (no publisher, app name as before) still import
    old = ev("""(() => {
      const st = FL.model.deserialize({
        app: 'family-lifelines', version: 2, people: [
          { id: 'me', name: 'Pat', role: 'Me', birth: 1980, ending: 'present' },
          { id: 'mom', name: 'Jan', role: 'Mom', birth: 1955, ending: 'present' }
        ], settings: { theme: 'pastel' }
      });
      return [st.people.map(p => p.name), st.settings.theme, st.people.length];
    })()""")
    check("old JSON (app family-lifelines, no publisher) still imports",
          old == [["Pat", "Jan"], "pastel", 2], str(old))

    # publisher / app on the file are ignored (not treated as people or settings)
    ignored = ev("""(() => {
      try {
        const st = FL.model.deserialize({
          app: 'Lifelines', publisher: 'PrimeCrew Software', version: 2,
          people: [{ id: 'me', name: 'Pat', role: 'Me', birth: 1980 }],
          settings: { theme: 'neon' }
        });
        return [st.people[0].name, st.settings.theme, st.settings.publisher, st.publisher];
      } catch (e) { return String(e); }
    })()""")
    check("publisher and app fields are ignored on import",
          ignored == ["Pat", "neon", None, None] or (isinstance(ignored, list) and ignored[0] == "Pat" and ignored[1] == "neon" and ignored[2] is None),
          str(ignored))

    png = ev("""async () => {
      const c = document.createElement('canvas'); c.width = 2; c.height = 2;
      const g = c.getContext('2d'); g.fillStyle = '#112233'; g.fillRect(0, 0, 2, 2);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const tagged = await FL.exporter.withPngText(blob, { Software: FL.exporter.SOFTWARE, Author: FL.exporter.SOFTWARE });
      const buf = new Uint8Array(await tagged.arrayBuffer());
      const s = new TextDecoder('latin1').decode(buf);
      const has = (k) => s.includes(k + '\\0' + FL.exporter.SOFTWARE);
      return { ok: buf[0] === 0x89 && has('Software') && has('Author'), software: FL.exporter.SOFTWARE, len: buf.length };
    }""")
    check("PNG tEXt Software and Author are Lifelines by PrimeCrew Software",
          png.get("ok") is True and png.get("software") == "Lifelines by PrimeCrew Software", str(png))

    cmd = ev("FL.ffmpegcmd.toCommand(FL.ffmpegcmd.buildArgs(FL.ffmpegcmd.DEFAULTS, { fps: 30, frameExt: 'jpg', hasAudio: false }))")
    check("ffmpeg command has comment and encoder metadata",
          "-metadata" in cmd and "comment=" in cmd and "encoder=" in cmd and "Lifelines by PrimeCrew Software" in cmd, cmd)

    # screenshot: About open at the bottom of the panel, plus the footer
    pg.evaluate("""() => {
      FLApp.pause();
      document.querySelectorAll('details.section').forEach((d) => { d.open = false; });
      const a = document.querySelector('#about');
      a.open = true;
      a.scrollIntoView({ block: 'start' });
    }""")
    pg.wait_for_timeout(400)
    a = pg.locator("#about").bounding_box()
    f = pg.locator("footer.panel-foot").bounding_box()
    # include a little of the panel above About
    x = min(a["x"], f["x"]) - 8
    y = a["y"] - 16
    w = max(a["x"] + a["width"], f["x"] + f["width"]) - x + 8
    h = (f["y"] + f["height"]) - y + 10
    shot = os.path.join(OUT, "v162-about.png")
    pg.screenshot(path=shot, clip={"x": max(0, x), "y": max(0, y), "width": w, "height": h})
    check("saved tests/out/v162-about.png", os.path.isfile(shot) and os.path.getsize(shot) > 1000, shot)

    check("no console errors", not errs, "; ".join(errs[:3]))
    b.close()

ok = sum(res)
print(f"\n{ok}/{len(res)} checks passed")
sys.exit(0 if ok == len(res) else 1)
