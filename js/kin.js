/* kin.js — who is whose parent and partner, worked out from the roles (relative to "Me").
 *
 * Used for three things:
 *  • Parents' lines join: a child's line grows out of the point where both parents' lines meet.
 *  • Kinship lines: faint dashed lines between stars (and, at the end, the living) who are family,
 *    pets included (to their owner: the "via" person, else Me).
 *  • Whose story: retell the same sky from someone else's point of view. Everyone gets a role
 *    relative to that person (Mom, Grandpa, Brother-in-law…), so the family-tree layout, the age
 *    scale and the "Me" highlight all follow them. Names stay the same.
 * Nothing here changes the saved people; "Whose story" works on copies. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});
  const isInt = Number.isInteger;
  const L = () => FL.layout;
  const startOf = (p) => FL.model.startOf(p);

  const FEMALE = new Set(['Mom', 'Wife', 'Daughter', 'Stepdaughter', 'Stepmom', 'Sister', 'Niece', 'Maternal Grandma', 'Paternal Grandma', 'Grandma', 'Great-grandma', 'Aunt', 'Mother-in-law', 'Sister-in-law']);
  const MALE = new Set(['Dad', 'Husband', 'Son', 'Stepson', 'Stepdad', 'Brother', 'Nephew', 'Maternal Grandpa', 'Paternal Grandpa', 'Grandpa', 'Great-grandpa', 'Uncle', 'Father-in-law', 'Brother-in-law']);
  const genderOf = (p) => (FEMALE.has(p.role) ? 'f' : MALE.has(p.role) ? 'm' : null);
  const CHILD_ROLES = new Set(['Son', 'Daughter', 'Child', 'Stepson', 'Stepdaughter']);
  const isChildRole = (p) => CHILD_ROLES.has(p.role);
  const isStep = (p) => p.role === 'Stepson' || p.role === 'Stepdaughter';

  /** End of a person's own line (Infinity while still in the sky). */
  function lineEnd(p) {
    if (p.ending === 'passed' && isInt(p.death)) return p.death;
    if ((p.ending === 'drifted' || p.ending === 'reconnected') && isInt(p.left)) return p.left;
    return Infinity;
  }
  /** Is this person's line in the sky in year y? */
  function inSkyAt(p, y) {
    const s = startOf(p);
    if (!isInt(s) || s > y) return false;
    if (y <= lineEnd(p)) return true;
    return p.ending === 'reconnected' && y >= (isInt(p.back) ? p.back : Infinity);
  }

  /** Partners of Me (type partner), in the order they joined. */
  const partnersOfMe = (people) => people.filter((q) => q.type === 'partner' && q.role !== 'Me').sort((a, b) => (startOf(a) ?? 0) - (startOf(b) ?? 0));

  /** Auto "other parent" for a child of Me: the partner who was in the sky the year the child was born. */
  function autoOtherParent(child, people) {
    const B = isInt(child.birth) ? child.birth : startOf(child);
    if (!isInt(B)) return null;
    const c = partnersOfMe(people).filter((q) => inSkyAt(q, B) || (isInt(q.left) && q.left === B));
    return c.length ? c[c.length - 1] : null;
  }

  /** A pet's owner: the person in its "via" (related through) field if that person is in the sky, else Me. */
  function ownerOf(pet, people, me) {
    const v = pet.via && people.find((q) => q.id === pet.via && q.id !== pet.id && q.type !== 'pet');
    return v || me || null;
  }

  /** Builds { parents: Map(id → [ids]), partners: [[a, b]], pets: [[petId, ownerId]] } from the roles. */
  function build(people) {
    const byRole = (r) => people.find((p) => p.role === r) || null;
    const me = byRole('Me'), mom = byRole('Mom'), dad = byRole('Dad');
    const sideOf = (p) => L().sideOf(p);
    const grand = (side) => {
      const pre = side === 'mom' ? 'Maternal' : 'Paternal';
      const f = byRole(`${pre} Grandma`) || people.find((p) => p.role === 'Grandma' && sideOf(p) === side) || null;
      const m = byRole(`${pre} Grandpa`) || people.find((p) => p.role === 'Grandpa' && sideOf(p) === side) || null;
      return [f, m].filter(Boolean);
    };
    const partners = partnersOfMe(people);
    const firstPartner = partners[0] || null;
    const inLawParents = (q) => people.filter((r) => (r.role === 'Mother-in-law' || r.role === 'Father-in-law') && ((partners.some((x) => x.id === r.via) ? r.via : firstPartner && firstPartner.id) === q.id));
    const parents = new Map();
    const set = (p, list) => { const ids = list.filter((x) => x && x.id !== p.id).map((x) => x.id); if (ids.length) parents.set(p.id, ids.slice(0, 2)); };
    for (const p of people) {
      if (p.role === 'Me' || ['Sister', 'Brother', 'Sibling'].includes(p.role)) set(p, [mom, dad]);
      else if (isChildRole(p) && me) {
        let other = null;
        if (p.otherParent === 'none') other = null;
        else if (p.otherParent) other = people.find((q) => q.id === p.otherParent) || null;
        else if (!isStep(p)) other = autoOtherParent(p, people);
        set(p, isStep(p) ? [other] : [me, other]);
      } else if (p.role === 'Mom') set(p, grand('mom'));
      else if (p.role === 'Dad') set(p, grand('dad'));
      else if ((p.role === 'Aunt' || p.role === 'Uncle') && (sideOf(p) === 'mom' || sideOf(p) === 'dad')) set(p, grand(sideOf(p)));
      else if (p.role === 'Sister-in-law' || p.role === 'Brother-in-law') {
        const q = partners.find((x) => x.id === p.via) || firstPartner;
        if (q) set(p, inLawParents(q));
      }
    }
    for (const q of partners) { const ip = inLawParents(q); if (ip.length) parents.set(q.id, ip.map((x) => x.id).slice(0, 2)); }
    const pairs = [];
    const pair = (a, b) => { if (a && b && a.id !== b.id && !pairs.some(([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id))) pairs.push([a.id, b.id]); };
    pair(mom, dad);
    partners.forEach((q) => pair(me, q));
    for (const side of ['mom', 'dad']) { const g = grand(side); if (g.length === 2) pair(g[0], g[1]); }
    partners.forEach((q) => { const ip = inLawParents(q); if (ip.length === 2) pair(ip[0], ip[1]); });
    const stepmom = byRole('Stepmom'), stepdad = byRole('Stepdad');
    pair(stepmom, dad); pair(stepdad, mom);
    // any two parents of the same child are partners too (e.g. Me + the other parent of a child)
    parents.forEach((ids) => { if (ids.length === 2) pair(people.find((x) => x.id === ids[0]), people.find((x) => x.id === ids[1])); });
    // 1.6.1: pets are family: each pet is tied to its owner (kinship lines, closing constellation)
    const pets = [];
    people.filter((p) => p.type === 'pet').forEach((p) => { const o = ownerOf(p, people, me); if (o && o.id !== p.id) pets.push([p.id, o.id]); });
    return { parents, partners: pairs, pets };
  }

  /** Births where both parents' lines are in the sky: [{ id, a, b, B }]. */
  function births(people, kin) {
    const byId = new Map(people.map((p) => [p.id, p]));
    const out = [];
    kin.parents.forEach((ids, id) => {
      const c = byId.get(id);
      if (!c || ids.length !== 2 || !isInt(c.birth)) return;
      if (isInt(c.joined) && c.joined !== c.birth) return; // joined later (e.g. adopted / met later): no shared start
      const a = byId.get(ids[0]), b = byId.get(ids[1]);
      if (!a || !b) return;
      const B = c.birth;
      if (!inSkyAt(a, B) || !inSkyAt(b, B)) return;
      if (startOf(a) > B - 1 || startOf(b) > B - 1) return; // a parent needs at least a year of line to bend
      out.push({ id, a: a.id, b: b.id, B });
    });
    return out;
  }

  // ---------- Whose story ----------
  const G = (g, f, m, n) => (g === 'f' ? f : g === 'm' ? m : n);
  /** People copied with roles relative to `centerId`. Returns null if that person can't be the center. */
  function retell(people, kin, centerId) {
    const center = people.find((p) => p.id === centerId);
    if (!center || center.role === 'Me' || !isInt(center.birth)) return null;
    const adj = new Map(people.map((p) => [p.id, []]));
    const add = (a, b, k) => adj.has(a) && adj.has(b) && adj.get(a).push([b, k]);
    kin.parents.forEach((ids, c) => ids.forEach((pid) => { add(c, pid, 'U'); add(pid, c, 'D'); }));
    kin.partners.forEach(([a, b]) => { add(a, b, 'P'); add(b, a, 'P'); });
    // breadth-first: the shortest relationship wins
    const info = new Map([[centerId, { path: '', side: null, via: null }]]);
    const queue = [centerId];
    const parentsOfCenter = (kin.parents.get(centerId) || []).map((id) => people.find((p) => p.id === id)).filter(Boolean);
    const sideFor = new Map();
    if (parentsOfCenter.length) {
      const g = parentsOfCenter.map(genderOf);
      let s0 = g[0] === 'f' ? 'mom' : g[0] === 'm' ? 'dad' : null, s1 = g[1] === 'f' ? 'mom' : g[1] === 'm' ? 'dad' : null;
      if (parentsOfCenter.length === 2) {
        if (!s0 && !s1) { s0 = 'mom'; s1 = 'dad'; }
        else if (!s0) s0 = s1 === 'mom' ? 'dad' : 'mom';
        else if (!s1) s1 = s0 === 'mom' ? 'dad' : 'mom';
        else if (s0 === s1) s1 = s0 === 'mom' ? 'dad' : 'mom';
        sideFor.set(parentsOfCenter[1].id, s1);
      }
      sideFor.set(parentsOfCenter[0].id, s0 || 'mom');
    }
    while (queue.length) {
      const id = queue.shift(), cur = info.get(id);
      if (cur.path.length >= 4) continue;
      for (const [nb, k] of adj.get(id) || []) {
        if (info.has(nb)) continue;
        const path = cur.path + k;
        const side = cur.side || (k === 'U' ? sideFor.get(nb) || 'mom' : k === 'P' ? 'partner' : k === 'D' ? 'household' : null);
        info.set(nb, { path, side, via: cur.via || (k === 'P' ? nb : null) });
        queue.push(nb);
      }
    }
    const MAT = { mom: 'Maternal', dad: 'Paternal' };
    const copyOf = (p) => {
      const q = Object.assign({}, p, { _origRole: p.role });
      const r = info.get(p.id);
      const set = (role, o = {}) => Object.assign(q, { role, customRole: o.label || '', type: o.type || L().roleInfo(role).type, side: o.side || 'auto', _gen: o.gen, via: o.via || null });
      // unnamed people: the center keeps their own role as a name ("Mom"), and the original Me shows as "You"
      if (p.id === centerId) { set('Me', { type: 'family' }); q.joined = null; if (!(p.name || '').trim()) q.name = FL.model.roleLabel(p); return q; }
      if (p.role === 'Me' && !(p.name || '').trim()) q.name = 'You';
      const friendLike = L().isFriendLike(p) || p.type === 'pet';
      if (!r) {
        if (friendLike) return q;
        // family we can't place relative to them: keep them in the sky as "Relative"
        set('Custom', { label: 'Relative', type: 'family', side: sideOfUnplaced(p), gen: L().roleInfo(p.role).gen });
        return q;
      }
      const g = genderOf(p), side = r.side;
      switch (r.path) {
        case 'U': set(side === 'dad' ? 'Dad' : 'Mom', { type: 'family' }); break;
        case 'UU': set(g ? `${MAT[side] || 'Maternal'} ${g === 'f' ? 'Grandma' : 'Grandpa'}` : 'Custom', { label: 'Grandparent', type: 'family', side: g ? 'auto' : side, gen: 2 }); break;
        case 'UUU': set(G(g, 'Great-grandma', 'Great-grandpa', 'Custom'), { label: 'Great-grandparent', type: 'family', side, gen: 3 }); break;
        case 'UD': set(G(g, 'Sister', 'Brother', 'Sibling'), { type: 'family' }); break;
        case 'UUD': set(G(g, 'Aunt', 'Uncle', 'Custom'), { label: 'Aunt or uncle', type: 'family', side, gen: 1 }); break;
        case 'UDD': set(G(g, 'Niece', 'Nephew', 'Custom'), { label: 'Niece or nephew', type: 'family', side: 'siblings', gen: -1 }); break;
        case 'UUDD': set('Cousin', { type: 'family', side, gen: 0 }); break;
        case 'UP': set(G(g, 'Stepmom', 'Stepdad', 'Custom'), { label: 'Step-parent', type: 'family', side, gen: 1 }); break;
        case 'D': set(G(g, 'Daughter', 'Son', 'Child'), { type: 'family' }); break;
        case 'DD': set('Custom', { label: G(g, 'Granddaughter', 'Grandson', 'Grandchild'), type: 'family', side: 'household', gen: -2 }); break;
        case 'DP': set('Custom', { label: G(g, 'Daughter-in-law', 'Son-in-law', 'Child’s partner'), type: 'family', side: 'household', gen: -1 }); break;
        case 'P': set(G(g, 'Wife', 'Husband', 'Partner'), { type: 'partner' }); q.joined = isInt(p.joined) ? p.joined : isInt(center.joined) ? center.joined : null; break;
        case 'PU': set(G(g, 'Mother-in-law', 'Father-in-law', 'Custom'), { label: 'Parent-in-law', type: 'family', side: 'partner', gen: 1, via: r.via }); break;
        case 'PD': set(G(g, 'Stepdaughter', 'Stepson', 'Custom'), { label: 'Stepchild', type: 'family', side: 'auto', gen: -1 }); break;
        case 'PUD': case 'UDP': set(G(g, 'Sister-in-law', 'Brother-in-law', 'Custom'), { label: 'Sibling-in-law', type: 'family', side: 'partner', gen: 0, via: r.via }); break;
        default: {
          const ups = (r.path.match(/U/g) || []).length, downs = (r.path.match(/D/g) || []).length;
          set('Custom', { label: 'Relative', type: 'family', side: side === 'household' ? 'household' : side || 'mom', gen: ups - downs, via: r.via });
        }
      }
      // "joined my sky" was about Me; a blood relative of the new center is there from birth
      if (!r.path.includes('P') && isInt(p.birth)) q.joined = null;
      return q;
    };
    const sideOfUnplaced = (p) => { const s = L().sideOf(p); return s === 'center' ? 'household' : s; };
    const out = people.map(copyOf);
    // Drifting apart is between two people: if the storyteller drifted from Me, then in their story Me drifts from them.
    const c = out.find((q) => q.id === centerId);
    if (c.ending === 'drifted' || c.ending === 'reconnected') {
      const oldMe = out.find((q) => q._origRole === 'Me');
      const { ending, left, back } = c;
      Object.assign(c, { ending: 'present', left: null, back: null });
      if (oldMe && oldMe.ending === 'present' && isInt(left) && left >= (startOf(oldMe) ?? Infinity)) Object.assign(oldMe, { ending, left, back });
    }
    // parents of the new center who were partners: their "together" year is the partner's joined year
    const nm = out.find((q) => q.role === 'Mom'), nd = out.find((q) => q.role === 'Dad');
    if (nm && nd && !isInt(nm.together) && !isInt(nd.together)) {
      const om = people.find((p) => p.id === nm.id), od = people.find((p) => p.id === nd.id);
      const j = [om, od].find((p) => p.type === 'partner' && isInt(p.joined));
      if (j) nd.together = j.joined;
    }
    return out;
  }

  /** People who can tell the story: anyone with a birth year who isn't a pet. */
  const storytellers = (people) => people.filter((p) => isInt(p.birth) && p.type !== 'pet');

  FL.kin = { build, ownerOf, births, retell, autoOtherParent, storytellers, inSkyAt, isChildRole, genderOf, partnersOfMe };
})();
