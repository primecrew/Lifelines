/* exporter.js — render sizes, PNG stills and video export.
 *
 * Two video encoders, both rendering into an offscreen canvas with a fresh
 * Renderer (so exports never depend on the on-screen size or UI):
 *   • MediaRecorder (default): records in real time. Fast to start and works
 *     almost everywhere, but you have to keep the tab visible.
 *   • WebCodecs (frame-exact): steps the clock frame by frame and encodes with
 *     VideoEncoder/AudioEncoder plus a small vendored muxer. You get the exact
 *     duration and fps, and it doesn't depend on tab visibility.
 * Music, when present, uses the same envelope as live playback (see audio.js). */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const { clamp } = FL.util;

  // ---------- render sizes ----------
  const PRESETS = [
    { key: 'fhd', w: 1920, h: 1080, group: 'Landscape', label: '16:9 · 1920×1080', note: 'YouTube & desktop. The default.', star: true },
    { key: 'hd', w: 1280, h: 720, group: 'Landscape', label: '16:9 · 1280×720', note: 'Smaller files, faster to record.' },
    { key: 'uhd', w: 3840, h: 2160, group: 'Landscape', label: '16:9 · 3840×2160 (4K)', note: 'Best for images. 4K video is very heavy and may stutter.', heavy: true },
    { key: 'ultra', w: 2560, h: 1080, group: 'Landscape', label: '21:9 · 2560×1080', note: 'Ultrawide, cinematic.' },
    { key: 'fourthree', w: 1440, h: 1080, group: 'Landscape', label: '4:3 · 1440×1080', note: 'Classic frame, tablets & slides.' },
    { key: 'story', w: 1080, h: 1920, group: 'Portrait', label: '9:16 · 1080×1920', note: 'TikTok, Reels, Shorts & Stories.', star: true },
    { key: 'story720', w: 720, h: 1280, group: 'Portrait', label: '9:16 · 720×1280', note: 'Vertical and lighter: quicker to export, fine for phones.' },
    { key: 'feed', w: 1080, h: 1350, group: 'Portrait', label: '4:5 · 1080×1350', note: 'Instagram & Facebook feed (portrait).', star: true },
    { key: 'threefour', w: 1080, h: 1440, group: 'Portrait', label: '3:4 · 1080×1440', note: 'Tall portrait.' },
    { key: 'square', w: 1080, h: 1080, group: 'Square', label: '1:1 · 1080×1080', note: 'Square posts that work anywhere.', star: true },
    { key: 'window', group: 'Other', label: 'Match window', note: 'Uses the shape of your window, with the long edge at 1920 px.' },
    { key: 'custom', group: 'Other', label: 'Custom…', note: 'Any size from 320 to 3840 px per side.' },
  ];
  const presetByKey = (k) => PRESETS.find((p) => p.key === k) || PRESETS[0];
  const even = (n) => Math.max(2, Math.floor(n / 2) * 2); // 1001 → 1000
  const clampSide = (n) => clamp(Math.round(Number(n) || 0), 320, 3840);

  /** Resolve the export size from settings. Video sizes are forced even (H.264/VP9 need it). */
  function resolveSize(settings, viewW, viewH, forVideo) {
    const P = presetByKey(settings.renderPreset);
    let w, h;
    if (P.key === 'custom') { w = clampSide(settings.customW); h = clampSide(settings.customH); }
    else if (P.key === 'window') { const k = 1920 / Math.max(viewW, viewH, 1); w = clampSide(viewW * k); h = clampSide(viewH * k); }
    else { w = P.w; h = P.h; }
    const iw = w, ih = h;
    if (forVideo) { w = even(w); h = even(h); }
    return { w, h, adjusted: w !== iw || h !== ih, preset: P };
  }

  function aspectLabel(w, h) {
    const g = (a, b) => (b ? g(b, a % b) : a);
    const d = g(w, h), a = w / d, b = h / d;
    if (a <= 32 && b <= 32) return `${a}:${b}`;
    return w >= h ? `${(w / h).toFixed(2)}:1` : `1:${(h / w).toFixed(2)}`;
  }

  /** Gentle warnings for heavy video. */
  function videoWarning(w, h, fps) {
    const load = (w * h * fps) / (1920 * 1080 * 30);
    if (load > 3.5) return 'This is very large for video, so recording may stutter. Consider 1080p, or use frame-exact encoding.';
    if (load > 1.6) return 'This is a large video. It may record slowly; frame-exact encoding is safer.';
    return '';
  }
  const QUALITY_BPP = { low: 0.045, medium: 0.09, high: 0.16 };
  const bitrateFor = (w, h, fps, q) => Math.round(clamp(w * h * fps * (QUALITY_BPP[q] || QUALITY_BPP.high), 1e6, 60e6));


  const SOFTWARE = 'Lifelines by PrimeCrew Software';
  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();
  function crc32(u8, start = 0, end = u8.length) {
    let c = 0xffffffff;
    for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function pngTextChunk(key, value) {
    const payload = new TextEncoder().encode(String(key) + '\0' + String(value));
    const chunk = new Uint8Array(12 + payload.length);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, payload.length);
    chunk[4] = 0x74; chunk[5] = 0x45; chunk[6] = 0x58; chunk[7] = 0x74; // tEXt
    chunk.set(payload, 8);
    dv.setUint32(8 + payload.length, crc32(chunk, 4, 8 + payload.length));
    return chunk;
  }
  /** Insert PNG tEXt chunks (Software, Author, …) just before IEND. Returns the original blob if it isn’t a PNG. */
  async function withPngText(blob, fields) {
    if (!blob) return blob;
    const src = new Uint8Array(await blob.arrayBuffer());
    if (src.length < 16 || src[0] !== 0x89 || src[1] !== 0x50 || src[2] !== 0x4e || src[3] !== 0x47) return blob;
    const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
    let i = 8, iend = -1;
    while (i + 12 <= src.length) {
      const len = dv.getUint32(i);
      const typ = String.fromCharCode(src[i + 4], src[i + 5], src[i + 6], src[i + 7]);
      if (typ === 'IEND') { iend = i; break; }
      i += 12 + len;
    }
    if (iend < 0) return blob;
    const chunks = Object.entries(fields || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => pngTextChunk(k, v));
    if (!chunks.length) return blob;
    const extra = chunks.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(src.length + extra);
    out.set(src.subarray(0, iend), 0);
    let o = iend;
    chunks.forEach((c) => { out.set(c, o); o += c.length; });
    out.set(src.subarray(iend), o);
    return new Blob([out], { type: 'image/png' });
  }

  // ---------- stills ----------
  function renderStill(scene, s, w, h, realT) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const r = new FL.Renderer();
    const warm = scene.settings.reduceMotion ? 1 : 40; // warm-up so tip sparkles exist
    for (let i = warm; i >= 0; i--) r.render(ctx, w, h, scene, Math.max(0, s - i / 60), realT - i / 60, { pr: 1, playing: i > 0 });
    return c;
  }
  function savePNG(scene, s, size, realT) {
    const { w, h } = size;
    const c = renderStill(scene, s, w, h, realT);
    return new Promise((resolve, reject) => c.toBlob(async (blob) => {
      try {
        const tagged = await withPngText(blob, { Software: SOFTWARE, Author: SOFTWARE });
        FL.util.download(tagged, `family-lifelines-${w}x${h}.png`);
        resolve({ blob: tagged, w, h });
      } catch (e) { reject(e); }
    }, 'image/png'));
  }

  // ---------- MediaRecorder (real time) ----------
  function pickMime(withAudio) {
    if (!window.MediaRecorder) return null;
    const v = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const av = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'];
    const ok = (m) => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } };
    return (withAudio && av.find(ok)) || v.find(ok) || null;
  }
  const supportsVideo = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && pickMime(false));
  const supportsWebCodecs = () => typeof window.VideoEncoder === 'function' && typeof window.VideoFrame === 'function' && !!(window.Mp4Muxer || window.WebMMuxer);

  function recordVideo(scene, { size, speed = 1, fps = 30, quality = 'high', music, onProgress } = {}) {
    const withAudio = wantsAudio(scene, music);
    const mime = pickMime(withAudio);
    if (!mime || !HTMLCanvasElement.prototype.captureStream) return { promise: Promise.reject(new Error('Video recording isn’t supported in this browser.')), cancel() {} };
    const { w, h } = size;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const r = new FL.Renderer();
    const stream = c.captureStream(fps);
    const D = scene.tl.total / speed;
    let actx = null, dest = null;
    if (withAudio) {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      dest = actx.createMediaStreamDestination();
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrateFor(w, h, fps, quality), audioBitsPerSecond: 192000 });
    const chunks = [];
    let cancelled = false, timer = null;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const promise = new Promise((resolve, reject) => {
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (actx) actx.close();
        if (cancelled) return reject(new Error('cancelled'));
        const type = mime.split(';')[0];
        resolve({ blob: new Blob(chunks, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm', w, h, mime, encoder: 'MediaRecorder' });
      };
      rec.onerror = (e) => reject(e.error || new Error('Recording failed'));
      r.render(ctx, w, h, scene, 0, 0, { pr: 1, playing: false });
      // The built-in sound is generated first (a moment), then recording starts with everything scheduled.
      const ready = actx ? FL.audio.ensureSynth(scene).catch(() => null) : Promise.resolve(null);
      ready.then(() => {
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); if (actx) actx.close(); reject(new Error('cancelled')); return; }
      let a0 = 0;
      if (actx) { a0 = actx.currentTime + 0.15; FL.audio.scheduleAll(actx, dest, scene, { offset: 0, when: a0, volume: music.volume }); }
      rec.start(500);
      // Clock: the audio clock when music is present (keeps A/V in sync), else performance.now.
      const t0 = performance.now();
      const now = () => (actx ? actx.currentTime - a0 : (performance.now() - t0) / 1000);
      const tick = () => {
        if (cancelled) return;
        const el = Math.max(0, now());
        const s = Math.min(scene.tl.total, el * speed);
        r.render(ctx, w, h, scene, s, el, { pr: 1, playing: s < scene.tl.total });
        onProgress && onProgress(Math.min(1, el / D));
        if (el >= D) { rec.stop(); return; }
        timer = setTimeout(tick, 1000 / fps / 2);
      };
      tick();
      });
    });
    return { promise, mime, cancel() { cancelled = true; clearTimeout(timer); try { rec.stop(); } catch (e) {} } };
  }

  // ---------- WebCodecs (frame-exact) ----------
  async function pickWebCodecs(w, h, fps, bitrate) {
    const avcLevel = w * h > 2228224 ? '640033' : w * h > 921600 ? '640028' : '64001f';
    const tries = [];
    if (window.Mp4Muxer) tries.push({ container: 'mp4', muxCodec: 'avc', codec: `avc1.${avcLevel}`, extra: { avc: { format: 'avc' } } }, { container: 'mp4', muxCodec: 'avc', codec: 'avc1.42E033', extra: { avc: { format: 'avc' } } });
    if (window.WebMMuxer) tries.push({ container: 'webm', muxCodec: 'V_VP9', codec: 'vp09.00.41.08' }, { container: 'webm', muxCodec: 'V_VP8', codec: 'vp8' });
    for (const t of tries) {
      const cfg = Object.assign({ codec: t.codec, width: w, height: h, bitrate, framerate: fps, latencyMode: 'quality' }, t.extra || {});
      try { const s = await VideoEncoder.isConfigSupported(cfg); if (s.supported) return { ...t, cfg }; } catch (e) {}
    }
    return null;
  }
  /**
   * RGBA → I420, BT.709 *limited* range (yuv420p, 16–235). Chromium's encoders
   * turn canvas frames into full-range yuvj420p, which some players/editors
   * show with lifted or crushed blacks, so we convert ourselves for compatibility.
   */
  function rgbaToI420(rgba, w, h, out) {
    const cw = w >> 1, ch = h >> 1, Y = out.subarray(0, w * h), U = out.subarray(w * h, w * h + cw * ch), V = out.subarray(w * h + cw * ch);
    for (let y = 0; y < h; y++) {
      let i = y * w * 4, o = y * w;
      for (let x = 0; x < w; x++, i += 4) Y[o + x] = (16.5 + 0.1826 * rgba[i] + 0.6142 * rgba[i + 1] + 0.062 * rgba[i + 2]) | 0;
    }
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const a = ((y * 2) * w + x * 2) * 4, b = a + w * 4;
        const r = (rgba[a] + rgba[a + 4] + rgba[b] + rgba[b + 4]) * 0.25, g = (rgba[a + 1] + rgba[a + 5] + rgba[b + 1] + rgba[b + 5]) * 0.25, bl = (rgba[a + 2] + rgba[a + 6] + rgba[b + 2] + rgba[b + 6]) * 0.25;
        U[y * cw + x] = (128.5 - 0.1006 * r - 0.3386 * g + 0.4392 * bl) | 0;
        V[y * cw + x] = (128.5 + 0.4392 * r - 0.3989 * g - 0.0403 * bl) | 0;
      }
    }
    return out;
  }
  const LIMITED_709 = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

  async function pickAudioCodec(container) {
    if (typeof window.AudioEncoder !== 'function') return null;
    const opts = container === 'mp4' ? [['mp4a.40.2', 'aac'], ['opus', 'opus']] : [['opus', 'A_OPUS']];
    for (const [codec, mux] of opts) {
      try { const s = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 }); if (s.supported) return { codec, mux }; } catch (e) {}
    }
    return null;
  }
  /** Music rendered offline with the same envelope → AudioBuffer of exactly D seconds. */
  async function renderMusic(scene, speed, D, volume) {
    const sr = 48000;
    const oac = new OfflineAudioContext(2, Math.ceil(D * sr), sr);
    await FL.audio.scheduleAll(oac, oac.destination, scene, { offset: 0, when: 0, volume }); // your file and/or the built-in sound
    return oac.startRendering();
  }
  const wantsAudio = (scene, music) => !!(music && music.volume > 0 && FL.audio.hasAudio(scene));

  function encodeWebCodecs(scene, { size, speed = 1, fps = 30, quality = 'high', pixFmt = 'yuv420p', music, onProgress } = {}) {
    let cancelled = false;
    const promise = (async () => {
      const { w, h } = size;
      const bitrate = bitrateFor(w, h, fps, quality);
      const pick = await pickWebCodecs(w, h, fps, bitrate);
      if (!pick) throw new Error('This browser can’t encode video with WebCodecs at this size.');
      const D = scene.tl.total / speed;
      const withAudio = wantsAudio(scene, music);
      const ac = withAudio ? await pickAudioCodec(pick.container) : null;
      const M = pick.container === 'mp4' ? window.Mp4Muxer : window.WebMMuxer;
      const target = new M.ArrayBufferTarget();
      const muxOpts = { target, video: { codec: pick.muxCodec, width: w, height: h, frameRate: fps } };
      if (ac) muxOpts.audio = { codec: ac.mux, sampleRate: 48000, numberOfChannels: 2 };
      if (pick.container === 'mp4') muxOpts.fastStart = 'in-memory';
      const muxer = new M.Muxer(muxOpts);
      let err = null;
      const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (err = e) });
      // (colour metadata in the container follows the frames' colorSpace)
      venc.configure(pick.cfg);
      // Audio first (it's quick): encode the offline-rendered music.
      if (ac) {
        const buf = await renderMusic(scene, speed, D, music.volume);
        const aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => (err = e) });
        aenc.configure({ codec: ac.codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 });
        const L = buf.getChannelData(0), R = buf.getChannelData(1), step = 4800;
        for (let i = 0; i < buf.length; i += step) {
          const n = Math.min(step, buf.length - i);
          const data = new Float32Array(n * 2); data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
          const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / 48000) * 1e6), data });
          aenc.encode(ad); ad.close();
        }
        await aenc.flush(); aenc.close();
      }
      // Video: step the clock exactly one frame at a time.
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const limited = pixFmt !== 'yuvj420p';
      const ctx = c.getContext('2d', { willReadFrequently: limited });
      const r = new FL.Renderer();
      const N = Math.round(D * fps);
      const i420 = limited ? new Uint8Array(w * h + 2 * (w >> 1) * (h >> 1)) : null;
      const dur = 1e6 / fps;
      for (let i = 0; i < N; i++) {
        if (cancelled) { try { venc.close(); } catch (e) {} throw new Error('cancelled'); }
        if (err) throw err;
        const t = i / fps;
        const s = Math.min(scene.tl.total, t * speed);
        r.render(ctx, w, h, scene, s, t, { pr: 1, playing: s < scene.tl.total });
        const ts = { timestamp: Math.round(i * dur), duration: Math.round(dur) };
        const frame = limited
          ? new VideoFrame(rgbaToI420(ctx.getImageData(0, 0, w, h).data, w, h, i420), { format: 'I420', codedWidth: w, codedHeight: h, colorSpace: LIMITED_709, ...ts })
          : new VideoFrame(c, ts);
        venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        frame.close();
        if (venc.encodeQueueSize > 6) await new Promise((res) => { const f = () => (venc.encodeQueueSize <= 3 ? res() : setTimeout(f, 1)); f(); });
        if (i % 5 === 0) { onProgress && onProgress(i / N); await new Promise((res) => setTimeout(res, 0)); }
      }
      await venc.flush(); venc.close();
      if (err) throw err;
      muxer.finalize();
      onProgress && onProgress(1);
      const type = pick.container === 'mp4' ? 'video/mp4' : 'video/webm';
      return { blob: new Blob([target.buffer], { type }), ext: pick.container, w, h, mime: `${pick.cfg.codec}${ac ? ' + ' + ac.codec : ''}`, encoder: 'WebCodecs', frames: N };
    })();
    return { promise, cancel() { cancelled = true; } };
  }

  // ---------- frames + audio + ffmpeg script (zip) ----------
  function wavFromBuffer(buf) {
    const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
    const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o, t) => [...t].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * ch * 2, true);
    const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++, o += 2) dv.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 0x7fff, true);
    return new Uint8Array(dv.buffer);
  }
  const estimateFramesMB = (w, h, frames, fmt) => Math.round((w * h * (fmt === 'png' ? 0.9 : 0.16) * frames) / 1e6);

  function exportFramesZip(scene, { size, speed = 1, fps = 30, music, frameFmt = 'jpg', ffmpeg, onProgress } = {}) {
    let cancelled = false;
    const promise = (async () => {
      const { w, h } = size;
      const D = scene.tl.total / speed, N = Math.round(D * fps);
      const zip = new FL.ZipWriter();
      const withAudio = wantsAudio(scene, music);
      if (withAudio) zip.add('audio.wav', wavFromBuffer(await renderMusic(scene, speed, D, music.volume)));
      const C = FL.ffmpegcmd, argv = C.buildArgs(ffmpeg, { fps, frameExt: frameFmt, hasAudio: withAudio });
      const cmd = C.toCommand(argv);
      zip.add('encode.sh', `#!/bin/sh\n# Encode the frames (and music) with your own ffmpeg install.\ncd "$(dirname "$0")"\n${cmd}\n`);
      zip.add('encode.bat', `@echo off\r\nrem Encode the frames (and music) with your own ffmpeg install.\r\ncd /d "%~dp0"\r\n${cmd.replace(/%/g, '%%')}\r\npause\r\n`);
      zip.add('README.txt', `Family Lifelines: frames package\n\n${N} frames at ${fps} fps (${w}x${h}), ${D.toFixed(2)} s${withAudio ? ', plus audio.wav (music already trimmed and faded)' : ''}.\n\nTo make the video, install ffmpeg (https://ffmpeg.org), then run encode.sh (macOS/Linux) or encode.bat (Windows), or:\n\n  ${cmd}\n`);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); const r = new FL.Renderer();
      const mime = frameFmt === 'png' ? 'image/png' : 'image/jpeg';
      for (let i = 0; i < N; i++) {
        if (cancelled) throw new Error('cancelled');
        const t = i / fps, s = Math.min(scene.tl.total, t * speed);
        r.render(ctx, w, h, scene, s, t, { pr: 1, playing: s < scene.tl.total });
        const blob = await new Promise((res) => c.toBlob(res, mime, 0.95));
        zip.add(`frames/f${String(i).padStart(5, '0')}.${frameFmt}`, new Uint8Array(await blob.arrayBuffer()));
        if (i % 5 === 0) onProgress && onProgress(i / N);
      }
      onProgress && onProgress(1);
      return { blob: zip.finish(), ext: 'zip', w, h, frames: N, command: cmd, encoder: 'frames' };
    })();
    return { promise, cancel() { cancelled = true; } };
  }

  /** What container/audio codec an export would use (for the Opus-in-MP4 hint). */
  let planCache = {};
  async function audioPlan(encoder) {
    if (planCache[encoder]) return planCache[encoder];
    let plan = null;
    if (encoder === 'webcodecs' && supportsWebCodecs()) {
      const v = await pickWebCodecs(1280, 720, 30, 4e6);
      const a = v ? await pickAudioCodec(v.container) : null;
      plan = v ? { container: v.container, audio: a ? (a.codec.startsWith('mp4a') ? 'aac' : 'opus') : null } : null;
    } else {
      const m = pickMime(true);
      plan = m ? { container: m.startsWith('video/mp4') ? 'mp4' : 'webm', audio: /mp4a/.test(m) ? 'aac' : /opus/.test(m) ? 'opus' : null } : null;
    }
    return (planCache[encoder] = plan);
  }

  FL.exporter = { SOFTWARE, withPngText, audioPlan, exportFramesZip, wavFromBuffer, estimateFramesMB, PRESETS, presetByKey, resolveSize, aspectLabel, videoWarning, bitrateFor, renderStill, savePNG, recordVideo, encodeWebCodecs, pickMime, supportsVideo, supportsWebCodecs, renderMusic };
})();
