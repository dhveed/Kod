// Computer opponent. Novice follows a hand-written plan with slips; the others
// search: they guess your hidden cards many times over and play each guess forward.
(function (G) {
  const E = G.Engine, card = E.card;
  const LEVELS = {
    0: { name: 'Plan only', slip: 0 },
    1: { name: 'Novice', note: 'Plays loosely and misses blocks', slip: .55 },
    2: { name: 'Adept', note: 'Thinks through the current exchange', iters: 26, ms: 400, turns: 1 },
    3: { name: 'Veteran', note: 'Looks ahead about a turn', iters: 220, ms: 900, turns: 2 },
    4: { name: 'Master', note: 'Looks deeper and longer on every choice', iters: 1100, ms: 3200, turns: 3 }
  };
  // What each effect is worth, per point of its number. Attack effects aimed at later attacks count a little less or more.
  const BON = { lose: -1.6, power: 1, goagain: 2, dominate: 1.5, overpower: 1, cheaper: .8, dearer: -.8, tax: -.9, nogain: 1.5, forbid: 1.8, wear: 1.1, wearown: -1.1, notoken: .8, topdeck: 1.8, tobottom: 2.3, defense: .4, intimidate: 2, draw: 2.5, foediscard: 2.5, discard: -2, recover: 2.2, opt: .6, look: .5, bottom: .1, banishtop: -.2, dig: 1.8, mill: .3, slow: 2.5, silence: 1.5, breakarsenal: 2, damage: 1, arcane: 1.1, amp: .9, infuse: 1, cast: 2, counter: .35, prevent: .8, life: 1, loselife: -1, resource: .6, ap: 2 };
  const AT = { next: .85, all: 2, foe: -2, foefirst: -.9, foeeach: -2.5 }, PRICE = { energy: .35, resource: .8, discard: 2.2, reveal: .1, life: 1, banish: .5, destroy: 1.2, ap: 2, tap: .2, taphero: .4 };
  // What one token is worth: what it does for one waiting on the table, or about half its power for a card.
  const memo = new WeakMap(), tok = k => {
    const c = G.Cards.CUSTOM[k] || G.Cards.TOKENS[k]; if (!c) return 0; if (memo.has(c)) return memo.get(c); memo.set(c, 1); const b = gain(c.rules) - (c.use ? price(c.use.cost.filter(x => x.pay !== 'destroy' && !(x.pay === 'ap' && c.use.again))) : 0);
    const v = Math.max(0, Math.min(8, c.token && c.token.kind === 'card' ? c.power * .5 + (c.def || 0) * .35 + b * .5 + (c.kw.includes('goagain') ? 1.5 : 0) - c.cost * .5 : b * (c.token && c.token.stays ? 2.5 : 1))); memo.set(c, v); return v;
  };
  const EXTRA = 1.5, CLOSE = 1.5; // what each further card from hand costs a block, and how far from the best plan the search looks
  const LUCK = { any: .05, me: .45, foe: -.45, loser: .05 }; // a clash is close to a coin toss
  const far = x => x.to === 'target' ? x.do === 'lose' ? -.6 : .9 : AT[x.to] || 1; // whose attack it is for
  const one = x => x.do === 'heave' ? tok(G.Cards.HEAVE) * x.n + 1.8 : x.do === 'flip' ? all(x.gives) * .6 : x.do === 'clash' ? all(x.gives) * LUCK[x.prize] : x.do === 'choose' ? Math.max(...x.options.map(o => all(o.do))) : x.do === 'onhit' ? all(x.gives) * .6 * far(x) * (x.cards ? .8 : 1) : x.do === 'create' ? tok(x.token) * x.n * (x.gets === 'foe' ? -1 : 1) : x.do === 'breaktoken' ? tok(x.token) * x.n * .5 : x.spot === 'deck' ? 0 : (BON[x.do] || 0) * (x.spot === 'arsenal' ? 1 : x.amt === 'dealt' ? 3 : x.n || 1) * (x.piece === 'all' ? 3 : 1) * far(x) * (x.cards ? .8 : 1), all = l => l.reduce((a, x) => a + one(x), 0), price = l => l.reduce((a, c) => a + PRICE[c.pay] * (c.n || 1), 0);
  // A blocker that takes a keyword off the attack takes it from the opponent.
  const theirs = r => r.when === 'block' || r.when === 'foeattack' ? r.do.map(x => x.do === 'lose' && x.to === 'this' ? { ...x, to: 'foefirst' } : x) : r.do;
  // A rule with a cost is worth the better of paying and not paying.
  const gain = rs => rs.reduce((a, r) => a + (r.cost.length && r.when !== 'use' ? Math.max(all(theirs(r)) - price(r.cost), all(r.else)) : all(theirs(r))) + (r.alt ? Math.max(0, all(r.alt.do) - all(r.do)) * .3 : 0), 0);
  const bonus = (c, ws) => { let b = 0; for (const w of ws) if (c.on[w]) b += gain(c.on[w]); return b; };
  // Effects that wait for a later attack, and whether that attack would get them.
  const waits = x => x.do === 'choose' ? x.options.every(o => o.do.some(waits)) : (x.to === 'next' || x.to === 'all') || (x.do === 'create' && x.gets !== 'foe' && ['courage', 'quicken', 'ember'].includes(x.token)), suits = (l, c) => l.every(x => x.to !== 'next' || G.Rules.fits(x.cards, c));
  const kept = (p, c, u) => { let v = 0; for (const m of p.mods) if (!m.later && (m.one == null || m.one === u) && G.Rules.fits(m.cards, c)) v += m.e === 'lose' ? c.kw.includes(m.kw) ? m.kw === 'goagain' ? -6 : -1 : 0 : m.e === 'power' ? (p.flat && m.n > 0 ? 0 : m.n) : m.e === 'goagain' && !c.kw.includes('goagain') ? 6 : m.e === 'dominate' && !c.kw.includes('dominate') ? 1.5 : m.e === 'onhit' ? all(m.x.gives) * .6 : 0; return v; };
  const last = c => c.on.grave ? bonus(c, ['grave']) : 0; // what it does on its way to the graveyard
  // What an aura or item in the arena is worth: what it does there, for more than one turn unless it leaves by itself.
  const stay = c => c._v ?? (c._v = Math.max(.5, Math.min(8, c.rules.filter(r => r.when !== 'play' && r.when !== 'grave').reduce((a, r) => a + gain([r]) * (r.do.some(x => x.do === 'gone') || r.cost.some(x => x.pay === 'destroy') || r.when === 'leave' ? .9 : c.kw.includes('suspense') ? 1.3 : 2.2), 0))));
  const pows = l => l.filter(x => x.do === 'power'), strong = c => (c.on.always || []).reduce((a, r) => a + all(pows(r.do)), 0);
  const worth = c => c._w ?? (c._w = last(c) * .5 + (c.type === 'attack' ? c.power - c.cost * .9 + (bonus(c, ['attack', 'declared', 'hit', 'hithero', 'blocked']) + strong(c)) * .5 + (c.kw.includes('goagain') ? 2 : 0) : bonus(c, ['play', 'zapped']) + (c.perm ? stay(c) - c.cost * .5 : 0) + (c.type === 'defensereaction' ? c.def - c.cost : 0)) + (c.on.toss ? .3 : 0));

  // Cards to discard for an additional cost: the least useful ones, with a second idea when there is time to think.
  function throwaways(S, pl, u, due, needs, k) {
    if (!needs.length) return [[]]; const out = [], seen = new Set();
    for (let j = 0; j < k; j++) {
      const got = []; while (got.length < needs.length) { const l = S.p[pl].hand.filter(x => E.mayGive(S, pl, u, due, needs, got, x)).sort((a, b) => worth(card(S, a)) - worth(card(S, b))); if (!l.length) break; got.push(got.length ? l[0] : l[Math.min(j, l.length - 1)]); }
      const key = got.map(x => S.defs[x]).sort().join(); if (got.length === needs.length && !seen.has(key)) { seen.add(key); out.push(got); }
    }
    return out;
  }
  const lost = (S, us) => us.reduce((a, x) => a + 1.5 + Math.max(0, worth(card(S, x))) * .5 - last(card(S, x)), 0), gone = (S, b, ds) => lost(S, ds.slice(0, b.nd)); // revealed cards stay in hand
  // Power a card would gain from the cards pitched for it, when it looks at the pitch zone.
  const lift = (S, pl, c, pt) => { const rs = c.on.always; if (!rs || !pt.length || S.p[pl].flat) return 0; let n = 0; for (const r of rs) { const f = r.if.find(x => x.is === 'inpitch' && !x.not); if (!f || E.holds(S, r, pl, null)) continue; const has = l => l.filter(x => G.Rules.fits(f.cards, card(S, x))).length; if (has(S.p[pl].pitch) + has(pt) >= f.n && r.if.every(x => x === f || !!x.not !== E.holds(S, { if: [{ ...x, not: false }] }, pl, null))) n += all(pows(r.do)); } return n; };
  function pays(S, pl, cost, u, k, skip = [], c = null) {
    const p = S.p[pl]; if (p.res >= cost) return [[]];
    let h = p.hand.filter(x => x !== u && !skip.includes(x) && card(S, x).pitch); const out = [], seen = new Set();
    if (h.length > 9) { // a very big hand: weigh the cards it would miss least, or simply the ones worth most when pitched
      const some = h.slice().sort((a, b) => worth(card(S, a)) - worth(card(S, b))).slice(0, 9), sum = l => l.reduce((a, x) => a + card(S, x).pitch, p.res);
      if (sum(some) >= cost) h = some; else { const by = h.sort((a, b) => card(S, b).pitch - card(S, a).pitch), l = []; while (by.length && sum(l) < cost) l.push(by.shift()); return sum(l) >= cost ? [l] : []; }
    }
    for (let m = 1; m < 1 << h.length; m++) {
      const set = h.filter((_, i) => m >> i & 1); if (!E.payOk(S, pl, cost, set, u)) continue;
      const key = set.map(x => S.defs[x]).sort().join(); if (seen.has(key)) continue; seen.add(key);
      let pen = 0; for (const x of set) pen += 1.2 + worth(card(S, x)) * .5;
      if (c) pen -= lift(S, pl, c, set) * 1.5; out.push([pen, set]);
    }
    return out.sort((a, b) => a[0] - b[0]).slice(0, k).map(x => x[1]);
  }
  // Two copies of a card are the same choice, unless a bonus is kept for one of them.
  // A copy in the arsenal differs from one in hand when the card asks where it was played from.
  const asks = c => c._fa ?? (c._fa = c.rules.some(r => [...r.if, ...((r.alt || {}).if || [])].some(x => x.is === 'fromars')));
  const same = (S, u) => S.defs[u] + (asks(card(S, u)) && S.p.some(p => p.ars.includes(u)) ? '@' : '') + (S.p.some(p => p.mods.some(m => m.one === u)) ? '*' : '');
  const R = G.Rules;
  const spell = (rs, amp, plus) => R.arcSum(rs, amp, plus) + rs.reduce((a, r) => a + r.do.reduce((a, x) => a + (x.do === 'damage' ? x.n : 0), 0), 0);
  // What makes my next arcane damage or card stronger is only worth it before a spell I can still play and pay for this turn. Gives that
  // much of a score, less when it takes one more card from hand, or 0.
  const boosts = l => l.filter(x => x.do === 'amp' || x.do === 'infuse');
  function fuel(S, pl, u, due, l, ap) {
    const p = S.p[pl], b = boosts(l), n = b.reduce((a, x) => a + x.n, 0), need = (due, not) => { let left = due - p.res, k = 0; for (const x of p.hand.filter(x => x !== u && x !== not).map(x => card(S, x).pitch).sort((a, b) => b - a)) { if (left <= 0) break; left -= x; k++; } return k; };
    let best = 0; if (!n) return 0;
    for (const x of p.hand.concat(p.ars, p.banp)) { const c = card(S, x); if (x === u || !R.deals(c) || !c.types.some(t => t === 'instant' || (ap > 0 && (t === 'action' || t === 'attack'))) || b.every(y => y.do === 'infuse' && !R.fits(y.cards, c))) continue; const q = E.cost(S, pl, x); if (!E.canAfford(S, pl, due + q, x)) continue; best = Math.max(best, need(due + q, x) > need(q, x) && n < 2 && S.p[1 - pl].life > 6 ? 4 : 12); }
    return best;
  }
  // The first turn of a duel: both hands fill up again when it ends, so the defender's hand is free to spend, while the attacker
  // has a card to put in the arsenal and gets a new one for it.
  const refills = (S, pl) => S.turn === 1 && pl !== S.tp, saves = (S, pl) => S.turn === 1 && pl === S.tp && !S.p[pl].ars.length;
  const spent = (p, a) => (a.u != null && p.hand.includes(a.u) ? 1 : 0) + (a.pitch || []).length + (a.disc || []).length;
  const noGood = x => x.do === 'power' && x.n > 0; // worth nothing while my attacks can't gain power
  // What effects on a target attack do to this one, for the player pl.
  function onto(S, pl, l, list) {
    const own = l.pl === pl, now = l === E.link(S) && l.dmg === null, early = now && S.step === 'attack', gone = k => (l.no || []).includes(k); let v = 0;
    for (const x of list) if (x.to === 'target') v += x.do === 'power' ? (now && !(own && S.p[pl].flat && x.n > 0) ? own ? x.n : -x.n : 0) : x.do === 'lose' ? gone(x.kw) ? 0 : (own ? -1 : 1) * (x.kw === 'dominate' ? l.dom && early ? 3 : 0 : x.kw === 'overpower' ? l.over && early ? 2 : 0 : x.kw === 'goagain' ? l.ga && !l.res ? 4 : 0 : now && card(S, l.u).kw.includes(x.kw) ? 1.5 : 0)
      : !own ? 0 : x.do === 'goagain' ? l.ga || gone('goagain') ? 0 : 5 : x.do === 'dominate' ? early && !l.dom && !gone('dominate') ? 2 : 0 : x.do === 'overpower' ? early && !l.over ? 1 : 0 : x.do === 'onhit' ? now ? all(x.gives) * .6 : 0 : 0;
    return v;
  }
  const bestAim = (S, pl, list) => Math.max(-9, ...E.targets(S, list).map(i => onto(S, pl, S.chain[i], list)));
  // A card that does more once I was dealt arcane damage waits for that, if the other hero is one who deals it.
  const zaps = (S, i) => { const h = card(S, S.p[i].hero), seen = S.p[i]; return /wizard|runeblade/i.test(JSON.stringify(h.tags || {}) + ' ' + (h.sub || '')) || R.deals(h) || seen.grave.concat(seen.ban, seen.pitch).some(u => R.deals(card(S, u))); };
  const salve = (S, pl, c) => { const l = (c.on.play || []).filter(r => r.alt && r.alt.if.some(x => x.is === 'arcme') && all(r.alt.do) > all(r.do)); return !l.length ? 0 : l.some(r => E.holds(S, r.alt, pl, null, [])) ? 1 : zaps(S, 1 - pl) ? -1 : 0; };
  function moves(S, wide) { // [{a, s}] with a quick score each
    const pl = E.actor(S), p = S.p[pl], op = S.p[1 - pl], out = [], k = wide ? 2 : 1, seen = new Set();
    const add = (a, s) => out.push({ a, s });
    if (S.pend && S.pend.k === 'opt' && S.pend.of) { // the best cards on top, best first, and any number of the others to the bottom
      const l = S.pend.us.slice().sort((a, b) => worth(card(S, b)) - worth(card(S, a))), mid = 2.5; for (let i = 0; i <= l.length; i++) add({ t: 'opt', top: l.slice(0, i), bot: l.slice(i) }, l.reduce((a, u, j) => a + (j < i ? worth(card(S, u)) - mid : 0), 0)); return out;
    }
    if (S.pend && S.pend.k === 'order') { // strong attacks and cards that pitch for more take turns, so that each later hand holds some of both
      const l = S.pend.us.slice().sort((a, b) => card(S, a).pitch - card(S, b).pitch || worth(card(S, b)) - worth(card(S, a))), us = []; while (l.length) us.push(us.length % 2 ? l.pop() : l.shift());
      add({ t: 'order', us }, 0); return out;
    }
    if (S.pend && S.pend.k === 'cast') { if (S.pend.may) add({ t: 'cast', no: 1 }, 0); for (const u of E.castFit(S, S.pend)) if (!seen.has(S.defs[u])) { seen.add(S.defs[u]); const c = card(S, u); add({ t: 'cast', u }, bonus(c, ['play']) - c.cost * .3 - (E.canAfford(S, pl, E.cost(S, pl, u), u) ? 0 : 20)); } return out; }
    if (S.pend && S.pend.k === 'opt') { for (const bot of E.lets(S.pend)) add({ t: 'opt', bot }, bot ? 3 - bot * .6 : worth(card(S, S.pend.us[0]))); return out; }
    if (S.pend && S.pend.k === 'tok') { const c = G.Cards.CUSTOM[S.pend.t]; for (const to of c ? E.places(c) : ['hand']) add({ t: 'tok', to }, to === 'arena' ? 3 : to === 'hand' ? 2 : 1); return out; }
    if (S.pend && S.pend.k === 'aim') { for (const i of E.targets(S, S.pend.list)) add({ t: 'aim', i }, onto(S, pl, S.chain[i], S.pend.list)); return out; }
    if (S.pend && S.pend.k === 'wear') { for (const i of E.wearable(S, 1 - pl, 'pick')) add({ t: 'wear', i }, Math.min(S.pend.n, E.eqDef(S, op.eq[i])) + E.eqDef(S, op.eq[i]) * .1); return out; }
    if (S.pend && S.pend.k === 'choose') { for (const i of E.picks(S, S.pend.x, S.pend.li)) add({ t: 'choose', i }, all(S.pend.x.options[i].do)); return out; }
    if (S.pend && S.pend.k === 'sv') { // a piece is worth destroying when it stops more than the piece is worth. What Arcane Barrier could stop instead counts too
      const { n, src } = S.pend, after = m => { if (m <= 0) return 0; const T = { ...S, pend: { k: 'ab', pl, n: m, src } }; return Math.max(...moves(T, wide).map(x => x.s)); }, keep = after(n); add({ t: 'sv', no: 1 }, keep);
      for (const i of E.voids(S, pl)) { const e = p.eq[i], c = card(S, e.u); add({ t: 'sv', i }, after(n - E.voidOf(S, pl, e)) - .5 - E.eqDef(S, e) * .8 - (c.ab || 0) * .4 - (c.use ? 1 : 0) - (c.perm ? 2 : 0)); }
      return out;
    }
    if (S.pend && S.pend.k === 'ab') { // stopping enough of a spell also stops its surge. Each point stopped is worth a little more the closer the end is, each card pitched is one less to block or attack with
      const { n, src } = S.pend, w = 1 + Math.max(0, 12 - p.life) / 12, sg = src && src.u != null ? (card(S, src.u).on.zapped || []).filter(R.isSurge) : [], left = d => -d * w - (d >= p.life ? 60 : 0) - gain(sg.filter(r => d > r.if.find(x => x.is === 'surge').n)); add({ t: 'ab', n: 0 }, left(n));
      for (const x of E.barriers(S, pl, n)) pays(S, pl, x, -1, k).forEach(pt => add({ t: 'ab', n: x, pitch: pt }, left(Math.max(0, n - x)) - pt.reduce((a, u) => a + (refills(S, pl) ? .1 : 1.2 + Math.max(0, worth(card(S, u))) * .28), 0)));
      return out;
    }
    if (S.pend && S.pend.k === 'pay') {
      const { r, li } = S.pend, own = r.when === 'heave' ? S.pend.src.u : -1, b = E.bill(r.cost), l = S.chain[li], v = x => x.do === 'goagain' && x.to === 'this' && R.selfGo(S.pend.src && S.pend.src.u != null ? card(S, S.pend.src.u).type : 'attack', r.when) ? (S.tp === pl && p.hand.length + p.ars.length ? 3 : 0) : x.do === 'power' && x.n > 0 && p.flat ? 0 : x.do === 'power' && x.to === 'this' && l && x.n < 0 ? -Math.min(-x.n, l.pow) : one(x), sum = l => l.reduce((a, x) => a + v(x), 0), g = sum(r.do) - sum(r.else) - b.life - (b.hero ? .2 : 0) - (b.destroy ? 1.2 : 0) - b.ban.length * .3; add({ t: 'pay', no: 1 }, 0);
      for (const ds of throwaways(S, pl, own, b.res, b.needs, k)) pays(S, pl, b.res, own, k, ds).forEach(pt => add({ t: 'pay', pitch: pt, disc: ds }, g - .3 - pt.length * 1.2 - gone(S, b, ds)));
      return out;
    }
    if (S.pend && S.pend.k === 'take') { for (const u of p.grave) if (!seen.has(S.defs[u]) && G.Rules.fits(S.pend.cards, card(S, u))) { seen.add(S.defs[u]); add({ t: 'take', u }, worth(card(S, u))); } return out; }
    if (S.pend && S.pend.k === 'top') { for (const u of p.hand) if (!seen.has(S.defs[u])) { seen.add(S.defs[u]); add({ t: 'top', u }, -worth(card(S, u))); } return out; }
    if (S.pend) { for (const u of p.hand) if (!seen.has(S.defs[u])) { seen.add(S.defs[u]); add({ t: 'disc', u }, last(card(S, u)) - worth(card(S, u))); } return out; }
    if (S.step === 'arsenal') {
      const turn = p.eq.map(e => card(S, e.u).use).filter(Boolean).flatMap(r => r.do).find(x => x.do === 'flip' && x.gives.length), likes = c => turn && c.type === 'attack' && G.Rules.fits(turn.cards, c) ? 2 : 0; // a card its own ability would power up
      if (!saves(S, pl) || !p.hand.length) add({ t: 'ars', u: null }, 0);
      for (const u of p.hand) if (!seen.has(S.defs[u])) { seen.add(S.defs[u]); const c = card(S, u); add({ t: 'ars', u }, (c.type === 'defensereaction' ? 4 : c.type === 'attack' ? 1 + worth(c) * .4 : 1 + worth(c) * .3) - (c.pitch === 3 ? 1.5 : 0) + likes(c) + gain(c.rules.filter(r => r.if.some(x => x.is === 'fromars' && !x.not)))); }
      return out;
    }
    if (S.step === 'defend') return defs(S, pl, wide);
    // Damage about to come from their spell or ability, which floating prevention can still answer.
    const top = S.stack[S.stack.length - 1], tc = top && top.pl !== pl && !['leave', 'heave', 'debt'].includes(top.as) && !(top.as || card(S, top.u).type).match(/^(attack|weapon)$/) ? card(S, top.u) : null, due1 = !tc ? 0 : Math.max(0, spell(top.as === 'hit' ? E.hitting(S, top).filter(r => !r.cost.length).map(r => E.turned(S, r, top.pl, S.chain[top.li], [top.u])) : top.g ? [E.turned(S, tc.use, top.pl, null)] : top.as === 'toss' ? [E.turned(S, tc.on.toss[top.r], top.pl, null)] : ((['begin', 'end'].includes(top.as) ? tc.on[top.as] || tc.rules.filter(r => r.when === top.as) : tc.on.play) || []).filter(r => !r.cost.length && E.holds(S, r, top.pl, E.link(S) || null, [top.u])).map(r => E.turned(S, r, top.pl, E.link(S) || null, [top.u])), E.amps(S, top.pl), E.arcPlus(S, top.pl, top.u, 1)) - p.prevent);
    const l = E.link(S), re = S.step === 'reaction', inc = re ? l.pow - E.total(l) : 0, mine = pl === S.tp;
    add({ t: 'pass' }, 0);
    for (const u of p.hand.concat(p.ars, p.banp, p.fld)) {
      if (seen.has(same(S, u)) || !E.canPlay(S, pl, u)) continue; seen.add(same(S, u));
      const c = card(S, u), due = E.cost(S, pl, u); if (!E.canAfford(S, pl, due, u)) continue;
      let s; const as = E.mode(S, pl, u);
      if (as === 'attack') {
        s = c.power + kept(p, c, u) + E.standing(S, pl, u, null) + bonus(c, ['attack', 'declared', 'hit', 'hithero']) * .6 + (c.kw.includes('goagain') ? 6 : 0);
        for (const r of c.on.attack || []) for (const x of r.if) if (x.is === 'chain') s += S.chain.length >= x.n ? (r.do.some(d => d.do === 'goagain') ? 6 : 1) : -3; else if (x.is === 'prev') s += E.combo(S, u, pl) ? (r.do.some(d => d.do === 'goagain') ? 6 : 1) : -1;
      } else if (as === 'action') {
        const nx = p.hand.concat(p.ars).some(x => x !== u && card(S, x).type === 'attack' && (c.on.play || []).every(r => suits(r.do, card(S, x))) && E.canAfford(S, pl, E.cost(S, pl, x) + due, x));
        s = !(c.on.play || []).some(r => r.do.some(waits)) ? 1 + bonus(c, ['play', 'zapped']) + (c.kw.includes('goagain') ? 7 : (c.on.zapped || []).some(r => r.do.some(x => x.do === 'goagain' && x.to === 'this') && !(r.cost.some(x => x.pay === 'taphero') && E.heroTapped(S, pl))) ? 4 : 0) : nx ? 9 + bonus(c, ['play']) : -3;
        if (!R.deals(c) && boosts((c.on.play || []).flatMap(r => r.do)).length) { const f = fuel(S, pl, u, due, c.on.play.flatMap(r => r.do), p.ap - (c.kw.includes('goagain') ? 0 : 1)); s = f ? f + bonus(c, ['play']) : s - 6; }
        if (p.flat && (c.on.play || []).length && c.on.play.every(r => r.do.every(noGood))) s = -4;
      } else if (as === 'attackreaction') {
        // Only what would really happen now counts: a bonus that needs a certain attack before this one may not be there.
        const best = x => { const k = E.picks(S, x, S.chain.indexOf(l)); return k.length ? x.options[k.reduce((a, b) => all(x.options[b].do) > all(x.options[a].do) ? b : a)].do : []; };
        const on = (c.on.play || []).filter(r => E.holds(S, r, pl, l, [u])).map(r => ({ ...r, do: r.do.flatMap(x => x.do === 'choose' ? best(x) : [x]).filter(x => !(p.flat && noGood(x))) })), got = gain(on), pw = on.reduce((a, r) => a + (r.cost.length ? 0 : r.do.reduce((a, x) => a + (x.do === 'power' && x.to === 'this' ? x.n : 0), 0)), 0), extra = Math.max(0, inc + pw) - Math.max(0, inc);
        s = extra + (inc + pw > 0 ? got - pw : (got - pw) * .3) + (inc <= 0 && extra > 0 ? bonus(card(S, l.u), ['hit', 'hithero']) : 0) - 1.6 + (inc + pw >= op.life ? 50 : 0);
      } else if (as === 'defensereaction') s = Math.min(Math.max(0, inc), E.blockVal(S, pl, u)) - (refills(S, pl) ? .4 : 1.8) + (inc >= p.life ? 50 : 0) + (p.life < 8 ? 1 : 0);
      else { const pv = (c.on.play || []).some(r => r.do.some(x => x.do === 'prevent')); s = pv && due1 ? Math.min(due1, bonus(c, ['play']) / BON.prevent) - .8 + (due1 >= p.life ? 50 : 0) : pv ? (re && !mine && !S.stack.length && inc > 0 ? Math.min(inc - p.prevent, bonus(c, ['play'])) - .6 + (inc >= p.life ? 50 : 0) : -4) : (mine && S.step === 'main' && !S.stack.length ? bonus(c, ['play']) - .5 : -4); if (!R.deals(c) && s > -4 && boosts((c.on.play || []).flatMap(r => r.do)).length) s = fuel(S, pl, u, due, c.on.play.flatMap(r => r.do), p.ap) || -4; }
      if (as !== 'attack' && E.flashes(S, pl, u) && !mine && s <= -3 && S.step === 'main' && !S.stack.length) s = bonus(c, ['play', 'zapped']) - .5; // their turn is ending: a spell that can still be played now costs me nothing
      for (const r of (as !== 'attack' && s > -3 && c.on.play) || []) if (r.alt && E.holds(S, r.alt, pl, l || null, [u])) s += all(r.alt.do) - all(r.do);
      if (as !== 'attackreaction' && s > -3) for (const w of ['play', 'attack']) for (const r of c.on[w] || []) if (r.if.some(x => x.is === 'fromars') && !E.holds(S, { if: r.if.filter(x => x.is === 'fromars') }, pl, null, [u])) s -= gain([r]) * (as === 'attack' ? .6 : 1); // it does less when it comes from hand
      if (as !== 'attack') { const tl = E.playAims(S, pl, u); if (tl.some(x => x.to === 'target')) { const v = S.stack.some(x => x.pl === pl) ? 0 : bestAim(S, pl, tl); s = v > 0 ? v - .8 : -4; } }
      if (as === 'instant') { const w = salve(S, pl, c), n = R.flat((c.on.play || []).flatMap(r => r.do)).reduce((a, x) => a + (x.do === 'life' ? x.n : 0), 0); if (w > 0) s = gain(c.on.play.map(r => E.turned(S, r, pl, l || null, [u]))) + .5; else if (w < 0) s = due1 >= p.life && due1 < p.life + n ? 50 : -5; }
      const amp = E.amps(S, pl), plus = as === 'attack' ? 0 : E.arcPlus(S, pl, u); if (as !== 'attack' && s > -3 && c.on.play && (amp || plus)) s += (R.arcSum(c.on.play, amp, plus) - R.arcSum(c.on.play)) * 1.1;
      if (as !== 'attack' && s > -3) for (const r of c.on.zapped || []) if (R.isSurge(r)) { const ok = R.arcSum(c.on.play || [], amp, plus) > r.if.find(x => x.is === 'surge').n; s += as === 'action' ? ok ? 0 : -gain([r]) : ok ? gain([r]) : 0; } // surge counts only when the damage gets that high
      if (as !== 'attack' && c.on.play && spell(c.on.play.filter(r => !r.cost.length && E.holds(S, r, pl, l || null, [u])).map(r => E.turned(S, r, pl, l || null, [u])), amp, plus) >= op.life) s = 40; // enough to end it
      if (E.quick(S, pl, u)) s = Math.max(s, 1.5 + bonus(c, ['play'])); // banished: it is played this turn or lost
      if (c.perm && (as === 'action' || as === 'instant')) s = Math.max(s, 0) + stay(c);
      if (as !== 'attack' && as !== 'action' && s <= -3) continue; s += last(c);
      { const b = E.playBill(c); if (b.needs.length || b.life) { for (const ds of throwaways(S, pl, u, due, b.needs, k)) pays(S, pl, due, u, k, ds).forEach((pt, i) => add({ t: 'play', u, pitch: pt, disc: ds }, s - i * .4 - pt.length * .3 - gone(S, b, ds) - b.life)); continue; } }
      pays(S, pl, due, u, k, [], c).forEach((pt, i) => add({ t: 'play', u, pitch: pt }, s + lift(S, pl, c, pt) - i * .4 - pt.length * .3));
    }
    // Discarding a card for what it can do from hand: worth it when that does something now, and more than the card would.
    for (const u of p.hand) {
      const k0 = card(S, u).on.toss ? E.toss(S, pl, u) : -1; if (k0 < 0 || seen.has('toss' + same(S, u))) continue; seen.add('toss' + same(S, u));
      const c = card(S, u), r = c.on.toss[k0], b = E.bill(r.cost), due = E.useCost(S, pl, r); if (!E.canAfford(S, pl, due, u)) continue;
      const does = E.turned(S, r, pl, l || null).do.flatMap(x => x.do === 'choose' ? x.options.reduce((a, o) => all(o.do) > all(a.do) ? o : a).do : [x]), go = mine && S.step === 'main' && !S.stack.length && p.ap > 0, own = top && top.pl === pl && !top.as?.match(/^(toss|use|hit|leave|begin|end|heave|debt|attack|weapon)$/) && !top.g ? card(S, top.u) : null, fight = l && l.pl === pl && ['attack', 'blocked', 'reaction'].includes(S.step);
      const up = boosts(does).reduce((a, x) => a + (x.do === 'infuse' && own ? 0 : x.n), 0), reach = (c, u) => { const n = R.arcSum(c.on.play || [], E.amps(S, pl), E.arcPlus(S, pl, u)); return gain((c.on.zapped || []).filter(r => R.isSurge(r) && (m => n <= m && n + up > m)(r.if.find(x => x.is === 'surge').n))); };
      let v = !up ? 0 : own ? R.arcSum(own.on.play || []) ? up * 1.1 + reach(own, top.u) : 0 : go && fuel(S, pl, u, due, does, p.ap) ? up * 1.1 + Math.max(0, ...p.hand.filter(x => x !== u && R.deals(card(S, x)) && E.canPlay(S, pl, x)).map(x => reach(card(S, x), x))) : 0;
      for (const x of does) if (!boosts([x]).length) v += x.do === 'arcane' || x.do === 'damage' ? (spell([{ do: [x] }], E.amps(S, pl), 0) >= op.life ? 45 : x.n * 1.1) : x.do === 'prevent' ? due1 ? Math.min(x.n, due1) + (due1 >= p.life ? 50 : 0) : re && !mine && inc > 0 ? Math.min(x.n, inc) + (inc >= p.life ? 50 : 0) : 0
        : x.do === 'power' && x.n > 0 && p.flat ? 0 : x.to === 'this' ? fight || (l && l.pl !== pl && x.do === 'power' && x.n < 0) ? Math.abs(all([x])) : 0 : x.to === 'next' || x.to === 'all' ? go && p.hand.concat(p.ars).some(y => y !== u && card(S, y).type === 'attack' && suits([x], card(S, y)) && E.canAfford(S, pl, due + E.cost(S, pl, y), y)) ? all([x]) : 0 : all([x]);
      if (v <= 0) continue; const s = v - 1.4 - Math.max(0, worth(c)) * .4 - b.life - (b.hero ? .2 : 0) - b.ban.length * .3;
      for (const ds of throwaways(S, pl, u, due, b.needs, 1)) pays(S, pl, due, u, 2, ds).forEach((pt, i) => add({ t: 'toss', u, pitch: pt, disc: ds }, s - i * .4 - pt.length * .8 - gone(S, b, ds)));
    }
    for (const i of [...p.eq.keys(), ...Object.keys(p.tok).filter(k => E.canTok(S, pl, k))]) { // gear by its place, tokens by name
      const tk = typeof i === 'string', g = tk ? 'use' : E.canGear(S, pl, i); if (!g) continue; const c = tk ? G.Cards.CUSTOM[i] : card(S, p.eq[i].u), b = g === 'weapon' ? null : E.bill(c.use.cost), cost = b ? E.useCost(S, pl, c.use) : E.cost(S, pl, p.eq[i].u);
      if (!E.canAfford(S, pl, cost, -1)) continue;
      if (g === 'use' && c.use.do.some(x => x.do === 'cast')) { // the spell has to be affordable too. On my own turn it saves the action point
        if (tk) continue; // it leaves that kind of ability on a token alone
        const u0 = p.eq[i].u, best = new Map(); if (S.stack.some(x => x.pl === pl)) continue;
        for (const x of E.spells(S, pl, c.use, u0)) { const h = card(S, x.u), due = cost + E.cost(S, pl, x.u); if (!E.canAfford(S, pl, due, x.u)) continue; const dmg = spell(h.on.play || [], E.amps(S, pl), E.arcPlus(S, pl, x.u)), v = dmg >= op.life ? 45 : bonus(h, ['play']) - 1 - Math.max(0, due - p.res) * .5 - (mine && p.ap > 0 && S.step === 'main' ? 1.5 : 0) - x.x * .1; if (!best.has(x.x) || best.get(x.x) < v) best.set(x.x, v); }
        for (const [x, v] of best) for (const ds of throwaways(S, pl, -1, cost, b.needs, 1)) pays(S, pl, cost, -1, 1, ds).forEach(pt => add({ t: 'gear', i, pitch: pt, disc: ds, ...(x != null ? { x } : null) }, v - gone(S, b, ds) - b.life)); continue;
      }
      if (g === 'use' && c.use.do.some(x => x.to === 'target')) { // it waits for an attack where it does something
        const v = S.stack.some(x => x.pl === pl) ? 0 : bestAim(S, pl, c.use.do) - (b.destroy ? tk ? tok(i) * .5 : .6 + E.eqDef(S, p.eq[i]) * .7 : 0) - b.life; if (v <= 0) continue;
        for (const ds of throwaways(S, pl, -1, cost, b.needs, 1)) pays(S, pl, cost, -1, 1, ds).forEach(pt => add(tk ? { t: 'token', k: i, pitch: pt, disc: ds } : { t: 'gear', i, pitch: pt, disc: ds }, v - gone(S, b, ds) - pt.length * .8)); continue;
      }
      if (g === 'use') { // only worth thinking about when it lets something bigger happen
        if (!mine || S.stack.length || !(S.step === 'main' || S.step === 'resolution') || !p.ap) continue;
        const does = c.use.do.flatMap(x => x.do === 'choose' ? x.options.reduce((a, o) => all(o.do) > all(a.do) ? o : a).do : [x]), first = does[0], atk = p.hand.concat(p.ars).filter(x => card(S, x).type === 'attack'), free = !b.ap || c.use.again || does.some(x => x.do === 'ap');
        const down = first.do === 'flip' ? E.faceDown(S, pl)[0] : null, lifts = down != null && card(S, down).type === 'attack' && !!first.gives.length && G.Rules.fits(first.cards, card(S, down)) && free && E.canAfford(S, pl, cost + E.cost(S, pl, down), down);
        const lit = fuel(S, pl, -1, cost, does, p.ap - (free ? 0 : 1)), helps = boosts(does).length ? lit > 0 || all(does.filter(x => !boosts([x]).length)) > 0 : first.do === 'flip' ? lifts : first.do === 'resource' ? atk.some(x => { const q = E.cost(S, pl, x); return !E.canAfford(S, pl, q, x) && p.res + first.n + E.sum(S, p.hand.filter(y => y !== x)) >= q; })
          : first.to === 'next' ? free && (atk.some(x => suits(does, card(S, x)) && E.canAfford(S, pl, cost + E.cost(S, pl, x), x)) || (!!first.cards && p.eq.some((e, j) => E.canGear(S, pl, j) === 'weapon' && suits(does, card(S, e.u)) && E.canAfford(S, pl, cost + E.cost(S, pl, e.u), -1)))) && (!b.destroy || !!first.cards || S.chain.length > 0 || atk.length > 1)
            : b.destroy ? S.chain.length > 0 && atk.length > 0 || all(does) >= 2 : all(does) > 0;
        if (!helps || (p.flat && does.every(noGood))) continue;
        for (const ds of throwaways(S, pl, -1, cost, b.needs, 1)) pays(S, pl, cost, -1, 1, ds).forEach(pt => add({ ...(tk ? { t: 'token', k: i } : { t: 'gear', i }), pitch: pt, disc: ds }, (lit || (lifts ? card(S, down).power + 3 : 3)) - gone(S, b, ds) - b.life)); continue;
      }
      const w = E.playBill(c); for (const ds of throwaways(S, pl, -1, cost, w.needs, k)) pays(S, pl, cost, -1, k, ds, c).forEach((pt, j) => add({ t: 'gear', i, pitch: pt, disc: ds }, -gone(S, w, ds) - w.life + c.power + E.standing(S, pl, p.eq[i].u, null) + lift(S, pl, c, pt) + kept(p, c, p.eq[i].u) - 1.5 + (c.kw.includes('goagain') ? 4 : 0) - pt.length * .8 - j * .4));
    }
    // Going first, the last card in hand is kept for the arsenal, unless playing it could win.
    if (saves(S, pl) && p.hand.length) return out.filter(m => m.a.t === 'pass' || spent(p, m.a) < p.hand.length || m.s >= op.life);
    return out;
  }
  // Blocking. An attack without an on hit is worth a card from hand while the card stops enough of it; the rest is taken. Equipment is
  // kept for attacks that do something when they hit, and for staying alive. No block has a piece in it that changes nothing.
  // On the first turn a card from hand costs next to nothing, so all the damage the hand can stop is stopped, and equipment only helps
  // against an on hit that the hand can't stop alone.
  function defs(S, pl, wide) {
    const p = S.p[pl], free = refills(S, pl), l = E.link(S), at = card(S, l.u), o = S.p[l.pl], stop = p.prevent + (p.tok.shield || 0);
    // What blocking with a card does besides stopping damage. Gear that would block for nothing is only worth a look for this.
    const more = c => (c.on.block || []).reduce((a, r) => a + (E.holds(S, r, pl, l) ? Math.max(0, r.cost.length ? gain([r]) : all(theirs(r).filter(x => x.do !== 'defense'))) : 0), 0), gone = c => c.kw.includes('bladebreak') ? last(c) : 0;
    const ph = at.kw.includes('phantasm') && !(l.no || []).includes('phantasm'), hs = p.hand.concat(p.ars, p.fld).filter(u => E.canDefend(S, pl, u)).filter((u, i, all) => all.length <= 9 || all.filter(x => (card(S, x).def || 0) > (card(S, u).def || 0)).length + all.slice(0, i).filter(x => card(S, x).def === card(S, u).def).length < 9);
    // What a hit sets off: from any damage (hb), and only from 4 or more (cb). An on hit costs more than its effect alone, because the turn
    // goes on from there, and more again while the attacker can still attack.
    const big = r => r.if.some(x => x.is === 'dealt' && x.n > 1), on = c => (c.on.hit || []).concat(c.on.hithero || []), mine = [o.hero, ...o.eq.filter(e => !e.dead).map(e => e.u)].flatMap(u => u === o.hero && o.mute ? [] : (card(S, u).on.myhit || []).concat(card(S, u).on.myhithero || []));
    const hr = on(at).filter(r => !R.isLost(l, l.u, r)).concat(mine).filter(r => r.if.every(x => x.is === 'dealt' || E.holds(S, { if: [x] }, l.pl, l, [l.u]))).map(r => free ? { ...r, do: r.do.filter(x => !['foediscard', 'topdeck'].includes(x.do)) } : r), on2 = ((at.kw.includes('goagain') && !(l.no || []).includes('goagain')) || l.ga || o.ap > 0) && o.hand.length + o.ars.length > 0 ? 1 : 0, dread = g => g > .2 ? 2 + g * 1.2 + on2 : 0;
    const hb = dread(gain(hr.filter(r => !big(r))) + (l.gain || []).reduce((a, g) => a + all(g.r.do), 0)), cb = dread(gain(hr.filter(big))), w = 1 + Math.max(0, 12 - p.life) / 12;
    // Power that depends on how many cards block.
    const dr = (at.on.declared || []).filter(r => !r.cost.length && r.if.length && r.if.every(x => x.is === 'defended')), adds = (us, eq) => { const f = { ...l, def: us.map(u => ({ u, h: 1 })).concat(eq.map(i => ({ u: p.eq[i].u, e: 1 }))) }; return dr.reduce((a, r) => { if (!E.holds(S, r, l.pl, f)) return a; for (const x of r.do) if (x.do === 'power') { if (x.to === 'this') a[0] += x.n; } else a[1] += Math.max(0, one(x)); return a; }, [0, 0]); };
    const bare = Math.max(0, l.pow - stop), hard = p.life - bare <= 3, gear = hb || cb || hard; // hard: too close to dying to save anything
    const shifts = u => (card(S, u).on.always || []).some(r => r.do.some(x => x.do === 'defense')); // blocks for more or less with other cards beside it, such as when they empty the hand
    const es = p.eq.map((_, i) => i).filter(i => { if (!E.canEqDefend(S, pl, i)) return false; const e = p.eq[i], x = more(card(S, e.u)) + gone(card(S, e.u)); return x > 0 || (gear && (E.blockVal(S, pl, e.u, e) > 0 || shifts(e.u))); });
    const sets = [[]]; es.forEach((i, a) => { sets.push([i]); es.slice(a + 1).forEach(k => sets.push([i, k])); }); if (es.length > 2) sets.push(es);
    const out = [], seen = new Set(), H = hs.map(u => { const c = card(S, u), x = last(c) + more(c); return { v: E.blockVal(S, pl, u), at: shifts(u) ? [u, null] : null, x, own: free && p.hand.includes(u), c: (free && p.hand.includes(u) ? .1 + Math.max(0, worth(c)) * .02 + (c.def || 0) * .02 : (E.barred(S, pl, u) ? .5 : 1.5) + worth(c) * .28) - x, pop: ph && c.type === 'attack' && c.power >= 6 }; });
    const Q = sets.map(eq => eq.map(i => { const e = p.eq[i], c = card(S, e.u), k = c.kw, x = more(c) + gone(c); return { v: E.blockVal(S, pl, e.u, e), at: shifts(e.u) ? [e.u, e] : null, x, c: (k.includes('bladebreak') ? 1.8 : k.includes('guardwell') ? .7 + E.eqDef(S, e) * .5 : 1.1) + (c.use ? .5 : 0) + (k.includes('bladebreak') || (k.includes('temper') && E.eqDef(S, e) < 2) ? (c.ab || 0) * .4 : 0) - x }; }));
    for (let m = 0; m < 1 << hs.length; m++) {
      const n = hs.map((_, i) => i).filter(i => m >> i & 1), us = n.map(i => hs[i]), key = us.map(u => S.defs[u]).sort().join(); if (seen.has(key)) continue; seen.add(key);
      sets.forEach((eq, q) => {
        if (!E.defOk(S, us, eq)) return;
        const ps = n.map(i => H[i]).concat(Q[q]).map(x => x.at ? { ...x, v: E.blockVal(S, pl, x.at[0], x.at[1], us) } : x), [up, ev] = dr.length ? adds(us, eq) : [0, 0], pop = ps.some(x => x.pop), v = ps.reduce((a, x) => a + x.v, 0), need = l.pow + up - stop;
        // One piece too many: without it the same damage would be stopped. Its own effect can still be a reason to block with it.
        if (!pop && !dr.length && ps.some(x => x.x <= 0 && v - x.v >= need)) return;
        // Equipment has to make the difference for an on hit, not just take a little off the damage.
        const hurts = d => (d > 0 && hb ? 1 : 0) + (d > 3 && cb ? 1 : 0); if (!pop && !hard && Q[q].some(x => (free || x.x <= 0) && hurts(need - v + x.v) === hurts(need - v))) return;
        const d = pop ? 0 : Math.max(0, need - v); let c = ps.reduce((a, x) => a + x.c, 0) + ev; for (let i = 1, k = n.filter(i => !H[i].own).length; i < k; i++) c += EXTRA * i;
        c += d * w + (d > 0 ? hb : 0) + (d > 3 ? cb : 0) + (d >= p.life ? 100 : d >= p.life - 2 ? 4 : 0);
        out.push({ a: { t: 'def', us, eq }, s: -c, d });
      });
    }
    out.sort((a, b) => b.s - a.s);
    if (free && !hard) { const i = out.findIndex(o => !o.a.eq.length), b = out[i]; if (b && b.d === 0) out.splice(0, out.length, ...out.filter(o => !o.a.eq.length)); } // the hand can do it alone
    if (!wide) return out;
    return out.filter((o, i) => i < 8 && o.s >= out[0].s - (wide === 2 ? 4 * CLOSE : free && !on2 ? .6 : CLOSE)); // the search only weighs blocks that are close to the best one, but expects more of the other player
  }
  const best = ms => ms.reduce((a, b) => b.s > a.s ? b : a).a;
  function noisy(ms, r, amt) { let b = null, bs = -1e9; for (const m of ms) { const s = m.s + (r() - .5) * amt; if (s > bs) { bs = s; b = m; } } return b.a; }

  function hide(S, me, r) { // reshuffle everything `me` cannot see
    const p = S.p[me], o = S.p[1 - me], seen = u => !!card(S, u).token || (o.shown || []).includes(u), known = o.hand.filter(seen), up = o.ars.filter(u => E.isUp(o, u)), pool = o.hand.filter(u => !seen(u)).concat(E.faceDown(S, 1 - me), o.hid, o.deck), nh = o.hand.length - known.length, na = o.ars.length - up.length, ni = o.hid.length;
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    o.hand = known.concat(pool.slice(0, nh)); o.ars = up.concat(pool.slice(nh, nh + na)); o.hid = pool.slice(nh + na, nh + na + ni); o.deck = pool.slice(nh + na + ni);
    const d = p.deck; for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    S.rng = Math.floor(r() * 2 ** 31);
  }
  function value(S, me) {
    if (S.over !== null) return S.over === me ? 1 : 0;
    const f = i => { const p = S.p[i]; let v = p.life + (p.life < 6 ? (p.life - 6) * .6 : 0) + p.ars.length * 1.8 + p.hand.length * 2.1; for (const e of p.eq) if (e.perm) v += e.dead ? 0 : stay(card(S, e.u)) * .9; else if (!e.dead && !['weapon', 'hero'].includes(card(S, e.u).type)) v += .4 + E.eqDef(S, e) * .8 + (card(S, e.u).ab || 0) * .4 + (card(S, e.u).sv ? .3 : 0); for (const u of p.fld.concat(p.banp.filter(u => card(S, u).token))) v += 1 + tok(S.defs[u].slice(7)) * .8; for (const k in p.tok) v += p.tok[k] * tok(k) * .8; for (const m of p.mods) if (m.later) v += (m.e === 'dearer' || m.e === 'tax' ? -.8 : 1) * m.n * (m.ever ? 2.5 : 1); for (const k in p.en || {}) v += Math.min(8, p.en[k]) * .25; if (p.flatx) v -= 1.5; if (p.notokx) v -= .3; if (p.bars && p.bars.length) v -= p.bars.length * 1.2 + p.hand.concat(p.ars).filter(u => E.barred(S, i, u)).length * .6; return v; };
    return 1 / (1 + Math.exp(-(f(me) - f(1 - me)) / 6));
  }
  function keyOf(S, a) { const d = u => S.defs[u], j = x => x.map(d).sort().join(); return a.t + (a.k ?? '') + (a.u != null ? same(S, a.u) : '') + (a.i ?? '') + (a.n ?? '') + (Array.isArray(a.bot) ? a.top.map(d).join() + '_' + a.bot.map(d).join() : a.bot ?? '') + (a.x != null ? 'x' + a.x : '') + (a.to ?? '') + (a.no ? 'no' : '') + (a.disc ? '-' + j(a.disc) : '') + (a.pitch ? '/' + j(a.pitch) : '') + (a.us ? j(a.us) + '|' + a.eq.join() : ''); }
  function search(S0, L, r) {
    const me = E.actor(S0), root = { n: 0, k: new Map() }, first = moves(S0, true); if (first.length === 1) return first[0].a;
    const t0 = Date.now(), stop = S0.turn + L.turns;
    for (let it = 0; it < L.iters && (it % 16 || Date.now() - t0 < L.ms); it++) {
      const S = E.clone(S0); hide(S, me, r); let node = root; const path = [root]; let deep = 0;
      while (S.over === null && S.turn < stop) {
        const who = E.actor(S), ms = moves(S, who === me ? 1 : 2); let pick = null, bs = -1e9, nx = null;
        if (ms.length === 1) { E.apply(S, ms[0].a); continue; }
        let lo = 1e9, hi = -1e9; for (const m of ms) { if (m.s < lo) lo = m.s; if (m.s > hi) hi = m.s; }
        for (const m of ms) {
          const key = keyOf(S, m.a), c = node.k.get(key), prior = Math.max(.02, 1 - (hi - Math.max(m.s, hi - 12)) / 12);
          const q = c ? (who === me ? c.w / c.n : 1 - c.w / c.n) : .42 + prior * .16;
          const s = q + .55 * prior * Math.sqrt(node.n + 1) / (1 + (c ? c.n : 0)) * .45;
          if (s > bs) { bs = s; pick = m; nx = key; }
        }
        let c = node.k.get(nx), fresh = !c; if (fresh) node.k.set(nx, c = { n: 0, w: 0, k: new Map(), a: pick.a });
        E.apply(S, pick.a); path.push(c); node = c; if (fresh || ++deep > 14) break;
      }
      let g = 0; while (S.over === null && S.turn < stop && g++ < 320) E.apply(S, noisy(moves(S, false), r, 1.5));
      const v = value(S, me); for (const x of path) { x.n++; x.w = (x.w || 0) + v; }
    }
    let b = null; for (const c of root.k.values()) if (!b || c.n > b.n) b = c;
    // the search reshuffles only hidden cards, so its choice always names cards we hold
    return b.a;
  }
  function choose(S, level, r = Math.random) {
    const L = LEVELS[level] || LEVELS[2];
    if (L.iters) return search(S, L, r);
    const ms = moves(S, false); return L.slip && r() < L.slip ? noisy(ms, r, 9) : best(ms);
  }
  G.AI = { choose, moves, LEVELS, pays, hint: S => best(moves(S, false)) };
})(globalThis);
