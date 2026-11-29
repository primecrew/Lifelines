/* wizard.js — 2.0 guided setup: nine gentle steps over the same `app.state` (same JSON schema).
 * It only edits people and settings and calls app.commit(); the full editor (ui.js) stays available on
 * every step ("Advanced · Open full editor"). Reopening a saved sky or an imported file shows a summary
 * with one card per step. `?editor=1` opens straight in the full editor (handy for power users and tests). */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const numOrNull = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
  const isInt = Number.isInteger;
  const M = () => FL.model, L = () => FL.layout, K = () => FL.kin;

  const STEPS = [
    { id: 'welcome', title: 'Welcome' },
    { id: 'you', title: 'You' },
    { id: 'family', title: 'Family' },
    { id: 'connections', title: 'Connections' },
    { id: 'events', title: 'Life events' },
    { id: 'look', title: 'Look & feel' },
    { id: 'music', title: 'Music & words' },
    { id: 'preview', title: 'Preview' },
    { id: 'export', title: 'Export' },
  ];
  const idx = (id) => STEPS.findIndex((s) => s.id === id);

  // Quick-add chips: [label, role]. Type and side follow from the role.
  const CHIPS = [['Mom', 'Mom'], ['Dad', 'Dad'], ['Partner', 'Partner'], ['Child', 'Child'], ['Sibling', 'Sibling'], ['Grandparent', 'Grandma'], ['Pet', 'Pet'], ['Friend', 'Friend']];
  const LOOKS = [
    { id: 'starry', name: 'Starry night', note: 'Deep blue sky, bright lines', s: { theme: 'neon', glow: 1, sway: 1, starDensity: 1, shootingStars: true } },
    { id: 'dawn', name: 'Soft dawn', note: 'Pastel colors, gentle glow', s: { theme: 'pastel', glow: 0.8, sway: 0.8, starDensity: 0.8, shootingStars: true } },
    { id: 'gold', name: 'Gold & blue', note: 'Warm and classic', s: { theme: 'goldblue', glow: 1.2, sway: 0.6, starDensity: 1.2, shootingStars: true } },
    { id: 'quiet', name: 'Quiet', note: 'Black and white, very still', s: { theme: 'mono', glow: 0.6, sway: 0.2, starDensity: 0.7, shootingStars: false } },
  ];
  const ENDING_WORDS = { present: 'Still here', passed: 'Passed away', drifted: 'Drifted apart', reconnected: 'Reconnected' };

  let app, cur = null; // current step id, or 'summary'
  const editorOnly = new URLSearchParams(location.search).get('editor') === '1';

  // ---------- helpers over the state ----------
  const people = () => app.state.people;
  const st = () => app.state.settings;
  const me = () => people().find((p) => p.role === 'Me');
  const others = () => people().filter((p) => p.role !== 'Me');
  const present = () => app.scene.tl.present;
  const errsOf = (p) => M().fieldErrors(p, present(), people());
  const nameOf = (p) => M().displayName(p);
  function edited(p) { app.state.isSample = false; app.commit(); if (p && FL.ui.noteEdit) FL.ui.noteEdit(p.id); }
  function ensureMe() {
    if (me()) return me();
    const p = M().makePerson({ role: 'Me', colorIdx: 2 });
    people().unshift(p); edited(p); return p;
  }
  const yearField = (p) => (M().needsJoined(p) ? 'joined' : 'birth');
  const yearLabel = (p) => (yearField(p) === 'joined' ? (p.type === 'pet' ? 'Year they joined' : 'Year you met') : 'Born');

  /** What the Connections step needs to ask (only when the automatic choice could be wrong). */
  function connections() {
    const P = people(), partners = K().partnersOfMe(P), out = [];
    P.forEach((p) => {
      if (K().isChildRole(p) && partners.length >= 2) out.push({ kind: 'otherParent', p });
      if (p.type !== 'pet' && L().sideOf(p) === 'partner' && P.filter((q) => q.type === 'partner' && q.id !== p.id).length >= 2) out.push({ kind: 'via', p });
      if (p.type === 'pet') out.push({ kind: 'owner', p });
    });
    const mom = P.find((p) => p.role === 'Mom'), dad = P.find((p) => p.role === 'Dad');
    if (mom && dad) out.push({ kind: 'together', mom, dad });
    return out;
  }
  const opt = (v, label, curV) => `<option value="${esc(v)}"${v === curV ? ' selected' : ''}>${esc(label)}</option>`;
  const errList = (list) => (list.length ? `<span class="wz-err" role="alert">${list.map((e) => esc(e.msg)).join(' ')}</span>` : '');

  // ---------- steps ----------
  const R = {};

  R.welcome = () => `
    <h2 id="wz-title" tabindex="-1">Welcome to Lifelines</h2>
    <p>The people in your life, as glowing lines in a night sky. Some walk with you for a while; others stay in your sky forever.</p>
    <p class="wz-privacy">🔒 Everything stays on this device. Nothing is uploaded.</p>
    <div class="wz-choices">
      ${FL.ui.hasOwnData() ? `<button id="wz-continue" class="wz-choice primary" type="button"><b>Continue with my sky</b><small>${others().length + 1} people, saved on this device.</small></button>` : ''}
      <button id="gs-me" class="wz-choice${FL.ui.hasOwnData() ? '' : ' primary'}" type="button"><b>Start with me</b><small>A fresh, quiet sky. You add the people.</small></button>
      <button id="gs-example" class="wz-choice" type="button"><b>See the example</b><small>Example data, not a real family.</small></button>
      <button id="gs-import" class="wz-choice" type="button"><b>Import a file</b><small>A Lifelines backup (.json) from this or another device.</small></button>
    </div>`;
  const B = {};
  B.welcome = (root) => {
    const c = $('#wz-continue', root); if (c) c.onclick = () => go('summary');
    $('#gs-me', root).onclick = () => { FL.ui.startFresh(); };
    $('#gs-example', root).onclick = () => { if (app.state.isSample) { app.replay(); go('preview'); } else FL.ui.loadExample(); };
    $('#gs-import', root).onclick = () => FL.ui.importFile();
  };

  R.you = () => {
    const p = ensureMe(), e = errsOf(p).filter((x) => x.f === 'birth');
    return `
    <h2 id="wz-title" tabindex="-1">You</h2>
    <p>Your line is the one in the middle. Ages count from your birth year.</p>
    <label>Your name <span class="muted">(optional, shows as “Me” if empty)</span><input data-k="me-name" type="text" maxlength="40" autocomplete="off" value="${esc(p.name)}" /></label>
    <label>Born (year)<input data-k="me-birth" type="number" inputmode="numeric" min="1800" max="${present()}" autocomplete="off" value="${p.birth ?? ''}" ${e.length ? 'aria-invalid="true" class="bad" aria-describedby="wz-me-err"' : ''} required /></label>
    ${e.length ? `<span id="wz-me-err" class="wz-err">${esc(e.map((x) => x.msg).join(' '))}</span>` : ''}
    <label>Today (year) <span class="muted">(the story ends here unless you choose later)</span><input data-k="present" type="number" inputmode="numeric" min="1900" max="2200" autocomplete="off" value="${st().presentYear}" /></label>
    <p class="hint">The sky beside this guide updates as you type.</p>`;
  };
  B.you = (root) => {
    const p = me();
    $('[data-k=me-name]', root).oninput = (e) => { p.name = e.target.value; edited(p); };
    $('[data-k=me-birth]', root).oninput = (e) => { p.birth = numOrNull(e.target.value); edited(p); refreshErrors(); };
    $('[data-k=present]', root).onchange = (e) => { const v = numOrNull(e.target.value); if (v != null && v >= 1900 && v <= 2200) { st().presentYear = v; edited(); } render(); };
  };

  function familyRow(p) {
    const groups = L().ROLE_GROUPS.map(([g, list]) => `<optgroup label="${esc(g)}">${list.filter((r) => r !== 'Me').map((r) => opt(r, r, p.role)).join('')}</optgroup>`).join('');
    const f = yearField(p), e = errsOf(p).filter((x) => ['birth', 'joined', 'role'].includes(x.f));
    const color = FL.colorFor(p, app.scene.theme), nm = nameOf(p);
    return `<li class="wz-person" data-id="${esc(p.id)}">
      <span class="dot" style="color:${color}" aria-hidden="true"></span>
      <label class="wz-f-name">Name<input data-k="name" type="text" maxlength="40" autocomplete="off" placeholder="optional" value="${esc(p.name)}" /></label>
      <label class="wz-f-role">Role<select data-k="role">${groups}</select></label>
      <label class="wz-f-year">${esc(yearLabel(p))}<input data-k="year" type="number" inputmode="numeric" min="1800" max="${present()}" autocomplete="off" placeholder="${f === 'joined' && isInt(p.birth) ? 'born ' + p.birth : 'year'}" value="${p[f] ?? ''}" ${e.length ? `aria-invalid="true" class="bad" aria-describedby="wz-e-${esc(p.id)}"` : ''} /></label>
      <button class="wz-remove icon-btn subtle" data-k="remove" type="button" aria-label="Remove ${esc(nm)}" title="Remove">✕</button>
      <span id="wz-e-${esc(p.id)}" class="wz-row-err">${errList(e)}</span>
    </li>`;
  }
  R.family = () => `
    <h2 id="wz-title" tabindex="-1">Family &amp; friends</h2>
    <p>Add the people in your sky. A name is optional; a year places their line.</p>
    <div class="wz-chips" role="group" aria-label="Add someone">
      ${CHIPS.map(([label, role]) => `<button class="chip" type="button" data-role="${esc(role)}">＋ ${esc(label)}</button>`).join('')}
    </div>
    ${others().length ? `<ul class="wz-list" aria-label="People in your sky">${others().map(familyRow).join('')}</ul>` : '<p class="wz-empty">No one yet. Tap a button above to add someone.</p>'}
    <p class="hint">Partners, friends and pets ask for the year you met (or they joined). You can change the role at any time; where their line sits follows from it.</p>`;
  B.family = (root) => {
    $$('.chip', root).forEach((b) => (b.onclick = () => {
      const role = b.dataset.role, p = M().makePerson({ role, type: L().roleInfo(role).type, colorIdx: M().nextColorIdx(people()) });
      people().push(p); edited(p); render();
      const inp = $(`.wz-person[data-id="${CSS.escape(p.id)}"] [data-k=name]`); inp && inp.focus();
    }));
    $$('.wz-person', root).forEach((li) => {
      const p = people().find((q) => q.id === li.dataset.id); if (!p) return;
      $('[data-k=name]', li).oninput = (e) => { p.name = e.target.value; edited(p); };
      $('[data-k=role]', li).onchange = (e) => { p.role = e.target.value; p.type = L().roleInfo(p.role).type; p.side = 'auto'; edited(p); render(); };
      $('[data-k=year]', li).oninput = (e) => { p[yearField(p)] = numOrNull(e.target.value); edited(p); refreshErrors(); };
      $('[data-k=remove]', li).onclick = () => {
        const list = people(), i = list.indexOf(p); list.splice(i, 1); edited(); render();
        FL.ui.toast(`${nameOf(p)} was removed from your sky.`, () => { list.splice(Math.min(i, list.length), 0, p); edited(p); render(); });
      };
    });
  };

  R.connections = () => {
    const items = connections(), P = people();
    const rows = items.map((it, i) => {
      if (it.kind === 'together') {
        const v = isInt(it.dad.together) ? it.dad.together : it.mom.together;
        return `<li><label>The year Mom and Dad got together <span class="muted">(optional)</span><input data-i="${i}" data-k="together" type="number" inputmode="numeric" min="1800" max="${present()}" autocomplete="off" value="${v ?? ''}" /></label>
          <p class="hint">Their lines drift together, run side by side until you’re born, then ease apart.</p></li>`;
      }
      const p = it.p;
      if (it.kind === 'otherParent') {
        const auto = K().autoOtherParent(p, P);
        const choices = opt('', `Automatic${auto ? ` (${nameOf(auto)})` : ''}`, p.otherParent || '') + K().partnersOfMe(P).map((q) => opt(q.id, nameOf(q), p.otherParent || '')).join('') + opt('none', 'Not in this sky', p.otherParent || '');
        return `<li><label>${esc(nameOf(p))}’s other parent<select data-i="${i}" data-k="otherParent">${choices}</select></label></li>`;
      }
      if (it.kind === 'via') {
        const ps = P.filter((q) => q.type === 'partner' && q.id !== p.id);
        return `<li><label>${esc(nameOf(p))} is related through<select data-i="${i}" data-k="via">${opt('', 'First partner', p.via || '')}${ps.map((q) => opt(q.id, nameOf(q), p.via || '')).join('')}</select></label></li>`;
      }
      const owners = P.filter((q) => q.type !== 'pet' && q.role !== 'Me');
      return `<li><label>Whose pet is ${esc(nameOf(p))}?<select data-i="${i}" data-k="owner">${opt('', 'Mine', p.via || '')}${owners.map((q) => opt(q.id, nameOf(q), p.via || '')).join('')}</select></label></li>`;
    });
    return `
    <h2 id="wz-title" tabindex="-1">Connections</h2>
    ${rows.length ? `<p>Only what the sky can’t work out by itself. Automatic choices are usually right.</p><ul class="wz-list plain">${rows.join('')}</ul>`
      : '<p class="wz-empty">Nothing to connect here: the sky works out how everyone is related. You can go on.</p>'}`;
  };
  B.connections = (root) => {
    const items = connections();
    $$('[data-i]', root).forEach((el) => {
      const it = items[Number(el.dataset.i)]; if (!it) return;
      if (el.dataset.k === 'together') el.oninput = () => { const v = numOrNull(el.value); it.dad.together = v; it.mom.together = v; edited(it.dad); };
      else el.onchange = () => {
        const v = el.value || null;
        if (el.dataset.k === 'otherParent') it.p.otherParent = v;
        else it.p.via = v; // "via" and a pet's owner share the same field
        edited(it.p);
      };
    });
  };

  function eventRow(p) {
    const e = errsOf(p).filter((x) => ['death', 'left', 'back'].includes(x.f)), end = p.ending || 'present', id = esc(p.id);
    const radios = Object.entries(ENDING_WORDS).map(([k, w]) => `<label class="seg"><input type="radio" name="end-${id}" value="${k}" data-k="ending"${k === end ? ' checked' : ''} /><span>${esc(w)}</span></label>`).join('');
    const yr = (k, label, v, extra = '') => `<label>${esc(label)}<input data-k="${k}" type="number" inputmode="numeric" min="1800" max="${present()}" autocomplete="off" value="${v ?? ''}" ${extra} ${e.some((x) => x.f === k) ? `aria-invalid="true" class="bad" aria-describedby="wz-ev-${id}"` : ''} /></label>`;
    let years = '';
    if (end === 'passed') years = yr('death', 'Year of passing', p.death);
    if (end === 'drifted' || end === 'reconnected') years = yr('left', 'Year you drifted apart', p.left);
    if (end === 'reconnected') years += yr('back', 'Back in my sky (optional)', p.back, 'placeholder="now"');
    return `<li class="wz-event" data-id="${id}">
      <fieldset><legend><span class="dot" style="color:${FL.colorFor(p, app.scene.theme)}" aria-hidden="true"></span>${esc(nameOf(p))}</legend>
        <div class="segs">${radios}</div>
        ${years ? `<div class="grid2">${years}</div>` : ''}
        <span id="wz-ev-${id}" class="wz-row-err">${errList(e)}</span>
      </fieldset></li>`;
  }
  R.events = () => `
    <h2 id="wz-title" tabindex="-1">Life events</h2>
    <p>Someone who passed away becomes a star. Someone you drifted apart from leaves the sky, and can come back.</p>
    ${others().length ? `<ul class="wz-list plain">${others().map(eventRow).join('')}</ul>` : '<p class="wz-empty">Add people in the Family step first.</p>'}`;
  B.events = (root) => {
    $$('.wz-event', root).forEach((li) => {
      const p = people().find((q) => q.id === li.dataset.id); if (!p) return;
      $$('[data-k=ending]', li).forEach((r) => (r.onchange = () => { p.ending = r.value; edited(p); render(); }));
      ['death', 'left', 'back'].forEach((k) => { const i = $(`[data-k=${k}]`, li); if (i) i.oninput = () => { p[k] = numOrNull(i.value); edited(p); refreshErrors(); }; });
    });
  };

  const lookOf = () => LOOKS.find((l) => Object.entries(l.s).every(([k, v]) => st()[k] === v));
  R.look = () => {
    const sel = lookOf(), s = st();
    const slider = (k, label, min, max, step) => `<label class="range">${esc(label)}<input data-k="${k}" type="range" min="${min}" max="${max}" step="${step}" value="${s[k]}" aria-valuetext="${Math.round(s[k] * 100)}%" /></label>`;
    return `
    <h2 id="wz-title" tabindex="-1">Look &amp; feel</h2>
    <p>Pick a mood. You can fine-tune it below.</p>
    <div class="wz-looks" role="radiogroup" aria-label="Mood">
      ${LOOKS.map((l) => `<label class="wz-look${sel === l ? ' on' : ''}"><input type="radio" name="wz-look" value="${l.id}"${sel === l ? ' checked' : ''} /><b>${esc(l.name)}</b><small>${esc(l.note)}</small></label>`).join('')}
    </div>
    ${slider('glow', 'Glow', 0, 2, 0.05)}
    ${slider('sway', 'Sway', 0, 2, 0.05)}
    ${slider('labelScale', 'Name size', 0.6, 1.6, 0.05)}
    <p class="hint">Sway lets the lines weave gently. With <i>Reduce motion</i> on (in the full editor) they stay still.</p>`;
  };
  B.look = (root) => {
    $$('[name=wz-look]', root).forEach((r) => (r.onchange = () => { Object.assign(st(), LOOKS.find((l) => l.id === r.value).s); edited(); render(); }));
    $$('input[type=range]', root).forEach((i) => (i.oninput = () => { st()[i.dataset.k] = Number(i.value); i.setAttribute('aria-valuetext', Math.round(i.value * 100) + '%'); edited(); $$('.wz-look', root).forEach((l) => l.classList.remove('on')); }));
  };

  R.music = () => {
    const s = st(), C = M().CLOSING_WORDS;
    const ci = C.findIndex(([t, l]) => t === (s.closingTitle || '').trim() && l === (s.caption || '').trim());
    const src = (v, w, note) => `<label class="seg wide"><input type="radio" name="wz-sound" value="${v}" data-k="sound"${s.musicSource === v ? ' checked' : ''} /><span>${esc(w)}<small>${esc(note)}</small></span></label>`;
    const has = !!(FL.audio && FL.audio.buffer);
    return `
    <h2 id="wz-title" tabindex="-1">Music &amp; words</h2>
    <fieldset class="wz-field"><legend>Sound</legend>
      <div class="segs col">${src('none', 'None', 'The story plays in silence.')}${src('ambient', 'Built-in ambient', 'A soft pad made right here, no file needed.')}${src('file', 'My own music', 'A file from this device. It stays here.')}</div>
      ${s.musicSource === 'file' ? `<div class="row between"><span class="music-name">${has ? '♪ ' + esc(FL.audio.name) : 'No music chosen'}</span><button data-k="choose" class="btn small" type="button">${has ? 'Change…' : 'Choose audio…'}</button></div>` : ''}
      <label class="check"><input data-k="chimes" type="checkbox"${s.chimes ? ' checked' : ''} /> A soft chime as each star appears</label>
    </fieldset>
    <label>Closing words<select data-k="preset">${opt('', 'My own words', ci >= 0 ? String(ci) : '')}${C.map(([t, l], i) => opt(String(i), `${t} · ${l}`, ci >= 0 ? String(ci) : '')).join('')}</select></label>
    <label>Title <span class="muted">(large, optional)</span><input data-k="title" type="text" maxlength="80" autocomplete="off" value="${esc(s.closingTitle)}" placeholder="e.g. Still part of the sky" /></label>
    <label>Closing line <span class="muted">(one line per row)</span><textarea data-k="caption" rows="3" maxlength="300">${esc(s.caption)}</textarea></label>
    <p class="hint">The words appear over the sky at the end. Fonts, timing and placement are in the full editor.</p>`;
  };
  B.music = (root) => {
    const s = st();
    $$('[data-k=sound]', root).forEach((r) => (r.onchange = () => { s.musicSource = r.value; edited(); FL.ui.updateMusic(); app.syncAudio(); render(); if (r.value === 'file' && !(FL.audio && FL.audio.buffer)) $('#file-music').click(); }));
    const ch = $('[data-k=choose]', root); if (ch) ch.onclick = () => $('#file-music').click();
    $('[data-k=chimes]', root).onchange = (e) => { s.chimes = e.target.checked; edited(); FL.ui.updateMusic(); app.syncAudio(); };
    $('[data-k=preset]', root).onchange = (e) => { const c = M().CLOSING_WORDS[Number(e.target.value)]; if (!c || e.target.value === '') return; s.closingTitle = c[0]; s.caption = c[1]; if (s.captionMode === 'off') s.captionMode = 'end'; edited(); render(); };
    const words = () => { if (s.captionMode === 'off' && ((s.closingTitle || '').trim() || (s.caption || '').trim())) s.captionMode = 'end'; edited(); };
    $('[data-k=title]', root).oninput = (e) => { s.closingTitle = e.target.value; words(); };
    $('[data-k=caption]', root).oninput = (e) => { s.caption = e.target.value; words(); };
  };

  R.preview = () => {
    const list = K().storytellers(people()).filter((p) => p.role !== 'Me');
    const label = (p) => nameOf(p) + ((p.name || '').trim() && p.name.trim() !== M().roleLabel(p) ? ` (${M().roleLabel(p)})` : '') + `, b. ${p.birth}`;
    return `
    <h2 id="wz-title" tabindex="-1">Preview</h2>
    <p>Watch your sky from the beginning. It takes about ${Math.round(app.scene.tl.total)} seconds.</p>
    <div class="row"><button data-k="replay" class="btn primary" type="button">▶ Play from the start</button><button data-k="toggle" class="btn" type="button">${app.playing ? 'Pause' : 'Play'}</button></div>
    <label>Tell it from…<select data-k="storyOf">${opt('', 'Me (you)', st().storyOf || '')}${list.map((p) => opt(p.id, label(p), st().storyOf || '')).join('')}</select></label>
    <p class="hint">The same sky from someone else’s point of view: they move to the middle and ages count from their birth year.</p>
    <button data-k="full" class="btn subtle wide" type="button">Watch without the guide</button>`;
  };
  B.preview = (root) => {
    $('[data-k=replay]', root).onclick = () => { app.replay(); render(); };
    $('[data-k=toggle]', root).onclick = (e) => { app.toggle(); e.target.textContent = app.playing ? 'Pause' : 'Play'; };
    $('[data-k=storyOf]', root).onchange = (e) => { st().storyOf = e.target.value || null; edited(); app.replay(); app.syncAudio(); };
    $('[data-k=full]', root).onclick = () => { close(); app.setPanel(false); app.replay(); };
  };

  R.export = () => {
    const s = st(), vertical = s.renderPreset === 'story' || s.renderPreset === 'story720';
    const shape = (v, w) => `<label class="seg"><input type="radio" name="wz-shape" value="${v}"${(v === 'story') === vertical && (vertical || ['fhd', 'hd', 'uhd'].includes(s.renderPreset)) ? ' checked' : ''} /><span>${esc(w)}</span></label>`;
    const size = app.exportSize(false);
    return `
    <h2 id="wz-title" tabindex="-1">Export</h2>
    <p>Save your sky as a picture or a video. It is made right here; nothing is uploaded.</p>
    <fieldset class="wz-field"><legend>Shape</legend><div class="segs">${shape('fhd', 'Landscape 16:9')}${shape('story', 'Vertical 9:16')}</div>
      <p class="hint">Now ${size.w} × ${size.h}.${!['fhd', 'hd', 'uhd', 'story', 'story720'].includes(s.renderPreset) ? ' (A size chosen in the full editor.)' : ''}</p></fieldset>
    <label>Video quality<select data-k="quality">${opt('low', 'Low (smaller file)', s.videoQuality)}${opt('medium', 'Medium', s.videoQuality)}${opt('high', 'High', s.videoQuality)}</select></label>
    <div class="row"><button data-k="png" class="btn" type="button">Save image</button><button data-k="video" class="btn primary" type="button"${$('#btn-video').disabled ? ' disabled' : ''}>Export video</button></div>
    <div class="wz-backup"><b>Keep a copy of your sky</b><p>Your sky is saved only in this browser. A backup file keeps it safe.</p><button data-k="backup" class="btn" type="button">Back up (JSON)</button></div>
    <details class="adv"><summary>Advanced</summary>
      <p class="hint">More sizes, frame rate, the video method and the ffmpeg frames package are in the full editor.</p>
      <button data-k="advanced" class="btn small" type="button">Open export settings</button></details>`;
  };
  B.export = (root) => {
    $$('[name=wz-shape]', root).forEach((r) => (r.onchange = () => { st().renderPreset = r.value; app.lastPreset = r.value; edited(); FL.ui.updateSizeInfo(); render(); }));
    $('[data-k=quality]', root).onchange = (e) => { st().videoQuality = e.target.value; edited(); };
    $('[data-k=png]', root).onclick = () => $('#btn-png').click();
    $('[data-k=video]', root).onclick = () => $('#btn-video').click();
    $('[data-k=backup]', root).onclick = () => FL.ui.backup();
    $('[data-k=advanced]', root).onclick = () => FL.ui.openExport();
  };

  // ---------- summary ----------
  function summaryCards() {
    const P = people(), m = me(), o = others(), s = st();
    const bad = (list) => list.filter((p) => errsOf(p).length).length;
    const evBad = o.filter((p) => errsOf(p).some((e) => ['death', 'left', 'back'].includes(e.f))).length;
    const famBad = o.filter((p) => errsOf(p).some((e) => !['death', 'left', 'back'].includes(e.f))).length;
    const passed = o.filter((p) => p.ending === 'passed').length, drifted = o.filter((p) => p.ending === 'drifted' || p.ending === 'reconnected').length;
    const conn = connections().filter((c) => c.kind !== 'together').length;
    const theme = FL.themes[s.theme] ? FL.themes[s.theme].label : s.theme;
    const sound = { none: 'No sound', ambient: 'Built-in ambient', file: FL.audio && FL.audio.buffer ? 'My music' : 'My music (none chosen)' }[s.musicSource] || '';
    const size = app.exportSize(false);
    const who = s.storyOf && P.find((p) => p.id === s.storyOf);
    return [
      ['you', 'You', m && isInt(m.birth) ? `${(m.name || '').trim() ? esc(m.name) + ', ' : ''}born ${m.birth}` : 'Add your birth year', m ? bad([m]) : 1],
      ['family', 'Family', `${o.length} ${o.length === 1 ? 'person' : 'people'}`, famBad],
      ['connections', 'Connections', conn ? `${conn} to check` : 'Automatic', 0],
      ['events', 'Life events', passed || drifted ? [passed && `${passed} passed`, drifted && `${drifted} drifted apart`].filter(Boolean).join(' · ') : 'Everyone still here', evBad],
      ['look', 'Look & feel', esc(lookOf() ? lookOf().name : theme), 0],
      ['music', 'Music & words', esc(sound + ((s.closingTitle || '').trim() ? ` · “${s.closingTitle.trim()}”` : '')), 0],
      ['preview', 'Preview', `About ${Math.round(app.scene.tl.total)} s${who ? ' · told from ' + esc(nameOf(who)) : ''}`, 0],
      ['export', 'Export', `${size.w} × ${size.h}`, 0],
    ];
  }
  R.summary = () => `
    <h2 id="wz-title" tabindex="-1">Your sky</h2>
    <p>${app.state.isSample ? 'This is <b>example data</b>, not a real family. ' : ''}Choose any part to change it.</p>
    <ul class="wz-cards">${summaryCards().map(([id, t, txt, w]) => `<li><button class="wz-card" type="button" data-go="${id}" aria-label="${esc(t)}: ${esc(String(txt).replace(/<[^>]+>/g, ''))}${w ? `, ${w} to check` : ''}">
      <b>${esc(t)}</b><span class="wz-card-txt">${txt}</span>${w ? `<span class="wz-warn" aria-hidden="true">⚠${w}</span>` : ''}<span class="wz-go" aria-hidden="true">›</span></button></li>`).join('')}</ul>
    <div class="row"><button data-k="restart" class="btn subtle" type="button">Start over…</button><button data-k="editor" class="btn subtle" type="button">Open full editor</button></div>`;
  B.summary = (root) => {
    $$('[data-go]', root).forEach((b) => (b.onclick = () => go(b.dataset.go)));
    $('[data-k=restart]', root).onclick = () => go('welcome');
    $('[data-k=editor]', root).onclick = () => close();
  };
  /** Summary text for tests and the step list ("Family · 9 people ⚠1"). */
  const summaryText = () => summaryCards().map(([, t, txt, w]) => `${t} · ${String(txt).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")}${w ? ` ⚠${w}` : ''}`);

  // ---------- frame ----------
  function refreshErrors() {
    // update just the error texts and invalid marks of the current step (keeps focus and caret)
    const body = $('#wz-body');
    if (cur === 'you') {
      const p = me(), e = errsOf(p).filter((x) => x.f === 'birth'), i = $('[data-k=me-birth]', body);
      let span = $('#wz-me-err', body);
      if (e.length && !span) { span = document.createElement('span'); span.id = 'wz-me-err'; span.className = 'wz-err'; i.closest('label').insertAdjacentElement('afterend', span); }
      if (span) span.textContent = e.map((x) => x.msg).join(' ');
      if (span && !e.length) span.remove();
      mark(i, e.length > 0, 'wz-me-err');
    }
    $$('.wz-person, .wz-event', body).forEach((li) => {
      const p = people().find((q) => q.id === li.dataset.id); if (!p) return;
      const fields = cur === 'family' ? ['birth', 'joined', 'role'] : ['death', 'left', 'back'];
      const e = errsOf(p).filter((x) => fields.includes(x.f));
      $('.wz-row-err', li).innerHTML = errList(e);
      const errId = $('.wz-row-err', li).id;
      if (cur === 'family') mark($('[data-k=year]', li), e.length > 0, errId);
      else ['death', 'left', 'back'].forEach((k) => { const i = $(`[data-k=${k}]`, li); if (i) mark(i, e.some((x) => x.f === k), errId); });
    });
    syncSteps();
  }
  function mark(i, bad, id) {
    if (!i) return;
    i.classList.toggle('bad', bad);
    if (bad) { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', id); } else { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); }
  }

  function syncSteps() {
    const ol = $('#wz-steps'), cards = summaryCards(), warn = Object.fromEntries(cards.map(([id, , , w]) => [id, w]));
    ol.innerHTML = STEPS.map((s, i) => `<li><button type="button" data-step="${s.id}"${s.id === cur ? ' aria-current="step"' : ''} title="${esc(s.title)}">
      <span class="wz-num">${i + 1}</span><span class="wz-label">${esc(s.title)}</span>${warn[s.id] ? '<span class="wz-dotwarn" aria-label="needs attention">⚠</span>' : ''}</button></li>`).join('')
      + `<li><button type="button" data-step="summary"${cur === 'summary' ? ' aria-current="page"' : ''} title="Summary"><span class="wz-num">☰</span><span class="wz-label">Summary</span></button></li>`;
    $$('[data-step]', ol).forEach((b) => (b.onclick = () => go(b.dataset.step)));
  }

  function render(focusHeading) {
    const body = $('#wz-body');
    const a = document.activeElement, key = a && body.contains(a) ? (a.dataset.k || a.name || '') + '|' + ((a.closest('[data-id]') || {}).dataset || {}).id + '|' + (a.value || '') : null;
    const sel = a && body.contains(a) && 'selectionStart' in a ? (() => { try { return [a.selectionStart, a.selectionEnd]; } catch (e) { return null; } })() : null;
    body.innerHTML = R[cur]();
    B[cur] && B[cur](body);
    syncSteps();
    const i = idx(cur);
    $('#wz-back').hidden = cur === 'welcome' || cur === 'summary';
    const next = $('#wz-next');
    next.hidden = cur === 'welcome' && !FL.ui.hasOwnData();
    next.textContent = cur === 'summary' ? 'Watch the preview' : cur === 'export' ? 'Done' : cur === 'welcome' ? 'Next' : `Next: ${STEPS[i + 1].title}`;
    $('#wz-count').textContent = cur === 'summary' ? 'Summary' : `Step ${i + 1} of ${STEPS.length} · ${STEPS[i].title}`;
    if (focusHeading) { const h = $('#wz-title', body); h && h.focus({ preventScroll: true }); body.scrollTop = 0; }
    else if (key) {
      const el = $$('input, select, textarea, button', body).find((e) => (e.dataset.k || e.name || '') + '|' + ((e.closest('[data-id]') || {}).dataset || {}).id + '|' + (e.value || '') === key)
        || $$('input, select, textarea, button', body).find((e) => (e.dataset.k || e.name || '') + '|' + ((e.closest('[data-id]') || {}).dataset || {}).id === key.split('|').slice(0, 2).join('|'));
      if (el) { el.focus({ preventScroll: true }); if (sel && 'setSelectionRange' in el) { try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not a text field */ } } }
    }
  }

  function go(step) {
    if (step !== 'summary' && idx(step) < 0) return;
    cur = step;
    if (!isOpen()) open(step); else render(true);
  }
  function next() {
    if (cur === 'summary') return go('preview');
    if (cur === 'export') return go('summary');
    go(STEPS[idx(cur) + 1].id);
  }
  function back() { if (idx(cur) > 0) go(STEPS[idx(cur) - 1].id); }

  const isOpen = () => !$('#wizard').hidden;
  function open(step) {
    cur = step || (FL.ui.hasOwnData() ? 'summary' : 'welcome');
    const w = $('#wizard');
    w.hidden = false; document.body.classList.add('wizard-open');
    // the save status (Saved on this device · Back up · Undo) and the backup nudge come along
    $('#wz-status-slot').appendChild($('.save-row'));
    $('#wz-nudge-slot').appendChild($('#backup-nudge'));
    render(true);
  }
  function close() {
    if (!isOpen()) return;
    $('#wizard').hidden = true; document.body.classList.remove('wizard-open');
    $('.panel-head > div').appendChild($('.save-row'));
    $('#sample-note').insertAdjacentElement('afterend', $('#backup-nudge'));
    FL.ui.refreshAll();
    app.setPanel(true);
    const b = $('#btn-guide-panel'); b && b.focus({ preventScroll: true });
  }
  function refresh() { if (isOpen()) render(false); }
  /** After Import / Start fresh / Load example (from the guide or the full editor). */
  function onReplaced(label) {
    if (label === 'import') { if (!editorOnly || isOpen()) go('summary'); return; }
    if (!isOpen()) return;
    if (label === 'start fresh') go('you');
    else if (label === 'example') go('preview');
    else render(true);
  }

  function init(a) {
    app = a;
    $('#wz-next').onclick = next;
    $('#wz-back').onclick = back;
    $('#wz-editor').onclick = close;
    $('#btn-guide').onclick = () => (isOpen() ? close() : open());
    $('#btn-guide-panel').onclick = () => open();
    $('#wizard').addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); close(); }
      // Alt+→ / Alt+← move between steps from anywhere in the guide
      else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); next(); }
      else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    });
    // first visit → Welcome; a saved sky → the summary. ?editor=1 skips the guide.
    if (!editorOnly) open(app.firstRun ? 'welcome' : FL.ui.hasOwnData() || app.state.isSample ? 'summary' : 'welcome');
  }

  FL.wizard = { init, open, close, go, isOpen, refresh, onReplaced, current: () => cur, summaryText, STEPS: STEPS.map((s) => s.id), LOOKS };
})();
