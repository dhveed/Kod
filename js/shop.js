// Card workshop: the card database, decks built from it, tokens, and how cards look.
(function (G) {
  const { DB, DECKS, KEYWORDS } = Cards, R = Rules, { card: face, esc, rich, TYPE } = Face, $ = id => document.getElementById(id), slug = Cards.slug, raw = {};
  let msg = '', view = 'isolde', loaded = false, where = 'browser', left = [];
  // The workshop reopens on the deck you last worked on, so edits are where you left them.
  const setView = k => { view = k; try { localStorage.setItem('cf-view', k); } catch { } };
  const copiesOf = k => Object.values(DECKS).filter(d => d.custom && (raw[d.id].from === k || new RegExp('^My ' + DECKS[k].name + '( \\d+)?$').test(raw[d.id].deck)));
  const FORMAT = Cards.FORMAT, MIN = 1; // cards a deck needs before it can be played
  const PITCH = { red: 1, yellow: 2, blue: 3 }, list = v => Array.isArray(v) ? v : v ? [v] : [];
  const POW = (n, to) => ({ do: 'power', n, to });
  const SAMPLE = {
    deck: 'Harbor Test', hero: { name: 'Pell Harrow', title: 'Ferry Guard', life: 20, intellect: 4, figure: 'lamp', rules: [{ when: 'myattack', if: [{ is: 'chain', n: 2 }], do: [POW(1, 'this')] }, { when: 'use', cost: [{ pay: 'resource', n: 1 }], do: [POW(1, 'next')] }] },
    gear: [{ name: 'Boat Hook', type: 'weapon', cost: 1, power: 3 }, { name: 'Rope Vest', type: 'chest', defense: 2, keywords: ['temper'] }],
    cards: [
      { name: 'Quick Cast', type: 'attack', count: 14, pitch: 'red', cost: 0, power: 4, defense: 3, keywords: ['goagain'] },
      { name: 'Haul In', type: 'attack', count: 12, pitch: 'blue', cost: 2, power: 5, defense: 3, rules: [{ when: 'attack', if: [{ is: 'prev', cards: { names: ['Quick Cast'] } }], do: [POW(2, 'this')] }, { when: 'hit', do: [{ do: 'draw', n: 1 }] }] },
      { name: 'Sudden Tug', type: 'attackreaction', count: 6, pitch: 'yellow', cost: 0, defense: 2, rules: [{ when: 'play', do: [POW(2, 'this')] }] },
      { name: 'Hold Fast', type: 'defensereaction', count: 8, pitch: 'blue', cost: 0, defense: 3, note: 'A reminder only you read' }
    ]
  };
  // Cards saved before the new rules hold their effects as lines of text. They are read once, here, and become rules.
  const kindOf = (o, type) => { const t = String(o.type || type || '').toLowerCase().replace(/[\s_-]/g, ''); return Cards.TYPES.includes(t) ? t : 'attack'; };
  function modern(o, type, warn = []) {
    if (!o || (!('effect' in o) && !('ability' in o) && ('rules' in o || !o.note))) return o;
    const { effect, ability, ...r } = o, t = kindOf(o, type), on = ['attack', 'weapon'].includes(t), P = Legacy.parseFx; let fx = list(effect).join('; ');
    if (on && !o.rules && !P(fx).fx.some(x => x.c === 'after')) { const said = Legacy.readCombo(o.note, o.name); if (said.fx) { fx = [fx, said.fx].filter(Boolean).join('; '); r.note = said.rest; } else if (said.miss) warn.push(`${o.name}: the Combo in its card text could not be read. Add it as a rule in the editor.`); }
    P(fx).bad.concat(ability && ability.effect ? P(ability.effect).bad : []).forEach(b => warn.push(`${o.name}: "${b}" could not be read and was skipped.`));
    r.rules = R.slim(o.rules || Legacy.convert(fx, ability ? { cost: ability.cost, ap: ability.action, destroy: ability.destroy, fxs: ability.effect } : null, t)); return r;
  }
  const modernDeck = (d, warn) => ({ ...d, hero: modern(d.hero, 'hero', warn), gear: list(d.gear).map(o => { const r = modern(o, 'weapon', warn); if (r.type) r.type = String(r.type).toLowerCase().replace(/[\s_-]/g, ''); if (r.hands) r.hands = parseInt(r.hands, 10) || 0; return r; }), cards: list(d.cards).map(o => modern(o, 'attack', warn)), ...(d.side ? { side: list(d.side).map(o => modern(o, 'attack', warn)) } : null) });
  function mkCard(o, type, what, pre, warn) {
    o = modern(o, type, warn); const p = PITCH[String(o.pitch).toLowerCase()] || o.pitch || 0, t = String(o.type || type || '').toLowerCase().replace(/[\s_-]/g, ''), nw = {}, kw = list(o.keywords).map(k => { const m = bare(k).match(/^([a-z]+?)(\d+)$/) || bare(k).match(/^(spellvoid)(x)$/), w = m && Cards.NUMBERED[m[1]] ? m[1] : bare(k); if (m && w === m[1]) nw[Cards.KEYTEXT[w]] = +m[2] || 'X'; return w; }), rules = R.clean(o.rules); for (const v of tagsOf(o, KWID)) { const k = RULE[bare(v)]; if (Cards.KEYS.includes(k) && !kw.includes(k)) kw.push(k); } // a label that has since become a real keyword
    const gone = [...new Set(rules.flatMap(r => R.flat(R.every(r))).filter(a => (a.do === 'create' || a.do === 'breaktoken') && !Cards.CUSTOM[a.token] && !Cards.TOKENS[a.token]).map(a => R.tokenName(a.token)))]; if (gone.length) warn.push(`${o.name}: there is no token named ${gone.join(' or ')} yet. Create it under Tokens in the workshop.`);
    if (kw.includes('heave') && !Cards.CUSTOM[Cards.HEAVE] && !Cards.TOKENS[Cards.HEAVE]) warn.push(`${o.name}: Heave creates Seismic Surge tokens, and there is no token with that name yet. Create it under Tokens in the workshop.`);
    if (list(o.rules).length > rules.length) warn.push(`${o.name}: ${list(o.rules).length - rules.length} of its rules could not be read and ${list(o.rules).length - rules.length === 1 ? 'was' : 'were'} skipped.`);
    if (kw.includes('combo') && !rules.some(R.isCombo)) warn.push(`${o.name}: Combo needs a rule that says which attack it follows. Add it in the editor.`);
    if (!Cards.TYPES.includes(t)) warn.push(`${o.name || what}: "${o.type}" is not a card type, so it became an attack.`);
    kw.filter(k => !['combo', 'clash', 'surge'].includes(k) && !Cards.KEYS.includes(k)).forEach(k => warn.push(`${o.name}: keyword "${k}" is not supported and was skipped.`));
    const id = pre + slug(o.name || what) + (p ? '-' + p : ''), c = Cards.define({ id, name: o.name || what, type: t, pitch: p, cost: o.cost, power: o.power, def: o.defense, kw, rules, life: o.life, int: o.intellect, figure: o.figure, sub: o.title, types: list(o.also), custom: true, imageUrl: o.imageUrl, hands: o.hands, labels: tagsOf(o, KWID).filter(x => !RULE[bare(x)]), nums: { ...nw, ...o.nums }, tags: Object.fromEntries(Object.keys(o.tags || {}).map(k => [k, tagsOf(o, k)])) });
    c.note = String(o.note || '').slice(0, 300); return id;
  }
  // Turns one saved deck into live cards. Returns a list of plain-language problems.
  function build(d) {
    const warn = []; d = modernDeck(d, warn); const pre = d.id + '--';
    const mk = (o, type, what) => mkCard(o, type, what, pre, warn);
    const side = [], bench = []; for (const c of list(d.side)) { const id = mk(grp({ type: 'attack', ...c }) === 'g' ? { ...c, pitch: 0 } : c, 'attack', 'Card'); if (DB[id].type === 'hero') { warn.push(`${c.name}: a hero cannot go in the sideboard.`); continue; } if (copiesIn(c) > 0) side.push(id); for (let i = Math.min(40, copiesIn(c)); i > 0; i--) bench.push(id); } // the sideboard stays out of a duel, unless a card is picked before it starts. bench holds every copy
    const hero = mk({ ...d.hero, pitch: 0 }, 'hero', 'Hero'); DB[hero].type = 'hero';
    const worn = list(d.gear).map(g => mk({ ...g, pitch: 0 }, 'weapon', 'Gear')).filter(id => { const ok = GEAR.includes(DB[id].type); if (!ok) warn.push(`${DB[id].name}: put this under "cards", not "gear".`); return ok; }), fit = R.outfit(worn.map(id => DB[id])), gear = fit.ok.map(i => worn[i]), spare = fit.out.map(x => worn[x.i]); for (const x of fit.out) warn.push(`${DB[worn[x.i]].name} stays out of the duel: ${x.why}.`);
    const main = []; for (const c of list(d.cards)) { const id = mk(c, 'attack', 'Card'); if (['hero', ...GEAR].includes(DB[id].type)) { warn.push(`${c.name}: put this under "gear", not "cards".`); continue; } for (let i = Math.max(0, Math.min(40, parseInt(c.count ?? 1, 10) || 0)); i > 0; i--) main.push(id); }
    if (main.length > 120) throw Error('This deck has more than 120 cards.');
    DECKS[d.id] = { id: d.id, name: d.deck, hero, gear, spare, main, side, bench, custom: true, from: d.from, draft: main.length < MIN }; raw[d.id] = d; return warn;
  }
  async function importText(t) {
    let d; try { d = JSON.parse(t.replace(/^\uFEFF/, '').replace(/[\u201c\u201d]/g, '"')); } catch (e) { return say('That is not valid JSON. ' + e.message); }
    const out = [];
    for (const x of Array.isArray(d) ? d : [d]) try {
      if (!x || !x.hero || !Array.isArray(x.cards)) throw Error('A deck needs "hero" and "cards".');
      x.deck = String(x.deck || x.hero.name || 'My deck').slice(0, 50); x.id = 'my-' + (slug(x.deck) || 'deck').slice(0, 40);
      if (JSON.stringify(x).length > 200000) throw Error('That file is too large for one deck.');
      const size = x.cards.reduce((a, c) => a + Math.max(0, parseInt(c.count ?? 1, 10) || 0), 0); if (size < MIN) throw Error(`This deck has ${size} cards. Add at least one.`);
      const w = build(x); absorb(raw[x.id]); setView(x.id); out.push(`Imported ${x.deck}: ${DECKS[x.id].main.length} cards.` + (w.length ? '\n' + w.slice(0, 25).join('\n') + (w.length > 25 ? `\nand ${w.length - 25} more.` : '') : ' Everything was understood.'));
      try { await Store.saveDeck(raw[x.id]); await saveLib(); } catch (e) { out.push('It could not be saved, so it lasts only until you close this page. ' + e.message); }
    } catch (e) { out.push('Not imported. ' + e.message); }
    say(out.join('\n'));
  }
  function say(t) { msg = t; render(); const m = $('msg'); if (m) m.scrollIntoView({ block: 'center' }); }
  const deckCards = k => { const d = DECKS[k] || DECKS.isolde; return [...new Set([d.hero, ...d.gear, ...d.main])]; };
  function keyFor(file) { // "Spark Lash (Red).jpg" -> spark-lash-1
    const s = slug(file.replace(/\.[a-z0-9]+$/i, '')), all = Object.values(DB), nice = s.replace(/-(red|yellow|blue)$/, (_, c) => '-' + PITCH[c]);
    for (const k of [nice, s]) if (all.some(c => slug(c.name) === k || (c.pitch && slug(c.name) + '-' + c.pitch === k))) return k; return null;
  }
  async function addArt(files) {
    let ok = 0, bad = []; left = []; const fs = [...files].slice(0, 300);
    for (const [i, f] of fs.entries()) {
      const k = keyFor(f.name); if (!k) { left.push(f); continue; }
      $('msg').textContent = `Adding ${i + 1} of ${fs.length}: ${f.name}`;
      try { await Store.saveArt(k, f); ok++; } catch (e) { bad.push(`${f.name}: ${e.message || 'could not be saved'}`); }
    }
    say(`${ok} image${ok === 1 ? '' : 's'} added.` + (left.length ? `\nNo card has the same name as: ${left.map(f => f.name).join(', ')}. Tap a card below to choose its picture by hand.` : '') + (bad.length ? '\n' + bad.join('\n') : ''));
  }
  const words = T => Object.entries(T).map(([k, d]) => `${k} (${d.text.replace(/\.\.\.$/, '')})`).join(', ');
  const FMT = [['type', TYPE_LIST()], ['hands', 'for a weapon: 1 or 2. Two weapons with 1, or one of them and an offhand, fit in a deck'], ['pitch', 'red, yellow, blue, or 1 to 3'], ['keywords', Cards.KEYS.join(', ') + '. heave, arcanebarrier, spellvoid, opt and amp also need their number: "nums": { "Heave": 3, "Arcane Barrier": 1, "Spellvoid": 2 (or "X", the chain links you control), "Opt": 2, "Amp": 1 }'], ['rules', 'a list. Each rule is { when, if, cost, do, else }: when this happens, if all of these are true, I may pay this. If I do (or there is no cost), do this. If I do not, do that. Only when and do are needed'], ['when', words(R.WHEN)], ['if', 'each one { is: ... }. Add not: true to turn it around. ' + words(R.IF)], ['cost', 'each one { pay: ... }. ' + words(R.COST)], ['do, else', 'each one { do: ... }. ' + words(R.DO)], ['n', 'how many'], ['to', words(Object.fromEntries(Object.entries(R.TO).map(([k, text]) => [k, { text }])))], ['may', words(Object.fromEntries(Object.entries(R.MAY).map(([k, text]) => [k, { text }])))], ['amt', 'for counter: n, or looked with when: opted. For the energy cost: n, or x together with cast'], ['arc', 'for cast: x (its arcane damage equals the energy counters removed) or any'], ['aim', 'for arcane: ' + words(Object.fromEntries(Object.entries(R.AIM).map(([k, text]) => [k, { text }])))], ['gets', 'for create: me, or foe to put it under the opponent\'s control'], ['how', words(Object.fromEntries(Object.entries(R.HOW).map(([k, text]) => [k, { text }])))], ['who', words(Object.fromEntries(Object.entries(R.WHO).map(([k, text]) => [k, { text }])))], ['gives', 'for onhit: the effects the attack gains, for clash: what the winner gets. A list like do'], ['prize', words(Object.fromEntries(Object.entries(R.PRIZE).map(([k, text]) => [k, { text }])))], ['hits', words(Object.fromEntries(Object.entries(R.HITS).map(([k, text]) => [k, { text }])))], ['options', 'for choose: a list of { do: [effects], cards: what it can target }'], ['cards', 'which cards count: { names: ["Quick Cast"], colors: [1], kind: "weapon", minPower: 6, maxPower, minCost, maxCost }'], ['token', 'the name of a token: ' + Object.keys(Cards.TOKENS).join(', ') + ', or one of yours'], ['note', 'card text to show; the game does not act on it. {r}, {d}, {p} and {l} become the resource, defense, power and life symbols']];
  function TYPE_LIST() { return 'attack, action, attackreaction, defensereaction, instant, block (can only block), resource (can only be pitched). Gear: weapon, offhand, head, chest, arms, legs'; }
  const preview = () => { const ids = [...deckCards(view), ...Object.keys(DB)], id = ids.find(k => Store.artFor(DB[k]) && DB[k].pitch) || ids.find(k => Store.artFor(DB[k])) || ids.find(k => DB[k].type === 'attack'); return face(DB[id], 'style="--w:120px"'); };
  let tab = 'decks', into = '', shownMax = 60, spot = 'main'; // spot: where cards from the database go, the main deck or the sideboard
  const TABS = { decks: 'Decks', cards: 'Cards', tokens: 'Tokens', keywords: 'Keywords', look: 'Look' };
  const mains = d => list(d.cards).filter(o => +(o.count ?? 1) > 0), size = d => mains(d).reduce((a, o) => a + +(o.count ?? 1), 0);
  const copiesIn = o => Math.max(0, parseInt(o.count ?? 1, 10) || 0), sideSize = d => list(d.side).reduce((a, o) => a + copiesIn(o), 0);
  const cardsIn = n => `${n} card${n === 1 ? '' : 's'}`, totals = t => `${t.total} of ${FORMAT.total} cards: ${t.main} main deck, ${t.gear} equipment, ${t.side} sideboard.`;
  const summary = d => {
    const t = Cards.tally(DECKS[d.id]), by = [1, 2, 3].map(p => mains(d).filter(o => pitchOf(o) === p).reduce((a, o) => a + +(o.count ?? 1), 0)), off = FORMAT.total - t.total;
    return `${totals(t)} Main deck: ${by[0]} red, ${by[1]} yellow, ${by[2]} blue.` + (off ? ` ${off > 0 ? 'Add' : 'Take out'} ${cardsIn(Math.abs(off))} to reach ${FORMAT.total}.` : '') + (t.short ? ` A duel needs ${FORMAT.main} main deck cards, so at least ${t.short} of the cards you add must go there or in the sideboard.` : '') + handNote(d);
  };
  // What the deck holds that its hero cannot carry, in words.
  const handNote = d => { const l = list(d.gear); return R.outfit(l).out.map(x => ` ${l[x.i].name} stays out of the duel: ${x.why}.`).join(''); };
  // How many of a card the deck holds, with buttons to change it. Heroes and gear are simply in or out.
  // side: 1 for the sideboard, where equipment is counted too. On the deck's own page each card can also move to the other side.
  function stepper(d, o, side) {
    const k = keyOf(o), g = grp(o), n = side ? inSide(d, k) : has(d, k), mv = tab === 'decks' && g !== 'h' ? `<button class="mv" data-mv="${esc(k)}" data-to="${side ? 'main' : 'side'}" aria-label="Move one ${esc(o.name)} to the ${side ? 'main deck' : 'sideboard'}"${n ? '' : ' disabled'}>${side ? '\u2191 Main deck' : '\u2193 Sideboard'}</button>` : '';
    if (side) return g === 'h' ? '' : `<div class="qty" data-k="${esc(k)}" data-side="1"><button data-n="${esc(k)}" data-by="-1" data-side="1" aria-label="One fewer ${esc(o.name)} in the sideboard"${n ? '' : ' disabled'}>\u2212</button><b>${n}</b><button data-n="${esc(k)}" data-by="1" data-side="1" aria-label="One more ${esc(o.name)} in the sideboard">+</button>${mv}</div>`;
    if (g === 'm' || (o.type === 'weapon' && +o.hands === 1)) return `<div class="qty" data-k="${esc(k)}"><button data-n="${esc(k)}" data-by="-1" aria-label="One fewer ${esc(o.name)}"${n ? '' : ' disabled'}>\u2212</button><b>${n}</b><button data-n="${esc(k)}" data-by="1" aria-label="One more ${esc(o.name)}"${g === 'g' && n > 1 ? ' disabled' : ''}>+</button>${mv}</div>`;
    return `<div class="qty" data-k="${esc(k)}"><button class="one${n ? ' in' : ''}" data-n="${esc(k)}" data-by="${n ? -1 : 1}"${n && g === 'h' ? ' disabled' : ''}>${n ? (g === 'h' ? 'Your hero' : 'In deck') : g === 'h' ? 'Use hero' : inSide(d, k) ? 'In sideboard' : 'Equip'}</button>${mv}</div>`;
  }
  const HUE = ['', 'red', 'yellow', 'blue'], tile = (c, attr, foot) => `<div class="tile">${face(c, attr)}<span class="cap">${rich(c.name)}${c.pitch ? `<small class="p${c.pitch}">${HUE[c.pitch]}</small>` : c.hands ? `<small class="held">${c.hands}H</small>` : ''}</span>${foot || ''}</div>`;
  // The deck page's sections, in order. Equipment goes by where it is worn, then by name. Everything else goes by color (red, yellow, blue, none), then by name.
  const SECTIONS = [['gear', 'Weapon and equipment', t => GEAR.includes(t)], ['attack', 'Attack actions', t => t === 'attack'], ['action', 'Non-attack actions', t => t === 'action'], ['reaction', 'Reactions', t => ['attackreaction', 'defensereaction'].includes(t)], ['instant', 'Instants', t => t === 'instant'], ['other', 'Other', () => true]];
  const secOf = id => SECTIONS.find(s => s[2](DB[id].type))[0], place = c => GEAR.includes(c.type) ? GEAR.indexOf(c.type) : c.pitch || 9;
  const sections = ids => SECTIONS.map(([k, t]) => [k, t, ids.filter(id => secOf(id) === k).sort((a, b) => place(DB[a]) - place(DB[b]) || DB[a].name.localeCompare(DB[b].name))]).filter(s => s[2].length);
  const secCount = (d, where, k) => (where === 'gear' ? [...d.gear, ...(d.spare || [])] : where === 'side' ? d.bench || [] : d.main).filter(id => k === 'all' || secOf(id) === k).length;
  function deckPart() {
    const d = DECKS[view] || DECKS.isolde, mine = raw[d.id], gearIds = [...new Set([...d.gear, ...(d.spare || [])])], T = (id, side) => tile(DB[id], `data-c="${esc(id)}"`, mine ? (o => o ? stepper(mine, o, side) : '')(objOf(mine, DB[id])) : `<div class="qty"><b>${d.main.filter(x => x === id).length || ''}</b></div>`);
    const grid = (l, side) => `<div class="grid">${l.map(id => T(id, side)).join('')}</div>`, side = d.side || [];
    const block = (l, where) => sections(l).map(([k, t, ids]) => `<h5>${t}: <span data-sec="${where}-${k}">${secCount(d, where, k)}</span></h5>${grid(ids, where === 'side' ? 1 : 0)}`).join('');
    return `<h3 id="s-deck">${esc(d.name)}</h3><p>${mine ? `<span id="s-sum">${summary(mine)}</span> Tap a card to change it.` : 'This built-in deck never changes, apart from pictures. Your edits go into your own copy.'}</p>
      <div class="bt" style="margin-bottom:12px">${mine ? `<button id="s-fill" class="go">Add cards from the database</button><button id="s-new">Create a new card</button><button id="s-play"${d.draft ? ' disabled' : ''}>Play this deck</button><button id="s-rename">Rename deck</button>` : copiesOf(d.id).reverse().map(x => `<button class="go" data-o="${x.id}">Open ${esc(x.name)}</button>`).join('') + `<button id="s-dup">${copiesOf(d.id).length ? 'Make another copy' : 'Copy this deck to edit it'}</button>`}</div>
      <h4>Hero</h4>${grid([d.hero])}
      ${gearIds.length ? `<h4>Weapon and equipment: <span data-sec="gear-gear">${secCount(d, 'gear', 'gear')}</span></h4>${grid(sections(gearIds)[0][2])}` : ''}
      ${d.main.length ? `<h4>Main deck: <span data-sec="main-all">${secCount(d, 'main', 'all')}</span></h4>${block([...new Set(d.main)], 'main')}` : ''}
      ${mine ? `<h4 id="s-side">Sideboard: <span data-sec="side-all">${secCount(d, 'side', 'all')}</span></h4><p>${side.length ? 'These cards stay out of the duel until you move them to the main deck.' : 'Nothing here yet. Tap \u2193 Sideboard under a card above, or add cards from the database.'}</p><div class="bt" style="margin-bottom:12px"><button id="s-fillside">Add cards to the sideboard</button></div>${block(side, 'side')}` : ''}`;
  }
  function render() {
    const s = $('shop'), top = s.scrollTop, H = k => k === tab ? '' : ' hidden';
    s.innerHTML = `<header><h1>Card workshop</h1><button id="s-back">Done</button></header>
      <nav class="tabs">${Object.entries(TABS).map(([k, t]) => `<button data-tab="${k}" aria-pressed="${k === tab}">${t}</button>`).join('')}</nav>
      <div id="msg" role="status">${esc(msg)}</div>
      <section${H('decks')}><p>${!loaded ? 'Loading your saved cards.' : where === 'account' ? 'Your decks and cards are saved privately with this page.' : 'Your decks and cards are saved in this browser.'}</p>
      ${Object.values(DECKS).filter(d => !Cards.replaced(d.id)).sort((a, b) => !!b.custom - !!a.custom).map(d => `<div class="dk${d.id === view ? ' now' : ''}"><b>${esc(d.name)}<small>${d.custom ? '' : 'Built in, '}${esc(DB[d.hero].name)}, ${totals(Cards.tally(d))}</small></b><button data-v="${d.id}">View</button>${d.custom ? `<button data-x="${d.id}">Delete</button>` : ''}</div>`).join('')}
      <div class="bt" style="margin-top:10px"><button id="s-newdeck" class="go"${loaded ? '' : ' disabled'}>New deck</button><label class="up alt">Import deck<input type="file" id="s-json" accept=".json,application/json,text/plain"></label></div>
      <details><summary>Paste a deck instead</summary><textarea id="s-text" aria-label="Deck JSON" spellcheck="false"></textarea><div class="bt" style="margin-top:8px"><button id="s-paste" class="go">Import text</button><button id="s-sample">Fill in the sample</button><button id="s-copy">Copy the sample</button></div></details>
      <details><summary>File format</summary><p>One file is one deck: deck, hero, gear and cards, and side if it has a sideboard. The sideboard is a list like cards, and equipment can go in it too. Start from the sample and change it.</p><table>${FMT.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table></details>
      ${deckPart()}</section>
      <section id="s-cards"${H('cards')}>${tab === 'cards' ? libPart() : ''}</section>
      <section id="s-tokens"${H('tokens')}><h3>Tokens</h3>${tokMsg ? `<p role="status"><b>${esc(tokMsg)}</b></p>` : ''}<p>Tap any token to change it, the built-in ones too. To have a card create one, open the card, tap "Add a rule" and pick "Create a token".</p><div class="bt" style="margin-bottom:12px"><button id="s-token" class="go"${loaded ? '' : ' disabled'}>Make a token</button></div>
      <div class="grid">${allTokens().map(t => tile(t.c, `data-tok="${esc(t.k)}"`)).join('')}</div></section>
      <section id="s-keywords"${H('keywords')}>${tab === 'keywords' ? kwPart() : ''}</section>
      <section${H('look')}><h3>Card pictures</h3><p>To add many at once, name each image after its card, like spark-lash.jpg. Add -red, -yellow or -blue to cover one version only.</p><div class="bt"><label class="up">Add art<input type="file" id="s-art" accept="image/*" multiple></label></div>
      <div class="look"><div id="s-prev">${preview()}</div><div class="f"><label class="w">Card look<select id="s-fit">${Object.entries(Face.FITS).map(([k, t]) => `<option value="${k}"${k === Face.getFit() ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${Face.getFit() === 'art' ? `<label class="w">Zoom in on your pictures<input type="range" id="s-zoom" min="100" max="260" value="${Face.getCrop().z}"></label><label class="w">Move up or down<input type="range" id="s-pos" min="0" max="100" value="${Face.getCrop().y}"></label>` : ''}</div></div>
      <div class="look"><div class="back"></div><div><p><b>Card back</b></p><div class="bt"><label class="up">Choose picture<input type="file" id="s-back-art" accept="image/*"></label>${Store.urls[BACK] ? '<button id="s-back-clear">Use the original</button>' : ''}</div></div></div>
      ${fontPart()}
      ${BGS.map(bgPart).join('')}</section>`;
    s.scrollTop = top; if (tab === 'cards') renderLib(); else if (tab === 'keywords') sift();
  }
  // ---- the card database: search, drop-down filters, and adding to a deck ----
  const blankF = () => ({ q: '', type: [], color: '', cost: '', power: '', defense: '', from: '', sort: 'name', tags: {} }); let F = blankF(), menus = [R.TALENT, R.WEAPON];
  const GEAR = ['weapon', 'offhand', 'head', 'chest', 'arms', 'legs'], KIND = { gear: GEAR, reaction: ['attackreaction', 'defensereaction'] };
  // Every choice in the Type filter. A card shows when it has any of the checked types.
  const FTYPES = { ...Object.fromEntries(Cards.TYPES.map(t => [t, Cards.cap(TYPE[t])])), aura: 'Aura', item: 'Item', gear: 'All equipment', reaction: 'All reactions' };
  const ofType = (c, tok) => !F.type.length || F.type.some(t => (tok && t === 'token') || (KIND[t] || [t]).some(k => c.types.includes(k)));
  const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k.replace(/^=/, ''))}"${String(v) === k.replace(/^=/, '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
  // One of the player's own menus: a drop-down with a box to check for each choice. Older cards hold one choice as plain text.
  const tagsOf = (o, id) => [].concat((o.tags || {})[id] || []);
  const boxes = (m, on, none, attrs) => `<details class="pickm w" data-none="${none}"><summary><span>${esc(m.name)}</span><b>${esc(on.join(', ') || none)}</b></summary>${m.options.length > 30 ? `<input class="pickq" type="search" placeholder="Find in ${esc(m.name)}" aria-label="Find in ${esc(m.name)}" autocapitalize="off">` : ''}<div class="pickl${m.options.length > 30 ? ' long' : ''}">${[...new Set([...m.options, ...on])].map(o => `<label><input type="checkbox" value="${esc(o)}" ${typeof attrs === 'function' ? attrs(o) : attrs}${on.includes(o) ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></details>`;
  // The menu called Keywords is special: choices the rules know are the real keywords, the rest are labels on the card.
  const KWID = 'keywords', bare = x => String(x).toLowerCase().replace(/[\s_-]/g, ''), RULE = { combo: 'combo', clash: 'clash', surge: 'surge', ...Object.fromEntries(Cards.KEYS.map(k => [k, k])) };
  const kwMenu = () => { const m = menus.find(m => m.id === KWID) || { id: KWID, name: 'Keywords', options: [] }, l = [...m.options], have = new Set(l.map(bare)); for (const v of [...Object.keys(RULE).map(k => Cards.KEYTEXT[k] || Cards.cap(k)), ...kws.map(k => k.name)]) if (!have.has(bare(v))) { have.add(bare(v)); l.push(v); } return { ...m, options: l }; };
  const voidNums = sv => ({ ...Object.fromEntries(Array.from({ length: Math.max(10, +sv || 0) }, (_, i) => [i + 1, String(i + 1)])), X: 'X, the chain links I control' });
  const works = v => RULE[bare(v)] || (KEYWORDS[slug(v)] && KEYWORDS[slug(v)].rules.length);
  const shows = (m, type) => m.id !== R.WEAPON.id || type === 'weapon'; // only a weapon has a weapon type
  const plain = () => menus.filter(m => m.id !== KWID), hasKw = (o, c, v) => { const k = RULE[bare(v)]; return k === 'combo' ? c.combo : k === 'clash' ? c.clash : k === 'surge' ? c.surge : k ? c.kw.includes(k) : tagsOf(o, KWID).includes(v); };
  function kwForm(o, c, type) { // type 'hero' has labels only
    const m = kwMenu(), combo = ['attack', 'weapon'].includes(type), use = m.options.filter(v => { const k = RULE[bare(v)]; return !k || (type !== 'hero' && (k !== 'combo' || combo) && (k !== 'surge' || ['action', 'instant'].includes(type))); });
    const on = use.filter(v => hasKw(o, c, v)).concat(tagsOf(o, KWID).filter(v => !RULE[bare(v)] && !use.includes(v)));
    return boxes({ ...m, options: use }, on, 'None', v => { const k = RULE[bare(v)]; return k ? `class="rule" id="${['combo', 'clash', 'surge'].includes(k) ? 'x-' + k : 'e-k-' + k}"` : `${works(v) ? 'class="rule" ' : ''}data-tag="${KWID}"`; }) + '<div id="e-nums" class="f w"></div>' + (type === 'hero' ? '' : '<p class="hint kwh">Gold keywords work in a duel. The others only show on the card until you write their rules under Keywords in the workshop.</p>');
  }
  document.addEventListener('input', e => { if (!e.target.classList || !e.target.classList.contains('pickq')) return; const q = bare(e.target.value); e.target.parentElement.querySelectorAll('.pickl label').forEach(l => { l.hidden = !bare(l.textContent).includes(q); }); });
  const ticked = box => [...box.querySelectorAll('input:checked')].map(i => i.value);
  document.addEventListener('change', e => { const d = e.target.closest && e.target.closest('.pickm'); if (d) d.querySelector('summary b').textContent = ticked(d).join(', ') || d.dataset.none; });
  function libPart() {
    const all = [...pool().values()], nums = k => Object.fromEntries([['', 'Any'], ...[...new Set(all.map(o => o[k]).filter(v => v !== undefined && v !== null && v !== ''))].map(Number).sort((a, b) => a - b).map(n => ['=' + n, String(n)])]), S = (f, l, o, v) => `<label>${l}<select data-f="${esc(f)}">${opts(o, v)}</select></label>`;
    return `<div class="bt"><button id="l-new" class="go"${loaded ? '' : ' disabled'}>Create a card</button>${cutting ? '' : `<button id="l-del"${loaded ? '' : ' disabled'}>Delete cards</button>`}${missing().length ? `<button id="l-back">Bring back ${missing().length} built-in card${missing().length > 1 ? 's' : ''}</button>` : ''}</div>
      <div class="f" style="margin:10px 0"><label class="w">Add cards to<select id="l-into">${opts({ '': 'No deck, just looking', ...Object.fromEntries(Object.values(raw).map(d => [d.id, d.deck])), '+': 'A new deck' }, into)}</select></label>${into && raw[into] ? `<label class="w">Put them in<select id="l-spot">${opts({ main: 'Main deck', side: 'Sideboard' }, spot)}</select></label>` : ''}</div>
      ${into && raw[into] ? `<p><b id="s-sum2">${summary(raw[into])}</b></p>` : ''}
      <div class="f"><label class="w">Search<input id="l-q" type="search" placeholder="Name or card text" autocapitalize="off" value="${esc(F.q)}"></label></div>
      <details id="l-filters"${filtersOpen ? ' open' : ''}><summary><span>Filters</span><b>${esc(filtersOn())}</b></summary><div class="f three">
      ${[...plain(), R.HANDS, kwMenu()].map(m => boxes(m, F.tags[m.id] || [], 'Any', `data-f="tag:${esc(m.id)}"`)).join('')}
      ${boxes({ name: 'Type', options: Object.values(FTYPES) }, F.type.map(k => FTYPES[k]), 'Any', 'data-f="type"')}${S('color', 'Color', { '': 'Any', '=1': 'Red', '=2': 'Yellow', '=3': 'Blue', '=0': 'None' }, F.color)}
      ${S('cost', 'Cost', nums('cost'), F.cost)}${S('power', 'Attack', nums('power'), F.power)}${S('defense', 'Defense', nums('defense'), F.defense)}
      ${S('from', 'Show', { '': 'All cards', mine: 'My cards', built: 'Built-in cards' }, F.from)}${S('sort', 'Sort by', { name: 'Name', cost: 'Cost', power: 'Attack', new: 'Newest' }, F.sort)}</div></details>
      <p class="lres"><span id="l-count"></span> <button id="l-clear">Clear filters</button></p><div id="l-grid"></div>${cutting ? '<div id="l-cut"></div>' : ''}
      <details id="l-menus"><summary>Your drop-down menus</summary><p>Each menu shows up when you create a card and in the filters above. You can check one or more boxes in each. Write one choice per line.</p>
      ${menus.concat({ id: '', name: '', options: [] }).map(m => `<div class="f mn"><label class="w">${m.id ? 'Menu name' : 'New menu name'}<input value="${esc(m.name)}" autocapitalize="words"></label><label class="w">Choices<textarea>${esc(m.options.join('\n'))}</textarea></label><button data-menu="${esc(m.id || '+')}" class="${m.id ? '' : 'w go'}">${m.id ? 'Save menu' : 'Add this menu'}</button>${m.id && ![R.WEAPON.id, R.TALENT.id].includes(m.id) ? `<button data-menu="${esc(m.id)}" data-cutmenu="1">Delete menu</button>` : ''}</div>`).join('')}</details>`;
  }
  // ---- keywords: what each one does, written with the same rules as a card ----
  const KWDOC = 'zz-keywords'; let kws = [], kwMsg = '', kwq = '';
  function buildKws(l) { for (const k in KEYWORDS) delete KEYWORDS[k]; kws = l; for (const o of kws) Cards.defineKeyword(o); }
  const rebuild = () => { buildTokens(toks); for (const d of Object.values(raw)) try { build(d); } catch { } defineLib(); };
  async function keepKws(l) { if (!safe) throw Error(UNSAFE); const was = kws; buildKws(l); try { await Store.saveDeck({ id: KWDOC, deck: 'Keywords', keywords: l }); } catch (x) { buildKws(was); throw x; } rebuild(); }
  const kwSays = v => { const k = RULE[bare(v)], d = KEYWORDS[slug(v)]; return k === 'combo' ? 'Built in. Each card says which attack it follows and what it gets.' : k === 'clash' ? 'Built in. Both players reveal their top card and the higher power wins. Each card says when it clashes and what the winner gets.' : k === 'surge' ? 'Built in. For spells: something extra happens if it deals more arcane damage than a number. Each card has its own number and says what happens.' : k ? 'Built in. ' + Cards.HELP[k].replace(/^[^:]+: /, '').replace(/^./, x => x.toUpperCase()) : d && d.rules.length ? R.text(d.rules, 'keyword') : ''; };
  function kwPart() {
    const all = kwMenu().options.slice().sort((a, b) => a.localeCompare(b)), n = all.filter(works).length;
    return `<h3>Keywords</h3>${kwMsg ? `<p role="status"><b>${esc(kwMsg)}</b></p>` : ''}<p>Write what a keyword does once, and every card that has it follows it. ${n} of ${all.length} work in a duel so far.</p>
      <div class="bt" style="margin-bottom:12px"><button id="k-new" class="go"${loaded ? '' : ' disabled'}>Add a keyword</button></div><div class="f"><label class="w">Find<input id="k-q" type="search" autocapitalize="off" value="${esc(kwq)}"></label></div>
      <div id="k-list">${all.map(v => { const t = kwSays(v), own = !RULE[bare(v)]; return `<div class="fxr${works(v) ? ' on' : ''}" data-word="${esc(bare(v))}"><span><b>${esc(v)}</b><br>${t ? rich(t) : '<small>No rules yet.</small>'}</span>${own ? `<button data-word="${esc(v)}">${t ? 'Change' : 'Write rules'}</button>` : ''}</div>`; }).join('')}</div>`;
  }
  const sift = () => { const q = bare(kwq); for (const r of document.querySelectorAll('#k-list .fxr')) r.hidden = !r.dataset.word.includes(q); };
  function editKw(name) { // no name: a new keyword
    const d = name && KEYWORDS[slug(name)], had = d ? d.rules : [];
    UI.sheet(`<div class="box ed"><h3>${name ? esc(name) : 'New keyword'}</h3>${name ? '' : '<div class="f"><label class="w">Name<input id="k-name" autocapitalize="words"></label></div>'}<h4>What it does</h4><div id="k-rules"></div>
      <p class="hint">For a keyword with a number, such as Ward 3, tick "Use the keyword's number (X)" on an effect. Each card then asks for its own number.</p><button class="go" id="k-save">Save keyword</button><p id="k-msg" role="status"></p>${kws.some(k => slug(k.name) === slug(name || '')) ? '<button id="k-del">Remove its rules</button>' : ''}<button data-do="shut">Close</button></div>`);
    const b = builder($('k-rules'), 'keyword', had), no = t => { $('k-msg').textContent = t; };
    const save = async (l, t) => { no('Saving'); try { await keepKws(l); } catch (x) { return no('Not saved. ' + x.message); } UI.shut(); kwMsg = t; render(); };
    $('k-save').onclick = () => {
      const n = name || $('k-name').value.trim().slice(0, 40), rest = kws.filter(k => slug(k.name) !== slug(n)); if (!slug(n)) return no('Give the keyword a name.'); if (!name && kwMenu().options.some(v => bare(v) === bare(n))) return no('That keyword is already in your list.'); if (!b.done()) return;
      const rules = R.slim(b.get()); save([...rest, { name: n, x: /"-?X"/.test(JSON.stringify(rules)), rules }], `Saved: ${n}.`);
    };
    if ($('k-del')) $('k-del').onclick = e => { if (e.target.textContent !== 'Tap again') { e.target.textContent = 'Tap again'; return; } save(kws.filter(k => slug(k.name) !== slug(name)), `${name} has no rules now.`); };
  }
  // The rule builder with everything a rule may point at: attacks, cards, tokens and the player's own menus.
  const typesOf = o => [o.type || 'attack', ...list(o.also)];
  const builder = (el, type, rules, change, state, norm, types) => Builder.mount(el, { type, types, rules, change, state, norm, names: attackNames(), cards: [...new Set([...pool().values()].filter(o => grp(o) === 'm').concat(toks.filter(o => o.kind === 'card')).map(o => o.name))].sort(), tokens: allTokens().map(t => [t.k, t.o.name + (t.own ? '' : ' (built in)')]), menus: [...plain(), R.HANDS, kwMenu()] });
  // What the folded filters are set to, so nothing is hidden by surprise.
  let filtersOpen = false; const COLOR = { 1: 'Red', 2: 'Yellow', 3: 'Blue', 0: 'No color' };
  const filtersOn = () => [...Object.values(F.tags).flat(), ...F.type.map(k => FTYPES[k]), COLOR[F.color], ...[['cost', 'Cost'], ['power', 'Attack'], ['defense', 'Defense']].map(([k, t]) => F[k] && `${t} ${F[k]}`), { mine: 'My cards', built: 'Built-in cards' }[F.from], { cost: 'By cost', power: 'By attack', new: 'Newest first' }[F.sort]].filter(Boolean).join(', ') || 'None set';
  document.addEventListener('toggle', e => { if (e.target.id === 'l-filters') filtersOpen = e.target.open; }, true);
  function filterBy(el) { const k = el.dataset.f; if (el.id === 'l-q') F.q = el.value; else if (k.startsWith('tag:')) F.tags[k.slice(4)] = ticked(el.closest('.pickm')); else if (k === 'type') { const l = ticked(el.closest('.pickm')); F.type = Object.keys(FTYPES).filter(t => l.includes(FTYPES[t])); } else F[k] = el.value; shownMax = 60; $('l-filters').querySelector('summary b').textContent = filtersOn(); renderLib(); }
  const goneHero = o => o.type === 'hero' && ['isolde', 'gorrum'].some(k => Cards.replaced(k) && DB[DECKS[k].hero].name === o.name);
  function found() {
    const q = F.q.toLowerCase().trim(), num = (v, w) => w === '' || (v !== undefined && v !== null && v !== '' && +v === +w), out = [];
    let i = 0; for (const [k, o] of pool()) {
      i++; const c = DB['lib--' + k]; if (!c || goneHero(o)) continue;
      if (!ofType(c)) continue; if (F.color !== '' && (pitchOf(o) !== +F.color || grp(o) !== 'm')) continue;
      if (!num(o.cost, F.cost) || !num(o.power, F.power) || !num(o.defense, F.defense)) continue;
      if (F.from && (F.from === 'mine') !== lib.has(k)) continue;
      if ([...plain(), R.HANDS, kwMenu()].some(m => (F.tags[m.id] || []).length && !(m.id === KWID ? F.tags[KWID].some(v => hasKw(o, c, v)) : (m === R.HANDS ? c.tags.hands || [] : tagsOf(o, m.id)).some(v => F.tags[m.id].includes(v))))) continue;
      if (q && !(o.name + ' ' + c.text + ' ' + (o.note || '')).toLowerCase().includes(q)) continue; out.push([k, o, c, i]);
    }
    for (const { k, o, c, own } of allTokens()) { // tokens are listed too, but no deck holds them
      if (!ofType(c, 1)) continue; if (F.color !== '') continue;
      if (!num(o.cost, F.cost) || !num(o.power, F.power) || !num(o.defense, F.defense) || (F.from && (F.from === 'mine') !== own)) continue;
      if ([...plain(), R.HANDS, kwMenu()].some(m => (F.tags[m.id] || []).length && !(m.id === KWID && F.tags[KWID].some(v => hasKw(o, c, v))))) continue;
      if (q && !(o.name + ' token ' + c.text + ' ' + (o.note || '')).toLowerCase().includes(q)) continue; out.push([k, o, c, own ? ++i : 0, 1]);
    }
    const by = { name: () => 0, cost: (a, b) => (a[1].cost || 0) - (b[1].cost || 0), power: (a, b) => (b[1].power || 0) - (a[1].power || 0), new: (a, b) => b[3] - a[3] }[F.sort];
    return out.sort((a, b) => by(a, b) || a[1].name.localeCompare(b[1].name) || pitchOf(a[1]) - pitchOf(b[1]));
  }
  function renderLib() {
    const l = found().filter(x => !cutting || !x[4]), d = !cutting && raw[into]; if (cutting) cutBar(); $('l-count').textContent = l.length === 1 ? '1 card' : l.length + ' cards';
    $('l-grid').innerHTML = `<div class="grid">${l.slice(0, shownMax).map(([k, o, c, , t]) => t ? tile(c, `data-tok="${esc(k)}"`, '<div class="qty"><b class="tk">Token</b></div>') : tile(c, `data-lib="${esc(k)}"`, cutting ? `<span class="cutm" data-cut="${esc(k)}" aria-hidden="true">${cutting.has(k) ? '\u2713' : ''}</span>` : d ? stepper(d, o, spot === 'side') : '')).join('')}</div>` + (l.length > shownMax ? '<button id="l-more" style="width:100%;margin-top:10px">Show more</button>' : l.length ? '' : '<p>No card fits. Clear a filter, or create the card.</p>');
  }
  async function saveMenu(b) {
    const id = b.dataset.menu, box = b.closest('.mn'), name = box.querySelector('input').value.trim().slice(0, 30), options = [...new Set(box.querySelector('textarea').value.split(/\n|,/).map(x => x.trim()).filter(Boolean))].slice(0, 200); let next;
    if (b.dataset.cutmenu) { if (b.textContent !== 'Tap again') { b.textContent = 'Tap again'; return; } next = menus.filter(m => m.id !== id); }
    else { if (!slug(name) || !options.length) return say('Give the menu a name and at least one choice.'); let nid = id; if (id === '+') { nid = slug(name); let i = 2; while (menus.some(m => m.id === nid)) nid = slug(name) + '-' + i++; } next = id === '+' ? [...menus, { id: nid, name, options }] : menus.map(m => m.id === id ? { id, name, options } : m); }
    try { if (!safe) throw Error(UNSAFE); await Store.saveDeck({ id: MENUID, deck: 'Menus', menus: next }); menus = next; for (const k in F.tags) { const m = k === KWID ? kwMenu() : menus.find(m => m.id === k); F.tags[k] = m ? F.tags[k].filter(v => m.options.includes(v)) : []; } say(b.dataset.cutmenu ? 'Menu deleted.' : `${name} is now a menu for your cards.`); $('l-menus').open = true; } catch (x) { say('Not saved. ' + x.message); }
  }
  // The face-down picture: the built-in design, or the player's own upload.
  // The two backgrounds that can be the player's own picture: the main screen and the duel. Alive sets either one moving.
  const own = (key, ls, css, box, name, amt, on) => {
    const g = { key, name, pos: 50, url: () => Store.urls[key] }, live = Alive.Live($(box), { ask: () => g.pos / 100, amt });
    g.place = v => { g.pos = v; document.documentElement.style.setProperty(css, v + '%'); }; g.keep = v => { g.place(v); try { v === 50 ? localStorage.removeItem(ls) : localStorage.setItem(ls, v); } catch { } };
    g.show = async () => { const u = g.url(); if (!u) { $(box).hidden = true; on(false); return live.set(null); } const ok = await live.set(u); if (g.url() !== u) return; $(box).hidden = !ok; on(ok); };
    try { const v = parseInt(localStorage.getItem(ls), 10); if (v >= 0 && v <= 100) g.pos = v; } catch { } g.place(g.pos); return g;
  };
  // Remembered here too, so the painted scenes don't flash by before the player's own picture has loaded.
  const mine = v => { document.documentElement.classList.toggle('ownmenu', v); try { v ? localStorage.setItem('cf-menuown', '1') : localStorage.removeItem('cf-menuown'); } catch { } };
  try { if (localStorage.getItem('cf-menuown')) mine(true); } catch { }
  const BGS = [own('zz-menu-scene', 'cf-menupic', '--menupic', 'mypic', 'Main screen', 1, mine), own('zz-duel-scene', 'cf-scene', '--scene', 'scene', 'Duel background', .7, v => UI.picture(v))];
  const bgPart = (g, i) => `<div class="look bg"><div class="scenebox"${i ? '' : ' style="--scene:var(--menupic)"'}>${g.url() ? `<div class="scenepic"><img src="${esc(g.url())}" alt="Your picture"></div>` : '<span>No picture yet</span>'}</div><div><p><b>${g.name}</b></p><p>Your picture gets moving light, mist and sparks in its own colors.</p><div class="bt"><label class="up">Choose picture<input type="file" data-bgart="${i}" accept="image/*"></label>${g.url() ? `<button data-bgoff="${i}">Use the original</button>` : ''}</div></div>${g.url() ? `<label class="slide">Move the picture<input type="range" data-bgpos="${i}" min="0" max="100" value="${g.pos}"></label>` : ''}</div>`;
  const BACK = 'zz-card-back', showBack = () => { const u = Store.urls[BACK], r = document.documentElement.style; u ? r.setProperty('--back', `url("${u}")`) : r.removeProperty('--back'); };
  // The card font: the file the player added, or Amanda Std when this device has it installed. Without either, cards keep the built-in fonts.
  const FONT = 'zz-card-font'; let fontOn = null;
  async function showFont() {
    const u = Store.urls[FONT], root = document.documentElement, add = src => new FontFace('Kodachi Card', src).load();
    let f = null;
    if (u) f = await add(`url("${u}")`).catch(() => fetch(u).then(r => r.arrayBuffer()).then(add)).catch(() => null);
    else f = await add('local("Amanda Std"), local("Amanda Std Regular"), local("AmandaStd"), local("AmandaStd-Regular")').catch(() => null);
    if (u !== Store.urls[FONT]) return;
    if (fontOn) document.fonts.delete(fontOn);
    fontOn = f; if (f) document.fonts.add(f); root.classList.toggle('cf', !!f);
  }
  const fontPart = () => `<div class="look font"><div class="cfs" aria-hidden="true"><b>Aa</b><span>3 4 7</span></div><div><p><b>Card font</b></p><p>${Store.urls[FONT] ? fontOn ? 'Your font is on every card, and on the card text and numbers in a duel.' : 'Your font could not be loaded. Choose the file again.' : fontOn ? 'Amanda Std is installed on this device, so cards use it here.' : 'Add a font file you own, like Amanda Std Regular (.otf or .ttf). Cards, card text and duel numbers will use it.'}</p><div class="bt"><label class="up">Choose font file<input type="file" id="s-font"></label>${Store.urls[FONT] ? '<button id="s-font-clear">Use the original</button>' : ''}</div></div></div>`;
  const pitchOf = o => PITCH[String(o.pitch).toLowerCase()] || +o.pitch || 0;
  // A built-in deck stays as it is; editing happens on a copy in the same form as an imported file.
  function copyDeck(k) {
    const d = DECKS[k], out = id => { const c = DB[id], o = { name: c.name, type: c.type, cost: c.cost }; if (c.imageUrl) o.imageUrl = c.imageUrl; if (c.pitch) o.pitch = c.pitch; if (c.power) o.power = c.power; if (c.def !== null) o.defense = c.def; if (c.hands) o.hands = c.hands; if (c.kw.length) o.keywords = c.kw.slice(); if (c.own.length) o.rules = R.slim(c.own); return o; };
    const h = DB[d.hero], hero = { ...out(d.hero), title: h.sub, life: h.life, intellect: h.int, figure: h.figure }; let n = 'My ' + d.name, i = 2; while (DECKS['my-' + slug(n)]) n = `My ${d.name} ${i++}`;
    return { deck: n, id: 'my-' + slug(n), from: k, hero, gear: d.gear.map(out), cards: [...new Set(d.main)].map(id => ({ ...out(id), count: d.main.filter(x => x === id).length })) };
  }
  async function keep(d) { const old = raw[d.id]; let w; try { w = build(d); } catch (e) { if (old) build(old); throw e; } d = raw[d.id]; await Store.saveDeck(d); absorb(d); await saveLib(); return w; }
  // ---- the card database ----
  // lib holds the player's own cards by key; built holds the cards that come with the game. A card is the same card everywhere:
  // decks keep a copy of each card they use, and saving a card brings every copy up to date.
  const MENUID = 'zz-menus', LIBID = 'zz-cards-', UNSAFE = 'Your saved cards have not loaded, so nothing can be saved. Reload the page first.', PER = 150;
  let lib = new Map(), built = null, safe = false, shards = [];
  // Built-in cards the player deleted. They only leave the database, and can be brought back.
  const GONEID = 'zz-gone'; let gone = new Set(), goneKept = '[]';
  const missing = () => [...gone].filter(k => builtIn().has(k) && !lib.has(k));
  const grp = o => o.type === 'hero' ? 'h' : GEAR.includes(o.type) ? 'g' : 'm';
  const keyOf = o => grp(o) + ':' + slug(o.name) + (grp(o) === 'm' && pitchOf(o) ? '-' + pitchOf(o) : '');
  const strip = (o, type) => { const { count, ...r } = JSON.parse(JSON.stringify(o)); r.type = String(r.type || type || 'attack').toLowerCase().replace(/[\s_-]/g, ''); return r; };
  const parts = d => [strip(d.hero, 'hero'), ...list(d.gear).map(o => strip(o, 'weapon')), ...list(d.cards).map(o => strip(o, 'attack')), ...list(d.side).map(o => strip(o, 'attack'))].map((o, i) => (i ? o : { ...o, type: 'hero' }));
  const builtIn = () => { if (!built) { built = new Map(); for (const k of ['isolde', 'gorrum']) for (const o of parts(copyDeck(k))) built.set(keyOf(o), o); } return built; };
  const pool = () => new Map([...[...builtIn()].filter(([k]) => !gone.has(k)), ...lib]);
  const flat = o => JSON.stringify(Object.entries(o).filter(([, v]) => !(v === '' || v === undefined || (Array.isArray(v) && !v.length))).sort((a, b) => a[0] < b[0] ? -1 : 1));
  function absorb(d) { for (const o of parts(d)) { const k = keyOf(o), b = builtIn().get(k); if (gone.has(k)) { gone = new Set(gone); gone.delete(k); } if (!lib.has(k) && !(b && flat(b) === flat(o))) lib.set(k, o); } defineLib(); }
  let libIds = [];
  function defineLib() { for (const i of libIds) delete DB[i]; libIds = []; for (const [k, o] of pool()) { const t = mkCard(o, o.type, 'Card', 'lib-tmp--', []), c = DB[t]; delete DB[t]; c.id = 'lib--' + k; DB[c.id] = c; libIds.push(c.id); } }
  async function saveLib() {
    if (!safe) throw Error(UNSAFE); const all = [...lib.values()], n = Math.ceil(all.length / PER);
    for (let i = 0; i < n; i++) { const cards = all.slice(i * PER, i * PER + PER), j = JSON.stringify(cards); if (j === shards[i]) continue; await Store.saveDeck({ id: LIBID + i, deck: 'Cards', cards }); shards[i] = j; }
    while (shards.length > n) { await Store.dropDeck(LIBID + (shards.length - 1)); shards.pop(); }
    const g = JSON.stringify([...gone]); if (g !== goneKept) { await Store.saveDeck({ id: GONEID, deck: 'Deleted cards', keys: [...gone] }); goneKept = g; }
  }
  // Changes the database and any decks together; if saving fails, both go back to how they were.
  async function commit(nl, ds, ng = gone) {
    if (!safe) throw Error(UNSAFE); const old = lib, og = gone, was = ds.map(d => raw[d.id]); let warn = [];
    const back = () => { lib = old; gone = og; was.forEach(d => { if (d) build(d); }); defineLib(); };
    try { lib = nl; gone = ng; warn = ds.flatMap(d => build(d)); defineLib(); for (const d of ds) await Store.saveDeck(raw[d.id]); await saveLib(); } catch (x) { back(); throw x; }
    return warn;
  }
  // ---- deleting cards ----
  const nameOf = o => o.name + (pitchOf(o) && grp(o) === 'm' ? ` (${['', 'red', 'yellow', 'blue'][pitchOf(o)]})` : ''), holds = (d, k) => parts(d).some(o => keyOf(o) === k), and = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l.join('');
  // What deleting these would do: ok, the ones that can go, and a sentence for the player. A deck cannot lose its hero.
  function delPlan(keys) {
    const all = Object.values(raw), p = pool(), led = keys.filter(k => k[0] === 'h' && all.some(d => holds(d, k))); let ok = keys.filter(k => p.has(k) && !led.includes(k)); const say = [];
    for (const k of led) say.push(`${p.get(k).name} leads ${and(all.filter(d => holds(d, k)).map(d => d.deck))}. Give that deck another hero or delete it first.`);
    if (ok.some(k => k[0] === 'h') && ![...p].some(([k, o]) => k[0] === 'h' && !ok.includes(k) && !goneHero(o))) { ok = ok.filter(k => k[0] !== 'h'); say.push('Keep at least one hero, so you can start new decks.'); }
    const inn = all.filter(d => ok.some(k => has(d, k) || inSide(d, k))).map(d => d.deck); if (inn.length) say.push(`${ok.length > 1 ? 'Some of these are' : 'It is'} in ${and(inn)}, and will come out of there too.`);
    const mine = ok.filter(k => lib.has(k) && !builtIn().has(k)).length; if (mine) say.push(`Deleting ${mine === ok.length ? (mine > 1 ? 'these' : 'it') : `the ${mine > 1 ? mine + ' cards' : 'card'} you made`} cannot be undone.`); if (mine < ok.length) say.push('Built-in cards can be brought back later.');
    return { ok, say: say.join(' ') };
  }
  async function cutCards(keys) {
    await flush(); const { ok } = delPlan(keys), out = o => ok.includes(keyOf(o)), names = ok.map(k => nameOf(pool().get(k))), nl = new Map([...lib].filter(([k]) => !ok.includes(k))), ng = new Set([...gone, ...ok.filter(k => builtIn().has(k))]);
    const ds = Object.values(raw).filter(d => ok.some(k => holds(d, k))).map(d => { const q = JSON.parse(JSON.stringify(d)); q.gear = list(q.gear).filter(o => !out({ type: 'weapon', ...o })); q.cards = list(q.cards).filter(o => !out({ type: 'attack', ...o })); if (q.side) q.side = list(q.side).filter(o => !out({ type: 'attack', ...o })); return q; });
    await commit(nl, ds, ng); return `${names.length > 4 ? names.length + ' cards' : and(names)} deleted.${ds.length ? ` ${and(ds.map(d => d.deck))} changed too.` : ''}`;
  }
  let cutting = null, sure = false; // the cards ticked for deleting, while the player is choosing them
  function cutBar() { const el = $('l-cut'); if (!el) return; const { ok, say } = delPlan([...cutting]), n = ok.length; el.innerHTML = `<p role="status">${cutting.size ? esc(say) : 'Tap the cards you want to delete.'}</p><div class="bt"><button id="l-cutgo" class="go"${n ? '' : ' disabled'}>${sure ? `Tap again to delete ${n}` : `Delete ${n || ''} card${n === 1 ? '' : 's'}`.replace('  ', ' ')}</button><button id="l-cutno">Cancel</button></div>`; }
  // ---- building a deck ----
  // Puts a piece of gear into the deck, making room for it the way a player would. Returns what else changed, or { no } when it cannot go in.
  function equip(d, o) {
    const l = list(d.gear), t = o.type, of = x => x.type || 'weapon', W = l.filter(x => of(x) === 'weapon'), off = l.filter(x => of(x) === 'offhand'), one = x => +x.hands === 1, same = x => keyOf({ type: 'weapon', ...x }) === keyOf(o), rest = l.filter(x => !['weapon', 'offhand'].includes(of(x)));
    const set = (w, h) => { d.gear = [...w, ...h, ...rest]; const gone = [...W, ...off].filter(x => !w.includes(x) && !h.includes(x)); return gone.length ? `${gone.map(x => x.name).join(' and ')} came out to make room for ${o.name}.` : ''; };
    if (t === 'weapon') {
      if (!one(o) || !W.every(one)) return set([o], one(o) ? off : []);
      if (W.length + off.length < 2) return set([...W, o], off); const kept = W.find(same);
      return kept ? W.every(same) && W.length > 1 ? '' : set([kept, o], []) : set([...W.slice(0, -1), o], off);
    }
    if (t === 'offhand') {
      if (!W.length) return { no: `An off-hand goes next to a 1H weapon. Equip a 1H weapon first, then ${o.name}.` };
      if (!one(W[0])) return { no: +W[0].hands === 2 ? `${W[0].name} is a 2H weapon, so there is no free hand for ${o.name}. Equip a 1H weapon first.` : `${W[0].name} is not marked as 1H or 2H yet. Tap it, set Hands to 1H, and then equip ${o.name}.` };
      return set(W.slice(0, 1), [o]);
    }
    d.gear = [...l.filter(x => of(x) !== t), o]; return '';
  }
  // Adding a piece never takes another one out. With no free place for it, it goes to the sideboard. Returns what to tell the player.
  function wear(d, o) {
    const k = keyOf(o), q = { ...d, gear: list(d.gear).slice() }, res = equip(q, o), one = o.type !== 'weapon', swap = ` To swap, open the deck and tap \u2191 Main deck under ${o.name}.`;
    if (!res.no && q.gear.length > list(d.gear).length) { d.gear = q.gear; if (one && inSide(d, k)) sideBy(d, o, -1); return ''; }
    const full = list(d.gear).filter(x => !q.gear.includes(x)).map(x => x.name), why = res.no || (full.length ? `${full.join(' and ')} ${full.length > 1 ? 'stay' : 'stays'} equipped.` : '');
    if (one && inSide(d, k)) return `${why} ${o.name} is already in the sideboard.${res.no ? '' : swap}`;
    sideBy(d, o, 1); return `${why} ${o.name} went to the sideboard.${res.no ? '' : swap}`;
  }
  const hint = t => UI.sheet(`<div class="box"><h3>Equipment</h3><p>${esc(t)}</p><button class="go" data-do="shut">OK</button></div>`);
  // The sideboard is one list for cards and equipment alike, each with its count.
  const sideAt = (d, k) => list(d.side).findIndex(o => keyOf({ type: 'attack', ...o }) === k), inSide = (d, k) => { const i = sideAt(d, k); return i < 0 ? 0 : copiesIn(d.side[i]); };
  function sideBy(d, o, by) { const i = sideAt(d, keyOf(o)); if (i < 0) d.side = [...list(d.side), { ...strip(o), count: Math.max(0, by) }]; else d.side[i].count = Math.max(0, Math.min(40, copiesIn(d.side[i]) + by)); }
  const has = (d, k) => { if (k[0] === 'g') return list(d.gear).filter(o => keyOf({ type: 'weapon', ...o }) === k).length; const o = [{ ...d.hero, type: 'hero' }, ...list(d.gear), ...list(d.cards)].find((o, i) => keyOf(i ? { type: 'attack', ...o } : o) === k); return o ? (k[0] === 'm' ? +(o.count ?? 1) : 1) : 0; };
  const objOf = (d, c) => parts(d).find(o => slug(o.name) === slug(c.name) && (grp(o) !== 'm' || pitchOf(o) === c.pitch) && (grp(o) === 'h') === (c.type === 'hero'));
  let due = null, late = 0; // the deck waiting to be saved: quick taps are saved together
  async function flush() { clearTimeout(late); const d = due; if (!d) return; due = null; try { await saveLib(); await Store.saveDeck({ ...d, cards: list(d.cards).filter(o => +(o.count ?? 1) > 0), ...(d.side ? { side: list(d.side).filter(o => copiesIn(o) > 0) } : null) }); } catch (x) { say('That change could not be saved. ' + x.message); } }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  // Keeps a changed deck: in play right away, saved a moment later. False when it cannot be.
  function hold(d) {
    try { build(d); } catch (x) { build(raw[d.id]); say(x.message); return false; }
    if (due && due.id !== d.id) flush(); due = d; clearTimeout(late); late = setTimeout(flush, 700); return true;
  }
  // Moves one copy between the main deck and the sideboard. Equipment that has to make room goes to the sideboard, not away.
  function move(k, to) {
    if (!safe) return say(UNSAFE); const d = JSON.parse(JSON.stringify(raw[view] || null)); if (!d) return; const o = parts(d).find(x => keyOf(x) === k), g = k[0]; if (!o || g === 'h' || !(to === 'side' ? has(d, k) : inSide(d, k))) return; let note = '';
    const gk = x => keyOf({ type: 'weapon', ...x }), at = list(d.cards).findIndex(x => keyOf({ type: 'attack', ...x }) === k);
    if (to === 'side') { if (g === 'g') { const i = list(d.gear).map(gk).lastIndexOf(k); d.gear = d.gear.filter((_, j) => j !== i); } else d.cards[at].count = copiesIn(d.cards[at]) - 1; sideBy(d, o, 1); }
    else if (g === 'g') {
      const was = list(d.gear).slice(), n = has(d, k), res = equip(d, o); if (res.no) return hint(res.no); if (has(d, k) <= n) return hint(`${o.name} is already equipped.`);
      const left = list(d.gear).map(gk), out = was.filter(x => { const i = left.indexOf(gk(x)); if (i < 0) return true; left.splice(i, 1); return false; }); for (const x of out) sideBy(d, strip(x, 'weapon'), 1);
      if (out.length) note = `${out.map(x => x.name).join(' and ')} went to the sideboard to make room for ${o.name}.`; sideBy(d, o, -1);
    } else { if (at < 0) d.cards = [...list(d.cards), { ...strip(o), count: 1 }]; else { if (copiesIn(d.cards[at]) >= 40) return hint('A deck holds 40 of one card at most.'); d.cards[at].count = copiesIn(d.cards[at]) + 1; } sideBy(d, o, -1); }
    if (hold(d)) { render(); if (note) hint(note); }
  }
  function bump(k, by, side) {
    const id = tab === 'cards' ? into : view, d = JSON.parse(JSON.stringify(raw[id] || null)); if (!d) return; if (!safe) return say(UNSAFE);
    const o = parts(d).find(x => keyOf(x) === k) || pool().get(k), g = k[0]; let note = ''; if (!o) return;
    if (side) { if (g === 'h') return; sideBy(d, o, by); } else if (g === 'h') d.hero = o; else if (g === 'g') { if (by > 0) { note = wear(d, o); } else { const at = list(d.gear).map(x => keyOf({ type: 'weapon', ...x })).lastIndexOf(k); d.gear = list(d.gear).filter((_, i) => i !== at); } }
    else { const at = list(d.cards).findIndex(x => keyOf({ type: 'attack', ...x }) === k); if (at < 0) d.cards = [...list(d.cards), { ...strip(o), count: Math.max(0, by) }]; else d.cards[at].count = Math.max(0, Math.min(40, +(d.cards[at].count ?? 1) + by)); }
    if (!hold(d)) return; if (note) { if (tab === 'decks') render(); hint(note); }
    for (const el of $('shop').querySelectorAll('.qty[data-k]')) if (g === 'm' ? el.dataset.k === k : el.dataset.k[0] === g) { const p = parts(d).concat([...pool().values()]).find(x => keyOf(x) === el.dataset.k); if (p) el.outerHTML = stepper(d, p, !!el.dataset.side); }
    for (const el of $('shop').querySelectorAll('[data-sec]')) el.textContent = secCount(DECKS[d.id], ...el.dataset.sec.split('-'));
    for (const i of ['s-sum', 's-sum2']) if ($(i)) $(i).textContent = summary(d); if ($('s-play')) $('s-play').disabled = !!DECKS[d.id].draft;
  }
  const freeDeck = n => { let name = n, i = 2; while (raw['my-' + slug(name).slice(0, 40)]) name = `${n} ${i++}`; return name; };
  function newDeck() {
    const heroes = [...pool().values()].filter(o => o.type === 'hero' && !goneHero(o));
    UI.sheet(`<div class="box"><h3>New deck</h3><div class="f"><label class="w">Deck name<input id="n-name" autocapitalize="words" value="${esc(freeDeck('My deck'))}"></label><label class="w">Hero<select id="n-hero">${heroes.map(o => `<option value="${esc(keyOf(o))}">${esc(o.name)}</option>`).join('')}</select></label></div><p>Next you pick its equipment and cards from the database. It shows on the main screen right away, and you can play it once it has a card in it.</p><button class="go" id="n-go">Start building</button><p id="n-msg" role="status"></p><button data-do="shut">Close</button></div>`);
    $('n-go').onclick = async () => {
      const name = $('n-name').value.trim().slice(0, 50); if (!slug(name)) { $('n-msg').textContent = 'Give the deck a name.'; return; } if (raw['my-' + slug(name).slice(0, 40)]) { $('n-msg').textContent = 'You already have a deck with that name.'; return; }
      const d = { deck: name, id: 'my-' + slug(name).slice(0, 40), hero: strip(pool().get($('n-hero').value)), gear: [], cards: [] };
      try { if (!safe) throw Error(UNSAFE); await keep(d); } catch (x) { $('n-msg').textContent = 'Not saved. ' + x.message; return; }
      setView(d.id); into = d.id; spot = 'main'; tab = 'cards'; UI.shut(); msg = `${name} is started. Tap + under a card to add it.`; render(); $('shop').scrollTop = 0;
    };
  }
  function renameDeck() {
    UI.sheet(`<div class="box"><h3>Rename deck</h3><div class="f"><label class="w">Deck name<input id="n-name" autocapitalize="words" value="${esc(raw[view].deck)}"></label></div><button class="go" id="n-go">Save name</button><p id="n-msg" role="status"></p><button data-do="shut">Close</button></div>`);
    $('n-go').onclick = async () => { const name = $('n-name').value.trim().slice(0, 50); if (!slug(name)) { $('n-msg').textContent = 'Give the deck a name.'; return; } await flush(); try { await keep({ ...raw[view], deck: name }); } catch (x) { $('n-msg').textContent = 'Not saved. ' + x.message; return; } UI.shut(); render(); };
  }
  // ---- tokens: one saved list, shared by every deck ----
  const TKID = 'zz-tokens'; let toks = [], tokMsg = '';
  // Every token there is: the player's own, and the built-in ones they have not changed. A changed one keeps its name, so cards that create it need no edit.
  const plainToken = k => ({ name: Cards.TOKENS[k].name, kind: 'table', is: 'aura', stays: false, rules: R.slim(Cards.TOKENS[k].rules) });
  const allTokens = () => [...toks.map(o => ({ k: slug(o.name), o, c: Cards.CUSTOM[slug(o.name)], own: true })), ...Object.keys(Cards.TOKENS).filter(k => !toks.some(o => slug(o.name) === k)).map(k => ({ k, o: plainToken(k), c: Cards.TOKENS[k].card, own: false }))].sort((a, b) => a.o.name.localeCompare(b.o.name));
  const tell = t => { if (tab === 'cards') msg = t; else { tokMsg = t; tab = 'tokens'; } render(); }; // the list stays where it was, so the next token is right there
  function buildTokens(l) {
    for (const k in Cards.CUSTOM) delete Cards.CUSTOM[k]; toks = l.map(o => modern(o, o.kind === 'card' ? 'attack' : 'token'));
    for (const o of toks) { const card = o.kind === 'card'; const c = Cards.define({ id: 'token--' + slug(o.name), name: o.name, type: card ? o.type : 'token', types: o.is ? [o.is] : [], cost: card ? o.cost : 0, power: card ? o.power : 0, def: card ? o.defense : null, kw: card ? o.keywords || [] : [], rules: o.rules || [], custom: true, imageUrl: o.imageUrl, token: { kind: card ? 'card' : 'table', stays: !!o.stays, place: o.to } }); c.note = String(o.note || '').slice(0, 300); }
  }
  async function keepTokens(l) { const was = toks; buildTokens(l); try { await Store.saveDeck({ id: TKID, deck: 'Tokens', tokens: toks }); } catch (x) { buildTokens(was); throw x; } for (const d of Object.values(raw)) try { build(d); } catch { } defineLib(); }
  async function newToken() { if (!safe) return say(UNSAFE); let n = 'New token', i = 2; while (toks.some(o => slug(o.name) === slug(n))) n = 'New token ' + i++; try { await keepTokens([...toks, { name: n, kind: 'table', rules: [] }]); } catch (x) { return say(x.message); } render(); editToken(slug(n)); }
  function editToken(k, draft, state) {
    const at = toks.findIndex(o => slug(o.name) === k); if (at < 0 && !Cards.TOKENS[k]) return; const own = at >= 0, saved = own ? toks[at] : plainToken(k), o = draft || saved, c = Cards.CUSTOM[k] || Cards.TOKENS[k].card, url = Store.artFor(c), card = o.kind === 'card';
    const F = (id, l, v, w, t) => `<label class="${w || ''}">${l}<input id="t-${id}" value="${esc(v ?? '')}"${t ? '' : ' inputmode="numeric"'}></label>`;
    UI.sheet(`${face(c)}<div class="box ed"><h3>${rich(c.name)}</h3><div class="bt"><label class="up">Choose picture<input type="file" id="t-art" accept="image/*"></label>${url ? '<button id="t-clear">Remove picture</button>' : ''}</div>
      <div class="f">${F('name', 'Name', o.name, 'w', 1)}<label class="w">Kind${pickList('t-kind', { card: 'A card you can play or block with', table: 'Waits on the table and acts by itself' }, o.kind)}</label><label class="w">Token type${pickList('t-is', { '': 'Not set', aura: 'Aura', item: 'Item' }, o.is || '')}</label>${F('power', 'Attack', o.power ?? '')}${F('defense', 'Defense', o.defense)}
      ${card ? `<label>Type${pickList('t-type', { attack: 'attack action', action: 'action', instant: 'instant', attackreaction: 'attack reaction', defensereaction: 'defense reaction', block: 'block' }, o.type || 'attack')}</label><label>Goes to${pickList('t-to', { ask: 'Ask me each time', hand: 'Your hand', arena: 'The arena', banish: 'Banished zone' }, o.to || 'ask')}</label>${F('cost', 'Cost', o.cost ?? 0, 'w')}<label class="w">In the arena, after it attacks or defends${pickList('t-stays', { 0: 'It is used up', 1: 'It stays, and can attack once each turn' }, o.stays ? 1 : 0)}</label><div class="w ks">${['goagain', 'dominate', 'overpower', 'phantasm'].map(x => `<label><input type="checkbox" id="t-k-${x}"${(o.keywords || []).includes(x) ? ' checked' : ''}>${Cards.KEYTEXT[x]}</label>`).join('')}</div>` : `<label class="w">After it acts${pickList('t-stays', { 0: 'It is used up', 1: 'It stays on the table' }, o.stays ? 1 : 0)}</label>`}
      </div><h4>What it does</h4><div id="t-rules"></div><div class="f"><label class="w">Card text, shown but not played by the rules<textarea id="t-note">${esc(o.note || '')}</textarea></label></div>
      <p>${card ? 'A token card has no color, so it cannot be pitched. It is gone for good once it is used or discarded. Leave Defense empty if it cannot block.' : 'Giving it attack or defense turns it into a card you can play or block with. Several of the same token stack, and each one acts.'}</p>
      <button class="go" id="t-save">Save token</button><p id="t-msg" role="status"></p>${own ? `<button id="t-del">${Cards.TOKENS[k] ? 'Go back to the built-in version' : 'Delete token'}</button>` : ''}<button data-do="shut">Close</button></div>`);
    const b = builder($('t-rules'), card ? o.type || 'attack' : 'token', o.rules, null, state, card ? null : r => Cards.spend([r], $('t-stays').value === '1')[0], card && o.is ? [o.type || 'attack', o.is] : null);
    const read = () => { const v = x => $('t-' + x) ? $('t-' + x).value.trim() : undefined, num = x => v(x) === undefined || v(x) === '' ? undefined : parseInt(v(x), 10) || 0, r = { ...saved, name: v('name').replace(/\s+tokens?$/i, ''), kind: v('kind'), rules: R.slim(b.get()), note: v('note'), is: v('is') || undefined, power: num('power'), defense: num('defense') };
      if ($('t-type')) { r.type = v('type'); r.to = v('to'); delete r.place; r.cost = num('cost'); r.keywords = ['goagain', 'dominate', 'overpower', 'phantasm'].filter(x => $('t-k-' + x).checked); } if ($('t-stays')) r.stays = v('stays') === '1'; return JSON.parse(JSON.stringify(r)); };
    const redraw = async f => { const r = read(); try { await f(); } catch (x) { $('t-msg').textContent = 'That did not work. ' + x.message; return; } render(); editToken(k, r, b.state()); };
    // The same rules, at the moments the other kind of token has.
    const tidy = r => { r.rules = R.adapt(r.rules, r.kind !== 'card' ? 'token' : r.is ? [r.type || 'attack', r.is] : r.type || 'attack'); return r; };
    $('t-is').onchange = () => editToken(k, tidy(read()), b.state());
    if ($('t-type')) $('t-type').onchange = () => { const r = read(); if (r.type !== 'attack') delete r.power; editToken(k, tidy(r)); };
    if (!card) $('t-stays').onchange = () => editToken(k, read(), b.state());
    $('t-kind').onchange = () => { const r = read(); if (r.kind === 'table') { delete r.power; delete r.defense; delete r.type; } editToken(k, tidy(r)); };
    // Only a card can attack or block, so the first number typed here makes it one, without losing your place.
    for (const id of ['power', 'defense']) $('t-' + id).oninput = () => { const r = read(); if (r.kind === 'card' || r[id] === undefined) return; r.kind = 'card'; r.type = r.power !== undefined ? 'attack' : 'block'; editToken(k, tidy(r)); const f = $('t-' + id); f.focus(); f.setSelectionRange(f.value.length, f.value.length); $('t-msg').textContent = ''; };
    $('t-power').onchange = () => { if ($('t-type') && $('t-type').value === 'block' && $('t-power').value.trim() !== '') { const r = read(); r.type = 'attack'; editToken(k, tidy(r)); } };
    $('t-art').onchange = e => { const f = e.target.files[0]; if (f) redraw(() => Store.saveArt(k, f)); };
    if (url) $('t-clear').onclick = () => redraw(() => Store.dropArt(k));
    $('t-save').onclick = async () => {
      if (!b.done()) return; const r = tidy(read()), n = slug(r.name), no = t => { $('t-msg').textContent = t; };
      if (!n || /^\s*\d/.test(r.name)) return no('Give the token a name that starts with a letter.'); if (Cards.TOKENS[n] && n !== k) return no('There is already a built-in token with that name. Tap it in the list to change it.'); if (!safe) return no(UNSAFE); if (toks.some((x, i) => i !== at && slug(x.name) === n)) return no('Another token has that name.');
      no('Saving');
      try {
        const moved = n !== k; if (moved && url) await Store.copyArt(url, n);
        await keepTokens(own ? toks.map((x, i) => i === at ? r : x) : [...toks, r]); if (moved) await everywhere(o => { for (const x of acts(o)) if (x.token === k) x.token = n; }); // whatever creates this token follows the new name
        UI.shut(); tell(`Saved: ${r.name}.`);
      } catch (x) { no('Not saved. ' + x.message); }
    };
    if (own) $('t-del').onclick = async e => {
      const again = Cards.TOKENS[k] ? 'Tap again to undo your changes' : 'Tap again to delete'; if (e.target.textContent !== again) { e.target.textContent = again; return; }
      try { await keepTokens(toks.filter((_, i) => i !== at)); UI.shut(); tell(Cards.TOKENS[k] ? `${Cards.TOKENS[k].name} is the built-in version again.` : `Deleted: ${saved.name}. Cards that create it now skip that.`); } catch (x) { $('t-msg').textContent = 'Not deleted. ' + x.message; }
    };
  }
  // ---- when a name changes, every rule that uses it follows ----
  const acts = o => list(o.rules).flatMap(r => R.flat(R.every(r)));
  const filters = o => list(o.rules).flatMap(r => [...list(r.if), ...list((r.alt || {}).if), ...list(r.cost), ...R.flat(R.every(r)).flatMap(x => x.options ? [x, ...x.options] : [x])]).map(x => x.cards).filter(f => f && f.names);
  const inDeck = d => [d.hero, ...list(d.gear), ...list(d.cards), ...list(d.side)], same = (a, b) => JSON.stringify(a) === JSON.stringify(b), twin = x => JSON.parse(JSON.stringify(x));
  async function everywhere(fix, skip) { // skip: decks and the database are already done
    const T = twin(toks), K = twin(kws); T.forEach(fix); K.forEach(fix); if (!same(T, toks)) await keepTokens(T); if (!same(K, kws)) await keepKws(K); if (skip) return;
    for (const d of Object.values(raw)) { const q = twin(d); inDeck(q).forEach(fix); if (!same(q, d)) await keep(q); }
    const n = new Map([...lib].map(([k, o]) => { const q = twin(o); fix(q); return [k, q]; })); await commit(n, []);
  }
  const attackNames = () => [...new Set([...pool().values()].filter(o => ['attack', 'weapon'].includes(o.type)).concat(toks.filter(o => o.kind === 'card' && (o.type || 'attack') === 'attack')).map(o => o.name))].sort();
  const pickList = (id, o, v) => `<select id="${id}">${Object.entries(o).map(([k, t]) => `<option value="${k}"${String(v) === k ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  // ---- the card editor ----
  const MAIN = ['attack', 'action', 'attackreaction', 'defensereaction', 'instant', 'block', 'resource'], NEWART = 'zz-new-card';
  // The types a card in a deck can have. More than one may be checked.
  const CTYPES = { attack: 'Attack action', action: 'Action, not an attack', attackreaction: 'Attack reaction', defensereaction: 'Defense reaction', instant: 'Instant', block: 'Block', resource: 'Resource', aura: 'Aura', item: 'Item' };
  const START = { attack: { cost: 0, power: 3, defense: 3, pitch: 1 }, action: { cost: 0, defense: 3, pitch: 1 }, attackreaction: { cost: 0, defense: 2, pitch: 1 }, defensereaction: { cost: 0, defense: 3, pitch: 1 }, instant: { cost: 0, pitch: 1 }, block: { defense: 4, pitch: 1 }, resource: { pitch: 3 }, aura: { cost: 0, defense: 3, pitch: 1 }, item: { cost: 0, pitch: 3 }, weapon: { cost: 1, power: 3, hands: 1 }, offhand: { defense: 2 }, head: { defense: 1 }, chest: { defense: 1 }, arms: { defense: 1 }, legs: { defense: 1 }, hero: { life: 20, intellect: 4, figure: 'lamp' } };
  const HINT = { attack: 'Has attack power', action: 'Played for its effect', attackreaction: 'Helps your attack', defensereaction: 'Helps you block', instant: 'Play at any time', block: 'Can only block', resource: 'Can only be pitched', aura: 'Stays in the arena', item: 'Stays in the arena, often with an ability', weapon: 'Attacks every turn, 1H or 2H', offhand: 'Equipment, next to a 1H weapon', head: 'Equipment', chest: 'Equipment', arms: 'Equipment', legs: 'Equipment', hero: 'Leads a deck' };
  async function newCard(deck, side) {
    if (!safe) return say(UNSAFE); if (Store.urls[NEWART]) Store.dropArt(NEWART).catch(() => {});
    UI.sheet(`<div class="box"><h3>Create a card</h3><p>What kind of card is it?${deck && raw[deck] ? ` It also goes into ${side ? "the sideboard of " : ""}${esc(raw[deck].deck)}.` : ''}</p><div class="kinds">${Object.keys(START).map(t => `<button data-kind="${t}">${CTYPES[t] && R.SUBS.includes(t) ? CTYPES[t] : Cards.cap(TYPE[t])}<small>${HINT[t]}</small></button>`).join('')}</div><p>A card can have more than one type. You check the others in the next step.</p><button data-do="shut">Close</button></div>`);
    $('sheetin').querySelector('.kinds').onclick = e => { const b = e.target.closest('[data-kind]'); if (b) form({ key: null, deck, src: { name: '', type: b.dataset.kind, ...(R.SUBS.includes(b.dataset.kind) ? { type: 'action', also: [b.dataset.kind] } : null), ...START[b.dataset.kind] }, count: 1, side: side && b.dataset.kind !== 'hero' }); };
  }
  function editLib(k) { const o = pool().get(k); if (o) form({ key: k, deck: raw[into] ? into : null, src: o, count: raw[into] ? (spot === 'side' ? inSide : has)(raw[into], k) : 0, side: spot === 'side' }); }
  function edit(id) {
    const c = DB[id], d = raw[view], o = d && c.custom && objOf(d, c); if (o) return form({ key: keyOf(o), deck: view, src: o, count: has(d, keyOf(o)) });
    const url = Store.artFor(c);
    UI.sheet(`${face(c, 'data-read')}<div class="box"><h3>${rich(c.name)}</h3>${UI.facts(c)}<p>${rich(c.text) || 'No extra effects.'}</p>${c.note ? `<p>${rich(c.note)}</p>` : ''}<div class="bt"><label class="up">Choose picture<input type="file" id="e-art" accept="image/*"></label>${url ? '<button id="e-clear">Remove picture</button>' : ''}</div>
      ${copiesOf(view).length ? '<p>This is the built-in card, which never changes. Your edits are in your own copy.</p>' + copiesOf(view).reverse().map(x => `<button class="go" data-o="${x.id}" data-id0="${esc(id)}">Open ${esc(x.name)}</button>`).join('') + '<button id="e-copy">Make another copy</button>' : '<p>To change the name, numbers or effects, make your own copy of this deck.</p><button class="go" id="e-copy">Copy deck and edit</button>'}<button data-do="shut">Close</button></div>`);
    $('e-art').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await Store.saveArt(slug(c.name) + (c.pitch ? '-' + c.pitch : ''), f); render(); edit(id); } catch (x) { UI.shut(); say('That picture could not be added. ' + x.message); } };
    if (url) $('e-clear').onclick = async () => { try { await Store.dropArt(artKey(c)); } catch (x) { say(x.message); } render(); edit(id); };
    $('e-copy').onclick = () => startCopy(id);
  }
  const artKey = c => { const s = slug(c.name); return Store.urls[s + '-' + c.pitch] ? s + '-' + c.pitch : s; };
  // x: the card's key (none while it is new), the deck it was opened from, the card as it stands in the form, and how many the deck holds.
  function form(x) {
    const src = x.src, type = src.type, isMain = MAIN.includes(type), isHero = type === 'hero', was = x.was || (x.was = x.key ? { name: src.name, pitch: pitchOf(src) } : null), d = raw[x.deck];
    const url = x.art || (was ? Store.artFor(was) : Store.urls[NEWART] || null), tmp = [], tid = mkCard({ ...src, name: src.name || 'New card' }, type, 'Card', 'tmp--', tmp), c = DB[tid]; delete DB[tid]; c.art = url;
    const types = isMain ? MAIN : GEAR;
    const N = (k, l, v) => `<label>${l}<span class="num2"><button type="button" data-st="${k}" data-by="-1" aria-label="Less">\u2212</button><input id="e-${k}" value="${esc(v ?? '')}" inputmode="numeric"><button type="button" data-st="${k}" data-by="1" aria-label="More">+</button></span></label>`;
    UI.sheet(`<div class="box ed"><h3>${x.key ? 'Edit card' : 'New ' + TYPE[type]}</h3>
      <div class="edtop"><div id="e-face">${face(c)}</div><div class="f"><label class="w">Name<input id="e-name" value="${esc(src.name)}" autocapitalize="words" placeholder="Card name"></label>${isHero || isMain ? '' : `<label class="w">Type${pickList('e-type', Object.fromEntries(types.map(t => [t, Cards.cap(TYPE[t])])), type)}</label>`}${type === 'weapon' ? `<label class="w">Hands${pickList('e-hands', { ...(+src.hands ? null : { 0: 'Not set' }), 1: '1H, one-handed', 2: '2H, two-handed' }, +src.hands || 0)}</label>` : ''}${isMain ? `<label class="w">Color${pickList('e-pitch', { 1: 'Red, pitches 1', 2: 'Yellow, pitches 2', 3: 'Blue, pitches 3', 0: 'None' }, c.pitch)}</label>` : ''}</div></div>
      <div class="bt"><label class="up">${url ? 'Change picture' : 'Choose picture'}<input type="file" id="e-art" accept="image/*"></label>${url ? '<button id="e-clear">Remove picture</button>' : ''}</div>
      ${isMain ? `<div class="f">${boxes({ name: 'Type', options: Object.values(CTYPES) }, Object.keys(CTYPES).filter(k => typesOf(src).includes(k)).map(k => CTYPES[k]), 'None', v => `data-ty="${Object.keys(CTYPES).find(k => CTYPES[k] === v)}"`)}</div>` : ''}
      ${plain().some(m => shows(m, type)) ? `<div class="f">${plain().filter(m => shows(m, type)).map(m => boxes(m, tagsOf(src, m.id), 'None', `data-tag="${esc(m.id)}"`)).join('')}</div>` : ''}
      <h4>Numbers</h4><div class="f">${isHero ? N('life', 'Life', c.life) + N('intellect', 'Cards drawn up to', c.int) : N('cost', 'Cost', src.cost) + N('power', 'Attack', src.power) + N('defense', 'Defense, empty if it cannot block', src.defense) + (isMain ? '' : `<label>Arcane Barrier (AB)${pickList('e-ab', { 0: 'None', ...Object.fromEntries(Array.from({ length: Math.max(10, c.ab || 0) }, (_, i) => [i + 1, 'AB ' + (i + 1)])) }, c.ab || 0)}</label><label>Spellvoid${pickList('e-sv', { 0: 'None', ...voidNums(c.sv) }, c.sv || 0)}</label>`)}${isMain && d ? N('count', 'Copies in ' + (x.side ? 'the sideboard' : esc(d.deck)), x.count) : ''}</div>
      ${kwForm(src, c, type)}
      <h4>What it does</h4>${list(src.also).some(k => R.SUBS.includes(k)) ? '<p class="hint">Played as an action or an instant, an aura or item stays in the arena until something destroys it. Its rules can work from there, for example at the start of my turn.</p>' : ''}<div id="e-rules"></div>
      <h4>Card text</h4><div class="f"><label class="w">Shown on the card, but the game does not act on it. Type {r} for the resource symbol, {d} for defense, {p} for power, {l} for life or {t} for tap.<textarea id="e-note">${esc(src.note ?? '')}</textarea></label></div>
      <button class="go" id="e-save">${x.key ? 'Save changes' : 'Save card'}</button><p id="e-msg" role="status"></p>
      <div class="bt"><button id="e-dup">Duplicate card</button>${x.key && lib.has(x.key) && builtIn().has(x.key) ? '<button id="e-undo">Undo my changes</button>' : ''}${x.key && pool().has(x.key) ? '<button id="e-del">Delete card</button>' : ''}</div><button data-do="shut">Close</button></div>`);
    const box = $('sheetin').querySelector('.ed');
    const b = builder($('e-rules'), type, src.rules, () => { live(); for (const [id, is] of [['x-combo', R.isCombo], ['x-clash', R.isClash], ['x-surge', R.isSurge]]) { const i = $(id); if (!i) continue; i.checked = b.get().some(is); const d = i.closest('.pickm'); d.querySelector('summary b').textContent = ticked(d).join(', ') || 'None'; } }, x.state, null, typesOf(src));
    // The card as the form has it now.
    const read = () => {
      const t = strip(src); t.name = $('e-name').value.trim(); if ($('e-type')) t.type = $('e-type').value; if ($('e-hands')) { if (+$('e-hands').value) t.hands = +$('e-hands').value; else delete t.hands; } delete t.off; const ty = [...box.querySelectorAll('[data-ty]:checked')].map(i => i.dataset.ty); if (ty.length) { const m = ty.filter(k => !R.SUBS.includes(k)); t.type = m[0] || 'action'; const also = ty.filter(k => k !== t.type); if (also.length) t.also = also; else delete t.also; } if ($('e-pitch')) t.pitch = +$('e-pitch').value;
      for (const k of ['life', 'intellect', 'cost', 'power', 'defense']) if ($('e-' + k)) { const v = $('e-' + k).value.trim(); if (v === '') delete t[k]; else t[k] = parseInt(v, 10) || 0; }
      if (!isHero) t.keywords = Cards.KEYS.filter(k => $('e-k-' + k).checked); t.rules = R.slim(b.get()); t.note = $('e-note').value.trim(); t.nums = {}; for (const i of document.querySelectorAll('#e-nums input')) t.nums[i.dataset.nw] = Math.max(1, Math.min(20, parseInt(i.value, 10) || 1)); if ($('e-ab') && +$('e-ab').value) t.nums[Cards.KEYTEXT.arcanebarrier] = +$('e-ab').value; { const v = $('e-sv') || document.querySelector('#e-nums [data-sv]'); if (v && v.value !== '0') t.nums.Spellvoid = v.value === 'X' ? 'X' : +v.value; } if (!Object.keys(t.nums).length) delete t.nums;
      { t.tags = { ...(t.tags || {}) }; for (const m of [...plain(), kwMenu()]) { const v = [...document.querySelectorAll('#sheet [data-tag]:checked')].filter(i => i.dataset.tag === m.id).map(i => i.value); if (v.length) t.tags[m.id] = v; else delete t.tags[m.id]; } if (!Object.keys(t.tags).length) delete t.tags; }
      return t;
    };
    const copies = () => $('e-count') ? Math.max(0, Math.min(40, parseInt($('e-count').value, 10) || 0)) : x.count, again = more => { const y = { ...x, src: read(), count: copies(), state: b.state(), ...more }, top = $('sheet').scrollTop; form(y); $('sheet').scrollTop = top; };
    // A keyword that takes a number asks for it here.
    const numbers = t => { const l = tagsOf(t, KWID).filter(v => KEYWORDS[slug(v)] && KEYWORDS[slug(v)].x).concat(Object.keys(Cards.NUMBERED).filter(k => list(t.keywords).includes(k) && !(k === 'arcanebarrier' && $('e-ab')) && !(k === 'spellvoid' && $('e-sv'))).map(k => Cards.KEYTEXT[k])), k = l.join('|'), n = $('e-nums'); if (n.dataset.k === k) return; n.dataset.k = k; n.innerHTML = l.map(v => v === 'Spellvoid' ? `<label>Spellvoid, its number<select data-sv>${opts(voidNums(c.sv), (t.nums || src.nums || {})[v] || 1)}</select></label>` : `<label>${esc(v)}, its number<input data-nw="${esc(v)}" inputmode="numeric" value="${(t.nums || src.nums || {})[v] || 1}"></label>`).join(''); };
    // Every change shows on the card at once.
    const live = () => {
      if (!box.isConnected) return; const t = read(), w = [], i = mkCard({ ...t, name: t.name || 'New card' }, t.type, 'Card', 'tmp--', w), k = DB[i]; delete DB[i]; k.art = url; $('e-face').innerHTML = face(k); numbers(t);
    };
    box.addEventListener('input', live); box.addEventListener('change', live);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-st]');
      if (b) { const n = $('e-' + b.dataset.st), v = parseInt(n.value, 10); n.value = isNaN(v) ? (+b.dataset.by > 0 ? 0 : '') : b.dataset.st === 'defense' && v === 0 && +b.dataset.by < 0 ? '' : Math.max(0, v + +b.dataset.by); }
      live();
    });
    // The moments a rule can happen follow the types, so the form is drawn again with this menu still open.
    for (const i of box.querySelectorAll('[data-ty]')) i.onchange = () => { const t = read(); again({ src: { ...t, rules: R.adapt(t.rules, typesOf(t)) } }); const d = $('sheetin').querySelector('[data-ty]').closest('.pickm'); d.open = true; const n = d.querySelector(`[data-ty="${i.dataset.ty}"]`); n && n.focus({ preventScroll: true }); };
    // Equipment has menus of its own for Arcane Barrier and Spellvoid. The keyword below follows, and the other way round.
    for (const [w, id] of [['arcanebarrier', 'e-ab'], ['spellvoid', 'e-sv']]) if ($(id)) { const k = $('e-k-' + w), n = $(id); n.addEventListener('change', () => { k.checked = n.value !== '0'; const d = k.closest('.pickm'); d.querySelector('summary b').textContent = ticked(d).join(', ') || 'None'; }); k.addEventListener('change', () => { n.value = !k.checked ? 0 : n.value === '0' ? 1 : n.value; }); }
    // Suspense only means something in the arena, so checking it makes the card an aura unless it already is one or an item.
    if (isMain && $('e-k-suspense')) $('e-k-suspense').addEventListener('change', e => { if (e.target.checked && !box.querySelector('[data-ty=aura]:checked, [data-ty=item]:checked')) box.querySelector('[data-ty=aura]').click(); });
    if ($('e-type')) $('e-type').onchange = () => { const t = read(); again({ src: { ...t, rules: R.adapt(t.rules, t.type) } }); };
    $('e-art').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await Store.saveArt(was ? slug(was.name) + (was.pitch ? '-' + was.pitch : '') : NEWART, f); render(); again({ art: null }); } catch (y) { $('e-msg').textContent = 'That picture could not be added. ' + y.message; } };
    if (url) $('e-clear').onclick = async () => { try { if (x.art) x.art = null; else await Store.dropArt(was ? artKey(was) : NEWART); } catch (y) { $('e-msg').textContent = y.message; } render(); again({ art: null }); };
    $('e-dup').onclick = () => { const t = read(); if (grp(t) === 'm') { const taken = p => pool().has(keyOf({ ...t, pitch: p })); t.pitch = [1, 2, 3].find(p => !taken(p)) || t.pitch; } if (grp(t) !== 'm' || pool().has(keyOf(t))) t.name += ' copy'; form({ key: null, deck: x.deck, side: x.side, src: t, count: copies() || 1, art: url }); $('sheet').scrollTop = 0; $('e-msg').textContent = 'This is a new card. Change what differs, then save it.'; };
    if ($('e-undo')) $('e-undo').onclick = async e => {
      if (e.target.textContent !== 'Tap again') { e.target.textContent = 'Tap again'; return; }
      try { await flush(); const b0 = builtIn().get(x.key), nl = new Map(lib), ng = new Set(gone); nl.delete(x.key); ng.delete(x.key); await commit(nl, Object.values(raw).filter(q => holds(q, x.key)).map(q => swapCard(q, x.key, b0)), ng); UI.shut(); say(`${b0.name} is back to the built-in version.`); } catch (y) { $('e-msg').textContent = 'Not changed. ' + y.message; }
    };
    if ($('e-del')) $('e-del').onclick = async e => {
      const { ok, say: what } = delPlan([x.key]); if (!ok.length) { $('e-msg').textContent = what; return; }
      if (e.target.textContent !== 'Tap again to delete') { e.target.textContent = 'Tap again to delete'; $('e-msg').textContent = what; return; }
      try { const m = await cutCards([x.key]); UI.shut(); say(m); } catch (y) { $('e-msg').textContent = 'Not deleted. ' + y.message; }
    };
    if ($('x-combo')) $('x-combo').onchange = e => { const c = b.get().some(R.isCombo); if (e.target.checked && !c && !b.busy()) b.start('Combo'); else if (!e.target.checked && c) { e.target.checked = true; $('e-msg').textContent = 'To take Combo off, remove its rule under What it does.'; } };
    if ($('x-surge')) $('x-surge').onchange = e => { const c = b.get().some(R.isSurge); if (e.target.checked && !c && !b.busy()) b.start('Surge'); else if (!e.target.checked && c) { e.target.checked = true; $('e-msg').textContent = 'To take Surge off, remove its rule under What it does.'; } };
    if ($('x-clash')) $('x-clash').onchange = e => { const c = b.get().some(R.isClash), ex = R.examples(type).find(x => /^Clash/.test(x.name)); if (e.target.checked && !c && !b.busy() && ex) b.start(ex.name); else if (!e.target.checked && c) { e.target.checked = true; $('e-msg').textContent = 'To take Clash off, remove its rule under What it does.'; } };
    // A Combo sentence pasted as card text becomes a rule, so it shows with the others and can be changed there.
    const fromNote = () => { if (!['attack', 'weapon'].includes(type) || b.busy() || b.get().some(R.isCombo)) return ''; const c = Legacy.readCombo($('e-note').value, $('e-name').value); if (!c.fx) return c.miss ? ' The Combo in its card text could not be read, so add it as a rule.' : ''; $('e-note').value = c.rest; b.add(Legacy.convert(c.fx, null, type)); $('e-msg').textContent = 'The Combo in your card text is now a rule under What it does.'; return ''; };
    $('e-note').onchange = fromNote;
    live();
    $('e-save').onclick = async () => {
      if (!b.done()) return; const missed = fromNote(), t = read(), name = t.name, no = m => { $('e-msg').textContent = m; }, k0 = x.key, k1 = slug(name) ? keyOf(t) : '';
      if (!slug(name)) return no('Give the card a name.'); await flush();
      if (k1 !== k0 && (lib.has(k1) || Object.values(raw).some(q => has(q, k1) || inSide(q, k1)))) return no('Another card has that name and color.');
      const nl = new Map([...lib].map(([k, o]) => k === k0 ? [k1, t] : [k, o])); nl.set(k1, t);
      let note = '', ds = Object.values(raw).map(q => k0 ? swapCard(q, k0, t) : JSON.parse(JSON.stringify(q)));
      if (x.deck) { const q = ds.find(q => q.id === x.deck), n = copies(), g = grp(t); if (x.side && g !== 'h') { if (g === 'm') sideBy(q, t, n - inSide(q, k1)); else if (!k0) sideBy(q, t, 1); if (q.side) q.side = q.side.filter(o => copiesIn(o) > 0); } else if (g === 'm') { const at = list(q.cards).findIndex(o => keyOf({ type: 'attack', ...o }) === k1); if (at >= 0) q.cards[at].count = n; else if (n) q.cards = [...list(q.cards), { ...t, count: n }]; q.cards = list(q.cards).filter(o => +(o.count ?? 1) > 0); } else if (!k0) { if (g === 'h') q.hero = t; else { const r = wear(q, t); note = r && ' ' + r; } } }
      // cards that look for this one by name follow the rename, unless another color still has the old name
      let moved = false; if (was && slug(was.name) !== slug(name)) { const objs = [...nl.values(), ...ds.flatMap(q => inDeck(q))]; if (!objs.some(o => slug(o.name) === slug(was.name))) { moved = true; for (const o of ds.flatMap(q => inDeck(q))) follow(o, was.name, name); for (const [k, o] of nl) nl.set(k, follow(JSON.parse(JSON.stringify(o)), was.name, name)); } }
      ds = ds.filter(q => JSON.stringify(q) !== JSON.stringify(raw[q.id])); no('Saving'); const before = { ...raw };
      try {
        const p = grp(t) === 'm' ? pitchOf(t) : 0; if (url && Store.artFor({ name, pitch: p }) !== url) await Store.copyArt(url, slug(name) + (p ? '-' + p : ''));
        await commit(nl, ds); if (moved) await everywhere(o => follow(o, was.name, name), true); const warn = []; { const i = mkCard(t, t.type, 'Card', 'tmp--', warn); delete DB[i]; } const w = warn.filter(m => /Combo|no token named/.test(m)), also = ds.filter(q => q.id !== x.deck).map(q => q.deck);
        if (Store.urls[NEWART]) Store.dropArt(NEWART).catch(() => {});
        UI.shut(); say(`${name} saved${x.deck ? ' in ' + raw[x.deck].deck : ' in the database'}.` + (also.length && k0 ? ` ${also.join(' and ')} changed too.` : '') + (w.length ? ' ' + w.join(' ') : '') + note + (grp(t) === 'g' && k0 ? ds.map(q => { const h = handNote(q); return h && h !== handNote(before[q.id] || q) ? ` In ${q.deck}:${h}` : ''; }).join('') : '') + missed);
      } catch (y) { render(); no('Not saved. ' + y.message); }
    };
  }
  // A copy of the deck with one card replaced by its new version.
  function swapCard(d, k, t) { const q = JSON.parse(JSON.stringify(d)); if (keyOf({ ...q.hero, type: 'hero' }) === k) q.hero = { ...t }; q.gear = list(q.gear).map(o => keyOf({ type: 'weapon', ...o }) === k ? { ...t } : o); q.cards = list(q.cards).map(o => keyOf({ type: 'attack', ...o }) === k ? { ...t, count: o.count ?? 1 } : o); if (q.side) q.side = list(q.side).map(o => keyOf({ type: 'attack', ...o }) === k ? { ...t, count: o.count ?? 1 } : o); return q; }
  function follow(o, was, name) { for (const f of filters(o)) f.names = f.names.map(n => slug(n) === slug(was) ? name : n); return o; }
  async function startCopy(id) { await Store.load(); const src = view, d = copyDeck(view), c = id && DB[id]; try { await keep(d); } catch (x) { UI.shut(); return say('The copy could not be saved. ' + x.message); } setView(d.id); UI.swap(src, d.id); msg = `${d.deck} is your own copy. Change any card in it. It is also picked on the start screen.`; render(); if (c) edit(d.id + '--' + slug(c.name) + (c.pitch ? '-' + c.pitch : '')); else say(msg); }
  $('shop').addEventListener('input', e => { const i = e.target.dataset.bgpos; if (i !== undefined) BGS[i].keep(+e.target.value); });
  $('shop').addEventListener('change', async e => { if (e.target.id === 's-fit') { Face.setFit(e.target.value); return render(); } if (e.target.id === 'l-spot') { spot = e.target.value; return render(); } if (e.target.id === 'l-into') { await flush(); if (e.target.value === '+') return newDeck(); into = e.target.value; if (into) setView(into); return render(); } if (e.target.dataset.f) return filterBy(e.target); const f = e.target.files; if (!f || !f.length) return; if (e.target.id === 's-json') { const t = await f[0].text(); importText(t); } else if (e.target.id === 's-art') addArt(f); else if (e.target.dataset.bgart !== undefined) { const g = BGS[e.target.dataset.bgart]; try { say('Adding your picture\u2026'); await Store.saveArt(g.key, f[0], 2048); g.keep(50); g.show(); say(`${g.name} picture changed.`); } catch (x) { say('That picture could not be added. ' + x.message); } } else if (e.target.id === 's-font') { try { await Store.saveFont(FONT, f[0]); await showFont(); say('Card font changed.'); } catch (x) { say('That font could not be added. ' + x.message); } } else if (e.target.id === 's-back-art') { try { await Store.saveArt(BACK, f[0]); showBack(); say('Card back changed.'); } catch (x) { say('That picture could not be added. ' + x.message); } } });
  $('shop').addEventListener('input', e => { if (e.target.id === 'k-q') { kwq = e.target.value; sift(); } else if (e.target.id === 'l-q') filterBy(e.target); else if (e.target.id === 's-zoom') Face.setCrop({ z: +e.target.value }); else if (e.target.id === 's-pos') Face.setCrop({ y: +e.target.value }); });
  const onClick = async e => {
    const b = e.target.closest('button,[data-c],[data-tok],[data-lib]'); if (!b) return; const id = b.id, D = b.dataset;
    if (D.n) return bump(D.n, +D.by, !!D.side); if (D.mv) return move(D.mv, D.to);
    if (D.tab) { tab = D.tab; cutting = null; await flush(); render(); $('shop').scrollTop = 0; return; }
    if (D.word !== undefined && b.tagName === 'BUTTON') { kwMsg = ''; return editKw(D.word); } if (id === 'k-new') { kwMsg = ''; if (!safe) return say(UNSAFE); return editKw(); }
    if (D.lib && cutting) { sure = false; cutting.has(D.lib) ? cutting.delete(D.lib) : cutting.add(D.lib); const m = $('l-grid').querySelector(`[data-cut="${CSS.escape(D.lib)}"]`); if (m) m.textContent = cutting.has(D.lib) ? '\u2713' : ''; return cutBar(); }
    if (id === 'l-del') { if (!safe) return say(UNSAFE); cutting = new Set(); sure = false; msg = ''; return render(); } if (id === 'l-cutno') { cutting = null; return render(); }
    if (id === 'l-cutgo') { if (!sure) { sure = true; return cutBar(); } b.disabled = true; try { const m = await cutCards([...cutting]); cutting = null; say(m); } catch (x) { cutting = null; say('Not deleted. ' + x.message); } return; }
    if (id === 'l-back') { const n = missing().length; try { await flush(); await commit(new Map(lib), [], new Set()); say(`${n} built-in card${n > 1 ? 's are' : ' is'} back.`); } catch (x) { say('That did not work. ' + x.message); } return; }
    if (D.lib) return editLib(D.lib); if (D.menu) return saveMenu(b); if (id === 'l-more') { shownMax += 60; return renderLib(); }
    if (id === 'l-clear') { F = blankF(); return render(); } if (id === 'l-new') return newCard(into || null, spot === 'side'); if (id === 's-newdeck') return newDeck(); if (id === 's-rename') return renameDeck();
    if (id === 's-play') { await flush(); UI.pick(view); UI.show('menu'); return UI.menu(); }
    if (id === 's-fill' || id === 's-fillside') { spot = id === 's-fill' ? 'main' : 'side'; into = view; tab = 'cards'; render(); $('shop').scrollTop = 0; return; }
    if (D.tok) editToken(D.tok); else if (id === 's-token') { tokMsg = ''; newToken(); } else if (id === 's-back') { cutting = null; await flush(); UI.show('menu'); UI.menu(); } else if (id === 's-paste') importText($('s-text').value); else if (id === 's-sample') $('s-text').value = JSON.stringify(SAMPLE, null, 1);
    else if (id === 's-copy') { try { await navigator.clipboard.writeText(JSON.stringify(SAMPLE, null, 1)); b.textContent = 'Copied'; } catch { $('s-text').value = JSON.stringify(SAMPLE, null, 1); b.textContent = 'Copy it from the box'; } }
    else if (D.bgoff) { const g = BGS[D.bgoff]; try { await Store.dropArt(g.key); } catch (x) { say(x.message); } g.show(); render(); } else if (id === 's-font-clear') { try { await Store.dropArt(FONT); } catch (x) { say(x.message); } await showFont(); render(); } else if (id === 's-back-clear') { try { await Store.dropArt(BACK); } catch (x) { say(x.message); } showBack(); render(); } else if (id === 's-new') newCard(view); else if (id === 's-dup') startCopy(); else if (D.o) { const c = DB[D.id0]; setView(D.o); render(); const t = c && deckCards(D.o).find(k => slug(DB[k].name) === slug(c.name) && DB[k].pitch === c.pitch); if (t) edit(t); else { UI.shut(); $('s-deck').scrollIntoView(); } } else if (D.v) { setView(D.v); render(); $('s-deck').scrollIntoView(); } else if (D.c) edit(D.c);
    else if (D.x) { if (b.textContent !== 'Tap again') { b.textContent = 'Tap again'; return; } try { await saveLib(); await Store.dropDeck(D.x); delete DECKS[D.x]; delete raw[D.x]; if (into === D.x) into = ''; if (view === D.x) setView('isolde'); say('Deck deleted.'); } catch (x) { say('It could not be deleted. ' + x.message); } }
  };
  $('shop').addEventListener('click', onClick); $('sheet').addEventListener('click', e => { if (e.target.closest('[data-o]')) onClick(e); });
  G.Shop = { open: render, importText, SAMPLE };
  Store.load().then(r => {
    where = r.where; showBack(); showFont(); BGS.forEach(g => g.show()); UI.redraw(); const own = r.decks.filter(d => !/^zz-/.test(d.id)), tk = r.decks.find(d => d.id === TKID), mn = r.decks.find(d => d.id === MENUID);
    const kd = r.decks.find(d => d.id === KWDOC); if (kd) try { buildKws(list(kd.keywords)); } catch { }
    if (tk) try { buildTokens(list(tk.tokens)); } catch { }
    if (mn) menus = list(mn.menus).filter(m => m && m.id && Array.isArray(m.options)).map(m => ({ id: String(m.id), name: String(m.name), options: m.options.map(String) })); if (!menus.some(m => m.id === R.TALENT.id || /^talents?$/i.test(m.name.trim()))) menus.push(R.TALENT); if (!menus.some(m => m.id === R.WEAPON.id)) menus.push(R.WEAPON);
    const sh = r.decks.filter(d => d.id.startsWith(LIBID)).sort((a, b) => +a.id.slice(LIBID.length) - +b.id.slice(LIBID.length)); shards = sh.map(d => JSON.stringify(list(d.cards))); for (const d of sh) for (const o of list(d.cards)) try { lib.set(keyOf(o), modern(o)); } catch { }
    const gd = r.decks.find(d => d.id === GONEID); if (gd) { gone = new Set(list(gd.keys).map(String)); goneKept = JSON.stringify([...gone]); }
    for (const d of own) try { build(d); absorb(raw[d.id]); } catch { }
    defineLib(); loaded = safe = true;
    try { const v = localStorage.getItem('cf-view'), l = own.filter(d => DECKS[d.id]); if (DECKS[v]) view = v; else if (l.length) view = l[l.length - 1].id; } catch { }
    UI.reload(); if (!$('shop').hidden) render();
  }).catch(() => { loaded = true; msg = 'Saved cards could not be loaded. Reload the page to try again.'; if (!$('shop').hidden) render(); });
})(globalThis);
