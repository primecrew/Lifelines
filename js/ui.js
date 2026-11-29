/* ui.js — the side panel: people editor, settings, sharing and data tools.
 * It edits `app.state` and calls `app.commit()`; it never renders the sky. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const $ = (sel, root = document) => root.querySelector(sel);
  const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (html) e.innerHTML = html; return e; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const numOrNull = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));

  let app, openId = null, toastTimer = null;

  function toast(msg, undo) {
    const t = $('#toast');
    t.innerHTML = `<span>${esc(msg)}</span>`;
    if (undo) { const b = el('button', {}, 'Undo'); b.onclick = () => { undo(); t.hidden = true; }; t.appendChild(b); }
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), undo ? 6000 : 2600);
  }

  // ---------- people ----------
  function summary(p) {
    const M = FL.model, Lt = FL.layout;
    const role = M.roleLabel(p);
    const st = M.startOf(p);
    let yrs = Number.isInteger(st) ? (Number.isInteger(p.birth) ? `born ${p.birth}` : `since ${p.joined}`) : 'a year is needed';
    if (p.ending === 'passed' && p.death != null) yrs = `${st ?? '?'} – ${p.death}`;
    if (p.ending === 'drifted' && p.left != null) yrs += ` · drifted apart ${p.left}`;
    if (p.ending === 'reconnected') yrs += ` · back ${p.back ?? 'now'}`;
    const named = (p.name || '').trim() && p.name.trim() !== role;
    const lane = Lt.isFriendLike(p) ? ' · friends lane' : '';
    return { title: M.displayName(p), sub: (named ? role + ' · ' : '') + yrs + lane };
  }

  function renderPeople() {
    const ul = $('#people');
    ul.innerHTML = '';
    const th = app.scene.theme;
    app.state.people.forEach((p, idx) => ul.appendChild(card(p, idx, th)));
    fillStory();
    $('#sample-note').hidden = !app.state.isSample;
    $('#people').classList.toggle('manual', app.state.settings.layout === 'manual');
  }

  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;

  function card(p, idx, th) {
    const M = FL.model, Lt = FL.layout;
    const present = app.scene.tl.present;
    const li = el('li', { class: 'person' + (p.id === openId ? ' open' : ''), 'data-id': p.id });
    const color = FL.colorFor(p, th);
    const sm = summary(p);
    const roleOpts = Lt.ROLE_GROUPS.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((r) => opt(r, r, p.role)).join('')}</optgroup>`).join('');
    li.innerHTML = `
      <div class="person-head" tabindex="0" aria-expanded="${p.id === openId}">
        <span class="dot ${Lt.isFriendLike(p) ? 'friend' : ''}" style="color:${color}"></span>
        <div class="who"><b>${esc(sm.title)}${p.role === 'Me' ? '<span class="me-badge">you</span>' : ''}</b><small>${esc(sm.sub)}</small></div>
        <span class="warn-badge" role="img" aria-label="Needs attention" title="Something here needs attention" hidden>⚠</span>
        ${app.state.settings.layout === 'manual' ? `<div class="mini">
          <button data-act="up" title="Move left" aria-label="Move ${esc(sm.title)} left">←</button>
          <button data-act="down" title="Move right" aria-label="Move ${esc(sm.title)} right">→</button>
        </div>` : ''}
      </div>
      <div class="person-body">
        <div class="grid2">
          <label>Name<input autocomplete="off" data-f="name" type="text" maxlength="40" placeholder="optional" value="${esc(p.name || '')}" /></label>
          <label>Role<select data-f="role">${roleOpts}</select></label>
        </div>
        <label class="custom-role" ${p.role === 'Custom' ? '' : 'hidden'}>Custom label<input autocomplete="off" data-f="customRole" type="text" maxlength="30" placeholder="e.g. Godmother" value="${esc(p.customRole || '')}" /></label>
        <div class="grid2">
          <label>Type<select data-f="type">${Object.entries(Lt.TYPES).map(([k, v]) => opt(k, v, p.type)).join('')}</select></label>
          <label>Side<select data-f="side">${Object.entries(Lt.SIDES).map(([k, v]) => opt(k, v, p.side || 'auto')).join('')}</select></label>
        </div>
        <label class="row-via" hidden>Related through<select data-f="via"></select></label>
        <div class="row-otherparent" hidden><label>Other parent<select data-f="otherParent"></select></label>
          <p class="hint">Both parents’ lines lean together before the birth, and this child’s line grows out of the point where they meet.</p></div>
        <div class="grid2">
          <label><span class="birth-label">Born (year)</span><input autocomplete="off" data-f="birth" type="number" min="1800" max="${present}" inputmode="numeric" value="${p.birth ?? ''}" /></label>
          <label><span class="joined-label">${esc(M.joinedLabel(p))}</span><input autocomplete="off" data-f="joined" type="number" min="1800" max="${present}" inputmode="numeric" placeholder="year" value="${p.joined ?? ''}" /></label>
        </div>
        <div class="row-together"><label>Got together / married (year)<input autocomplete="off" data-f="together" type="number" min="1800" max="${present}" inputmode="numeric" placeholder="optional" value="${p.together ?? ''}" /></label>
          <p class="hint">Optional: Mom’s and Dad’s lines drift together, run side by side until you’re born, then ease back out as your family grows.</p></div>
        <label>How it ended<select data-f="ending">${Object.entries(Lt.ENDINGS).map(([k, v]) => opt(k, v, p.ending || 'present')).join('')}</select></label>
        <div class="grid2 row-passed">
          <label>Year of passing<input autocomplete="off" data-f="death" type="number" min="1800" max="${present}" inputmode="numeric" value="${p.death ?? ''}" /></label>
          <label>Age at passing<input autocomplete="off" data-f="age" type="number" min="0" max="130" inputmode="numeric" value="${p.death != null && Number.isInteger(p.birth) ? p.death - p.birth : ''}" ${Number.isInteger(p.birth) ? '' : 'disabled title="Needs a birth year"'} /></label>
        </div>
        <div class="grid2 row-left">
          <label>Left my sky (year)<input autocomplete="off" data-f="left" type="number" min="1800" max="${present}" inputmode="numeric" value="${p.left ?? ''}" /></label>
          <label class="row-back">Back in my sky<input autocomplete="off" data-f="back" type="number" min="1800" max="${present}" inputmode="numeric" placeholder="optional" value="${p.back ?? ''}" /></label>
        </div>
        <p class="hint ending-hint"></p>
        <div class="color-row">
          <input autocomplete="off" data-f="color" type="color" value="${color}" aria-label="Color" title="Pick a color" />
          <div class="swatches">${th.colors.slice(0, 10).map((c) => `<button data-swatch="${c}" style="background:${c}" title="${c}" aria-label="Use ${c}"></button>`).join('')}</div>
        </div>
        <ul class="errors"></ul>
        <div class="row between">
          <button class="btn small subtle" data-act="auto">Palette color</button>
          <button class="btn small subtle" data-act="remove" style="color:var(--danger)">Remove</button>
        </div>
      </div>`;
    syncCardRows(li, p);
    showErrors(li, p);

    const head = $('.person-head', li);
    const toggle = () => { openId = openId === p.id ? null : p.id; li.classList.toggle('open', openId === p.id); head.setAttribute('aria-expanded', openId === p.id); };
    head.addEventListener('click', (e) => { if (!e.target.closest('.mini')) toggle(); });
    head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });

    li.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const list = app.state.people, i = list.indexOf(p);
      if (b.dataset.swatch) { p.color = b.dataset.swatch; changed(li, p, true); return; }
      switch (b.dataset.act) {
        case 'up': if (i > 0) { list.splice(i, 1); list.splice(i - 1, 0, p); app.commit(); renderPeople(); } break;
        case 'down': if (i < list.length - 1) { list.splice(i, 1); list.splice(i + 1, 0, p); app.commit(); renderPeople(); } break;
        case 'auto': p.color = null; changed(li, p, true); break;
        case 'remove': {
          list.splice(i, 1); app.commit(); renderPeople();
          toast(`${M.displayName(p)} was removed from your sky.`, () => { list.splice(Math.min(i, list.length), 0, p); app.commit(); renderPeople(); });
          break;
        }
      }
    });

    li.addEventListener('input', (e) => {
      const f = e.target.dataset.f; if (!f) return;
      const v = e.target.value;
      if (f === 'name' || f === 'customRole') p[f] = v;
      else if (f === 'role') { p.role = v; p.type = Lt.roleInfo(v).type; $('[data-f=type]', li).value = p.type; $('.custom-role', li).hidden = v !== 'Custom'; }
      else if (f === 'type' || f === 'side' || f === 'ending') p[f] = v;
      else if (f === 'via') p.via = v || null;
      else if (f === 'otherParent') p.otherParent = v || null;
      else if (f === 'birth') { p.birth = numOrNull(v); syncAge(li, p); }
      else if (f === 'joined' || f === 'left' || f === 'back' || f === 'together') p[f] = numOrNull(v);
      else if (f === 'death') { p.death = numOrNull(v); syncAge(li, p); }
      else if (f === 'age') { const a = numOrNull(v); p.death = a == null ? null : Number.isInteger(p.birth) ? p.birth + a : p.death; $('[data-f=death]', li).value = p.death ?? ''; }
      else if (f === 'color') p.color = v;
      if (f === 'ending' && v === 'passed' && p.death == null) p.death = null;
      syncCardRows(li, p);
      changed(li, p, false);
    });
    return li;
  }

  /** Show only the fields that matter for this person's type and ending. */
  function syncCardRows(li, p) {
    const M = FL.model;
    { // "Related through": only for a partner's relatives, and only useful with 2+ partners
      const ps = app.state.people.filter((q) => q.type === 'partner' && q.id !== p.id);
      const row = $('.row-via', li), sel = $('[data-f=via]', row);
      row.hidden = !(FL.layout.sideOf(p) === 'partner' && ps.length >= 2);
      sel.innerHTML = `<option value="">First partner</option>` + ps.map((q, i) => `<option value="${esc(q.id)}">${esc(q.name || q.role + ' ' + (i + 1))}</option>`).join('');
      sel.value = p.via && ps.some((q) => q.id === p.via) ? p.via : '';
    }
    { // a child's other parent: automatic (the partner in the sky that year), a chosen partner, or nobody here
      const row = $('.row-otherparent', li), sel = $('[data-f=otherParent]', row);
      row.hidden = !FL.kin.isChildRole(p);
      if (!row.hidden) {
        const ps = FL.kin.partnersOfMe(app.state.people).filter((q) => q.id !== p.id);
        const auto = FL.kin.autoOtherParent(p, app.state.people);
        sel.innerHTML = opt('', `Automatic${auto ? ` (${FL.model.displayName(auto)})` : ''}`, '') + ps.map((q) => opt(q.id, FL.model.displayName(q) + (q.name && q.name.trim() !== q.role ? ` (${q.role})` : ''), '')).join('') + opt('none', 'Not in this sky', '');
        sel.value = p.otherParent && (p.otherParent === 'none' || ps.some((q) => q.id === p.otherParent)) ? p.otherParent : '';
      }
    }
    $('.row-together', li).hidden = !(p.role === 'Mom' || p.role === 'Dad');
    $('.row-passed', li).hidden = p.ending !== 'passed';
    $('.row-left', li).hidden = !(p.ending === 'drifted' || p.ending === 'reconnected');
    $('.row-back', li).hidden = p.ending !== 'reconnected';
    $('.joined-label', li).textContent = M.joinedLabel(p) + (M.needsJoined(p) ? ' (birth or this)' : ' (optional)');
    $('.birth-label', li).textContent = M.needsJoined(p) && p.role !== 'Me' ? 'Born (birth or met year)' : 'Born (year)';
    const ageIn = $('[data-f=age]', li); ageIn.disabled = !Number.isInteger(p.birth);
    const hints = {
      present: '', passed: 'Their line becomes a star that stays in your sky.',
      drifted: 'Their line gently thins and drifts away. No star; a faint trace remains.',
      reconnected: 'Their line drifts away, then fades back in when you found each other again.',
    };
    $('.ending-hint', li).textContent = hints[p.ending] || '';
  }

  function syncAge(li, p) {
    const ageIn = $('[data-f=age]', li);
    ageIn.disabled = !Number.isInteger(p.birth);
    if (document.activeElement !== ageIn) ageIn.value = p.death != null && Number.isInteger(p.birth) ? p.death - p.birth : '';
  }

  /** 1.6.3: each problem shows right under its field (red border + aria-invalid), and a ⚠ in the card header.
   * Problems whose field is hidden (or has none) are listed at the bottom of the card. */
  function showErrors(li, p) {
    const errs = FL.model.fieldErrors(p, app.scene.tl.present, app.state.people);
    li.querySelectorAll('.field-err').forEach((e) => e.remove());
    li.querySelectorAll('[data-f]').forEach((inp) => { inp.classList.remove('bad'); inp.removeAttribute('aria-invalid'); inp.removeAttribute('aria-describedby'); });
    const rest = [];
    errs.forEach((e, i) => {
      const inp = e.f && $(`[data-f=${e.f}]`, li);
      if (!inp || inp.closest('[hidden]')) { rest.push(e.msg); return; }
      const id = `err-${p.id}-${e.f}`;
      let span = li.querySelector(`#${CSS.escape(id)}`);
      if (!span) { span = el('span', { class: 'field-err', id }); inp.insertAdjacentElement('afterend', span); span.textContent = e.msg; }
      else span.textContent += ' ' + e.msg;
      inp.classList.add('bad'); inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', id);
    });
    $('.errors', li).innerHTML = rest.length ? `<li class="lead">Not fully in your sky yet:</li>` + rest.map((e) => `<li>${esc(e)}</li>`).join('') : '';
    li.classList.toggle('invalid', errs.length > 0);
    const badge = $('.warn-badge', li); if (badge) badge.hidden = errs.length === 0;
  }

  /** Update one card in place (keeps focus), then refresh the sky. */
  function changed(li, p, refreshColor) {
    app.state.isSample = false;
    noteEdit(p.id);
    $('#sample-note').hidden = true;
    app.commit();
    const sm = summary(p), color = FL.colorFor(p, app.scene.theme);
    $('.who', li).innerHTML = `<b>${esc(sm.title)}${p.role === 'Me' ? '<span class="me-badge">you</span>' : ''}</b><small>${esc(sm.sub)}</small>`;
    $('.dot', li).style.color = color;
    if (refreshColor) $('[data-f=color]', li).value = color;
    // other cards may gain/lose the duplicate-"Me" warning (and a child's automatic other parent may change)
    document.querySelectorAll('#people .person').forEach((c) => { const q = app.state.people.find((x) => x.id === c.dataset.id); if (q) { showErrors(c, q); if (q !== p && FL.kin.isChildRole(q)) syncCardRows(c, q); } });
    fillStory();
  }

  // ---------- settings ----------
  const SETTING_IDS = ['presentYear:set-present', 'startYear:set-start', 'caption:set-caption', 'captionMode:set-captionMode', 'finaleZoom:set-finaleZoom', 'theme:set-theme', 'glow:set-glow', 'starDensity:set-starDensity', 'labelScale:set-labelScale', 'linePersist:set-linePersist', 'axisOpacity:set-axisOpacity', 'friendsFly:set-friendsFly', 'showLabels:set-showLabels', 'showDetails:set-showDetails', 'showScale:set-showScale', 'shootingStars:set-shootingStars', 'reduceMotion:set-reduceMotion', 'scaleMode:set-scaleMode', 'endFade:set-endFade', 'musicVolume:set-musicVolume', 'musicLoop:set-musicLoop', 'renderPreset:set-renderPreset', 'customW:set-customW', 'customH:set-customH', 'customLock:set-customLock', 'showFrame:set-showFrame', 'encoder:set-encoder', 'videoFps:set-videoFps', 'videoQuality:set-videoQuality', 'pixFmt:set-pixFmt', 'frameFmt:set-frameFmt',
    'endYear:set-endYear', 'autoPacing:set-autoPacing', 'speed:set-speed', 'fitDuration:set-fitDuration', 'fitSeconds:set-fitSeconds', 'layout:set-layout', 'showFriends:set-showFriends',
    'fadeColor:set-fadeColor', 'fadeSeconds:set-fadeSeconds',
    'captionColor:set-captionColor', 'captionFont:set-captionFont', 'captionSize:set-captionSize', 'captionWeight:set-captionWeight', 'captionItalic:set-captionItalic',
    'captionAlign:set-captionAlign', 'captionY:set-captionY', 'captionEffect:set-captionEffect', 'captionHold:set-captionHold', 'captionFadeIn:set-captionFadeIn', 'captionFadeOut:set-captionFadeOut',
    'musicFadeIn:set-musicFadeIn', 'musicOffset:set-musicOffset', 'musicFadeOut:set-musicFadeOut', 'musicEnd:set-musicEnd',
    'kinshipLines:set-kinshipLines', 'parentsJoin:set-parentsJoin', 'imaginedFuture:set-imaginedFuture', 'sway:set-sway', 'storyOf:set-storyOf',
    'closingTitle:set-closingTitle', 'musicSource:set-musicSource', 'chimes:set-chimes'];
  const NUMERIC = new Set(['videoFps', 'fitSeconds', 'fadeSeconds', 'captionHold', 'captionFadeIn', 'captionFadeOut', 'musicFadeIn', 'musicOffset', 'musicFadeOut', 'captionSize', 'speed']);
  const RANGES = { fitSeconds: [10, 300], fadeSeconds: [0.5, 10], captionHold: [1, 30], captionFadeIn: [0, 10], captionFadeOut: [0, 10], musicFadeIn: [0, 20], musicOffset: [0, 3600], musicFadeOut: [0, 20], captionSize: [0.4, 3], speed: [0.2, 2] };

  /** "Whose story" choices: Me, plus anyone with a birth year (not pets). */
  function fillStory() {
    const sel = $('#set-storyOf'); if (!sel) return;
    const M = FL.model, s = app.state.settings;
    const list = FL.kin.storytellers(app.state.people).filter((p) => p.role !== 'Me');
    // 1.6.3: the birth year tells apart two people with the same role ("Wife, b. 1966")
    const label = (p) => ((p.name || '').trim() ? M.displayName(p) : M.roleLabel(p)) + ((p.name || '').trim() && p.name.trim() !== M.roleLabel(p) ? ` (${M.roleLabel(p)})` : '') + (Number.isInteger(p.birth) ? `, b. ${p.birth}` : '');
    const missing = app.state.people.filter((p) => p.role !== 'Me' && p.type !== 'pet' && !Number.isInteger(p.birth)).length;
    sel.innerHTML = opt('', 'Me (you)', '') + list.map((p) => opt(p.id, label(p), '')).join('');
    sel.value = s.storyOf && list.some((p) => p.id === s.storyOf) ? s.storyOf : '';
    const who = list.find((p) => p.id === sel.value);
    $('#story-hint').textContent = who
      ? `Now told from ${M.displayName(who)}’s point of view: they’re in the center and ages count from ${who.birth}. Names show as they are; unnamed people show their role relative to ${M.displayName(who)}.`
      : 'Tell the same sky from someone else’s point of view. They move to the center and ages count from their birth year.' + (missing ? ` (${missing} ${missing === 1 ? 'person needs' : 'people need'} a birth year to be chosen.)` : '');
  }

  /** Shape (landscape / vertical) is a shortcut over the render-size list. */
  const ASPECT_OF = { fhd: 'landscape', hd: 'landscape', uhd: 'landscape', story: 'vertical', story720: 'vertical' };

  function syncClosing() {
    const s = app.state.settings, C = FL.model.CLOSING_WORDS;
    const i = C.findIndex(([t, l]) => t === (s.closingTitle || '').trim() && l === (s.caption || '').trim());
    $('#closing-preset').value = i >= 0 ? String(i) : '';
  }

  function syncSettings() {
    const s = app.state.settings;
    fillStory();
    SETTING_IDS.forEach((pair) => {
      const [key, id] = pair.split(':'); const input = document.getElementById(id);
      if (input.type === 'checkbox') input.checked = !!s[key];
      else input.value = s[key] ?? '';
    });
    $('#speed').value = (Math.round((Number(s.speed) || 1) * 10) / 10).toFixed(1);
    $('#set-aspect').value = ASPECT_OF[s.renderPreset] || 'other';
    syncClosing();
    $('#music-file-row').classList.toggle('off', s.musicSource !== 'file');
    const cy = $('#set-captionY'); cy.value = Math.round((s.captionY == null ? (s.captionMode === 'after' ? 0.5 : 0.885) : s.captionY) * 100);
    $('#caption-after').hidden = s.captionMode !== 'after';
    $('#set-endYear').placeholder = String(s.presentYear);
    $('#set-endYear').max = String((s.presentYear || 2026) + 60);
    $('#fit-row').classList.toggle('off', !s.fitDuration);
    $('#speed-row').classList.toggle('off', !!s.fitDuration);
    $('#speed-val').textContent = (Math.round((Number(s.speed) || 1) * 10) / 10).toFixed(1) + '×';
    if (app.scene) {
      const tl = app.scene.tl;
      $('#duration-info').textContent = `Total ${tl.total.toFixed(1)} s: years ${tl.storyS.toFixed(1)} s, ending ${tl.finaleS} s, fade ${tl.fadeS.toFixed(1)} s` + (tl.capS ? `, caption ${tl.capS.toFixed(1)} s` : '') + '.' + (tl.fitTooShort ? ' (That length is too short for the ending and caption, so the years get at least 3 s.)' : '');
    }
  }

  function bindSettings() {
    const themeSel = $('#set-theme');
    themeSel.innerHTML = Object.entries(FL.themes).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
    SETTING_IDS.forEach((pair) => {
      const [key, id] = pair.split(':'); const input = document.getElementById(id);
      input.addEventListener(input.type === 'checkbox' || input.tagName === 'SELECT' || key === 'customW' || key === 'customH' ? 'change' : 'input', () => {
        const s = app.state.settings;
        if (input.type === 'checkbox') s[key] = input.checked;
        else if (input.type === 'range') s[key] = Number(input.value);
        else if (key === 'presentYear') { const v = numOrNull(input.value); if (v == null || v < 1900 || v > 2200) return; s[key] = v; }
        else if (key === 'startYear') s[key] = numOrNull(input.value);
        else if (key === 'storyOf') s[key] = input.value || null;
        else if (key === 'endYear') { const v = numOrNull(input.value); const pres = s.presentYear; if (v != null && (v > pres + 60 || v < 1800)) { input.value = Math.min(pres + 60, Math.max(1800, v)); } s[key] = numOrNull(input.value); }
        else if (key === 'captionY') s[key] = Number(input.value) / 100;
        else if (NUMERIC.has(key)) { if (input.value === '') return; let v = Number(input.value); const r = RANGES[key]; if (r) { const c = Math.min(r[1], Math.max(r[0], v)); if (c !== v && input.type === 'number') input.value = c; v = c; } s[key] = v; }
        else if (key === 'customW' || key === 'customH') {
          let v = numOrNull(input.value); if (v == null) { input.value = s[key]; return; }
          v = Math.min(3840, Math.max(320, v)); input.value = v;
          if (s.customLock && s.customW && s.customH) {
            const ratio = s.customW / s.customH;
            if (key === 'customW') s.customH = Math.round(Math.min(3840, Math.max(320, v / ratio)));
            else s.customW = Math.round(Math.min(3840, Math.max(320, v * ratio)));
          }
          s[key] = v;
          const other = document.getElementById(key === 'customW' ? 'set-customH' : 'set-customW');
          if (document.activeElement !== other) other.value = s[key === 'customW' ? 'customH' : 'customW'];
        }
        else s[key] = input.value;
        if (key === 'renderPreset' && input.value === 'custom' && app.view) {
          // seed custom fields with the size currently in use
          const cur = FL.exporter.resolveSize(Object.assign({}, s, { renderPreset: app.lastPreset || 'fhd' }), app.view.w, app.view.h, false);
          if (!s.customW || !s.customH) { s.customW = cur.w; s.customH = cur.h; }
          syncSettings();
        }
        if (key !== 'renderPreset') app.lastPreset = s.renderPreset;
        app.commit();
        if (key === 'theme' || key === 'presentYear') renderPeople();
        if (['renderPreset', 'customW', 'customH', 'videoFps', 'encoder', 'frameFmt'].includes(key)) updateSizeInfo();
        if (['layout', 'showFriends'].includes(key)) renderPeople();
        if (key === 'storyOf') { fillStory(); app.syncAudio(); }
        if (key === 'renderPreset') $('#set-aspect').value = ASPECT_OF[s.renderPreset] || 'other';
        if (key === 'closingTitle' || key === 'caption') syncClosing();
        if (key === 'musicSource' || key === 'chimes') { syncSettings(); updateMusic(); updateSizeInfo(); app.syncAudio(); }
        if (['speed', 'autoPacing', 'fitDuration', 'fitSeconds', 'captionMode', 'captionHold', 'captionFadeIn', 'captionFadeOut', 'fadeSeconds', 'endFade', 'endYear'].includes(key)) syncSettings();
        if (['musicVolume', 'musicLoop', 'endFade', 'presentYear', 'startYear', 'endYear', 'musicFadeIn', 'musicOffset', 'musicFadeOut', 'musicEnd', 'speed', 'autoPacing', 'fitDuration', 'fitSeconds', 'fadeSeconds', 'captionMode', 'captionHold', 'captionFadeIn', 'captionFadeOut'].includes(key)) app.syncAudio();
      });
    });
    // Closing words: ready-made title + line pairs that fill the editable fields.
    $('#closing-preset').innerHTML = opt('', 'My own words', '') + FL.model.CLOSING_WORDS.map(([t, l], i) => opt(String(i), `${t} · ${l}`, '')).join('');
    $('#closing-preset').onchange = (e) => {
      const c = FL.model.CLOSING_WORDS[Number(e.target.value)]; if (!c || e.target.value === '') return;
      const s = app.state.settings;
      s.closingTitle = c[0]; s.caption = c[1];
      if (s.captionMode === 'off') s.captionMode = 'end'; // picking words means you want to see them
      app.commit(); syncSettings(); app.syncAudio();
    };
    $('#set-aspect').onchange = (e) => {
      const s = app.state.settings, v = e.target.value;
      if (v === 'landscape' && ASPECT_OF[s.renderPreset] !== 'landscape') s.renderPreset = 'fhd';
      else if (v === 'vertical' && ASPECT_OF[s.renderPreset] !== 'vertical') s.renderPreset = 'story';
      else if (v === 'other') { $('#set-renderPreset').focus(); return; }
      app.lastPreset = s.renderPreset;
      app.commit(); syncSettings(); updateSizeInfo();
    };
    $('#btn-caption-auto').onclick = () => { app.state.settings.captionY = null; app.commit(); syncSettings(); };
    $('#btn-recolor').onclick = () => { app.state.people.forEach((p) => (p.color = null)); app.commit(); renderPeople(); toast('Everyone now uses the palette colors.'); };
  }

  // ---------- render size & export ----------
  function fillPresets() {
    const groups = {};
    FL.exporter.PRESETS.forEach((p) => (groups[p.group] = groups[p.group] || []).push(p));
    $('#set-renderPreset').innerHTML = Object.entries(groups).map(([g, list]) => `<optgroup label="${g}">${list.map((p) => `<option value="${p.key}">${p.star ? '★ ' : ''}${esc(p.label)}</option>`).join('')}</optgroup>`).join('');
    const enc = [['webcodecs', 'Frame by frame (best quality)', FL.exporter.supportsWebCodecs()], ['mediarecorder', 'Real time (keep this tab open)', FL.exporter.supportsVideo()]].filter((e) => e[2]);
    $('#set-encoder').innerHTML = enc.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
    if (!enc.find((e) => e[0] === app.state.settings.encoder) && enc[0]) app.state.settings.encoder = enc[0][0];
    if (!enc.length) { $('#btn-video').disabled = true; $('#video-hint').textContent = 'This browser can’t export video. Try a recent Chrome, Edge or Firefox.'; }
  }

  function updateSizeInfo() {
    syncFfmpeg();
    const s = app.state.settings, E = FL.exporter;
    const P = E.presetByKey(s.renderPreset);
    $('#size-note').textContent = (P.star ? '★ Recommended. ' : '') + P.note;
    $('#custom-size').hidden = P.key !== 'custom';
    const img = E.resolveSize(s, app.view.w, app.view.h, false);
    const vid = E.resolveSize(s, app.view.w, app.view.h, true);
    let info = `${img.w} × ${img.h} px · ${E.aspectLabel(img.w, img.h)}`;
    if (vid.adjusted) info += ` · video ${vid.w} × ${vid.h} (video sizes must be even)`;
    $('#size-info').textContent = info;
    const warn = (P.heavy ? 'Best for images. ' : '') + E.videoWarning(vid.w, vid.h, s.videoFps || 30);
    $('#size-warn').hidden = !warn.trim(); $('#size-warn').textContent = warn.trim();
    const enc = s.encoder === 'webcodecs' ? 'Frame by frame: renders every frame offline, so the timing is exact and it works with the tab in the background. It can be slower than real time on big sizes.' : 'Real time: records the whole story at the chosen playback speed. Keep this tab visible.';
    const mime = FL.exporter.pickMime(FL.audio.hasAudio(app.scene));
    if (FL.exporter.supportsVideo() || FL.exporter.supportsWebCodecs()) $('#video-hint').textContent = enc + (s.encoder !== 'webcodecs' && mime ? ` (${mime.startsWith('video/mp4') ? 'MP4' : 'WebM'})` : '');
    FL.exporter.audioPlan(s.encoder).then((plan) => {
      const hint = $('#opus-hint');
      const opusMp4 = FL.audio.hasAudio(app.scene) && plan && plan.container === 'mp4' && plan.audio === 'opus';
      hint.hidden = !opusMp4;
      hint.textContent = opusMp4 ? 'A small note: this browser can only add music to MP4 as Opus audio. It plays in browsers, VLC and most editors, but older QuickTime and iPhones may stay silent. For AAC audio, use the ffmpeg frames package under Advanced.' : '';
    });
  }

  // 1.6.3: while an export runs, leaving the page asks first (the progress shows in an overlay).
  let exporting = 0;
  window.addEventListener('beforeunload', (e) => { if (exporting > 0) { e.preventDefault(); e.returnValue = ''; return ''; } });
  const startExport = () => { exporting++; $('#rec').hidden = false; };
  const endExport = () => { exporting = Math.max(0, exporting - 1); if (!exporting) $('#rec').hidden = true; };

  /** Playback bar ⤓ (or E): open the panel at "Render size & export". */
  function openExport() {
    if (FL.wizard && FL.wizard.isOpen()) FL.wizard.close();
    app.setPanel && app.setPanel(true);
    const sec = $('#sec-share'); sec.open = true;
    sec.scrollIntoView({ block: 'start', behavior: 'auto' });
    const b = $('#btn-video').disabled ? $('#btn-png') : $('#btn-video');
    b.focus({ preventScroll: true });
  }

  function bindShare() {
    fillPresets();
    $('#btn-png').onclick = async () => {
      const r = await app.savePNG();
      toast(`Image saved (${r.w}×${r.h}).`);
    };
    let job = null;
    $('#btn-video').onclick = () => {
      if (job) return;
      startExport(); $('#btn-video').disabled = true;
      const word = app.state.settings.encoder === 'webcodecs' ? 'Encoding' : 'Recording';
      $('#rec-text').textContent = `${word}…`;
      job = app.exportVideo((p) => { $('#rec-bar').style.width = (p * 100).toFixed(1) + '%'; $('#rec-text').textContent = `${word}… ${Math.round(p * 100)}%`; });
      job.promise.then((r) => {
        FL.util.download(r.blob, `family-lifelines-${r.w}x${r.h}.${r.ext}`);
        toast(`Video saved (${r.ext.toUpperCase()}, ${r.w}×${r.h}, ${(r.blob.size / 1e6).toFixed(1)} MB).`);
      }).catch((e) => { if (e.message !== 'cancelled') toast('Export stopped: ' + e.message); })
        .finally(() => { job = null; endExport(); $('#btn-video').disabled = false; $('#rec-bar').style.width = '0'; });
    };
    $('#btn-rec-cancel').onclick = () => job && job.cancel();
  }

  // ---------- advanced: native ffmpeg ----------
  const FF_FIELDS = { container: 'ff-container', vcodec: 'ff-vcodec', crf: 'ff-crf', preset: 'ff-speed', pixFmt: 'ff-pixFmt', acodec: 'ff-acodec', abitrate: 'ff-abitrate', faststart: 'ff-faststart', extra: 'ff-extra' };
  function ffOptions() { return FL.ffmpegcmd.normalize(app.state.settings.ffmpeg); }
  function syncFfmpeg() {
    const C = FL.ffmpegcmd, v = ffOptions(), st = app.state.settings;
    const speeds = v.vcodec === 'libvpx-vp9' ? ['good', 'best'] : C.X26X_PRESETS;
    $('#ff-speed').innerHTML = speeds.map((p) => `<option>${p}</option>`).join('');
    Object.entries(FF_FIELDS).forEach(([k, id]) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = !!v[k]; else if (document.activeElement !== e) e.value = v[k]; });
    const match = Object.entries(C.PRESETS).find(([, p]) => Object.entries(p.v).every(([k, x]) => v[k] === x) && !v.extra);
    $('#ff-preset').value = match ? match[0] : '';
    const ex = C.parseExtra(v.extra);
    const items = [...ex.errors.map((e) => [e, '']), ...ex.warnings.map((e) => [e, 'warn']), ...C.issues(v).map((e) => [e, 'warn'])];
    $('#ff-issues').innerHTML = items.map(([t, c]) => `<li class="${c}">${esc(t)}</li>`).join('');
    const fps = Number(st.videoFps) || 30;
    $('#ff-command').value = C.toCommand(C.buildArgs(v, { fps, frameExt: st.frameFmt || 'jpg', hasAudio: FL.audio.hasAudio(app.scene) }));
    const size = FL.exporter.resolveSize(st, app.view.w, app.view.h, true);
    const frames = Math.round(app.scene.tl.total * fps);
    const mb = FL.exporter.estimateFramesMB(size.w, size.h, frames, st.frameFmt);
    $('#frames-hint').textContent = `${frames} frames at ${size.w}×${size.h}, about ${mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : mb + ' MB'}.` + (mb > 1500 ? ' That’s large: try JPEG, a smaller size, or a shorter duration.' : '');
    $('#btn-frames').disabled = ex.errors.length > 0;
  }
  function bindFfmpeg() {
    const C = FL.ffmpegcmd;
    $('#ff-preset').innerHTML += Object.entries(C.PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('');
    $('#ff-preset').onchange = (e) => { const p = C.PRESETS[e.target.value]; if (!p) return; app.state.settings.ffmpeg = Object.assign(ffOptions(), p.v, { extra: '' }); app.commit(); syncFfmpeg(); };
    Object.entries(FF_FIELDS).forEach(([k, id]) => {
      const e = document.getElementById(id);
      e.addEventListener(e.type === 'text' ? 'input' : 'change', () => {
        const o = ffOptions();
        o[k] = e.type === 'checkbox' ? e.checked : e.type === 'number' ? Number(e.value) : e.value;
        if (k === 'vcodec' && !C.VCODECS[o.vcodec].includes(o.container)) o.container = C.VCODECS[o.vcodec][0];
        if (k === 'vcodec') o.preset = o.vcodec === 'libvpx-vp9' ? 'good' : 'slow';
        app.state.settings.ffmpeg = o; app.commit(); syncFfmpeg();
      });
    });
    $('#btn-ff-reset').onclick = () => { app.state.settings.ffmpeg = Object.assign({}, C.DEFAULTS); app.commit(); syncFfmpeg(); toast('ffmpeg options reset.'); };
    $('#btn-ff-copy').onclick = async () => {
      const t = $('#ff-command').value;
      try { await navigator.clipboard.writeText(t); toast('Command copied.'); } catch (e) { $('#ff-command').select(); document.execCommand && document.execCommand('copy'); toast('Command selected. Press Ctrl/⌘+C to copy.'); }
    };
    let job = null;
    $('#btn-frames').onclick = () => {
      if (job) return;
      startExport(); $('#btn-frames').disabled = true;
      job = app.exportFrames((p) => { $('#rec-bar').style.width = (p * 100).toFixed(1) + '%'; $('#rec-text').textContent = `Rendering frames… ${Math.round(p * 100)}%`; });
      job.promise.then((r) => { FL.util.download(r.blob, `family-lifelines-frames-${r.w}x${r.h}.zip`); toast(`Frames package saved (${r.frames} frames, ${(r.blob.size / 1e6).toFixed(0)} MB).`); })
        .catch((e) => { if (e.message !== 'cancelled') toast('Export stopped: ' + e.message); })
        .finally(() => { job = null; endExport(); $('#btn-frames').disabled = false; $('#rec-bar').style.width = '0'; });
    };
    const prevCancel = $('#btn-rec-cancel').onclick;
    $('#btn-rec-cancel').onclick = () => { if (job) job.cancel(); else prevCancel && prevCancel(); };
  }

  // ---------- music ----------
  function updateMusic() {
    const has = !!FL.audio.buffer;
    $('#music-name').textContent = has ? `♪ ${FL.audio.name} (${Math.round(FL.audio.buffer.duration)} s)` : 'No music chosen';
    const src = app.state.settings.musicSource;
    $('#music-file-row').classList.toggle('off', src !== 'file');
    $('#sound-hint').textContent = src === 'ambient'
      ? 'A soft ambient pad, made right here in your browser (no file needed). Volume and fades below apply to it, and it goes into exported videos.'
      : src === 'none' ? (app.state.settings.chimes ? 'Only the chimes will sound.' : 'The story plays in silence.')
      : 'Choose an audio file below. ' + (app.state.settings.chimes ? 'The chimes play on top of it.' : 'You can add gentle chimes as each star appears.');
    $('#btn-music-clear').hidden = !has;
    $('#btn-music').textContent = has ? 'Change…' : 'Choose audio…';
  }
  function bindMusic() {
    $('#btn-music').onclick = () => $('#file-music').click();
    $('#file-music').onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { await FL.audio.loadFile(f); app.state.settings.musicName = f.name; app.state.settings.musicSource = 'file'; app.commit(); syncSettings(); updateMusic(); updateSizeInfo(); app.syncAudio(); toast(`Music added: ${f.name}`); }
      catch (err) { toast('Couldn’t read that audio file.'); console.warn(err); }
    };
    $('#btn-music-clear').onclick = async () => { await FL.audio.clear(); app.state.settings.musicName = null; app.commit(); updateMusic(); updateSizeInfo(); toast('Music removed.'); };
    FL.audio.restore().then((name) => { if (name) { updateMusic(); updateSizeInfo(); app.syncAudio(); } });
  }

  // ---------- data ----------
  // 1.6.3: replacing the sky (Import, Start fresh, Load example) keeps a full snapshot (people + settings).
  // An Undo button at the top of the panel brings it back until the next replace, even after a reload.
  const UNDO_KEY = 'family-lifelines:undo';
  const NUDGE_KEY = 'family-lifelines:nudged';      // sessionStorage: the backup nudge shows once per session
  const BACKUP_KEY = 'family-lifelines:backedUpAt'; // when the last JSON backup was made
  let undoSnap = null;
  const edited = new Set();

  function readUndo() { try { const v = JSON.parse(localStorage.getItem(UNDO_KEY) || 'null'); return v && v.state && Array.isArray(v.state.people) ? v : null; } catch (e) { return null; } }
  function writeUndo(snap) { undoSnap = snap; try { if (snap) localStorage.setItem(UNDO_KEY, JSON.stringify(snap)); else localStorage.removeItem(UNDO_KEY); } catch (e) { /* storage full: undo still works this session */ } syncUndo(); }
  function syncUndo() {
    const b = $('#btn-undo-replace');
    b.hidden = !undoSnap;
    if (undoSnap) { b.textContent = undoSnap.redo ? 'Redo' : `Undo ${undoSnap.label}`; b.title = undoSnap.redo ? `Put back the sky from before you pressed Undo` : `Bring back the sky you had before “${undoSnap.label}”`; }
  }
  /** Nothing to lose? (the example family, or an empty sky) */
  function hasOwnData() {
    return !app.state.isSample && app.state.people.some((p) => (p.name || '').trim() || Number.isInteger(p.birth) || Number.isInteger(p.joined));
  }
  function applyState(next) {
    app.state.people = next.people; app.state.isSample = !!next.isSample;
    if (next.settings) app.state.settings = next.settings;
    app.state.extra = next.extra || {}; // 2.0: unknown top-level fields of an imported file are kept
    openId = next.openId || null;
    app.commit(); app.replay(); renderPeople(); syncSettings(); updateSizeInfo(); updateMusic(); app.syncAudio();
    if (FL.wizard) FL.wizard.refresh();
  }
  function replace(next, msg, label) {
    writeUndo({ label, at: new Date().toISOString(), state: FL.model.serialize(app.state) });
    applyState(next);
    toast(msg, undoReplace);
    if (FL.wizard) FL.wizard.onReplaced(label); // 2.0: the guide moves on (an imported file opens the summary)
  }
  function undoReplace() {
    const snap = undoSnap || readUndo(); if (!snap) return;
    let prev;
    try { prev = FL.model.deserialize(snap.state); } catch (e) { toast('That earlier sky couldn’t be read.'); writeUndo(null); return; }
    // swap: what we leave behind can be put back with Redo
    writeUndo({ label: snap.label, redo: !snap.redo, at: new Date().toISOString(), state: FL.model.serialize(app.state) });
    applyState(prev);
    toast(snap.redo ? 'Put back.' : 'Your earlier sky is back.');
  }

  function backup(where) {
    const blob = new Blob([JSON.stringify(FL.model.serialize(app.state), null, 2)], { type: 'application/json' });
    FL.util.download(blob, 'family-lifelines.json');
    try { localStorage.setItem(BACKUP_KEY, new Date().toISOString()); } catch (e) { /* ignore */ }
    edited.clear(); $('#backup-nudge').hidden = true;
    syncSaveStatus();
    if (where !== 'quiet') toast('Backed up to family-lifelines.json');
  }

  function syncSaveStatus() {
    const st = $('#save-status'); if (!st) return;
    const ok = app.saved !== false;
    st.textContent = !ok ? 'Couldn’t save on this device' : app.state.isSample ? 'Example data · saved on this device' : 'Saved on this device';
    st.classList.toggle('bad', !ok);
    let at = null; try { at = localStorage.getItem(BACKUP_KEY); } catch (e) { /* ignore */ }
    $('#btn-backup').title = 'Download your family and settings as a JSON file' + (at ? `. Last backup: ${new Date(at).toLocaleString()}` : '. No backup yet');
  }

  /** A gentle, dismissible nudge after a few real edits: once per session, never for the example. */
  function noteEdit(id) {
    if (app.state.isSample) return;
    edited.add(id);
    let shown = false; try { shown = sessionStorage.getItem(NUDGE_KEY) === '1'; } catch (e) { /* ignore */ }
    if (shown || edited.size < 3) return;
    try { sessionStorage.setItem(NUDGE_KEY, '1'); } catch (e) { /* ignore */ }
    $('#backup-nudge').hidden = false;
  }

  /** Ask before replacing a sky that has the user's own people in it. Resolves true to go ahead. */
  function confirmReplace(what) {
    const d = $('#confirm-replace');
    if (!hasOwnData() || !d || typeof d.showModal !== 'function') return Promise.resolve(true);
    $('#cr-what').textContent = what || '';
    $('#cr-backup').textContent = 'Back up';
    return new Promise((resolve) => {
      const done = (v) => { d.removeEventListener('close', onClose); if (d.open) d.close(); resolve(v); };
      const onClose = () => done(false);
      $('#cr-backup').onclick = () => { backup('quiet'); $('#cr-backup').textContent = 'Backed up ✓'; };
      $('#cr-replace').onclick = () => done(true);
      $('#cr-cancel').onclick = () => done(false);
      d.addEventListener('close', onClose);
      d.showModal();
      $('#cr-cancel').focus();
    });
  }

  function startFresh() {
    const me = FL.model.makePerson({ role: 'Me', colorIdx: 2 });
    replace({ people: [me], isSample: false, openId: me.id }, 'A fresh, quiet sky. Start with your birth year.', 'start fresh');
    if (FL.wizard && FL.wizard.isOpen()) return;
    const inp = document.querySelector(`[data-id="${me.id}"] [data-f=birth]`); inp && inp.focus();
  }

  function bindData() {
    undoSnap = readUndo(); syncUndo();
    $('#btn-undo-replace').onclick = undoReplace;
    $('#btn-backup').onclick = () => backup();
    $('#btn-nudge-backup').onclick = () => backup();
    $('#btn-nudge-dismiss').onclick = () => { $('#backup-nudge').hidden = true; };
    $('#btn-sample').onclick = () => replace({ people: FL.model.sampleFamily(), isSample: true }, 'Example family loaded (example data).', 'example');
    $('#btn-fresh').onclick = startFresh;
    $('#btn-export').onclick = () => backup();
    $('#btn-export-settings').onclick = () => FL.util.download(new Blob([FL.model.settingsToJSON(app.state.settings)], { type: 'application/json' }), 'family-lifelines-settings.json');
    $('#btn-export-ini').onclick = () => FL.util.download(new Blob([FL.model.settingsToINI(app.state.settings)], { type: 'text/plain' }), 'family-lifelines-settings.ini');
    $('#btn-import-settings').onclick = () => $('#file-settings').click();
    $('#file-settings').onchange = async (e) => {
      const file = e.target.files[0]; e.target.value = '';
      if (!file) return;
      try {
        const next = FL.model.parseSettings(await file.text());
        delete next.musicName;
        Object.assign(app.state.settings, next);
        app.commit(); syncSettings(); renderPeople(); updateSizeInfo(); app.syncAudio();
        toast(`Settings imported (${Object.keys(next).length}).`);
      } catch (err) { toast(err instanceof SyntaxError ? 'That file isn’t valid JSON.' : err.message); }
    };
    $('#btn-import').onclick = () => $('#file-import').click();
    $('#file-import').onchange = async (e) => {
      const file = e.target.files[0]; e.target.value = '';
      if (!file) return;
      let next;
      try { next = FL.model.deserialize(JSON.parse(await file.text())); }
      catch (err) { toast(err instanceof SyntaxError ? 'That file isn’t valid JSON.' : err.message); return; }
      const n = next.people.length;
      if (!(await confirmReplace(`“${file.name}” has ${n} ${n === 1 ? 'person' : 'people'} and its own settings.`))) { toast('Nothing changed.'); return; }
      replace(next, `Imported ${n} people.`, 'import');
    };
  }

  function init(a) {
    app = a;
    bindSettings(); bindShare(); bindFfmpeg(); bindMusic(); bindData();
    $('#btn-add').onclick = () => {
      const list = app.state.people;
      const p = FL.model.makePerson({ role: list.some((q) => q.role === 'Me') ? 'Mom' : 'Me', colorIdx: FL.model.nextColorIdx(list) });
      list.push(p); openId = p.id; app.state.isSample = false;
      app.commit(); renderPeople(); noteEdit(p.id);
      const inp = document.querySelector(`[data-id="${p.id}"] [data-f=name]`); inp && inp.focus();
    };
    renderPeople(); syncSettings(); updateSizeInfo(); updateMusic(); syncSaveStatus();
    window.addEventListener('resize', updateSizeInfo);
  }

  FL.ui = {
    init, renderPeople, syncSettings, toast, updateSizeInfo, openExport, syncSaveStatus: () => app && syncSaveStatus(), undoReplace,
    // 2.0: used by the guided setup (wizard.js)
    startFresh: () => startFresh(), loadExample: () => $('#btn-sample').click(), importFile: () => $('#file-import').click(),
    backup: () => backup(), hasOwnData: () => hasOwnData(), updateMusic: () => updateMusic(), noteEdit: (id) => noteEdit(id),
    refreshAll() { renderPeople(); syncSettings(); updateSizeInfo(); updateMusic(); },
  };
})();
