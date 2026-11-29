"""Label-collision stress: many people with long names in 9:16 and 1:1."""
import base64
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1200, "height": 800})
    pg.goto("http://localhost:8765/index.html?editor=1"); pg.wait_for_timeout(800)
    pg.evaluate("""(() => { const M = FL.model; const L = [
      ['Margaret','Grandma',1931,2015],['Harold','Grandpa',1928,2008],['Eleanor','Grandma',1935,2020],['Walter','Grandpa',1930,2016],
      ['Catherine','Mom',1958,null],['Robert','Dad',1955,2019],['Alexander','Me',1985,null],['Sophia','Wife',1987,null],
      ['Benjamin','Brother',1983,null],['Isabella','Daughter',2014,null],['Theodore','Son',2016,null],['Max','Pet',2012,2024]];
      FLApp.state.people = L.map(([name, role, birth, death], i) => M.makePerson({name, role, birth, death, colorIdx: i}));
      FLApp.commit(); })()""")
    for name, frac, w, h in [("stress-vertical-mid", 0.55, 1080, 1920), ("stress-vertical-end", 1.0, 1080, 1920), ("stress-square-end", 1.0, 1080, 1080)]:
        url = pg.evaluate(f"FL.exporter.renderStill(FLApp.scene, {frac}*FLApp.scene.tl.total, {w}, {h}, 5).toDataURL('image/png')")
        open(f"tests/out/{name}.png", "wb").write(base64.b64decode(url.split(",")[1]))
    b.close()
