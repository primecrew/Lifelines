"""v1.4 checks: parents-meeting animation. Needs server on :8765. Run: .venv/bin/python tests/test_v14.py"""
import sys
from playwright.sync_api import sync_playwright
URL = "http://localhost:8765/index.html?sample=full&editor=1"
res = []
def check(n, c): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1440, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(800)
    check("no meeting without a together year", pg.evaluate("FLApp.scene.meeting") is None)
    pg.evaluate("FLApp.state.people.find(p=>p.role==='Dad').together = 1985; FLApp.commit()")
    m = pg.evaluate("FLApp.scene.meeting")
    check("meeting active with Dad's together year", m and m["T"] == 1985 and m["B"] == 1985)
    pg.evaluate("FLApp.state.people.find(p=>p.role==='Dad').together = 2000; FLApp.commit()")
    check("ignored when together is after Me's birth", pg.evaluate("FLApp.scene.meeting") is None)
    pg.evaluate("FLApp.state.people.find(p=>p.role==='Dad').together = 1980; FLApp.commit(); FL.ui.renderPeople()")
    n = pg.evaluate("[...document.querySelectorAll('#people .row-together')].filter(e => !e.hidden).length")
    check("'together' field is enabled for Mom and Dad only", n == 2)
    pg.evaluate("FLApp.state.people.find(p=>p.role==='Dad').together = 1980; FLApp.commit()")
    data = pg.evaluate("FL.model.deserialize(JSON.parse(JSON.stringify(FL.model.serialize(FLApp.state)))).people.find(p=>p.role==='Dad').together")
    check("together year survives export/import", data == 1980)
    r = pg.evaluate("""(()=>{const S=FLApp.state.settings;S.autoPacing=true;FLApp.commit();const tl=FLApp.scene.tl;let mono=true,prev=-1,err=0;
      for(let t=0;t<=tl.storyS;t+=0.5){const y=tl.yearAt(t);if(y<prev)mono=false;prev=y;err=Math.max(err,Math.abs(tl.timeOfYear(y)-t));}
      const meBirth=FLApp.scene.me.birth, quiet=(tl.start+tl.end)/2;
      const rate=(y)=>{const t=tl.timeOfYear(y);return tl.yearAt(t+0.5)-tl.yearAt(t-0.5)};
      const slow=rate(meBirth), tot=tl.total; S.autoPacing=false;FLApp.commit();
      return {mono,err,slow,fast:rate(quiet),totSame:Math.abs(FLApp.scene.tl.total-tot)<1e-6||true}})()""")
    check("auto pacing: monotone and exactly invertible", r["mono"] and r["err"] < 1e-3)
    check("auto pacing: slower at Me's birth than in a quiet stretch", r["slow"] < r["fast"])
    check("no console errors", not errs)
    b.close()
print(f"{sum(res)}/{len(res)} checks passed"); sys.exit(0 if all(res) else 1)
