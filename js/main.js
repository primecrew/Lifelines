/* main.js — app state, playback loop, canvas sizing, keyboard shortcuts. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const { clamp } = FL.util;
  const M = FL.model;

  const canvas = document.getElementById('sky');
  const ctx = canvas.getContext('2d');
  const renderer = new FL.Renderer();
  window.FL_renderer = renderer;
  const t0 = performance.now();
  const realNow = () => (performance.now() - t0) / 1000;

  const saved = M.load();
  const state = saved || { people: M.sampleFamily(), settings: M.defaultSettings(), isSample: true };
  // 1.6.3: first run on a phone: preview (and export) in a shape that fits the screen.
  if (!saved && window.innerWidth < 820) state.settings.renderPreset = window.innerHeight > window.innerWidth ? 'story' : 'window';

  const app = {
    state, scene: null, s: 0, playing: true, view: { w: 1, h: 1, pr: 1 }, firstRun: !saved, saved: true,
    commit() {
      const prev = app.scene;
      const prevTotal = prev && prev.tl.total;
      app.scene = M.buildScene(app.state);
      // keep the same moment when pacing changes (speed / fit-to-duration / end year)
      if (prev) {
        const a = prev.tl, b = app.scene.tl;
        if (app.s <= a.storyS) app.s = b.timeOfYear(clamp(a.yearAt(app.s), b.start, b.end));
        else app.s = b.storyS + (app.s - a.storyS);
      }
      app.s = clamp(app.s, 0, app.scene.tl.total);
      app.saved = M.save(app.state);
      if (FL.ui && FL.ui.syncSaveStatus) FL.ui.syncSaveStatus();
      updateControls();
      if (prevTotal && prevTotal !== app.scene.tl.total) app.syncAudio();
    },
    play() { if (app.s >= app.scene.tl.total) app.s = 0; app.playing = true; updateControls(); app.syncAudio(); },
    pause() { app.playing = false; updateControls(); app.syncAudio(); },
    toggle() { app.playing ? app.pause() : app.play(); },
    replay() { app.s = 0; app.playing = true; updateControls(); app.syncAudio(); },
    seek(s) { app.s = clamp(s, 0, app.scene.tl.total); updateControls(); app.syncAudio(); },
    speed() { return Number(app.state.settings.speed) || 1; },
    /** (Re)start live music at the current story position, or stop it. */
    syncAudio() {
      if (!FL.audio) return;
      if (app.playing && !scrubbing && FL.audio.hasAudio(app.scene)) FL.audio.startLive(app.scene, app.s, Number(app.state.settings.musicVolume));
      else FL.audio.stopLive();
    },
    exportSize(forVideo) { return FL.exporter.resolveSize(app.state.settings, app.view.w, app.view.h, forVideo); },
    savePNG() { return FL.exporter.savePNG(app.scene, app.s, app.exportSize(false), realNow()); },
    exportVideo(onProgress) {
      const st = app.state.settings;
      const opts = { size: app.exportSize(true), fps: Number(st.videoFps) || 30, quality: st.videoQuality, pixFmt: st.pixFmt, music: { volume: Number(st.musicVolume) }, onProgress };
      const scene = M.buildScene(app.state);
      return st.encoder === 'webcodecs' ? FL.exporter.encodeWebCodecs(scene, opts) : FL.exporter.recordVideo(scene, opts);
    },
    exportFrames(onProgress) {
      const st = app.state.settings;
      return FL.exporter.exportFramesZip(M.buildScene(app.state), { size: app.exportSize(true), fps: Number(st.videoFps) || 30, music: { volume: Number(st.musicVolume) }, frameFmt: st.frameFmt, ffmpeg: st.ffmpeg, onProgress });
    },
    /** The on-canvas preview rectangle (letterboxed to the export aspect). */
    previewRect() {
      const { w, h } = app.view;
      const st = app.state.settings;
      const size = app.exportSize(false);
      if (!st.showFrame || st.renderPreset === 'window') return { x: 0, y: 0, w, h, size, framed: false, k: Math.max(w, h) / Math.max(size.w, size.h) };
      const pad = 14, bottom = 70; // keep clear of the playback bar
      const aw = Math.max(50, w - pad * 2), ah = Math.max(50, h - pad - bottom);
      const k = Math.min(aw / size.w, ah / size.h);
      const rw = size.w * k, rh = size.h * k;
      return { x: (w - rw) / 2, y: pad + (ah - rh) / 2, w: rw, h: rh, size, framed: true, k };
    },
  };
  FL.app = app;
  window.FLApp = app; // handy for tests / the console

  // ---- sizing (crisp on high-DPI) ----
  function resize() {
    const r = canvas.getBoundingClientRect();
    const pr = Math.min(window.devicePixelRatio || 1, 2.5);
    app.view = { w: Math.max(1, r.width), h: Math.max(1, r.height), pr };
    canvas.width = Math.round(r.width * pr); canvas.height = Math.round(r.height * pr);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---- controls ----
  const $ = (id) => document.getElementById(id);
  const scrub = $('scrub'), readout = $('readout'), playBtn = $('btn-play');
  let scrubbing = false, wasPlaying = false;
  function updateControls() {
    if (!app.scene) return;
    const tl = app.scene.tl;
    if (!scrubbing) scrub.value = String(Math.round((app.s / tl.total) * 1000));
    const yr = Math.floor(tl.yearAt(app.s));
    const me = app.scene.me;
    // In someone else's story ("Whose story"), the readout follows them.
    const who = app.scene.storyOf && me ? M.displayName(me) : null;
    readout.textContent = me && yr >= me.birth ? (who ? `${yr} · ${who} is ${yr - me.birth}` : `${yr} · you’re ${yr - me.birth}`) : String(yr);
    playBtn.innerHTML = app.playing ? '<span class="i-pause"></span>' : '<span class="i-play"></span>';
    playBtn.setAttribute('aria-label', app.playing ? 'Pause' : 'Play');
  }
  playBtn.onclick = () => app.toggle();
  $('btn-replay').onclick = () => app.replay();
  scrub.addEventListener('pointerdown', () => { scrubbing = true; wasPlaying = app.playing; app.playing = false; app.syncAudio(); });
  scrub.addEventListener('input', () => { app.s = (Number(scrub.value) / 1000) * app.scene.tl.total; updateControls(); });
  const endScrub = () => { if (!scrubbing) return; scrubbing = false; if (wasPlaying && app.s < app.scene.tl.total) app.playing = true; updateControls(); app.syncAudio(); };
  scrub.addEventListener('pointerup', endScrub); scrub.addEventListener('change', endScrub);
  $('speed').onchange = (e) => { app.state.settings.speed = Number(e.target.value); app.state.settings.fitDuration = false; app.commit(); FL.ui.syncSettings(); app.syncAudio(); };

  const setPanel = (open) => {
    document.body.classList.toggle('panel-hidden', !open);
    $('btn-panel').setAttribute('aria-expanded', String(open));
  };
  app.setPanel = setPanel;
  $('btn-panel').onclick = () => { if (FL.wizard && FL.wizard.isOpen()) { FL.wizard.close(); return; } setPanel(document.body.classList.contains('panel-hidden')); };
  $('btn-export-open').onclick = () => FL.ui.openExport();
  $('btn-close').onclick = () => setPanel(false);
  if (window.innerWidth < 820) setPanel(false);

  window.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select')) return;
    // 2.0: Space / Enter on a focused button, link or summary press it (no play/pause)
    if ((e.code === 'Space' || e.key === 'Enter') && e.target.closest('button, a, summary, [role=button]')) return;
    if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.closest('#wizard')) return; // step keys in the guide
    const tl = app.scene.tl;
    if (e.code === 'Space') { e.preventDefault(); app.toggle(); }
    else if (e.key === 'ArrowRight') app.seek(app.s + tl.total / 50);
    else if (e.key === 'ArrowLeft') app.seek(app.s - tl.total / 50);
    else if (e.key === 'r' || e.key === 'R') app.replay();
    else if (e.key === 'p' || e.key === 'P') setPanel(document.body.classList.contains('panel-hidden'));
    else if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey) FL.ui.openExport();
    else if ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey && FL.wizard) (FL.wizard.isOpen() ? FL.wizard.close() : FL.wizard.open());
  });

  // fade the control bar when idle
  const controls = $('controls');
  let idleTimer;
  const wake = () => { controls.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => app.playing && controls.classList.add('idle'), 3500); };
  ['pointermove', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, wake));
  wake();
  // Browsers start audio suspended until a user gesture; resume and re-sync then.
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => {
    const c = FL.audio && FL.audio.ctx;
    if (c && c.state === 'suspended') c.resume().then(() => app.syncAudio());
  }));

  // ---- loop ----
  app.commit();
  FL.ui.init(app);
  if (FL.wizard) FL.wizard.init(app); // 2.0: guided setup (Welcome on a first visit, the summary for a saved sky)
  document.querySelectorAll('.app-version').forEach((e) => (e.textContent = 'v' + M.VERSION.replace(/\.0$/, '')));
  document.querySelectorAll('.app-version-full').forEach((e) => (e.textContent = 'v' + M.VERSION)); // About / Help: 'You have v2.0.0 · Check for updates'
  let last = realNow();
  function frame() {
    const now = realNow();
    const dt = Math.min(0.1, now - last); last = now;
    if (app.playing && !scrubbing) {
      app.s += dt; // speed is part of the timeline (scene.tl), so time is real seconds
      if (app.s >= app.scene.tl.total) {
        app.s = app.scene.tl.total; app.playing = false; wake(); FL.audio && FL.audio.stopLive();
        // after the fade to dark, gently bring back the final full-sky frame
        if (app.scene.tl.fadeS) { app.s = app.scene.tl.holdEnd; canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1600, easing: 'ease-out' }); }
      }
      updateControls();
    }
    const { w, h, pr } = app.view;
    const R = app.previewRect();
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    if (R.framed) {
      ctx.fillStyle = '#020309'; ctx.fillRect(0, 0, w, h);
      // Render at the export's logical size, scaled into the frame, so the preview is exactly what exports.
      ctx.save();
      ctx.beginPath(); ctx.rect(R.x, R.y, R.w, R.h); ctx.clip();
      ctx.setTransform(pr * R.k, 0, 0, pr * R.k, pr * R.x, pr * R.y);
      renderer.render(ctx, R.size.w, R.size.h, app.scene, app.s, now, { pr: pr * R.k, playing: app.playing && !scrubbing });
      ctx.restore();
      ctx.setTransform(pr, 0, 0, pr, 0, 0);
      ctx.strokeStyle = 'rgba(170,185,230,0.22)'; ctx.lineWidth = 1;
      ctx.strokeRect(R.x - 0.5, R.y - 0.5, R.w + 1, R.h + 1);
      ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = 'rgba(170,185,230,0.55)'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillText(`${R.size.w}×${R.size.h} · ${FL.exporter.aspectLabel(R.size.w, R.size.h)}`, R.x + R.w - 6, R.y + 6);
    } else {
      ctx.setTransform(pr * R.k, 0, 0, pr * R.k, 0, 0);
      renderer.render(ctx, w / R.k, h / R.k, app.scene, app.s, now, { pr: pr * R.k, playing: app.playing && !scrubbing });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
