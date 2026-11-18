/* ffmpegcmd.js — "Advanced" native ffmpeg options.
 * The in-browser encoders don't use ffmpeg. These options build the equivalent
 * ffmpeg command for a frames + audio package, which you encode with your own
 * ffmpeg install (encode.sh / encode.bat are included in the zip). */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});

  const DEFAULTS = { container: 'mp4', vcodec: 'libx264', crf: 20, preset: 'slow', pixFmt: 'yuv420p', acodec: 'aac', abitrate: 192, faststart: true, extra: '' };
  const PRESETS = {
    social: { label: 'Social (H.264 CRF 20, yuv420p, faststart)', v: { container: 'mp4', vcodec: 'libx264', crf: 20, preset: 'slow', pixFmt: 'yuv420p', acodec: 'aac', abitrate: 192, faststart: true } },
    max: { label: 'Max quality (H.264 CRF 14, veryslow)', v: { container: 'mp4', vcodec: 'libx264', crf: 14, preset: 'veryslow', pixFmt: 'yuv420p', acodec: 'aac', abitrate: 320, faststart: true } },
    small: { label: 'Small file (H.265 CRF 28)', v: { container: 'mp4', vcodec: 'libx265', crf: 28, preset: 'medium', pixFmt: 'yuv420p', acodec: 'aac', abitrate: 128, faststart: true } },
    webm: { label: 'Web (VP9 CRF 32, Opus)', v: { container: 'webm', vcodec: 'libvpx-vp9', crf: 32, preset: 'good', pixFmt: 'yuv420p', acodec: 'libopus', abitrate: 160, faststart: false } },
  };
  const VCODECS = { libx264: ['mp4', 'mov', 'mkv'], libx265: ['mp4', 'mov', 'mkv'], 'libvpx-vp9': ['webm', 'mkv', 'mp4'], 'libaom-av1': ['mp4', 'webm', 'mkv'], prores_ks: ['mov'] };
  const ACODECS = { aac: ['mp4', 'mov', 'mkv'], libopus: ['webm', 'mkv', 'mp4'], libmp3lame: ['mp4', 'mov', 'mkv'], pcm_s16le: ['mov', 'mkv'] };
  const X26X_PRESETS = ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow'];
  // Flags the package would break on: we provide inputs, output and frame rate ourselves.
  const BLOCKED = new Set(['-i', '-f', '-y', '-n', '-framerate', '-r', '-filter_complex', '-map', '-c', '-codec', '-c:v', '-c:a', '-vcodec', '-acodec']);

  /** Shell-ish tokenizer with quotes. Returns { tokens, errors, warnings }. */
  function parseExtra(text) {
    const tokens = [], errors = [], warnings = [];
    const src = String(text || '').trim();
    if (!src) return { tokens, errors, warnings };
    if (/[;&|`$<>\\]/.test(src)) errors.push('Shell characters (; & | ` $ < > \\) aren’t allowed. Only plain ffmpeg arguments.');
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g; let m;
    while ((m = re.exec(src))) tokens.push(m[1] ?? m[2] ?? m[3]);
    tokens.forEach((t, i) => {
      if (BLOCKED.has(t)) errors.push(`“${t}” is set by the app (inputs, codecs, frame rate and output). Use the fields above instead.`);
      if (i === tokens.length - 1 && t.startsWith('-') && !/^-(an|sn|dn|shortest)$/.test(t)) warnings.push(`“${t}” is the last argument. Does it need a value?`);
    });
    return { tokens, errors, warnings };
  }

  function normalize(o) {
    const v = Object.assign({}, DEFAULTS, o || {});
    v.crf = Math.max(0, Math.min(63, Math.round(Number(v.crf)) || DEFAULTS.crf));
    v.abitrate = Math.max(32, Math.min(512, Math.round(Number(v.abitrate)) || 192));
    if (!VCODECS[v.vcodec]) v.vcodec = DEFAULTS.vcodec;
    if (!ACODECS[v.acodec]) v.acodec = DEFAULTS.acodec;
    return v;
  }

  function issues(o) {
    const v = normalize(o), list = [];
    if (!VCODECS[v.vcodec].includes(v.container)) list.push(`${v.vcodec} doesn’t fit in .${v.container}. Try ${VCODECS[v.vcodec].join(' / ')}.`);
    if (!ACODECS[v.acodec].includes(v.container)) list.push(`${v.acodec} audio doesn’t fit in .${v.container}. Try ${ACODECS[v.acodec].join(' / ')}.`);
    if (v.pixFmt !== 'yuv420p' && /x26|vp9|av1/.test(v.vcodec)) list.push('Only yuv420p plays everywhere (phones, social sites, QuickTime).');
    return list;
  }

  /** Build argv for the native command. */
  function buildArgs(o, { fps, frameExt, hasAudio, out }) {
    const v = normalize(o);
    const a = ['ffmpeg', '-y', '-framerate', String(fps), '-i', `frames/f%05d.${frameExt}`];
    if (hasAudio) a.push('-i', 'audio.wav');
    a.push('-c:v', v.vcodec);
    if (v.vcodec === 'libvpx-vp9' || v.vcodec === 'libaom-av1') a.push('-crf', String(v.crf), '-b:v', '0');
    else if (v.vcodec !== 'prores_ks') a.push('-crf', String(v.crf));
    if (/libx26/.test(v.vcodec)) a.push('-preset', X26X_PRESETS.includes(v.preset) ? v.preset : 'medium');
    if (v.vcodec === 'libvpx-vp9') a.push('-deadline', v.preset === 'best' ? 'best' : 'good', '-row-mt', '1');
    if (v.vcodec === 'libx265') a.push('-tag:v', 'hvc1');
    a.push('-vf', 'scale=out_color_matrix=bt709:out_range=tv'); // RGB frames → BT.709 limited range
    a.push('-pix_fmt', v.vcodec === 'prores_ks' ? 'yuv422p10le' : v.pixFmt, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv');
    if (hasAudio) a.push('-c:a', v.acodec, ...(v.acodec === 'pcm_s16le' ? [] : ['-b:a', `${v.abitrate}k`]), '-shortest');
    if (v.faststart && ['mp4', 'mov'].includes(v.container)) a.push('-movflags', '+faststart');
    a.push(...parseExtra(v.extra).tokens);
    a.push('-metadata', 'comment=Lifelines by PrimeCrew Software', '-metadata', 'encoder=Lifelines by PrimeCrew Software');
    a.push(out || `family-lifelines.${v.container}`);
    return a;
  }
  const quote = (t) => (/^[\w@%+=:,./-]+$/.test(t) ? t : `"${t.replace(/"/g, '\\"')}"`);
  const toCommand = (argv) => argv.map(quote).join(' ');

  FL.ffmpegcmd = { DEFAULTS, PRESETS, VCODECS, ACODECS, X26X_PRESETS, parseExtra, normalize, issues, buildArgs, toCommand };
})();
