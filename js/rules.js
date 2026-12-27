// How a rule is written. Every card, piece of equipment, hero, token and keyword uses this one shape and nothing else:
//   { when, if: [condition], cost: [price], do: [effect], else: [effect] }
// "When X, if Y, you may pay Z. If you do, do this. If you do not, do that instead."
// WHEN, IF, COST and DO below list every building block with the fields it takes. The rule builder draws its menus from
// these lists, describe() writes the sentence on the card from them, and the engine plays them. To add something new to the
// game, add it to one list here and to the matching switch in engine.js.
(function (G) {
  const slug = t => String(t).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1), many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const COLORS = { 1: 'red', 2: 'yellow', 3: 'blue' }, BIG = 40;

  // ---- when ----
  // text: the menu. say: the start of the sentence on the card.
  // target is not a moment but a limit: the card can only be played while everything in its 'if' is so of the attack on the table.
  const WHEN = {
    always: { text: 'All the time, while something is so', say: '' }, // not a moment: its power, or its defense while it defends, is worked out again after everything that happens
    target: { text: 'I can only play this on certain attacks', say: '' },
    toss: { text: 'Instant: I can discard this from my hand', say: '' }, // a second way to use the card, any time its owner has priority. It is discarded for it, so it is never also played
    flash: { text: 'I can also play this at instant speed', say: '' }, // not a moment: a non-attack action may be played as an instant while everything in its 'if' is so
    toPlay: { text: 'To play or attack with this, I must also pay', say: '' },
    play: { text: 'When I play this', say: '' },
    zapped: { text: 'When this deals arcane damage to any target', say: 'when this deals arcane damage to any target' }, // after everything that prevents it, once for each time it deals some
    attack: { text: 'When this attacks', say: 'when this attacks' },
    hit: { text: 'When this hits (a hero or an ally)', say: 'when this hits' },
    hithero: { text: 'When this hits a hero', say: 'when this hits a hero' },
    declared: { text: 'After they choose blocks (or none)', say: 'after blocks are chosen' },
    blocked: { text: 'When this gets blocked', say: 'when this is blocked' },
    block: { text: 'When this defends (as a block or a reaction)', say: 'when this defends' }, // once, as it joins the defense in the block step or the reaction step
    use: { text: 'I can use this (once each turn)', say: '' },
    myattack: { text: 'Whenever I attack', say: 'whenever you attack' },
    myhit: { text: 'Whenever my attack hits (a hero or an ally)', say: 'whenever one of your attacks hits' },
    myhithero: { text: 'Whenever my attack hits a hero', say: 'whenever one of your attacks hits a hero' },
    foeattack: { text: 'Whenever my opponent attacks', say: 'whenever your opponent attacks' },
    start: { text: 'At the start of my turn', say: 'at the start of your turn' },
    begin: { text: 'At the start of my action phase', say: 'at the beginning of your action phase' }, // waits on the stack, so both players may respond. The start of the turn does not
    end: { text: 'At the end of my turn', say: 'at the end of your turn' },
    opted: { text: 'Whenever I opt', say: 'whenever you opt' },
    leave: { text: 'When this leaves the arena', say: 'when this leaves the arena' }, // waits on the stack, so both players may respond
    hurt: { text: 'When I would take damage', say: 'when you would be dealt damage' },
    pitched: { text: 'When I pitch this', say: 'when you pitch this' },
    discarded: { text: 'When I discard this', say: 'when you discard this' },
    grave: { text: 'When it goes to my graveyard', say: 'when this is put into your graveyard from anywhere' }
  };
  const MAINS = ['attack', 'action', 'attackreaction', 'defensereaction', 'instant', 'block', 'resource'], ARMOR = ['offhand', 'head', 'chest', 'arms', 'legs'], TABLE = ['myattack', 'myhit', 'myhithero', 'foeattack', 'opted', 'start', 'begin', 'end', 'hurt'];
  // Which moments make sense for a kind of card. A keyword may go on anything, so it is offered all of them.
  // Auras and items stay in the arena and act from there. A card with several types has the moments of each.
  const SUBS = ['aura', 'item'];
  const TOSSED = ['attack', 'action', 'instant', 'attackreaction', 'defensereaction', 'block', 'resource'], whens = t => Array.isArray(t) ? [...new Set(t.flatMap(whens))] : TOSSED.includes(t) ? timesOf(t).concat('toss') : timesOf(t);
  const timesOf = t => SUBS.includes(t) ? ['use', ...TABLE, 'leave', 'grave'] : t === 'attack' ? ['attack', 'declared', 'hit', 'hithero', 'blocked', 'zapped', 'always', 'toPlay', 'block', 'pitched', 'discarded', 'grave'] : t === 'weapon' ? ['attack', 'declared', 'hit', 'hithero', 'blocked', 'zapped', 'always', 'toPlay', 'use', ...TABLE, 'grave'] : ['action', 'instant', 'attackreaction'].includes(t) ? ['play', 'zapped', 'target', 'toPlay', 'block', 'always', 'pitched', 'discarded', 'grave'].filter(w => t === 'action' ? w !== 'target' : w !== 'block' && w !== 'always').concat(t === 'action' ? ['flash'] : []) : t === 'defensereaction' ? ['block', 'always', 'zapped', 'target', 'toPlay', 'pitched', 'discarded', 'grave'] : t === 'block' ? ['block', 'always', 'pitched', 'discarded', 'grave'] : t === 'resource' ? ['pitched', 'discarded', 'grave'] : ARMOR.includes(t) ? ['use', 'block', 'always', ...TABLE, 'grave'] : t === 'hero' ? ['use', ...TABLE] : t === 'token' ? [...TABLE, 'use'] : Object.keys(WHEN);

  // ---- which cards: a filter that works the same wherever a rule points at cards ----
  // { names, colors, kind, minPower, maxPower, minCost, maxCost, tags: { menu: [choices] } }. Everything set must match; within one list any may.
  // An attack is anything that attacks: an attack action, a weapon or an ally. An attack action is only the card.
  const KINDS = { attack: 'Attack actions', weapon: 'Weapon attacks', action: 'Non-attack actions', attackreaction: 'Attack reactions', defensereaction: 'Defense reactions', instant: 'Instants', aura: 'Auras', item: 'Items' };
  // Every weapon can say what it is. It works like the player's own menus: a tag on the card, under this name.
  const HANDS = { id: 'hands', name: 'Hands', options: ['1H', '2H'] }; // filled in from the weapon itself, not a menu to edit
  // What a hero can hold and wear: two one-handed weapons, or one with an off-hand beside it, or a single other weapon; and one piece for
  // each body slot. Returns the places in the list that are used, weapons and off-hand first, and why the others are not.
  function outfit(l) {
    const ok = [], out = [], at = t => l.map((c, i) => i).filter(i => (l[i].type || 'weapon') === t), w = at('weapon'), one = i => +l[i].hands === 1;
    for (const i of w) if (!ok.length || (ok.length === 1 && one(ok[0]) && one(i))) ok.push(i); else out.push({ i, why: ok.length === 2 ? 'both hands are already full' : `${one(i) ? l[ok[0]].name : one(ok[0]) ? 'it' : l[ok[0]].name} ${+(one(i) || !one(ok[0]) ? l[ok[0]] : l[i]).hands === 2 ? 'needs both hands' : 'is not marked 1H'}` });
    const held = ok.length; for (const i of at('offhand')) if (held === 1 && one(ok[0]) && ok.length === 1) ok.push(i); else out.push({ i, why: !held ? 'it needs a 1H weapon beside it' : held === 2 || one(ok[0]) ? 'both hands are already full' : `${l[ok[0]].name} ${+l[ok[0]].hands === 2 ? 'needs both hands' : 'is not marked 1H'}` });
    const worn = new Set(); l.forEach((c, i) => { const t = c.type || 'weapon'; if (t === 'weapon' || t === 'offhand') return; if (worn.has(t)) out.push({ i, why: `there is already a ${t} piece` }); else { worn.add(t); ok.push(i); } });
    return { ok, out };
  }
  const WEAPON = { id: 'weapontype', name: 'Weapon type', options: ['Axe', 'Bow', 'Claw', 'Club', 'Dagger', 'Flail', 'Gun', 'Hammer', 'Orb', 'Pistol', 'Polearm', 'Scepter', 'Scythe', 'Staff', 'Sword'] };
  // Another menu every card can use.
  const TALENT = { id: 'talents', name: 'Talents', options: ['Chaos', 'Draconic', 'Earth', 'Elemental', 'Ice', 'Light', 'Lightning', 'Mystic', 'Revered', 'Reviled', 'Royal', 'Shadow'] };
  const memo = new Map(), sl = t => { let v = memo.get(t); if (v === undefined) memo.set(t, v = slug(t)); return v; };
  const tagKey = t => sl(t).replace(/-/g, ''); // 'Go Again' and 'Go again' are the same choice
  function fits(f, c, pow) { // pow: the power it has right now, when it is on the chain
    if (!f) return true; const p = pow ?? (c.type === 'attack' || c.type === 'weapon' ? c.power : 0);
    if (f.names && !f.names.some(n => sl(n) === sl(c.name))) return false;
    if (f.colors && !f.colors.includes(c.pitch)) return false;
    if (f.kind && !(c.types || [c.type]).includes(f.kind)) return false;
    if (f.minPower != null && p < f.minPower) return false; if (f.maxPower != null && p > f.maxPower) return false;
    if (f.minCost != null && c.cost < f.minCost) return false; if (f.maxCost != null && c.cost > f.maxCost) return false;
    if (f.tags) for (const m in f.tags) { const has = (c.tags || {})[m] || []; if (!f.tags[m].some(t => has.some(h => tagKey(h) === tagKey(t)))) return false; }
    return true;
  }
  const or = l => l.length < 3 ? l.join(' or ') : l.slice(0, -1).join(', ') + ' or ' + l[l.length - 1], and = l => l.length < 3 ? l.join(' and ') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
  // 'red Ninja attack named Moth Dive with 6 or more {p}'
  function noun(f, base, plural) {
    f = f || {}; const w = { weapon: 'weapon attack', attack: 'attack action', action: 'non-attack action', attackreaction: 'attack reaction', defensereaction: 'defense reaction', instant: 'instant', aura: 'aura', item: 'item' }[f.kind || (f.tags && (f.tags[WEAPON.id] || f.tags[HANDS.id]) && base === 'attack' ? 'weapon' : '')] || base;
    const at = (lo, hi, u) => lo != null && hi != null ? `${lo} to ${hi} ${u}` : lo != null ? `${lo} or more ${u}` : `${hi} or less ${u}`, by = [];
    if (f.names) by.push('named ' + or(f.names)); if (f.minPower != null || f.maxPower != null) by.push('with ' + at(f.minPower, f.maxPower, '{p}')); if (f.minCost != null || f.maxCost != null) by.push('that costs ' + at(f.minCost, f.maxCost, '{r}'));
    return [f.colors && or(f.colors.map(k => COLORS[k])), ...Object.values(f.tags || {}).map(or), w + (plural ? 's' : ''), ...by].filter(Boolean).join(' ');
  }
  const a = t => (/^[aeiou]/i.test(t) ? 'an ' : 'a ') + t, some = (n, f, base) => n === 1 ? a(noun(f, base)) : `${n} ${noun(f, base, true)}`;

  // ---- only if ----
  // f: the fields it takes. n: a number, cards: a card filter, from: a menu of its own.
  const FROM = { hand: 'A card from hand', gear: 'Equipment', none: 'Nothing' };
  // how and who: counting the cards that defend.
  const HOW = { min: 'At least', eq: 'Exactly', max: 'At most' }, WHO = { cards: 'Cards, not equipment', hand: 'Only cards from hand', gear: 'Only equipment', any: 'Cards and equipment' };
  const FACE = { down: 'Face down', up: 'Face up', any: 'Either way up' }; // cards in the arsenal
  const EARLY = ['always', 'attack', 'myattack', 'foeattack']; // blocks are not chosen yet at these times
  function defends(r) {
    const base = r.who === 'gear' ? 'equipment piece' : r.who === 'any' ? 'card or equipment piece' : 'card', from = r.who === 'hand' ? ' from hand' : '', one = r.how === 'min' && r.n === 1, name = p => noun(r.cards, base, p);
    return 'your opponent defends with ' + (one ? a(name()) : !r.n ? 'no ' + name(true) : `${{ min: `${r.n} or more`, eq: `exactly ${r.n}`, max: `${r.n} or fewer` }[r.how]} ${name(r.n !== 1 || r.how === 'max')}`) + from;
  }
  const HOLD = { me: 'My hand', foe: "My opponent's hand" }; // whose cards are counted. A card being played or blocking has left the hand
  const IF = {
    defended: { text: 'My opponent defends with...', f: ['how', 'n0', 'who', 'cards'], say: defends },
    prev: { text: 'My previous attack was...', f: ['cards'], say: r => `your previous attack on this chain was ${a(noun(r.cards, 'attack'))}`, combo: 1 },
    this: { text: 'The attack is...', f: ['cards'], say: r => { const f = r.cards || {}, k = Object.keys(f); if (!k.length || k.some(x => !/^m/.test(x))) return `the attack is ${a(noun(f, 'attack'))}`; const t = noun(f, 'attack').replace(/^attack /, ''); return 'the attack ' + t.replace(/^with /, 'has ').replace('that costs', /^with /.test(t) ? 'and costs' : 'costs'); } },
    attacked: { text: 'I attacked this turn with...', f: ['n', 'cards'], say: r => `you attacked with ${some(r.n, r.cards, 'attack').replace(/^(\d+) /, '$1 or more ')} this turn` },
    played: { text: 'I played this turn...', f: ['n', 'cards'], say: r => `you played ${some(r.n, r.cards, 'card').replace(/^(\d+) /, '$1 or more ')} this turn` },
    chain: { text: 'I attacked earlier on this chain, at least', f: ['n'], say: r => `you made ${r.n} or more attacks earlier on this chain` },
    hits: { text: 'I hit earlier on this chain, at least', f: ['n'], say: r => `${r.n} or more of your earlier attacks on this chain hit` },
    fromars: { text: 'This is played from arsenal', f: [], say: () => 'this is played from arsenal' },
    nth: { text: 'It is my attack number (this turn)', f: ['n'], say: r => `it is your ${['', 'first', 'second', 'third', 'fourth', 'fifth'][r.n] || r.n + 'th'} attack this turn` },
    surge: { text: 'Surge: it dealt more damage than', f: ['n'], say: r => `this deals more than ${r.n} damage` }, // what got through each time, so amp helps and prevention hurts
    dealt: { text: 'It dealt damage, at least', f: ['n'], say: r => `it dealt ${r.n} or more damage` },
    by: { old: 1, text: 'It is blocked by...', f: ['from'], say: r => r.from === 'none' ? 'nothing is blocking' : r.from === 'gear' ? 'equipment is blocking' : 'a card from hand is blocking' },
    pitched: { text: 'I pitched cards this turn, at least', f: ['n'], say: r => `you pitched ${r.n} or more cards this turn` },
    inpitch: { text: 'Cards in my pitch zone now, at least', f: ['n', 'cards'], say: r => `there ${r.n === 1 ? 'is' : 'are'} ${some(r.n, r.cards, 'card').replace(/^(\d+) /, '$1 or more ').replace(/that costs (.+?) \{r\}/, 'with cost $1')} in your pitch zone` },
    arcme: { text: 'I was dealt arcane damage this turn, at least', f: ['n'], say: r => `you've been dealt ${r.n > 1 ? `${r.n} or more ` : ''}arcane damage this turn` },
    arcfoe: { text: 'My opponent was dealt arcane damage this turn, at least', f: ['n'], say: r => `your opponent has been dealt ${r.n > 1 ? `${r.n} or more ` : ''}arcane damage this turn` },
    foeturn: { text: "It is my opponent's turn", f: [], say: () => "it is an opponent's turn" },
    behind: { text: 'I have less life than my opponent', f: [], say: () => 'you have less {l} than your opponent' },
    life: { text: 'My life is this or lower', f: ['n'], say: r => `you have ${r.n} or less {l}` },
    empty: { text: 'My hand is empty', f: [], say: () => 'your hand is empty' },
    inhand: { text: 'Cards in hand...', f: ['hold', 'how', 'n0'], say: r => { const me = r.hold !== 'foe', n = +r.n || 0, how = r.how || 'min', c = n === 1 ? 'card' : 'cards'; return how !== 'min' && !n ? `${me ? 'your' : "your opponent's"} hand is empty` : `${me ? 'you have' : 'your opponent has'} ${how === 'eq' ? `exactly ${n} ${c}` : how === 'max' ? `${n} or fewer cards` : `${n} or more cards`} in hand`; } },
    hand: { old: 1, text: 'Cards in my hand, at least', f: ['n'], say: r => `you have ${r.n} or more cards in hand` },
    few: { old: 1, text: 'Cards in my hand, at most', f: ['n0'], say: r => r.n ? `you have ${r.n} or fewer cards in hand` : 'your hand is empty' },
    grave: { text: 'Cards in my graveyard, at least', f: ['n', 'cards'], say: r => `you have ${r.n} or more ${noun(r.cards, 'card', true)} in your graveyard` },
    arsenal: { text: 'I have a card in my arsenal that is...', f: ['face', 'cards'], say: r => `you have ${a(({ down: 'face-down ', up: 'face-up ' }[r.face] || '') + noun(r.cards, 'card'))} in your arsenal` },
    banished: { text: 'My banished cards, at least', f: ['n'], say: r => `you have ${r.n} or more banished cards` }
  };

  // ---- cost ----
  const COST = {
    resource: { text: 'Pay resources', f: ['n'], say: r => `pay ${r.n} {r}` },
    discard: { text: 'Discard cards', f: ['n', 'cards'], say: r => `discard ${some(r.n, r.cards, 'card')}` },
    reveal: { text: 'Reveal cards from my hand', f: ['n', 'cards'], say: r => `reveal ${some(r.n, r.cards, 'card')} from your hand` }, // they stay in hand
    life: { text: 'Lose life', f: ['n'], say: r => `lose ${r.n} {l}` },
    banish: { text: 'Banish cards from my graveyard', f: ['n', 'cards'], say: r => `banish ${some(r.n, r.cards, 'card')} from your graveyard` },
    energy: { text: 'Remove energy counters from this', f: ['n', 'amt'], say: r => `remove ${r.amt === 'x' ? 'X energy counters' : r.n === 1 ? 'an energy counter' : r.n + ' energy counters'} from this` },
    destroy: { text: 'Destroy this', f: [], say: () => 'destroy this' },
    tap: { text: 'Tap this', f: [], say: () => '{t}' },
    taphero: { text: 'Tap my hero', f: [], say: () => '{t} your hero' }, // not while it is already tapped
    ap: { text: 'Spend my action point', f: [], say: () => 'spend an action point' }
  };
  // An ability is used at instant speed, or at action speed when it spends an action point.
  const SPEED = { instant: 'Instant speed', action: 'Action speed' }, speed = r => r.cost.some(c => c.pay === 'ap') ? 'action' : 'instant';
  const costs = (when, type) => Object.keys(COST).filter(k => when === 'toPlay' || when === 'toss' ? ['resource', 'discard', 'reveal', 'life', 'banish', 'taphero'].includes(k) : when === 'use' ? type !== 'hero' || (k !== 'destroy' && k !== 'taphero')   : k !== 'energy' && k !== 'ap' && k !== 'tap' && (k !== 'destroy' || when !== 'grave' && when !== 'leave' && ( ARMOR.includes(type) || type === 'token' || type === 'weapon' || type === 'keyword')));

  // ---- do this ----
  // may: what the player can do with each card they look at.
  const MAY = { none: 'Nothing, just look', bottom: 'I may put it on the bottom', banish: 'I may banish it', any: 'I may banish it or put it on the bottom' };
  // Clash: both players reveal their top card and the higher power wins. prize: who can win the effects in gives. They are played by whoever won, so "you" in them is the winner.
  const PRIZE = { any: 'Whoever wins', me: 'Only me, if I win', foe: 'Only my opponent, if they win', loser: 'Whoever loses' };
  // "Put a counter on my own piece, or else": spoken to the player who does it, or about them (they).
  const wearOwn = (r, they) => { const S = they ? 's' : '', w = they ? 'they' : 'you', h = w + ' have equipped'; return `put${S} ${r.n === 1 ? 'a' : r.n} -1{d} counter${r.n === 1 ? '' : 's'} on ${r.piece === 'all' ? `each equipment ${they ? 'they' : 'you'} control` : `${r.piece === 'offhand' || r.piece === 'arms' ? 'an' : 'a'} ${r.piece === 'offhand' ? 'off-hand' : r.piece + ' equipment'} ${h}`}${r.miss ? `. If ${w} don't, ${w} lose ${r.miss} {l}` : ''}`; };
  const isClash = r => flat([...(r.do || []), ...(r.else || [])]).some(x => x.do === 'clash');
  // aim: what an effect may target. For now both mean the opposing hero. Once allies exist, 'any' can be pointed at them too.
  const AIM = { hero: 'A hero', any: 'Any target (a hero or an ally)' };
  // Energy counters stay on the hero or piece they are put on. amt: how many. looked: as many as the opt that set it off looked at.
  // x: the player picks the number, and a card with that much arcane damage. arc: whether the banished card has to match it.
  const AMT = { counter: { n: 'A set number', looked: 'As many as the cards I looked at' }, energy: { n: 'A set number', x: 'X, which I choose each time' }, opt: { n: 'A set number', dealt: 'X, the damage this dealt' } };
  // dealt: when a card can know what damage it did. While it is being played it counts all it has dealt so far, on a hit it is that hit's damage.
  const DEALT = ['play', 'use', 'toss', 'zapped', 'hit', 'hithero'];
  const known = (l, ok) => l.forEach(x => { if (x.do === 'opt' && x.amt && (x.amt !== 'dealt' || !ok)) delete x.amt; if (x.gives) known(x.gives, x.do === 'onhit' || (x.do === 'clash' && ok)); if (x.options) x.options.forEach(o => known(o.do, ok)); });
  const ARC = { x: 'It deals arcane damage equal to X', dealt: 'It costs no more than the damage this dealt', any: 'Any card that fits' }, LANDED = ['zapped', 'hit', 'hithero']; // LANDED: times when the damage is known, for 'dealt'
  // The amounts of arcane damage a card's effects deal, each counted on its own: when it is played, and what it can add afterwards.
  // What it deals instead ('alt') is not another amount: the card says one number until then.
  const arcanes = c => c._arc || (c._arc = [...new Set(c.rules.flatMap(r => flat([...r.do, ...r.else])).filter(x => x.do === 'arcane').map(x => x.n))].sort((a, b) => a - b));
  // Does the card deal arcane damage in any way, on its own or by an on-hit it gives?
  const every = r => [...(r.do || []), ...(r.else || []), ...((r.alt || {}).do || [])]; // all a rule might do, whichever way it goes
  const deals = c => c._deals ?? (c._deals = c.rules.some(r => flat(every(r)).some(x => x.do === 'arcane')));
  // Tapping the hero for an effect makes the hero the one who deals its damage.
  const byHero = r => (r.cost || []).some(c => c.pay === 'taphero');
  // The arcane damage of a list of rules in order. amp goes to the first of it only, plus to every instance the card itself deals.
  const arcSum = (rs, amp = 0, plus = 0) => { let d = 0; for (const r of rs) for (const x of r.do) if (x.do === 'amp') amp += x.n; else if (x.do === 'arcane') { d += x.n + (byHero(r) ? 0 : plus) + amp; amp = 0; } return d; };
  // spot: where the opponent's card is taken from.
  const PLAYED = ['play', 'zapped', 'attack', 'declared', 'hit', 'hithero', 'blocked', 'always', 'block', 'flash', 'target']; // times when a card can know where it was played from
  const SPOT = { hand: 'Their hand, they choose', arsenal: 'Their arsenal', deck: 'The top of their deck' };
  // piece: which of the opponent's equipment gets the counters.
  const PIECE = { pick: 'One piece, I choose', offhand: 'Their off-hand', head: 'Their head piece', chest: 'Their chest piece', arms: 'Their arms piece', legs: 'Their legs piece', all: 'Every piece' };
  // until: how long cards stay forbidden.
  const UNTIL = { next: 'Until the end of their next turn', turn: 'This turn only' };
  const barText = f => `your opponent can't play ${noun(f, 'card', true).replace('that costs', 'that cost')}`;
  // gets: who controls a new token. Mine unless it says otherwise.
  const GETS = { me: 'Me', foe: 'My opponent' };
  // to: which attack an attack effect is for.
  // target: any attack on the combat chain, the one attacking now or one on an earlier link. The player picks it as the card or ability is played.
  const TO = { this: 'This attack', target: 'Target attack on the combat chain, I pick it', next: 'My next attack this turn', all: 'All my attacks this turn', foefirst: "My opponent's first attack next turn", foe: "All my opponent's attacks next turn", foeeach: "My opponent's first attack each turn" };
  const whose = (r, it, verb) => r.to === 'target' ? `target ${noun(r.cards, 'attack')} ${verb}` : r.to === 'next' ? `your next ${noun(r.cards, 'attack')} this turn ${verb}` : r.to === 'all' ? `your ${noun(r.cards, 'attack', true)} ${verb.replace(/^gets/, 'get').replace(/^gains/, 'gain').replace(/^costs/, 'cost').replace(/^loses/, 'lose')} this turn` : r.to === 'foe' ? `your opponent's ${noun(r.cards, 'attack', true)} ${verb.replace(/^gets/, 'get').replace(/^costs/, 'cost').replace(/^loses/, 'lose')} on their next turn` : r.to === 'foefirst' || r.to === 'foeeach' ? `your opponent's first ${noun(r.cards, 'attack')} ${r.to === 'foeeach' ? 'each' : 'on their next'} turn ${verb}` : `${it} ${verb}`;
  // An action is anything done at action speed: an attack action, a weapon swing, a non-attack action or an ability. Abilities at instant speed can be picked too, but are no actions.
  const ACTS = { attack: 'Attack actions', weapon: 'Weapon swings', action: 'Non-attack actions', use: 'Equipment and other abilities, action speed', quick: 'Equipment and other abilities, instant speed' };
  const ACTIONS = ['attack', 'weapon', 'action', 'use'];
  const actKind = (c, use) => use ? speed(use) === 'action' ? 'use' : 'quick' : c.type;
  function actNoun(acts, plural) {
    const s = plural ? 's' : '', all = ACTIONS.every(k => acts.includes(k)), t = { attack: 'attack action' + s, weapon: 'weapon attack' + s, action: 'non-attack action' + s, use: `action-speed abilit${plural ? 'ies' : 'y'}`, quick: `instant-speed abilit${plural ? 'ies' : 'y'}` };
    return (plural ? and : or)([...(all ? ['action' + s] : ACTIONS.filter(k => acts.includes(k)).map(k => t[k])), ...(acts.includes('quick') ? [t.quick] : [])]);
  }
  const sg = n => (n < 0 ? '-' : '+') + Math.abs(n), kw = t => ({ text: `Gain ${t}`, f: ['to', 'cards'], to: ['this', 'target', 'next', 'all'], group: 'Attacks', say: (r, it) => whose(r, it, 'gains ' + t.toLowerCase()) });
  // gives: the effects an attack gains for when it hits. hits: which hits count.
  const HITS = { hit: 'It hits a hero or an ally', hithero: 'It hits a hero' }, hitText = r => `"when this hits${r.hits === 'hithero' ? ' a hero' : ''}, ${phrase(r.gives, 'this')}"`;
  // Turning up a card: what it gets when it fits the filter. These are kept for that one card.
  const FLIPS = ['power', 'goagain', 'dominate', 'overpower', 'cheaper'];
  function flipText(r) {
    const base = 'turn a face-down card in your arsenal face-up'; if (!r.gives.length) return base;
    const f = r.cards, only = f && Object.keys(f).length === 1 && f.tags && Object.keys(f.tags).join() === 'keywords', cond = !f ? '' : only ? `If it has ${or(f.tags.keywords.map(k => k.toLowerCase()))}, ` : `If it is ${a(noun(f, 'card'))}, `;
    const got = r.gives.filter(g => g.do !== 'cheaper').map(g => g.do === 'power' ? `${sg(g.n)}{p}` : { goagain: 'go again', dominate: 'dominate', overpower: 'overpower' }[g.do]), less = r.gives.filter(g => g.do === 'cheaper').map(g => `costs ${g.n} {r} less`);
    return `${base}. ${cond ? cond + 'it' : 'It'} ${and([...(got.length ? ['gets ' + and(got)] : []), ...less])} this turn`;
  }
  // Keywords an effect can take off an attack. Besides these, any keyword of the player's own that has rules.
  const LOSE = { goagain: 'Go again', dominate: 'Dominate', overpower: 'Overpower', phantasm: 'Phantasm', combo: 'Combo', crush: 'Crush' };
  const losable = () => ({ ...LOSE, ...Object.fromEntries(Object.entries((G.Cards || {}).KEYWORDS || {}).filter(([k, d]) => d.rules.length && !LOSE[k]).map(([k, d]) => [k, d.name])) });
  const kwName = k => losable()[k] || cap(String(k || 'goagain').replace(/-/g, ' '));
  // A rule an attack no longer has, because the keyword it belongs to was taken off. of: the player's keyword the rule came from.
  const isLost = (l, u, r) => !!l && !!l.no && l.u === u && (l.no.includes(r.of) || (l.no.includes('combo') && isCombo(r)) || (l.no.includes('crush') && isCrush(r)));
  const DO = {
    power: { text: 'Change attack power', f: ['sn', 'to', 'cards'], to: ['this', 'target', 'next', 'all', 'foefirst', 'foe', 'foeeach'], group: 'Attacks', say: (r, it) => whose(r, it, `gets ${sg(r.n)}{p}`) },
    goagain: kw('Go again'), dominate: kw('Dominate'), overpower: kw('Overpower'),
    lose: { text: 'Take away a keyword', f: ['kw', 'to', 'cards'], to: ['this', 'target', 'next', 'all', 'foefirst', 'foe', 'foeeach'], group: 'Attacks', say: (r, it) => whose(r, it, `loses and can't gain ${kwName(r.kw).toLowerCase()}`) },
    onhit: { text: 'Gain an on-hit effect', f: ['to', 'cards', 'hits', 'gives'], to: ['this', 'target', 'next', 'all'], group: 'Attacks', say: (r, it) => whose(r, it, 'gains ' + hitText(r)) },
    cheaper: { text: 'Make attacks cost less', f: ['n', 'to', 'cards'], to: ['next', 'all'], group: 'Attacks', say: r => whose(r, '', `costs ${r.n} {r} less`) },
    dearer: { text: "Make opponent's attacks cost more", f: ['n', 'to', 'cards'], to: ['foefirst', 'foe', 'foeeach'], group: 'Attacks', say: r => whose(r, '', `costs ${r.n} {r} more`) },
    tax: { text: "Make opponent's actions cost more", f: ['n', 'to', 'acts'], to: ['foefirst', 'foe', 'foeeach'], group: 'Attacks', say: r => r.to === 'foe' ? `your opponent's ${actNoun(r.acts, true)} cost ${r.n} {r} more on their next turn` : `your opponent's first ${actNoun(r.acts)} ${r.to === 'foeeach' ? 'each' : 'on their next'} turn costs ${r.n} {r} more` },
    nogain: { text: "Opponent's attacks can't gain power", f: [], group: 'Attacks', say: () => "your opponent's attacks can't gain {p} during their next action phase" },
    defense: { text: 'Change how much this defends for', f: ['sn'], only: ['block', 'always'], group: 'Attacks', say: r => `this gets ${sg(r.n)}{d}` },
    intimidate: { text: 'Intimidate', f: ['n'], group: 'Attacks', say: r => 'intimidate' + (r.n > 1 ? ` ${r.n} times` : '') },
    gone: { text: 'Destroy this', f: [], only: [...TABLE, 'use'], group: 'This card', say: () => 'destroy this' },
    draw: { text: 'Draw cards', f: ['n'], group: 'Cards', say: r => `draw ${r.n === 1 ? 'a card' : many(r.n, 'card')}` },
    foediscard: { text: 'Opponent discards', f: ['n'], group: 'Cards', say: r => `your opponent discards ${r.n === 1 ? 'a card' : many(r.n, 'card')}` },
    topdeck: { text: 'Opponent puts cards from hand on top of their deck', f: ['n'], group: 'Cards', say: r => `your opponent puts ${r.n === 1 ? 'a card' : many(r.n, 'card')} from their hand on top of their deck` },
    tobottom: { text: "Put opponent's cards on the bottom of their deck", f: ['spot', 'n'], group: 'Cards', say: r => { const c = r.n === 1 ? 'a card' : many(r.n, 'card'); return r.spot === 'arsenal' ? "put the card in your opponent's arsenal on the bottom of their deck" : r.spot === 'deck' ? `put the top ${r.n === 1 ? 'card' : r.n + ' cards'} of your opponent's deck on the bottom` : `your opponent puts ${c} from their hand on the bottom of their deck`; } },
    discard: { text: 'I discard', f: ['n'], group: 'Cards', say: r => `discard ${r.n === 1 ? 'a card' : many(r.n, 'card')}` },
    recover: { text: 'Take a card back from my graveyard', f: ['n', 'cards'], group: 'Cards', say: r => `put ${some(r.n, r.cards, 'card')} from your graveyard into your hand` },
    cast: { text: 'Banish a card from my hand, I may play it as an instant', f: ['arc', 'cards'], only: ['use', ...LANDED], group: 'Cards', say: r => { const t = noun(r.cards, 'card'); return `${r.may ? 'you may ' : ''}banish ${a(/card$/.test(t) || (r.cards && r.cards.names) ? t : t.replace(/^(.*?(?:action|reaction|instant|aura|item))/, '$1 card'))} from your hand${r.arc === 'x' ? ' with an effect that deals arcane damage equal to X' : r.arc === 'dealt' ? ' with {r} cost less than or equal to the damage dealt' : ''}. You may play it this turn as though it were an instant`; } },
    counter: { text: 'Put energy counters on this', f: ['amt', 'n'], only: [...TABLE, 'use'], group: 'This card', say: r => r.amt === 'looked' ? 'put energy counters on this equal to the number of cards looked at this way' : `put ${r.n === 1 ? 'an energy counter' : r.n + ' energy counters'} on this` },
    opt: { text: 'Opt (look at my top cards)', f: ['amt', 'n'], group: 'Cards', say: r => r.amt === 'dealt' ? 'opt X, where X is the damage dealt by this' : `opt ${r.n}` },
    look: { text: 'Look at my top cards', f: ['n', 'may'], group: 'Cards', say: r => { const it = r.n === 1 ? 'it' : 'any of them'; return `look at the top ${r.n === 1 ? 'card' : r.n + ' cards'} of your deck` + { none: '', bottom: `, then you may put ${it} on the bottom`, banish: `, then you may banish ${it}`, any: `, then you may banish ${it} or put ${it} on the bottom` }[r.may]; } },
    banishtop: { text: 'Banish my top cards', f: ['n'], group: 'Cards', say: r => `banish the top ${r.n === 1 ? 'card' : r.n + ' cards'} of your deck` },
    bottom: { text: 'Put my top cards on the bottom', f: ['n'], group: 'Cards', say: r => `put the top ${r.n === 1 ? 'card' : r.n + ' cards'} of your deck on the bottom` },
    dig: { text: 'Banish my top cards, may play them', f: ['n'], group: 'Cards', say: r => `banish the top ${r.n === 1 ? 'card' : r.n + ' cards'} of your deck, and you may play ${r.n === 1 ? 'it' : 'them'} this turn` },
    mill: { text: "Banish from opponent's deck", f: ['n'], group: 'Cards', say: r => `banish the top ${r.n === 1 ? 'card' : r.n + ' cards'} of your opponent's deck` },
    forbid: { text: "Opponent can't play certain cards", f: ['cards', 'until'], group: 'Cards', say: r => `${barText(r.cards)} ${r.until === 'turn' ? 'this turn' : 'until the end of their next turn'}` },
    slow: { text: 'Opponent draws fewer next turn', f: ['n'], group: 'Cards', say: r => `your opponent draws ${r.n} fewer at the end of their next turn` },
    silence: { text: 'Opponent\'s hero loses its abilities', f: [], group: 'Opponent\'s hero', say: () => "your opponent's hero loses all hero card abilities until the end of their next turn" },
    flip: { text: 'Turn my arsenal card face-up', f: ['cards', 'gives'], only: Object.keys(WHEN).filter(w => !['hurt', 'toPlay', 'target'].includes(w)), group: 'Cards', say: flipText },
    wear: { text: "Put -1 counters on opponent's equipment", f: ['piece', 'n'], group: "Opponent's equipment", say: r => `put ${r.n === 1 ? 'a' : r.n} -1{d} counter${r.n === 1 ? '' : 's'} on ${r.piece === 'all' ? 'each equipment' : r.piece === 'pick' ? 'an equipment' : `the ${r.piece === 'offhand' ? 'off-hand' : r.piece} equipment`} your opponent controls` },
    wearown: { text: 'Put -1 counters on my own equipment', f: ['piece', 'n', 'miss'], group: 'My equipment', say: r => wearOwn(r) },
    breakarsenal: { text: "Destroy opponent's arsenal", f: [], group: 'Cards', say: () => "destroy your opponent's arsenal" },
    create: { text: 'Create a token', f: ['token', 'gets', 'n'], group: 'Tokens', say: r => `${r.gets === 'foe' ? 'your opponent creates' : 'create'} ${r.n === 1 ? 'a' : r.n} ${tokenName(r.token)} token${r.n === 1 ? '' : 's'}` },
    notoken: { text: "Opponent can't create tokens next turn", f: [], group: 'Tokens', say: () => "your opponent can't create tokens during their next turn" },
    breaktoken: { text: "Destroy opponent's token", f: ['token', 'n'], group: 'Tokens', say: r => `destroy ${r.n === 1 ? a(tokenName(r.token)) + ' token' : `up to ${r.n} ${tokenName(r.token)} tokens`} your opponent controls` },
    damage: { text: 'Deal damage', f: ['n'], group: 'Life and resources', say: r => `deal ${r.n} damage` },
    arcane: { text: 'Deal arcane damage', f: ['n', 'aim'], group: 'Life and resources', say: r => `deal ${r.n} arcane damage to ${r.aim === 'any' ? 'any target' : 'target hero'}` }, // an effect, not an attack: it is never blocked and is never a hit
    amp: { text: 'Amp (my next arcane damage is higher)', f: ['n'], group: 'Life and resources', say: r => `amp ${r.n}` }, // for the very next arcane damage I deal, whatever it comes from
    infuse: { text: 'My next card with arcane damage deals more', f: ['n', 'cards'], group: 'Life and resources', say: r => `the next ${noun(r.cards, 'card')} you play this turn with an arcane damage effect, instead deals that much arcane damage plus ${r.n}` }, // for the whole card: every arcane damage it deals
    prevent: { text: 'Prevent damage to me', f: ['n'], group: 'Life and resources', say: r => `prevent the next ${r.n} damage to you this turn` },
    life: { text: 'Gain life', f: ['n'], group: 'Life and resources', say: r => `gain ${r.n} {l}` },
    loselife: { text: 'Lose life', f: ['n'], group: 'Life and resources', say: r => `lose ${r.n} {l}` },
    resource: { text: 'Gain resources', f: ['n'], group: 'Life and resources', say: r => `gain ${r.n} {r}` },
    // options: [{ do: [effect], cards }]. cards is what the option can target, when it can only be picked for certain attacks. The player picks one when it happens. A choice cannot hold another choice.
    choose: { text: 'Choose 1 of several options', f: ['options'], only: Object.keys(WHEN).filter(w => !['hurt', 'toPlay', 'target'].includes(w)), group: 'Choose 1', say: (r, it) => 'choose 1: ' + r.options.map(o => option(o, it)).join('; or ') },
    clash: { text: 'Clash', f: ['prize', 'gives'], only: Object.keys(WHEN).filter(w => !['hurt', 'toPlay', 'target'].includes(w)), group: 'Clash', say: (r, it) => r.prize === 'loser' ? `clash with the other hero. If there is a winner, the other hero ${r.gives.length === 1 && r.gives[0].do === 'wearown' ? wearOwn(r.gives[0], 1) : 'does this: ' + phrase(r.gives, it)}` : `clash, and ${{ me: 'if you win,', foe: 'if your opponent wins, they do this:' }[r.prize] || 'the winner does this:'} ${phrase(r.gives, it)}` },
    ap: { text: 'Gain action points', f: ['n'], group: 'Life and resources', say: r => `gain ${many(r.n, 'action point')}` }
  };
  // One option in words: 'target Dagger attack gets +3{p}'.
  const option = (o, it) => { if (!o.cards) return phrase(o.do, it); const at = 'target ' + noun(o.cards, 'attack'), t = phrase(o.do, at); return t.includes(at) ? t : `${at}: ${t}`; };
  const tokenName = k => { const c = G.Cards && G.Cards.CUSTOM[k], b = G.Cards && G.Cards.TOKENS[k]; return c ? c.name : b ? b.name : String(k).split('-').map(cap).join(' '); };

  // Every effect in a list, with the ones inside a choice or an on-hit an attack gains.
  const flat = l => (Array.isArray(l) ? l : []).flatMap(x => x && x.do === 'choose' ? [x, ...(Array.isArray(x.options) ? x.options : []).flatMap(o => flat(o && o.do))] : x && (x.do === 'onhit' || x.do === 'clash') ? [x, ...flat(x.gives)] : [x]);
  const free = (l, ...ban) => l.filter(e => !flat([e]).some(x => ban.includes(x.do))); // neither may hold another of its own kind

  // ---- making loose data safe ----
  const int = (v, lo, hi, d) => { v = parseInt(v, 10); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); };
  function cleanCards(f) {
    if (!f || typeof f !== 'object') return null; const o = {}, l = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
    const names = l(f.names).map(n => String(n).trim().slice(0, 60)).filter(slug).slice(0, 8); if (names.length) o.names = names;
    const colors = [1, 2, 3].filter(k => l(f.colors).map(Number).includes(k)); if (colors.length && colors.length < 3) o.colors = colors;
    if (KINDS[f.kind]) o.kind = f.kind; for (const k of ['minPower', 'maxPower', 'minCost', 'maxCost']) if (f[k] != null && f[k] !== '') { const n = int(f[k], 0, BIG, null); if (n !== null) o[k] = n; }
    const t = {}; for (const m of Object.keys(f.tags || {}).slice(0, 12)) { const x = l(f.tags[m]).map(String).slice(0, 40); if (x.length) t[m] = x; } if (Object.keys(t).length) o.tags = t;
    return Object.keys(o).length ? o : null;
  }
  // X stands for the number a card gives its keyword, as in Ward 3.
  const amount = (v, lo, hi) => String(v).trim().toUpperCase() === 'X' ? 'X' : int(v, lo, hi, 1);
  function part(TABLE, key, x) {
    if (!x || !TABLE[x[key]]) return null; const d = TABLE[x[key]], o = { [key]: x[key] };
    for (const f of d.f) {
      if (f === 'n') o.n = amount(x.n, 1, 20); if (f === 'n0') o.n = amount(x.n, 0, 20); if (f === 'sn') { o.n = String(x.n).toUpperCase() === '-X' ? '-X' : amount(x.n, -20, 20) || 1; }
      if (f === 'cards') { const c = cleanCards(x.cards); if (c) o.cards = c; } if (f === 'acts') { const l = Object.keys(ACTS).filter(k => Array.isArray(x.acts) && x.acts.includes(k)); o.acts = l.length ? l : ACTIONS.slice(); } if (f === 'face') o.face = FACE[x.face] ? x.face : 'down'; if (f === 'how') o.how = HOW[x.how] ? x.how : 'min'; if (f === 'hold') o.hold = x.hold === 'foe' ? 'foe' : 'me'; if (f === 'kw') o.kw = slug(x.kw || 'goagain'); if (f === 'who') o.who = WHO[x.who] ? x.who : 'cards'; if (f === 'from') o.from = FROM[x.from] ? x.from : 'hand'; if (f === 'may') o.may = MAY[x.may] ? x.may : 'none';
      if (f === 'to') { o.to = d.to.includes(x.to) ? x.to : d.to[0]; if (o.to === 'this') delete o.cards; } if (f === 'token') { o.token = slug(x.token || ''); if (!o.token) return null; } if (f === 'until') o.until = UNTIL[x.until] ? x.until : 'next'; if (f === 'piece') { o.piece = PIECE[x.piece] ? x.piece : 'pick'; if (o.piece === 'pick' && x.do === 'wearown') o.piece = 'offhand'; } if (f === 'miss') o.miss = int(x.miss, 0, 20, 0); if (f === 'spot') o.spot = SPOT[x.spot] ? x.spot : 'hand'; if (f === 'amt') o.amt = AMT[x[key]][x.amt] ? x.amt : 'n'; if (f === 'arc') o.arc = ARC[x.arc] ? x.arc : 'any'; if (f === 'aim') o.aim = AIM[x.aim] ? x.aim : 'hero'; if (f === 'gets' && x.gets === 'foe') o.gets = 'foe'; if (f === 'prize') o.prize = PRIZE[x.prize] ? x.prize : 'any';
      if (f === 'hits') o.hits = HITS[x.hits] ? x.hits : 'hit'; if (f === 'gives' && x.do === 'flip') { o.gives = parts(DO, 'do', x.gives, 4).filter(g => FLIPS.includes(g.do)).map(({ to, cards, ...g }) => g); if (!o.gives.length) delete o.cards; } else if (f === 'gives') { o.gives = free(parts(DO, 'do', x.gives, 4), 'cast', 'counter', 'onhit', 'clash', ...(x.do !== 'clash' ? ['defense'] : o.prize === 'me' ? ['choose'] : ['choose', 'defense'])); if (x.do === 'clash' && o.prize !== 'me') for (const g of o.gives) if (g.to === 'this') g.to = 'next'; /* the opponent has no "this" */ if (!o.gives.length) return null; }
      if (f === 'options') { o.options = (Array.isArray(x.options) ? x.options : []).slice(0, 6).map(p => { const cards = cleanCards(p && p.cards), l = free(parts(DO, 'do', p && p.do, 4), 'choose', 'cast'); return cards ? { do: l, cards } : { do: l }; }).filter(p => p.do.length); if (!o.options.length) return null; }
    }
    if (o.do === 'forbid' && !o.cards) return null; // it has to say which cards
    if (o.how === 'min' && o.n === 0) o.n = 1; if (o.to === 'this') delete o.cards; if (key === 'is' && x.not) o.not = true;
    return o;
  }
  const parts = (T, k, l, max) => (Array.isArray(l) ? l : []).map(x => part(T, k, x)).filter(Boolean).slice(0, max);
  // What can be so all the time: this card's own power, and its own defense while it defends.
  const standing = l => l.filter(x => ['power', 'defense'].includes(x.do)).map(x => x.do === 'power' ? { do: 'power', n: x.n, to: 'this' } : { do: 'defense', n: x.n });
  function cleanRule(r) {
    if (!r || !WHEN[r.when]) return null;
    const o = { when: r.when, if: parts(IF, 'is', r.if, 6), cost: parts(COST, 'pay', r.cost, 4), do: parts(DO, 'do', r.do, 8), else: parts(DO, 'do', r.else, 8) };
    if (o.when === 'flash') { o.cost = []; o.do = []; o.else = []; return o; }
    if (o.when === 'target') { o.cost = []; o.do = []; o.else = []; return o.if.length ? o : null; }
    if (o.when === 'always') { o.cost = []; o.else = []; o.do = standing(o.do); }
    if (o.when === 'hurt') o.do = o.do.filter(x => x.do !== 'choose'); // damage does not wait for a choice
    if (o.when === 'toPlay') { o.do = []; o.if = []; } if (!o.cost.length || o.when === 'toPlay' || o.when === 'use' || o.when === 'toss') o.else = [];
    // X needs both sides: the counters that are removed, and the card it has to match.
    // alt: what happens instead of 'do' when its own conditions are so.
    if (r.alt && o.do.length && o.when !== 'toPlay') { const a = { if: parts(IF, 'is', r.alt.if, 6), do: free(parts(DO, 'do', r.alt.do, 8), 'cast') }; if (o.when === 'always') a.do = standing(a.do); if (o.when === 'hurt') a.do = a.do.filter(x => x.do !== 'choose'); known(a.do, DEALT.includes(o.when)); if (o.when !== 'opted') for (const x of flat(a.do)) if (x.do === 'counter') x.amt = 'n'; if (a.if.length && a.do.length) o.alt = a; }
    known(o.do, DEALT.includes(o.when)); known(o.else, DEALT.includes(o.when));
    if (o.when !== 'opted') for (const x of flat([...o.do, ...o.else])) if (x.do === 'counter') x.amt = 'n';
    if (!(o.cost.some(c => c.amt === 'x') && o.do.some(x => x.arc === 'x'))) { for (const c of o.cost) if (c.amt) c.amt = 'n'; for (const x of o.do) if (x.arc === 'x') x.arc = 'any'; }
    if (!LANDED.includes(o.when)) { for (const x of o.do) if (x.arc === 'dealt') x.arc = 'any'; } else o.else = free(o.else, 'cast');
    if (typeof r.of === 'string') o.of = r.of.slice(0, 40); // which of the player's keywords it came from
    if (r.again && o.when === 'use' && speed(o) === 'action') o.again = true; // go again: using it gives the action point back
    return (o.when === 'toPlay' ? o.cost.length : o.do.length || o.else.length) ? o : null;
  }
  const clean = l => (Array.isArray(l) ? l : []).map(cleanRule).filter(Boolean).slice(0, 12);
  // The short form that is saved: empty parts are left out.
  const slim = l => clean(l).map(r => Object.fromEntries(Object.entries(r).filter(([, v]) => !Array.isArray(v) || v.length)));
  // Moves rules to another kind of card: what an attack does when it attacks, an action does when it is played.
  const SAME = [['attack', 'play', 'myattack', 'use'], ['hit', 'myhit'], ['hithero', 'myhithero'], ['block', 'foeattack'], ['toPlay']];
  const adapt = (l, type) => l.map(r => { const w = whens(type).filter(x => x !== 'use' || type !== 'weapon'); if (type === 'keyword' || w.includes(r.when)) return r; const g = SAME.find(g => g.includes(r.when)), t = g && g.find(x => w.includes(x)); return t && !(r.when === 'use' && r.cost && r.cost.length) ? { ...r, when: t } : r; });
  // Puts a card's number into a keyword's rules.
  const fill = (rules, x) => JSON.parse(JSON.stringify(rules).replace(/"n":"(-?)X"/g, (_, m) => `"n":${m && x ? '-' : ''}${x}`));

  // ---- the sentence on the card ----
  // Several effects in one breath: 'this gets +1{p}, gains go again and you draw a card'.
  function phrase(l, it) {
    const subj = t => t.startsWith(it + ' ') ? it : /^your /.test(t) ? 'your' : ''; let was = '';
    return and(l.map((e, i) => { const w = DO[e.do].say(e, it), t = e.do === 'choose' && l.length > 1 ? w.replace(': ', ' (') + ')' : w, s = e.to === 'target' ? 'target ' + noun(e.cards, 'attack') : subj(t), out = !i ? t : s && s === was && (s === it || e.to === 'target') ? t.slice(s.length + 1) : !s && was ? 'you ' + t : t; was = s; return out; }));
  }
  const REACT = ['attackreaction', 'defensereaction', 'instant']; // played on an attack that is already there
  // Go again on a card that is no attack belongs to that card: when it is played, or when its arcane damage lands.
  const selfGo = (type, when) => when === 'zapped' ? type !== 'attack' && type !== 'weapon' : when === 'play' && type === 'action';
  const itOf = (r, type) => r.when === 'zapped' || (selfGo(type, r.when) && (l => l.length && l.every(x => x.do === 'goagain'))(flat([...r.do, ...(r.else || [])]).filter(x => x.to === 'this'))) ? 'this' : null;
  function describe(r, type) {
    // "When this defends a Guardian attack" says it in one go.
    if (r.when === 'block' && r.if.length === 1 && r.if[0].is === 'this' && !r.if[0].not && !r.alt) { const n = a(noun(r.if[0].cards, 'attack')); if (/ attack$/.test(n)) return describe({ ...r, if: [] }, type).replace('When this defends,', `When this defends ${n},`); }
    if (LANDED.includes(r.when) && r.do.some(x => x.do === 'cast' && !x.may)) r = { ...r, do: r.do.map(x => x.do === 'cast' ? { ...x, may: 1 } : x) };
    const on = type === 'attack' || type === 'weapon', it = itOf(r, type) || ((on || type === 'keyword') && ['always', 'attack', 'hit', 'hithero', 'blocked', 'declared'].includes(r.when) ? 'this' : 'the attack');
    const acts = l => { const t = phrase(l, it); return r.when === 'block' ? t.replace('clash with the other hero', 'clash with the attacking hero') : t; }, price = and(r.cost.filter(c => r.when !== 'use' || c.pay !== 'ap').map(c => COST[c.pay].say(c)));
    if (r.when === 'toPlay') return `As an additional cost to ${type === 'weapon' ? 'attack with' : 'play'} this, ${price}.`;
    const say = c => { const t = IF[c.is].say(c); return REACT.includes(type) ? t.replace(/^your previous attack on this chain was/, 'the attack before it on this chain was') : t; };
    if (r.when === 'target') {
      const at = not => r.if.filter(c => c.is === 'this' && !!c.not === not).map(c => a(noun(c.cards, 'attack'))), more = not => r.if.filter(c => c.is !== 'this' && !!c.not === not).map(say), only = at(false), never = at(true), pos = more(false), neg = more(true);
      return [only.length ? `This can only target ${only.join(' that is also ')}.` : '', never.length ? `This cannot target ${or(never)}.` : '', pos.length ? `Play this only if ${and(pos)}.` : '', neg.length ? `Do not play this if ${or(neg)}.` : ''].filter(Boolean).join(' ');
    }
    const given = l => { const p = l.filter(c => !c.not).map(say), n = l.filter(c => c.not).map(say); return [p.length ? 'if ' + p.join(' and ') : '', n.length ? 'unless ' + n.join(' or ') : ''].filter(Boolean).join(', '); };
    if (r.when === 'flash') { const c = given(r.if); return `${c ? cap(c) + ', you' : 'You'} may play this as though it were an instant.`; }
    if (r.alt) { const { alt, ...x } = r; return `${describe(x, type)} ${cap(given(alt.if))}, instead ${acts(alt.do)}.`; }
    const turn = r.when === 'use' ? r.if.filter(c => c.is === 'foeturn') : [], rest = r.if.filter(c => !turn.includes(c)); // whose turn an ability needs is a sentence of its own
    const pos = rest.filter(c => !c.not).map(say), neg = rest.filter(c => c.not).map(say);
    const cond = [pos.length ? (r.when === 'always' && rest.every(c => c.not || ['empty', 'inhand'].includes(c.is)) ? 'while ' : 'if ') + pos.join(' and ') : '', neg.length ? 'unless ' + neg.join(' or ') : ''].filter(Boolean).join(', '), lead = [isSurge(r) ? '' : WHEN[r.when].say, cond].filter(Boolean).join(', '), join = t => cap(lead ? lead + ', ' + t : t);
    if (r.when === 'use') { const once = r.cost.some(c => c.pay === 'destroy' || c.pay === 'tap') ? '' : 'once per turn '; return cap(once + speed(r)) + (price ? ' - ' + cap(price) : '') + `: ${cap(acts(r.do))}.` + (pos.length ? ` Use this only if ${and(pos)}.` : '') + (neg.length ? ` Do not use this if ${or(neg)}.` : '') + (turn.length ? ` Activate this only during ${turn[0].not ? 'your' : "an opponent's"} turn.` : '') + (r.again ? ' Go again.' : ''); }
    if (r.when === 'toss') return `Instant - ${cap([price, 'discard this'].filter(Boolean).join(', '))}: ${cap(acts(r.do))}.${pos.length || turn.length ? ` Use this only if ${and(turn.filter(c => !c.not).map(say).concat(pos))}.` : ''}${neg.length ? ` Do not use this if ${or(neg)}.` : ''}`;
    if (!r.cost.length) return join(acts(r.do)) + '.';
    if (!r.do.length) return join(`${acts(r.else)} unless you ${price}`) + '.';
    return join(`you may ${price}`) + `. If you do, ${acts(r.do)}.` + (r.else.length ? ` If you do not, ${acts(r.else)}.` : '');
  }
  const isCrush = r => ['hit', 'hithero'].includes(r.when) && r.if.some(c => c.is === 'dealt' && !c.not && c.n >= 4); // crush: something extra when it deals 4 or more
  const isSurge = r => r.when === 'zapped' && r.if.some(c => c.is === 'surge' && !c.not); // surge: something extra when a spell deals more than it says
  const isCombo = r => r.if.some(c => c.is === 'prev' && !c.not);
  const lead = (r, type) => isCombo(r) && r.when !== 'target' && !REACT.includes(type) ? 'Combo: ' : isCrush(r) && (type === 'attack' || type === 'weapon') ? 'Crush: ' : isSurge(r) ? 'Surge - ' : ''; // Combo is something an attack has
  const text = (rules, type) => rules.map(r => lead(r, type) + describe(r, type)).join(' ');

  // ---- examples to start from ----
  // for: the kinds of card each one suits.
  const ATK = ['attack', 'weapon'], EXAMPLES = [
    { name: 'Helps me every turn', text: 'While it is in the arena, my first attack each turn gets +1 power', for: ['aura', 'item'], rule: { when: 'start', do: [{ do: 'power', n: 1, to: 'next' }] } },
    { name: 'Leaves: my next attack gets power', text: 'When it leaves the arena, my next attack this turn gets +3 power', for: ['aura', 'item'], rule: { when: 'leave', do: [{ do: 'power', n: 3, to: 'next' }] } },
    { name: 'Leaves: gain life', text: 'When it leaves the arena, I gain 3 life', for: ['aura', 'item'], rule: { when: 'leave', do: [{ do: 'life', n: 3 }] } },
    { name: 'Leaves: draw a card', text: 'When it leaves the arena, I draw a card', for: ['aura', 'item'], rule: { when: 'leave', do: [{ do: 'draw', n: 1 }] } },
    { name: 'Lasts one round', text: 'At the start of my next turn it is destroyed, and I draw a card', for: ['aura'], rule: { when: 'start', do: [{ do: 'gone' }, { do: 'draw', n: 1 }] } },
    { name: 'Destroy it for an effect', text: 'An action: destroy it to draw a card', for: ['item', 'aura'], rule: { when: 'use', cost: [{ pay: 'destroy' }, { pay: 'ap' }], do: [{ do: 'draw', n: 1 }] } },
    { name: 'Tap it for an effect', text: 'Tap it to gain a resource. It untaps at the end of my turn', for: ['item', 'aura'], rule: { when: 'use', cost: [{ pay: 'tap' }], do: [{ do: 'resource', n: 1 }] } },
    { name: 'Combo', text: 'Bonus if my previous attack was a certain card', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', if: [{ is: 'prev', cards: { names: [] } }], do: [{ do: 'power', n: 2, to: 'this' }] } },
    { name: 'Power up a named card', text: 'When this attacks, my next attack with a certain name gains power', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', do: [{ do: 'power', n: 1, to: 'next', cards: { names: [] } }] } },
    { name: 'They defend with 1 card', text: 'Bonus if my opponent defends with exactly 1 card', for: ['attack', 'weapon', 'keyword'], rule: { when: 'declared', if: [{ is: 'defended', how: 'eq', n: 1, who: 'cards' }], do: [{ do: 'power', n: 2, to: 'this' }] } },
    { name: 'They defend with a color', text: 'Bonus if my opponent defends with a red card', for: ['attack', 'weapon', 'keyword'], rule: { when: 'declared', if: [{ is: 'defended', how: 'min', n: 1, who: 'cards', cards: { colors: [1] } }], do: [{ do: 'power', n: 2, to: 'this' }] } },
    { name: 'They do not defend with a color', text: 'Bonus unless my opponent defends with a red card', for: ['attack', 'weapon', 'keyword'], rule: { when: 'declared', if: [{ is: 'defended', how: 'min', n: 1, who: 'cards', cards: { colors: [1] }, not: true }], do: [{ do: 'goagain', to: 'this' }] } },
    { name: 'Power from my pitch zone', text: '+1 power while a card with cost 3 or more is in my pitch zone', for: ['attack', 'weapon', 'keyword'], rule: { when: 'always', if: [{ is: 'inpitch', n: 1, cards: { minCost: 3 } }], do: [{ do: 'power', n: 1, to: 'this' }] } },
    { name: 'When it hits', text: 'Any hit counts, on a hero or an ally', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hit', do: [{ do: 'draw', n: 1 }] } },
    { name: 'When it hits a hero', text: 'Only a hit on a hero counts, not on an ally', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'draw', n: 1 }] } },
    { name: 'Shut off their hero', text: 'When it hits a hero, they lose their hero abilities until the end of their next turn', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'silence' }] } },
    { name: 'Card back on top', text: 'When it hits a hero, they put a card from their hand on top of their deck', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'topdeck', n: 1 }] } },
    { name: 'Card to the bottom', text: 'When it hits a hero, they put a card from their hand on the bottom of their deck', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'tobottom', n: 1, spot: 'hand' }] } },
    { name: 'Destroy their token', text: 'When it hits a hero, destroy a certain token they have', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'breaktoken', n: 1, token: '' }] } },
    { name: 'Stop them playing certain cards', text: "When it hits a hero, they can't play cards that cost 1 or less until the end of their next turn. Pick a cost, class, talent, color or name", for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'forbid', until: 'next', cards: { maxCost: 1 } }] } },
    { name: 'Wear down their equipment', text: 'When it hits a hero, put a -1 defense counter on a piece of equipment I choose', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'wear', piece: 'pick', n: 1 }] } },
    { name: 'No tokens next turn', text: "When it hits a hero, they can't create tokens during their next turn", for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'notoken' }] } },
    { name: 'Weaken their first attack', text: 'When it hits a hero, their first attack next turn gets -2 power', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'power', n: -2, to: 'foefirst' }] } },
    { name: 'Tax their first attack', text: 'When it hits a hero, their first attack next turn costs 1 more resource', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'dearer', n: 1, to: 'foefirst' }] } },
    { name: 'Tax their actions', text: 'When it hits a hero, their first action next turn costs 1 more: an attack, a weapon swing, another action or an ability', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'tax', n: 1, to: 'foefirst', acts: ACTIONS.slice() }] } },
    { name: 'No power gains', text: "When it hits a hero, their attacks can't gain power in their next action phase", for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'nogain' }] } },
    { name: 'Gain an on-hit effect', text: 'My next attack gains "when this hits, draw a card"', for: ['attack', 'weapon', 'action', 'instant', 'hero', 'token', 'keyword', ...ARMOR], rule: { when: 'play', do: [{ do: 'onhit', to: 'next', hits: 'hit', gives: [{ do: 'draw', n: 1 }] }] } },
    { name: 'Gain an on-hit effect', text: 'The attack gains "when this hits, draw a card"', for: ['attackreaction'], rule: { when: 'play', do: [{ do: 'onhit', to: 'this', hits: 'hit', gives: [{ do: 'draw', n: 1 }] }] } },
    { name: 'Choose 1', text: 'A window lets me pick one of several bonuses', for: ['attack', 'weapon'], rule: { when: 'attack', do: [{ do: 'choose', options: [{ do: [{ do: 'power', n: 2, to: 'this' }] }, { do: [{ do: 'goagain', to: 'this' }] }] }] } },
    { name: 'Choose 1', text: 'A window lets me pick one of several effects', for: ['action', 'instant', 'attackreaction', 'defensereaction', 'block', 'hero', 'token', 'keyword', ...ARMOR], rule: { when: 'play', do: [{ do: 'choose', options: [{ do: [{ do: 'draw', n: 1 }] }, { do: [{ do: 'life', n: 2 }] }] }] } },
    { name: 'Two options, each with its own target', text: 'One for weapon attacks, one for cheap attack actions. I only get the ones that fit the attack', for: REACT, rule: { when: 'play', do: [{ do: 'choose', options: [{ cards: { kind: 'weapon' }, do: [{ do: 'power', n: 3, to: 'this' }] }, { cards: { kind: 'attack', maxCost: 1 }, do: [{ do: 'power', n: 3, to: 'this' }, { do: 'onhit', to: 'this', hits: 'hit', gives: [{ do: 'goagain', to: 'this' }] }] }] }] } },
    { name: 'Loses power unless I pay', text: '-1 power unless I pay 1 resource', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', cost: [{ pay: 'resource', n: 1 }], do: [], else: [{ do: 'power', n: -1, to: 'this' }] } },
    { name: 'Extra cost to attack', text: 'I must pay 1 more resource', for: ['attack', 'weapon', 'keyword'], rule: { when: 'toPlay', cost: [{ pay: 'resource', n: 1 }] } },
    { name: 'Pay for a bonus', text: 'I may pay 1 resource for +1 power', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', cost: [{ pay: 'resource', n: 1 }], do: [{ do: 'power', n: 1, to: 'this' }] } },
    { name: 'Reveal for power', text: 'When this attacks, I may reveal a certain card from my hand. If I do, it gets +2 power', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', cost: [{ pay: 'reveal', n: 1, cards: { minPower: 6 } }], do: [{ do: 'power', n: 2, to: 'this' }] } },
    { name: 'Reveal for a token', text: 'When this attacks, I may reveal a certain card from my hand. If I do, I get a token', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', cost: [{ pay: 'reveal', n: 1, cards: { minPower: 6 } }], do: [{ do: 'create', n: 1, token: '' }] } },
    { name: 'Reveal when it defends: defense', text: 'I may reveal a certain card from my hand. If I do, this gets +2 defense', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'block', cost: [{ pay: 'reveal', n: 1, cards: { minPower: 6 } }], do: [{ do: 'defense', n: 2 }] } },
    { name: 'Reveal when it defends: token', text: 'I may reveal a certain card from my hand. If I do, I get a token', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'block', cost: [{ pay: 'reveal', n: 1, cards: { minPower: 6 } }], do: [{ do: 'create', n: 1, token: '' }] } },
    { name: 'Extra cost to play', text: 'Discard a card with 6 or more power', for: ['attack', 'action', 'instant', 'attackreaction', 'defensereaction', 'keyword'], rule: { when: 'toPlay', cost: [{ pay: 'discard', n: 1, cards: { minPower: 6 } }] } },
    { name: 'Destroy it for power', text: 'My next attack with a certain name gets more power', for: ARMOR, rule: { when: 'use', cost: [{ pay: 'destroy' }], do: [{ do: 'power', n: 1, to: 'next', cards: { names: [] } }] } },
    { name: 'Ability after a certain attack', text: 'Destroy it for 1 resource, only if I attacked with a certain card this turn', for: ARMOR, rule: { when: 'use', if: [{ is: 'attacked', n: 1, cards: { names: [] } }], cost: [{ pay: 'destroy' }], do: [{ do: 'resource', n: 1 }] } },
    { name: 'Stronger with cards in hand', text: 'This attack gets +2 power if I have 3 or more cards in hand', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', if: [{ is: 'inhand', hold: 'me', how: 'min', n: 3 }], do: [{ do: 'power', n: 2, to: 'this' }] } },
    { name: 'Banish and play a card when it deals damage', text: 'When it deals arcane damage, I may banish a card from my hand that costs no more than that, and may play it as an instant this turn', for: ['action', 'instant'], rule: { when: 'zapped', do: [{ do: 'cast', arc: 'dealt', cards: { kind: 'action' } }] } },
    { name: 'Target attack loses a keyword', text: 'Instant, destroy this: an attack I pick on the combat chain loses and can\'t gain dominate', for: [...ARMOR, 'aura', 'item', 'token'], rule: { when: 'use', cost: [{ pay: 'destroy' }], do: [{ do: 'lose', kw: 'dominate', to: 'target' }] } },
    { name: 'Target attack gets power', text: 'An attack I pick on the combat chain gets +3 power', for: ['instant', 'attackreaction'], rule: { when: 'play', do: [{ do: 'power', n: 3, to: 'target' }] } },
    { name: 'Defends for more while my hand is empty', text: 'This gets +2 defense while my hand is empty. It keeps checking until damage', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'always', if: [{ is: 'empty' }], do: [{ do: 'defense', n: 2 }] } },
    { name: 'Attacks for more while my hand is empty', text: 'This gets +2 power while my hand is empty. It keeps checking until damage', for: ['attack', 'weapon', 'keyword'], rule: { when: 'always', if: [{ is: 'empty' }], do: [{ do: 'power', n: 2, to: 'this' }] } },
    { name: 'Blocks for more with cards in hand', text: 'This gets +1 defense if I have 3 or more cards in hand', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'block', if: [{ is: 'inhand', hold: 'me', how: 'min', n: 3 }], do: [{ do: 'defense', n: 1 }] } },
    { name: 'An effect when my hand is small', text: 'If I have 1 or fewer cards in hand, I draw a card', for: ['attack', 'action', 'instant', 'attackreaction'], rule: { when: 'hit', if: [{ is: 'inhand', hold: 'me', how: 'max', n: 1 }], do: [{ do: 'draw', n: 1 }] } },
    { name: 'Take away a keyword', text: "When it hits a hero, their first attack next turn loses and can't gain go again", for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'lose', kw: 'goagain', to: 'foefirst' }] } },
    { name: 'Take away a keyword', text: "The attack loses and can't gain go again. Pick any keyword", for: [...ARMOR, 'action', 'block', 'defensereaction'], rule: { when: 'block', do: [{ do: 'lose', kw: 'goagain', to: 'this' }] } },
    { name: 'Take away a keyword', text: "The attack loses and can't gain dominate. Pick any keyword", for: ['instant'], rule: { when: 'play', do: [{ do: 'lose', kw: 'dominate', to: 'this' }] } },
    { name: 'Block for more', text: 'Extra defense against weapon attacks', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'block', if: [{ is: 'this', cards: { kind: 'weapon' } }], do: [{ do: 'defense', n: 1 }] } },
    { name: 'Look at my top card', text: 'When this defends, look, then banish it or put it on the bottom', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'block', do: [{ do: 'look', n: 1, may: 'any' }] } },
    { name: 'Deal arcane damage', text: 'It deals 3 arcane damage. It is not an attack, so it cannot be blocked', for: ['action', 'instant'], rule: { when: 'play', do: [{ do: 'arcane', n: 3, aim: 'hero' }] } },
    { name: 'Discard it for an effect', text: 'Instant: I can discard this from my hand to Amp 1, instead of playing it', for: TOSSED, rule: { when: 'toss', do: [{ do: 'amp', n: 1 }] } },
    { name: 'Better from arsenal', text: 'If I play it from my arsenal, my next attack this turn gets +1 power', for: ['action', 'instant'], rule: { when: 'play', if: [{ is: 'fromars' }], do: [{ do: 'power', n: 1, to: 'next' }] } },
    { name: 'Stronger from arsenal', text: 'If I play it from my arsenal, it gets +1 power', for: ['attack'], rule: { when: 'always', if: [{ is: 'fromars' }], do: [{ do: 'power', n: 1, to: 'this' }] } },
    { name: 'Instant speed on their turn', text: "I can play it during my opponent's turn, as an instant", for: ['action'], rule: { when: 'flash', if: [{ is: 'foeturn' }] } },
    { name: 'More if I took arcane damage', text: 'Gain 1 life. If I was dealt arcane damage this turn, gain 4 instead', for: ['action', 'instant'], rule: { when: 'play', do: [{ do: 'life', n: 1 }], alt: { if: [{ is: 'arcme', n: 1 }], do: [{ do: 'life', n: 4 }] } } },
    { name: 'Tap my hero for go again', text: 'When its arcane damage gets through, I may tap my hero to give it go again. My hero lights up', for: ['action', 'instant'], rule: { when: 'zapped', cost: [{ pay: 'taphero' }], do: [{ do: 'goagain', to: 'this' }] } },
    { name: 'Surge', text: 'If its arcane damage is more than 3, I draw 2 cards', for: ['action', 'instant'], rule: { when: 'zapped', if: [{ is: 'surge', n: 3 }], do: [{ do: 'draw', n: 2 }] } },
    { name: 'Opt the damage it dealt', text: 'Opt X, where X is the arcane damage that got through', for: ['action', 'instant'], rule: { when: 'zapped', do: [{ do: 'opt', n: 1, amt: 'dealt' }] } },
    { name: 'Opt the damage it dealt', text: 'When it hits, opt X, where X is the damage it dealt', for: ['attack', 'weapon'], rule: { when: 'hit', do: [{ do: 'opt', n: 1, amt: 'dealt' }] } },
    { name: 'Amp', text: 'The next arcane damage I deal this turn is 1 higher. Only that one', for: ['action', 'instant'], rule: { when: 'play', do: [{ do: 'amp', n: 1 }] } },
    { name: 'Amp once a turn', text: 'Pay 1 resource at instant speed: the next arcane damage I deal this turn is 1 higher', for: ['weapon', 'hero', 'aura', 'item', ...ARMOR], rule: { when: 'use', cost: [{ pay: 'resource', n: 1 }], do: [{ do: 'amp', n: 1 }] } },
    { name: 'My next arcane card deals more', text: 'Pay 1 resource at instant speed, before playing the card: every arcane damage on it is 1 higher', for: ['weapon', 'hero', 'aura', 'item', ...ARMOR], rule: { when: 'use', cost: [{ pay: 'resource', n: 1 }], do: [{ do: 'infuse', n: 1 }] } },
    { name: 'My next arcane card deals more', text: 'Every arcane damage on the next card I play with an arcane damage effect is 1 higher', for: ['action', 'instant'], rule: { when: 'play', do: [{ do: 'infuse', n: 1 }] } },
    { name: 'Opt', text: 'Look at my top 2 cards and put them on the top or bottom in any order', for: ['action', 'instant', 'attack'], rule: { when: 'play', do: [{ do: 'opt', n: 2 }] } },
    { name: 'Energy counters when I opt', text: 'Whenever I opt, it gets as many energy counters as the cards I looked at', for: ['hero', 'aura', 'item', ...ARMOR], rule: { when: 'opted', do: [{ do: 'counter', amt: 'looked', n: 1 }] } },
    { name: 'Spend energy to cast at instant speed', text: 'Once a turn, remove X energy counters to banish a Wizard spell that deals X arcane damage from my hand and play it as an instant', for: ['hero', 'aura', 'item', ...ARMOR], rule: { when: 'use', cost: [{ pay: 'energy', n: 1, amt: 'x' }], do: [{ do: 'cast', arc: 'x', cards: { kind: 'action', tags: { classes: ['Wizard'] } } }] } },
    { name: 'Arcane damage when I attack', text: 'Whenever I attack, it deals 1 arcane damage', for: ['token', 'hero', 'aura', 'item', ...ARMOR], rule: { when: 'myattack', do: [{ do: 'arcane', n: 1, aim: 'hero' }] } },
    { name: 'Arcane damage when it hits', text: 'When it hits a hero, it deals 2 arcane damage', for: ['attack', 'weapon', 'keyword'], rule: { when: 'hithero', do: [{ do: 'arcane', n: 2, aim: 'hero' }] } },
    { name: 'Power up my next attack', text: 'My next attack gets +2 power', for: ['action', 'instant', 'keyword'], rule: { when: 'play', do: [{ do: 'power', n: 2, to: 'next' }] } },
    { name: 'Only target certain attacks', text: 'I cannot play it on any other attack', for: REACT, rule: { when: 'target', if: [{ is: 'this', cards: {} }] } },
    { name: 'Bonus if the attack before was...', text: 'The attack gets +2 power if the one before it was a certain card', for: ['attackreaction', 'instant'], rule: { when: 'play', if: [{ is: 'prev', cards: { names: [] } }], do: [{ do: 'power', n: 2, to: 'this' }] } },
    { name: 'On-hit if the attack before was...', text: 'The attack gains "when this hits, draw a card" if the one before it was a certain card', for: ['attackreaction', 'instant'], rule: { when: 'play', if: [{ is: 'prev', cards: { names: [] } }], do: [{ do: 'onhit', to: 'this', hits: 'hit', gives: [{ do: 'draw', n: 1 }] }] } },
    { name: 'Boost this attack', text: 'The attack gets +3 power', for: ['attackreaction'], rule: { when: 'play', do: [{ do: 'power', n: 3, to: 'this' }] } },
    { name: 'Clash when it attacks', text: 'Both reveal their top card. The higher power wins and gets a token', for: ['attack', 'weapon', 'keyword'], rule: { when: 'attack', do: [{ do: 'clash', prize: 'any', gives: [{ do: 'create', n: 1, token: '' }] }] } },
    { name: 'Clash when it defends', text: 'Both reveal their top card. The higher power wins and gets a token', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'block', do: [{ do: 'clash', prize: 'any', gives: [{ do: 'create', n: 1, token: '' }] }] } },
    { name: 'Clash, the loser wears down their off-hand', text: 'Both reveal their top card. The loser puts a -1 counter on their off-hand, or loses 1 life without one', for: ['block', 'defensereaction'], rule: { when: 'block', do: [{ do: 'clash', prize: 'loser', gives: [{ do: 'wearown', piece: 'offhand', n: 1, miss: 1 }] }] } },
    { name: 'Clash when I play it', text: 'Both reveal their top card. If I win, I draw a card', for: ['action', 'instant', 'attackreaction'], rule: { when: 'play', do: [{ do: 'clash', prize: 'me', gives: [{ do: 'draw', n: 1 }] }] } },
    { name: 'Create a token', text: 'Make one of your tokens', for: ['attack', 'action', 'weapon', 'keyword'], rule: { when: 'hit', do: [{ do: 'create', n: 1, token: '' }] } },
    { name: 'Give my opponent a token', text: 'When this defends, my opponent gets a token', for: [...ARMOR, 'attack', 'action', 'block', 'defensereaction', 'keyword'], rule: { when: 'block', do: [{ do: 'create', n: 1, token: '', gets: 'foe' }] } },
    { name: 'Life from the graveyard', text: 'When it goes to my graveyard from anywhere, I gain 1 life', for: [...MAINS, ...ARMOR, 'keyword'], rule: { when: 'grave', do: [{ do: 'life', n: 1 }] } },
    { name: 'Second attack each turn', text: 'My second attack gets +1 power', for: ['hero', 'token', ...ARMOR], rule: { when: 'myattack', if: [{ is: 'nth', n: 2 }], do: [{ do: 'power', n: 1, to: 'this' }] } },
    { name: 'Tap to turn up my arsenal card', text: 'Pay 2 and tap: a face-down card in my arsenal turns face-up. With crush it gets +2 power and dominate. Go again', for: ['hero', ...ARMOR], rule: { when: 'use', again: true, cost: [{ pay: 'resource', n: 2 }, { pay: 'tap' }, { pay: 'ap' }], do: [{ do: 'flip', cards: { tags: { keywords: ['Crush'] } }, gives: [{ do: 'power', n: 2 }, { do: 'dominate' }] }] } },
    { name: 'Tap it for an effect', text: 'An action: tap it, and my next attack gets +1 power. Go again', for: ['hero', 'token', ...ARMOR], rule: { when: 'use', again: true, cost: [{ pay: 'tap' }, { pay: 'ap' }], do: [{ do: 'power', n: 1, to: 'next' }] } },
    { name: 'Destroy it to create tokens', text: 'An action: destroy it to make 2 of your tokens', for: ARMOR, rule: { when: 'use', cost: [{ pay: 'destroy' }, { pay: 'ap' }], do: [{ do: 'create', n: 2, token: '' }] } },
    { name: 'Pay and destroy it', text: 'Pay 2 resources and destroy it to draw a card. Go again', for: ['token', ...ARMOR], rule: { when: 'use', again: true, cost: [{ pay: 'resource', n: 2 }, { pay: 'destroy' }, { pay: 'ap' }], do: [{ do: 'draw', n: 1 }] } },
    { name: 'Ability I can use', text: 'Pay 1 resource: something happens', for: ['hero', ...ARMOR, 'token', 'keyword'], rule: { when: 'use', cost: [{ pay: 'resource', n: 1 }], do: [{ do: 'power', n: 1, to: 'next' }] } },
    { name: 'Prevent damage', text: 'When I would take damage, prevent 1', for: ['token', 'keyword'], rule: { when: 'hurt', do: [{ do: 'prevent', n: 1 }] } },
    { name: 'Start of my turn', text: 'My next attack gets +1 power. Nobody can respond', for: ['token'], rule: { when: 'start', do: [{ do: 'power', n: 1, to: 'next' }] } },
    { name: 'Start of my action phase', text: 'My next attack gets +1 power. Both players may respond first', for: ['token', 'aura', 'item'], rule: { when: 'begin', do: [{ do: 'power', n: 1, to: 'next' }] } }
  ];
  const examples = t => EXAMPLES.filter(e => [].concat(t).some(x => e.for.includes(x))).map(e => { const r = JSON.parse(JSON.stringify({ if: [], cost: [], do: [], else: [], ...e.rule })), w = whens(t); if (!w.includes(r.when)) r.when = r.when === 'hit' && w.includes('play') ? 'play' : w[0]; return { ...e, rule: r }; });

  // "My hand is empty", in either way it can be written.
  const isBare = x => !x.not && (x.is === 'empty' || (x.is === 'inhand' && !(+x.n || 0) && ['eq', 'max'].includes(x.how)));
  G.Rules = { isBare, PLAYED, isSurge, every, DEALT, selfGo, itOf, HOLD, losable, kwName, isLost, ACTS, ACTIONS, actKind, actNoun, FACE, FLIPS, isCrush, WEAPON, HANDS, outfit, SPEED, speed, option, HITS, hitText, HOW, WHO, EARLY, WHEN, IF, COST, DO, TO, FROM, MAY, SUBS, AMT, ARC, arcanes, deals, arcSum, byHero, AIM, SPOT, LANDED, PIECE, UNTIL, barText, TALENT, GETS, PRIZE, wearOwn, isClash, KINDS, COLORS, MAINS, ARMOR, slug, cap, whens, costs, fits, noun, clean, slim, adapt, cleanRule, standing, cleanCards, fill, describe, text, lead, REACT, isCombo, phrase, flat, examples, tokenName };
})(globalThis);
