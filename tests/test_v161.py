"""v1.6.1 checks: a subtler parents' join at a birth (amount slider, old boolean files), drifting lines that
leave the field, and pets in the kinship constellation. Also saves review screenshots tests/out/v161-*.png.
Needs: server on :8765.  Run: .venv/bin/python tests/test_v161.py"""
import base64, json, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", "out"); os.makedirs(OUT, exist_ok=True)
URL = "http://localhost:8765/index.html?sample=full&editor=1"
FAMILY = os.environ.get("FL_FAMILY", os.path.join(ROOT, "tests", "fixtures", "example-family-tests.json"))  # fictional example family
W, H = 1920, 1080
res = []
def check(n, c, info=""): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n + (f"  [{info}]" if info else ""))

JS = r"""
window.V = {
  frame(s, W = 1920, H = 1080, scene) {
    const sc = scene || FLApp.scene, c = document.createElement('canvas'); c.width = W; c.height = H;
    const r = new FL.Renderer(), g = c.getContext('2d');
    for (let i = 6; i >= 0; i--) r.render(g, W, H, sc, Math.max(0, s - i / 30), 10 - i / 30, { pr: 1, playing: i > 0 });
    return { r, c };
  },
  png(c) { return c.toDataURL('image/png'); },
  by: (f, list) => (list || FLApp.scene.people).find(f),
  set(o) { Object.assign(FLApp.state.settings, o); FLApp.commit(); FL.ui.syncSettings(); },
  load(obj) { const n = FL.model.deserialize(obj); FLApp.state.people = n.people; FLApp.state.settings = n.settings; FLApp.state.isSample = false; FLApp.commit(); FL.ui.renderPeople(); FL.ui.syncSettings(); },
  // a drifting line's tip, sampled every `step` story years after the year they left
  driftSeq(id, from, to, step) { const sc = FLApp.scene, out = []; for (let y = from; y <= to + 1e-9; y += step) { const f = V.frame(sc.tl.timeOfYear(y)); const t = f.r.driftTips.get(id);
    const lab = (f.r.labelsDrawn || []).filter(L => L.name === FL.model.displayName(sc.people.find(p => p.id === id)) && L.alpha > 0.02 && L.x > -1 && L.x < 1921);
    out.push({ y, x: t ? t.x : null, a: t ? t.a : null, labels: lab.length }); } return out; },
};
"""

def save(pg, js, name):
    url = pg.evaluate(js); fn = os.path.join(OUT, name)
    open(fn, "wb").write(base64.b64decode(url.split(",")[1])); return fn

shots = []
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1440, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(900)
    pg.evaluate(JS); pg.evaluate("FLApp.pause(); document.querySelectorAll('details').forEach(d => d.open = true)")
    ev = pg.evaluate
    fam = json.load(open(FAMILY))

    check("version 2.0 (model + footer)", ev("FL.model.VERSION") == "2.0.0" and "v2.0" in pg.inner_text("footer.panel-foot"))

    # ---------- old boolean setting import ----------
    imp = ev("""(() => { const D = (v) => FL.model.deserialize({ version: 2, people: [], settings: v === undefined ? {} : { parentsJoin: v } }).settings.parentsJoin;
      const P = (t) => FL.model.parseSettings(t).parentsJoin;
      return [D(true), D(false), D(undefined), D(0.6), D(5), D('x'), P('[family-lifelines]\\nparentsJoin=true'), P('[family-lifelines]\\nparentsJoin=false'), P('[family-lifelines]\\nparentsJoin=0.45'),
        P(JSON.stringify({ settings: { parentsJoin: true } })), P(JSON.stringify({ settings: { parentsJoin: false } })), FL.model.defaultSettings().parentsJoin]; })()""")
    check("old boolean 'Parents’ lines join' loads: true → 0.3, false → 0 (JSON, settings .json, .ini); numbers kept 0..1",
          imp == [0.3, 0, 0.3, 0.6, 1, 0.3, 0.3, 0, 0.45, 0.3, 0, 0.3], str(imp))
    # the example test file (parentsJoin absent) gets the default amount
    ev("(o) => V.load(o)", fam)
    check("test family loads with the default join amount 0.3 and Reduce motion", ev("FLApp.state.settings.parentsJoin") == 0.3 and ev("FLApp.state.settings.reduceMotion") is True)
    off = ev("""(() => { const sc0 = FLApp.scene.births.length; V.set({ parentsJoin: false }); const a = FLApp.scene.births.length; V.set({ parentsJoin: 0 }); const z = FLApp.scene.births.length; V.set({ parentsJoin: 0.3 }); return [sc0, a, z]; })()""")
    check("0 (or an old false) turns the join off", off[0] >= 2 and off[1] == 0 and off[2] == 0, str(off))
    ui = ev("(() => { const e = document.getElementById('set-parentsJoin'); return [e.type, Number(e.value), e.min, e.max]; })()")
    check("'Parents’ lines join' is a 0–1 slider (default 0.3)", ui == ["range", 0.3, "0", "1"], str(ui))
    pg.fill("#set-parentsJoin", "0"); pg.dispatch_event("#set-parentsJoin", "input"); pg.dispatch_event("#set-parentsJoin", "change"); pg.wait_for_timeout(100)
    sl = ev("[FLApp.state.settings.parentsJoin, FLApp.scene.births.length]")
    ev("V.set({ parentsJoin: 0.3 })")
    check("moving the slider to 0 stores 0 and removes the join", sl == [0, 0], str(sl))

    # ---------- parents' lines join: subtler ----------
    j = ev("""(() => { const sc = FLApp.scene, me = sc.me, mom = V.by(p => p.role === 'Mom'), dad = V.by(p => p.role === 'Dad'), B = me.birth;
      const geo = (J) => { V.set({ parentsJoin: J }); const G = V.frame(FLApp.scene.tl.timeOfYear(B + 1)).r.geom; const bi = G.births.find(x => x.id === me.id);
        return { sep: Math.abs(G.xAt(mom.id, B) - G.xAt(dad.id, B)), lane: Math.abs(G.colX(mom.id) - G.colX(dad.id)), sepBefore: Math.abs(G.xAt(mom.id, B - 15) - G.xAt(dad.id, B - 15)),
          child: G.xAt(me.id, B), mean: (G.xAt(mom.id, B) + G.xAt(dad.id, B)) / 2, before: bi && bi.before, after: bi && bi.after }; };
      const now = geo(0.3), old = geo(1); V.set({ parentsJoin: 0.3 }); return { now, old }; })()""")
    n, o = j["now"], j["old"]
    check("Me's birth: Mom and Dad stay clearly apart (≥ 60% of their lane gap)", n["sep"] >= 0.6 * n["lane"], f"sep {n['sep']:.0f}px of lane gap {n['lane']:.0f}px")
    check("…but they do lean in a little", n["sep"] < n["sepBefore"] - 0.1 * n["lane"], f"{n['sepBefore']:.0f} → {n['sep']:.0f}")
    check("join is much lower than before (1.6 fused them at the birth)", o["sep"] < 1 and n["sep"] > 50 * max(o["sep"], 0.01) or n["sep"] - o["sep"] > 0.5 * n["lane"], f"1.6-like {o['sep']:.1f}px vs now {n['sep']:.0f}px")
    check("Me's line starts at the parents' mean x at birth", abs(n["child"] - n["mean"]) < 0.5, f"{n['child']:.1f} vs {n['mean']:.1f}")
    check("shorter lead time than a full join", n["before"] < o["before"], f"{n['before']:.1f} vs {o['before']:.1f} years")
    ch = ev("""(() => { const sc = FLApp.scene, a = V.by(p => p.name === 'Ivy'), bi = sc.births.find(x => x.id === a.id); const G = V.frame(sc.tl.timeOfYear(a.birth + 1)).r.geom;
      return [Math.abs(G.xAt(a.id, a.birth) - (G.xAt(bi.a, a.birth) + G.xAt(bi.b, a.birth)) / 2), Math.abs(G.xAt(bi.a, a.birth) - G.xAt(bi.b, a.birth)), Math.abs(G.colX(bi.a) - G.colX(bi.b))]; })()""")
    check("Ivy (daughter) also starts between Me and Husband, who stay apart", ch[0] < 0.5 and ch[1] >= 0.6 * ch[2], str(ch))
    shots.append(save(pg, "V.png(V.frame(FLApp.scene.tl.timeOfYear(1968.6)).c)", "v161-me-birth.png"))
    shots.append(save(pg, "V.png(V.frame(FLApp.scene.tl.timeOfYear(1966.5)).c)", "v161-me-birth-before.png"))
    shots.append(save(pg, "V.png(V.frame(FLApp.scene.tl.timeOfYear(1970.8)).c)", "v161-me-birth-after.png"))
    shots.append(save(pg, "V.png(V.frame(FLApp.scene.tl.timeOfYear(1993.6)).c)", "v161-daughter-birth.png"))

    # ---------- drifting apart: leaving the field ----------
    def drift_checks(label, pid, L):
        seq = ev(f"V.driftSeq('{pid}', {L} + 0.25, {L} + 4, 0.25)")
        out = ev(f"(FLApp.scene.layout.get('{pid}') || {{}}).outward || 1")
        xs = [s["x"] for s in seq if s["x"] is not None and s["a"] > 0]  # while it is still visible
        mono = all((xs[i + 1] - xs[i]) * out > 0 for i in range(len(xs) - 1))
        exits = [s["y"] - L for s in seq if s["x"] is not None and (s["x"] < 0 or s["x"] > W)]
        gone = [s["y"] - L for s in seq if s["a"] is not None and s["a"] <= 1e-6]
        check(f"{label}: tip moves outward ({'right' if out > 0 else 'left'}) monotonically", mono and len(xs) >= 10, " ".join(f"{x:.0f}" for x in xs[::2]))
        check(f"{label}: leaves the frame and fades to 0 within 4 years", exits and exits[0] <= 4 and gone and gone[0] <= 4, f"past the edge after {exits[0] if exits else None} y, alpha 0 after {gone[0] if gone else None} y")
        check(f"{label}: its name leaves with it (no label left behind)", seq[-1]["labels"] == 0 and all(s["labels"] == 0 for s in seq if s["y"] - L >= 3.5), str([s["labels"] for s in seq]))
        return seq
    brother = ev("V.by(p => p.name === 'Owen').id")
    drift_checks("drifted brother (Owen, 2009)", brother, 2009)
    husband = ev("V.by(p => p.role === 'Husband' && !p.name).id")
    drift_checks("drifted partner (Husband, 1999)", husband, 1999)
    for i, y in enumerate([2008.8, 2009.5, 2010.3, 2011.0, 2011.7, 2012.4]):
        shots.append(save(pg, f"V.png(V.frame(FLApp.scene.tl.timeOfYear({y})).c)", f"v161-drift-brother-{i}.png"))

    # a test copy with one more friend, who drifted apart
    fam2 = json.loads(json.dumps(fam))
    fam2["people"].append({"id": "pfriendrosa", "name": "Rosa", "role": "Best friend", "type": "friend", "side": "auto", "joined": 1985, "ending": "drifted", "left": 1998, "colorIdx": 11})
    ev("(o) => V.load(o)", fam2)
    drift_checks("drifted friend (Rosa, test copy, 1998)", "pfriendrosa", 1998)
    for i, y in enumerate([1997.8, 1998.6, 1999.4, 2000.2, 2001.0, 2001.8]):
        shots.append(save(pg, f"V.png(V.frame(FLApp.scene.tl.timeOfYear({y})).c)", f"v161-drift-friend-{i}.png"))
    rc = ev("""(() => { const sc = FLApp.scene, P = sc.people.find(p => p.name === 'Rosa'); P.ending = 'reconnected'; P.back = 2008; FLApp.commit();
      const sc2 = FLApp.scene, a = V.frame(sc2.tl.timeOfYear(2005)).r.driftTips.get(P.id), f = V.frame(sc2.tl.timeOfYear(2013)), lab = f.r.labelsDrawn.filter(L => L.name === 'Rosa');
      const r = [a && a.a, lab.length && lab[0].alpha > 0.5]; P.ending = 'drifted'; P.back = null; FLApp.commit(); return r; })()""")
    check("reconnected: gone while apart, back in the sky after 'back' year", rc[0] == 0 and rc[1], str(rc))

    # ---------- pets in the constellation ----------
    ev("(o) => V.load(o)", fam)
    k = ev("""(() => { const sc = FLApp.scene, pepper = V.by(p => p.name === 'Pepper'), me = sc.me, kin = FL.kin.build(sc.people);
      const f = V.frame(sc.tl.holdEnd - 0.2), e = f.r.kinDrawn.find(x => x.kind === 'pet' && x.a === pepper.id);
      const lab = f.r.labelsDrawn.find(L => L.name === 'Pepper');
      return { kin: kin.pets.map(([a, b]) => [a === pepper.id, b === me.id]), edge: e && { to: e.b === me.id, alpha: e.alpha, stars: e.stars }, label: lab && { kind: lab.kind, alpha: lab.alpha }, png: V.png(f.c) }; })()""")
    check("kin API: Pepper's owner is Me (no 'via' set)", k["kin"] == [[True, True]], str(k["kin"]))
    check("closing: Pepper is a star with a dashed kinship line to Me", k["edge"] and k["edge"]["to"] and k["edge"]["stars"] >= 1 and k["edge"]["alpha"] > 0.1, str(k["edge"]))
    check("…and a star label like the others", k["label"] and k["label"]["kind"] == "star" and k["label"]["alpha"] > 0.5, str(k["label"]))
    fn = os.path.join(OUT, "v161-closing-pet.png"); open(fn, "wb").write(base64.b64decode(k["png"].split(",")[1])); shots.append(fn)
    via = ev("""(() => { const P = FLApp.scene.people, pepper = P.find(p => p.name === 'Pepper'), nora = P.find(p => p.name === 'Nora');
      const a = FL.kin.build(P.map(p => p === pepper ? Object.assign({}, p, { via: nora.id }) : p)).pets[0][1] === nora.id;
      const b = FL.kin.build(P.map(p => p === pepper ? Object.assign({}, p, { via: 'nobody' }) : p)).pets[0][1] === FLApp.scene.me.id; return [a, b]; })()""")
    check("a pet's 'via' person is its owner when set (else Me)", via == [True, True], str(via))
    lv = ev("""(() => { const pets = FLApp.state.people; pets.push(FL.model.makePerson({ id: 'pbiscuit', name: 'Biscuit', role: 'Pet', type: 'pet', birth: 2019, colorIdx: 12 })); FLApp.commit();
      const sc = FLApp.scene, f = V.frame(sc.tl.holdEnd - 0.2), e = f.r.kinDrawn.find(x => x.a === 'pbiscuit'), early = V.frame(sc.tl.timeOfYear(2022)).r.kinDrawn.find(x => x.a === 'pbiscuit');
      FLApp.state.people = pets.filter(p => p.id !== 'pbiscuit'); FLApp.commit(); return [e && e.b === sc.me.id && e.alpha > 0.05, !early]; })()""")
    check("a living pet joins the closing constellation (line to Me), not before", lv == [True, True], str(lv))

    # ---------- Whose story keeps pets as pets ----------
    ws = ev("""(() => { const mom = V.by(p => p.role === 'Mom'); const orig = V.by(p => p.name === 'Pepper'), frac0 = FLApp.scene.layout.get(orig.id) && FLApp.scene.layout.get(orig.id).side;
      V.set({ storyOf: mom.id }); const sc = FLApp.scene, pepper = sc.people.find(p => p.name === 'Pepper');
      const f = V.frame(sc.tl.holdEnd - 0.2), e = f.r.kinDrawn.find(x => x.kind === 'pet');
      const opts = [...document.querySelectorAll('#set-storyOf option')].map(o => o.textContent);
      const r = { center: sc.me.id === mom.id, type: pepper.type, role: pepper.role, side: pepper.side, lane: !!sc.layout.get(pepper.id), edge: !!e, listed: opts.some(o => /Pepper/.test(o)) };
      V.set({ storyOf: null }); return r; })()""")
    check("Whose story (Mom): Pepper stays a pet in its own lane and keeps its kinship line", ws["center"] and ws["type"] == "pet" and ws["role"] == "Pet" and ws["side"] == "dad" and ws["lane"] and ws["edge"] and not ws["listed"], str(ws))
    check("no console errors", not errs, "; ".join(errs[:3]))
    b.close()
print("screenshots:\n  " + "\n  ".join(shots))
print(f"{sum(res)}/{len(res)} checks passed"); sys.exit(0 if all(res) else 1)
