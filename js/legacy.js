// Reads rules written in the old one-line effect language and turns them into the rules of rules.js.
// Cards saved before the new rules, and decks pasted as text, still come through here. Nothing else uses it.
(function (G) {
  const slug = G.Rules.slug, cap = G.Rules.cap, TOKENS = { might: 1, vigor: 1, agility: 1, tremor: 1, quicken: 1, courage: 1, ember: 1, ponder: 1, shield: 1 }, TOKWHEN = ['start', 'end', 'hurt'];
  const WHEN = ['play', 'hit', 'crush', 'blocked', 'defend', 'attack'];
  const COND = ['chain', 'pitched', 'cost', 'power', 'behind', 'hits', 'after', 'handblock', 'gearblock', 'banished', 'grave', 'nth', 'weapon', 'attackcard'], BARE = ['behind', 'handblock', 'gearblock', 'weapon', 'attackcard'];
  const DO = ['power', 'goagain', 'draw', 'discard', 'life', 'resource', 'next', 'nextfor', 'nextgoagain', 'intimidate', 'damage', 'arcane', 'prevent', 'ap', 'slow', 'breakarsenal', 'dominate', 'nextdominate', 'opt', 'banish', 'banishplay', 'rally', 'weaken', 'cheaper', 'block', 'create', 'lose', ...Object.keys(TOKENS)];
  const COLORS = { red: 1, yellow: 2, blue: 3 }, ANY = /^(?:an(?:y|other)?\s+|the\s+)?(?:attack(?:\s+action)?(?:\s+card)?|card|any)?$/i;
  const wanted = t => { const q = String(t).trim().match(/^(.*?)\s*\(\s*((?:red|yellow|blue)(?:\s*\/\s*(?:red|yellow|blue))*)\s*\)$/i), name = q ? q[1].trim() : String(t).trim(); return { name: ANY.test(name) ? '' : name, cols: q ? Object.keys(COLORS).filter(k => q[2].toLowerCase().split('/').some(x => x.trim() === k)) : [] }; };
  const names = t => [...new Set([t, ...String(t).split(/\s+or\s+/i)].map(x => { const w = wanted(x); return slug(w.name) + (w.cols.length ? '|' + w.cols.map(k => COLORS[k]).join('') : ''); }))];
  const fits = (ns, c) => ns.some(n => { const [s, p] = n.split('|'); return (!s || s === slug(c.name)) && (!p || (c.pitch > 0 && p.includes(c.pitch))); });
  // Reads a Combo sentence as it is written on a card, such as "Combo - If X was the last attack this combat chain,
  // this gets +2{p} and go again." Gives back the effect line and the text around it. A sentence with anything it
  // cannot read is left whole and reported in `miss`, so that a card never does half of what it says.
  function readCombo(text, self) {
    const src = String(text || ''), lead = /\bcombo\b[\s*_:\u2010-\u2015-]*(?=if\b)/i, h = src.match(lead); if (!h) return { fx: '', rest: src, miss: '' };
    const from = h.index + h[0].length, end = src.slice(from).search(/[.!](?=["\u201d')]*(\s|$))|\n/), stop = end < 0 ? src.length : from + end, line = src.slice(from, stop), chain = '(?:\\s+(?:on|of|in))?(?:\\s+(?:this|the|your))?(?:\\s+combat)?(?:\\s+chain)?(?:\\s+link)?', atk = '(?:last|previous)\\s+attack(?:\\s+action)?(?:\\s+card)?(?:\\s+(?:you\\s+)?(?:played|made))?';
    const m = line.match(new RegExp('^if\\s+(.+?)\\s+(?:was|is)\\s+(?:the|your)\\s+' + atk + chain + '\\s*,\\s*(.+)$', 'i')) || line.match(new RegExp('^if\\s+(?:the|your)\\s+' + atk + chain + '\\s+(?:was|is)\\s+(.+?)\\s*,\\s*(.+)$', 'i'));
    const fail = { fx: '', rest: src, miss: line.trim() }; if (!m) return fail;
    const hue = m[1].match(/^\s*(?:an?\s+)?((?:red|yellow|blue)(?:\s*(?:,|or|,\s*or)\s*(?:red|yellow|blue))*)$/i) || m[1].match(/^\s*an?\s+((?:red|yellow|blue)(?:\s*(?:,|or|,\s*or)\s*(?:red|yellow|blue))*)\s+(.+)$/i), cols = hue ? ' (' + hue[1].toLowerCase().match(/red|yellow|blue/g).join('/') + ')' : '';
    let who = (hue ? hue[2] || 'any attack' : m[1]).replace(/["\u201c\u201d:;]/g, ' ').replace(/^\s*(?:an?\s+|the\s+)?(?:(?:attack|card)\s+)?(?:named|called)\s+/i, '').replace(/\s+/g, ' ').trim(); if (!slug(who)) return fail; if (cols) who = ANY.test(who) ? 'any attack' + cols : who + cols;
    const body = m[2].toLowerCase().replace(/["\u201c\u201d]/g, ' '), cut = body.search(/when(?:ever)?\s+[^,]*?\bhits?\b/), tail = cut < 0 ? '' : body.slice(cut).replace(/^when(?:ever)?\s+.*?\bhits?\b(?:\s+(?:an?|the|your)\s+(?:opposing\s+)?(?:hero|opponent))?/, ''), out = [];
    const N = v => /^an?$/.test(v) ? 1 : +v, n = '(\\d+|an?)\\s+', RULES = [['next', /(?:your|the)\s+next\s+attack(?:\s+action)?(?:\s+card)?(?:\s+you\s+play)?(?:\s+this\s+(?:turn|combat\s+chain))?\s+(?:gets?|gains?|has)\s+\+\s*(\d+)\s*(?:\{p\}|power|attack)?/], ['nextgoagain', /(?:your|the)\s+next\s+attack(?:\s+action)?(?:\s+card)?(?:\s+this\s+turn)?\s+(?:gets?|gains?|has)\s+go\s+again/], ['power', /\+\s*(\d+)\s*(?:\{p\}|power|attack)?/], ['goagain', /go\s+again/], ['dominate', /dominate/], ['intimidate', /intimidate/], ['draw', new RegExp('draws?\\s+' + n + 'cards?')], ['arcane', new RegExp('deals?\\s+' + n + 'arcane\\s+damage(?:\\s+to\\s+(?:them|target\\s+hero|the\\s+defending\\s+hero|your\\s+opponent))?')], ['damage', new RegExp('deals?\\s+' + n + 'damage(?:\\s+to\\s+(?:them|target\\s+hero|the\\s+defending\\s+hero|your\\s+opponent))?')], ['life', /gains?\s+(\d+)\s*(?:life|\{h\})/], ['resource', /gains?\s+(\d+)\s*(?:\{r\}|resources?)/], ['ap', /gains?\s+(\d+|an)\s+action\s+points?/], ['discard', new RegExp('(?:they|your\\s+opponent|the\\s+defending\\s+hero)\\s+(?:must\\s+)?discards?\\s+' + n + '(?:random\\s+)?cards?')], ['opt', /opt\s+(\d+)/]];
    for (const [w, part] of [['play', cut < 0 ? body : body.slice(0, cut)], ['hit', tail]]) {
      let t = part; const acts = []; t = t.replace(/creates?\s+(\d+|an?)\s+([^,.]+?)\s+tokens?\b/g, (q, k, name, at) => { acts.push([at, `create ${name} ${N(k)}`]); return ' '.repeat(q.length); }); for (const [a, re] of RULES) { const q = t.match(re); if (!q) continue; t = t.replace(re, ' '); acts.push([q.index, q[1] ? `${a} ${N(q[1])}` : a]); }
      const own = self ? t.replace(String(self).toLowerCase(), ' ') : t, left = own.replace(/\b(this|attack|it|its|also|gets?|gains?|has|and|with|you|the|until|end|of|turn|combat|chain|power|bonus|an|additional)\b/g, ' ').replace(/[^a-z0-9+{}]/g, ''); if (left) return fail;
      if (acts.length) out.push(`${w === 'play' ? 'combo ' + who : 'hit if after ' + who}: ${acts.map(x => x[1]).join(', ')}`);
    }
    if (!out.length) return fail;
    return { fx: out.join('; '), rest: (src.slice(0, h.index).replace(/[*_]+$/, '') + src.slice(stop).replace(/^[.!]["\u201d')]*/, '')).trim(), miss: '' };
  }
  // Something a player gives up: 'pay 1', 'life 2', 'discard', 'discard 2' or 'discard power 6' (6 or more).
  const priceOf = t => { let m = t.match(/^(pay|life)\s+(\d+)$/); if (m && +m[2]) return { k: m[1], n: Math.min(20, +m[2]) }; m = t.match(/^discard(?:\s+(\d+))?(?:\s+power\s+(\d+))?$/); return m && m[1] !== '0' ? { k: 'discard', n: Math.min(5, +(m[1] || 1)), min: +(m[2] || 0) } : null; };
  const priceFx = h => h.k === 'discard' ? 'discard' + (h.n > 1 ? ' ' + h.n : '') + (h.min ? ' power ' + h.min : '') : `${h.k} ${h.n}`;
  function parseFx(src) {
    const cb = readCombo(src); if (cb.fx) src = [cb.rest.replace(/^[;.\s]+/, ''), cb.fx].filter(Boolean).join('; ');
    const out = [], bad = [];
    for (const raw of String(src || '').toLowerCase().split(';')) {
      const s = raw.trim().replace(/^combo\s+(?!if\b)([^:]+?)\s*:/, 'play if after $1:'); if (!s) continue;
      const xc = s.match(/^extra\s*:\s*(.+)$/); // an additional cost to play the card
      if (xc) { const hs = xc[1].split(',').map(t => [t.trim(), priceOf(t.trim())]), ok = hs.filter(([, h]) => h && h.k !== 'pay').map(([, h]) => ['extra', h.n, h]); hs.forEach(([t, h]) => { if (!h) bad.push(t); else if (h.k === 'pay') bad.push(t + ' (raise the cost of the card instead)'); }); if (ok.length) out.push({ w: 'extra', c: null, n: 0, a: ok }); continue; }
      const m = s.match(/^(\w+)(?:\s+if\s+(\w+)(?:\s+([^:]+?))?)?\s*:\s*(.+)$/);
      if (!m || !(WHEN.includes(m[1]) || TOKWHEN.includes(m[1])) || (m[2] && (!COND.includes(m[2]) || (m[2] === 'after' ? !m[3] : !BARE.includes(m[2]) && !/^\d+$/.test(m[3] || ''))))) { bad.push(s); continue; }
      const acts = [];
      for (const a of m[4].split(',')) {
        const mk = a.trim().match(/^create\s+(?:an?\s+)?(\D.*?)(?:\s+tokens?)?(?:\s+(\d+))?(?:\s+tokens?)?$/); if (mk && slug(mk[1])) { const k = slug(mk[1]); acts.push(TOKENS[k] ? [k, Math.min(20, +(mk[2] || 1))] : ['create', Math.min(20, +(mk[2] || 1)), k]); continue; }
        const ls = a.trim().match(/^lose\s+(\d+)(?:\s+unless\s+(.+))?$/); if (ls) { const h = ls[2] ? priceOf(ls[2].trim()) : null; if (!+ls[1] || (ls[2] && !h)) bad.push(a.trim()); else acts.push(['lose', Math.min(20, +ls[1]), h]); continue; }
        const nf = a.trim().match(/^next\s+(\d+)\s+for\s+(.+)$/); if (nf && slug(nf[2])) { acts.push(['nextfor', Math.min(20, +nf[1]), nf[2]]); continue; } // only an attack with this name
        const q = a.trim().match(/^(\w+)(?:\s+(\d+))?$/);
        if (!q || q[1] === 'create' || q[1] === 'nextfor' || q[1] === 'lose' || !DO.includes(q[1])) { bad.push(a.trim()); continue; }
        if (q[1] === 'block' && m[1] !== 'defend') { bad.push(a.trim() + ' (write it as defend: ' + a.trim() + ')'); continue; }
        acts.push([q[1], q[2] ? Math.min(20, +q[2]) : 1]);
      }
      if (acts.length) out.push({ w: m[1], c: m[2] || null, n: m[2] === 'after' ? slug(m[3]) : +(m[3] || 0), a: acts, ...(m[2] === 'after' ? { t: m[3], ns: names(m[3]) } : {}) });
    }
    return { fx: out, bad };
  }
  const title = t => t.split(/[\s-]+/).map((w, i) => i && /^(of|the|and|or|in|on|a|an|to|for|from)$/.test(w) ? w : cap(w)).join(' ');
  // 'moth dive (red) or salt step' as card filters, one for each set of colors.
  function who(t) {
    const by = new Map(); for (const x of String(t).split(/\s+or\s+/i)) { const w = wanted(x), k = w.cols.join(); if (!by.has(k)) by.set(k, { names: [], cols: w.cols, any: false }); const b = by.get(k); if (w.name) b.names.push(title(w.name)); else b.any = true; }
    return [...by.values()].map(b => ({ ...(b.any ? {} : { names: b.names }), ...(b.cols.length ? { colors: b.cols.map(c => COLORS[c]) } : {}) }));
  }
  const IFS = { chain: n => ({ is: 'chain', n }), hits: n => ({ is: 'hits', n }), pitched: n => ({ is: 'pitched', n }), nth: n => ({ is: 'nth', n }), banished: n => ({ is: 'banished', n }), grave: n => ({ is: 'grave', n }), behind: () => ({ is: 'behind' }), cost: n => ({ is: 'this', cards: { minCost: n } }), power: n => ({ is: 'this', cards: { minPower: n } }), weapon: () => ({ is: 'this', cards: { kind: 'weapon' } }), attackcard: () => ({ is: 'this', cards: { kind: 'attack' } }), handblock: () => ({ is: 'by', from: 'hand' }), gearblock: () => ({ is: 'by', from: 'gear' }) };
  const ACT = { next: n => ({ do: 'power', n, to: 'next' }), nextgoagain: () => ({ do: 'goagain', to: 'next' }), nextdominate: () => ({ do: 'dominate', to: 'next' }), rally: n => ({ do: 'power', n, to: 'all' }), weaken: n => ({ do: 'power', n: -n, to: 'foe' }), cheaper: n => ({ do: 'cheaper', n, to: 'next' }), power: n => ({ do: 'power', n, to: 'this' }), goagain: () => ({ do: 'goagain', to: 'this' }), dominate: () => ({ do: 'dominate', to: 'this' }), block: n => ({ do: 'defense', n }), discard: n => ({ do: 'foediscard', n }), banish: n => ({ do: 'mill', n }), banishplay: n => ({ do: 'dig', n }), create: (n, k) => ({ do: 'create', n, token: k }), nextfor: (n, t) => who(t).map(cards => ({ do: 'power', n, to: 'next', cards })) };
  const price = h => h.k === 'pay' ? { pay: 'resource', n: h.n } : h.k === 'life' ? { pay: 'life', n: h.n } : { pay: 'discard', n: h.n, ...(h.min ? { cards: { minPower: h.min } } : {}) };
  // fx: the effect line. use: an old ability { cost, ap, destroy, fxs }. type: what kind of card it is on.
  function convert(fx, use, type) {
    const on = type === 'attack' || type === 'weapon', out = [];
    const acts = l => l.filter(x => !(x[0] === 'lose' && x[2])).flatMap(([d, n, k]) => TOKENS[d] ? [{ do: 'create', n, token: d }] : d === 'lose' ? [{ do: 'power', n: -n, to: 'this' }] : ACT[d] ? [].concat(ACT[d](n, k)) : [{ do: d, n }]);
    for (const f of parseFx(fx).fx) {
      if (f.w === 'extra') { out.push({ when: 'toPlay', cost: f.a.map(x => price(x[2])) }); continue; }
      const when = f.w === 'play' ? on ? 'attack' : 'play' : f.w === 'crush' ? 'hit' : f.w === 'defend' ? 'block' : f.w === 'attack' ? 'myattack' : f.w === 'hit' && type === 'token' ? 'myhit' : f.w;
      const base = f.w === 'crush' ? [{ is: 'dealt', n: 4 }] : [], ifs = f.c === 'after' ? who(f.t).map(cards => [...base, { is: 'prev', cards }]) : [f.c ? [...base, IFS[f.c](f.n)] : base];
      for (const c of ifs) {
        const l = acts(f.a); if (l.length) out.push({ when, if: c, do: l });
        for (const x of f.a) if (x[0] === 'lose' && x[2]) out.push({ when, if: c, cost: [price(x[2])], do: [], else: [{ do: 'power', n: -x[1], to: 'this' }] });
      }
    }
    if (use && use.fxs) { const l = parseFx(/:/.test(use.fxs) ? use.fxs : 'play: ' + use.fxs).fx.flatMap(f => acts(f.a)); if (l.length) out.push({ when: 'use', cost: [...(+use.cost ? [{ pay: 'resource', n: +use.cost }] : []), ...(use.ap ? [{ pay: 'ap' }] : []), ...(use.destroy ? [{ pay: 'destroy' }] : [])], do: l }); }
    return G.Rules.clean(out);
  }
  G.Legacy = { convert, parseFx, readCombo };
})(globalThis);
