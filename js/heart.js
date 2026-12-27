// What stands behind a life total. With the player's own gem saved in their art (one picture of it alight, one gone dark) it is the gem,
// whose light fades with the life that is left. Without it, it is a heart.
// The heart: the same drawing three times, one over the other. At the bottom the empty muscle, over it the heart full
// of blood, cut off at the level of the life that is left, and a thin bright line where the blood ends.
(function (G) {
  const BODY = 'M20 21.5C12 22 7.5 30 9.5 39.5C11.5 48.5 22 55 32 59.5C38.5 62.3 43.5 61.5 46.8 57C52.5 49.5 57.5 42 56.5 32.5C55.5 24.5 49.5 19.5 42 19.5C35 18 27 18.5 20 21.5Z';
  const CAVA = 'M18.5 26C17 19 17.5 12 17.5 5', CAVB = 'M13 42C9 45 7.5 48 7 52', AORTA = 'M30 25C28.5 13 32 8.5 38.5 8.5C44 8.5 46.5 12 46 19', STUBS = 'M33.5 9L32 3M38.5 8L39 2.2M43 9.5L46 4', LUNG = 'M38 27C37.5 19 43 15.5 54 15';
  const LEFT = 'M36.5 24C34.5 33 41.5 42 44.5 56M37.5 34C33 37 31 41 31.5 46M40 41C45 41.5 48.5 44.5 50 48M41.5 24.5C48 25.5 52 29.5 53 35', RIGHT = 'M22 23C18 29 17.5 36 22 42C26 47 32 50.5 37 55.5M19 34C15.5 35.5 13.5 38 13 41M22 42C22 46 24 49 26.5 51';
  const pipe = (d, w, c) => `<path d="${d}" stroke="${c.edge}" stroke-width="${w + 1.8}"/><path d="${d}" stroke="${c.tube}" stroke-width="${w}"/><path d="${d}" stroke="${c.lit}" stroke-width="${w * .28}" transform="translate(-${(w * .2).toFixed(1)} -.4)" opacity=".6"/>`;
  const LOOK = {
    empty: { edge: '#0e0809', tube: '#4a3a3e', lit: '#7a6366', blue: '#3d3d47', a: '#74525a', b: '#4f373e', c: '#2c1c21', cor: '#1d1013', fat: '#51423d', shine: .1 },
    full: { edge: '#2f0406', tube: '#b3231f', lit: '#ff9a84', blue: '#54506f', a: '#ee5444', b: '#b01c1c', c: '#4d070b', cor: '#5f0710', fat: '#e2a273', shine: .42 },
    rim: { edge: '#ff8a70', tube: '#ffb09a', lit: '#ffd9cc', blue: '#ffb09a', a: '#ffb8a2', b: '#ff927a', c: '#e8604e', cor: '#ff927a', fat: '#ffb8a2', shine: 0 }
  };
  const draw = k => {
    const c = LOOK[k], v = { ...c, tube: c.blue }; return `<svg class="h-${k}" viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="hb-${k}" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="${c.a}"/><stop offset=".48" stop-color="${c.b}"/><stop offset="1" stop-color="${c.c}"/></radialGradient></defs><g fill="none" stroke-linecap="butt" stroke-linejoin="round">`
      + pipe(CAVB, 4.5, v) + pipe(CAVA, 6.5, v) + pipe(STUBS, 3, c) + pipe(AORTA, 7.5, c) + pipe(LUNG, 6.5, v)
      + `<path d="${BODY}" fill="url(#hb-${k})" stroke="${c.edge}" stroke-width="1.5"/><path d="M21 22.5C28 27 42 27.5 54 27" stroke="${c.fat}" stroke-width="2.4" stroke-linecap="round" opacity=".5"/>`
      + `<g stroke-linecap="round"><path d="${LEFT}" stroke="${c.fat}" stroke-width="2.2" opacity=".34"/><path d="${LEFT}${RIGHT}" stroke="${c.cor}" stroke-width="1.1"/><path d="${RIGHT}" stroke="${c.blue}" stroke-width=".7" transform="translate(1 .4)"/></g>`
      + `<path d="M14.5 31C15 27.5 17.5 25.5 21 25" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity="${c.shine}"/><path d="M46 24.5C49.5 25.5 52 28 53 31" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="${c.shine * .7}"/></g></svg>`;
  };
  const ART = ['empty', 'full', 'rim'].map(draw).join('');
  // How far down (in hundredths of the picture) the blood stands when 0, 5, 10 ... 100 parts in a hundred of the heart are filled.
  const LEVEL = [100, 86.6, 80.9, 76.9, 73.3, 69.7, 66.3, 62.7, 59.1, 55.6, 52, 48.6, 45, 41.3, 37.2, 32.8, 28, 23, 18, 12.3, 2.8];
  const level = share => { const x = Math.max(0, Math.min(1, share)) * 20, i = Math.min(19, Math.floor(x)); return LEVEL[i] + (LEVEL[i + 1] - LEVEL[i]) * (x - i); };
  const LIT = 'zz-gem-lit', DIM = 'zz-gem-dim', kept = [];
  function gem() { const u = G.Store && G.Store.urls; if (!u || !u[LIT] || !u[DIM]) return null; if (!kept.length) for (const k of [DIM, LIT]) { const im = new Image(); im.src = u[k]; kept.push(im); } return [u[DIM], u[LIT]]; } // held on to, so a new drawing never flickers
  // The table is drawn afresh after every move, so each heart remembers when its life last changed and where in its beat it is.
  const DRAIN = 1100, KNOCK = 500, BEAT = 5000, FAST = 1600, mem = [null, null];
  function heart(i, life, max, label) {
    const now = performance.now(); let m = mem[i]; if (!m || m.max !== max) m = mem[i] = { life, max, from: life, at: -1e6 };
    if (m.life !== life) { const k = Math.min(1, (now - m.at) / DRAIN); Object.assign(m, { from: m.from + (m.life - m.from) * k, hurt: life < m.life, life, at: now }); }
    const ago = now - m.at, low = life <= 6 && life > 0, a = level(m.from / max), b = level(life / max), moving = ago < DRAIN, beat = low ? FAST : BEAT, stone = gem(), glow = x => Math.max(0, Math.min(1, x / max)).toFixed(3);
    return `<div class="life${stone ? ' gem' : ''}${low ? ' low' : ''}${life > 0 ? '' : ' still'}${life >= max && !moving ? ' brim' : ''}${moving ? ' moving' : ''}${ago < KNOCK ? m.hurt ? ' bump' : ' up' : ''}" id="life${i}" role="img" aria-label="${label}" style="--was:${glow(m.from)};--glow:${glow(life)};--a:${a.toFixed(1)}%;--b:${b.toFixed(1)}%;--ago:-${Math.round(Math.min(ago, 9999))}ms;--beat:${beat}ms;--in:-${Math.round((now + i * beat * .46) % beat)}ms"><div class="pump">${stone ? `<img src="${stone[0]}" alt="" decoding="sync" draggable="false"><img class="lit" src="${stone[1]}" alt="" decoding="sync" draggable="false">` : ART}</div><b>${life}</b></div>`;
  }
  G.Heart = { draw: heart, level, forget: () => { mem[0] = mem[1] = null; } };
})(globalThis);
