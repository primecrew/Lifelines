/* audio.js — optional background music.
 *
 * Music time = video time (seconds). The video lasts D = tl.total
 * (timeline + hold + fade + caption-after). Options: start offset into the track,
 * fade-in, fade-out length, and where it ends (very end, or end of the sky fade).
 *  - Track longer than D  → trimmed, fading to silence exactly at the end point.
 *  - Track shorter than D → loops (if "loop" is on) and still fades out at the end;
 *                           otherwise it simply ends, with a short fade at its own end.
 * The same pure `envelope()` drives live playback and exported video.
 * The file stays on this device (IndexedDB); it is never part of JSON exports.
 *
 * 1.6: built-in sound, generated with WebAudio (no files): a soft ambient pad ("Built-in ambient")
 * and a gentle chime each time someone becomes a star. Both are rendered offline into one buffer
 * that lasts exactly the video, so live playback and every export use the very same sound. The
 * "Music" choice picks none / built-in ambient / your own file; chimes can go with any of them. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const { clamp, hashStr } = FL.util;
  const isInt = Number.isInteger;

  const DB = 'family-lifelines', STORE = 'files', KEY = 'music';
  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idbPut(val) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); val == null ? tx.objectStore(STORE).delete(KEY) : tx.objectStore(STORE).put(val, KEY); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
  async function idbGet() { const db = await idb(); return new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get(KEY); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); }); }

  /** Envelope parameters for a scene (all in video seconds). */
  function envFor(scene, volume, buffer) {
    const st = scene.settings, dur = buffer ? buffer.duration : 0;
    return {
      D: scene.tl.total, endAt: scene.tl.musicEndAt, dur, loop: !!st.musicLoop, volume: clamp(Number(volume), 0, 1),
      fadeOut: clamp(Number(st.musicFadeOut) || 0, 0, 20), fadeIn: clamp(Number(st.musicFadeIn) || 0, 0, 20),
      trackOffset: clamp(Number(st.musicOffset) || 0, 0, Math.max(0, dur - 0.5)),
    };
  }

  /**
   * Gain (0..1, before volume) at video time t.
   *  - Fades out over `fadeOut` s so it reaches silence exactly at `endAt`
   *    (the very end by default, or the end of the sky fade).
   *  - Short track + loop off: ends on its own, with a short fade.
   */
  function envelope(t, { D, endAt = D, dur, loop, fadeOut, fadeIn = 0, trackOffset = 0 }) {
    if (t < 0 || t >= Math.min(D, endAt)) return 0;
    let g = 1;
    const avail = dur - trackOffset;
    const looping = loop && avail < endAt;
    if (!looping && avail < endAt) {               // short track, no loop: ends on its own
      if (t >= avail) return 0;
      const own = Math.min(1.5, avail * 0.2);
      if (t > avail - own) g *= (avail - t) / own;
    }
    if (fadeOut > 0 && t > endAt - fadeOut) g *= Math.pow((endAt - t) / fadeOut, 2); // perceptually smooth
    if (fadeIn > 0 && t < fadeIn) g *= t / fadeIn;
    if (t < 0.05) g *= t / 0.05;                    // avoid a click at the very start
    return clamp(g);
  }

  // ---------- built-in sound (generated) ----------
  const SR = 48000;
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  // A slow, warm progression (Cmaj9 · Am9 · Fmaj7 · G6sus), each chord ~9 s with long crossfades.
  const CHORDS = [[48, 55, 62, 64, 71], [45, 52, 59, 60, 67], [41, 48, 55, 57, 64], [43, 50, 55, 60, 64]];
  const CHIME_NOTES = [84, 86, 88, 91, 93, 96]; // C-major pentatonic, high and soft

  /** What the built-in sound needs for this scene (null = nothing to generate). */
  function synthPlan(scene) {
    const st = scene.settings, tl = scene.tl;
    const ambient = st.musicSource === 'ambient', chimes = !!st.chimes;
    if (!ambient && !chimes) return null;
    // A chime as each star appears: the moment the line ends and the star begins to rise.
    const hits = chimes ? scene.people.filter((p) => p.ending === 'passed' && isInt(p.death) && p.death >= tl.start && p.death <= tl.end)
      .map((p) => ({ t: tl.timeOfYear(p.death) + 0.25, seed: hashStr(p.id) })).filter((c) => c.t < tl.total - 0.3).sort((a, b) => a.t - b.t) : [];
    const fadeIn = Math.max(2.5, clamp(Number(st.musicFadeIn) || 0, 0, 20));
    const D = tl.total;
    return { ambient, hits, D, fadeIn, key: [ambient ? 1 : 0, fadeIn, D.toFixed(3), hits.map((c) => c.t.toFixed(3) + ':' + (c.seed % 997)).join(',')].join('|') };
  }

  function impulse(ctx, seconds, decay) {
    const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
    let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1; // deterministic
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = rnd() * Math.pow(1 - i / n, decay); }
    return b;
  }

  function addPad(ctx, out, plan) {
    const D = plan.D, LEN = 9, X = 4; // chord length, crossfade
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, 0); bus.gain.linearRampToValueAtTime(1, Math.min(D, plan.fadeIn));
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.4;
    bus.connect(lp).connect(out);
    // very slow "breathing"
    const lfo = ctx.createOscillator(), lg = ctx.createGain(), breath = ctx.createGain();
    lfo.frequency.value = 0.06; lg.gain.value = 0.12; breath.gain.value = 0.88;
    lfo.connect(lg).connect(breath.gain); breath.connect(bus); lfo.start(0); lfo.stop(D + 0.1);
    for (let k = 0, t = -X / 2; t < D; k++, t += LEN) {
      const chord = CHORDS[k % CHORDS.length];
      const t0 = Math.max(0, t), t1 = Math.min(D + 0.5, t + LEN + X);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(1, Math.min(t1, t0 + X));
      g.gain.setValueAtTime(1, Math.max(t0 + X, t1 - X));
      g.gain.linearRampToValueAtTime(0, t1);
      g.connect(breath);
      chord.forEach((n, i) => {
        [-4, 4].forEach((cents, j) => {
          const o = ctx.createOscillator();
          o.type = j ? 'triangle' : 'sine';
          o.frequency.value = midi(n); o.detune.value = cents;
          const v = ctx.createGain(); v.gain.value = (i === 0 ? 0.05 : 0.032) * (j ? 0.6 : 1);
          o.connect(v).connect(g); o.start(t0); o.stop(t1 + 0.05);
        });
      });
    }
  }

  function addChime(ctx, out, t, seed) {
    const f0 = midi(CHIME_NOTES[seed % CHIME_NOTES.length]);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const g = ctx.createGain();
    if (pan) { pan.pan.value = ((seed >> 4) % 100) / 100 * 0.8 - 0.4; g.connect(pan).connect(out); } else g.connect(out);
    // bell-like partials, each decaying on its own
    [[1, 0.16, 2.6], [2.01, 0.06, 1.6], [3.0, 0.035, 1.0], [4.17, 0.02, 0.6]].forEach(([r, a, dec]) => {
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f0 * r;
      v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(a, t + 0.008);
      v.gain.setTargetAtTime(0, t + 0.01, dec / 3);
      o.connect(v).connect(g); o.start(t); o.stop(t + dec * 2.2 + 0.1);
    });
  }

  /** Render the built-in sound for a plan → AudioBuffer of exactly plan.D seconds. */
  async function renderSynth(plan) {
    const n = Math.max(1, Math.ceil(plan.D * SR));
    const oac = new OfflineAudioContext(2, n, SR);
    const dry = oac.createGain(); dry.gain.value = 0.9; dry.connect(oac.destination);
    const verb = oac.createConvolver(); verb.buffer = impulse(oac, 3, 3.2);
    const wet = oac.createGain(); wet.gain.value = 0.32; verb.connect(wet).connect(oac.destination);
    const mix = oac.createGain(); mix.connect(dry); mix.connect(verb);
    if (plan.ambient) addPad(oac, mix, plan);
    plan.hits.forEach((c) => addChime(oac, mix, c.t, c.seed));
    return oac.startRendering();
  }

  const audio = {
    synth: { key: null, buffer: null, pending: null, pendingKey: null },
    /** Built-in sound for this scene (cached; regenerated when the story timing changes). */
    async ensureSynth(scene) {
      const plan = synthPlan(scene);
      if (!plan) return null;
      const S = this.synth;
      if (S.key === plan.key && S.buffer) return S.buffer;
      if (S.pending && S.pendingKey === plan.key) return S.pending;
      S.pendingKey = plan.key;
      S.pending = renderSynth(plan).then((buf) => { if (S.pendingKey === plan.key) { S.key = plan.key; S.buffer = buf; S.pending = null; } return buf; });
      return S.pending;
    },
    synthPlan,
    /** Is the uploaded file part of the sound for this scene? */
    fileActive(scene) { return !!this.buffer && (scene.settings.musicSource || 'file') === 'file'; },
    /** Will this scene have any sound at all (file, built-in ambient, or chimes)? */
    hasAudio(scene) { return !!scene && (this.fileActive(scene) || !!synthPlan(scene)); },
    synthEnv(scene, volume) {
      const st = scene.settings;
      return { D: scene.tl.total, endAt: scene.tl.musicEndAt, dur: scene.tl.total, loop: false, volume: clamp(Number(volume), 0, 1), fadeOut: clamp(Number(st.musicFadeOut) || 0, 0, 20), fadeIn: 0, trackOffset: 0 };
    },
    /** Schedule everything that sounds for this scene into ctx/destination from music time `offset`. */
    async scheduleAll(ctx, destination, scene, { offset, when, volume }) {
      const parts = [];
      if (this.fileActive(scene)) { const n = this.schedule(ctx, destination, { offset, when, env: envFor(scene, volume, this.buffer) }); if (n) parts.push(n); }
      const sb = await this.ensureSynth(scene);
      if (sb) { const n = this.schedule(ctx, destination, { offset, when, env: this.synthEnv(scene, volume), buffer: sb }); if (n) parts.push(n); }
      return parts;
    },
    ctx: null, buffer: null, name: null, live: null,
    ensureCtx() { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx; },
    async loadFile(file) {
      const bytes = await file.arrayBuffer();
      await this.decode(bytes.slice(0), file.name);
      try { await idbPut({ name: file.name, bytes }); } catch (e) { console.warn('Could not keep music on this device', e); }
    },
    async decode(bytes, name) {
      const ctx = this.ensureCtx();
      this.buffer = await ctx.decodeAudioData(bytes);
      this.name = name;
    },
    async restore() {
      try { const v = await idbGet(); if (v) { await this.decode(v.bytes.slice(0), v.name); return v.name; } } catch (e) { console.warn('No saved music', e); }
      return null;
    },
    async clear() { this.stopLive(); this.buffer = null; this.name = null; try { await idbPut(null); } catch (e) {} },

    /**
     * Wire buffer → gain → destination, starting at music time `offset`, at
     * context time `when`. Returns the nodes so callers can stop them.
     */
    schedule(ctx, destination, { offset, when, env, buffer }) {
      const buf = buffer || this.buffer; if (!buf) return null;
      const { D, endAt, dur, loop, volume, trackOffset } = env;
      const stopAt = Math.min(D, endAt);
      const avail = dur - trackOffset;
      const looping = loop && avail < stopAt;
      if (offset >= stopAt || (!looping && offset >= avail)) return null;
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = looping;
      if (looping) { src.loopStart = trackOffset; src.loopEnd = dur; }
      const gain = ctx.createGain();
      // Bake the envelope into an automation curve from `offset` to the stop point (100 pts/s).
      const remain = stopAt - offset;
      const N = Math.max(2, Math.ceil(remain * 100) + 1);
      const curve = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const t = offset + (i / (N - 1)) * remain;
        const rampIn = clamp((t - offset) / 0.04 + (offset < 0.05 ? 1 : 0)); // de-click after seeks
        curve[i] = envelope(t, env) * volume * rampIn;
      }
      curve[N - 1] = 0;
      gain.gain.setValueAtTime(curve[0], when);
      gain.gain.setValueCurveAtTime(curve, when, remain);
      src.connect(gain).connect(destination);
      src.start(when, looping ? trackOffset + (offset % avail) : trackOffset + offset);
      src.stop(when + remain + 0.05);
      return { src, gain };
    },

    /** Live playback from time s. */
    startLive(scene, s, volume) {
      this.stopLive();
      if (!this.hasAudio(scene) || volume <= 0) return;
      const ctx = this.ensureCtx();
      const token = (this.liveToken = (this.liveToken || 0) + 1);
      const live = (this.live = { parts: [] });
      if (this.fileActive(scene)) { const n = this.schedule(ctx, ctx.destination, { offset: s, when: ctx.currentTime + 0.02, env: envFor(scene, volume, this.buffer) }); if (n) live.parts.push(n); }
      if (synthPlan(scene)) {
        const t0 = ctx.currentTime;
        this.ensureSynth(scene).then((sb) => {
          if (!sb || this.liveToken !== token) return; // stopped or restarted meanwhile
          const off = s + (ctx.currentTime - t0); // generation can take a moment: join in at the right spot
          const n = this.schedule(ctx, ctx.destination, { offset: off, when: ctx.currentTime + 0.02, env: this.synthEnv(scene, volume), buffer: sb });
          if (n) live.parts.push(n);
        }).catch((e) => console.warn('Built-in sound failed', e));
      }
    },
    stopLive() {
      this.liveToken = (this.liveToken || 0) + 1;
      if (this.live) { this.live.parts.forEach((n) => { try { n.gain.gain.cancelScheduledValues(0); n.src.stop(); } catch (e) {} }); this.live = null; }
    },
  };

  FL.audio = Object.assign(audio, { envelope, envFor, renderSynth });
})();
