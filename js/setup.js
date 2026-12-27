// Before the duel: heroes are revealed, a die each decides who chooses to go first, both players pick the equipment that starts in the
// arena and show it, then pick their deck from the main deck and the sideboard. What is picked here lasts for one duel: the saved deck stays as it is.
(function (G) {
  const { DB, DECKS } = Cards, { card: face, esc, rich } = Face, R = G.Rules, $ = id => document.getElementById(id), box = $('setup');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = ms => new Promise(r => setTimeout(r, calm ? Math.min(ms, 120) : ms));
  const GEAR = ['weapon', 'offhand', 'head', 'chest', 'arms', 'legs'], isGear = id => GEAR.includes(DB[id].type);

  // ---- sound ----
  // One buffer of small noises: `f(add)` places them, where add(at, length, cutoff, volume, decay) is a burst of filtered noise.
  function bursts(ac, out, len, vol, low, f) {
    const sr = ac.sampleRate, n = Math.ceil(sr * len), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0), W = Math.random;
    f((at, dur, cut, v, tau) => { const s = Math.floor(at * sr), m = dur * sr; let a = 0; for (let i = 0; i < m && s + i < n; i++) { a += ((W() * 2 - 1) - a) * cut; d[s + i] += a * v * Math.exp(-i / sr / tau) * Math.min(1, i / 8, (m - i) / 20); } },
      (at, hz, v, tau) => { const s = Math.floor(at * sr), w = Math.PI * 2 * hz / sr; for (let i = 0; i < tau * 8 * sr && s + i < n; i++) d[s + i] += Math.sin(w * i) * v * Math.exp(-i / sr / tau) * Math.min(1, i / 6); });
    const src = ac.createBufferSource(), hp = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = b; hp.type = 'highpass'; hp.frequency.value = low; g.gain.value = vol; src.connect(hp).connect(g).connect(out); src.start(ac.currentTime + .004);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  // A resin die landing on a wooden tray: a hard click with the board knocking under it.
  const clack = v => (ac, out) => bursts(ac, out, .16, .75 * v, 160, (hiss, ring) => { const k = rnd(.9, 1.12); hiss(0, .012, .7, 1, .0022); ring(0, 2150 * k, .4, .006); ring(0, 3420 * k, .24, .004); ring(0, 410 * k, .6, .014); ring(.001, 235 * k, .55, .022); if (Math.random() < .5) { hiss(.03, .008, .7, .35, .002); ring(.03, 2400 * k, .16, .005); } });
  // Two halves of a sleeved deck riffled together: the edges run off the thumbs faster and faster, then the deck is pushed square.
  const riffle = (ac, out) => bursts(ac, out, .85, .62, 420, (hiss, ring) => {
    let at = .02; for (let i = 0; i < 34; i++) { const v = .35 + .5 * Math.sin(Math.PI * i / 34) * rnd(.7, 1.1); hiss(at, .016, .75, v, .0026); ring(at, rnd(1500, 2900), v * .16, .0022); at += rnd(.011, .02) * (1.25 - i / 60); }
    hiss(at + .02, .13, .3, .42, .05); hiss(at + .13, .03, .5, .9, .006); ring(at + .13, 520, .3, .012);
  });
  // Half the deck lifted off, slid across and tapped down.
  const cut = (ac, out) => bursts(ac, out, .5, .6, 260, (hiss, ring) => { hiss(.01, .16, .34, .4, .09); hiss(.25, .03, .55, .95, .007); ring(.25, 340, .5, .018); ring(.25, 1500, .2, .005); });
  // One sleeved card pulled off the deck: a short rising slide and the snap as it leaves.
  const drawn = (ac, out) => bursts(ac, out, .26, .6, 700, (hiss, ring) => { for (let i = 0; i < 9; i++) hiss(.004 + i * .0095, .013, .35 + i * .05, .14 + i * .045, .008); hiss(.098, .02, .8, .95, .0034); ring(.098, rnd(1700, 2300), .24, .004); hiss(.128, .012, .7, .3, .003); });
  const play = f => G.UI.effect(f);

  // ---- the frame around every step ----
  const STEPS = ['Dice', 'Equipment', 'Deck'];
  let token = 0, finish = null, tap = null;
  function frame(step, title, text, body, foot) {
    box.innerHTML = `<header><button data-st="quit">Menu</button><ol>${STEPS.map((s, i) => `<li class="${i < step ? 'was' : i === step ? 'on' : ''}"${i === step ? ' aria-current="step"' : ''}>${s}</li>`).join('')}</ol></header>
      <div class="sh"><h2 id="st-title">${title}</h2><p id="st-text" role="status">${text}</p></div><div class="sb" id="st-body">${body}</div><footer id="st-foot">${foot}</footer>`;
    $('st-body').scrollTop = 0;
  }
  const say = (title, text) => { $('st-title').textContent = title; $('st-text').textContent = text; }, foot = h => { $('st-foot').innerHTML = h; };
  const press = names => new Promise(r => { tap = k => { if (names.includes(k)) { tap = null; r(k); } }; });
  const flip = (id, i) => `<div class="flip" data-id="${esc(id)}" tabindex="0" aria-label="${esc(DB[id].name)}, hold to read it" style="--d:${(i * .14).toFixed(2)}s"><div class="back"></div>${face(DB[id])}</div>`;

  // ---- the dice ----
  // Opposite faces add up to seven. TURN is how the cube is turned to show each number.
  const SPOTS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }, SIDE = { 1: '', 6: 'rotateY(180deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)' }, TURN = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
  const cube = `<i class="shade"></i><div class="cube">${[1, 2, 3, 4, 5, 6].map(n => `<div style="transform:${SIDE[n]} translateZ(calc(var(--die)/2))">${SPOTS[n].map(a => `<b style="grid-area:${Math.ceil(a / 3)}/${(a - 1) % 3 + 1}"></b>`).join('')}</div>`).join('')}</div>`;
  const HOPS = [0, .27, .49, .66, .79, .89, .95];
  function tray(tk) {
    const el = $('tray'), W = el.clientWidth, H = el.clientHeight, size = $('die0').offsetWidth, half = size * .7, ds = [0, 1].map(i => ({ el: $('die' + i), x: W / 2, y: i ? half + 14 : H - half - 14, h: 0, vx: 0, vy: 0, p: 1, hop: 0, rx: 0, ry: 0, rz: i ? -9 : 9, n: 0 }));
    let raf = 0, last = 0, rest = 0, over = null, grab = null, open = false, went = null;
    const put = d => {
      d.x = Math.max(half, Math.min(W - half, d.x)); d.y = Math.max(half, Math.min(H - half, d.y));
      d.el.style.transform = `translate(${d.x - size / 2}px,${d.y - size / 2}px)`; d.el.lastChild.style.transform = `translateY(${-d.h * .45}px) scale(${1 + d.h / 170}) rotateX(-16deg) rotateY(13deg) rotateZ(${d.rz}deg) rotateX(${d.rx}deg) rotateY(${d.ry}deg)`;
      d.el.firstChild.style.transform = `translate(${5 + d.h * .3}px,${8 + d.h * .5}px)`; d.el.firstChild.style.opacity = .75 - d.h / 130;
    };
    const near = (a, to, turns) => { const k = Math.round((a - to) / 360) + turns; return to + 360 * k; };
    function toss(d, vx, vy) {
      const v = Math.hypot(vx, vy) || 1, s = Math.max(.75, Math.min(2.6, v)); d.vx = vx / v * s; d.vy = vy / v * s; d.n = 1 + Math.floor(Math.random() * 6); d.p = 0; d.hop = 0; const [fx, fy] = TURN[d.n];
      d.from = [d.rx, d.ry, d.rz]; d.to = [near(d.rx, fx, d.vy < 0 ? 3 : -3), near(d.ry, fy, d.vx < 0 ? -2 : 2), rnd(-28, 28)]; d.big = 34 + s * 14; d.el.classList.add('live'); d.time = 1300 + s * 180;
      if (calm) { d.p = 1; [d.rx, d.ry, d.rz] = d.to; put(d); } else play(clack(.35));
    }
    const wall = (d, v) => { d.p < .9 && play(clack(v * (1 - d.p))); };
    function loop(t) {
      if (tk !== token) return; const dt = Math.min(34, last ? t - last : 16); last = t;
      for (const d of ds) if (d.p < 1) {
        d.p = Math.min(1, d.p + dt / d.time); const k = 1 - d.p, q = 1 - k * k; d.x += d.vx * k * dt; d.y += d.vy * k * dt;
        if (d.x < half) { d.vx = Math.abs(d.vx) * .8; wall(d, .8); } else if (d.x > W - half) { d.vx = -Math.abs(d.vx) * .8; wall(d, .8); } if (d.y < half) { d.vy = Math.abs(d.vy) * .8; wall(d, .8); } else if (d.y > H - half) { d.vy = -Math.abs(d.vy) * .8; wall(d, .8); }
        [d.rx, d.ry, d.rz] = d.from.map((a, i) => a + (d.to[i] - a) * q);
        let i = HOPS.length - 1; while (d.p < HOPS[i]) i--; if (i > d.hop) { d.hop = i; play(clack(.9 * (1 - HOPS[i]) + .1)); } const a = HOPS[i], z = HOPS[i + 1] ?? 1, u = (d.p - a) / (z - a); d.h = 4 * u * (1 - u) * d.big * (1 - a) ** 1.6;
        put(d);
      }
      const [a, b] = ds, dx = a.x - b.x, dy = a.y - b.y, r = Math.hypot(dx, dy) || 1, min = size * 1.36;
      if (r < min) { // the dice knock against each other
        const nx = dx / r, ny = dy / r, push = min - r, rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny; for (const [d, s] of [[a, 1], [b, -1]]) { d.x += nx * push / 2 * s; d.y += ny * push / 2 * s; }
        if (rel < 0) { a.vx -= rel * nx; a.vy -= rel * ny; b.vx += rel * nx; b.vy += rel * ny; play(clack(.6)); } put(a); put(b);
      }
      if (ds.every(d => d.p >= 1) && (r > min - 1 || ++rest > 40)) { // never at rest on top of each other
         ds.forEach(d => { d.h = 0; put(d); }); over && over(); } else raf = requestAnimationFrame(loop);
    }
    // The player holds the die, moves it, and lets go in the direction it should roll. A tap rolls it straight ahead.
    const me = ds[0];
    function release(vx, vy) {
      if (!open) return; open = false; rest = 0; box.querySelector('#die0').classList.remove('wait'); if (Math.hypot(vx, vy) < .22) { vx = rnd(-.7, .7); vy = -rnd(1.3, 2); }
      toss(me, vx, vy); toss(ds[1], rnd(-.9, .9), rnd(1, 1.9)); last = 0; went && went(); if (calm) { put(ds[1]); setTimeout(() => over && over(), 60); } else raf = requestAnimationFrame(loop);
    }
    me.el.onpointerdown = e => { if (!open || grab) return; e.preventDefault(); try { me.el.setPointerCapture(e.pointerId); } catch { } grab = { id: e.pointerId, ox: me.x - e.clientX, oy: me.y - e.clientY, at: [[e.timeStamp, e.clientX, e.clientY]] }; me.h = 16; put(me); };
    me.el.onpointermove = e => { if (!grab || e.pointerId !== grab.id) return; me.x = e.clientX + grab.ox; me.y = e.clientY + grab.oy; me.rx -= (e.clientY - grab.at[grab.at.length - 1][2]) * .8; me.ry += (e.clientX - grab.at[grab.at.length - 1][1]) * .8; put(me); grab.at.push([e.timeStamp, e.clientX, e.clientY]); };
    const up = e => { if (!grab || e.pointerId !== grab.id) return; const l = grab.at.filter(q => e.timeStamp - q[0] < 110), a = l[0] || [e.timeStamp, e.clientX, e.clientY], dt = Math.max(16, e.timeStamp - a[0]); grab = null; release((e.clientX - a[1]) / dt, (e.clientY - a[2]) / dt); };
    me.el.onpointerup = up; me.el.onpointercancel = up; me.el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); release(0, 0); } };
    ds.forEach(put);
    return { roll: onGo => new Promise(r => { open = true; went = onGo; over = () => { over = null; cancelAnimationFrame(raf); r(ds.map(d => d.n)); }; me.el.classList.add('wait'); }) };
  }
  async function dice(picks, tk) {
    const h = picks.map(k => DB[DECKS[k].hero]), foe = h[1].name;
    frame(0, 'Flick your die', 'The higher roll chooses who goes first.', `<div class="vs">${[0, 1].map(i => `<div class="vh" id="vh${i}">${flip(DECKS[picks[i]].hero, 1 + i * 2)}<b>${i ? esc(foe) : 'You'}</b><em id="n${i}" aria-hidden="true"></em></div>`).join('')}</div><div id="tray"><div class="die" id="die1" aria-hidden="true">${cube}</div><div class="die" id="die0" role="button" tabindex="0" aria-label="Your die. Flick it, or press to roll">${cube}</div></div>`, '');
    const t = tray(tk); let n; play((a, o) => { G.UI.flick(a, o, .15); G.UI.flick(a, o, .43); });
    for (;;) {
      n = await t.roll(() => { say('Rolling', 'The higher roll chooses who goes first.'); for (const i of [0, 1]) $('n' + i).textContent = ''; }); if (tk !== token) return;
      for (const i of [0, 1]) $('n' + i).textContent = n[i]; if (n[0] !== n[1]) break; say(`You both rolled ${n[0]}`, 'Flick your die again.');
    }
    const won = n[0] > n[1]; $('vh' + (won ? 0 : 1)).classList.add('won'); $('vh' + (won ? 1 : 0)).classList.add('lost');
    if (won) { say(`You won the roll, ${n[0]} to ${n[1]}`, 'Choose who takes the first turn.'); foot('<button class="go" data-st="first">I go first</button><button data-st="second">I go second</button>'); return await press(['first', 'second']) === 'first' ? 0 : 1; }
    say(`You lost the roll, ${n[0]} to ${n[1]}`, `${foe} chooses to go first.`); foot('<button class="go" data-st="on">Choose my equipment</button>'); await press(['on']); return 1;
  }

  // ---- choosing cards ----
  // Every copy of a card is a tile of its own: lit when it is in, gray when it stays out. A tile never moves, so it is easy to change your mind.
  const tile = (x, i) => `<button class="pk${x.on ? ' on' : ''}" data-i="${i}" data-id="${esc(x.id)}" aria-pressed="${x.on}" aria-label="${esc(DB[x.id].name)}">${face(DB[x.id])}</button>`;
  const part = (title, l, all) => l.length ? `<h3>${title}</h3><div class="pg">${l.map(x => tile(x, all.indexOf(x))).join('')}</div>` : '';
  const order = l => l.map((id, i) => [id, i]).sort((a, b) => GEAR.indexOf(DB[a[0]].type) - GEAR.indexOf(DB[b[0]].type) || a[1] - b[1]).map(x => x[0]);
  const fit = l => R.outfit(l.map(x => DB[x.id]));
  // Puts a piece in. Whatever is in its place goes out: the same body slot, or as many hands as it needs.
  function wear(all, x) {
    const cur = all.filter(y => y.on && y !== x), held = cur.filter(y => ['weapon', 'offhand'].includes(DB[y.id].type)); let why = '';
    for (let drop = 0; drop <= held.length; drop++) { const l = [x, ...cur.filter(y => !held.slice(held.length - drop).includes(y))], f = fit(l), no = f.out.find(o => l[o.i] === x); if (no) { why = why || no.why; continue; } const ok = new Set(f.ok.map(i => l[i])); for (const y of all) y.on = ok.has(y); return ''; }
    return why;
  }
  function unwear(all, x) { x.on = false; const l = all.filter(y => y.on), ok = new Set(fit(l).ok.map(i => l[i])); for (const y of all) y.on = ok.has(y); } // an off-hand cannot stay without its weapon
  const gearOf = d => [...order(d.gear).map(id => ({ id, on: true })), ...order([...(d.spare || []), ...(d.bench || []).filter(isGear)]).map(id => ({ id, on: false, side: true }))];
  const mainOf = d => [...d.main.map(id => ({ id, on: true })), ...(d.bench || []).filter(id => !isGear(id)).map(id => ({ id, on: false, side: true }))];
  const paint = all => { for (const b of box.querySelectorAll('.pk')) { const on = all[+b.dataset.i].on; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } };
  const names = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];

  async function equip(d, tk) {
    const all = gearOf(d), HOW = 'Lit pieces start in the arena, gray ones stay out. Tap to change, hold to read.', no = !all.length;
    frame(1, 'Choose your equipment', no ? 'This deck has no equipment.' : HOW, part('Your equipment', all.filter(x => !x.side), all) + part('Sideboard', all.filter(x => x.side), all), '<button class="go" data-st="on">Ready</button>');
    box.onpick = i => {
      const x = all[i], was = all.filter(y => y.on); if (x.on) unwear(all, x); else { const why = wear(all, x); if (why) { $('st-text').textContent = `${DB[x.id].name} cannot start in the arena: ${why}.`; return; } }
      const out = was.filter(y => !y.on && y !== x).map(y => DB[y.id].name); $('st-text').textContent = out.length ? `${names(out)} ${out.length > 1 ? 'were' : 'was'} taken out${x.on ? ` to make room for ${DB[x.id].name}` : ' too'}.` : HOW; paint(all); play(G.UI.flick);
    };
    await press(['on']); box.onpick = null; return all.filter(x => x.on).map(x => x.id);
  }
  async function showGear(mine, theirs, foe) {
    const row = (t, l, k) => `<h3>${t}</h3><div class="pg">${l.length ? order(l).map((id, i) => flip(id, i + k)).join('') : '<p>No equipment</p>'}</div>`;
    frame(1, 'Equipment revealed', 'Both players show what starts in the arena. Hold a piece to read it.', row(`${esc(foe)}`, theirs, 0) + row('You', mine, theirs.length), '<button class="go" data-st="on">Choose my deck</button>');
    play((a, o) => { for (let i = 0; i < Math.min(12, mine.length + theirs.length); i++) G.UI.flick(a, o, .12 + i * .14); }); await press(['on']);
  }
  async function deck(d) {
    const all = mainOf(d), need = Cards.FORMAT.main, COLOR = ['', 'red', 'yellow', 'blue'];
    const count = () => {
      const l = all.filter(x => x.on), off = l.length - need, by = [1, 2, 3].map(p => [l.filter(x => DB[x.id].pitch === p).length, COLOR[p]]).filter(x => x[0]).map(x => x.join(' ')), b = $('st-foot').querySelector('button');
      $('st-text').textContent = `${l.length} of ${need} cards in your deck${by.length ? ': ' + names(by) : ''}. Lit cards are in, gray ones stay out.`;
      b.disabled = off !== 0; b.textContent = off ? `${off > 0 ? 'Take out' : 'Add'} ${Math.abs(off)} card${Math.abs(off) === 1 ? '' : 's'}` : 'Shuffle up';
    };
    frame(2, 'Choose your deck', '', part('Main deck', all.filter(x => !x.side), all) + part('Sideboard', all.filter(x => x.side), all), '<button class="go" data-st="on">Shuffle up</button>'); count();
    box.onpick = i => { all[i].on = !all[i].on; paint(all); count(); play(G.UI.flick); }; await press(['on']); box.onpick = null; return all.filter(x => x.on).map(x => x.id);
  }

  // The computer knows only what a player would at this point: your hero. It starts with the deck as it was built, fills a free place from its
  // sideboard, and brings Arcane Barrier against a hero that deals arcane damage. It does not see what you picked.
  // A wizard hardly ever attacks, so cards that only block make room for life gain.
  const WIZ = /wizard/i, does = c => c.rules.flatMap(r => G.Rules.flat(G.Rules.every(r))).map(x => x.do), heals = id => does(DB[id]).includes('life');
  // How little a card does against a wizard, the least first: a block card that at most looks at the deck, other block cards, defense reactions, then the rest by attack.
  const idle = id => { const c = DB[id], own = c.types.some(t => ['attack', 'action', 'instant', 'attackreaction'].includes(t)); return own ? 50 + (c.power || 0) + does(c).length + (c.type === 'attack' ? 0 : 5) : (c.type === 'block' ? 0 : 20) + does(c).filter(k => !['look', 'opt', 'defense', 'bottom'].includes(k)).length * 4 - (c.def || 0) * .1; };
  function rival(d, foe) {
    const all = gearOf(d), who = JSON.stringify(foe.tags || {}) + ' ' + (foe.sub || ''), wizard = WIZ.test(who), arcane = wizard || /runeblade/i.test(who) || /arcane damage/i.test(foe.text || '');
    const stops = c => (c.ab || 0) + (c.sv ? .5 : 0); // Arcane Barrier works all duel, Spellvoid once
    for (const x of all.filter(y => !y.on)) { const c = DB[x.id], cur = all.find(y => y.on && DB[y.id].type === c.type), l = [...all.filter(y => y.on), x]; if (!fit(l).out.length) x.on = true; else if (arcane && cur && !['weapon', 'offhand'].includes(c.type) && stops(c) > stops(DB[cur.id])) { cur.on = false; x.on = true; } }
    // It plays by the same rule: exactly 40. Cards over that are left out by chance, and missing ones come from its sideboard.
    const N = Cards.FORMAT.main, main = d.main.slice(), more = (d.bench || []).filter(id => !isGear(id)), any = l => l.splice(Math.floor(Math.random() * l.length), 1)[0];
    if (wizard) {
      const least = () => main.filter(id => !heals(id)).sort((a, b) => idle(a) - idle(b))[0], out = id => main.splice(main.indexOf(id), 1)[0], bring = more.filter(heals), rest = more.filter(id => !heals(id)).sort((a, b) => idle(b) - idle(a));
      while (main.length > N) out(least() || main[0]); while (main.length < N && bring.length + rest.length) main.push(bring.length ? bring.shift() : rest.shift());
      while (bring.length && least()) { out(least()); main.push(bring.shift()); }
      while (rest.length && least() && idle(least()) < 3 && idle(rest[0]) >= 50) { out(least()); main.push(rest.shift()); } // nothing left to heal with, but any attack beats a card that only blocks
    }
    while (main.length > N) any(main); while (main.length < N && more.length) main.push(any(more));
    return { gear: all.filter(x => x.on).map(x => x.id), main };
  }

  // Runs every step. Gives { first, decks } for the engine, or null when the player goes back to the menu.
  function open(picks) {
    if (finish) finish(null); const tk = ++token, d = picks.map(k => DECKS[k]); box.onpick = null; tap = null; G.UI.show('setup');
    return new Promise(r => {
      finish = v => { if (tk !== token) return; token++; finish = null; tap = null; box.onpick = null; box.innerHTML = ''; r(v); };
      (async () => {
        const first = await dice(picks, tk); if (tk !== token) return; const ai = rival(d[1], DB[d[0].hero]);
        const gear = await equip(d[0], tk); await showGear(gear, ai.gear, DB[d[1].hero].name); const main = await deck(d[0]);
        finish({ first, decks: [{ ...d[0], gear, main }, { ...d[1], ...ai }] });
      })();
    });
  }

  // ---- taps, and holding a card to read it ----
  let held = null, read = false;
  const drop = () => { if (held) clearTimeout(held.t); held = null; };
  box.addEventListener('pointerdown', e => { read = false; drop(); const c = e.target.closest('[data-id]'); if (c) held = { x: e.clientX, y: e.clientY, t: setTimeout(() => { held = null; read = true; G.UI.zoom(DB[c.dataset.id]); }, 420) }; });
  box.addEventListener('pointermove', e => { if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 9) drop(); });
  for (const k of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(k, drop);
  for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { if (read) setTimeout(() => { read = false; }, 60); }, true);
  box.addEventListener('contextmenu', e => e.preventDefault());
  box.addEventListener('click', e => {
    if (read) { read = false; return; } const b = e.target.closest('button'); if (b && b.dataset.st === 'quit') return finish && finish(null); if (b && b.dataset.st) return tap && tap(b.dataset.st);
    if (b && b.dataset.i) return box.onpick && box.onpick(+b.dataset.i); const c = e.target.closest('.flip'); if (c) G.UI.zoom(DB[c.dataset.id]);
  });
  box.addEventListener('keydown', e => { const c = e.target.closest('.flip'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); G.UI.zoom(DB[c.dataset.id]); } });
  G.Setup = { open, rival, sounds: { clack: clack(1), riffle, cut, drawn } };
})(globalThis);
