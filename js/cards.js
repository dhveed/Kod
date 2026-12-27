// Card data: turns saved or built-in cards into playable ones. What rules say lives in rules.js.
(function (G) {
  const { slug, cap, clean, fill, text, isCombo, tokenName } = G.Rules, R = (when, d, more) => ({ when, if: [], cost: [], do: d, else: [], ...more });
  // cards.json and decks.json, read by boot.js in the page, by the worker, and straight from disk when the rules are tested without a page.
  const DATA = G.CARD_DATA || { cards: require('../cards.json'), decks: require('../decks.json') };
  // Tokens that come with the game. Each waits on the table and is used up when its rule happens.
  const TOKENS = {}; for (const o of DATA.cards) if (o.type === 'token') TOKENS[o.id.replace('token--', '')] = { rules: clean(o.rules), data: o };
  // Tokens and keywords made in the workshop, by name. A token waits on the table, or is a card you may play that is gone once it is used.
  const CUSTOM = {}, KEYWORDS = {};
  // Keywords built into how a turn works. Every other keyword is a set of rules the player writes.
  const KEYS = ['goagain', 'dominate', 'overpower', 'battleworn', 'bladebreak', 'temper', 'guardwell', 'phantasm', 'ambush', 'blooddebt', 'suspense', 'heave', 'arcanebarrier', 'spellvoid', 'opt', 'amp'];
  const TYPES = ['attack', 'action', 'attackreaction', 'defensereaction', 'instant', 'block', 'resource', 'weapon', 'offhand', 'head', 'chest', 'arms', 'legs', 'hero', 'token'];
  const PLAYS = ['attack', 'action', 'attackreaction', 'defensereaction', 'instant', 'block', 'resource'];
  const KEYTEXT = { goagain: 'Go again', dominate: 'Dominate', overpower: 'Overpower', battleworn: 'Battleworn', bladebreak: 'Blade Break', temper: 'Temper', guardwell: 'Guardwell', phantasm: 'Phantasm', ambush: 'Ambush', blooddebt: 'Blood Debt', suspense: 'Suspense', heave: 'Heave', arcanebarrier: 'Arcane Barrier', spellvoid: 'Spellvoid', opt: 'Opt', amp: 'Amp' };
  // Built-in keywords with a number: where a playable card keeps it. Saved cards have it in nums, under the keyword's name.
  const NUMBERED = { heave: 'heave', arcanebarrier: 'ab', spellvoid: 'sv', opt: 'opt', amp: 'amp' };
  const HEAVE = 'seismic-surge', kwText = (c, k) => KEYTEXT[k] + (NUMBERED[k] ? ' ' + c[NUMBERED[k]] : ''); // the token Heave makes, and a keyword as the card shows it
  const heaveSays = n => `Heave${n ? ' ' + n : ''}: while this is in your hand, at the beginning of your end phase, you may pay ${n || 'its number of '}{r} and put this face up into your empty arsenal. If you do, create ${n || 'that many'} Seismic Surge token${n === 1 ? '' : 's'}.`;
  const optSays = n => `Opt${n ? ' ' + n : ''}: look at the top ${n === 1 ? 'card' : (n || 'that many') + ' cards'} of your deck. You may put ${n === 1 ? 'it' : 'them'} on the top${n === 1 ? ' or bottom' : ' and/or bottom in any order'}.`;
  const ampSays = n => `Amp${n ? ' ' + n : ''}: the next time you would deal arcane damage this turn, instead deal that much arcane damage plus ${n || 'its number'}.`;
  // What the Opt keyword does by itself, and Amp in the same way: a card opts when it is played, an attack when it attacks, a block card when it defends, and equipment
  // is destroyed for it at instant speed. A rule on the card that opts says when instead, and then the keyword adds nothing.
  function selfRule(c, k) {
    if (!c.kw.includes(k) || G.Rules.flat(c.own.flatMap(r => G.Rules.every(r))).some(x => x.do === k)) return []; const go = when => [R(when, [{ do: k, n: c[k] }])];
    if (G.Rules.ARMOR.includes(c.type)) return c.own.some(r => r.when === 'use') ? [] : [R('use', [{ do: k, n: c[k] }], { cost: [{ pay: 'destroy' }] })];
    if (c.type === 'weapon' && !c.power) return []; // a staff has to say when
    return isAttack(c) ? go('attack') : c.type === 'block' ? go('block') : ['action', 'instant', 'attackreaction', 'defensereaction'].includes(c.type) ? go('play') : [];
  }
  const barrierSays = n => `Arcane Barrier${n ? ' ' + n : ''}: if you would be dealt arcane damage, you may pay ${n || 'its number of '}{r} to prevent ${n || 'that much'} of that damage.`;
  // Spellvoid's number can be X: the chain links its controller has, counted when the damage is about to be dealt.
  const voidSays = n => `Spellvoid${n ? ' ' + n : ''}${n === 'X' ? ', where X is the number of chain links you control' : ''}: if you would be dealt arcane damage, you may destroy this to prevent ${n || 'that much'} of that damage.`;
  const voidText = 'Spellvoid X, where X is the number of chain links you control. (If you would be dealt arcane damage, you may destroy this to prevent X of that damage.)';
  const HELP = { goagain: 'Go again: in the resolution phase, gain an action point.', dominate: 'Dominate: only one card from hand can block it.', overpower: 'Overpower: only one action card can block it, attack actions included.', battleworn: 'Battleworn: loses 1 defense after it defends.', bladebreak: 'Blade Break: destroyed after it defends.', temper: 'Temper: loses 1 defense after it defends, destroyed at 0.', guardwell: 'Guardwell: when the combat chain closes, put as many -1{d} counters on this as the {d} it blocked for. It stays in the arena, even at 0{d}.', phantasm: 'Phantasm: if an attack action with 6 or more {p} blocks this, this is destroyed and the combat chain closes.', ambush: 'Ambush: while this is in your arsenal, you may defend with it.', blooddebt: 'Blood Debt: while this is banished, you lose 1 {l} at the start of your end phase.', suspense: 'Suspense: this enters the arena with 2 suspense counters. At the start of your turn, remove one. When it has none, destroy it.', heave: heaveSays(0), arcanebarrier: barrierSays(0), spellvoid: voidSays(0) + ' It is asked before Arcane Barrier.', opt: optSays(0) + ' It happens when the card is played, attacks or defends. Equipment is destroyed to do it, at instant speed. If a card opts at another time, write that as a rule on the card.', amp: ampSays(0) + ' It is used up by the first arcane damage you deal, whatever deals it. It happens when the card is played, attacks or defends, after what else the card does. Equipment is destroyed to do it, at instant speed. If a card amps at another time, write that as a rule on the card.' };
  const DB = {}, isAttack = c => c.type === 'attack' || c.type === 'weapon';
  const num = (v, lo, hi, d) => { v = parseInt(v, 10); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); };
  // { name, x: 1 when it takes a number, rules }
  const defineKeyword = o => { const k = slug(o.name); return KEYWORDS[k] = { name: String(o.name).slice(0, 40), x: !!o.x, rules: clean(o.rules) }; };
  // A token on the table is used up by what it does by itself. An ability on it says its own cost.
  // A blocking bonus for an empty hand is checked all the time, also when the card was made with "when this defends".
  // Whatever else such a rule does still happens once, as the card defends.
  const steadily = r => {
    if (r.when !== 'block' || r.cost.length || r.alt || !r.if.some(G.Rules.isBare) || !r.do.some(x => x.do === 'defense')) return [r];
    const rest = r.do.filter(x => x.do !== 'defense'); return [{ ...r, when: 'always', do: r.do.filter(x => x.do === 'defense') }, ...(rest.length ? [{ ...r, do: rest }] : [])];
  };
  const tokenText = c => { const own = c.own.filter(r => r.when !== 'use'), use = c.own.filter(r => r.when === 'use'); return [own.length ? (c.token.stays ? '' : 'Use this up: ') + text(own, c.type) : '', text(use, c.type)].filter(Boolean).join(' '); };
  // Subtitles the first heroes came with. Copies saved with one no longer show it.
  const OLD = ['Last lamp of the Drowned Pier', 'Lamplighter of the Long Pier', 'Bellfounder of the Black Furnace'];
  // A token on the table is spent when its ability is used, just as when it acts by itself, unless it is set to stay or only taps.
  const spend = (rules, stays) => stays ? rules : rules.map(r => { if (r.when !== 'use' || r.cost.some(x => x.pay === 'destroy' || x.pay === 'tap')) return r; const k = r.cost.findIndex(x => x.pay === 'ap'), cost = r.cost.slice(); cost.splice(k < 0 ? cost.length : k, 0, { pay: 'destroy' }); return { ...r, cost }; });
  // Turns loose data (ours, the workshop's or a pasted line) into a safe, complete card.
  function define(o) {
    const c = {
      id: String(o.id), name: String(o.name || 'Unnamed').slice(0, 60), type: TYPES.includes(o.type) ? o.type : 'attack',
      pitch: num(o.pitch, 0, 3, 0), cost: num(o.cost, 0, 20, 0), power: num(o.power, 0, 40, 0),
      def: o.def === null || o.def === undefined || o.def === '' ? null : num(o.def, 0, 20, null),
      kw: (Array.isArray(o.kw) ? o.kw : String(o.kw || '').toLowerCase().split(/[\s,]+/)).filter(k => KEYS.includes(k)),
      imageUrl: typeof o.imageUrl === 'string' ? o.imageUrl.trim().slice(0, 2000) : '', life: num(o.life, 1, 99, 20), int: num(o.int, 1, 6, 4), figure: o.figure === 'founder' ? 'founder' : 'lamp',
      custom: !!o.custom, sub: OLD.includes(o.sub) ? '' : String(o.sub || '').slice(0, 60)
    };
    if (o.token) { c.token = { kind: o.token.kind === 'card' ? 'card' : 'table', stays: !!o.token.stays, place: ['hand', 'arena', 'banish'].includes(o.token.place) ? o.token.place : 'ask' }; if (c.token.kind === 'table') c.type = 'token'; else { c.pitch = 0; if (!['attack', 'action', 'instant', 'attackreaction', 'defensereaction', 'block'].includes(c.type)) c.type = 'attack'; if (c.type === 'block' && c.token.place === 'banish') c.token.place = 'ask'; } CUSTOM[slug(c.name)] = c; }
    // Every type it has. type is the one it is mostly played as, the first of these; an attack action is already an action.
    // perm: an aura or item, which stays in the arena.
    { const l = (Array.isArray(o.types) ? o.types : []).map(String), subs = G.Rules.SUBS.filter(k => l.includes(k)), main = c.type === 'token' || !PLAYS.includes(c.type) ? [c.type] : PLAYS.filter(k => k === c.type || l.includes(k)); c.type = main[0]; c.plays = main.filter((k, i) => k !== 'action' || main[0] !== 'attack'); c.types = c.plays.concat(PLAYS.includes(c.type) || c.type === 'token' ? subs : []); c.perm = PLAYS.includes(c.type) && c.type !== 'attack' && (c.types.length > c.plays.length || c.kw.includes('suspense')); }
    // The player's own keywords: the name shows on the card, and its rules are played as if they were written on it.
    c.labels = (Array.isArray(o.labels) ? o.labels : []).map(x => String(x).slice(0, 40)).slice(0, 20); c.nums = {}; for (const l of c.labels) if ((o.nums || {})[l]) c.nums[l] = num(o.nums[l], 1, 20, 1);
    if (c.type === 'weapon') c.hands = [1, 2].includes(parseInt(o.hands, 10)) ? parseInt(o.hands, 10) : 0; // 0: not marked yet, which counts as needing both
    if (c.kw.includes('heave')) c.heave = num(o.heave ?? (o.nums || {}).Heave, 1, 20, 1); // what it costs and how many tokens it makes
    if (c.kw.includes('arcanebarrier')) c.ab = num(o.ab ?? (o.nums || {})[KEYTEXT.arcanebarrier], 1, 20, 1); // what it costs and how much arcane damage it stops
    if (c.kw.includes('spellvoid')) { const n = o.sv ?? (o.nums || {}).Spellvoid; c.sv = /^x$/i.test(n) ? 'X' : num(n, 1, 20, 1); } // how much arcane damage it stops
    if (c.kw.includes('opt')) c.opt = num(o.opt ?? (o.nums || {}).Opt, 1, 20, 1); // how many cards it looks at
    if (c.kw.includes('amp')) c.amp = num(o.amp ?? (o.nums || {}).Amp, 1, 20, 1); // how much it adds
    const g = o.tags || {}, tags = {}; for (const m in g) tags[m] = [].concat(g[m]).map(String); tags.keywords = c.labels.concat(c.kw.map(k => KEYTEXT[k])); if (c.hands) tags.hands = [c.hands + 'H']; c.tags = tags;
    c.own = (o.rules ? clean(o.rules) : G.Legacy.convert(o.fxs, o.use, c.type)).flatMap(steadily);
    const auto = o.full ? [] : selfRule(c, 'opt'), amps = o.full ? [] : selfRule(c, 'amp'); if (auto.length && amps.length && amps[0].when === 'use') { auto[0].do.push(...amps[0].do); amps.pop(); } c.rules = o.full ? c.own : c.own.concat(auto, amps, c.labels.flatMap(l => { const k = KEYWORDS[slug(l)]; return k ? G.Rules.adapt(fill(k.rules, c.nums[l] || 1), c.types.length > 1 ? c.types : c.type).flatMap(steadily).filter(r => isAttack(c) || r.when !== 'attack').map(r => ({ ...r, of: slug(l) })) : []; }));
    if (c.token && c.token.kind === 'table') { c.own = spend(c.own, c.token.stays); c.rules = spend(c.rules, c.token.stays); }
    // The same rules by moment, which is how the engine asks for them.
    c.on = {}; for (const r of c.rules) (c.on[r.when] = c.on[r.when] || []).push(r);
    c.combo = isAttack(c) && (c.on.attack || []).concat(c.on.hit || [], c.on.hithero || []).some(isCombo); if (c.combo && !tags.keywords.includes('Combo')) tags.keywords.push('Combo');
    if (isAttack(c) && c.rules.some(G.Rules.isCrush) && !tags.keywords.includes('Crush')) tags.keywords.push('Crush'); c.clash = c.rules.some(G.Rules.isClash); if (c.clash && !tags.keywords.includes('Clash')) tags.keywords.push('Clash'); c.surge = c.rules.some(G.Rules.isSurge); if (c.surge && !tags.keywords.includes('Surge')) tags.keywords.push('Surge');
    // A weapon with no attack value, and nothing that gives it one or happens when it attacks, never attacks: a staff that only helps spells.
    c.calm = c.type === 'weapon' && !c.power && !c.rules.some(r => ['always', 'attack', 'declared', 'hit', 'hithero', 'blocked', 'toPlay'].includes(r.when));
    c.use = (!isAttack(c) || c.calm) && c.on.use ? c.on.use[0] : null; // only a weapon that never attacks can have an ability
    c.text = [c.kw.filter(k => k === 'spellvoid' ? c.sv !== 'X' : !['opt', 'amp'].includes(k) || !c.rules.some(r => G.Rules.flat(G.Rules.every(r)).some(x => x.do === k))).map(k => kwText(c, k)).concat(c.labels.map(l => l + (c.nums[l] ? ' ' + c.nums[l] : ''))).join(', ').replace(/.$/, '$&.'), c.sv === 'X' ? voidText : '', c.type === 'weapon' && !c.calm ? `Once per turn action - ${'{r}'.repeat(c.cost) || '0'}: Attack.` : '', c.token && c.token.kind === 'table' ? tokenText(c) : text(auto.concat(c.own, amps).filter(r => r.when !== 'use' || !isAttack(c) || c.calm), c.type)].filter(Boolean).join(' ');
    return DB[c.id] = c;
  }
  // What each keyword on a card means, for the card's detail view.
  const help = c => (c.kw.includes('amp') ? [] : [...new Set(G.Rules.flat(c.rules.flatMap(r => G.Rules.every(r))).filter(x => x.do === 'amp').map(x => ampSays(x.n)))]).concat(c.kw.filter(k => k !== 'spellvoid' || c.sv !== 'X').map(k => k === 'heave' ? heaveSays(c.heave) : k === 'arcanebarrier' ? barrierSays(c.ab) : k === 'spellvoid' ? voidSays(c.sv) : k === 'opt' ? optSays(c.opt) : k === 'amp' ? ampSays(c.amp) : HELP[k]).concat(c.labels.map(l => { const k = KEYWORDS[slug(l)], n = c.nums[l]; return k && k.rules.length ? `${l}${n ? ' ' + n : ''}: ${text(fill(k.rules, n || 1), c.type)}` : `${l}: no rules yet. Write them under Keywords in the workshop.`; })));

  const DECKS = {}, make = o => define({ ...o, kw: o.keywords, def: o.defense, int: o.intellect });
  for (const o of DATA.cards) if (o.type !== 'token') make(o);
  for (const d of DATA.decks) DECKS[d.id] = { id: d.id, name: d.name, hero: d.hero, gear: d.gear.slice(), main: Object.entries(d.main).flatMap(([id, n]) => Array(n).fill(id)) };
  // Silver Age: a deck is 55 cards with its equipment, main deck and sideboard together. A duel starts with 40 main deck cards and the equipment picked for it.
  const FORMAT = { name: 'Silver Age', total: 55, main: 40 }, isGear = id => ['weapon', 'offhand', 'head', 'chest', 'arms', 'legs'].includes(DB[id].type);
  // Counts a deck. The hero is not one of the 55. can: how many cards could go in the main deck, sideboard included. short: how many it lacks to start a duel.
  function tally(d) {
    const main = d.main.length, gear = d.gear.length + (d.spare || []).length, side = (d.bench || []).length, can = main + (d.bench || []).filter(id => !isGear(id)).length;
    return { main, gear, side, total: main + gear + side, can, short: Math.max(0, FORMAT.main - can) };
  }
  // A built-in deck steps aside once the player has a copy of it with a hero name of their own. It returns if that copy is deleted.
  const replaced = k => { const b = DECKS[k]; return b && !b.custom ? Object.values(DECKS).find(d => d.custom && d.from === k && !d.draft && DB[d.hero].name !== DB[b.hero].name) || null : null; };
  // Each built-in token also has a card to look at.
  for (const k in TOKENS) {
    const t = TOKENS[k], id = t.data.id; t.name = t.data.name; t.card = make(t.data); delete t.data; delete DB[id];
    t.card.text = 'Use this up: ' + t.card.text;
  }
  G.Cards = { HEAVE, NUMBERED, spend, replaced, FORMAT, tally, CUSTOM, KEYWORDS, defineKeyword, HELP, tokenName, help, cap, TOKENS, DB, DECKS, KEYS, TYPES, KEYTEXT, define, slug };
})(globalThis);
