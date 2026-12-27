// Rules engine. State is plain JSON and every change goes through apply(), so the
// computer opponent can copy a game and play it forward.
// How a rule is played: fire() finds the rules a moment sets off, perform() asks for their cost if they have one, and act()
// does each effect. Bonuses that wait for an attack are all kept in one list, p.mods, and read by the attack when it arrives.
(function (G) {
  const DB = G.Cards.DB, R = G.Rules;
  const isAtk = c => c.type === 'attack' || c.type === 'weapon';
  function rnd(S) { S.rng = (S.rng + 0x6D2B79F5) | 0; let t = Math.imul(S.rng ^ S.rng >>> 15, 1 | S.rng); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function shuffle(S, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(S) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const card = (S, u) => DB[S.defs[u]];
  const ev = (S, t, o) => { if (S.ev) S.ev.push(Object.assign({ t }, o)); };

  // The duel's own bookkeeping, one entry per turn under S.stats[S.turn], one side per player. Only a duel that is being shown keeps it
  // (the copies the computer thinks with do not), and entries are replaced and never changed, so copies can share them.
  // cp, cb, cz: cards played, blocked with, pitched. cl: left in hand. ru, rl: resources used, left. th, de: damage threatened, dealt.
  // bk, ta: damage blocked, taken. lg, ll: life gained, lost by one's own doing. pv: damage prevented.
  function tally(S, pl, o) {
    if (!S.ev) return; const all = S.stats || {}, t = all[S.turn] || [{}, {}], me = { ...t[pl] }; for (const k in o) me[k] = (me[k] || 0) + o[k];
    const x = t.slice(); x[pl] = me; S.stats = { ...all, [S.turn]: x };
  }
  // Beside the two sides, a turn's entry holds [2] what happened in it, in order, and [3] how it stood: life at the start (s) and the end (e), and what
  // each player had left in hand (h) and in the arsenal (a, with f for the ones face up).
  // Happenings: link (an attack and all that met it), play (any other card), use (an ability), pitch.
  const amend = (S, i, v) => { if (!S.ev) return; const x = ((S.stats || {})[S.turn] || [{}, {}]).slice(); x[2] = x[2] || []; x[i] = i === 2 ? x[2].concat(v) : { ...x[3], ...v }; S.stats = { ...S.stats, [S.turn]: x }; };
  const linkNote = l => ({ k: 'link', pl: l.pl, u: l.u, pow: l.pow, def: l.def.map(d => [d.u, d.v]), re: l.re.slice(), dmg: l.dmg });
  const standNote = S => ({ e: S.p.map(p => p.life), h: S.p.map(p => p.hand.concat(p.hid)), a: S.p.map(p => p.ars.slice()), f: S.p.map(p => p.ars.filter(u => isUp(p, u))) });

  // atks and plays: the cards attacked with and played this turn, by either player on anyone's turn.
  // ban: banished zone, banp: banished cards playable this turn, tok: tokens by kind, atk: attacks made this turn,
  // mods: what waits for my attacks, as { e: power | goagain | dominate | overpower | cheaper | dearer | tax, n, acts: which actions a tax is on, cards: which attacks, use: next | all, later: 1 when it starts next turn, u or k: the card or token it came from }
  // ever: 1 for a bonus that comes back every turn, flatx and flat: what stops my attacks gaining power, waiting for my next turn and at work now.
  // fld: token cards in the arena, fldu: those that already acted this turn, home: tokens that return to the arena after use
  // up: cards in the arsenal that are face up, tkt: tapped tokens by kind. Gear and heroes keep their own tap mark.
  // A bonus with 'one' is kept for that one card and no other.
  const fresh = () => ({ mods: [], fld: [], fldu: [], home: [], ban: [], banp: [], tok: {}, tku: {}, tkt: {}, up: [], atk: 0, atks: [], plays: [], amp: [], infuse: [], arcup: {} });
  const boost = (S, l, n, by) => { if (n > 0 && S.p[l.pl].flat) return ev(S, 'capped', { pl: l.pl, u: l.u }); l.pow = Math.max(0, l.pow + n); if (S.ev && n) l.mods = (l.mods || []).concat({ ...by, n }); };
  function newGame(d0, d1, opt = {}) {
    const S = { defs: [], rng: (opt.seed ?? Math.floor(Math.random() * 2 ** 31)) | 0, turn: 1, tp: 0, step: 'main', prio: 0, passes: 0, p: [], stack: [], chain: [], pend: null, q: [], over: null, ev: opt.quiet ? null : [] };
    for (const d of [d0, d1]) {
      const add = id => S.defs.push(id) - 1, h = DB[d.hero];
      S.p.push({
        hero: add(d.hero), life: Math.round(h.life * (opt.lifeScale || 1)), int: h.int, hand: [], deck: d.main.map(add), grave: [], pitch: [], ars: [], hid: [],
        eq: d.gear.concat(h.use ? [d.hero] : []).map(id => ({ u: add(id), n: 0, used: 0, tap: 0, dead: 0, on: 0 })), res: 0, ap: 0, prevent: 0, slow: 0, mute: 0, pitched: 0, ...fresh()
      });
    }
    S.p.forEach(p => shuffle(S, p.deck));
    S.tp = opt.first ?? (rnd(S) < .5 ? 0 : 1);
    S.p.forEach((p, i) => draw(S, i, p.int));
    budget = MOST; beginTurn(S); return S;
  }
  function clone(S) { // lists of effects are replaced and never changed, so copies share them
    const P = p => ({ ...p, hand: p.hand.slice(), deck: p.deck.slice(), grave: p.grave.slice(), pitch: p.pitch.slice(), ars: p.ars.slice(), hid: p.hid.slice(), eq: p.eq.map(e => ({ u: e.u, n: e.n, used: e.used, tap: e.tap, dead: e.dead, on: e.on, ...(e.perm ? { perm: 1, sus: e.sus } : null) })), fld: p.fld.slice(), fldu: p.fldu.slice(), home: p.home.slice(), ban: p.ban.slice(), banp: p.banp.slice(), tok: { ...p.tok } });
    return { ...S, p: [P(S.p[0]), P(S.p[1])], stack: S.stack.map(x => ({ ...x })), chain: S.chain.map(l => ({ ...l, def: l.def.map(d => ({ ...d })), re: l.re.slice() })), pend: S.pend && (S.pend.us ? { ...S.pend, us: S.pend.us.slice(), keep: S.pend.keep.slice() } : { ...S.pend }), q: S.q.slice(), ev: null };
  }
  // one: drawn by an effect, which is shown card by card. was: the table just before it, for showing things in the order they happen.
  function draw(S, i, n, one) { const p = S.p[i]; while (n-- > 0 && p.deck.length) { const was = one && S.ev ? clone(S) : null, u = p.deck.shift(); p.hand.push(u); ev(S, 'draw', { pl: i, u, ...(was ? { was } : null) }); } }
  function beginTurn(S) {
    tally(S, S.tp, {}); amend(S, 3, { s: S.p.map(p => p.life) }); const p = S.p[S.tp]; S.step = 'main'; S.prio = S.tp; S.passes = 0; p.ap = 1; p.res = 0; p.pitched = 0; S.p.forEach(x => { x.eq.forEach(e => e.used = 0); x.tku = {}; }); p.fldu = []; p.atk = 0; S.p.forEach(x => { x.atks = []; x.plays = []; x.arcd = 0; x.arsd = []; });
    p.mods = p.mods.flatMap(m => m.ever ? [m, { ...m, ever: 0, later: 0 }] : m.later ? { ...m, later: 0 } : m); p.flat = p.flatx || null; p.flatx = null; p.notok = p.notokx || null; p.notokx = null; ev(S, 'turn', { pl: S.tp, n: S.turn }); fireAll(S, S.tp, 'start', null); if (S.over === null) tick(S, S.tp);
    S.pre = 1; starting(S);
  }
  // Nobody has priority at the start of a turn: whatever it put on the stack happens right away. Then the action phase begins, and its
  // effects do wait on the stack, where both players may respond. S.pre: the turn is still starting, perhaps waiting for a choice.
  function starting(S) {
    flush(S); while (S.stack.length && !S.pend && S.over === null) { resolve(S); flush(S); }
    if (S.pend || S.q.length || S.over !== null) return;
    S.pre = 0; S.stack.push(...raised(S, 'begin').reverse()); S.passes = 0; S.prio = S.tp; // the first of them happens first
  }
  // What the turn player has in play that goes off at this moment, 'begin' or 'end', as effects for the stack.
  function raised(S, when) {
    const p = S.p[S.tp], l = [], ok = rs => (rs || []).some(r => r.when === when && holds(S, r, S.tp, null));
    for (const k of Object.keys(p.tok)) { const c = tokenRules(k); if (c && ok(c.rules)) for (let i = 0; i < p.tok[k]; i++) { S.defs = S.defs.concat(c.id || 'token--' + k); l.push({ u: S.defs.length - 1, k, pl: S.tp, as: when }); } }
    if (!p.mute && ok(card(S, p.hero).on[when])) l.push({ u: p.hero, pl: S.tp, as: when });
    for (const e of p.eq) if (!e.dead && card(S, e.u).type !== 'hero' && ok(card(S, e.u).on[when])) l.push({ u: e.u, pl: S.tp, as: when });
    return l;
  }
  function begins(S, x) {
    const p = S.p[x.pl]; ev(S, 'began', { pl: x.pl, u: x.u, k: x.k, as: x.as }); if (!x.k) return fire(S, x.u, x.as, x.pl, null);
    const c = tokenRules(x.k), rs = c && p.tok[x.k] > 0 ? c.rules.filter(r => r.when === x.as && holds(S, r, x.pl, null)) : [], stays = !!(c && c.token && c.token.stays); if (!rs.length) return;
    if (!stays) p.tok[x.k]--; for (const r of rs) { perform(S, r, x.pl, null, { k: x.k }); if (S.over !== null) return; } ev(S, 'spent', { pl: x.pl, k: x.k, n: 1, stays: stays ? 1 : 0 });
  }
  const link = S => S.chain[S.chain.length - 1];
  // Steps of one link: attack, defend (blocks are declared) then blocked (both may respond to them), reaction, damage, resolution.
  // Players pass in turn to leave every step but defend. 'phase' events tell the table which part of combat is showing.
  const live = S => ['attack', 'defend', 'blocked', 'reaction'].includes(S.step);
  const enter = (S, step, pl) => { S.step = step; S.prio = pl; S.passes = 0; };
  const eqDef = (S, e) => Math.max(0, (card(S, e.u).def || 0) - e.n);
  // What a card blocks for against the attack on the table: its defense, less its counters (gear), plus its own blocking bonuses.
  // Counters count in full, so gear worn down to nothing can still block when a bonus lifts it back above zero.
  const steady = r => !r.cost.length; // a blocking bonus that has to be paid for is added once it is paid
  // What it blocks for only while something is so ('all the time' rules) is kept apart, because it is worked out again after every move.
  const holding = (S, pl, u, l, out) => { let n = 0; for (const r of card(S, u).on.always || []) if (by(u, () => holds(S, r, pl, l, out))) for (const x of by(u, () => turned(S, r, pl, l, out)).do) if (x.do === 'defense') n += x.n; return n; };
  const blockVal = (S, pl, u, e, out = [u]) => Math.max(0, bare(S, pl, u, e, out) + (link(S) ? holding(S, pl, u, link(S), out) : 0));
  const bare = (S, pl, u, e, out) => { // out: every card that blocks with it. This can be less than 0
    const c = card(S, u), l = link(S); let v = (c.def || 0) - (e ? e.n : 0);
    if (l && c.on.block) for (const r of c.on.block) if (steady(r) && by(u, () => holds(S, r, pl, l, out))) for (const x of by(u, () => turned(S, r, pl, l, out)).do) if (x.do === 'defense') v += x.n;
    return v;
  };
  const joins = (S, pl, u, e, out) => ({ u, v: blockVal(S, pl, u, e, out), ...(card(S, u).on.always ? { raw: bare(S, pl, u, e, out) } : null) }); // raw: its defense before what is only so for now
  const total = l => l.def.reduce((a, d) => a + d.v, 0);

  // "When this is put into your graveyard" waits in S.fell until the move that put it there is done, then flush sets it off.
  const fell = (S, pl, u) => { if (card(S, u).on.grave) S.fell = (S.fell || []).concat([[pl, u]]); };
  const flush = S => { while (S.fell && S.fell.length && S.over === null) { const [[pl, u], ...rest] = S.fell; S.fell = rest; fire(S, u, 'grave', pl, null); } };
  // A card leaves play for its owner's graveyard. Token cards simply stop existing.
  const bury = (S, pl, u, tell) => { if (card(S, u).token) { if (S.p[pl].home.includes(u)) S.p[pl].fld.push(u); return; } S.p[pl].grave.push(u); fell(S, pl, u); if (tell) ev(S, 'grave', { pl, u }); };
  const fallen = (S, pl) => S.p[pl].eq.filter(e => e.dead && !e.perm).map(e => e.u); // destroyed gear counts as being in the graveyard
  const isUp = (p, u) => (p.up || []).includes(u), faceDown = (S, pl) => S.p[pl].ars.filter(u => !isUp(S.p[pl], u));
  // Power a card has only while something is so ("all the time" rules). It is worked out again after every move, for the attack on the table.
  function standing(S, pl, u, l) {
    const rs = card(S, u).on.always; if (!rs || !isAtk(card(S, u))) return 0; let n = 0; for (const r of rs) if (!R.isLost(l, u, r) && holds(S, r, pl, l, [u])) for (const x of turned(S, r, pl, l, [u]).do) if (x.do === 'power') n += x.n;
    return S.p[pl].flat ? Math.min(0, n) : n;
  }
  function restand(S) {
    const l = link(S); if (!l || l.dmg !== null) return;
    for (const d of l.def) if (d.raw !== undefined) { const v = Math.max(0, d.raw + holding(S, 1 - l.pl, d.u, l, [d.u])), n = v - d.v; if (n) { d.v = v; ev(S, 'guard', { pl: 1 - l.pl, u: d.u, n }); } }
    if (!card(S, l.u).on.always) return;
    const was = l.st || 0, now = l.pow; l.pow = now - was; const raw = l.pow, n = standing(S, l.pl, l.u, l); l.pow = Math.max(0, raw + n); l.st = l.pow - raw;
    if (S.ev && l.pow !== now) { l.mods = (l.mods || []).concat({ u: l.u, n: l.pow - now }); ev(S, l.pow < now ? 'lose' : 'power', { pl: l.pl, u: l.u, n: Math.abs(l.pow - now) }); }
  }
  // What a weapon or attack that is not attacking yet would have: its printed power, what is so right now, and bonuses waiting for it.
  const power = (S, pl, u) => { const c = card(S, u), p = S.p[pl]; return Math.max(0, c.power + standing(S, pl, u, null) + (p.mods.length ? awaits(p, c, 'power', u).reduce((a, m) => a + (p.flat && m.n > 0 ? 0 : m.n), 0) : 0)); };
  // ---- only if ----
  // out: cards that still lie in the hand but are on their way out of it, such as the ones chosen to block.
  const inHand = (p, out) => p.hand.length - (out ? out.filter(u => p.hand.includes(u)).length : 0);
  // Conditions about the card itself need to know which card asks: the one named here, or else the first in out.
  let asker = null; const by = (u, f) => { const was = asker; asker = u; try { return f(); } finally { asker = was; } };
  function check(S, c, pl, l, out) { // l: the attack it is about
    const p = S.p[pl], own = l && l === link(S) ? 1 : 0;
    switch (c.is) {
      case 'chain': return S.chain.length - own >= c.n;
      case 'prev': { const x = S.chain[S.chain.length - 1 - own]; return !!x && R.fits(c.cards, card(S, x.u)); }
      case 'hits': return S.chain.filter(x => x !== l && x.dmg > 0).length >= c.n;
      case 'attacked': return (p.atks || []).filter(u => R.fits(c.cards, card(S, u))).length >= c.n;
      case 'played': return (p.plays || []).filter(u => R.fits(c.cards, card(S, u))).length >= c.n;
      case 'nth': return p.atk === c.n;
      case 'this': { const x = l || link(S); return !!x && R.fits(c.cards, card(S, x.u), x.pow); }
      case 'surge': return zap > c.n;
      case 'dealt': return zap ? zap >= c.n : !!l && l.dmg >= c.n;
      case 'defended': { const x = l || link(S); if (!x) return false; const k = x.def.filter(d => (c.who === 'any' || (c.who === 'gear' ? d.e : c.who === 'hand' ? d.h : !d.e)) && R.fits(c.cards, card(S, d.u))).length; return c.how === 'eq' ? k === c.n : c.how === 'max' ? k <= c.n : k >= c.n; }
      case 'by': { const x = l || link(S); return !!x && (c.from === 'none' ? !x.def.length : x.def.some(d => c.from === 'gear' ? d.e : d.h)); }
      case 'pitched': return p.pitched >= c.n;
      case 'inpitch': return p.pitch.filter(u => R.fits(c.cards, card(S, u))).length >= c.n;
      case 'fromars': { const u = asker ?? (out || [])[0]; return u != null && ((p.arsd || []).includes(u) || (p.ars.includes(u) && S.step !== 'defend')); } // still in the arsenal: what it would be if it were played now
      case 'arcme': return (p.arcd || 0) >= c.n;
      case 'arcfoe': return (S.p[1 - pl].arcd || 0) >= c.n;
      case 'foeturn': return S.tp !== pl;
      case 'behind': return p.life < S.p[1 - pl].life;
      case 'life': return p.life <= c.n;
      case 'empty': return !inHand(p, out);
      case 'inhand': { const n = c.hold === 'foe' ? S.p[1 - pl].hand.length : inHand(p, out); return c.how === 'eq' ? n === c.n : c.how === 'max' ? n <= c.n : n >= c.n; }
      case 'hand': return inHand(p, out) >= c.n;
      case 'few': return inHand(p, out) <= c.n;
      case 'grave': return p.grave.concat(fallen(S, pl)).filter(u => R.fits(c.cards, card(S, u))).length >= c.n;
      case 'banished': return p.ban.length >= c.n;
      case 'arsenal': return p.ars.some(u => (c.face === 'any' || (c.face === 'up') === isUp(p, u)) && R.fits(c.cards, card(S, u)));
    }
  }
  let zap = 0; // the arcane damage that just landed, while the rules it sets off are looked at
  const holds = (S, r, pl, l, out) => r.if.every(c => check(S, c, pl, l, out) !== !!c.not);
  // Is this card's Combo met? l is its own place on the chain, or nothing while it is still in hand.
  const combo = (S, u, pl, l) => { const c = card(S, u); return !!c.combo && (c.on.attack || []).concat(c.on.hit || [], c.on.hithero || []).some(r => R.isCombo(r) && r.if.filter(x => x.is === 'prev').every(x => check(S, x, pl, l || null))); };

  // ---- setting rules off ----
  // src: { u } for a card or { k } for a token. Effects happen in order, and when one needs a choice the rest wait in S.q.
  const fire = (S, u, when, pl, l) => { const rs = card(S, u).on[when]; if (rs && !(u === S.p[pl].hero && S.p[pl].mute)) for (const r of rs) if (!R.isLost(l, u, r) && by(u, () => holds(S, r, pl, l))) { perform(S, r, pl, l, { u }); if (S.over !== null) return; } };
  // Everything a player has in play: tokens on the table, hero, equipment.
  function fireAll(S, pl, when, l) {
    const p = S.p[pl]; tokens(S, pl, when, l); if (S.over !== null) return; fire(S, p.hero, when, pl, l);
    for (const e of p.eq) if (!e.dead && S.over === null && card(S, e.u).type !== 'hero') fire(S, e.u, when, pl, l);
  }
  // Two rules that keep setting each other off would never end, so one move can set off this many rules and no more.
  let budget = 0; const MOST = 150;
  // Heave: the card must still be in hand with room for it in the arsenal, and it cannot be pitched for itself.
  const heaves = (S, pl, u) => S.p[pl].hand.includes(u) && !S.p[pl].ars.length, kept = x => x.r.when === 'heave' ? x.src.u : -1;
  const payable = (S, x) => (x.r.when !== 'heave' || heaves(S, x.pl, x.src.u)) && canBill(S, x.pl, kept(x), bill(x.r.cost), x.src);
  const heaveRule = c => ({ when: 'heave', if: [], cost: [{ pay: 'resource', n: c.heave }], do: [{ do: 'heave', n: c.heave }], else: [] });
  // What a player opted for just now is written into the rules it sets off, so they can wait for their turn.
  let looked = 0; const sized = (l, n) => l.map(x => x.arc === 'dealt' ? { ...x, max: n } : x.amt === 'dealt' ? { ...x, amt: 'n', n } : x.do === 'clash' ? { ...x, gives: sized(x.gives, n) } : x.options ? { ...x, options: x.options.map(o => ({ ...o, do: sized(o.do, n) })) } : x);
  const counted = l => l.map(x => x.amt === 'looked' ? { ...x, amt: 'n', n: looked } : x.gives ? { ...x, gives: counted(x.gives) } : x.options ? { ...x, options: x.options.map(o => ({ ...o, do: counted(o.do) })) } : x);
  function opted(S, pl, n) { looked = n; fireAll(S, pl, 'opted', null); looked = 0; }
  // Energy counters, kept by the card they are on. A hero has them whether or not it has an ability.
  const spot = (S, u) => card(S, u).type === 'hero' ? 'h' : u, energy = (S, pl, u) => u == null ? 0 : (S.p[pl].en || {})[spot(S, u)] || 0;
  const charge = (S, pl, u, n) => { const p = S.p[pl], k = spot(S, u); p.en = { ...p.en, [k]: Math.max(0, energy(S, pl, u) + n) }; ev(S, 'energy', { pl, u, n, left: p.en[k] }); };
  // The cards in hand an ability could banish right now, each with the X it needs. A card with two amounts is there twice.
  const casts = r => r.do.find(x => x.do === 'cast');
  function spells(S, pl, r, u) {
    const c = casts(r), have = energy(S, pl, u) - bill(r.cost).en; if (!c) return [];
    return S.p[pl].hand.filter(h => R.fits(c.cards, card(S, h))).flatMap(h => c.arc === 'x' ? R.arcanes(card(S, h)).filter(x => x <= have).map(x => ({ u: h, x })) : [{ u: h }]);
  }
  const castFit = (S, d) => S.p[d.pl].hand.filter(u => R.fits(d.cards, card(S, u)) && (d.x == null || R.arcanes(card(S, u)).includes(d.x)) && (d.max == null || card(S, u).cost <= d.max));
  const quick = (S, pl, u) => (S.p[pl].fast || []).includes(u) && S.p[pl].banp.includes(u); // banished, and playable as an instant this turn
  // The rule as it goes off now: what it does instead takes the place of what it does, when its conditions are so.
  const turned = (S, r, pl, l, out) => { if (!r.alt) return r; const { alt, ...x } = r; return holds(S, alt, pl, l, out) ? { ...x, do: alt.do } : x; };
  // Go again for a card that is no attack. Like printed go again it gives the action point only on that player's own turn, and once.
  const itself = (S, l, src, when) => !!src && src.u != null && !(l && l.u === src.u) && R.selfGo(card(S, src.u).type, when);
  const mayGo = (S, pl, src) => S.tp === pl && S.gave !== src.u && !card(S, src.u).kw.includes('goagain');
  const ONHIT = ['zapped', 'hit', 'hithero', 'myhit', 'myhithero'];
  function perform(S, r, pl, l, src, paid) {
    if (r.alt && (zap || looked || !S.pend)) r = by(src && src.u, () => turned(S, r, pl, l));
    if (looked && r.when === 'opted') r = { ...r, do: counted(r.do), else: counted(r.else) };
    // "X, the damage this dealt" is settled as the rule goes off. A card still being played counts it at that very moment instead.
    if (['zapped', 'hit', 'hithero'].includes(r.when) && R.flat([...r.do, ...r.else]).some(x => x.amt === 'dealt' || x.arc === 'dealt')) { const n = r.when === 'zapped' ? zap : (l && l.dmg) || 0; if (n) r = { ...r, do: sized(r.do, n), else: sized(r.else, n) }; }
    if (budget-- <= 0) return;
    if (held && r.when === 'play' && src && src.u === held.u && src.at == null) src = { ...src, at: held.at };
    const li = l ? S.chain.indexOf(l) : -1; if (S.pend) { S.q = S.q.concat({ r, pl, li, src, paid }); return; }
    if (S.ev && !paid && ONHIT.includes(r.when) && (r.do.length || r.else.length)) ev(S, 'struck', { pl, was: clone(S) }); // something happens because of the damage
    let list = r.do;
    if (r.cost.length && !paid) {
      if (r.when !== 'hurt' && !(r.do.length && r.do.every(x => x.do === 'goagain' && x.to === 'this' && itself(S, l, src, r.when) && !mayGo(S, pl, src))) && payable(S, { r, pl, src })) { S.pend = { k: 'pay', pl, r, li, src }; return; }
      list = r.else;
    }
    if (r.cost.length && paid && src && R.byHero(r)) src = { ...src, hero: 1 };
    run(S, list, pl, li, src, r.cost.length && !paid ? 0 : paid, r.when);
  }
  // "Target attack": every attack on the combat chain can be picked, on earlier links too. The places on the chain that suit all of these effects.
  const aims = l => l.filter(x => x.to === 'target'), targets = (S, l) => S.chain.map((_, i) => i).filter(i => aims(l).every(x => R.fits(x.cards, card(S, S.chain[i].u), S.chain[i].pow)));
  const hasAim = (S, l) => !aims(l).length || targets(S, l).length > 0; // without an attack to target it cannot be used
  let held = null; // the target picked for the card that is resolving
  // The target is picked as the card or ability goes on the stack, before anyone responds.
  function aimAt(S, x, l) {
    if (S.over !== null || S.pend || !aims(l).length) return; const at = S.stack.indexOf(x), ok = targets(S, l); if (at < 0) return;
    if (ok.length === 1) lock(S, at, ok[0]); else if (ok.length) S.pend = { k: 'aim', pl: x.pl, list: l, top: at, src: x.k ? { k: x.k } : { u: x.u } };
  }
  const lock = (S, at, i) => { const x = S.stack[at]; S.stack = S.stack.map((y, j) => j === at ? { ...y, at: i } : y); ev(S, 'aimed', { pl: x.pl, src: x.k ? { k: x.k } : { u: x.u }, u: S.chain[i].u }); };
  const playAims = (S, pl, u) => isAtk(card(S, u)) ? [] : (card(S, u).on.play || []).filter(r => !r.cost.length && by(u, () => holds(S, r, pl, live(S) ? link(S) : null, [u]))).flatMap(r => by(u, () => turned(S, r, pl, live(S) ? link(S) : null, [u])).do);
  function run(S, list, pl, li, src, paid, when) {
    if (aims(list).length && (!src || src.at == null)) { // not picked yet: it goes off by itself, or only now is it known what it does
      const ok = targets(S, list); if (ok.length > 1) { S.pend = { k: 'aim', pl, list, li, src, paid, when }; return; } if (ok.length) src = { ...src, at: ok[0] }; else list = list.filter(x => x.to !== 'target');
    }
    for (let i = 0; i < list.length; i++) {
      act(S, list[i], pl, li < 0 ? null : S.chain[li] || null, src, paid, when); flush(S); if (S.over !== null) return;
      if (S.pend) { if (i + 1 < list.length) S.q = [{ list: list.slice(i + 1), pl, li, src, paid, when }, ...S.q]; return; }
    }
  }
  function settle(S) {
    flush(S);
    while (!S.pend && S.q.length && S.over === null) { const [x, ...rest] = S.q; S.q = rest; if (x.ab) ward(S, x.ab); else if (x.list) run(S, x.list, x.pl, x.li, x.src, x.paid, x.when); else perform(S, x.r, x.pl, x.li < 0 ? null : S.chain[x.li] || null, x.src, x.paid); }
    if (!S.pend && S.pre && S.over === null) return starting(S);
    if (!S.pend && S.fin && S.over === null) ending(S); // the end phase waited for these choices
  }
  // Tokens on the table leave as they act, unless they stay. Nesting is capped, so two that set each other off cannot go round for ever.
  let deep = 0; const tokenRules = k => { const c = G.Cards.CUSTOM[k]; return c ? c.type === 'token' ? c : null : G.Cards.TOKENS[k] || null; };
  function tokens(S, pl, w, l, stop) { // stop: leave the rest alone once this is true
    if (deep > 5) return; const t = S.p[pl].tok;
    for (const k of Object.keys(t)) {
      const c = tokenRules(k); let n = t[k]; if (!c || !(n > 0)) continue; const rs = c.rules.filter(r => r.when === w && holds(S, r, pl, l)); if (!rs.length) continue;
      const stays = !!(c.token && c.token.stays); let used = 0;
      deep++; try { while (n-- > 0 && !(stop && stop())) { used++; if (!stays) t[k]--; for (const r of rs) { perform(S, r, pl, l, { k }); if (S.over !== null) return; } } } finally { deep--; if (used) ev(S, 'spent', { pl, k, n: used, stays: stays ? 1 : 0 }); }
    }
  }
  // Where a token card may go when it is made. Its maker picks, unless the token always goes to one place.
  const places = c => c.type === 'block' ? ['hand', 'arena'] : ['hand', 'arena', 'banish'];
  function put(S, pl, k, n, to) {
    const c = G.Cards.CUSTOM[k], p = S.p[pl]; if (!c) return;
    for (let i = 0; i < n; i++) { S.defs = S.defs.concat(c.id); const u = S.defs.length - 1; if (to === 'banish') { p.ban.push(u); p.banp.push(u); } else if (to === 'arena') { p.fld.push(u); if (c.token.stays) p.home.push(u); } else p.hand.push(u); } // a new list, because copies share the old one
    ev(S, 'token', { pl, k, n, to });
  }
  // Takes a card out of the arena to use it.
  const leave = (p, u) => { p.fld.splice(p.fld.indexOf(u), 1); };
  // Two ways to deal more arcane damage, both for this turn only, as { n, u or k: what it came from }.
  // amp: for the very next arcane damage this player deals, whatever deals it. All of it is used up by that one.
  // infuse: for the next card played with an arcane damage effect, and then for every arcane damage of that card. It is given the moment
  // the card is played, so a card already on the stack misses it, and abilities do not use it up. arcup: what each played card got.
  // src.hero: the hero was tapped for this effect, so the hero deals that damage, not the card. The card's bonus is not for it, amp is.
  const added = l => l.reduce((a, m) => a + m.n, 0), amps = (S, pl) => added(S.p[pl].amp || []);
  const fuses = (S, pl, u) => R.deals(card(S, u)) ? (S.p[pl].infuse || []).filter(m => R.fits(m.cards, card(S, u))) : [];
  const arcPlus = (S, pl, u, played) => played ? (S.p[pl].arcup || {})[u] || 0 : added(fuses(S, pl, u)); // for a card already played, or one still in hand
  function infuse(S, pl, u) {
    const p = S.p[pl], ms = fuses(S, pl, u), n = added(ms); if (!ms.length && !(p.arcup || {})[u]) return;
    p.arcup = { ...p.arcup, [u]: n }; if (ms.length) { p.infuse = p.infuse.filter(m => !ms.includes(m)); ev(S, 'infused', { pl, u, n }); }
  }
  // Arcane damage is prevented only by paying for Arcane Barrier. Each piece with it is paid in full or not at all, so these are the
  // amounts that can be paid against n damage: every sum of pieces that stops part of it, and the smallest that stops it all.
  function barriers(S, pl, n) {
    let l = [0]; for (const e of S.p[pl].eq) { const c = card(S, e.u); if (!e.dead && c.ab) l = [...new Set(l.concat(l.map(x => x + c.ab)))]; }
    l = l.filter(x => x).sort((a, b) => a - b); const all = l.findIndex(x => x >= n); return (all < 0 ? l : l.slice(0, all + 1)).filter(x => canAfford(S, pl, x, -1));
  }
  // Spellvoid: what a piece in play would stop right now. X is the chain links its controller has. An attack that is still on the stack is not one yet.
  const voidOf = (S, pl, e) => { const v = e.dead ? 0 : card(S, e.u).sv || 0; return v === 'X' ? S.chain.filter(l => l.pl === pl).length : v; };
  const voids = (S, pl) => S.p[pl].eq.map((_, i) => i).filter(i => voidOf(S, pl, S.p[pl].eq[i]) > 0);
  // Arcane damage is an effect: it leaves the combat chain alone and is never a hit. What prevents damage counts first, then Spellvoid is
  // asked about, one piece at a time, and Arcane Barrier for the rest. pl: who it is aimed at. Every source asks on its own.
  function arcane(S, pl, n, src, more) {
    ev(S, 'arcane', { pl, n, src, ...more }); const was = S.q; alarm(S, pl, n); if (S.over !== null) return;
    if (S.pend) S.q = [...S.q.slice(was.length), { ab: { pl, n, src } }, ...was]; else ward(S, { pl, n, src }); // something that happens first needs a choice
  }
  function ward(S, { pl, n, src }) { n = soak(S, pl, n); if (n > 0 && voids(S, pl).length) S.pend = { k: 'sv', pl, n, src }; else shield(S, pl, n, src); }
  function shield(S, pl, n, src) { if (n > 0 && barriers(S, pl, n).length) S.pend = { k: 'ab', pl, n, src }; else land(S, pl, n, 1, src); }
  // "When I would take damage" happens until enough is prevented.
  function alarm(S, i, n) {
    if (n > 0) { const p = S.p[i], done = () => p.prevent >= n; if (!done()) { tokens(S, i, 'hurt', null, done); if (S.over !== null) return; for (const u of [p.hero, ...p.eq.filter(e => !e.dead && card(S, e.u).type !== 'hero').map(e => e.u)]) if (!done()) fire(S, u, 'hurt', i, null); } }
  }
  // Uses up floating prevention and gives back what is left of the damage.
  function soak(S, i, n) { const p = S.p[i], stop = Math.min(p.prevent, n); p.prevent -= stop; tally(S, i, { pv: stop }); if (stop) ev(S, 'prevent', { pl: i, n: stop }); return n - stop; }
  function hurt(S, i, n) { alarm(S, i, n); return S.over !== null ? 0 : land(S, i, soak(S, i, n)); }
  // What the card that is resolving has dealt so far.
  const did = (S, src, n) => { if (src && src.u != null && !src.hero && S.did && S.did.u === src.u) S.did = { u: src.u, n: S.did.n + n }; };
  function land(S, i, n, arc, src) {
    const p = S.p[i]; tally(S, i, { ta: n }); tally(S, 1 - i, { de: n });
    if (n > 0) { p.life = Math.max(0, p.life - n); ev(S, 'damage', { pl: i, n, ...(arc ? { arc: 1 } : null) }); if (!p.life && S.over === null) { S.over = 1 - i; ev(S, 'over', { pl: 1 - i }); } }
    if (arc) { did(S, src, n); p.arcd = (p.arcd || 0) + n; } if (arc && n > 0 && src && src.u != null && !src.toss && !src.hero && S.over === null && card(S, src.u).on.zapped) { const was = zap; zap = n; const l = S.chain.filter(l => l.u === src.u).pop() || (live(S) ? link(S) : null); try { fire(S, src.u, 'zapped', 1 - i, l); } finally { zap = was; } }
    return n;
  }
  function create(S, pl, k, n) {
    const c = G.Cards.CUSTOM[k], p = S.p[pl]; if (!c && !G.Cards.TOKENS[k]) return;
    if (p.notok) return ev(S, 'nomake', { pl, k });
    if (!c || c.type === 'token') { p.tok[k] = (p.tok[k] || 0) + n; ev(S, 'token', { pl, k, n }); return; } // these only make sense on the table
    if (c.token.place !== 'ask') return put(S, pl, k, n, c.token.place);
    S.pend = { k: 'tok', pl, n, t: k };
  }

  // Destroys up to n tokens of one kind: the ones on the table, or token cards waiting in the arena.
  function wreck(S, pl, k, n, src) {
    const p = S.p[pl], t = Math.min(n, p.tok[k] || 0); let gone = t;
    if (t) { p.tok[k] -= t; for (const m of ['tkt', 'tku']) if (((p[m] || {})[k] || 0) > p.tok[k]) p[m] = { ...p[m], [k]: p.tok[k] }; }
    for (const u of p.fld.filter(u => S.defs[u] === 'token--' + k)) if (gone < n) { leave(p, u); p.home = p.home.filter(h => h !== u); gone++; }
    if (gone) ev(S, 'tokbreak', { pl, k, n: gone, src });
  }

  // Destroys a piece in play. An aura or item goes to the graveyard, and its empty place in the list is never shown.
  function smash(S, pl, i) { const e = S.p[pl].eq[i]; if (e.dead) return; e.dead = 1; if (e.perm) { bury(S, pl, e.u); if ((card(S, e.u).on.leave || []).some(r => holds(S, r, pl, live(S) ? link(S) : null))) { S.stack.push({ u: e.u, pl, as: 'leave' }); S.passes = 0; } } else fell(S, pl, e.u); ev(S, 'eqbreak', { pl, i }); }
  // Suspense: a counter comes off at the start of its owner's turn, and with the last one it is destroyed.
  function tick(S, pl) { S.p[pl].eq.forEach((e, i) => { if (!e.sus || e.dead || S.over !== null) return; e.sus--; ev(S, 'tick', { pl, i, n: e.sus }); if (!e.sus) smash(S, pl, i); }); }
  // An aura or item enters the arena and acts from there, like a piece of equipment that cannot block.
  function arrive(S, pl, u) { const p = S.p[pl]; p.eq = p.eq.concat({ u, n: 0, used: 0, tap: 0, dead: 0, on: 0, perm: 1, sus: card(S, u).kw.includes('suspense') ? 2 : 0 }); ev(S, 'arena', { pl, u, i: p.eq.length - 1 }); }
  // The opponent's equipment that can get -1 counters: any piece in play that has a defense value.
  const wearable = (S, pl, piece) => S.p[pl].eq.map((_, i) => i).filter(i => { const e = S.p[pl].eq[i], c = card(S, e.u); return !e.dead && R.ARMOR.includes(c.type) && c.def !== null && (['pick', 'all'].includes(piece) || c.type === piece); });
  const wear = (S, pl, i, n, src) => { S.p[pl].eq[i].n += n; ev(S, 'worn', { pl, i, n, src }); };

  // ---- do this ----
  const without = (l, k) => !!l.no && l.no.includes(k); // the attack lost this keyword and cannot get it again
  const GRANT = { goagain: 'ga', dominate: 'dom', overpower: 'over' };
  // "When this hits, ..." given to an attack: an ordinary rule, kept on its place in the chain with the card that gave it.
  const grant = (x, src) => ({ r: { when: x.hits, if: [], cost: [], do: x.gives, else: [] }, src });
  // Which options of a "choose 1" can be picked: one with a target needs that attack to be a legal one.
  const picks = (S, x, li) => { const l = S.chain[li] || (live(S) ? link(S) : null); return x.options.map((_, i) => i).filter(i => !x.options[i].cards || (l && R.fits(x.options[i].cards, card(S, l.u), l.pow))); };
  function act(S, x, pl, l, src, paid, when) {
    const me = S.p[pl], op = S.p[1 - pl], n = x.n;
    if (x.to === 'target') { l = S.chain[src ? src.at : -1]; if (!l || !R.fits(x.cards, card(S, l.u), l.pow)) return; }
    else if (x.to && x.to !== 'this') {
      const foes = x.to.startsWith('foe'), m = { e: x.do, n: n || 0, cards: x.cards || null, use: ['next', 'foefirst', 'foeeach'].includes(x.to) ? 'next' : 'all', later: foes ? 1 : 0, ...(x.to === 'foeeach' ? { ever: 1 } : null), ...(x.do === 'onhit' ? { x } : null), ...(x.acts ? { acts: x.acts } : null), ...(x.kw ? { kw: x.kw } : null), ...src }, t = foes ? op : me; t.mods = t.mods.concat(m);
      if (x.to !== 'all' || !l || l.pl !== pl || l.dmg !== null || !R.fits(x.cards, card(S, l.u), l.pow)) return; // the attack on the table is one of "all my attacks"
    }
    switch (x.do) {
      case 'power': if (l) { const was = l.pow; boost(S, l, n, src); if (n < 0 || l.pow !== was) ev(S, n < 0 ? 'lose' : 'power', { pl, u: l.u, n: Math.abs(n) }); } break;
      case 'lose': if (l && !without(l, x.kw)) { l.no = (l.no || []).concat(x.kw); if (GRANT[x.kw] && !(x.kw === 'goagain' && l.res)) l[GRANT[x.kw]] = 0; ev(S, 'lost', { pl, u: l.u, kw: x.kw }); } break; // an action point it already gave stays
      case 'goagain': if (x.to !== 'target' && itself(S, l, src, when)) { if (mayGo(S, pl, src)) { S.gave = src.u; me.ap++; ev(S, 'goagain', { pl, u: src.u }); } } else if (l && l.pl === pl && !without(l, 'goagain')) { if (l.res && !l.ga) { me.ap++; ev(S, 'goagain', { pl }); } l.ga = 1; } break;
      case 'dominate': case 'overpower': if (l && l.pl === pl && !without(l, x.do)) l[GRANT[x.do]] = 1; break;
      case 'defense': if (paid) { const d = l && l.def.find(d => d.u === src.u); if (d) { d.v = Math.max(0, d.v + n); if (d.raw !== undefined) d.raw += n; } } break; // without a cost it is already in blockVal
      case 'create': create(S, x.gets === 'foe' ? 1 - pl : pl, x.token, n); break;
      case 'onhit': if (l && l.pl === pl && l.dmg === null) { l.gain = (l.gain || []).concat(grant(x, src)); ev(S, 'gained', { pl, u: l.u, x }); } break;
      case 'choose': { const li = l ? S.chain.indexOf(l) : -1, ok = picks(S, x, li); if (!ok.length) break; if (ok.length === 1) { if (x.options.length > 1) ev(S, 'chose', { pl, x, i: ok[0], src, when, only: 1 }); run(S, x.options[ok[0]].do, pl, li, src, 1, when); } else S.pend = { k: 'choose', pl, x, li, src, when }; break; }
      case 'clash': {
        // The revealed cards stay on top. A card without power counts as 0, a player without a deck cannot win, and a tie has no winner.
        const us = S.p.map(p => p.deck.length ? p.deck[0] : null), pw = us.map(u => u === null ? -1 : card(S, u).power || 0), win = pw[0] === pw[1] ? null : pw[0] > pw[1] ? 0 : 1;
        const to = x.prize === 'loser' && win !== null ? 1 - win : win, paidOut = win !== null && (['any', 'loser'].includes(x.prize) || (x.prize === 'me') === (win === pl)); ev(S, 'clashed', { pl, us, pw, win, x, got: paidOut ? 1 : 0, src });
        if (paidOut) run(S, x.gives, to, l ? S.chain.indexOf(l) : -1, src, 1, when); break;
      }
      case 'draw': draw(S, pl, n, 1); break;
      case 'discard': if (me.hand.length) S.pend = { k: 'disc', pl, n: Math.min(n, me.hand.length) }; break;
      case 'foediscard': if (op.hand.length) S.pend = { k: 'disc', pl: 1 - pl, n: Math.min(n, op.hand.length) }; break;
      case 'topdeck': if (op.hand.length) S.pend = { k: 'top', pl: 1 - pl, n: Math.min(n, op.hand.length) }; break;
      case 'tobottom':
        if (x.spot === 'arsenal') { if (op.ars.length) { const u = op.ars.pop(); op.up = (op.up || []).filter(y => y !== u); op.deck.push(u); ev(S, 'arsbottom', { pl: 1 - pl, u }); } }
        else if (x.spot === 'deck') { const us = op.deck.splice(0, n); op.deck.push(...us); if (us.length) ev(S, 'opt', { pl: 1 - pl, bot: 1, n: us.length }); }
        else if (op.hand.length) S.pend = { k: 'top', pl: 1 - pl, n: Math.min(n, op.hand.length), bot: 1 };
        break;
      case 'breaktoken': wreck(S, 1 - pl, x.token, n, src); break;
      case 'gone': if (src && src.k) { const t = tokenRules(src.k); if (t && t.token && t.token.stays && me.tok[src.k] > 0) { me.tok[src.k]--; for (const m of ['tkt', 'tku']) if (((me[m] || {})[src.k] || 0) > me.tok[src.k]) me[m] = { ...me[m], [src.k]: me.tok[src.k] }; ev(S, 'tokbreak', { pl, k: src.k, n: 1 }); } } else if (src) { const i = me.eq.findIndex(e => e.u === src.u && !e.dead); if (i >= 0) smash(S, pl, i); } break;
      case 'notoken': op.notokx = { ...src }; ev(S, 'notoken', { pl: 1 - pl }); break;
      case 'wear': { const l = wearable(S, 1 - pl, x.piece); if (x.piece === 'pick' && l.length > 1) S.pend = { k: 'wear', pl, n, src }; else for (const i of l) wear(S, 1 - pl, i, n, src); break; }
      case 'forbid': op.bars = (op.bars || []).concat({ cards: x.cards, left: x.until === 'turn' ? 0 : S.tp === pl ? 1 : 2, ...src }); ev(S, 'barred', { pl: 1 - pl, cards: x.cards, now: x.until === 'turn' ? 1 : 0 }); break;
      case 'nogain': op.flatx = { ...src }; ev(S, 'flat', { pl: 1 - pl }); break;
      case 'recover': { const k = me.grave.filter(u => R.fits(x.cards, card(S, u))).length; if (k) S.pend = { k: 'take', pl, n: Math.min(n, k), cards: x.cards || null }; break; }
      case 'opt': { const us = me.deck.splice(0, x.amt === 'dealt' ? src && S.did && S.did.u === src.u ? S.did.n : 0 : n); if (us.length) S.pend = { k: 'opt', pl, n: us.length, us, keep: [], of: us.length }; break; }
      case 'counter': if (src && src.u != null) charge(S, pl, src.u, n); break;
      case 'cast': { const d = { k: 'cast', pl, x: x.arc === 'x' ? src.x : null, ...(x.arc === 'dealt' ? { max: x.max || 0 } : null), ...(R.LANDED.includes(when) ? { may: 1 } : null), cards: x.cards || null, src }; if (castFit(S, d).length) S.pend = d; break; }
      case 'look': { const us = me.deck.splice(0, n); if (us.length) S.pend = { k: 'opt', pl, n: us.length, us, keep: [], may: x.may }; break; }
      case 'banishtop': for (const u of me.deck.splice(0, n)) { me.ban.push(u); ev(S, 'banish', { pl, u }); } break;
      case 'bottom': { const us = me.deck.splice(0, n); me.deck.push(...us); if (us.length) ev(S, 'opt', { pl, bot: 1 }); break; }
      case 'mill': for (const u of op.deck.splice(0, n)) { op.ban.push(u); ev(S, 'banish', { pl: 1 - pl, u }); } break;
      case 'dig': for (const u of me.deck.splice(0, n)) { me.ban.push(u); me.banp.push(u); ev(S, 'banish', { pl, u }); } break;
      case 'life': me.life += n; tally(S, pl, { lg: n }); ev(S, 'heal', { pl, n }); break;
      case 'wearown': { const l = wearable(S, pl, x.piece); for (const i of l) wear(S, pl, i, n, src); if (!l.length && x.miss) drain(S, pl, x.miss); break; } // miss: the life it costs when there is nothing to put them on
      case 'loselife': drain(S, pl, n); break;
      case 'resource': me.res += n; break;
      case 'intimidate': for (let k = 0; k < n && op.hand.length; k++) { const u = op.hand.splice(Math.floor(rnd(S) * op.hand.length), 1)[0]; op.hid.push(u); ev(S, 'intimidate', { pl: 1 - pl, u }); } break;
      case 'damage': tally(S, pl, { th: n }); did(S, src, hurt(S, 1 - pl, n)); break;
      case 'arcane': { const plus = src && src.u != null && !src.hero ? arcPlus(S, pl, src.u, 1) : 0, amp = amps(S, pl), t = n + plus + amp; if (amp) me.amp = []; tally(S, pl, { th: t }); arcane(S, 1 - pl, t, src, plus || amp ? { plus, amp } : null); break; }
      case 'amp': me.amp = (me.amp || []).concat({ n, ...src }); ev(S, 'amped', { pl, n, all: amps(S, pl) }); break;
      case 'infuse': me.infuse = (me.infuse || []).concat({ n, cards: x.cards || null, ...src }); ev(S, 'infusing', { pl, n }); break;
      case 'prevent': me.prevent += n; ev(S, 'shield', { pl, n }); break;
      case 'ap': if (S.tp === pl) me.ap += n; break;
      case 'silence': op.mute = Math.max(op.mute || 0, S.tp === pl ? 1 : 2); ev(S, 'silence', { pl: 1 - pl }); break; // counted in ends of their own turns: the one under way is not their next
      case 'slow': op.slow += n; break;
      case 'flip': {
        const u = faceDown(S, pl)[0]; if (u === undefined) break; me.up = (me.up || []).concat(u); const fit = !!x.gives.length && R.fits(x.cards, card(S, u)); ev(S, 'flip', { pl, u, fit: fit ? 1 : 0, x });
        if (fit) me.mods = me.mods.concat(x.gives.map(g => ({ e: g.do, n: g.n || 0, cards: null, use: 'next', later: 0, one: u, ...src }))); break;
      }
      case 'heave': if (heaves(S, pl, src.u)) { const p = S.p[pl]; p.hand.splice(p.hand.indexOf(src.u), 1); p.ars.push(src.u); p.up = (p.up || []).concat(src.u); ev(S, 'heave', { pl, u: src.u }); create(S, pl, G.Cards.HEAVE, x.n); } break;
      case 'breakarsenal': if (op.ars.length) { ev(S, 'arsbreak', { pl: 1 - pl, u: op.ars[0] }); bury(S, 1 - pl, op.ars.pop()); } break;
    }
  }
  function drain(S, pl, n) { const p = S.p[pl]; tally(S, pl, { ll: n }); p.life = Math.max(0, p.life - n); ev(S, 'paylife', { pl, n }); if (!p.life && S.over === null) { S.over = 1 - pl; ev(S, 'over', { pl: 1 - pl }); } }

  // ---- costs ----
  // Every cost, whether to play a card, use an ability or keep a bonus, is one bill: resources, cards to discard (a filter for
  // each), life, cards to banish from the graveyard, an action point, or the card itself.
  const bills = new WeakMap(), each = (l, k) => l.filter(c => c.pay === k), add = l => l.reduce((a, c) => a + c.n, 0), list = l => l.flatMap(c => Array(c.n).fill(c.cards || null));
  // needs: cards to pick from the hand. The first nd are discarded, the rest are only revealed and stay there.
  function bill(cost) { let b = bills.get(cost); if (!b) bills.set(cost, b = { res: add(each(cost, 'resource')), needs: list(each(cost, 'discard')).concat(list(each(cost, 'reveal'))), nd: add(each(cost, 'discard')), life: add(each(cost, 'life')), en: add(each(cost, 'energy').filter(c => c.amt !== 'x')), ex: each(cost, 'energy').some(c => c.amt === 'x'), ban: list(each(cost, 'banish')), destroy: each(cost, 'destroy').length > 0, tap: each(cost, 'tap').length > 0, hero: each(cost, 'taphero').length > 0, ap: each(cost, 'ap').length > 0 }); return b; }
  const FREE = bill([]), playBill = c => c.on.toPlay ? c._b || (c._b = bill(c.on.toPlay.flatMap(r => r.cost))) : FREE;
  // Can the cards still owed be discarded, with enough left to pitch? got: cards already picked, in the order asked.
  function giveable(S, pl, u, due, needs, got) {
    if (S.p[pl].res >= due && got.length >= needs.length) return true;
    // Low pitch values are given up first, and cards asked for in the same way are tried in one order only, so a big hand stays quick.
    const key = needs.map(f => JSON.stringify(f)), from = S.p[pl].hand.filter(x => x !== u && !got.includes(x)).sort((a, b) => card(S, a).pitch - card(S, b).pitch);
    const go = (left, i, at) => {
      if (S.p[pl].res + sum(S, left) < due) return false; if (i >= needs.length) return true; const seen = new Set();
      for (let j = i && key[i] === key[i - 1] ? at : 0; j < left.length; j++) { const x = left[j]; if (seen.has(S.defs[x]) || !R.fits(needs[i], card(S, x))) continue; seen.add(S.defs[x]); if (go(left.filter(y => y !== x), i + 1, j)) return true; }
      return false;
    };
    return go(from, got.length, 0);
  }
  const mayGive = (S, pl, u, due, needs, got, x) => got.length < needs.length && x !== u && S.p[pl].hand.includes(x) && !got.includes(x) && R.fits(needs[got.length], card(S, x)) && giveable(S, pl, u, due, needs, got.concat(x));
  // Cards leave the graveyard oldest first.
  function dig(S, pl, needs) { const out = []; for (const f of needs) { const u = S.p[pl].grave.find(x => !out.includes(x) && R.fits(f, card(S, x))); if (u === undefined) return null; out.push(u); } return out; }
  // A hero is tapped on its own place in play when it has an ability, and on the player when it has none.
  const heroSpot = (S, pl) => S.p[pl].eq.find(e => card(S, e.u).type === 'hero'), heroTapped = (S, pl) => { const e = heroSpot(S, pl); return !!(e ? e.tap : S.p[pl].ht); };
  const canBill = (S, pl, u, b, src, due = b.res) => (!b.hero || !heroTapped(S, pl)) && S.p[pl].life > b.life && (!b.ap || S.p[pl].ap > 0) && (!b.ban.length || !!dig(S, pl, b.ban)) && giveable(S, pl, u, due, b.needs, []);
  const billOk = (S, pl, u, b, a, due) => { const d = a.disc || [], pt = a.pitch || []; return canBill(S, pl, u, b, null, due) && d.length === b.needs.length && new Set(d).size === d.length && d.every((x, i) => x !== u && S.p[pl].hand.includes(x) && !pt.includes(x) && R.fits(b.needs[i], card(S, x))) && payOk(S, pl, due, pt, u); };
  function settleBill(S, pl, b, a, due, src) {
    const p = S.p[pl], d = a.disc || []; pay(S, pl, due, a.pitch || []);
    for (const u of d.slice(0, b.nd)) { p.hand.splice(p.hand.indexOf(u), 1); bury(S, pl, u); ev(S, 'discard', { pl, u }); }
    if (d.length > b.nd) { const us = d.slice(b.nd); p.shown = [...new Set((p.shown || []).concat(us))]; ev(S, 'reveal', { pl, us, src }); } // the other player remembers them while they stay in hand
    if (b.life) drain(S, pl, b.life); if (b.ap) p.ap--; if (b.hero) { const e = heroSpot(S, pl); if (e) e.tap = 1; else p.ht = 1; }
    if (b.ban.length) for (const u of dig(S, pl, b.ban)) { p.grave.splice(p.grave.indexOf(u), 1); p.ban.push(u); ev(S, 'banish', { pl, u }); }
    if (b.tap && src) { if (src.k) p.tkt = { ...p.tkt, [src.k]: ((p.tkt || {})[src.k] || 0) + (b.destroy ? 0 : 1) }; else { const e = p.eq.find(e => e.u === src.u); if (e) e.tap = 1; } }
    if (b.destroy && src) { if (src.k) { if (p.tok[src.k] > 0) p.tok[src.k]--; } else { const i = p.eq.findIndex(e => e.u === src.u); if (i >= 0) smash(S, pl, i); } }
  }
  // "When you pitch this" and "when you discard this" wait until the cards that were paid have all left the hand.
  function paidWith(S, pl, a, b) { for (const [us, when] of [[a.pitch, 'pitched'], [(a.disc || []).slice(0, b.nd), 'discarded']]) for (const u of us || []) if (S.over === null) fire(S, u, when, pl, null); flush(S); }

  // ---- what may be done now ----
  // "This can only target...": there has to be an attack on the table, and everything asked of it has to be so.
  // The same goes for a card whose options all have a target: at least one has to fit.
  const aimed = (S, c) => { const l = R.REACT.includes(c.type) && c.on.play ? c.on.play.flatMap(r => r.do).filter(x => x.do === 'choose' && x.options.every(o => o.cards)) : []; return !l.length || l.some(x => picks(S, x, live(S) ? S.chain.length - 1 : -1).length); };
  const legal = (S, pl, u) => { const rs = card(S, u).on.target; if (!aimed(S, card(S, u)) || !hasAim(S, playAims(S, pl, u))) return false; return !rs || (live(S) && rs.every(r => holds(S, r, pl, link(S), [u]))); };
  // What stops this card from being played, if anything does. bars: [{ cards, left, u or k }], left: how many ends of its owner's turns it lasts, 0 for this turn only.
  const barred = (S, pl, u) => (S.p[pl].bars || []).find(b => R.fits(b.cards, card(S, u))) || null;
  const canPlay = (S, pl, u) => timely(S, pl, u) && !barred(S, pl, u) && legal(S, pl, u) && (!card(S, u).on.toPlay || canBill(S, pl, u, playBill(card(S, u)), null, cost(S, pl, u)));
  // How a card would be played right now. One with several types is played as the first of them that fits the moment.
  const timely = (S, pl, u) => !!mode(S, pl, u);
  function mode(S, pl, u) { const c = card(S, u); if (quick(S, pl, u)) return fitting(S, pl, u, 'instant') ? 'instant' : null; for (const k of c.plays || [c.type]) if (fitting(S, pl, u, k)) return k; return flashes(S, pl, u) && fitting(S, pl, u, 'instant') ? 'instant' : null; }
  // A non-attack action that may be played as an instant right now.
  const flashes = (S, pl, u) => { const c = card(S, u), f = c.on.flash; return !!f && (c.plays || [c.type]).includes('action') && f.some(r => holds(S, r, pl, live(S) ? link(S) : null, [u])); };
  function fitting(S, pl, u, type) {
    if (S.over !== null || S.pend || S.prio !== pl || S.step === 'defend' || S.step === 'arsenal' || S.p[pl].fldu.includes(u)) return false;
    const c = card(S, u), empty = !S.stack.length, mine = pl === S.tp;
    if (type === 'instant') return true;
    if (type === 'attack') return mine && empty && S.p[pl].ap > 0 && (S.step === 'main' || S.step === 'resolution');
    if (type === 'action') return mine && empty && S.p[pl].ap > 0 && S.step === 'main';
    if (S.step !== 'reaction') return false;
    if (type === 'attackreaction') { const on = c.on.play || []; return mine && (!!c.on.target || !on.length || on.some(r => by(u, () => holds(S, r, pl, link(S))))); }
    if (type === 'defensereaction') return !mine && !(link(S).dom && S.p[pl].hand.includes(u) && link(S).def.some(d => d.h));
    return false;
  }
  // An ability at action speed waits for its owner's turn and an empty table. One at instant speed only needs priority.
  // One that only turns up an arsenal card needs a face-down card there.
  const canUse = (S, pl, r, u) => hasAim(S, r.do) && energy(S, pl, u) >= bill(r.cost).en && (!casts(r) || spells(S, pl, r, u).length > 0) && (!r.do.every(x => x.do === 'flip') || faceDown(S, pl).length > 0) && (!bill(r.cost).ap || (pl === S.tp && !S.stack.length && S.step === 'main')) && canBill(S, pl, -1, bill(r.cost), null, 0) && r.if.every(x => check(S, x, pl, live(S) ? link(S) : null) !== !!x.not);
  // Tokens on the table with an ability. Ones that are not destroyed for it can each be used once a turn.
  const tokUse = (S, pl, k) => { const c = tokenRules(k), p = S.p[pl]; return c && c.use && (p.tok[k] || 0) - (((bill(c.use.cost).tap ? p.tkt : p.tku) || {})[k] || 0) > 0 ? c.use : null; };
  const canTok = (S, pl, k) => { const r = S.over !== null || S.pend || S.prio !== pl || S.step === 'defend' || S.step === 'arsenal' ? null : tokUse(S, pl, k); return !!r && canUse(S, pl, r); };
  function canGear(S, pl, i) { // 'weapon', 'use' or null
    if (S.over !== null || S.pend || S.prio !== pl || S.step === 'defend' || S.step === 'arsenal') return null;
    const e = S.p[pl].eq[i], c = card(S, e.u);
    const taps = !!c.use && bill(c.use.cost).tap; // being tapped is its limit, so it does not also count uses
    if (e.dead || (taps ? e.tap : e.used) || (c.type === 'hero' && S.p[pl].mute)) return null;
    if (c.type === 'weapon' && !c.calm) return pl === S.tp && !S.stack.length && S.p[pl].ap > 0 && (S.step === 'main' || S.step === 'resolution') && (!c.on.toPlay || canBill(S, pl, -1, playBill(c), null, cost(S, pl, e.u))) ? 'weapon' : null;
    return c.use && !e.on && canUse(S, pl, c.use, e.u) ? 'use' : null;
  }
  // What a card or weapon costs right now, after discounts.
  const awaits = (p, c, e, u) => p.mods.filter(m => !m.later && (m.one == null || m.one === u) && (!e || m.e === e) && isAtk(c) && R.fits(m.cards, c));
  // The printed cost, with what makes it cost more and then any discounts, plus resources the card asks for as an additional cost.
  // A tax on actions: what it adds to a card, a weapon or an ability of this kind right now.
  const taxes = (p, kind) => p.mods.filter(m => m.e === 'tax' && !m.later && m.acts.includes(kind)), tax = (S, pl, kind) => S.p[pl].mods.length ? taxes(S.p[pl], kind).reduce((a, m) => a + m.n, 0) : 0;
  // "Instant - Discard this: ..." The first such rule on a card in hand that can be used right now, or -1. It is no way of playing the card,
  // so what stops a card from being played, or makes that cost more, does not count here.
  function toss(S, pl, u) {
    const rs = card(S, u).on.toss; if (!rs || S.over !== null || S.pend || S.prio !== pl || S.step === 'defend' || S.step === 'arsenal' || !S.p[pl].hand.includes(u)) return -1;
    return rs.findIndex(r => hasAim(S, r.do) && (!r.do.every(x => x.do === 'flip') || faceDown(S, pl).length > 0) && canBill(S, pl, u, bill(r.cost), null, useCost(S, pl, r)) && holds(S, r, pl, live(S) ? link(S) : null, [u]));
  }
  const useCost = (S, pl, r) => bill(r.cost).res + tax(S, pl, R.actKind(null, r));
  const untax = (p, kind) => { const l = taxes(p, kind).filter(m => m.use === 'next'); if (l.length) p.mods = p.mods.filter(m => !l.includes(m)); };
  const cost = (S, pl, u) => { const c = card(S, u), k = c.plays && c.plays.length > 1 ? mode(S, pl, u) || c.type : c.type; return ((k === 'attack' || k === 'weapon') && S.p[pl].mods.length ? Math.max(0, c.cost + tax(S, pl, k) + awaits(S.p[pl], c, 'dearer', u).reduce((a, m) => a + m.n, 0) - awaits(S.p[pl], c, 'cheaper', u).reduce((a, m) => a + m.n, 0)) : c.cost + tax(S, pl, k)) + playBill(c).res; };
  // A change of cost for one attack is spent on it.
  const COSTLY = ['cheaper', 'dearer', 'tax'];
  const undiscount = (p, c, u) => { const l = awaits(p, c, null, u).filter(m => m.use === 'next' && COSTLY.includes(m.e) && m.e !== 'tax'); if (l.length) p.mods = p.mods.filter(m => !l.includes(m)); };
  const sum = (S, us) => us.reduce((a, u) => a + card(S, u).pitch, 0);
  // Cards may be pitched only while the cost is still unpaid.
  function payOk(S, pl, due, pitch, u) {
    const p = S.p[pl], need = due - p.res;
    if (new Set(pitch).size !== pitch.length || pitch.some(x => x === u || !p.hand.includes(x) || !card(S, x).pitch)) return false;
    if (!pitch.length) return need <= 0;
    const s = sum(S, pitch); return s >= need && s - Math.max(...pitch.map(x => card(S, x).pitch)) < need;
  }
  const canAfford = (S, pl, due, u) => S.p[pl].res + sum(S, S.p[pl].hand.filter(x => x !== u)) >= due;
  function canDefend(S, pl, u) { const c = card(S, u); return S.step === 'defend' && S.prio === pl && (S.p[pl].hand.includes(u) || S.p[pl].fld.includes(u) || (c.kw.includes('ambush') && S.p[pl].ars.includes(u))) && c.def !== null && c.type !== 'defensereaction'; }
  const canEqDefend = (S, pl, i) => { const e = S.p[pl].eq[i]; return S.step === 'defend' && S.prio === pl && !e.dead && !e.on && !e.perm && card(S, e.u).type !== 'weapon' && card(S, e.u).def !== null; };
  function defOk(S, us, eq) {
    const l = link(S), pl = S.prio;
    if (new Set(us).size !== us.length || new Set(eq).size !== eq.length) return false;
    if (!us.every(u => canDefend(S, pl, u)) || !eq.every(i => canEqDefend(S, pl, i))) return false;
    if (l.dom && us.filter(u => S.p[pl].hand.includes(u)).length > 1) return false;
    return !(l.over && us.filter(u => ['attack', 'action'].some(k => card(S, u).types.includes(k))).length > 1);
  }

  // ---- doing it ----
  function pay(S, pl, due, pitch) { const p = S.p[pl]; for (const u of pitch) { p.hand.splice(p.hand.indexOf(u), 1); p.pitch.push(u); p.res += card(S, u).pitch; p.pitched++; ev(S, 'pitch', { pl, u }); } p.res -= due; tally(S, pl, { cz: pitch.length, ru: due }); if (pitch.length) amend(S, 2, { k: 'pitch', pl, us: pitch.slice() }); }
  // Where a card that was looked at may go: 0 back on top, 1 to the bottom, 2 banished.
  const lets = d => ({ none: [0], banish: [0, 2], any: [0, 1, 2] })[d.may] || [0, 1];
  // A choice that can no longer be made, because the cards it was about are gone, is passed over.
  function apply(S, a) {
    budget = MOST; if (!step(S, a)) return false; flush(S);
    for (let x = S.pend; x && S.over === null; x = S.pend) {
      if (x.k === 'cast' ? castFit(S, x).length : x.k === 'disc' || x.k === 'top' ? S.p[x.pl].hand.length : x.k === 'take' ? S.p[x.pl].grave.some(u => R.fits(x.cards, card(S, u))) : x.k !== 'pay' || payable(S, x)) break;
      S.pend = null; if (x.k === 'pay') run(S, x.r.else, x.pl, x.li, x.src, 0, x.r.when); settle(S);
    }
    restand(S);
    return true;
  }
  function step(S, a) {
    const pl = S.pend ? S.pend.pl : S.prio, p = S.p[pl];
    if (S.over !== null) return false;
    if (S.pend) {
      if (S.pend.k === 'opt') {
        // Opt: all of them at once, in any order. top: the first is drawn first. bot: the last ends up at the very bottom.
        if (a.t === 'opt' && S.pend.of && a.top) {
          const { us, of } = S.pend, bot = a.bot || [], all = a.top.concat(bot); if (all.length !== us.length || new Set(all).size !== all.length || !all.every(u => us.includes(u))) return false;
          p.deck.unshift(...a.top, ...S.pend.keep); p.deck.push(...bot); S.pend = null; ev(S, 'opted', { pl, top: a.top.length, bot: bot.length }); opted(S, pl, of); settle(S); return true;
        }
        if (a.t !== 'opt' || Array.isArray(a.bot) || !lets(S.pend).includes(+a.bot || 0)) return false;
        const d = S.pend, u = d.us.shift(); if (a.bot === 2) p.ban.push(u); else if (a.bot) p.deck.push(u); else d.keep.push(u);
        if (a.bot === 2) ev(S, 'banish', { pl, u }); else ev(S, 'opt', { pl, bot: a.bot ? 1 : 0 });
        if (!d.us.length) { p.deck.unshift(...d.keep); S.pend = null; if (d.of) opted(S, pl, d.of); settle(S); } else d.n--;
        return true;
      }
      if (S.pend.k === 'order') { // the first of them is drawn first
        if (a.t !== 'order' || !Array.isArray(a.us) || a.us.length !== p.pitch.length || new Set(a.us).size !== a.us.length || !a.us.every(u => p.pitch.includes(u))) return false;
        p.pitch = a.us.slice(); S.pend = null; endTurn(S); return true;
      }
      if (S.pend.k === 'cast') {
        if (a.t === 'cast' && a.no && S.pend.may) { S.pend = null; settle(S); return true; }
        if (a.t !== 'cast' || !castFit(S, S.pend).includes(a.u)) return false; const src = S.pend.src; S.pend = null;
        p.hand.splice(p.hand.indexOf(a.u), 1); p.ban.push(a.u); p.banp.push(a.u); p.fast = (p.fast || []).concat(a.u); ev(S, 'readied', { pl, u: a.u, src }); settle(S); return true;
      }
      if (S.pend.k === 'tok') {
        const d = S.pend, c = G.Cards.CUSTOM[d.t]; if (a.t !== 'tok' || (c && !places(c).includes(a.to))) return false;
        S.pend = null; put(S, pl, d.t, d.n, a.to); settle(S); return true;
      }
      if (S.pend.k === 'aim') {
        const d = S.pend; if (a.t !== 'aim' || !targets(S, d.list).includes(a.i)) return false; S.pend = null;
        if (d.top != null) lock(S, d.top, a.i); else run(S, d.list, d.pl, d.li, { ...d.src, at: a.i }, d.paid, d.when); settle(S); return true;
      }
      if (S.pend.k === 'wear') {
        const d = S.pend; if (a.t !== 'wear' || !wearable(S, 1 - pl, 'pick').includes(a.i)) return false;
        S.pend = null; wear(S, 1 - pl, a.i, d.n, d.src); settle(S); return true;
      }
      if (S.pend.k === 'choose') {
        const { x, li, src, when } = S.pend; if (a.t !== 'choose' || !picks(S, x, li).includes(a.i)) return false;
        S.pend = null; ev(S, 'chose', { pl, x, i: a.i, src, when }); run(S, x.options[a.i].do, pl, li, src, 1, when); settle(S); return true; // 1: a picked defense bonus was not counted beforehand
      }
      if (S.pend.k === 'sv') { // i: the piece destroyed for its Spellvoid. no: keep them all
        const { n, src } = S.pend; if (a.t !== 'sv' || (!a.no && !voids(S, pl).includes(a.i))) return false; S.pend = null;
        if (a.no) shield(S, pl, n, src);
        else { const stop = Math.min(n, voidOf(S, pl, p.eq[a.i])), left = n - stop; smash(S, pl, a.i); tally(S, pl, { pv: stop }); ev(S, 'voided', { pl, i: a.i, n: stop, src }); if (left && voids(S, pl).length) S.pend = { k: 'sv', pl, n: left, src }; else if (left) shield(S, pl, left, src); }
        settle(S); return true;
      }
      if (S.pend.k === 'ab') { // n: how much is paid for Arcane Barrier, 0 to take the damage
        const { n, src } = S.pend, x = a.n || 0, pt = a.pitch || []; if (a.t !== 'ab' || (x ? !barriers(S, pl, n).includes(x) || !payOk(S, pl, x, pt, -1) : pt.length)) return false; S.pend = null;
        const stop = Math.min(x, n); if (x) { pay(S, pl, x, pt); tally(S, pl, { pv: stop }); ev(S, 'barrier', { pl, paid: x, n: stop, src }); paidWith(S, pl, { pitch: pt }, FREE); }
        if (S.over === null && n > stop) land(S, pl, n - stop, 1, src); settle(S); return true;
      }
      if (S.pend.k === 'pay') {
        const { r, li, src } = S.pend, me = kept(S.pend), b = bill(r.cost), l = li < 0 ? null : S.chain[li] || null; if (a.t !== 'pay') return false;
        if (!a.no && !billOk(S, pl, me, b, a, b.res)) return false; S.pend = null;
        if (a.no) run(S, r.else, pl, li, src, 0, r.when); else { ev(S, 'tolled', { pl, u: r.when === 'zapped' || !l ? src.u : l.u, ...(b.hero ? { hero: 1 } : null) }); settleBill(S, pl, b, a, b.res, src); paidWith(S, pl, a, b); if (S.over === null) perform(S, r, pl, l, src, 1); }
        settle(S); return true;
      }
      if (S.pend.k === 'take') {
        if (a.t !== 'take' || !p.grave.includes(a.u) || !R.fits(S.pend.cards, card(S, a.u))) return false; p.grave.splice(p.grave.indexOf(a.u), 1); p.hand.push(a.u); ev(S, 'take', { pl, u: a.u });
        if (--S.pend.n <= 0 || !p.grave.some(u => R.fits(S.pend.cards, card(S, u)))) { S.pend = null; settle(S); } return true;
      }
      if (S.pend.k === 'top') {
        if (a.t !== 'top' || !p.hand.includes(a.u)) return false; p.hand.splice(p.hand.indexOf(a.u), 1); if (S.pend.bot) p.deck.push(a.u); else p.deck.unshift(a.u); ev(S, 'topped', { pl, u: a.u, bot: S.pend.bot ? 1 : 0 });
        if (--S.pend.n <= 0 || !p.hand.length) { S.pend = null; settle(S); } return true;
      }
      if (a.t !== 'disc' || !p.hand.includes(a.u)) return false;
      p.hand.splice(p.hand.indexOf(a.u), 1); bury(S, pl, a.u); ev(S, 'discard', { pl, u: a.u });
      if (--S.pend.n <= 0 || !p.hand.length) S.pend = null; fire(S, a.u, 'discarded', pl, null); settle(S);
      return true;
    }
    if (a.t === 'play') {
      const c = card(S, a.u), h = p.hand.indexOf(a.u), z = p.ars.indexOf(a.u), b = p.banp.indexOf(a.u), f = p.fld.includes(a.u), due = cost(S, pl, a.u);
      if ((h < 0 && z < 0 && b < 0 && !f) || !canPlay(S, pl, a.u) || !billOk(S, pl, a.u, playBill(c), a, due)) return false;
      const as = mode(S, pl, a.u), q = quick(S, pl, a.u) || (as === 'instant' && !(c.plays || [c.type]).includes('instant'));
      settleBill(S, pl, playBill(c), a, due, { u: a.u }); if (S.over !== null) return true; if (as === 'attack') undiscount(p, c, a.u); untax(p, q ? c.type : as); if (q) p.fast = (p.fast || []).filter(u => u !== a.u);
      if (f) { leave(p, a.u); p.fldu.push(a.u); } else if (z >= 0) p.ars.splice(z, 1); else if (b >= 0) { p.banp.splice(b, 1); p.ban.splice(p.ban.indexOf(a.u), 1); } else p.hand.splice(p.hand.indexOf(a.u), 1);
      if (as === 'attack' || as === 'action') p.ap--; p.arsd = (p.arsd || []).filter(u => u !== a.u).concat(z >= 0 ? a.u : []); // arsd: what was played from the arsenal this turn
      S.stack.push({ u: a.u, pl, h: h >= 0 ? 1 : 0, as, ...(q ? { q: 1 } : null) }); S.passes = 0; S.prio = pl;
      const at = S.stack[S.stack.length - 1]; p.plays = (p.plays || []).concat(a.u); tally(S, pl, { cp: 1 }); if (as !== 'attack' && !R.REACT.includes(as)) amend(S, 2, { k: 'play', pl, u: a.u }); ev(S, 'play', { pl, u: a.u }); infuse(S, pl, a.u); aimAt(S, at, playAims(S, pl, a.u)); paidWith(S, pl, a, playBill(c)); return true;
    }
    if (a.t === 'toss') {
      const k = toss(S, pl, a.u); if (k < 0) return false; const r = card(S, a.u).on.toss[k], b = bill(r.cost), due = useCost(S, pl, r); if (!billOk(S, pl, a.u, b, a, due)) return false;
      settleBill(S, pl, b, a, due, { u: a.u }); if (S.over !== null) return true; untax(p, R.actKind(null, r));
      p.hand.splice(p.hand.indexOf(a.u), 1); S.stack.push({ u: a.u, pl, as: 'toss', r: k }); S.passes = 0; S.prio = pl; amend(S, 2, { k: 'use', pl, u: a.u }); ev(S, 'toss', { pl, u: a.u }); aimAt(S, S.stack[S.stack.length - 1], r.do);
      bury(S, pl, a.u); if (S.over === null) fire(S, a.u, 'discarded', pl, null); paidWith(S, pl, a, b); return true;
    }
    if (a.t === 'gear') {
      const k = canGear(S, pl, a.i), e = p.eq[a.i]; if (!k) return false;
      const c = card(S, e.u), b = k === 'weapon' ? playBill(c) : bill(c.use.cost), due = k === 'weapon' ? cost(S, pl, e.u) : useCost(S, pl, c.use);
      if (!billOk(S, pl, -1, b, a, due) || (k === 'use' && b.ex && !spells(S, pl, c.use, e.u).some(s => s.x === a.x))) return false; const off = k === 'use' ? b.en + (b.ex ? a.x : 0) : 0; if (off) charge(S, pl, e.u, -off);
      if (!b.tap) e.used = 1; settleBill(S, pl, b, a, due, { u: e.u }); if (S.over !== null) return true; untax(p, R.actKind(c, k === 'weapon' ? null : c.use)); if (k === 'weapon') { p.ap--; undiscount(p, c, e.u); }
      S.stack.push({ u: e.u, pl, g: 1, ...(k === 'use' && c.type === 'weapon' ? { as: 'use' } : null), ...(b.ex ? { x: a.x } : null) }); S.passes = 0; S.prio = pl;
      if (k === 'use') amend(S, 2, { k: 'use', pl, u: e.u }); ev(S, k, { pl, u: e.u, i: a.i }); if (k === 'use') aimAt(S, S.stack[S.stack.length - 1], c.use.do); paidWith(S, pl, a, b); return true;
    }
    if (a.t === 'token') {
      if (!canTok(S, pl, a.k)) return false; const c = G.Cards.CUSTOM[a.k], b = bill(c.use.cost), due = useCost(S, pl, c.use); if (!billOk(S, pl, -1, b, a, due)) return false;
      if (!b.destroy && !b.tap) p.tku = { ...p.tku, [a.k]: ((p.tku || {})[a.k] || 0) + 1 };
      S.defs = S.defs.concat(c.id); const u = S.defs.length - 1; // a stand-in card, so the table can show what is about to resolve
      settleBill(S, pl, b, a, due, { k: a.k }); if (S.over !== null) return true; untax(p, R.actKind(c, c.use));
      S.stack.push({ u, pl, g: 1, k: a.k }); S.passes = 0; S.prio = pl; amend(S, 2, { k: 'use', pl, u }); ev(S, 'use', { pl, u, k: a.k }); aimAt(S, S.stack[S.stack.length - 1], c.use.do); paidWith(S, pl, a, b); return true;
    }
    if (a.t === 'def') {
      const us = a.us || [], eq = a.eq || [], l = link(S);
      if (S.step !== 'defend' || !defOk(S, us, eq)) return false;
      const uv = us.map(u => joins(S, pl, u, null, us)), ev2 = eq.map(i => joins(S, pl, p.eq[i].u, p.eq[i], us)); // all worked out before any of them joins
      for (const u of us) { const i = p.hand.indexOf(u); if (i >= 0) p.hand.splice(i, 1); else if (p.fld.includes(u)) leave(p, u); else p.ars.splice(p.ars.indexOf(u), 1); l.def.push({ ...uv[us.indexOf(u)], h: i >= 0 ? 1 : 0 }); }
      for (const i of eq) { p.eq[i].on = 1; l.def.push({ ...ev2[eq.indexOf(i)], e: 1 }); }
      tally(S, pl, { cb: us.length + eq.length }); ev(S, 'defend', { pl, us, eq });
      for (const u of us.concat(eq.map(i => p.eq[i].u))) fire(S, u, 'block', pl, l);
      enter(S, 'blocked', S.tp);
      const at = card(S, l.u);
      if (at.kw.includes('phantasm') && !without(l, 'phantasm') && us.some(u => card(S, u).types.includes('attack') && card(S, u).power >= 6)) { ev(S, 'phantasm', { pl: l.pl, u: l.u }); closeChain(S); return true; }
      fire(S, l.u, 'declared', l.pl, l); if (l.def.length && S.over === null) fire(S, l.u, 'blocked', l.pl, l);
      return true;
    }
    if (a.t === 'ars') {
      if (S.step !== 'arsenal') return false;
      if (a.u !== null && a.u !== undefined) { if (p.ars.length || !p.hand.includes(a.u)) return false; p.hand.splice(p.hand.indexOf(a.u), 1); p.ars.push(a.u); p.up = (p.up || []).filter(u => u !== a.u); ev(S, 'arsenal', { pl, u: a.u }); }
      endTurn(S); return true;
    }
    if (a.t === 'pass') {
      if (S.step === 'defend' || S.step === 'arsenal') return false;
      if (S.step === 'end') { ending(S); return true; } // a duel saved when this phase still had a window
      if (++S.passes < 2) { S.prio = 1 - S.prio; return true; }
      S.passes = 0; S.prio = S.tp;
      if (S.stack.length) resolve(S);
      else if (S.step === 'attack') { enter(S, 'defend', 1 - S.tp); ev(S, 'phase', { k: 'block' }); }
      else if (S.step === 'blocked') { enter(S, 'reaction', S.tp); ev(S, 'phase', { k: 'react' }); }
      else if (S.step === 'reaction') damage(S);
      else if (S.step === 'damage') resolved(S);
      else if (S.step === 'resolution') closeChain(S);
      else endPhase(S);
      return true;
    }
    return false;
  }
  // The end phase. Nobody has priority in it: the last chance to act is the end of the action phase, with the stack empty and the chain
  // closed. 1. Everything that happens at its beginning happens right away, 2. the arsenal, 3. each player puts their pitched cards on
  // the bottom of their deck in any order, 4. the turn player's cards untap, 5. the turn player draws up.
  const finish = S => { S.fin = 0; if (S.p[S.tp].hand.length && !S.p[S.tp].ars.length) S.step = 'arsenal'; else endTurn(S); };
  function resolve(S) {
    S.gave = null;
    const x = S.stack.pop(), c = card(S, x.u), p = S.p[x.pl], as = x.as || c.type; S.did = { u: x.u, n: 0 }; // as: the type it was played as, or leave for what happens when it leaves the arena
    if (as === 'begin' || as === 'end') return begins(S, x);
    if (as === 'hit') return hits(S, x);
    if (as === 'heave') { if (heaves(S, x.pl, x.u)) perform(S, heaveRule(c), x.pl, null, { u: x.u }); return; }
    if (as === 'debt') return bleed(S, x.pl);
    if (as === 'leave') { ev(S, 'left', { pl: x.pl, u: x.u }); fire(S, x.u, 'leave', x.pl, live(S) ? link(S) : null); return; }
    if (as === 'attack' || as === 'weapon') {
      const ms = p.mods.length ? awaits(p, c, null, x.u).filter(m => !COSTLY.includes(m.e)) : [], no = [...new Set(ms.filter(m => m.e === 'lose').map(m => m.kw))], got = k => !no.includes(k) && (c.kw.includes(k) || ms.some(m => m.e === k)) ? 1 : 0, pw = ms.filter(m => m.e === 'power' && !(p.flat && m.n > 0));
      const l = { u: x.u, pl: x.pl, w: c.type === 'weapon' ? 1 : 0, pow: Math.max(0, c.power + pw.reduce((a, m) => a + m.n, 0)), ga: got('goagain'), dom: got('dominate'), over: got('overpower'), def: [], re: [], dmg: null };
      if (no.length) l.no = no; const gs = ms.filter(m => m.e === 'onhit'); if (gs.length) l.gain = gs.map(m => grant(m.x, m.k ? { k: m.k } : { u: m.u }));
      if (S.ev) l.mods = pw.map(m => m.k ? { k: m.k, n: m.n } : { u: m.u, n: m.n });
      if (ms.some(m => m.use === 'next')) p.mods = p.mods.filter(m => m.use !== 'next' || !ms.includes(m));
      p.atk++; p.atks = (p.atks || []).concat(x.u); S.chain.push(l); if (c.on.always) { const raw = l.pow; l.pow = Math.max(0, raw + standing(S, x.pl, x.u, l)); l.st = l.pow - raw; if (S.ev && l.st) l.mods.push({ u: x.u, n: l.st }); } ev(S, 'link', { u: x.u, pl: x.pl }); { const m = pw.filter(m => (m.cards || m.one != null) && m.use === 'next'); if (m.length) ev(S, 'named', { u: x.u, pl: x.pl, n: m.reduce((a, m) => a + m.n, 0) }); } enter(S, 'attack', S.tp);
      fireAll(S, x.pl, 'myattack', l); if (S.over === null) fire(S, x.u, 'play', x.pl, l); if (S.over === null) fire(S, x.u, 'attack', x.pl, l); if (S.over === null) fireAll(S, 1 - x.pl, 'foeattack', l); return;
    }
    const l = live(S) ? link(S) : null;
    const spot = x.at != null ? { at: x.at } : null;
    if (as === 'toss') return run(S, turned(S, c.on.toss[x.r], x.pl, l).do, x.pl, l ? S.chain.indexOf(l) : -1, { u: x.u, toss: 1, ...spot }, 1, 'toss'); // the card itself is in the graveyard already
    if (x.g) { run(S, turned(S, c.use, x.pl, l).do, x.pl, l ? S.chain.indexOf(l) : -1, x.k ? { k: x.k, ...spot } : { u: x.u, ...(x.x ? { x: x.x } : null), ...spot }, 1, 'use'); if (c.use.again && S.over === null) { p.ap++; ev(S, 'goagain', { pl: x.pl }); } return; }
    held = spot && { u: x.u, at: x.at }; fire(S, x.u, 'play', x.pl, l); held = null; if (S.over !== null) return;
    if (S.step === 'reaction' && (as === 'defensereaction' || as === 'attackreaction')) {
      if (as === 'defensereaction' && l.dom && x.h && l.def.some(d => d.h)) { bury(S, x.pl, x.u, 1); return; } // dominate: a second card from hand cannot join
      if (as === 'defensereaction') { l.def.push({ ...joins(S, x.pl, x.u, undefined, [x.u]), h: x.h, r: 1 }); fire(S, x.u, 'block', x.pl, l); }
      else l.re.push(x.u);
      ev(S, 'react', { pl: x.pl, u: x.u });
    } else if (c.perm) arrive(S, x.pl, x.u); else bury(S, x.pl, x.u, 1);
    if ((as === 'action' || (x.q && x.pl === S.tp && c.types.includes('action'))) && c.kw.includes('goagain')) p.ap++; // a non-attack action keeps its go again when it is played as an instant on one's own turn
  }
  // The attack as it would arrive on the chain if it resolved right now, worked out on a copy.
  function preview(S, pl, u) {
    budget = MOST; const x = clone(S); x.ev = []; x.pend = null; x.q = []; x.stack = [{ u, pl, h: 1 }]; resolve(x); return link(x);
  }
  // An attack that dealt damage has hit. "Hits" counts for any target, "hits a hero" only when a hero was the target.
  // Every attack is aimed at the hero for now. When allies can be attacked, their hits come through here with hero false.
  // An attack hit. Everything that says "when this hits" waits on the stack, where both players may respond: the attack's own effect, each
  // one it was given, then what its controller has in play. The first of them happens first.
  function landed(S, l, hero) {
    const pl = l.pl, p = S.p[pl], x = { pl, as: 'hit', li: S.chain.indexOf(l), hero: hero ? 1 : 0 }, out = [], add = y => { if (hitting(S, { ...x, ...y }).length) out.push({ ...x, ...y }); };
    add({ u: l.u }); for (const g of l.gain || []) add({ u: g.src && g.src.u != null ? g.src.u : l.u, ...(g.src && g.src.k ? { k: g.src.k } : null), gain: g });
    for (const k of Object.keys(p.tok)) for (let i = 0; i < p.tok[k]; i++) { const c = tokenRules(k); if (c && c.rules.some(r => ['myhit', 'myhithero'].includes(r.when))) { S.defs = S.defs.concat(c.id || 'token--' + k); add({ u: S.defs.length - 1, k, mine: 1 }); } }
    add({ u: p.hero, mine: 1 }); for (const e of p.eq) if (!e.dead && card(S, e.u).type !== 'hero') add({ u: e.u, mine: 1 });
    if (out.length) { S.stack.push(...out.reverse()); S.passes = 0; S.prio = S.tp; }
  }
  // What a "when this hits" effect on the stack would do right now.
  function hitting(S, x) {
    const l = S.chain[x.li], p = S.p[x.pl]; if (!l) return []; if (x.gain) return x.hero || x.gain.r.when === 'hit' ? [x.gain.r] : [];
    if (x.mine && !x.k && x.u === p.hero && p.mute) return []; const ws = x.mine ? ['myhit', 'myhithero'] : ['hit', 'hithero'], c = x.k ? tokenRules(x.k) : card(S, x.u), rs = !c || (x.k && !(p.tok[x.k] > 0)) ? [] : x.k ? c.rules : ws.flatMap(w => c.on[w] || []);
    return rs.filter(r => (r.when === ws[0] || (x.hero && r.when === ws[1])) && (x.k ? holds(S, r, x.pl, l) : !R.isLost(l, x.u, r) && by(x.u, () => holds(S, r, x.pl, l))));
  }
  function hits(S, x) {
    const l = S.chain[x.li]; if (!l) return; if (x.gain) return hitting(S, x).forEach(r => perform(S, r, x.pl, l, x.gain.src));
    if (!x.k) { for (const w of (x.mine ? ['myhit', 'myhithero'] : ['hit', 'hithero']).slice(0, x.hero ? 2 : 1)) if (S.over === null) fire(S, x.u, w, x.pl, l); return; }
    const rs = hitting(S, x), c = tokenRules(x.k), stays = !!(c.token && c.token.stays); if (!rs.length) return;
    if (!stays) S.p[x.pl].tok[x.k]--; for (const r of rs) { perform(S, r, x.pl, l, { k: x.k }); if (S.over !== null) return; } ev(S, 'spent', { pl: x.pl, k: x.k, n: 1, stays: stays ? 1 : 0 });
  }
  function damage(S) {
    const l = link(S), n = Math.max(0, l.pow - total(l));
    ev(S, 'phase', { k: 'damage' }); ev(S, 'clash', { pow: l.pow, def: total(l), n });
    tally(S, l.pl, { th: l.pow }); tally(S, 1 - l.pl, { bk: l.pow - n });
    l.dmg = n ? hurt(S, 1 - l.pl, n) : 0; amend(S, 2, linkNote(l));
    if (S.over !== null) return;
    enter(S, 'damage', S.tp); if (l.dmg > 0) landed(S, l, true);
  }
  // Go again pays out here, once damage is over.
  function resolved(S) {
    const l = link(S); l.res = 1; enter(S, 'resolution', S.tp); ev(S, 'phase', { k: 'resolution' });
    if (l.ga) { S.p[l.pl].ap++; ev(S, 'goagain', { pl: l.pl }); }
  }
  function closeChain(S) {
    if (S.chain.length) ev(S, 'close', { n: S.chain.length });
    for (const l of S.chain) {
      if (l.dmg === null) amend(S, 2, linkNote(l)); // it never got as far as dealing damage
      if (!l.w) bury(S, l.pl, l.u);
      for (const u of l.re) bury(S, l.pl, u);
      for (const d of l.def) if (!d.e) bury(S, 1 - l.pl, d.u);
    }
    S.p.forEach((p, pl) => p.eq.forEach((e, i) => {
      if (!e.on) return; e.on = 0; const had = e.n, k = card(S, e.u).kw;
      if (k.includes('guardwell')) e.n += S.chain.flatMap(l => l.def).filter(d => d.e && d.u === e.u).reduce((a, d) => a + d.v, 0); // as many as it blocked for, bonuses included
      if (k.includes('battleworn') || k.includes('temper')) e.n++;
      if (e.n > had) ev(S, 'worn', { pl, i, n: e.n - had, kw: k.includes('guardwell') ? 'guardwell' : k.includes('temper') ? 'temper' : 'battleworn' });
      if (!e.dead && (k.includes('bladebreak') || (k.includes('temper') && !eqDef(S, e)))) { e.dead = 1; fell(S, pl, e.u); ev(S, 'eqbreak', { pl, i }); }
    }));
    S.chain = []; S.step = 'main'; S.prio = S.tp; flush(S);
  }
  function endPhase(S) {
    const p = S.p[S.tp], pl = S.tp, l = p.hand.filter(u => { const c = card(S, u); return c.kw.includes('heave') && payable(S, { r: heaveRule(c), pl, src: { u } }); }).map(u => ({ u, pl, as: 'heave' }));
    l.push(...raised(S, 'end')); const u = p.ban.find(owes(S)); if (u != null) l.push({ u, pl, as: 'debt' });
    enter(S, 'end', pl); S.stack.push(...l.reverse()); S.fin = 1; ending(S); // the first of them happens first
  }
  // fin: the end phase has begun, and is perhaps waiting for a choice.
  function ending(S) {
    flush(S); while (S.stack.length && !S.pend && S.over === null) { resolve(S); flush(S); }
    if (!S.pend && !S.q.length && S.over === null) finish(S);
  }
  const owes = S => u => card(S, u).kw.includes('blooddebt');
  function bleed(S, pl) {
    const p = S.p[pl], n = p.ban.filter(owes(S)).length; if (!n) return;
    tally(S, pl, { ll: n }); p.life = Math.max(0, p.life - n); ev(S, 'debt', { pl, n }); if (!p.life) { S.over = 1 - pl; ev(S, 'over', { pl: S.over }); }
  }
  // A player who pitched different cards chooses their order first, the turn player before the other one. The order is theirs alone to know.
  function endTurn(S) {
    S.step = 'pitch';
    for (const pl of [S.tp, 1 - S.tp]) { const us = S.p[pl].pitch; if ((S.sorted || []).includes(pl) || new Set(us.map(u => S.defs[u])).size < 2) continue; S.sorted = (S.sorted || []).concat(pl); S.pend = { k: 'order', pl, us: us.slice(), keep: [] }; return; }
    S.sorted = null; S.p.forEach((p, pl) => { if (p.pitch.length) ev(S, 'bottomed', { pl, n: p.pitch.length }); }); wrap(S);
  }
  function wrap(S) {
    const t = S.p[S.tp]; // what is left is counted before the hands fill up again: both of them after the first turn
    S.p.forEach((p, i) => tally(S, i, { rl: p.res, ...(p === t || S.turn === 1 ? { cl: p.hand.length + p.hid.length } : null) }));
    amend(S, 3, standNote(S));
    S.p.forEach(p => { if (p.shown) p.shown = p.shown.filter(u => p.hand.includes(u)); p.deck.push(...p.pitch); p.pitch = []; p.hand.push(...p.hid); p.hid = []; p.res = 0; p.ap = 0; p.flat = null; p.notok = null; p.mods = p.mods.filter(m => m.later); p.prevent = 0; p.fast = []; p.amp = []; p.infuse = []; p.arcup = {}; const stay = u => p !== t && card(S, u).token; p.banp = p.banp.filter(stay); p.ban = p.ban.filter(u => !card(S, u).token || stay(u)); }); // a token banished on the other player's turn waits for its owner's turn
    // Everything the player whose turn ends has tapped untaps by itself, after the arsenal and before drawing. Nobody can act in between.
    if (t.ht || t.eq.some(e => e.tap) || Object.values(t.tkt || {}).some(n => n)) { t.ht = 0; t.eq.forEach(e => { e.tap = 0; }); t.tkt = {}; ev(S, 'untap', { pl: S.tp }); }
    S.p.forEach(p => { if ((p.bars || []).length) p.bars = p.bars.map(b => p === t ? { ...b, left: b.left - 1 } : b).filter(b => b.left > 0); });
    draw(S, S.tp, Math.max(0, t.int - t.slow - t.hand.length)); t.slow = 0; if (t.mute) t.mute--;
    if (S.turn === 1) { const o = S.p[1 - S.tp]; draw(S, 1 - S.tp, Math.max(0, o.int - o.hand.length)); }
    S.turn++; S.tp = 1 - S.tp; beginTurn(S);
  }
  G.Engine = { hitting, targets, playAims, toss, turned, flashes, heroTapped, amps, arcPlus, energy, spells, castFit, quick, barriers, voidOf, voids, mode, wearable, barred, linkNote, standNote, standing, power, useCost, tax, isUp, faceDown, picks, lets, mayGive, bill, playBill, canBill, timely, legal, awaits, holds, combo, newGame, clone, cost, preview, fallen, apply, card, link, total, places, eqDef, blockVal, canPlay, canGear, canTok, tokUse, payOk, canAfford, canDefend, canEqDefend, defOk, shuffle, rnd, sum, actor: S => S.pend ? S.pend.pl : S.prio };
})(globalThis);
