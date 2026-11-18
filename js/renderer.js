/* renderer.js — draws one frame of the story at time `s` (seconds).
 *
 * Camera model (matches the original piece): the "now" of the story sits at a
 * fixed height and the sky scrolls downward as years pass, so lifelines rise.
 *  • Passed away: the line stops and a star lifts off into the upper sky, where it stays.
 *  • Drifted apart: the line thins and moves steadily sideways, away from Me and out of the frame,
 *    fading as it goes (1.6.1). No star; its name leaves with it.
 *  • Reconnected: after drifting, the line fades back in at its "back in my sky" year.
 *  • Friends and acquaintances get an outer lane and a lighter, dotted glow.
 * At the end the camera pulls back over the whole sky, then fades to the chosen color.
 * The caption can sit over the sky or come after the fade-out.
 * 1.6: a child's line grows out of the point where both parents' lines meet (a Y), lines sway
 * gently around their lane, faint dashed kinship lines join family among the stars, and years
 * after today can be drawn as imagined (dashed, fainter). An optional closing title sits above
 * the caption.
 * 1.6.1: the parents' lean at a birth is partial (an amount, default 0.3), drifting lines leave the field,
 * and pets join the kinship constellation (a dashed line to their owner).
 *
 * One Renderer instance per canvas (it owns particles / shooting stars). */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const { clamp, lerp, easeInOutCubic, easeOutCubic, smoothstep, hashStr, rgba, tint } = FL.util;
  const M = () => FL.model;
  const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
  const SERIF = '"Cormorant Garamond", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
  const CAPTION_FONTS = {
    serif: SERIF, sans: FONT, classic: 'Georgia, "Times New Roman", serif',
    script: '"Segoe Script", "Snell Roundhand", "Brush Script MT", "URW Chancery L", cursive',
    rounded: '"Nunito", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  };
  const WEIGHTS = { light: 300, regular: 400, bold: 600 };
  const STYLES = {
    main: { core: 1, glow: 1, alpha: 1, head: 1, dash: null },
    friend: { core: 0.72, glow: 0.8, alpha: 0.88, head: 0.8, dash: [1.6, 4.2] },
    acquaintance: { core: 0.58, glow: 0.6, alpha: 0.72, head: 0.7, dash: [1.2, 5] },
  };

  // Sway around the lane (× the base wave amplitude): livelier for friends and kids, subtle for family.
  const SWAY = { friend: 0.85, child: 0.75, partner: 0.45, family: 0.28, me: 0.2, pet: 0 };
  function swayClass(p) {
    if (p.role === 'Me') return 'me';
    if (p.type === 'pet') return 'pet';
    if (FL.layout.isFriendLike(p)) return 'friend';
    if (p.type === 'partner') return 'partner';
    const g = Number.isFinite(p._gen) ? p._gen : FL.layout.roleInfo(p.role).gen;
    return g < 0 ? 'child' : 'family';
  }
  /** Sway factor for a person (0 with "Reduce motion", or when the Sway slider is at 0). */
  function swayFactor(p, st) {
    if (st.reduceMotion) return 0;
    const k = clamp(Number(st.sway == null ? 1 : st.sway) || 0, 0, 2);
    return k * SWAY[swayClass(p)];
  }
  // Parents' lines joining at a birth: how long the lean-in, the ease-back and the child's ease-out take
  // (in years) grows with the distance to cover, so far-apart lanes get a long, gentle curve.
  const bendYears = (dPx, pxYear) => { const n = dPx / Math.max(1, pxYear); return { before: clamp(2.5 + 0.6 * n, 3, 12), after: clamp(2 + 0.5 * n, 3, 10) }; };
  const emergeYears = (dPx, pxYear) => clamp(2.5 + 0.6 * dPx / Math.max(1, pxYear), 3.5, 12);
  // Me's line stays steadier than the other parent's: the meeting point sits closer to Me.
  const stiff = (p) => (p && p.role === 'Me' ? 3 : 1);

  class Renderer {
    constructor() {
      this.sky = new FL.Sky();
      this.particles = [];
      this.rings = [];
      this.lastYear = null;
      this.lastReal = null;
    }

    /**
     * @param ctx  2D context already scaled so 1 unit = 1 logical px of (w,h)
     * @param s    time in seconds (0..scene.tl.total)
     * @param realT wall-clock seconds (twinkle, particles)
     * @param o    { pr: pixelRatio, playing: bool }
     */
    render(ctx, w, h, scene, s, realT, o = {}) {
      const st = scene.settings, th = scene.theme, tl = scene.tl;
      const pr = o.pr || 1;
      const dt = this.lastReal == null ? 1 / 60 : clamp(realT - this.lastReal, 0, 0.1);
      this.lastReal = realT;
      const reduce = !!st.reduceMotion;
      const u = Math.max(0.55, Math.min(w, h) / 1000);
      const glow = clamp(st.glow, 0, 2.5);

      const year = tl.yearAt(s);
      const f = tl.finaleAt(s);
      // ---- camera ----
      const zoom = st.finaleZoom ? easeInOutCubic(clamp(f / 0.6)) : 0;
      // 1.6.3: as the camera pulls back for the whole-sky ending, years get very short on screen, so the
      // sideways moves (parents leaning, a child easing out, friends flying in, drift-away traces) would
      // squash into hard horizontal steps. They relax back into each lane while the camera pulls back.
      const relax = 1 - zoom;
      const pxFollow = h / 20;
      const span = Math.max(6, tl.end - tl.start);
      const pxOver = Math.min(pxFollow, (h * 0.44) / span);
      const px = Math.exp(lerp(Math.log(pxFollow), Math.log(pxOver), zoom));
      const headY = lerp(h * 0.5, h * 0.4, zoom);
      const Y = (yr) => headY - (yr - year) * px;
      const bottomYear = year - (h - headY) / px - 1;

      // ---- layout columns (from the tree layout) ----
      const axisX = Math.max(46 * u, w * 0.075);
      const left = (st.showScale ? axisX : 0) + w * 0.06, right = w - w * 0.05;
      const people = scene.people;
      const n = people.length;
      const colX = (p) => { const L = scene.layout.get(p.id); return lerp(left, right, L ? L.frac : 0.5); };
      const kWave = Math.pow(px / pxFollow, 0.8);
      const amp = Math.min(w, h) * 0.011 * (n > 9 ? 0.7 : 1);
      // Parents meeting: Mom/Dad drift toward Me's column when they get together, stay beside each other until
      // Me is born, then ease back out to their own side.
      const mt = scene.meeting;
      // Pets: a new pet starts on Me's line, weaves around it once, then settles into its place right beside Me.
      const petShift = (p) => {
        if (p.type !== 'pet' || !scene.me || scene.me === p) return null;
        const b = FL.model.startOf(p), mb = FL.model.startOf(scene.me);
        if (b == null || mb == null || b < mb) return null;
        const D = colX(p) - colX(scene.me), g = Math.min(w, h) * 0.055, L = 6;
        const side = D >= 0 ? 1 : -1;
        return (yr) => {
          const d = yr - b;
          if (d >= L) return 0;
          const dd = Math.max(0, d), k = smoothstep(0, L, dd);
          const rel = D * k + side * g * 1.1 * Math.sin(2 * Math.PI * dd / L) * Math.sin(Math.PI * dd / L);
          return colX(scene.me) + rel - colX(p);
        };
      };
      // Friends and first loves fly in from the side of the sky and settle into their lane.
      const flyShift = (p) => {
        if (st.friendsFly === false || !FL.layout.isFriendLike(p)) return null;
        const b = FL.model.startOf(p); if (b == null) return null;
        const L = scene.layout.get(p.id), dir = L && L.outward < 0 ? -1 : 1;
        const from = dir < 0 ? -w * 0.08 : w * 1.08, D = from - colX(p), T = 4;
        return (yr) => { const d = yr - b; return d >= T ? 0 : D * (1 - easeOutCubic(clamp(d / T))); };
      };
      const meetShift = (p) => {
        if (flyShift(p)) return flyShift(p);
        if (petShift(p)) return petShift(p);
        if (!mt || !mt.ids.includes(p.id) || !scene.me) return null;
        const sep = Math.min(w, h) * 0.05 * (p.id === mt.momId ? -1 : 1);
        const target = colX(scene.me) + sep - colX(p);
        return (yr) => target * smoothstep(mt.T - 5, mt.T, yr) * (1 - smoothstep(mt.B + 17, mt.B + 27, yr));
      };
      const waveFor = (p) => {
        const shiftF = meetShift(p);
        const hsh = hashStr(p.id);
        const p1 = (hsh % 1000) / 159, p2 = ((hsh >> 10) % 1000) / 159, p3 = ((hsh >> 20) % 1000) / 159;
        const p4 = ((hsh >> 5) % 997) / 151, p5 = ((hsh >> 15) % 991) / 149, sw = amp * 1.4 * swayFactor(p, st);
        // Wave lives in world-years; its frequency relaxes as the camera pulls back.
        // Sway: a slower, deterministic weave around the lane (per person), on top of the original wave.
        return (yr) => {
          const a = (yr - year) * kWave + year;
          let x = (shiftF ? shiftF(yr) * relax : 0) + amp * (0.62 * Math.sin(a * 0.42 + p1) + 0.38 * Math.sin(a * 1.07 + p2)) + (reduce ? 0 : amp * 0.18 * Math.sin(realT * 0.5 + p3));
          if (sw) x += sw * Math.sin(a * 0.23 + p4) * (0.75 + 0.25 * Math.sin(a * 0.61 + p5));
          return x;
        };
      };
      // Parents' lines join: before a birth both parents' lines bend toward each other and meet; the child's
      // line starts at that point and eases out into its own lane while the parents ease back to theirs.
      const byId = new Map(people.map((p) => [p.id, p]));
      const offs = new Map(people.map((p) => [p.id, waveFor(p)]));
      const baseX = (id, yr) => colX(byId.get(id)) + offs.get(id)(yr);
      // 1.6.1: the parents only lean part of the way (the "Parents' lines join" amount, default 0.3), so Mom
      // and Dad stay two clearly separate lines; the child's line starts halfway between them.
      const J = FL.model.joinAmount(st);
      const birthOf = new Map(), bendsOf = new Map();
      if (J > 0) (scene.births || []).forEach((b) => {
        if (!byId.has(b.id) || !byId.has(b.a) || !byId.has(b.b)) return;
        const A = byId.get(b.a), Bp = byId.get(b.b), wa = stiff(A), wb = stiff(Bp);
        const meetCol = (colX(A) + colX(Bp)) / 2;
        const by = bendYears(J * Math.abs(colX(A) - colX(Bp)), pxFollow); // a smaller lean needs less lead time
        birthOf.set(b.id, Object.assign({}, b, { wa, wb, before: by.before, after: by.after, emerge: emergeYears(Math.abs(colX(byId.get(b.id)) - meetCol), pxFollow) }));
        [b.a, b.b].forEach((pid) => { if (!bendsOf.has(pid)) bendsOf.set(pid, []); bendsOf.get(pid).push(birthOf.get(b.id)); });
      });
      const meetAt = new Map();
      const meetX = (b, yr, depth) => (b.wa * emerged(b.a, yr, depth) + b.wb * emerged(b.b, yr, depth)) / (b.wa + b.wb);
      // The child's line starts at the parents' mean x in the birth year (where their leaning lines actually are).
      function emerged(id, yr, depth = 0) {
        const b = birthOf.get(id), bx = baseX(id, yr);
        if (!b || depth > 6 || yr >= b.B + b.emerge) return bx;
        let m = meetAt.get(id);
        if (m == null) { m = (xAtD(b.a, b.B, depth + 1) + xAtD(b.b, b.B, depth + 1)) / 2; meetAt.set(id, m); }
        return bx + (m - bx) * (1 - easeInOutCubic(clamp((yr - b.B) / b.emerge))) * relax;
      }
      // Each parent leans J of the way toward the meeting point (Me's line stays steadier), then eases back.
      function xAtD(id, yr, depth) {
        const x = emerged(id, yr, depth), ev = bendsOf.get(id);
        if (!ev) return x;
        let sk = 0, acc = 0;
        for (const b of ev) {
          const k = yr <= b.B ? smoothstep(b.B - b.before, b.B, yr) : 1 - smoothstep(b.B, b.B + b.after, yr);
          if (k <= 0) continue;
          acc += k * J * (meetX(b, yr, depth) - x); sk += k;
        }
        return sk ? x + (relax * acc) / Math.max(1, sk) : x;
      }
      const xAt = (id, yr) => xAtD(id, yr, 0);
      const pathFor = (p) => { const c = colX(p); return (yr) => xAt(p.id, yr) - c; };
      this.geom = { xAt, join: J, colX: (id) => colX(byId.get(id)), births: [...birthOf.values()], sway: (id) => swayFactor(byId.get(id), st) * amp * 1.4 };

      // Detect jumps (scrubbing) so we don't spray particles across the sky.
      const jumped = this.lastYear == null || Math.abs(year - this.lastYear) > 1.2 || year < this.lastYear - 1e-6;
      if (jumped) { this.particles.length = 0; this.rings.length = 0; }
      const crossed = (yr) => !jumped && !reduce && yr != null && this.lastYear < yr && year >= yr;
      const crossedMe = (yr) => !jumped && yr != null && this.lastYear < yr && year >= yr; // Me's arrival ripple also plays with reduced motion (it is gentle)

      // ---- sky ----
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      this.sky.draw(ctx, w, h, realT, (year - tl.start) * pxFollow, {
        theme: th, themeKey: st.theme, density: clamp(st.starDensity, 0.1, 3), pr, reduceMotion: reduce,
        shootingStars: st.shootingStars, dt: o.playing === false ? dt * 0.6 : dt, u,
      });

      if (!n) { this.drawEmpty(ctx, w, h, th, u, scene.hidden); this.drawEnd(ctx, w, h, { st, th, tl, s, u, f }); ctx.restore(); this.lastYear = year; return; }

      const intro = 0.2 + 0.8 * smoothstep(0, 1.2, s);
      this.fixedRects = [];
      if (st.showScale) {
        const ko = clamp(st.axisOpacity == null ? 1 : st.axisOpacity, 0, 2);
        ctx.save(); ctx.globalAlpha = Math.min(1, ko);
        this.drawAxis(ctx, w, h, { axisX, Y, px, year, headY, scene, u, intro });
        if (ko > 1) { ctx.globalAlpha = ko - 1; this.drawAxis(ctx, w, h, { axisX, Y, px, year, headY, scene, u, intro }); }
        ctx.restore();
      }
      this.drawPresentMarker(ctx, { Y, left, right, h, tl, th, u, year, f });

      // ---- lifelines ----
      const labels = [];
      const stars = [];
      const heads = new Map();
      this.futureChunks = 0;
      this.driftTips = new Map(); // id → { x, a, q } of a drifting line's tip (tests / inspection)
      const env = { w, ctx, Y, px, h, u, glow, headY, intro, bottomYear, year, s, tl, reduce, realT, dt, o, labels, stars, heads, crossed, crossedMe, persist: st.linePersist, relax, driftPx: Math.min(w, h) * 0.07, edgeX: (x0, out) => (out < 0 ? -w * 0.1 - x0 : w * 1.1 - x0), future: st.imaginedFuture ? tl.present : null };
      ctx.globalCompositeOperation = 'lighter';
      people.forEach((p) => this.drawPerson(p, colX(p), pathFor(p), (scene.layout.get(p.id) || {}).outward || 1, FL.colorFor(p, th), env));

      this.drawRings(ctx, Y, u, dt);
      this.drawParticles(ctx, Y, u, dt);

      // ---- stars of those who have passed ----
      const skyTop = h * 0.11, skyBottom = h * Math.min(0.29, headY / h - 0.12);
      const sorted = stars.slice().sort((a, b) => a.p.death - b.p.death);
      const starAt = new Map();
      sorted.forEach((S, k) => {
        const slotY = lerp(skyTop, skyBottom, sorted.length > 1 ? (k % 3) / 2 : 0.5) + ((hashStr(S.p.id) % 100) / 100 - 0.5) * h * 0.02;
        const sx = colX(S.p) + Math.sin(realT * 0.2 + k) * (reduce ? 0 : 1.5 * u);
        const x = lerp(S.ex, sx, S.e), y = lerp(S.ey, slotY, S.e);
        if (S.r < 1) { // tail while rising
          const tg = ctx.createLinearGradient(x, y, S.ex, S.ey);
          tg.addColorStop(0, rgba(S.color, 0.5 * (1 - S.r))); tg.addColorStop(1, rgba(S.color, 0));
          ctx.strokeStyle = tg; ctx.lineWidth = 1.4 * u; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(S.ex, S.ey); ctx.stroke();
        }
        starAt.set(S.p.id, { x, y, color: S.color, e: S.e });
        const pulse = reduce ? 1 : 0.82 + 0.18 * Math.sin(realT * 1.3 + k * 1.7);
        this.drawStar(ctx, x, y, S.color, u * (0.8 + 0.5 * S.e) * S.style.head, glow, pulse * intro * (0.85 + 0.15 * S.style.alpha));
        labels.push({ kind: 'star', x, y: y + 16 * u, anchorY: y, color: S.color, name: M().displayName(S.p), sub: this.subFor(S.p, year, 'star'), alpha: intro * smoothstep(0.35, 0.9, S.r), small: S.style !== STYLES.main });
      });

      this.kinDrawn = [];
      if (st.kinshipLines !== false && scene.kin) this.drawKinship(ctx, scene.kin, starAt, heads, { u, f, intro });

      ctx.globalCompositeOperation = 'source-over';
      if (st.showLabels) this.drawLabels(ctx, labels, { u, st, th, w });
      this.drawEnd(ctx, w, h, { st, th, tl, s, u, f });
      ctx.restore();
      this.lastYear = year;
    }

    styleFor(p) { return p.type === 'acquaintance' ? STYLES.acquaintance : FL.layout.isFriendLike(p) ? STYLES.friend : STYLES.main; }

    /** One person's line(s), head, effects and label. */
    drawPerson(p, x0, wave, out, color, E) {
      const { ctx, Y, year, s, tl, u, glow, intro, bottomYear, labels, stars, crossed, crossedMe, reduce, realT, o, relax = 1 } = E;
      const start = M().startOf(p);
      if (year < start) return;
      const style = this.styleFor(p);
      const end = p.ending;
      const segEnd = end === 'passed' ? p.death : end === 'drifted' || end === 'reconnected' ? p.left : Infinity;
      const tEnd = Number.isFinite(segEnd) ? tl.timeOfYear(segEnd) : Infinity;
      const since = s - tEnd; // seconds since the line's first segment ended
      const ended = year >= segEnd;
      const back = end === 'reconnected' ? (p.back ?? tl.present) : null;
      const startT = tl.timeOfYear(start);
      if (p.role === 'Me' ? crossedMe(start) : crossed(start)) {
        if (p.role === 'Me') for (let i = 0; i < (reduce ? 2 : 3); i++) this.rings.push({ x: x0 + wave(start), yr: start, life: -0.5 * i, color, me: true }); // gentle ripples when "Me" arrives
        else this.rings.push({ x: x0 + wave(start), yr: start, life: 0, color });
      }

      // --- segment A: from joining/birth to the end (or now) ---
      let aAlpha = 1, aWidth = 1;
      if (ended && end === 'passed') aAlpha = lerp(0.9, 0.42, smoothstep(0, 3, since));
      if (ended && (end === 'drifted' || end === 'reconnected')) { const g = smoothstep(0, 3.5, since); aAlpha = lerp(1, 0.17, g); aWidth = lerp(1, 0.55, g); }
      const aTo = Math.min(year, segEnd), aFrom = Math.max(start, bottomYear);
      if (aTo > aFrom) this.drawStroke(this.pts(aFrom, aTo, E, (yr) => x0 + wave(yr), () => aAlpha * intro * style.alpha, () => aWidth), color, style, E);

      // --- drifting apart (1.6.1): the line leaves the field. After the year they left, it moves steadily
      // sideways, away from Me and off the edge of the frame, easing in so it speeds up, and fades as it goes.
      // Its name travels with the tip and leaves with it (nothing lingers behind).
      if (ended && (end === 'drifted' || end === 'reconnected')) {
        const dYears = tl.driftYears;
        let dTo = Math.min(year, segEnd + dYears);
        if (back != null) dTo = Math.min(dTo, back);
        const xs = x0 + wave(segEnd), D = E.edgeX(xs, out) * 1.3; // overshoot so the tip is past the edge before it is fully faded
        const xd = (yr) => { const q = clamp((yr - segEnd) / dYears); return xs + D * q * q; };
        // once it has left, the trace of its way out fades back too, so no streak stays across the sky
        const tailDim = lerp(1, 0.2, smoothstep(0, 2.5, s - tl.timeOfYear(segEnd + dYears)));
        const ad = (yr) => Math.pow(1 - clamp((yr - segEnd) / dYears), 1.4) * intro * style.alpha * tailDim * relax;
        const wd = (yr) => 1 - 0.6 * clamp((yr - segEnd) / dYears);
        if (dTo > Math.max(segEnd, bottomYear)) this.drawStroke(this.pts(Math.max(segEnd, bottomYear), dTo, E, xd, ad, wd), color, style, E);
        const q = clamp((year - segEnd) / dYears);
        const inBack = back != null && year >= back;
        if (q < 1 && !inBack) { // the fading tip and its label leave together
          const tx = xd(year), ty = Y(year), a = Math.pow(1 - q, 0.8);
          this.driftTips.set(p.id, { x: tx, a: a * intro, q });
          this.drawHead(ctx, tx, ty, color, u, glow * 0.7, a * 0.8 * intro, realT, reduce, style.head * (1 - 0.4 * q));
          labels.push({ kind: 'head', free: true, x: tx, y: ty - 17 * u, anchorY: ty, color, name: M().displayName(p), sub: 'drifted apart', alpha: a * intro * (1 - smoothstep(0.6, 0.95, q)), small: style !== STYLES.main });
        } else if (!inBack) this.driftTips.set(p.id, { x: xd(segEnd + dYears), a: 0, q: 1 });
      }

      // --- reconnected: the line fades back in at "back in my sky" ---
      let aliveAt = null; // where the living head is drawn
      if (end === 'reconnected' && year >= back) {
        if (crossed(back)) this.rings.push({ x: x0 + wave(back), yr: back, life: 0, color });
        // coming back: the line sweeps in from the side it left by and settles into its lane
        const Db = E.edgeX(x0, out);
        const xb = (yr) => x0 + wave(yr) + Db * (1 - easeOutCubic(clamp((yr - back) / 3))) * relax;
        const ab = (yr) => smoothstep(0, 2.5, yr - back) * intro * style.alpha;
        const bFrom = Math.max(back, bottomYear);
        if (year > bFrom) this.drawStroke(this.pts(bFrom, year, E, xb, ab, (yr) => lerp(0.6, 1, clamp((yr - back) / 2.5))), color, style, E);
        aliveAt = { x: xb(year), a: 0.3 + 0.7 * smoothstep(0, 1.5, year - back) };
      } else if (!ended) aliveAt = { x: x0 + wave(year), a: 1 };

      if (aliveAt) {
        const hy = Y(year);
        const fresh = smoothstep(startT, startT + 0.6, s);
        this.drawHead(ctx, aliveAt.x, hy, color, u, glow * (0.6 + 0.4 * style.glow), intro * aliveAt.a * (0.4 + 0.6 * fresh) * style.alpha, realT, reduce, style.head);
        if (o.playing !== false && !reduce) this.spawn(aliveAt.x, year, color, u, E.dt * style.alpha);
        labels.push({ kind: 'head', x: aliveAt.x, y: hy - 17 * u, anchorY: hy, color, name: M().displayName(p), sub: this.subFor(p, year, 'alive'), me: p.role === 'Me', alpha: intro * aliveAt.a, small: style !== STYLES.main });
        E.heads.set(p.id, { x: aliveAt.x, y: hy, color, a: intro * aliveAt.a });
      }

      if (ended && end === 'passed') {
        if (crossed(p.death)) this.rings.push({ x: x0 + wave(p.death), yr: p.death, life: 0, color, big: true });
        const ex = x0 + wave(p.death), ey = Y(p.death);
        const r = p.death < tl.start ? 1 : clamp(since / tl.riseS);
        stars.push({ p, color, ex, ey, e: easeOutCubic(r), r, style });
        ctx.fillStyle = rgba(color, 0.35 * aAlpha * intro); // faint ember where the line ends
        ctx.beginPath(); ctx.arc(ex, ey, 1.8 * u, 0, Math.PI * 2); ctx.fill();
      }
    }

    /** Sample a path: x(yr), alpha(yr), width(yr) → points (top first). */
    pts(from, to, E, xf, af, wf) {
      const step = Math.max(0.08, 2.5 / E.px);
      const out = [];
      for (let yr = to; yr > from; yr -= step) out.push({ x: xf(yr), y: E.Y(yr), a: af(yr), w: wf(yr), yr });
      out.push({ x: xf(from), y: E.Y(from), a: af(from), w: wf(from), yr: from });
      return out;
    }

    /** Layered glow strokes in short chunks so alpha/width can vary along the line
     *  (bottom fade, drift thinning, fade-in) without shadowBlur. */
    drawStroke(pts, color, style, E) {
      if (pts.length < 2) return;
      const { ctx, u, glow, h, headY } = E;
      const yTop = pts[0].y;
      const per = clamp(E.persist || 0, 0, 1); // 0 = original fade, 1 = lines stay bright to the bottom edge
      const yF = Math.max(yTop, headY + (0.45 + 0.45 * per) * (h - headY));
      const yEnd = h + per * 0.6 * (h - headY);
      const bottom = (y) => (y <= yF ? 1 : clamp(1 - (y - yF) / Math.max(1, yEnd - yF)));
      const white = (y) => clamp(1 - (y - yTop) / Math.max(1, (0.6 + 1.2 * per) * (h - yTop)));
      const passes = [
        [11 * u * glow * style.glow, 0.045 * glow * style.glow, true, false],
        [5 * u * glow * style.glow, 0.12 * glow * style.glow, true, false],
        [2.3 * u * style.core, 0.9, false, false],
        [0.9 * u * style.core, 0.6, false, true],
      ];
      ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
      const K = 4;
      for (const [lw, pa, isGlow, isWhite] of passes) {
        if (lw <= 0 || pa <= 0) continue;
        const baseDash = isGlow && style.dash ? style.dash.map((d) => d * u * 2.2) : [];
        const futDash = [5 * u, 6 * u];
        let dist = 0, dashNow = null;
        for (let i = 0; i < pts.length - 1; i += K) {
          const seg = pts.slice(i, Math.min(pts.length, i + K + 1));
          const mid = seg[seg.length >> 1];
          // Imagined years (after today): dashed and fainter.
          const fut = E.future != null && mid.yr > E.future;
          const dash = fut ? futDash : baseDash;
          if (dash !== dashNow) { ctx.setLineDash(dash); dashNow = dash; }
          if (fut && isWhite) this.futureChunks++;
          const a = pa * mid.a * bottom(mid.y) * (isWhite ? white(mid.y) : 1) * (fut ? 0.5 : 1);
          let len = 0;
          for (let j = 1; j < seg.length; j++) len += Math.hypot(seg[j].x - seg[j - 1].x, seg[j].y - seg[j - 1].y);
          if (a > 0.003) {
            ctx.lineDashOffset = -dist;
            ctx.strokeStyle = isWhite ? `rgba(255,255,255,${a})` : rgba(color, a);
            ctx.lineWidth = lw * mid.w;
            ctx.beginPath(); ctx.moveTo(seg[0].x, seg[0].y);
            for (let j = 1; j < seg.length; j++) ctx.lineTo(seg[j].x, seg[j].y);
            ctx.stroke();
          }
          dist += len;
        }
      }
      ctx.setLineDash([]);
    }

    subFor(p, year, kind) {
      const role = M().shortRole(p);
      const named = (p.name || '').trim() && (p.name || '').trim() !== role && !(p.role === 'Me' && p._origRole);
      const bits = [];
      if (named) bits.push(role);
      if (kind === 'star') bits.push(`${Number.isInteger(p.birth) ? p.birth : p.joined} – ${p.death}`);
      else if (Number.isInteger(p.birth)) { const age = Math.floor(year - p.birth); bits.push(age <= 0 ? 'newborn' : `${age}`); }
      else if (Number.isInteger(p.joined)) bits.push(`since ${p.joined}`);
      return bits.join(' · ');
    }

    /** Faint dashed kinship lines: children to both parents, partners to each other. Between stars as they
     *  settle; at the end (the closing constellation) also from stars to the living who are family. */
    drawKinship(ctx, kin, starAt, heads, { u, f, intro }) {
      const edges = [];
      kin.parents.forEach((ids, c) => ids.forEach((pid) => edges.push([c, pid, 'parent'])));
      kin.partners.forEach(([a, b]) => edges.push([a, b, 'partner']));
      (kin.pets || []).forEach(([pet, owner]) => edges.push([pet, owner, 'pet'])); // pets are family too
      ctx.save();
      ctx.setLineDash([2.5 * u, 6 * u]); ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(0.8, 1.1 * u);
      for (const [ia, ib, kind] of edges) {
        const A = starAt.get(ia), B = starAt.get(ib);
        if (!A && !B && kind !== 'pet') continue;
        const P = A || heads.get(ia), Q = B || heads.get(ib);
        if (!P || !Q) continue;
        const settled = (S) => smoothstep(0.55, 1, S.e);
        let a;
        if (A && B) a = 0.3 * Math.min(settled(A), settled(B));
        else if (!A && !B) a = 0.22 * smoothstep(0.05, 0.5, f) * Math.min(1, P.a, Q.a); // a living pet joins the closing constellation
        else a = 0.26 * settled(A || B) * smoothstep(0.05, 0.5, f) * Math.min(1, (A ? Q : P).a);
        a *= intro * (1 + 0.5 * f);
        if (a < 0.01) continue;
        const g = ctx.createLinearGradient(P.x, P.y, Q.x, Q.y);
        g.addColorStop(0, rgba(tint(P.color, 0.3), a)); g.addColorStop(1, rgba(tint(Q.color, 0.3), a));
        ctx.strokeStyle = g;
        ctx.beginPath(); ctx.moveTo(P.x, P.y); ctx.lineTo(Q.x, Q.y); ctx.stroke();
        this.kinDrawn.push({ a: ia, b: ib, kind, alpha: a, stars: (A ? 1 : 0) + (B ? 1 : 0) });
      }
      ctx.restore();
    }

    drawHead(ctx, x, y, color, u, glow, a, t, reduce, k = 1) {
      const pulse = reduce ? 1 : 0.9 + 0.1 * Math.sin(t * 2.2 + x);
      const R = 15 * u * (0.6 + 0.4 * glow) * pulse * k;
      const g = ctx.createRadialGradient(x, y, 0, x, y, R);
      g.addColorStop(0, rgba(tint(color, 0.4), 0.75 * a)); g.addColorStop(0.35, rgba(color, 0.32 * a)); g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.95 * a})`;
      ctx.beginPath(); ctx.arc(x, y, 3.1 * u * (0.6 + 0.4 * k), 0, Math.PI * 2); ctx.fill();
    }

    drawStar(ctx, x, y, color, u, glow, a) {
      const R = 26 * u * (0.6 + 0.4 * glow);
      const g = ctx.createRadialGradient(x, y, 0, x, y, R);
      g.addColorStop(0, rgba(tint(color, 0.6), 0.9 * a)); g.addColorStop(0.18, rgba(color, 0.45 * a)); g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      // delicate four-point spikes
      const L = 17 * u * a;
      ctx.lineWidth = 1 * u;
      [[1, 0], [0, 1]].forEach(([dx, dy]) => {
        const sg = ctx.createLinearGradient(x - dx * L, y - dy * L, x + dx * L, y + dy * L);
        sg.addColorStop(0, rgba(color, 0)); sg.addColorStop(0.5, `rgba(255,255,255,${0.8 * a})`); sg.addColorStop(1, rgba(color, 0));
        ctx.strokeStyle = sg; ctx.beginPath(); ctx.moveTo(x - dx * L, y - dy * L); ctx.lineTo(x + dx * L, y + dy * L); ctx.stroke();
      });
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.arc(x, y, 2.6 * u, 0, Math.PI * 2); ctx.fill();
    }

    spawn(x, year, color, u, dt) {
      const count = Math.random() < dt * 16 ? 1 : 0;
      for (let k = 0; k < count; k++) {
        this.particles.push({ x: x + (Math.random() - 0.5) * 3 * u, yr: year, ox: 0, oy: 0, vx: (Math.random() - 0.5) * 14 * u, vy: (Math.random() - 0.3) * 8 * u, life: 0, max: 1 + Math.random() * 1.2, size: (0.5 + Math.random()) * 1.3 * u, color });
      }
      if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
    }

    drawParticles(ctx, Y, u, dt) {
      this.particles = this.particles.filter((p) => (p.life += dt) < p.max);
      for (const p of this.particles) {
        p.ox += p.vx * dt; p.oy += p.vy * dt;
        const a = Math.sin(Math.PI * (p.life / p.max)) * 0.8;
        ctx.fillStyle = rgba(tint(p.color, 0.5), a);
        const x = p.x + p.ox, y = Y(p.yr) + p.oy;
        ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
      }
    }

    drawRings(ctx, Y, u, dt) {
      this.rings = this.rings.filter((r) => (r.life += dt) < (r.me ? 3 : 1.6));
      for (const r of this.rings) {
        if (r.life < 0) continue;
        const dur = r.me ? 3 : 1.6, p = r.life / dur;
        const rad = (r.me ? 95 : r.big ? 34 : 22) * u * easeOutCubic(p);
        ctx.strokeStyle = rgba(r.color, (r.me ? 0.5 : 0.55) * (1 - p));
        ctx.lineWidth = (r.me ? 1.6 : 1.2) * u * (r.me ? 1 - 0.5 * p : 1);
        ctx.beginPath(); ctx.arc(r.x, Y(r.yr), rad, 0, Math.PI * 2); ctx.stroke();
      }
    }

    drawAxis(ctx, w, h, { axisX, Y, px, year, headY, scene, u, intro }) {
      const st = scene.settings, th = scene.theme, me = scene.me;
      const mode = me ? st.scaleMode : 'year';
      ctx.save();
      const ag = ctx.createLinearGradient(0, 0, 0, h);
      ag.addColorStop(0, rgba(th.axis, 0)); ag.addColorStop(0.15, rgba(th.axis, 0.28)); ag.addColorStop(0.85, rgba(th.axis, 0.28)); ag.addColorStop(1, rgba(th.axis, 0));
      ctx.fillStyle = ag; ctx.fillRect(axisX, 0, Math.max(1, u), h);
      const steps = [1, 2, 5, 10, 20, 25, 50];
      const stepYrs = steps.find((s) => s * px >= 200 * u) || 50;
      const base = mode === 'year' ? 0 : me.birth;
      const top = year + headY / px, bottom = year - (h - headY) / px;
      const fs = 13 * u;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let k = Math.ceil((bottom - base) / stepYrs); base + k * stepYrs <= top; k++) {
        const yr = base + k * stepYrs, y = Y(yr);
        const edge = Math.min(smoothstep(0, h * 0.12, y), smoothstep(h, h * 0.85, y));
        const a = 0.6 * edge * intro;
        ctx.fillStyle = rgba(th.axis, a);
        ctx.fillRect(axisX - 4 * u, y - 0.5 * u, 9 * u, Math.max(1, u));
        ctx.font = `400 ${fs}px ${FONT}`;
        if (mode === 'year') ctx.fillText(String(yr), axisX - 9 * u, y);
        else if (mode === 'age') ctx.fillText(String(yr - me.birth), axisX - 9 * u, y);
        else {
          ctx.fillText(String(yr - me.birth), axisX - 9 * u, y - fs * 0.45);
          ctx.font = `400 ${fs * 0.72}px ${FONT}`; ctx.fillStyle = rgba(th.axis, a * 0.7);
          ctx.fillText(String(yr), axisX - 9 * u, y + fs * 0.6);
        }
      }
      // "now" marker on the axis + quiet readout
      ctx.fillStyle = rgba(th.accent, 0.95 * intro);
      ctx.beginPath(); ctx.arc(axisX, headY, 3 * u, 0, Math.PI * 2); ctx.fill();
      const hg = ctx.createRadialGradient(axisX, headY, 0, axisX, headY, 11 * u);
      hg.addColorStop(0, rgba(th.accent, 0.35 * intro)); hg.addColorStop(1, rgba(th.accent, 0));
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(axisX, headY, 11 * u, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'left'; ctx.font = `500 ${fs * 0.85}px ${FONT}`; ctx.fillStyle = rgba(th.accent, 0.8 * intro);
      ctx.fillText(String(Math.floor(year)), axisX + 9 * u, headY);
      ctx.restore();
    }

    drawPresentMarker(ctx, { Y, left, right, h, tl, th, u, year, f }) {
      const y = Y(tl.present);
      if (y < -10 || y > h + 10) return;
      const near = year >= tl.present - 0.01;
      const a = (near ? 0.22 : 0.14) * (1 - 0.6 * f);
      ctx.save();
      ctx.setLineDash([3 * u, 7 * u]);
      ctx.strokeStyle = rgba(th.axis, a); ctx.lineWidth = Math.max(1, u);
      ctx.beginPath(); ctx.moveTo(left - 20 * u, y); ctx.lineTo(right + 20 * u, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `500 ${11 * u}px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = rgba(th.axis, a * 2.6);
      const txt = `today · ${tl.present}`, tw = ctx.measureText(txt).width;
      ctx.fillText(txt, right + 20 * u, y - 5 * u);
      // reserve this spot so star labels steer around it
      this.fixedRects.push({ x0: right + 20 * u - tw - 3 * u, x1: right + 20 * u + 3 * u, y0: y - 5 * u - 13 * u, y1: y - 2 * u });
      ctx.restore();
    }

    /** Labels with simple collision avoidance: head labels stack upward,
     *  star labels nudge downward; a faint leader line links moved labels. */
    drawLabels(ctx, labels, { u, st, th, w }) {
      const fs = 19 * u * clamp(st.labelScale, 0.5, 2);
      const sfs = fs * 0.62;
      const pad = 4 * u;
      labels.forEach((L) => {
        L.fs = fs * (L.small ? 0.78 : 1); L.sfs = sfs * (L.small ? 0.85 : 1);
        ctx.font = `${L.me ? 600 : 500} ${L.fs}px ${FONT}`;
        const nw = ctx.measureText(L.name).width;
        ctx.font = `400 ${L.sfs}px ${FONT}`;
        const sw = st.showDetails && L.sub ? ctx.measureText(L.sub).width : 0;
        L.w = Math.max(nw, sw) + pad * 2;
        L.h = L.fs + (st.showDetails && L.sub ? L.sfs * 1.25 : 0) + pad;
        if (!L.free) L.x = clamp(L.x, L.w / 2 + 4, w - L.w / 2 - 4); // a leaving line's name may go off the frame with it
        L.oy = L.y; L.ox = L.x;
      });
      const rectOf = (L) => (L.fixed ? L.fixed : L.kind === 'head' ? { x0: L.x - L.w / 2, x1: L.x + L.w / 2, y0: L.y - L.h, y1: L.y } : { x0: L.x - L.w / 2, x1: L.x + L.w / 2, y0: L.y, y1: L.y + L.h });
      const placed = (this.fixedRects || []).map((r) => ({ fixed: r }));
      labels.filter((L) => L.alpha > 0.02).sort((a, b) => (a.kind === b.kind ? a.x - b.x : a.kind === 'star' ? -1 : 1)).forEach((L) => {
        for (let iter = 0; iter < 24; iter++) {
          const r = rectOf(L);
          const hit = placed.find((P) => { const q = rectOf(P); return r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0; });
          if (!hit) break;
          const q = rectOf(hit);
          // Two head labels side by side: first try pushing them apart sideways (a little each), so a name
          // doesn't jump above its own dot. Only stack upward when there is no room.
          if (L.kind === 'head' && hit.kind === 'head' && !hit.fixed && Math.abs(L.y - hit.y) < L.h * 0.5) {
            const need = q.x1 - (L.x - L.w / 2) + 2 * u, half = need / 2;
            const maxL = L.w * 0.55, maxH = hit.w * 0.55;
            // (only if moving the placed label doesn't push it into another one, e.g. three heads side by side at a birth)
            const hx0 = q.x0 - half, hx1 = q.x1 - half;
            const clash = placed.some((P) => { if (P === hit) return false; const z = rectOf(P); return hx0 < z.x1 && hx1 > z.x0 && q.y0 < z.y1 && q.y1 > z.y0; });
            if (!clash && L.x >= hit.x && (L.x + half - L.ox) <= maxL && (hit.ox - (hit.x - half)) <= maxH && L.x + half + L.w / 2 < w - 4 && hit.x - half - hit.w / 2 > 4) {
              L.x += half; hit.x -= half; continue;
            }
          }
          if (L.kind === 'head') L.y = q.y0 - 2 * u; else L.y = q.y1 + 2 * u;
        }
        placed.push(L);
      });
      this.labelsDrawn = placed.filter((L) => !L.fixed).map((L) => ({ name: L.name, x: L.x, y: L.y, alpha: L.alpha, kind: L.kind }));
      ctx.save();
      ctx.textAlign = 'center';
      for (const L of placed) {
        if (L.fixed) continue;
        const a = L.alpha;
        if (Math.abs(L.y - L.oy) > 4 * u) {
          ctx.strokeStyle = rgba(L.color, 0.25 * a); ctx.lineWidth = Math.max(0.8, 0.8 * u);
          ctx.beginPath(); ctx.moveTo(L.x, L.kind === 'head' ? L.y + 2 * u : L.y - 2 * u); ctx.lineTo(L.x, L.kind === 'head' ? L.anchorY - 8 * u : L.anchorY + 10 * u); ctx.stroke();
        }
        ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 8 * u;
        const nameColor = tint(L.color, 0.18);
        if (L.kind === 'head') {
          ctx.textBaseline = 'alphabetic';
          ctx.font = `${L.me ? 600 : 500} ${L.fs}px ${FONT}`; ctx.fillStyle = rgba(nameColor, a);
          ctx.fillText(L.name, L.x, L.y);
          if (st.showDetails && L.sub) { ctx.font = `400 ${L.sfs}px ${FONT}`; ctx.fillStyle = rgba(th.text, 0.55 * a); ctx.fillText(L.sub, L.x, L.y - L.fs * 1.02); }
        } else {
          ctx.textBaseline = 'top';
          ctx.font = `500 ${L.fs}px ${FONT}`; ctx.fillStyle = rgba(nameColor, a);
          ctx.fillText(L.name, L.x, L.y);
          if (st.showDetails && L.sub) { ctx.font = `400 ${L.sfs}px ${FONT}`; ctx.fillStyle = rgba(th.text, 0.55 * a); ctx.fillText(L.sub, L.x, L.y + L.fs * 1.12); }
        }
      }
      ctx.restore();
    }


    /** Final fade (to the chosen color) and the caption (over the sky, always, or after the fade). */
    drawEnd(ctx, w, h, { st, th, tl, s, u, f }) {
      const mode = st.captionMode;
      const rows = String(st.caption || '').split('\n').filter((l) => l.trim()).slice(0, 6).length + (String(st.closingTitle || '').trim() ? 1 : 0);
      const step = Math.min(0.22, 0.5 / Math.max(1, rows - 1)); // rows fade in one after another and all arrive
      if (mode === 'end') this.drawCaption(ctx, w, h, st, u, (i) => smoothstep(0.3 + i * step, 0.46 + i * step, f), true);
      if (mode === 'always') this.drawCaption(ctx, w, h, st, u, () => 1, true);
      const fo = tl.endFadeAt(s);
      if (fo > 0) { ctx.fillStyle = rgba(st.fadeColor || '#000000', easeInOutCubic(fo)); ctx.fillRect(0, 0, w, h); }
      if (mode === 'after') { const a = tl.captionAfterAt(s); if (a > 0) this.drawCaption(ctx, w, h, st, u, () => a, false); }
    }

    /** Caption, with an optional closing title above it (big serif). Each row fades in on its own. */
    drawCaption(ctx, w, h, st, u, alphaOf, overSky) {
      const lines = String(st.caption || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6);
      const title = String(st.closingTitle || '').trim();
      if (!lines.length && !title) return;
      const rows = (title ? [title] : []).concat(lines);
      const alphas = rows.map((_, i) => alphaOf(i));
      const maxA = Math.max(...alphas);
      if (maxA <= 0.001) return;
      const yc = st.captionY == null ? (overSky ? (title ? 0.835 : 0.885) : 0.5) : clamp(Number(st.captionY), 0.05, 0.95);
      ctx.save();
      if (overSky && yc > 0.6) { // soft vignette so the caption stays readable over the lines
        const top = yc - (title ? 0.22 : 0.16);
        const vg = ctx.createLinearGradient(0, h * top, 0, h);
        vg.addColorStop(0, 'rgba(3,5,12,0)'); vg.addColorStop(0.5, `rgba(3,5,12,${0.5 * maxA})`); vg.addColorStop(1, `rgba(3,5,12,${0.7 * maxA})`);
        ctx.fillStyle = vg; ctx.fillRect(0, h * top, w, h);
      }
      const family = CAPTION_FONTS[st.captionFont] || SERIF;
      const weight = WEIGHTS[st.captionWeight] || 400;
      const italic = st.captionItalic ? 'italic ' : '';
      let fs = (overSky ? 34 : 46) * u * clamp(Number(st.captionSize) || 1, 0.4, 3); // larger on its own after the fade
      if (title && overSky) fs *= 0.8;
      let tfs = fs * (overSky ? 1.9 : 1.6);
      const font = () => `${italic}${weight} ${fs}px ${family}`;
      const tfont = () => `${weight === 600 ? 600 : 400} ${tfs}px ${SERIF}`;
      const widest = () => { ctx.font = font(); return lines.length ? Math.max(...lines.map((l) => ctx.measureText(l).width)) : 0; };
      while (widest() > w * 0.86 && fs > 10) fs *= 0.93;
      if (title) { ctx.font = tfont(); while (ctx.measureText(title).width > w * 0.88 && tfs > 12) { tfs *= 0.93; ctx.font = tfont(); } }
      const align = ['left', 'right'].includes(st.captionAlign) ? st.captionAlign : 'center';
      const x = align === 'left' ? w * 0.07 : align === 'right' ? w * 0.93 : w / 2;
      const gap = fs * 1.42, tgap = title ? (lines.length ? tfs * 0.62 + fs * 0.95 : 0) : 0;
      const blockH = (lines.length ? (lines.length - 1) * gap : 0) + tgap;
      const y0 = h * yc - blockH / 2;
      ctx.textAlign = align; ctx.textBaseline = 'middle';
      const color = st.captionColor || '#e9ecff';
      if (st.captionEffect === 'shadow') { ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 10 * u; }
      else if (st.captionEffect === 'glow') { ctx.shadowColor = rgba(color, 0.85); ctx.shadowBlur = 18 * u; }
      let i0 = 0;
      if (title) {
        ctx.font = tfont(); ctx.fillStyle = rgba(color, 0.97 * alphas[0]);
        ctx.fillText(title, x, y0 + (1 - alphas[0]) * 8 * u);
        i0 = 1;
      }
      ctx.font = font();
      lines.forEach((l, i) => {
        const a = alphas[i + i0];
        ctx.fillStyle = rgba(color, (title ? 0.82 : 0.95) * a);
        ctx.fillText(l, x, y0 + tgap + i * gap + (1 - a) * 6 * u);
      });
      this.captionDrawn = { title: !!title, lines: lines.length, alpha: maxA };
      ctx.restore();
    }

    drawEmpty(ctx, w, h, th, u, hidden) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `italic 400 ${30 * u}px ${SERIF}`; ctx.fillStyle = rgba(th.caption, 0.85);
      ctx.fillText(hidden > 0 ? 'Almost there: each person needs a year.' : 'Add the people in your sky to begin.', w / 2, h * 0.47);
      ctx.font = `400 ${14 * u}px ${FONT}`; ctx.fillStyle = rgba(th.axis, 0.8);
      ctx.fillText(hidden > 0 ? 'Open the panel and add a birth year (or a met year) for each person. Yours is needed first.' : 'Open the panel and add someone — start with yourself.', w / 2, h * 0.47 + 40 * u);
      ctx.restore();
    }
  }

  FL.Renderer = Renderer;
  FL.Renderer.swayFactor = swayFactor;
})();
