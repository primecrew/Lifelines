/* layout.js — roles, person types, and the automatic family-tree layout.
 *
 * Auto layout (default):   friends | Mom's side … | siblings | ME | partner, kids | partner's side | … Dad's side | friends
 *  • "Me" sits in the center.
 *  • Within each side the generations go outward: cousins → parents/aunts → grandparents → great-grandparents.
 *  • Kids and pets fill whichever side is shorter, close to the center, to keep things balanced.
 *  • Friends and acquaintances go in an outer lane, with a little extra gap.
 * Manual layout uses the list order from the panel. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});

  // role → defaults. gen: generation relative to Me (+ older). side: mom|dad|household|siblings|partner|friends.
  // type: family|partner|friend|acquaintance|pet|other. direct: on the direct ancestral line. blood: false → "joined my sky" is relevant.
  const R = (type, side, gen, direct = false, blood = true) => ({ type, side, gen, direct, blood });
  const ROLE_INFO = {
    'Me': R('family', 'center', 0, true),
    'Wife': R('partner', 'household', 0, false, false), 'Husband': R('partner', 'household', 0, false, false), 'Partner': R('partner', 'household', 0, false, false),
    'Son': R('family', 'household', -1), 'Daughter': R('family', 'household', -1), 'Child': R('family', 'household', -1),
    'Stepson': R('family', 'household', -1, false, false), 'Stepdaughter': R('family', 'household', -1, false, false),
    'Mom': R('family', 'mom', 1, true), 'Dad': R('family', 'dad', 1, true),
    'Stepmom': R('family', 'dad', 1, false, false), 'Stepdad': R('family', 'mom', 1, false, false),
    'Sister': R('family', 'siblings', 0), 'Brother': R('family', 'siblings', 0), 'Sibling': R('family', 'siblings', 0),
    'Half-sibling': R('family', 'siblings', 0), 'Step-sibling': R('family', 'siblings', 0, false, false),
    'Niece': R('family', 'siblings', -1), 'Nephew': R('family', 'siblings', -1),
    'Maternal Grandma': R('family', 'mom', 2, true), 'Maternal Grandpa': R('family', 'mom', 2, true),
    'Paternal Grandma': R('family', 'dad', 2, true), 'Paternal Grandpa': R('family', 'dad', 2, true),
    'Grandma': R('family', 'mom', 2, true), 'Grandpa': R('family', 'dad', 2, true),
    'Great-grandma': R('family', 'mom', 3, true), 'Great-grandpa': R('family', 'dad', 3, true),
    'Aunt': R('family', 'mom', 1), 'Uncle': R('family', 'dad', 1), 'Cousin': R('family', 'mom', 0),
    'Mother-in-law': R('family', 'partner', 1, false, false), 'Father-in-law': R('family', 'partner', 1, false, false),
    'Sister-in-law': R('family', 'partner', 0, false, false), 'Brother-in-law': R('family', 'partner', 0, false, false),
    'Godparent': R('family', 'mom', 1, false, false),
    'First love': R('friend', 'friends', 0, false, false), 'Friend': R('friend', 'friends', 0, false, false), 'Best friend': R('friend', 'friends', 0, false, false),
    'Colleague': R('acquaintance', 'friends', 0, false, false), 'Neighbor': R('acquaintance', 'friends', 0, false, false), 'Mentor': R('acquaintance', 'friends', 1, false, false),
    'Pet': R('pet', 'household', -1, false, false),
    'Custom': R('other', 'friends', 0, false, false),
  };
  const ROLE_GROUPS = [
    ['You & home', ['Me', 'Wife', 'Husband', 'Partner', 'Son', 'Daughter', 'Child', 'Stepson', 'Stepdaughter', 'Pet']],
    ['Parents & siblings', ['Mom', 'Dad', 'Stepmom', 'Stepdad', 'Sister', 'Brother', 'Sibling', 'Half-sibling', 'Step-sibling', 'Niece', 'Nephew']],
    ['Grandparents', ['Maternal Grandma', 'Maternal Grandpa', 'Paternal Grandma', 'Paternal Grandpa', 'Grandma', 'Grandpa', 'Great-grandma', 'Great-grandpa']],
    ['Extended & in-laws', ['Aunt', 'Uncle', 'Cousin', 'Godparent', 'Mother-in-law', 'Father-in-law', 'Sister-in-law', 'Brother-in-law']],
    ['Friends & others', ['Friend', 'Best friend', 'First love', 'Colleague', 'Neighbor', 'Mentor', 'Custom']],
  ];
  const ROLES = ROLE_GROUPS.flatMap((g) => g[1]);
  const TYPES = { family: 'Family', partner: 'Partner', friend: 'Friend', acquaintance: 'Acquaintance', pet: 'Pet', other: 'Other' };
  const SIDES = { auto: 'Auto', mom: 'Mom’s side', dad: 'Dad’s side', partner: 'Partner’s side', friends: 'Friends lane' };
  const ENDINGS = { present: 'Still in my life', passed: 'Passed away', drifted: 'Drifted apart', reconnected: 'Reconnected' };

  const roleInfo = (role) => ROLE_INFO[role] || ROLE_INFO.Custom;
  const isFriendLike = (p) => p.type === 'friend' || p.type === 'acquaintance' || p.type === 'other';

  /** Effective side used by the layout. */
  function sideOf(p) {
    if (p.role === 'Me') return 'center';
    if (p.side && p.side !== 'auto') return p.side;
    if (isFriendLike(p)) return 'friends';
    const info = roleInfo(p.role);
    if (p.type === 'partner') return 'household';
    if (p.type === 'pet') return 'household';
    return info.side;
  }

  /**
   * @returns Map id → { frac (0..1 across the lane area), lane: 'main'|'friend', outward: -1|1 }
   */
  function computeLayout(people, mode) {
    const out = new Map();
    if (!people.length) return out;
    if (mode === 'manual') {
      const n = people.length;
      people.forEach((p, i) => out.set(p.id, { frac: (i + 0.5) / n, lane: isFriendLike(p) ? 'friend' : 'main', outward: i < n / 2 ? -1 : 1 }));
      return out;
    }
    const byStart = (a, b) => ((a.birth ?? a.joined ?? 0) - (b.birth ?? b.joined ?? 0));
    const genOf = (p) => (Number.isFinite(p._gen) ? p._gen : roleInfo(p.role).gen); // _gen: set by "Whose story"
    const genSort = (a, b) => (genOf(a) - genOf(b)) || (Number(roleInfo(b.role).direct) - Number(roleInfo(a.role).direct)) || byStart(a, b);
    const groups = { center: [], siblings: [], mom: [], dad: [], household: [], partner: [], friends: [] };
    people.forEach((p) => (groups[sideOf(p)] || groups.friends).push(p));
    const partners = groups.household.filter((p) => p.type === 'partner').sort(byStart);
    const pets = groups.household.filter((p) => p.type === 'pet').sort(byStart);
    const little = groups.household.filter((p) => p.type !== 'partner' && p.type !== 'pet').sort(byStart);
    // inner → outer
    const sibs = groups.siblings.sort((a, b) => genOf(b) - genOf(a) || byStart(a, b));
    // pets live right beside Me: innermost slot on whichever side has fewer entries
    const petsL = [], petsR = [];
    pets.forEach((p) => ((sibs.length + petsL.length) <= (partners.length + petsR.length) ? petsL : petsR).push(p));
    const left = [...petsL, ...sibs];
    const right = [...petsR, ...partners];
    // Each partner's relatives form their own block, in the order the partners appear (default: the first partner).
    const inLawBlocks = () => {
      const rel = groups.partner.slice().sort(genSort), out = [];
      const ids = new Set(partners.map((q) => q.id)), first = partners[0] && partners[0].id;
      partners.forEach((q) => rel.filter((r) => (ids.has(r.via) ? r.via : first) === q.id).forEach((r) => out.push(r)));
      rel.filter((r) => !out.includes(r)).forEach((r) => out.push(r));
      return out;
    };
    // kids & pets go to whichever side is currently shorter (closest to the center)
    const leftOuter = groups.mom.sort(genSort), rightOuter = [...inLawBlocks(), ...groups.dad.sort(genSort)];
    little.forEach((p) => ((left.length + leftOuter.length) < (right.length + rightOuter.length) ? left : right).push(p));
    left.push(...leftOuter); right.push(...rightOuter);
    const fl = [], fr = [];
    groups.friends.sort((a, b) => (a.joined ?? a.birth ?? 0) - (b.joined ?? b.birth ?? 0)).forEach((p) => ((left.length + fl.length) <= (right.length + fr.length) ? fl : fr).push(p));
    const GAP = 0.6; // extra breathing room before the friends lane
    // Your household (partners, kids, pets) sits closer to Me than the wider family: smaller steps between slots.
    const HOUSE = new Set([...partners, ...pets, ...little]), STEP = 0.62;
    const cum = (arr) => { let t = 0; return arr.map((p) => (t += HOUSE.has(p) ? STEP : 1)); };
    const cl = cum(left), cr = cum(right);
    const endL = cl.length ? cl[cl.length - 1] : 0, endR = cr.length ? cr[cr.length - 1] : 0;
    const slotsL = endL + (fl.length ? fl.length + GAP : 0), slotsR = endR + (fr.length ? fr.length + GAP : 0);
    const M = Math.max(slotsL, slotsR, 1);
    const pos = (slot) => 0.5 + slot / (2 * M + 1);
    groups.center.forEach((p, i) => out.set(p.id, { frac: pos(i * 0.5), lane: 'main', outward: 1 }));
    left.forEach((p, i) => out.set(p.id, { frac: pos(-cl[i]), lane: 'main', outward: -1 }));
    right.forEach((p, i) => out.set(p.id, { frac: pos(cr[i]), lane: 'main', outward: 1 }));
    fl.forEach((p, i) => out.set(p.id, { frac: pos(-(endL + GAP + i + 1)), lane: 'friend', outward: -1 }));
    fr.forEach((p, i) => out.set(p.id, { frac: pos(endR + GAP + i + 1), lane: 'friend', outward: 1 }));
    return out;
  }

  FL.layout = { ROLE_INFO, ROLE_GROUPS, ROLES, TYPES, SIDES, ENDINGS, roleInfo, isFriendLike, sideOf, computeLayout };
})();
