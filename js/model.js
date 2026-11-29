/* model.js — data model (schema v2), validation, persistence, and the story timeline.
 * Everything stays in localStorage; nothing is sent anywhere.
 * Schema history: v1 (app 1.0/1.1) people = {name, role, birth, death}; v2 (1.2) adds
 * type, side, joined, ending (present|passed|drifted|reconnected), left, back. v1 files load fine.
 * 1.6 keeps schema v2 and adds optional fields: person.otherParent (child's other parent: null = auto,
 * a partner's id, or 'none') and settings storyOf, kinshipLines, parentsJoin, sway, imaginedFuture,
 * musicSource, chimes, closingTitle. Missing or invalid values fall back to the defaults.
 * 1.6.1: parentsJoin is now an amount 0..1 (default 0.3); a saved boolean loads as true → 0.3, false → 0.
 * 1.6.2: JSON exports include app: 'Lifelines' and publisher: 'PrimeCrew Software' (ignored on import).
 * 1.6.3: no schema change; fieldErrors() tells the editor which field each problem belongs to.
 * 2.0.0: no schema change; the guided setup (wizard.js) edits the same people and settings. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const { clamp, uid } = FL.util;
  const L = () => FL.layout;

  const VERSION = '2.0.0';
  const APP_NAME = 'Lifelines';
  const PUBLISHER = 'PrimeCrew Software';
  const SCHEMA = 2;
  const STORAGE_KEY = 'family-lifelines:v1'; // key kept so 1.0/1.1 data carries over
  const CURRENT_YEAR = new Date().getFullYear();
  const DEFAULT_CAPTION = 'Some walk with you for a while…\nOthers stay in your sky forever.';
  /** Ready-made closing words (title, line). Picking one fills the editable fields. */
  const CLOSING_WORDS = [
    ['Still part of the sky', 'Every light we lost is shining somewhere above us.'],
    ['Walking on ahead', 'They took the path first, and left the lamps lit for us.'],
    ['Never far', 'The people we love become the stars we find our way by.'],
    ['Every line a story', 'Some stayed for a season, some for a lifetime. Each one shaped ours.'],
    ['Thank you for the light', 'For every year you shared with us.'],
    ['Our constellation', 'Look up: everyone we have loved is still part of the picture.'],
    ['Until we meet again', 'The sky keeps a place for each of them.'],
    ['Love keeps no distance', 'Near or far, here or among the stars, still family.'],
  ];
  const YEARS_PER_SECOND = 1.5; // story pacing at 1.0× speed
  const FINALE_SECONDS = 7;     // gentle pull-back (+ caption "over the sky")
  const RISE_SECONDS = 2.4;     // how long a star takes to rise into the sky
  const DRIFT_YEARS = 3.5;      // how long a "drifted apart" line takes to leave the field (story years)
  const EASE_OUT_FRAC = 0.1;
  const JOIN_DEFAULT = 0.3;     // 1.6.1: how far parents' lines lean toward each other at a birth (0 = off, 1 = they meet)
  /** Parents' lines join amount 0..1. Older files saved a boolean: true → the default amount, false → 0. */
  function joinAmount(st) {
    const v = st ? st.parentsJoin : undefined;
    if (v === true || v === 'true') return JOIN_DEFAULT;
    if (v === false || v === 'false') return 0;
    const n = Number(v);
    return v == null || v === '' || !Number.isFinite(n) ? JOIN_DEFAULT : clamp(n, 0, 1);
  }    // last 10% of the story time decelerates into the end year

  const prefersReducedMotion = () =>
    !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function defaultSettings() {
    return {
      theme: 'neon', glow: 1, starDensity: 1, labelScale: 1, linePersist: 0, axisOpacity: 1, friendsFly: true,
      // 1.6: kinship lines between stars, parents' lines joining at a birth, gentle sway, imagined future years
      kinshipLines: true, parentsJoin: JOIN_DEFAULT, sway: 1, imaginedFuture: false,
      storyOf: null, // "Whose story": a person's id, or null for Me
      showLabels: true, showDetails: true, showScale: true, scaleMode: 'age',
      shootingStars: true, reduceMotion: prefersReducedMotion(),
      layout: 'auto', showFriends: true,
      // story & playback
      startYear: null, presentYear: CURRENT_YEAR, endYear: null, speed: 1, fitDuration: false, fitSeconds: 60, autoPacing: true,
      finaleZoom: true, endFade: true, fadeColor: '#000000', fadeSeconds: 3,
      // caption
      caption: DEFAULT_CAPTION, closingTitle: '', captionMode: 'end', captionColor: '#e9ecff', captionFont: 'serif', captionSize: 1,
      captionWeight: 'regular', captionItalic: true, captionAlign: 'center', captionY: null, captionEffect: 'shadow',
      captionHold: 4, captionFadeIn: 1.5, captionFadeOut: 1.5,
      // render size (used for PNG + video, previewed on the canvas)
      renderPreset: 'fhd', customW: 1920, customH: 1080, customLock: true,
      videoFps: 30, videoQuality: 'high', showFrame: true, encoder: 'webcodecs', pixFmt: 'yuv420p', frameFmt: 'jpg',
      ffmpeg: Object.assign({}, FL.ffmpegcmd ? FL.ffmpegcmd.DEFAULTS : {}),
      // music (the file itself lives in IndexedDB, never in JSON exports)
      musicSource: 'file', chimes: false, // 'none' | 'ambient' (built in, generated) | 'file' (your own audio)
      musicVolume: 0.8, musicLoop: true, musicName: null, musicFadeIn: 0, musicOffset: 0, musicFadeOut: 3, musicEnd: 'end',
    };
  }

  function makePerson(fields = {}) {
    const p = Object.assign({ id: uid(), name: '', role: 'Mom', customRole: '', type: null, side: 'auto', birth: null, joined: null, ending: 'present', death: null, left: null, back: null, together: null, via: null, otherParent: null, color: null, colorIdx: 0 }, fields);
    if (!p.type) p.type = L().roleInfo(p.role).type;
    if (p.death != null && p.ending === 'present') p.ending = 'passed';
    return p;
  }

  /** Example family (clearly labelled as example data in the UI). */
  function sampleFamily() {
    const list = [
      { role: 'Me', birth: 1985 },
      { role: 'Wife', birth: 1987, joined: 2009 },
      { role: 'Son', birth: 2016 },
      { role: 'Mom', birth: 1958 },
      { role: 'Dad', birth: 1955, ending: 'passed', death: 2019 },
      { role: 'Maternal Grandma', birth: 1931, ending: 'passed', death: 2015 },
      { role: 'Maternal Grandpa', birth: 1929, ending: 'passed', death: 2003 },
      { role: 'Paternal Grandma', birth: 1933, ending: 'passed', death: 2021 },
      { role: 'Paternal Grandpa', birth: 1928, ending: 'passed', death: 2008 },
      { name: 'Uncle Rick', role: 'Uncle', side: 'dad', birth: 1961, ending: 'drifted', left: 2006 },
      { name: 'Lena', role: 'Sister', birth: 1989, ending: 'reconnected', left: 2012, back: 2018 },
      { name: 'Sam', role: 'Best friend', birth: 1984, joined: 1997, ending: 'passed', death: 2020 },
      { name: 'Alex', role: 'Friend', joined: 2001, ending: 'drifted', left: 2013 },
    ];
    const colors = { Me: 2, Wife: 3, Son: 4, Mom: 1, Dad: 5, 'Maternal Grandma': 0, 'Maternal Grandpa': 10, 'Paternal Grandma': 7, 'Paternal Grandpa': 6, Uncle: 9, Sister: 8, 'Best friend': 11, Friend: 7 };
    // Default example is just the first six people; ?sample=full loads everyone (used by the tests).
    const full = typeof location !== 'undefined' && /[?&]sample=full/.test(location.search);
    return (full ? list : list.slice(0, 6)).map((f) => makePerson(Object.assign({ colorIdx: colors[f.role] ?? 0 }, f)));
  }

  const SHORT = { 'Maternal Grandma': 'Grandma', 'Maternal Grandpa': 'Grandpa', 'Paternal Grandma': 'Grandma', 'Paternal Grandpa': 'Grandpa' };
  const roleLabel = (p) => (p.role === 'Custom' ? (p.customRole || '').trim() || 'Someone' : p.role);
  const shortRole = (p) => SHORT[p.role] || roleLabel(p);
  const displayName = (p) => (p.name || '').trim() || shortRole(p);
  const isInt = (v) => Number.isInteger(v);
  const startOf = (p) => (isInt(p.joined) ? p.joined : p.birth);
  /** Labels the "joined" field by type. */
  const joinedLabel = (p) => (p.type === 'partner' ? 'Marriage / met year' : 'Joined my sky');
  const needsJoined = (p) => !L().roleInfo(p.role).blood || ['partner', 'friend', 'acquaintance', 'other'].includes(p.type);

  /** 1.6.3: every problem with the field it belongs to: [{ f: 'birth' | 'joined' | …, msg }]. */
  function fieldErrors(p, presentYear, people) {
    const errs = [];
    let F = null; // the field the next problem belongs to
    const add = (f, msg) => errs.push({ f, msg }), E = { push: (msg) => add(F, msg) };
    const yr = (v, what, f) => { if (v == null) return; F = f; if (!isInt(v)) E.push(`${what} should be a whole year.`); else if (v < 1800 || v > presentYear) E.push(`${what} should be between 1800 and ${presentYear}.`); };
    yr(p.birth, 'Birth year', 'birth'); yr(p.joined, 'The joined year', 'joined'); yr(p.together, 'The year they got together', 'together');
    F = 'birth';
    if (p.role === 'Me' && !isInt(p.birth)) E.push('Add your birth year. Your age is measured from it.');
    else if (!isInt(p.birth) && !isInt(p.joined)) E.push(needsJoined(p) ? `Add a birth year or a ${joinedLabel(p).toLowerCase()}.` : 'Add a birth year.');
    if (isInt(p.birth) && isInt(p.joined) && p.joined < p.birth) add('joined', 'They can’t join your sky before they were born.');
    const st = startOf(p);
    if (p.ending === 'passed') {
      F = 'death';
      if (!isInt(p.death)) E.push('Add the year of passing (or the age).');
      else {
        yr(p.death, 'Year of passing', 'death'); F = 'death';
        if (isInt(st) && p.death < st) E.push(isInt(p.birth) && p.death < p.birth ? 'Year of passing can’t be before birth.' : 'Year of passing can’t be before they joined your sky.');
        if (isInt(p.birth) && p.death - p.birth > 130) E.push('That’s a very long life. Please check the years.');
      }
    }
    if (p.ending === 'drifted' || p.ending === 'reconnected') {
      F = 'left';
      if (!isInt(p.left)) E.push('Add the year they left your sky.');
      else { yr(p.left, 'The year they left', 'left'); F = 'left'; if (isInt(st) && p.left < st) E.push('They can’t leave before they joined.'); }
      if (p.ending === 'reconnected' && p.back != null) {
        yr(p.back, 'The year they came back', 'back'); F = 'back';
        if (isInt(p.left) && isInt(p.back) && p.back < p.left) E.push('“Back in my sky” should be after the year they left.');
      }
    }
    if (p.role === 'Me' && people) {
      const firstMe = people.find((q) => q.role === 'Me');
      F = 'role';
      if (firstMe && firstMe.id !== p.id) E.push('Only one person can be “Me”.');
    }
    return errs;
  }
  /** Returns an array of gentle, human-readable problems (empty = valid). */
  function validatePerson(p, presentYear, people) { return fieldErrors(p, presentYear, people).map((e) => e.msg); }

  function nextColorIdx(people) {
    const used = new Set(people.map((p) => p.colorIdx));
    for (let i = 0; i < 64; i++) if (!used.has(i)) return i;
    return people.length;
  }

  // ---------- persistence ----------
  function serialize(state) {
    // 2.0: fields this version doesn't know (from a newer app or another tool) are written back unchanged
    return Object.assign({}, state.extra || {}, { app: APP_NAME, publisher: PUBLISHER, version: SCHEMA, appVersion: VERSION, savedAt: new Date().toISOString(), isSample: !!state.isSample, people: state.people, settings: state.settings });
  }
  function sanitizeYear(v) { const n = Number(v); return v === null || v === '' || v === undefined || !Number.isFinite(n) ? null : Math.round(n); }
  /** Accepts parsed JSON (schema v1 or v2), returns a clean state or throws a friendly Error. */
  function deserialize(obj) {
    if (!obj || typeof obj !== 'object' || !Array.isArray(obj.people)) throw new Error('This file doesn’t look like a Family Lifelines file.');
    const ver = Number(obj.version) || 1;
    if (ver > SCHEMA) console.warn(`File is from a newer version (schema ${ver}); loading what we understand.`);
    const ROLES = L().ROLES;
    const legacyRole = { Grandma: 'Grandma', Grandpa: 'Grandpa' };
    const PERSON_KEYS = new Set(['id', 'name', 'role', 'customRole', 'type', 'side', 'birth', 'joined', 'death', 'ending', 'left', 'back', 'together', 'via', 'otherParent', 'color', 'colorIdx']);
    const unknown = (o, known) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => !known.has(k) && !k.startsWith('_') && k !== '__proto__'));
    const people = obj.people.slice(0, 80).map((p, i) => {
      const role = ROLES.includes(p.role) ? p.role : legacyRole[p.role] || 'Custom';
      const death = sanitizeYear(p.death);
      const endings = Object.keys(L().ENDINGS);
      return Object.assign(unknown(p, PERSON_KEYS), makePerson({
        id: typeof p.id === 'string' ? p.id : uid(),
        name: String(p.name || '').slice(0, 40), role,
        customRole: String(p.customRole || (ROLES.includes(p.role) ? '' : p.role || '')).slice(0, 30),
        type: Object.keys(L().TYPES).includes(p.type) ? p.type : null,
        side: Object.keys(L().SIDES).includes(p.side) ? p.side : 'auto',
        birth: sanitizeYear(p.birth), joined: sanitizeYear(p.joined), death,
        ending: endings.includes(p.ending) ? p.ending : death != null ? 'passed' : 'present',
        left: sanitizeYear(p.left), back: sanitizeYear(p.back), together: sanitizeYear(p.together), via: typeof p.via === 'string' && p.via ? p.via : null,
        otherParent: typeof p.otherParent === 'string' && p.otherParent ? p.otherParent.slice(0, 40) : null,
        color: typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : null,
        colorIdx: Number.isInteger(p.colorIdx) ? p.colorIdx : i,
      }));
    });
    const settings = Object.assign(defaultSettings(), obj.settings || {});
    if (ver < 2) {
      // 1.x: real-time recording was the default and the fade was a fixed 2.5 s to near-black.
      if (settings.encoder === 'mediarecorder') settings.encoder = 'webcodecs';
      if (settings.musicFadeOut == null) settings.musicFadeOut = 3;
    }
    if (!FL.themes[settings.theme]) settings.theme = 'neon';
    cleanSettings(settings, people);
    settings.ffmpeg = Object.assign({}, defaultSettings().ffmpeg, settings.ffmpeg || {});
    const TOP_KEYS = new Set(['app', 'publisher', 'version', 'appVersion', 'savedAt', 'isSample', 'people', 'settings']);
    const extra = Object.fromEntries(Object.entries(obj).filter(([k]) => !TOP_KEYS.has(k) && k !== '__proto__'));
    return { people, settings, isSample: !!obj.isSample, extra };
  }
  /** 1.6 options: type-check and default them (older files simply don't have them). */
  function cleanSettings(st, people) {
    const d = defaultSettings();
    st.parentsJoin = joinAmount(st);
    ['kinshipLines', 'imaginedFuture', 'chimes'].forEach((k) => { if (typeof st[k] !== 'boolean') st[k] = d[k]; });
    st.sway = Number.isFinite(Number(st.sway)) ? clamp(Number(st.sway), 0, 2) : d.sway;
    if (!['none', 'ambient', 'file'].includes(st.musicSource)) st.musicSource = d.musicSource;
    st.closingTitle = typeof st.closingTitle === 'string' ? st.closingTitle.slice(0, 80) : '';
    if (typeof st.storyOf !== 'string' || !st.storyOf || (people && !people.some((p) => p.id === st.storyOf && p.role !== 'Me'))) st.storyOf = null;
    if (people) people.forEach((p) => { if (p.otherParent && p.otherParent !== 'none' && !people.some((q) => q.id === p.otherParent)) p.otherParent = null; });
    return st;
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return deserialize(JSON.parse(raw));
    } catch (e) { console.warn('Could not read saved family, starting with the example.', e); }
    return null;
  }
  function save(state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize(state))); return true; }
    catch (e) { console.warn('Saving failed', e); return false; }
  }

  // ---------- timeline ----------
  /** Eased stop: constant speed, then a linear slow-down over the last EASE_OUT_FRAC of time. */
  const A = EASE_OUT_FRAC, V = 1 / (1 - A / 2);
  function easeStop(p) { p = clamp(p); if (p <= 1 - A) return V * p; const q = p - (1 - A); return V * (1 - A) + V * (q - (q * q) / (2 * A)); }
  function easeStopInv(g) { g = clamp(g); if (g <= V * (1 - A)) return g / V; const r = g - V * (1 - A); const q = A * (1 - Math.sqrt(Math.max(0, 1 - (2 * r) / (V * A)))); return 1 - A + q; }

  /** Durations of the fixed (non-year) parts, in seconds. */
  function fixedParts(s) {
    const capAfter = s.captionMode === 'after' && ((s.caption || '').trim() || (s.closingTitle || '').trim());
    const fadeS = s.endFade !== false || capAfter ? clamp(Number(s.fadeSeconds) || 3, 0.5, 10) : 0;
    const capS = capAfter ? clamp(Number(s.captionFadeIn) || 0, 0, 10) + clamp(Number(s.captionHold) || 4, 1, 30) + clamp(Number(s.captionFadeOut) || 0, 0, 10) : 0;
    return { finaleS: FINALE_SECONDS, fadeS, capS, capAfter: !!capAfter };
  }


  /** Parents-meeting animation: when Mom/Dad have a "got together" year and Me is born later, their lines
   *  drift toward the center, run side by side, then ease back out as Me's family grows. */
  function parentsMeeting(people) {
    const me = people.find((p) => p.role === 'Me'), mom = people.find((p) => p.role === 'Mom'), dad = people.find((p) => p.role === 'Dad');
    if (!me || !mom || !dad || !isInt(me.birth)) return null;
    const T = isInt(dad.together) ? dad.together : isInt(mom.together) ? mom.together : null;
    if (T == null || T > me.birth) return null;
    return { T, B: me.birth, ids: [mom.id, dad.id], momId: mom.id, dadId: dad.id };
  }

  /** Auto pacing: a monotone warp year → 0..1 progress that spends more time around life events
   *  (births, passings, joining/leaving, parents meeting) and less in quiet stretches. */
  function makePacing(people, meeting, start, end, enabled) {
    const N = 600, years = end - start;
    const ev = [];
    const add = (yr, a) => { if (isInt(yr) && yr >= start - 2 && yr <= end + 2) ev.push([yr, a]); };
    for (const p of people) {
      add(startOf(p), p.role === 'Me' ? 5 : 2);
      if (p.ending === 'passed') add(p.death, 3);
      if (p.ending === 'drifted' || p.ending === 'reconnected') add(p.left, 2);
      if (p.ending === 'reconnected') add(p.back, 2);
    }
    if (meeting) add(meeting.T, 2);
    const w = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const yr = start + (years * i) / N;
      let b = 0;
      if (enabled) for (const [e, a] of ev) { const d = (yr - e) / 1.4; if (Math.abs(d) < 4) b += a * Math.exp(-d * d); }
      w[i] = 1 + Math.min(b, 6);
    }
    const cum = new Float64Array(N + 1);
    for (let i = 1; i <= N; i++) cum[i] = cum[i - 1] + (w[i - 1] + w[i]) / 2;
    const total = cum[N], mean = total / N;
    const warp = (yr) => { const x = clamp((yr - start) / years) * N, i = Math.min(N - 1, Math.floor(x)); return (cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / total; };
    const unwarp = (g) => { const target = clamp(g) * total; let lo = 0, hi = N; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= target) lo = mid; else hi = mid; } const f = cum[lo + 1] > cum[lo] ? (target - cum[lo]) / (cum[lo + 1] - cum[lo]) : 0; return start + (years * (lo + f)) / N; };
    return { warp, unwarp, mean };
  }

  /** Builds the scene used by the renderer: valid people, layout, timing (all in real seconds). */
  function buildScene(state) {
    const s = state.settings;
    let present = clamp(Math.round(s.presentYear || CURRENT_YEAR), 1850, 2200);
    // The story can't end before the latest year anyone entered, so a too-early "present year" never hides people.
    const yearsUsed = [];
    for (const p of state.people) for (const k of ['birth', 'joined', 'death', 'left', 'back', 'together']) if (isInt(p[k]) && p[k] <= CURRENT_YEAR + 1) yearsUsed.push(p[k]);
    if (yearsUsed.length) present = Math.max(present, Math.min(2200, Math.max(...yearsUsed)));
    // A person appears as soon as their start year is valid. While an ending (passed / drifted / back) is
    // still being filled in, they are drawn as "still here" so the sky updates as you build.
    let people = [];
    for (const p of state.people) {
      if (validatePerson(p, present, state.people).length === 0) { people.push(p); continue; }
      const endMissing = (p.ending === 'passed' && p.death == null) || ((p.ending === 'drifted' || p.ending === 'reconnected') && p.left == null);
      if (endMissing) {
        const q = Object.assign({}, p, { ending: 'present', death: null, left: null, back: null });
        if (validatePerson(q, present, state.people).length === 0) people.push(q);
      }
    }
    if (s.showFriends === false) people = people.filter((p) => !L().isFriendLike(p));
    // Family ties (from the roles) → parents' lines joining at births, kinship lines, "Whose story".
    const kin = FL.kin ? FL.kin.build(people) : { parents: new Map(), partners: [] };
    let storyOf = null;
    if (s.storyOf && FL.kin) {
      const retold = FL.kin.retell(people, kin, s.storyOf);
      if (retold) { people = retold; storyOf = s.storyOf; }
    }
    const births = FL.kin && joinAmount(s) > 0 ? FL.kin.births(people, kin) : [];
    const me = people.find((p) => p.role === 'Me') || null;
    const minStart = people.length ? Math.min(...people.map(startOf)) : present - 30;
    let end = isInt(s.endYear) ? clamp(s.endYear, present - 200, present + 60) : present;
    let start;
    if (isInt(s.startYear)) start = s.startYear;
    else start = minStart - 1; // the story opens one year before the earliest person (e.g. a parent or grandparent)
    start = clamp(start, 1800, end - 3);
    end = Math.max(end, start + 3);
    const years = end - start;
    const fx = fixedParts(s);
    const fitTarget = clamp(Number(s.fitSeconds) || 60, 10, 300);
    // Short fitted videos get a shorter pull-back so the total length is still honoured.
    if (s.fitDuration) fx.finaleS = clamp((fitTarget - fx.fadeS - fx.capS) * 0.35, 1.5, FINALE_SECONDS);
    const fixed = fx.finaleS + fx.fadeS + fx.capS;
    const speed = clamp(Number(s.speed) || 1, 0.2, 2);
    const pace = makePacing(people, parentsMeeting(people), start, end, s.autoPacing !== false);
    // Auto pacing keeps quiet stretches at the chosen speed, so the story gets a little longer (up to 1.8x) instead of faster.
    const storyS = s.fitDuration ? Math.max(3, fitTarget - fixed) : (years / (YEARS_PER_SECOND * speed)) * Math.min(1.8, pace.mean);
    const rate = years / storyS; // average years per second
    const holdEnd = storyS + fx.finaleS, fadeEnd = holdEnd + fx.fadeS, total = fadeEnd + fx.capS;
    const cin = clamp(Number(s.captionFadeIn) || 0, 0, 10), chold = clamp(Number(s.captionHold) || 4, 1, 30), cout = clamp(Number(s.captionFadeOut) || 0, 0, 10);
    const tl = {
      start, end, present, years, rate, storyS, finaleS: fx.finaleS, fadeS: fx.fadeS, capS: fx.capS, holdEnd, fadeEnd, total,
      riseS: RISE_SECONDS, driftYears: DRIFT_YEARS, fitTooShort: s.fitDuration && fitTarget - fixed < 3,
      musicEndAt: s.musicEnd === 'fade' ? fadeEnd : total,
      yearAt: (t) => pace.unwarp(easeStop(t / storyS)),
      timeOfYear: (y) => easeStopInv(pace.warp(y)) * storyS,
      finaleAt: (t) => clamp((t - storyS) / fx.finaleS),
      endFadeAt: (t) => (fx.fadeS ? clamp((t - holdEnd) / fx.fadeS) : 0),
      /** caption "after the fade-out": 0..1 alpha */
      captionAfterAt: (t) => {
        if (!fx.capS) return 0;
        const u = t - fadeEnd;
        if (u < 0) return 0;
        if (u < cin) return u / cin;
        if (u < cin + chold) return 1;
        return cout ? clamp(1 - (u - cin - chold) / cout) : 0;
      },
    };
    const layout = L().computeLayout(people, s.layout === 'manual' ? 'manual' : 'auto');
    return { people, me, kin, births, storyOf, meeting: parentsMeeting(people), hidden: state.people.length - people.length, settings: s, theme: FL.themes[s.theme] || FL.themes.neon, tl, layout };
  }

  // ---------- settings files (.json / .ini) ----------
  function settingsToJSON(settings) { return JSON.stringify({ app: 'family-lifelines-settings', publisher: PUBLISHER, version: SCHEMA, appVersion: VERSION, settings }, null, 2); }
  function settingsToINI(settings) {
    const lines = ['; Family Lifelines settings', '[family-lifelines]'];
    Object.entries(settings).forEach(([k, v]) => (v && typeof v === 'object' ? Object.entries(v).map(([k2, v2]) => [`${k}.${k2}`, v2]) : [[k, v]]).forEach(([k, v]) => lines.push(`${k}=${v == null ? '' : String(v).replace(/\\/g, '\\\\').replace(/\n/g, '\\n')}`)));
    return lines.join('\n') + '\n';
  }
  /** Parse .json (settings file or full family file) or .ini → merged, type-checked settings. */
  function parseSettings(text) {
    const def = defaultSettings();
    let raw = {};
    const t = text.trim();
    if (t.startsWith('{')) { const o = JSON.parse(t); raw = o.settings || o; }
    else {
      t.split(/\r?\n/).forEach((line) => {
        const m = line.match(/^\s*([A-Za-z][\w.]*)\s*=\s*(.*?)\s*$/); if (!m) return;
        const val = m[2].replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
        const [k1, k2] = m[1].split('.');
        if (k2) (raw[k1] = raw[k1] || {})[k2] = val; else raw[k1] = val;
      });
    }
    const out = {};
    Object.keys(def).forEach((k) => {
      if (!(k in raw)) return;
      const v = raw[k], d = def[k];
      if (k === 'parentsJoin') out[k] = joinAmount({ parentsJoin: v });
      else if (typeof d === 'boolean') out[k] = v === true || v === 'true' || v === '1';
      else if (typeof d === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = n; }
      else if (k === 'storyOf') out[k] = typeof v === 'string' && v && v !== 'null' ? v : null;
      else if (d === null && k !== 'musicName') out[k] = v === '' || v == null || v === 'null' ? null : (Number.isFinite(Number(v)) ? Number(v) : null);
      else if (k === 'musicName') out[k] = v && v !== 'null' ? v : null;
      else if (d && typeof d === 'object') { if (v && typeof v === 'object') out[k] = FL.ffmpegcmd ? FL.ffmpegcmd.normalize(Object.fromEntries(Object.entries(v).map(([a, b]) => [a, b === 'true' ? true : b === 'false' ? false : b]))) : v; }
      else out[k] = String(v);
    });
    if (!Object.keys(out).length) throw new Error('No settings found in that file.');
    return out;
  }

  FL.model = { VERSION, APP_NAME, PUBLISHER, SCHEMA, CLOSING_WORDS, settingsToJSON, settingsToINI, parseSettings, STORAGE_KEY, CURRENT_YEAR, DEFAULT_CAPTION, get ROLES() { return FL.layout.ROLES; }, defaultSettings, joinAmount, JOIN_DEFAULT, makePerson, sampleFamily, roleLabel, shortRole, displayName, startOf, joinedLabel, needsJoined, validatePerson, fieldErrors, nextColorIdx, serialize, deserialize, cleanSettings, load, save, buildScene, fixedParts, easeStop, easeStopInv };
})();
