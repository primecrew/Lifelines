/* sky.js — the night sky: gradient + soft nebula (pre-rendered), three layers of
 * twinkling stars with gentle parallax, and the occasional shooting star. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const { mulberry32, rgba, clamp } = FL.util;

  const LAYERS = [
    { count: 260, parallax: 0.04, rMin: 0.35, rMax: 0.75, aMin: 0.25, aMax: 0.6 },
    { count: 120, parallax: 0.10, rMin: 0.6, rMax: 1.05, aMin: 0.4, aMax: 0.8 },
    { count: 34, parallax: 0.20, rMin: 0.9, rMax: 1.6, aMin: 0.6, aMax: 1.0 },
  ];

  class Sky {
    constructor(seed = 1985) {
      this.seed = seed; this.key = ''; this.bg = null; this.layers = [];
      this.shooting = []; this.nextShoot = 4;
    }

    /** (Re)build cached assets when size/density/theme change. */
    ensure(w, h, pr, density, theme, themeKey) {
      const key = [Math.round(w), Math.round(h), pr, density.toFixed(2), themeKey].join('|');
      if (key === this.key) return;
      this.key = key;
      const rand = mulberry32(this.seed);
      // Background gradient + nebula clouds, rendered once.
      const bg = document.createElement('canvas');
      bg.width = Math.max(1, Math.round(w * pr)); bg.height = Math.max(1, Math.round(h * pr));
      const g = bg.getContext('2d');
      g.scale(pr, pr);
      const lin = g.createLinearGradient(0, 0, 0, h);
      lin.addColorStop(0, theme.bgTop); lin.addColorStop(1, theme.bgBottom);
      g.fillStyle = lin; g.fillRect(0, 0, w, h);
      const R = Math.max(w, h);
      const blobs = [[0.55, 0.18, 0.55], [0.2, 0.55, 0.45], [0.85, 0.7, 0.5], [0.4, 0.9, 0.4]];
      blobs.forEach(([x, y, r], i) => {
        const [col, a] = theme.nebula[i % theme.nebula.length];
        const rg = g.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * R);
        rg.addColorStop(0, rgba(col, a)); rg.addColorStop(0.5, rgba(col, a * 0.35)); rg.addColorStop(1, rgba(col, 0));
        g.fillStyle = rg; g.fillRect(0, 0, w, h);
      });
      // Soft vignette for depth.
      const vg = g.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.5, R * 0.85);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      g.fillStyle = vg; g.fillRect(0, 0, w, h);
      this.bg = bg;
      // Star field scaled by area and density.
      const areaK = clamp((w * h) / (1280 * 900), 0.35, 2.6) * density;
      this.layers = LAYERS.map((L) => {
        const n = Math.round(L.count * areaK);
        const stars = [];
        for (let i = 0; i < n; i++) {
          stars.push({ x: rand(), y: rand(), r: L.rMin + rand() * (L.rMax - L.rMin), a: L.aMin + rand() * (L.aMax - L.aMin), sp: 0.4 + rand() * 1.6, ph: rand() * 6.28, warm: rand() < 0.12 });
        }
        return { L, stars };
      });
    }

    draw(ctx, w, h, t, scroll, opts) {
      const { theme, density, pr, reduceMotion, shootingStars, dt, themeKey, u } = opts;
      this.ensure(w, h, pr, density, theme, themeKey);
      ctx.drawImage(this.bg, 0, 0, w, h);
      const sz = Math.max(0.8, u);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const { L, stars } of this.layers) {
        const off = scroll * L.parallax;
        for (const s of stars) {
          const y = (((s.y * h + off) % h) + h) % h;
          const x = s.x * w;
          const tw = reduceMotion ? 1 : 0.65 + 0.35 * Math.sin(t * s.sp + s.ph);
          const a = s.a * tw;
          const r = s.r * sz;
          ctx.fillStyle = s.warm ? `rgba(255,226,190,${a})` : rgba(theme.star, a);
          if (r < 1.05) ctx.fillRect(x - r, y - r, r * 2, r * 2);
          else {
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
            if (r > 1.35) { // the brightest get a faint halo
              ctx.fillStyle = rgba(theme.star, a * 0.08);
              ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
      }
      if (shootingStars && !reduceMotion) this.drawShooting(ctx, w, h, dt, u);
      ctx.restore();
    }

    drawShooting(ctx, w, h, dt, u) {
      this.nextShoot -= dt;
      if (this.nextShoot <= 0) {
        this.nextShoot = 6 + Math.random() * 9;
        const ang = (Math.PI / 180) * (18 + Math.random() * 22) * (Math.random() < 0.5 ? 1 : -1);
        this.shooting.push({ x: w * (0.15 + Math.random() * 0.7), y: h * (0.04 + Math.random() * 0.3), ang, v: Math.max(w, h) * (0.55 + Math.random() * 0.3), life: 0, max: 0.9 + Math.random() * 0.5 });
      }
      this.shooting = this.shooting.filter((s) => s.life < s.max);
      for (const s of this.shooting) {
        s.life += dt;
        const p = s.life / s.max;
        const dx = Math.cos(s.ang) * Math.sign(s.ang || 1), dy = Math.abs(Math.sin(s.ang));
        const hx = s.x + dx * s.v * s.life, hy = s.y + dy * s.v * s.life;
        const len = 140 * u;
        const a = Math.sin(Math.PI * p) * 0.75;
        const gr = ctx.createLinearGradient(hx, hy, hx - dx * len, hy - dy * len);
        gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = gr; ctx.lineWidth = 1.3 * u; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - dx * len, hy - dy * len); ctx.stroke();
      }
    }
  }

  FL.Sky = Sky;
})();
