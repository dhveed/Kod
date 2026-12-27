// The table: draws the game state, handles dragging and tapping, and plays the animations.
(function (G) {
  const { DB, DECKS } = Cards, E = Engine, { card: face, pic, I, esc, rich } = Face, $ = id => document.getElementById(id), S3 = () => G.Scene3D;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = ms => new Promise(r => setTimeout(r, calm ? Math.min(ms, 120) : ms));
  let S = null, level = 3, picks = ['isolde', 'gorrum'], busy = false, token = 0, sel = null, pay = null, queued = null, log = [], seenOver = false, muted = false, skip0 = false, skipZ = false, hold = false, off = null; // hold: stop at every chance to act, even with nothing to play
  const ME = 0, C = u => E.card(S, u), nm = i => DB[picks[i] && DECKS[picks[i]] ? DECKS[picks[i]].hero : 'h-isolde'].name;
  const WINDOWS = {
    begin: ['Start of action phase', 'Effects that happen there, on either turn'], layer: ['Layer', 'An attack is on the stack, not attacking yet'], attack: ['Attack', 'It is attacking, before blocks'], block: ['Block', 'After blocks are chosen'],
    react: ['React', 'Attack and defense reactions, and instants'], hit: ['On hit', 'A "when this hits" effect is about to happen'], damage: ['Damage', 'After damage, and after any on-hit effects'], resolution: ['Resolution', 'Before the next attack or the end of the chain'], end: ['End of turn', "The end of the opponent's action phase, the last chance to act before their end phase"]
  };
  try { const p = JSON.parse(localStorage.getItem('cf-prefs') || '{}'); if (AI.LEVELS[p.level] && p.level > 0) level = p.level; if (Array.isArray(p.picks)) picks = p.picks; muted = !!p.muted; hold = !!p.hold; skip0 = !!p.skip0; skipZ = !!p.skipZ; if (p.win === 3 && Array.isArray(p.off)) off = p.off.filter(k => WINDOWS[k]); } catch { }
  if (!off) off = Object.keys(WINDOWS).filter(k => !['react', 'end'].includes(k)); // a new player stops only where reactions are played, and at the end of the opponent's turn
  const savePrefs = () => { try { localStorage.setItem('cf-prefs', JSON.stringify({ level, picks, muted, hold, off, win: 3, skip0, skipZ })); } catch { } };

  // ---- sound, made on the fly ----
  let ac = null;
  function tone(f, d, v = .12, type = 'sine', slide = 1) { if (muted) return; try { ac = ac || new (G.AudioContext || G.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume().catch(() => {}); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * slide, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); } catch { } }
  // A solid oak shield banded in iron takes a heavy, blunt axe blow: the wood gives with a crunch, the iron band sounds dull under it,
  // and a short low rumble runs out through the shield. The rumble is noise, not a falling tone, so it never turns into a drum.
  function shieldBlock(ac, out) {
    const t = ac.currentTime + .005, sr = ac.sampleRate, R = Math.random, vary = .95 + R() * .1, len = .8, n = Math.ceil(sr * len), TAU = Math.PI * 2;
    const layer = () => { const b = ac.createBuffer(1, n, sr); return [b, b.getChannelData(0)]; }, [wb, w] = layer(), [ib, m] = layer(), [rb, r] = layer();
    const ring = (d, at, modes, k, v, soft) => { const s0 = Math.floor(at * sr); for (const [f, a, tau] of modes) { const q = TAU * f * k * vary * (.985 + R() * .03) / sr, p = R() * .6, e = tau * 8 * sr; for (let i = 0; i < e && s0 + i < n; i++) d[s0 + i] += Math.sin(q * i + p) * a * v * Math.exp(-i / sr / tau) * Math.min(1, i / soft); } };
    const thump = (d, at, tau, cut, v) => { const s0 = Math.floor(at * sr); let a = 0, b = 0; for (let i = 0; i < tau * 7 * sr && s0 + i < n; i++) { a += ((R() * 2 - 1) - a) * cut; b += (a - b) * cut; d[s0 + i] += b * v * Math.exp(-i / sr / tau) * Math.min(1, i / 20); } };
    // oak: thick planks, unevenly tuned, that ring for a moment and stop
    const OAK = [[148, .5, .062], [213, .8, .055], [331, 1, .046], [476, .85, .036], [702, .62, .027], [1015, .42, .018], [1490, .26, .011]];
    ring(w, 0, OAK, 1, .5, 26); ring(w, .011, OAK, 1.17, .3, 26); thump(w, 0, .014, .3, 3.4); thump(w, .004, .03, .11, 5);
    // the crunch: the blunt head sinks in and the grain gives way in lumps, each lump a cluster of cracks
    for (let at = .006, c = 0; at < .2; c++) {
      const v = .95 * Math.pow(1 - at / .23, 1.3) * (.6 + R() * .4), many = 3 + Math.floor(R() * 5);
      for (let q = 0; q < many; q++) { const s0 = Math.floor((at + R() * .009) * sr), e = Math.floor((.002 + R() * .007) * sr), f = TAU * (420 + R() * R() * 2300) / sr; let lo = 0; for (let i = 0; i < e && s0 + i < n; i++) { lo += ((R() * 2 - 1) - lo) * .42; w[s0 + i] += (lo * 1.45 + Math.sin(f * i) * .55) * v * Math.exp(-i / e * 3.6) * Math.min(1, i / 5); } }
      at += .012 + R() * .02 + c * .0022;
    }
    // iron: the band and boss are bolted down hard, so they clank low and die at once; then the rivets settle
    const IRON = [[392, .5, .075], [611, .75, .085], [934, .8, .07], [1387, .62, .055], [1978, .4, .036], [2790, .22, .02]];
    ring(m, .001, IRON, 1, .5, 8); ring(m, .001, IRON, 1.013, .34, 8); thump(m, 0, .003, .6, .8);
    ring(m, .058 + R() * .014, IRON.slice(1), 1.12, .12, 6); ring(m, .104 + R() * .02, IRON.slice(2), 1.31, .07, 6);
    // the rumble: low noise that shudders as the shield shakes on the arm
    { let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const x = i / sr, cut = .034 - .014 * Math.min(1, x / .5); a += ((R() * 2 - 1) - a) * cut; b += (a - b) * cut; c += (b - c) * .004; r[i] = (b - c) * 9 * Math.min(1, x / .012) * Math.exp(-x / .135) * (.72 + .28 * Math.sin(TAU * 17 * x + 1)); } }
    const bus = ac.createGain(), drive = ac.createWaveShaper(), cv = new Float32Array(1025), body = ac.createBiquadFilter(), top = ac.createBiquadFilter(), comp = ac.createDynamicsCompressor(), end = ac.createGain();
    for (let i = 0; i < 1025; i++) cv[i] = Math.tanh((i / 512 - 1) * 2.2); drive.curve = cv; body.type = 'peaking'; body.frequency.value = 300; body.Q.value = .8; body.gain.value = 4; top.type = 'lowpass'; top.frequency.value = 4600;
    comp.threshold.value = -13; comp.ratio.value = 4; comp.attack.value = .006; comp.release.value = .14;
    for (const [b, cut, v] of [[wb, 5200, .8], [ib, 2600, .62], [rb, 420, .85]]) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = cut; g.gain.value = v; s.connect(f).connect(g).connect(bus); s.start(t); }
    end.gain.setValueAtTime(.74, t); end.gain.setValueAtTime(.74, t + len - .12); end.gain.linearRampToValueAtTime(0, t + len); bus.connect(drive).connect(body).connect(top).connect(comp).connect(end).connect(out);
  }
  // Sword slash: a fast rip through the air, then the edge bites with a hard crack, grinding steel and a short, harsh ring.
  function slash(ac, out) {
    const t = ac.currentTime + .005, sr = ac.sampleRate, vary = .95 + Math.random() * .1, bite = t + .105, bus = ac.createGain(), comp = ac.createDynamicsCompressor(); bus.gain.value = .72; comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .002; comp.release.value = .08; bus.connect(comp).connect(out);
    const drive = ac.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) curve[i] = Math.tanh((i / 512 - 1) * 4); drive.curve = curve; drive.oversample = '2x'; const dg = ac.createGain(); dg.gain.value = .42; drive.connect(dg).connect(bus);
    const nb = ac.createBuffer(1, Math.ceil(sr * .4), sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const env = (v, at, up, d, to) => { const g = ac.createGain(); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(v, at + up); g.gain.exponentialRampToValueAtTime(.0001, at + d); g.connect(to); return g; };
    const air = (type, f0, f1, q, v, at, up, d, to = bus) => { const n = ac.createBufferSource(), f = ac.createBiquadFilter(); n.buffer = nb; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0 * vary, at); f.frequency.exponentialRampToValueAtTime(f1 * vary, at + d); n.connect(f).connect(env(v, at, up, d, to)); n.start(at); n.stop(at + d); };
    air('bandpass', 900, 6500, 1.3, 2.4, t, .095, .125); // the swing, rushing up
    air('highpass', 5200, 3800, .7, 1.1, bite, .001, .05); // crack
    air('bandpass', 5200, 2300, 1.1, 1.5, bite, .002, .15, drive); // the edge tearing through
    for (const [f, v, d] of [[2290, .3, .42], [2347, .24, .38], [3710, .34, .36], [3790, .22, .3], [5230, .26, .28], [7100, .16, .18]]) { // steel, off-key on purpose
      const o = ac.createOscillator(); o.type = f < 3000 ? 'sawtooth' : 'triangle'; o.frequency.setValueAtTime(f * vary * 1.05, bite); o.frequency.exponentialRampToValueAtTime(f * vary, bite + .03); o.connect(env(v, bite, .002, d, drive)); o.start(bite); o.stop(bite + d);
    }
    const o = ac.createOscillator(); o.frequency.setValueAtTime(230, bite); o.frequency.exponentialRampToValueAtTime(70, bite + .09); o.connect(env(.26, bite, .002, .1, bus)); o.start(bite); o.stop(bite + .1); // weight behind it
  }
  // The final blow, the way an arcade cabinet tells it: a crunchy hit that falls away, then a tune that steps down, slows and sinks into the last note.
  // Two square waves, a triangle bass and noise, with volumes in sixteen steps, played through a small cabinet speaker. The tune was written for this game.
  function gameOver(ac, out) {
    const t = ac.currentTime + .005, sr = ac.sampleRate, len = 2.95, n = Math.ceil(sr * len), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0), hz = m => 440 * Math.pow(2, (m - 69) / 12), step = v => Math.round(Math.max(0, v) * 15) / 15;
    // one voice of the chip; f and v give its pitch and volume at a moment, shape is the width of the square, or 0 for the stepped triangle
    const voice = (at, dur, shape, f, v) => { let ph = 0; const s0 = Math.floor(at * sr); for (let i = 0; i < dur * sr && s0 + i < n; i++) { const x = i / sr; ph = (ph + f(x) / sr) % 1; d[s0 + i] += (shape ? (ph < shape ? 1 - shape : -shape) : Math.round((Math.abs(ph * 4 - 2) - 1) * 7.5) / 7.5 * .5) * v(x) * Math.min(1, (dur * sr - i) / 40); } };
    // noise as the old chips made it: a shift register clocked at some speed
    const noise = (at, dur, rate, v) => { let r = 1, c = 0; const s0 = Math.floor(at * sr); for (let i = 0; i < dur * sr && s0 + i < n; i++) { const x = i / sr; for (c += rate(x) / sr; c >= 1; c--) r = (r >> 1) | (((r ^ (r >> 1)) & 1) << 14); d[s0 + i] += ((r & 1) - .5) * v(x) * Math.min(1, (dur * sr - i) / 40); } };
    noise(0, .34, x => 14000 * Math.exp(-x * 9) + 900, x => step(1 - x / .34) * .95); voice(0, .3, .5, x => 760 * Math.exp(-x * 9) + 55, x => step(1 - x / .3) * .6); // the hit
    const note = (at, dur, m) => { const f = hz(m), v = x => step(Math.min(1, 1.05 - x / dur * .55)) * .42; voice(at, dur * .92, .25, () => f, v); voice(at + .07, dur * .92, .125, () => f * 1.004, x => v(x) * .34); }; // with its own faint echo
    let at = .4; for (const [ms, bass, dur] of [[[76, 72, 69], 45, .105], [[74, 71, 67], 43, .115], [[72, 69, 65], 41, .13], [[71, 68, 64], 40, .165]]) {
      voice(at, dur * 2.7, 0, () => hz(bass), () => .62); noise(at, .05, () => 5200, x => step(1 - x / .05) * .3); for (const m of ms) { note(at, dur, m); at += dur; }
    }
    // the last note: a low minor chord run through so fast it shimmers, sagging as if the power went
    const hold = len - at - .05, sag = x => Math.pow(2, -Math.pow(Math.max(0, x - hold * .45) / (hold * .55), 2) * 10 / 12); const fade = x => step(1.02 - x / hold);
    voice(at, hold, .5, x => hz([57, 60, 64][Math.floor(x * 24) % 3]) * sag(x), x => fade(x) * .34); voice(at, hold, .25, x => hz(57) * sag(x) * (1 + .009 * Math.sin(x * 38)), x => fade(x) * .4); voice(at, hold, 0, x => hz(33 + 12 * (x < .06)) * sag(x), x => fade(x) * .8); noise(at, .3, x => 2600 * Math.exp(-x * 6) + 300, x => step(1 - x / .3) * .5);
    for (let i = 1, q = Math.max(1, Math.round(sr / 22050)); i < n; i++) if (i % q) d[i] = d[i - 1]; // a coarse old converter
    const src = ac.createBufferSource(), hp = ac.createBiquadFilter(), mid = ac.createBiquadFilter(), lp = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = b; hp.type = 'highpass'; hp.frequency.value = 95; mid.type = 'peaking'; mid.frequency.value = 1100; mid.Q.value = .7; mid.gain.value = 3; lp.type = 'lowpass'; lp.frequency.value = 6800; g.gain.value = .5; src.connect(hp).connect(mid).connect(lp).connect(g).connect(out); src.start(t);
  }
  // Taking damage: a real, recorded grunt over a short, padded blow to the chest. Dry, nothing after it.
  // deep: a bigger man. big: a heavier blow. The same take never comes twice in a row, and each time it is a touch higher or lower.
  const TAKES = { light: ['human-hit-4', 'human-hit-1', 'human-hit-5'], big: ['human-hit-2', 'human-hit-3'], deep: ['dwarf-hit-2', 'dwarf-hit-4'], deepbig: ['dwarf-hit-3', 'human-hit-2'] }; let took = '';
  function oof(ac, out, big = false, deep = false, take = null) {
    const t = ac.currentTime + .005, sr = ac.sampleRate, R = Math.random, l = TAKES[deep ? big ? 'deepbig' : 'deep' : big ? 'big' : 'light'].filter(k => k !== took), k = take || l[Math.floor(R() * l.length)]; took = k;
    const v = ac.createBufferSource(), g = ac.createGain(); v.buffer = G.Voice(ac, k); v.playbackRate.value = (deep && k.startsWith('human') ? .84 : .94) * (.97 + R() * .06); g.gain.value = .78; v.connect(g).connect(out); v.start(t + .014);
    const n = Math.ceil(sr * .13), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0); let l1 = 0, l2 = 0; for (let i = 0; i < n; i++) { const x = i / sr; l1 += ((R() * 2 - 1) - l1) * .16; l2 += (l1 - l2) * .16; d[i] = l2 * 4 * Math.exp(-x / .022) * Math.min(1, i / 30, (n - i) / 300); }
    const c = ac.createBufferSource(), cg = ac.createGain(); c.buffer = b; cg.gain.value = big ? .55 : .42; c.connect(cg).connect(out); c.start(t);
  }
  // Arcane damage lands: a fireball bursts on its target. Nothing is heard while it flies, or when all of it is prevented.
  function fireball(ac, out, big = false) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = G.Voice(ac, 'fireball'); s.playbackRate.value = (big ? .9 : 1) * (.97 + Math.random() * .06); g.gain.value = big ? .85 : .72; s.connect(g).connect(out); s.start(ac.currentTime + .003); }
  // Life gained: a choir of angels opens into one bright chord. A new one takes over from the one before, so they never pile up.
  let hymn = null;
  function choir(ac, out, soft = false) {
    const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime; if (hymn && hymn.ac === ac) hymn.g.gain.setTargetAtTime(0, t, .06);
    s.buffer = G.Voice(ac, 'choir'); g.gain.value = soft ? .3 : .46; s.connect(g).connect(out); s.start(t + .003); hymn = { ac, g };
  }
  // The combat chain closes: a link gives way with a crack, and the loose ends rattle down. Two takes in turn, never at quite the same pitch.
  let link = 0; function chainBreak(ac, out, k = link++ % 2 + 1) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = G.Voice(ac, 'chain-break-' + k); s.playbackRate.value = .96 + Math.random() * .08; g.gain.value = .6; s.connect(g).connect(out); s.start(ac.currentTime + .003); }
  const hurtSound = (pl, n, arc) => effect((a, o) => arc ? fireball(a, o, n >= 5) : oof(a, o, n >= 5, C(S.p[pl].hero).figure === 'founder'));
  let rang = -1e6; const overSound = () => { if (performance.now() - rang < 4000) return; rang = performance.now(); effect(gameOver); }; // at the final blow, or when the duel ends without one
  const effect = f => { if (muted) return; tone(1, .01, .0001); if (ac) try { f(ac, ac.destination); } catch { } };
  // Five sleeved cards held in one hand, close to the microphone: the corner of one is bent, slips and snaps against the others.
  // Each call is one flick: a scrape of sleeve on sleeve, the snap, and one or two smaller clicks at uneven moments, in a small dry room. Mono.
  function flick(ac, out, wait = 0) {
    const t = ac.currentTime + .003 + wait, sr = ac.sampleRate, R = Math.random, n = Math.ceil(sr * .2), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0);
    // thin plastic hitting thin plastic: stiff little tones that stop almost at once, a hard edge, and the soft weight of the cards behind it
    const click = (at, v, k) => {
      const s0 = Math.floor(at * sr); for (const [f, a, tau] of [[620, .16, .0036], [1450, .3, .0028], [2500, .52, .0023], [3700, .6, .0018], [5300, .48, .0013], [7600, .24, .0009]]) { const w = Math.PI * 2 * f * k * (.95 + R() * .1) / sr, p = R() * .7, m = tau * 9 * sr; for (let q = 0; q < m && s0 + q < n; q++) d[s0 + q] += Math.sin(w * q + p) * a * v * Math.exp(-q / sr / tau) * Math.min(1, (q + 2) / 7); }
      for (let q = 0; q < sr * .006 && s0 + q < n; q++) d[s0 + q] += (R() * 2 - 1) * .75 * v * Math.exp(-q / sr / .0008);
    };
    // the corner is a bent spring: it leaves one card and lands on the next a few thousandths of a second later
    const snap = (at, v) => { const k = .9 + R() * .24; click(at, v * .55, k * 1.12); click(at + .0035 + R() * .004, v, k); };
    // sleeves sliding: many tiny slips, growing until the corner lets go
    const scrape = (from, to, v) => { for (let x = from; x < to; x += .0007 + R() * .0019) { const s0 = Math.floor(x * sr), g = v * (.35 + .65 * (x - from) / (to - from)) * (.4 + R() * .6); let lo = 0; for (let q = 0; q < sr * .0011 && s0 + q < n; q++) { const r = R() * 2 - 1; lo += (r - lo) * .55; d[s0 + q] += lo * g * Math.exp(-q / sr / .0004); } } };
    const hit = .014 + R() * .01; scrape(.001, hit, .13); snap(hit, .8 + R() * .2);
    let at = hit; for (let i = 0, m = 1 + (R() < .55 ? 1 : 0); i < m; i++) { const gap = .024 + R() * R() * .06; scrape(at + gap * .55, at + gap, .07); at += gap; snap(at, .28 + R() * .34); } // never evenly spaced
    // the small room: a few faint, early reflections, then almost silence
    const dry = d.slice(); for (const [ms, a] of [[3.1, .09], [5.7, .06], [9.4, .045], [14.2, .025]]) { const o = Math.floor(ms / 1000 * sr); for (let q = o; q < n; q++) d[q] += dry[q - o] * a; }
    let hum = 0; for (let q = 0; q < n; q++) { hum += ((R() * 2 - 1) - hum) * .12; d[q] = (d[q] + hum * .006) * Math.min(1, q / 60, (n - q) / 900); }
    const src = ac.createBufferSource(), hp = ac.createBiquadFilter(), air = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = b; hp.type = 'highpass'; hp.frequency.value = 380; air.type = 'highshelf'; air.frequency.value = 6500; air.gain.value = 0; g.gain.value = .54; src.connect(hp).connect(air).connect(g).connect(out); src.start(t);
  }
  const flicks = k => effect((a, o) => { let w = 0; for (let i = 0; i < Math.min(k, 4); i++) { flick(a, o, w); w += .028 + Math.random() * .045; } });
  const blockSound = () => effect(shieldBlock), attackSound = () => effect(slash);
  const snd = { card: () => tone(520, .09, .05, 'triangle', .6), guard: () => { tone(880, .25, .07, 'triangle', .8); tone(1320, .3, .04); } };

  // ---- menu ----
  // Every deck can be picked for either side, as soon as it has a card in it.
  const deckLine = d => { const h = DB[d.hero].name, t = Cards.tally(d); return `${h === d.name ? '' : h + ', '}${t.total} of ${Cards.FORMAT.total} cards${t.short ? `, needs ${t.short} more for the main deck` : ''}`; };
  function decks(i) {
    const l = Object.values(DECKS).filter(d => !Cards.replaced(d.id)).sort((a, b) => !!b.custom - !!a.custom);
    sheet(`<div class="box"><h3>${i ? 'Against' : 'You play'}</h3><div class="decks">${l.map(d => `<button class="to deckpick" data-d="${esc(d.id)}" aria-pressed="${picks[i] === d.id}"${d.draft ? ' disabled' : ''}><i>${pic(DB[d.hero])}</i><span>${esc(d.name)}<small>${esc(deckLine(d))}</small></span></button>`).join('')}</div><button data-do="shut">Close</button></div>`); $('sheet').scrollTop = 0;
    $('sheetin').querySelector('.decks').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; picks[i] = b.dataset.d; savePrefs(); shut(); menu(); if (S3()) S3().focus(i); };
  }
  function menu() {
    for (let i = 0; i < 2; i++) if (!DECKS[picks[i]] || DECKS[picks[i]].draft) picks[i] = ['isolde', 'gorrum'][i];
    picks = picks.map(k => (Cards.replaced(k) || { id: k }).id);
    ['mine', 'theirs'].forEach((id, i) => { const d = DECKS[picks[i]]; $(id).innerHTML = `<button class="deck" aria-haspopup="dialog"><span>${esc(d.name)}<small>${esc(deckLine(d))}</small></span></button>`; $(id).onclick = e => { if (e.target.closest('button')) decks(i); }; });
    $('levels').innerHTML = [1, 2, 3, 4].map(n => `<button data-l="${n}" aria-pressed="${n === level}">${AI.LEVELS[n].name}</button>`).join('');
    $('levels').onclick = e => { const b = e.target.closest('button'); if (b) { level = +b.dataset.l; savePrefs(); menu(); } };
    $('lvnote').textContent = AI.LEVELS[level].note + '. It never sees your hand.';
    $('resume').hidden = !saved(); scene();
  }
  function scene() { if (S3()) S3().setHeroes(...picks.map(p => DB[DECKS[p].hero].figure)); }
  G.addEventListener('scene3d', () => { scene(); if (S) S3().focus(S.tp); });
  // While your own picture is behind the duel, the 3D arena rests.
  let own = false; const rest = () => document.documentElement.classList.toggle('ownscene', own && !$('table').hidden);
  function picture(v) { own = v; rest(); }
  function show(id) { for (const x of ['menu', 'table', 'shop', 'setup']) $(x).hidden = x !== id; document.documentElement.classList.toggle('atmenu', id === 'menu'); rest(); }
  // While a move plays out, S can be the table as it was a moment ago. The duel itself is then kept here, and that is what is saved.
  let truth = null; const now = () => S && truth && truth.tk === token ? truth.S : S;
  const pack = () => S && now().over === null ? { v: 2, S: { ...now(), ev: null }, picks, level, ho, clk, log: log.slice(-60), past: past.slice(-8).map(h => ({ S: { ...h.S, defs: 0, ev: null }, log: h.log.slice(-60) })) } : null;
  function save() { try { const p = pack(); p ? localStorage.setItem('cf-game', JSON.stringify(p)) : localStorage.removeItem('cf-game'); } catch { } }
  function saved() { try { const p = JSON.parse(localStorage.getItem('cf-game')); return p && p.v === 2 && p.S.defs.every(d => DB[d]) && p.picks.every(k => DECKS[k]) ? p : null; } catch { return null; } }
  function restore(p) { S = p.S; S.ev = []; clk = p.clk || {}; ho = Array.isArray(p.ho) ? p.ho : []; picks = p.picks; level = p.level; log = p.log || []; past = (p.past || []).map(h => ({ S: { ...h.S, defs: S.defs }, log: h.log })); begin(); }
  const deal = (d, opt) => { rang = -1e6; S = E.newGame(d[0], d[1], opt); S.ev = []; clk = {}; ho = []; log = []; past = []; }, leads = () => say(S.tp === ME ? 'You go first' : esc(nm(1)) + ' goes first');
  // A duel starts with the steps in setup.js. The tests skip them with __quick.
  function start() {
    if (G.__quick) { deal(picks.map(k => DECKS[k])); begin(); return leads(); }
    const few = picks.map(k => DECKS[k]).find(d => Cards.tally(d).short); // it could never show 40 cards, so say so before the dice
    if (few) { const t = Cards.tally(few), N = Cards.FORMAT.main; return sheet(`<div class="box"><h3>${esc(few.name)} needs more cards</h3><p>A duel starts with exactly ${N} main deck cards. ${esc(few.name)} has ${t.can}${t.can > t.main ? ', counting its sideboard' : ''}. Add ${N - t.can} more, or pick another deck.</p><button data-do="shut" class="go">Close</button></div>`); }
    token++; busy = false; shut(); scene(); G.Setup.open(picks).then(r => { if (r) { deal(r.decks, { first: r.first }); opening(); } else { S = null; show('menu'); menu(); } });
  }
  // Both decks are shuffled and cut on the table, then both players draw their first hand, one card at a time.
  let dealt = null; const dealing = () => dealt && dealt.tk === token ? dealt.n : null; // how many of the first cards have been drawn so far
  async function opening() {
    G.Heart.forget(); const tk = ++token, gone = async ms => { await wait(ms); if (paused && tk === token) await unpaused(); return tk !== token; }; busy = true; mover = null; dealt = { tk, n: 0 }; shown = null; sel = pay = queued = null; seenOver = false;
    shut(); show('table'); scene(); if (S3()) S3().focus(S.tp); $('chain').innerHTML = ''; $('hand').innerHTML = ''; save(); render(); $('prompt').textContent = 'Shuffling both decks'; $('btns').innerHTML = '';
    const f = rect($('field')), w = Math.min(74, f.height * .26), els = [0, 1].map(i => { const d = document.createElement('div'); d.className = 'dk'; d.style.cssText = `--w:${w}px;left:${f.left + f.width / 2 - w / 2}px;top:${i ? f.top + f.height * .06 : f.bottom - w * 1.4 - f.height * .06}px`; d.innerHTML = '<div class="back"></div>'.repeat(10); $('fly').append(d); [...d.children].forEach((c, k) => c.style.transform = `translateY(${-k}px)`); return d; });
    const each = fn => els.forEach((d, i) => [...d.children].forEach((c, k) => c.animate && !calm && fn(c, k, i))), at = k => `translateY(${-k}px)`, snds = G.Setup.sounds;
    try {
      if (await gone(250)) return;
      for (let r = 0; r < 2; r++) {
        effect(snds.riffle); each((c, k) => { const s = k % 2 ? 1 : -1, x = w * .56 * s; c.animate([{ transform: at(k) }, { transform: `translate(${x}px,${-k}px) rotate(${s * 9}deg)`, offset: .22, easing: 'ease-in' }, { transform: `translate(${x * .92}px,${-k - 5}px) rotate(${s * 7}deg)`, offset: .3 + k * .035, easing: 'cubic-bezier(.3,0,.4,1)' }, { transform: at(k), offset: Math.min(.98, .5 + k * .045) }, { transform: at(k) }], { duration: 760 }); });
        if (await gone(860)) return;
      }
      effect(snds.cut); each((c, k) => { const up = k > 4; c.animate([{ transform: at(k), zIndex: up ? 2 : 1 }, { transform: up ? `translate(${w * 1.1}px,${-k - 6}px)` : at(k), zIndex: up ? 2 : 1, offset: .45 }, { transform: up ? `translate(${w * 1.1}px,${-k + 6}px)` : at(k + 5), zIndex: up ? 0 : 1, offset: .55 }, { transform: at(up ? k - 5 : k + 5), zIndex: up ? 0 : 1, offset: .88 }, { transform: at(up ? k - 5 : k + 5), zIndex: up ? 0 : 1 }], { duration: 560, fill: 'forwards' }); });
      if (await gone(700)) return; $('prompt').textContent = 'Drawing the first hands';
      for (let n = 1, top = Math.max(...S.p.map(p => p.hand.length)); n <= top; n++) {
        effect(snds.drawn); dealt.n = n; render(); $('prompt').textContent = 'Drawing the first hands'; $('btns').innerHTML = ''; const l = [];
        if (n <= S.p[ME].hand.length) { const el = $('hand').querySelector(`[data-u="${S.p[ME].hand[n - 1]}"]`); el.style.visibility = 'hidden'; l.push(fly('<div class="back"></div>', rect(els[0]), rect(el), 330).then(() => { el.style.visibility = ''; el.classList.add('dealt'); })); }
        if (n <= S.p[1].hand.length) { const e = $('foehand').lastElementChild, r = rect(e); e.style.visibility = 'hidden'; l.push(fly('<div class="back"></div>', rect(els[1]), { left: r.left, top: r.top, width: e.offsetWidth }, 330).then(() => { e.style.visibility = ''; })); }
        await Promise.all(l); if (await gone(130)) return;
      }
      each(c => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' })); if (await gone(280)) return;
    } finally { els.forEach(d => d.remove()); }
    dealt = null; busy = false; render(); leads(); next();
  }
  // ---- time ----
  // Each player's clock runs while they have priority, and while what they just did plays out on the table. It rests while the duel is
  // paused, over or out of sight. clk[turn] holds the milliseconds each player used in that turn. Taking a move back does not give time back.
  let clk = {}, mover = null, tick0 = 0;
  const running = () => !S || dealing() !== null || S.over !== null && !busy || paused || document.hidden || $('table').hidden ? null : busy && mover !== null ? mover : S.over !== null ? null : E.actor(S);
  const used = (i, t) => t != null ? (clk[t] || [0, 0])[i] : Object.values(clk).reduce((a, x) => a + x[i], 0);
  const mmss = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  const clockEl = i => `<span class="clk${running() === i ? ' on' : ''}" id="clk${i}" role="timer" aria-label="${i ? "Opponent's" : 'Your'} time">${mmss(used(i))}</span>`;
  function ticking(now = performance.now()) {
    const dt = Math.min(1500, now - tick0), i = running(); tick0 = now; if (i !== null && dt > 0) { const t = clk[S.turn] = clk[S.turn] || [0, 0]; t[i] += dt; } // a phone that slept does not count
    if (S && !$('table').hidden) for (const k of [0, 1]) { const e = $('clk' + k), v = mmss(used(k)); if (!e) continue; if (e.textContent !== v) e.textContent = v; e.classList.toggle('on', i === k); }
  }
  setInterval(ticking, 200); document.addEventListener('visibilitychange', () => { ticking(); if (document.hidden && S) save(); });
  // ---- taking moves back: `past` holds the duel as it stood before each move you chose yourself ----
  let past = [];
  const canUndo = () => !!S && (!!pay || !!(sel && sel.us.length + sel.eq.length) || past.length > 0);
  function undo() {
    if (!canUndo()) return;
    if (!busy && pay) { pay = null; return render(); }
    if (!busy && sel && sel.us.length + sel.eq.length) { sel = { us: [], eq: [] }; return render(); }
    if (!past.length) return;
    const h = past.pop(), ended = S.over !== null; S = h.S; S.ev = []; log = h.log;
    // stop whatever was still moving; the token makes older animations and the opponent's thinking give up
    token++; busy = false; shown = null; sel = pay = queued = null; seenOver = false; shut();
    const c = $('chain'); c.classList.remove('snap'); c.innerHTML = ''; $('fly').innerHTML = ''; $('hand').innerHTML = '';
    if (ended) scene(); if (S3()) S3().focus(S.tp); render(); save(); snd.card(); say('Move taken back'); next();
  }
  function begin() { G.Heart.forget(); token++; busy = false; shown = null; sel = pay = queued = null; seenOver = false; shut(); show('table'); scene(); if (S3()) S3().focus(S.tp); render(); next(); }

  // ---- drawing ----
  const lifeEl = i => G.Heart.draw(i, S.p[i].life, C(S.p[i].hero).life, `${i ? 'Opponent' : 'Your'} life ${S.p[i].life}`);
  // The hero's picture under its name. Tapping or holding it opens the card, with its ability button when it has one.
  // It stands upright, and lies on its side while the hero is tapped.
  const lastTap = [0, 0];
  // A choice is waiting that my hero can be tapped for. The hero lights up, and tapping it says yes.
  const heroOffer = () => !pay && ready() && !!S.pend && S.pend.k === 'pay' && E.bill(S.pend.r.cost).hero;
  function heroArt(i) {
    const p = S.p[i], c = C(p.hero), k = p.eq.findIndex(e => C(e.u).type === 'hero'), e = p.eq[k], taps = !!c.use && E.bill(c.use.cost).tap, laid = E.heroTapped(S, i), offer = !i && heroOffer();
    const can = !!e && !i && !pay && ready() && (gearLater(k) || (E.canGear(S, ME, k) && E.canAfford(S, ME, E.useCost(S, ME, c.use), -1)));
    const on = laid ? 1 : 0, turn = on === lastTap[i] ? '' : on ? ' tapping' : ' untapping'; lastTap[i] = on;
    return `<button class="hart${turn}${can ? ' can' : ''}${offer ? ' offer' : ''}${laid ? ' tapped' : e && e.used ? ' spent' : ''}" data-hart="${i}" aria-label="${offer ? 'Tap ' : ''}${esc(c.name)}${offer ? ` for ${esc(nameOf(S.pend.src))}` : laid ? ', tapped' : taps ? ', has a tap ability' : ''}"><span>${pic(c)}</span>${taps || laid || offer ? `<u>${I('tap')}</u>` : ''}${charges(i, p.hero)}</button>`;
  }
  // Energy counters on a hero or a piece in play.
  const charges = (i, u) => { const n = E.energy(S, i, u); return n ? `<em class="en" aria-label="${n} energy counter${n === 1 ? '' : 's'}">${I('bolt')}${n}</em>` : ''; };
  // A weapon shows the power it has now. While it is attacking, that is the power of its attack.
  const gearPower = (i, e) => { const l = S.chain[S.chain.length - 1]; return l && l.u === e.u && l.dmg === null ? l.pow : E.power(S, i, e.u); };
  // The row always reads the same way, however the deck lists its pieces. Each one keeps its own place in the list, which is what moves use.
  const WORN = ['weapon', 'offhand', 'head', 'chest', 'arms', 'legs'];
  function gearRow(i) {
    const at = e => WORN.indexOf(C(e.u).type);
    return `<div class="gear">${S.p[i].eq.map((e, k) => [e, k]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([e, k]) => {
      if (e.perm || C(e.u).type === 'hero') return ''; // auras and items sit with the tokens, and the hero under its name
      const c = C(e.u), use = !i && ready() && E.canGear(S, ME, k), def = !i && !busy && E.canEqDefend(S, ME, k), on = !i && sel && sel.eq.includes(k);
      const can = (use && E.canAfford(S, ME, use === 'weapon' ? E.cost(S, ME, e.u) : E.useCost(S, ME, c.use), -1)) || def;
      // What it blocks for, right now while blocks are chosen. A piece that blocks for 0 shows no number, but can still block.
      const guard = ['weapon', 'hero'].includes(c.type) || c.def === null ? null : S.step === 'defend' && S.prio === i && !e.dead && !e.on ? E.blockVal(S, i, e.u, e, !i && sel ? sel.us : []) : E.eqDef(S, e);
      return `<button class="slot${e.dead ? ' dead' : ''}${e.used ? ' spent' : ''}${e.tap ? ' tapped' : ''}${e.on ? ' on' : ''}${can ? ' can' : ''}${on ? ' sel' : ''}" data-p="${i}" data-g="${k}" aria-label="${esc(c.name)}${e.tap ? ', tapped' : ''}">${pic(c)}${e.tap ? `<u>${I('tap')}</u>` : ''}${c.ab ? `<s aria-label="Arcane Barrier ${c.ab}">AB${c.ab}</s>` : ''}${c.sv && !e.dead ? `<s class="sv" aria-label="Spellvoid ${E.voidOf(S, i, e)}">SV${E.voidOf(S, i, e)}</s>` : ''}${e.dead ? '' : charges(i, e.u)}${c.calm || (!guard && !['weapon', 'hero'].includes(c.type)) ? '' : `<i class="${c.type === 'weapon' ? 'a' + (e.dead || gearPower(i, e) === c.power ? '' : gearPower(i, e) > c.power ? ' more' : ' less') : c.type === 'hero' ? '' : 'd'}">${c.type === 'weapon' ? (e.dead ? c.power : gearPower(i, e)) + I('blade') : c.type === 'hero' ? I('bolt') : guard + I('shield')}</i>`}</button>`;
    }).join('')}</div>`;
  }
  // Tokens in the arena, as round symbols under the player's name. Holding or tapping one shows the whole token.
  const tokenCard = k => Cards.CUSTOM[k] || (Cards.TOKENS[k] && Cards.TOKENS[k].card);
  const symbol = c => !G.Face.hasImage(c) && c.token ? `<b>${esc(c.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</b>` : pic(c);
  function tokenRow(i) {
    const p = S.p[i], out = Object.entries(p.tok).filter(([k, n]) => n > 0 && tokenCard(k)).map(([k, n]) => `<button class="tkn${!i && tokReady(k) ? ' can' : ''}" data-tk="${k}" aria-label="${n} ${esc(Cards.tokenName(k))} token${n > 1 ? 's' : ''}">${symbol(tokenCard(k))}${n > 1 ? `<em>${n}</em>` : ''}</button>`);
    out.forEach((h, j) => { const [k, n] = Object.entries(p.tok).filter(([k, n]) => n > 0 && tokenCard(k))[j]; if (((p.tkt || {})[k] || 0) >= n) out[j] = h.replace('class="tkn', 'class="tkn tapped'); });
    // Auras and items in the arena.
    p.eq.forEach((e, g) => { if (!e.perm || e.dead) return; const c = C(e.u), use = !i && ready() && E.canGear(S, ME, g); out.push(`<button class="tkn perm${e.used ? ' spent' : ''}${e.tap ? ' tapped' : ''}${use && E.canAfford(S, ME, E.useCost(S, ME, c.use), -1) ? ' can' : ''}" data-p="${i}" data-g="${g}" aria-label="${esc(c.name)}, ${Face.typeText(c)}, in the arena${e.sus ? `, ${e.sus} suspense counter${e.sus > 1 ? 's' : ''}` : ''}">${symbol(c)}${e.sus ? `<em class="sus">${I('glass')}${e.sus}</em>` : ''}${charges(i, e.u)}</button>`); });
    // Token cards are played and blocked with one by one, so each keeps its own symbol.
    for (const u of p.fld) { const c = C(u), on = !i && sel && sel.us.includes(u); out.push(`<button class="tkn${p.fldu.includes(u) ? ' spent' : ''}${!i && usable(u) ? ' can' : ''}${on ? ' sel' : ''}" ${i ? `data-tk="${Cards.slug(c.name)}"` : `data-u="${u}"`} aria-label="${esc(c.name)}, in the arena">${symbol(c)}</button>`); }
    return out.length ? `<div class="toks" aria-label="Tokens">${out.join('')}</div>` : '';
  }
  // After an attack, using an ability at action speed closes the combat chain first, just as playing an action does.
  const afterChain = r => ready() && !pay && G.Rules.speed(r) === 'action' && S.tp === ME && S.step === 'resolution' && !S.stack.length && S.p[ME].ap > 0 && E.canBill(S, ME, -1, E.bill(r.cost), null, E.useCost(S, ME, r)) && E.holds(S, r, ME, null);
  const tokReady = k => ready() && !pay && E.canTok(S, ME, k) && E.canAfford(S, ME, E.useCost(S, ME, tokenCard(k).use), -1);
  function showToken(i, k) {
    const p = S.p[i], n = (p.tok[k] || 0) + p.fld.filter(u => Cards.slug(C(u).name) === k).length;
    zoom(tokenCard(k), i === ME && p.tok[k] > 0 ? { k } : null, `<p>${i === ME ? 'You have' : 'Your opponent has'} ${n} of these in the arena.</p>`);
  }
  const barSay = f => G.Rules.noun(f, 'card', true).replace('that costs', 'that cost');
  // Waiting effects, one chip each. Tapping a chip explains it.
  function chips(i) {
    const p = S.p[i], out = [];
    p.mods.forEach((m, i) => {
      const which = m.e === 'tax' ? ACTSAY(m) : m.one != null ? C(m.one).name : m.cards ? G.Rules.noun(m.cards, 'attack', m.use === 'all') : m.use === 'next' ? 'attack' : 'attacks', lead = m.ever ? 'Each turn: first ' : m.later ? 'Next turn: ' + (m.use === 'next' ? 'first ' : '') : m.one != null ? '' : m.use === 'next' ? 'Next ' : '', same = out.find(x => x.m && ['e', 'use', 'later', 'ever'].every(k => (x.m[k] || 0) === (m[k] || 0)) && JSON.stringify([x.m.cards, x.m.x, x.m.one, x.m.acts]) === JSON.stringify([m.cards, m.x, m.one, m.acts])); if (same) { same.n += m.n; return; }
      const x = ['mod' + i, null]; x.m = m; x.n = m.n; x.t = () => { const v = m.e === 'power' ? `${x.n < 0 ? '-' : '+'}${Math.abs(x.n)}{p}` : m.e === 'cheaper' ? `costs ${x.n} less` : m.e === 'dearer' || m.e === 'tax' ? `cost${m.e === 'tax' && m.use === 'all' ? '' : 's'} ${x.n} more` : { goagain: 'go again', dominate: 'dominate', overpower: 'overpower', onhit: 'gains an on-hit', lose: `loses ${G.Rules.kwName(m.kw).toLowerCase()}` }[m.e], t = lead + which.replace(/^attack named /, '') + ' ' + v; return rich(t.charAt(0).toUpperCase() + t.slice(1)); }; out.push(x);
    });
    if (E.amps(S, i)) out.push(['amp', `Amp ${E.amps(S, i)}`]);
    { const by = new Map(); (p.infuse || []).forEach((m, j) => { const k = JSON.stringify(m.cards || null), x = by.get(k); if (x) x.n += m.n; else by.set(k, { n: m.n, j, m }); }); for (const { n, j, m } of by.values()) out.push(['inf' + j, rich(`Next ${m.cards ? G.Rules.noun(m.cards, 'card') + ' with arcane' : 'arcane card'} +${n}`)]); }
    (p.bars || []).forEach((b, j) => { const t = "Can't play " + barSay(b.cards); if (!out.some(x => x[2] === t)) out.push(['bar' + j, rich(t), t]); });
    if (p.notok || p.notokx) out.push(['notok', p.notok ? "Can't create tokens" : "Next turn: can't create tokens"]);
    if (p.mute) out.push(['mute', 'Hero abilities off']);
    if (p.flat || p.flatx) out.push(['flat', (p.flat ? '' : 'Next turn: ') + (p.flat ? 'Attacks' : 'attacks') + " can't gain {p}"].map((t, j) => j ? rich(t) : t));
    for (const x of out) if (x.t) x[1] = x.t();
    return out.length ? `<div class="chips">${out.map(([k, t]) => `<button data-tk="${k}">${I('token')}${t}</button>`).join('')}</div>` : '';
  }
  // What a waiting effect means and which card it came from.
  const ACTSAY = m => { const l = G.Rules.ACTIONS.every(k => m.acts.includes(k)), t = G.Rules.actNoun(m.acts, m.use === 'all'); return l || m.acts.length === 1 ? t : m.use === 'all' ? 'some actions' : 'taxed action'; };
  function about(m) { if (m.e === 'tax') { const all = m.use === 'all', t = G.Rules.actNoun(m.acts, all); return `${all ? `Every ${G.Rules.actNoun(m.acts)}` : `The first ${t}`} ${m.ever ? 'each turn, for the rest of the duel,' : m.later ? 'on the coming turn' : 'this turn'} costs ${m.n} {r} more. From ${nameOf(m)}.`; } return `${m.x ? `It gains ${G.Rules.hitText(m.x)}. ` : ''}${m.e === 'lose' ? `It loses and can't gain ${G.Rules.kwName(m.kw).toLowerCase()}. ` : ''}${m.one != null ? `Only ${C(m.one).name} gets this, when it is played this turn.` : m.ever ? `The first ${G.Rules.noun(m.cards, 'attack')} each turn gets this, for the rest of the duel.` : m.later ? m.use === 'next' ? `This is for the first ${G.Rules.noun(m.cards, 'attack')} on the coming turn.` : 'This is for attacks on the coming turn.' : m.use === 'next' ? `The next ${G.Rules.noun(m.cards, 'attack')} gets this. ${m.cards ? 'Other attacks do not use it up. ' : ''}It is gone at the end of the turn.` : 'Every attack it fits gets this for the rest of the turn.'} From ${m.k ? Cards.tokenName(m.k) + ' token' : C(m.u).name}.`; }
  // The last pitched card, with the resources still left to spend on top of it.
  const pitchZone = (id, us, res, hot) => `<div class="zone${hot ? ' hot' : ''}" id="${id}">${us.length ? face(C(us[us.length - 1]), 'style="--w:38px"') : res ? '' : 'Pitch'}${res ? `<b class="res" aria-label="${res} resource${res === 1 ? '' : 's'} to spend">${res}${rich('{r}')}</b>` : ''}</div>`;
  // The opponent's hand, seen from across the table: small backs hanging from the top edge, the middle one lowest.
  const fan = n => { const gap = Math.min(14, 56 / Math.max(1, n - 1)); return Array.from({ length: n }, (_, i) => { const k = i - (n - 1) / 2, t = n > 1 ? k / (n - 1) * 2 : 0; return `<div class="back" style="transform:translate(${(k * gap).toFixed(1)}px,${(-4 * t * t).toFixed(1)}px) rotate(${(180 - t * Math.min(12, n * 3)).toFixed(1)}deg)"></div>`; }).join(''); };
  const stats = p => `<span title="Cards in deck">${I('deck')}${p.deck.length}</span>${p.prevent ? `<span class="on">${I('shield')}${p.prevent}</span>` : ''}`;
  const itFor = when => ['always', 'attack', 'hit', 'hithero', 'blocked', 'declared'].includes(when) ? 'this' : 'the attack', itSrc = (r, src) => G.Rules.itOf(r, src && src.u != null ? C(src.u).type : '') || itFor(r.when), nameOf = src => src.k ? Cards.tokenName(src.k) : C(src.u).name;
  // One option of a "choose 1", in words.
  const option = (d, i) => G.Rules.cap(G.Rules.option(d.x.options[i], itSrc({ when: d.when, do: d.x.options[i].do }, d.src)));
  // The question a rule with a cost asks: 'Moth Dive: pay 1 resource? If you do not, this gets -1 power.'
  function ask() {
    if (S.pend.r.when === 'heave') { const n = S.pend.r.do[0].n; return `${C(S.pend.src.u).name}: pay ${n} resource${n > 1 ? 's' : ''} to Heave it? It goes face up into your arsenal and you get ${n} ${Cards.tokenName(Cards.HEAVE)} token${n > 1 ? 's' : ''}.`; }
    const { r, src } = S.pend, T = G.Rules, it = itSrc(r, src), say = l => T.phrase(l, it), one = t => t.replace(/pay 1 \{r\}/, 'pay 1 resource');
    return `${src.k ? Cards.tokenName(src.k) : C(src.u).name}: ${plain(one(r.cost.map(c => T.COST[c.pay].say(c)).join(' and ')))}?${r.do.length ? ` Then ${plain(say(r.do))}.` : ''}${r.else.length ? ` If not, ${plain(say(r.else))}.` : ''}`;
  }
  const ready = () => !busy && S.over === null && E.actor(S) === ME;
  const playable = u => { const c = C(u); if (E.canPlay(S, ME, u)) return E.canAfford(S, ME, E.cost(S, ME, u), u); return c.plays.includes('action') && !E.barred(S, ME, u) && S.step === 'resolution' && S.tp === ME && S.p[ME].ap > 0 && !S.stack.length && E.canAfford(S, ME, E.cost(S, ME, u), u); };
  // "Instant - Discard this: ..." on a card in hand that can be used and paid for right now.
  const tossRule = u => C(u).on.toss && ready() && !pay ? C(u).on.toss[E.toss(S, ME, u)] || null : null, tossable = u => { const r = tossRule(u); return !!r && E.canAfford(S, ME, E.useCost(S, ME, r), u); };
  function usable(u) {
    if (!ready()) return false;
    if (pay && giving()) return E.mayGive(S, ME, pay.u, pay.cost, pay.needs, pay.disc, u);
    if (S.pend && !pay) return ['disc', 'top'].includes(S.pend.k) && S.p[ME].hand.includes(u);
    if (S.step === 'arsenal') return S.p[ME].hand.includes(u);
    if (pay) return S.p[ME].hand.includes(u) && u !== pay.u && C(u).pitch > 0 && !pay.pitch.includes(u) && !pay.disc.includes(u) && owed() > 0;
    if (S.step === 'defend') return E.canDefend(S, ME, u);
    return playable(u);
  }
  // While paying, cards for an additional cost are picked first, then cards to pitch.
  const one = t => (/^[aeiou]/i.test(t) ? 'an ' : 'a ') + t, revealing = () => pay.disc.length >= pay.nd; // discards come first
  const giving = () => pay.disc.length < pay.needs.length, asked = f => f ? plain(G.Rules.noun(f, 'card')) : 'card', plain = t => t.replace(/\{t\} your hero/g, 'tap your hero').replace(/(\d)\{/g, '$1 {').replace(/\{p\}/g, 'power').replace(/\{d\}/g, 'defense').replace(/\{r\}/g, 'resources').replace(/\{l\}/g, 'life').replace(/\{t\}/g, 'tap this');
  const owed = () => pay ? pay.cost - S.p[ME].res - E.sum(S, pay.pitch) : 0;
  // ---- combat phases ----
  const PHASES = { layer: 'Layer', attack: 'Attack', block: 'Block', react: 'React', damage: 'Damage', resolution: 'Resolution' };
  const layered = x => isAtk(C(x.u)) && !(x.as && x.as !== 'attack') && !(x.g && C(x.u).type !== 'weapon'); // an attack that waits on the stack: it is not attacking yet
  let shown = null; // while a move is being animated, the phase the animation has reached
  function phaseNow() {
    if ((S.step === 'main' || S.step === 'resolution') && S.stack.some(layered)) return 'layer';
    return { attack: 'attack', defend: 'block', blocked: 'block', reaction: 'react', damage: 'damage', resolution: 'resolution' }[S.step] || '';
  }
  function phases() {
    const k = S.over !== null ? '' : shown ?? phaseNow(), ks = Object.keys(PHASES), at = ks.indexOf(k), sig = k; if ($('phases').dataset.k === sig) return; $('phases').dataset.k = sig;
    $('phases').innerHTML = ks.map((x, i) => `<li class="${i === at ? 'now' : i < at ? 'past' : ''}"${i === at ? ' aria-current="step"' : ''}>${PHASES[x]}</li>`).join('');
  }
  // ---- graveyard and banished piles: the opponent's along the top of the field, yours along the bottom ----
  const PILE = { grave: 'Graveyard', ban: 'Banish' };
  const inPile = (i, k) => k === 'grave' ? E.fallen(S, i).concat(S.p[i].grave) : S.p[i].ban, down1 = (i, k) => k === 'ban' ? S.p[i].hid.length : 0;
  function piles() {
    $('piles').innerHTML = [1, 0].flatMap(i => Object.keys(PILE).map(k => {
      const us = inPile(i, k), hid = down1(i, k), n = us.length + hid, top = us[us.length - 1];
      return `<button class="pile ${k} ${i ? 'theirs' : 'mine'}" data-pile="${k}" data-of="${i}" aria-label="${i ? "Opponent's" : 'Your'} ${PILE[k].toLowerCase()}, ${n} card${n === 1 ? '' : 's'}"><span class="hole">${hid ? '<div class="back"></div>' : top != null ? pic(C(top)) : I(k)}${n ? `<em>${n}</em>` : ''}</span><b>${PILE[k]}</b></button>`;
    })).join('');
  }
  let viewing = null;
  // One card of the pile that is open. My own face-down cards open only for me, on a long press.
  function peek(u) { zoom(C(u), viewing && viewing.i === ME && viewing.k !== 'grave' && S.p[ME].banp.includes(u) ? { u } : undefined, S && S.p[ME].hid.includes(u) ? '<p class="arsl"><b>Face down.</b> Only you can see it. It returns to your hand at the end of the turn.</p>' : undefined); }
  function openPile(i, k) {
    viewing = { i, k }; const us = inPile(i, k).slice().reverse(), hid = down1(i, k), who1 = i === ME ? 'Your' : esc(C(S.p[i].hero).name) + "'s";
    sheet(`<div class="box"><h3>${who1} ${PILE[k].toLowerCase()}</h3><p>${us.length + hid ? `${us.length + hid} card${us.length + hid === 1 ? '' : 's'}, newest first. Tap one to read it.` : k === 'grave' ? 'Empty. Cards come here after they leave the combat chain, and when they are used, discarded or destroyed.' : 'Empty. Banished cards come here.'}</p>${hid ? `<p>${hid} face down from intimidate. ${hid === 1 ? 'It returns' : 'They return'} to hand at the end of the turn.${i === ME ? ` Hold ${hid === 1 ? 'it' : 'one'} to look at it.` : ''}</p>` : ''}<div class="zg">${i === ME && hid ? S.p[i].hid.slice().reverse().map((u, n) => `<button class="back" data-own="${u}" aria-label="Face-down card ${n + 1}, hold to look at it"></button>`).join('') : '<div class="back"></div>'.repeat(hid)}${us.map(u => face(C(u), `data-do="peek" data-u="${u}"`)).join('')}</div><button class="go" data-do="shut">Close</button></div>`);
  }
  function render() {
    if (!S) return;
    piles();
    phases();
    const o = S.p[1], m = S.p[0];
    $('foe').innerHTML = `${lifeEl(1)}<div class="who" data-hero="1" tabindex="0" aria-label="${esc(C(o.hero).name)}, hold to see the hero card"><div class="under">${heroArt(1)}<div class="stats"><span class="${o.ap ? 'on' : ''}" title="Action points">${o.ap} AP</span>${stats(o)}</div></div></div><div class="side">${pitchZone('opz', o.pitch, o.res)}<div class="cnr"><button id="more" aria-label="Pause, log and options">Pause</button>${clockEl(1)}</div></div><div class="back2"><div class="zone" id="oaz" aria-label="${!o.ars.length ? 'Opponent arsenal is empty' : E.isUp(o, o.ars[0]) ? `Opponent has ${esc(C(o.ars[0]).name)} face up in the arsenal` : 'Opponent has a face-down card in the arsenal'}">${!o.ars.length ? 'Arsenal' : E.isUp(o, o.ars[0]) ? face(C(o.ars[0]), `style="--w:38px" data-see="${o.ars[0]}"`) : '<div class="back"></div>'}</div><div id="foehand" aria-label="Opponent holds ${o.hand.length} card${o.hand.length === 1 ? '' : 's'}">${fan(dealing() ?? o.hand.length)}</div></div>${tokenRow(1)}${gearRow(1)}${chips(1)}`;
    const pz = pay ? m.pitch.concat(pay.pitch) : m.pitch, res = m.res + (pay ? E.sum(S, pay.pitch) : 0);
    $('me').innerHTML = `${lifeEl(0)}<div class="who" data-hero="0" tabindex="0" aria-label="${esc(C(m.hero).name)}, hold to see the hero card"><div class="under">${heroArt(0)}<div class="stats"><span class="${m.ap ? 'on' : ''}" title="Action points">${m.ap} AP</span>${stats(m)}</div></div></div>`
      + `<div class="zones">${pitchZone('pz', pz, res, pay)}<div class="cnr"><button id="stats" aria-label="Stats for this duel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20v-7M12 20V4M19 20V9" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>Stats</button>${clockEl(0)}</div></div><div class="zone${ready() && S.step === 'arsenal' ? ' hot' : ''}" id="az">${m.ars.length ? face(C(m.ars[0]), `style="--w:38px${usable(m.ars[0]) ? ';--glow:0 0 0 2px var(--aqua)' : ''}" data-u="${m.ars[0]}"`) + `<span class="way${E.isUp(m, m.ars[0]) ? ' up' : ''}">${E.isUp(m, m.ars[0]) ? 'Face up' : 'Face down'}</span>` : 'Arsenal'}</div>${tokenRow(0)}${gearRow(0)}${chips(0)}`;
    hand(); chain(); prompt(); $('undo').disabled = !canUndo();
  }
  // The player's own order for the cards in hand. It is only how they are shown: the duel does not know about it. New cards join on the right.
  let ho = [];
  function arranged() { const at = u => { const i = ho.indexOf(u); return i < 0 ? 1e6 : i; }; return S.p[ME].hand.concat(S.p[ME].banp).sort((a, b) => at(a) - at(b)); }
  function spread(n) { const box = $('hand'), W = box.clientWidth, w = box.firstChild ? box.firstChild.offsetWidth : Math.max(74, Math.min(W * .225, innerHeight * .128, 108)); return Math.min(w + 6, (W - w - 22) / Math.max(1, n - 1)); }
  // Slides the card being dragged to the place under the finger. Every card it passes gives a flick.
  function shuffle(x) {
    const l = arranged(), n = l.length, from = l.indexOf(drag.u); if (n < 2 || from < 0) return; const r = rect($('hand')), at = (x - r.left - r.width / 2) / spread(n) + (n - 1) / 2;
    if (Math.abs(at - from) < .6) return; const to = Math.max(0, Math.min(n - 1, Math.round(at))); if (to === from) return;
    l.splice(from, 1); l.splice(to, 0, drag.u); ho = l; drag.moved = true; $('hand').classList.add('sorting'); flicks(Math.abs(to - from)); hand();
  }
  function hand() {
    const h = arranged().slice(0, dealing() ?? 1e6), box = $('hand'), n = h.length, gap = spread(n);
    const old = new Map([...box.children].map(x => [+x.dataset.u, x])), hidden = pay ? [pay.u, ...pay.pitch, ...pay.disc] : [];
    h.forEach((u, i) => {
      let el = old.get(u); if (!el) { const t = document.createElement('div'); t.innerHTML = face(C(u), `data-u="${u}"`); el = t.firstChild; box.append(el); }
      old.delete(u); const k = i - (n - 1) / 2; el.style.setProperty('--x', k * gap + 'px'); el.style.setProperty('--a', k * 2.6 + 'deg'); el.style.setProperty('--y', Math.abs(k) * Math.abs(k) * 2.2 + 'px'); el.style.zIndex = n - i; // leftmost on top, so every cost corner shows
      el.classList.toggle('exile', S.p[ME].banp.includes(u));
      const gone = S.p[ME].banp.includes(u), up = E.awaits(S.p[ME], C(u), 'power', u).filter(m => (m.cards || m.one != null) && m.use === 'next').reduce((a, m) => a + m.n, 0), on = [gone ? 'Banished' : '', C(u).combo && E.combo(S, u, ME) ? 'Combo' : '', up ? (up > 0 ? '+' : '') + up + '{p}' : '', E.arcPlus(S, ME, u) ? `+${E.arcPlus(S, ME, u)} arcane` : ''].filter(Boolean).join(' '), tag = el.querySelector('.cb'); // what is waiting for this card
      if ((tag ? tag.dataset.t : '') !== on) { if (tag) tag.remove(); if (on) el.insertAdjacentHTML('beforeend', `<b class="cb" data-t="${on}">${rich(on)}</b>`); }
      const alt = !usable(u) && tossable(u), us = alt || usable(u); el.classList.toggle('can', us); el.classList.toggle('alt', alt); el.classList.toggle('no', ready() && !us && !(sel && sel.us.includes(u)) && !hidden.includes(u)); el.classList.toggle('sel', !!sel && sel.us.includes(u)); el.classList.toggle('ghost', hidden.includes(u) || (!!drag && !!drag.on && drag.u === u));
    });
    old.forEach(x => x.remove());
  }
  const IRON = '<svg class="iron" viewBox="0 0 34 26" aria-hidden="true"><g fill="none" stroke-width="5"><rect x="2.5" y="6" width="17" height="14" rx="7" stroke="#e9dccb"/><rect x="14.5" y="6" width="17" height="14" rx="7" stroke="#e6b06a"/><path d="M14.5 13a7 7 0 0 1 3-6" stroke="#e9dccb"/></g></svg>';
  // Earlier links fold into a chain symbol each. Pressing one opens that attack beside it, one at a time; a new link folds it again.
  let opened = null, links = 0, stick = true; // stick: the current attack is kept in view, until the player scrolls the chain or opens a link
  function foldOf(w, have) {
    const k = 'f' + w.k, l = w.l, n = l.dmg || 0, on = opened === w.k; let b = have.get(k); if (!b) { b = document.createElement('button'); b.dataset.k = k; b.dataset.fold = w.k; b.className = 'fold'; b.innerHTML = `${IRON}<b>${w.i + 1}</b><i></i>`; } have.delete(k);
    b.dataset.us = [l.u, ...l.re, ...l.def.filter(d => !d.e).map(d => d.u)].join(); b.classList.toggle('on', on); b.setAttribute('aria-expanded', on); b.setAttribute('aria-label', `Link ${w.i + 1}: ${C(l.u).name}, ${n ? 'hit for ' + n : 'no damage'}. ${on ? 'Close' : 'Open'} it`);
    const t = b.lastChild; t.textContent = n ? 'hit ' + n : 'no hit'; t.className = n ? '' : 'z'; return b;
  }
  function chain() {
    const box = $('chain'), want = []; if (box.classList.contains('snap')) return;
    S.chain.forEach((l, i) => want.push({ k: 'l' + i + '-' + l.u, l, i }));
    const ghost = pay && !(pay.toll && pay.u < 0) && !pay.tk ? (pay.gear ? S.p[ME].eq[pay.i].u : pay.u) : S.stack.length && !(S.stack[S.stack.length - 1].as === 'hit' && S.chain.some(l => l.u === S.stack[S.stack.length - 1].u)) ? S.stack[S.stack.length - 1].u : null; // an attack that hit is on the chain already
    if (ghost !== null) want.push({ k: 's' + ghost, ghost });
    const joins = ghost !== null && isAtk(C(ghost)) && !(pay ? pay.toss : ['toss', 'hit', 'end', 'heave', 'debt'].includes(S.stack[S.stack.length - 1].as)), now = S.chain.length - (joins ? 0 : 1), many = S.chain.length + (joins ? 1 : 0); if (many !== links) { links = many; opened = null; stick = true; } // now: the link that is the current attack
    const have = new Map([...box.children].map(x => [x.dataset.k, x])), order = []; let fresh = false;
    const big = Math.max(48, Math.min(104, Math.floor(($('field').clientHeight - 50) / 1.98))); // an attack, its blocks and the totals fit the field
    want.forEach((w, i) => {
      const older = w.ghost == null && i < now; if (older) { order.push(foldOf(w, have)); if (opened !== w.k) return; }
      else if (i && w.ghost != null && !joins) { const ck = 'c' + w.k; let c = have.get(ck); if (!c) { c = document.createElement('div'); c.dataset.k = ck; c.style.cssText = 'flex:none;align-self:center;display:flex'; c.innerHTML = IRON; } have.delete(ck); order.push(c); }
      let el = have.get(w.k); if (!el) { el = document.createElement('div'); el.className = 'link'; el.dataset.k = w.k; fresh = true; } have.delete(w.k); order.push(el);
      const cur = !older, size = cur ? big : Math.min(66, big), sig = JSON.stringify([w, cur, sel, size]); if (el._sig === sig) return; el._sig = sig;
      el.classList.toggle('old', !cur); el.classList.toggle('mine', S.tp === ME); // blocks lie on the defender's side: above my attacks, below theirs
      if (w.ghost != null) { if (!el.firstChild) el.innerHTML = face(C(w.ghost), `style="--w:${size}px" data-z="${w.ghost}"`); return; }
      const l = w.l, st = sel && cur && S.step === 'defend' ? sel : null, extra = st ? st.us.map(u => ({ u, v: E.blockVal(S, ME, u, null, st.us), s: 1 })).concat(st.eq.map(k => ({ u: S.p[ME].eq[k].u, v: E.blockVal(S, ME, S.p[ME].eq[k].u, S.p[ME].eq[k], st.us), s: 1 }))) : [], ds = l.def.concat(extra), df = ds.reduce((a, d) => a + d.v, 0), hurt = l.dmg ?? Math.max(0, l.pow - df);
      if (!el.querySelector('.guard')) el.innerHTML = `${face(C(l.u), `style="--w:${size}px" data-z="${l.u}"`)}<div class="guard"></div><div class="tags"></div><div class="sum"></div>`;
      el.firstChild.style.setProperty('--w', size + 'px');
      const gw = size * .56, gs = ds.length > 1 ? Math.min(gw * 1.4 + 5, Math.max(gw * .72, (size * 2.3 - gw * 1.4) / (ds.length - 1))) : 0; // blockers lie sideways and overlap when there are many
      const g = el.querySelector('.guard'), gk = new Map([...g.children].map(x => [x.dataset.z, x])); g.style.setProperty('--lap', gw * 1.4 - gs + 'px'); ds.forEach(d => { let x = gk.get(String(d.u)); if (!x) { const t = document.createElement('div'); t.innerHTML = face(C(d.u), `data-z="${d.u}"${d.s ? ` data-back="${d.u}"` : ''}`); x = t.firstChild; g.append(x); } else if (!d.s) delete x.dataset.back; gk.delete(String(d.u)); x.style.setProperty('--w', gw + 'px'); const dv = x.querySelector('.st .d'); if (dv && dv._v !== d.v) { dv._v = d.v; dv.innerHTML = d.v || !G.Rules.ARMOR.includes(C(d.u).type) ? d.v + I('shield') : ''; } }); gk.forEach(x => x.remove());
      const tg = []; if (l.ga) tg.push('Go again'); if (l.dom) tg.push('Dominate'); if (l.over) tg.push('Overpower'); if (l.gain && l.gain.length) tg.push('On-hit'); for (const k of l.no || []) tg.push(`No ${esc(G.Rules.kwName(k).toLowerCase())}`); el.querySelector('.tags').innerHTML = cur ? tg.map(t => `<span>${t}</span>`).join('') : '';
      const pv = el.firstChild.querySelector('.st .a'); if (pv && pv._v !== l.pow) { pv._v = l.pow; pv.innerHTML = l.pow + I('blade'); }
      el.querySelector('.sum').innerHTML = `<span class="a">${l.pow}${I('blade')}</span><span class="df">${df}${I('shield')}</span><span class="rs${hurt ? '' : ' z'}">${l.dmg === null ? '' : 'hit '}${hurt}</span>`;
    });
    have.forEach(x => x.remove()); order.forEach((x, i) => { if (box.children[i] !== x) box.insertBefore(x, box.children[i] || null); });
    if (stick || (fresh && opened)) requestAnimationFrame(() => { const o = opened && [...box.children].find(x => x.dataset.k === opened); box.scrollTo({ left: o ? o.offsetLeft - box.offsetLeft - (box.clientWidth - o.offsetWidth) / 2 : 9999, behavior: calm ? 'auto' : 'smooth' }); });
  }
  const starts = x => x.k ? C(x.u).rules.filter(r => r.when === x.as) : C(x.u).on[x.as] || [], arcs = x => ['leave', 'heave', 'debt'].includes(x.as) ? 0 : (l => l.some(r => r.do.some(d => d.do === 'arcane')) ? G.Rules.arcSum(l, E.amps(S, x.pl), E.arcPlus(S, x.pl, x.u, 1)) : 0)((x.as === 'hit' ? E.hitting(S, x) : x.g ? C(x.u).use ? [C(x.u).use] : [] : x.as === 'toss' ? [C(x.u).on.toss[x.r]] : x.as === 'begin' || x.as === 'end' ? starts(x) : C(x.u).on.play || []).map(r => E.turned(S, r, x.pl, null, [x.u]))); // what is about to resolve, so it can be answered
  function prompt() {
    if (!S) return;
    const P = $('prompt'), B = $('btns'), b = (id, t, go) => `<button id="${id}"${go ? ' class="go"' : ''}>${t}</button>`; let t = '', h = '';
    if (S.over !== null) { P.textContent = ''; B.innerHTML = b('again', 'See result', 1); return; }
    if (E.actor(S) !== ME) { P.innerHTML = `${esc(C(S.p[1].hero).name)} is thinking<span class="dots"><i></i><i></i><i></i></span>`; B.innerHTML = ''; return; }
    if (busy) { B.innerHTML = ''; return; }
    if (S.pend && S.pend.k === 'opt') { t = `Top of your deck: ${C(S.pend.us[0]).name}. ${S.pend.n > 1 ? S.pend.n - 1 + ' more after this.' : ''}`; if (S.pend.of) { t = `Opt ${S.pend.of}: put the cards on the top or bottom of your deck, in any order.`; h = b('look', 'Look', 1); } else h = S.pend.may ? b('look', 'Look at it', 1) : b('look', 'Look') + b('opt1', 'Bottom') + b('opt0', 'Keep on top', 1); }
    else if (S.pend && S.pend.k === 'order') { t = 'Put your pitched cards on the bottom of your deck, in any order.'; h = b('look', 'Put in order', 1); }
    else if (S.pend && S.pend.k === 'cast') { t = `Choose a card to banish${S.pend.x ? ` that deals ${S.pend.x} arcane damage` : S.pend.max != null ? ` that costs ${S.pend.max} or less` : ''}${S.pend.may ? ', or keep them all' : ''}.`; h = (S.pend.may ? b('castno', 'No') : '') + b('cast', 'Choose', 1); }
    else if (S.pend && S.pend.k === 'tok') { t = `Put ${tokWhat()} in:`; h = E.places(Cards.CUSTOM[S.pend.t]).map((k, i) => b('to-' + k, TO[k][0], !i)).join(''); }
    else if (S.pend && S.pend.k === 'pay' && !pay) { t = ask(); h = b('tollno', 'No') + b('toll', S.pend.r.cost.every(c => c.pay === 'reveal') ? 'Reveal' : S.pend.r.cost.every(c => c.pay === 'taphero') ? 'Tap my hero' : 'Pay', 1); }
    else if (S.pend && S.pend.k === 'choose' && !pay) { t = `${nameOf(S.pend.src)}: choose 1.`; h = b('choose', 'See options', 1); }
    else if (S.pend && S.pend.k === 'sv') { const { n, src } = S.pend, l = E.voids(S, ME), v = E.voidOf(S, ME, S.p[ME].eq[l[0]]); t = `${nameOf(src)}: ${n} arcane damage. ${l.length > 1 ? 'Use a Spellvoid?' : `Destroy ${C(S.p[ME].eq[l[0]].u).name} to prevent ${Math.min(n, v)}?`}`; h = b('svno', 'No') + (l.length > 1 ? b('svs', 'Choose', 1) : b('sv' + l[0], 'Destroy it', 1)); }
    else if (S.pend && S.pend.k === 'ab' && !pay) { const { n, src } = S.pend, l = E.barriers(S, ME, n); t = `${nameOf(src)}: ${n} arcane damage. Pay for Arcane Barrier?`; h = b('ab0', `Take ${n}`) + (l.length > 1 ? b('abs', 'Prevent', 1) : b('ab' + l[0], `Pay ${l[0]}, take ${Math.max(0, n - l[0])}`, 1)); }
    else if (S.pend && S.pend.k === 'wear') { t = 'Choose which equipment gets worn down.'; h = b('wear', 'Choose', 1); }
    else if (S.pend && S.pend.k === 'aim') { t = `${nameOf(S.pend.src)}: choose which attack to target.`; h = b('aim', 'Choose', 1); }
    else if (S.pend && S.pend.k === 'take') { t = 'Choose a card from your graveyard.'; h = b('take', 'Choose', 1); }
    else if (S.pend && !pay) t = `Choose ${S.pend.n === 1 ? 'a card' : S.pend.n + ' cards'} ${S.pend.k === 'top' ? `from your hand to put on ${S.pend.bot ? 'the bottom' : 'top'} of your deck` : 'to discard'}.`;
    else if (pay && giving()) { const k = pay.needs.length - pay.disc.length; t = `${revealing() ? 'Reveal' : 'Discard'}: choose ${one(asked(pay.needs[pay.disc.length]))}${k > 1 ? `, then ${k - 1} more` : ''}.`; h = b('cancel', 'Cancel'); }
    else if (pay) { t = `${pay.u >= 0 && S.p[ME].banp.includes(pay.u) ? C(pay.u).name + ': pitch' : 'Pitch'} cards for ${owed()} more resource${owed() === 1 ? '' : 's'}.`; h = b('cancel', 'Cancel') + b('auto', 'Pay for me', 1); }
    else if (S.step === 'arsenal') { t = 'Drag one card to your arsenal for later, or skip.'; h = b('skip', 'Skip', 1); }
    else if (S.step === 'defend') { const l = E.link(S), v = sel ? sel.us.reduce((a, u) => a + E.blockVal(S, ME, u, null, sel.us), 0) + sel.eq.reduce((a, k) => a + E.blockVal(S, ME, S.p[ME].eq[k].u, S.p[ME].eq[k], sel.us), 0) : 0, d = Math.max(0, l.pow - v); t = `Drag cards up to block${l.dom ? '. Dominate: only one from hand' : ''}.`; h = b('block', sel && sel.us.length + sel.eq.length ? `Block, take ${d}` : 'No blocks', 1); }
    else if (S.stack.length) { const x = S.stack[S.stack.length - 1]; t = x.as === 'begin' ? `Start of ${x.pl === ME ? 'your' : 'their'} action phase: ${x.k ? Cards.tokenName(x.k) : C(x.u).name} is about to happen. Respond, or pass.` : x.as === 'hit' ? `${x.pl === ME ? 'Your attack hit' : 'It hit'}${x.hero ? x.pl === ME ? '' : ' you' : ''}. ${x.k ? Cards.tokenName(x.k) : C(x.u).name}'s effect is about to happen${arcs(x) ? `, for ${arcs(x)} arcane damage` : ''}. Respond, or pass.` : layered(x) ? x.pl === ME ? `${C(x.u).name} is on the stack, not attacking yet. Respond, or pass.` : `Respond before ${C(x.u).name} attacks, or pass.` : x.as === 'leave' ? `${x.pl === ME ? 'Your' : 'Their'} ${C(x.u).name} left the arena. Its effect is about to happen${x.pl === ME ? '' : ': respond, or pass'}.` : x.pl === ME ? arcs(x) ? `${C(x.u).name} is about to deal ${arcs(x)} arcane damage.` : x.g && casting != null && S.p[ME].hand.includes(casting) && C(x.u).use && C(x.u).use.do.some(d => d.do === 'cast') ? `Pass to banish ${C(casting).name}. Then you may play it this turn.` : `${C(x.u).name} is about to resolve.` : arcs(x) ? `${C(x.u).name} will deal ${arcs(x)} arcane damage. Respond, or pass.` : `Respond to ${C(x.u).name}, or pass.`; h = b('pass', 'Pass', 1); }
    else if (S.step === 'blocked') { const l = E.link(S), n = Math.max(0, l.pow - E.total(l)); t = l.def.length ? `Blocked for ${E.total(l)}, ${n} getting through.` : `No block, ${n} getting through.`; h = b('pass', 'Pass to React', 1); }
    else if (S.step === 'reaction') { const l = E.link(S), n = Math.max(0, l.pow - E.total(l)); t = S.tp === ME ? `${l.def.length ? `Blocked for ${E.total(l)}` : 'No block'}, ${n} getting through. React, or pass.` : 'Play a reaction, or accept the hit.'; h = b('pass', 'Pass', 1); }
    else if (S.step === 'attack') { t = 'Before blocks: play an instant, or pass.'; h = b('pass', 'Pass to Block', 1); }
    else if (S.step === 'damage') { t = 'Damage is done. Play an instant, or pass.'; h = b('pass', 'Pass to Resolution', 1); }
    else if (S.tp !== ME) { t = S.step === 'main' ? `${C(S.p[1].hero).name} is ending the turn. ${abilities() ? 'Use an ability or an instant' : 'Play an instant'}, or pass.` : 'You may respond with an instant.'; h = b('pass', 'Pass', 1); }
    else if (S.step === 'resolution') { t = S.p[ME].ap ? 'Keep the chain going, or close it.' : 'No action points left.'; h = b('pass', 'Close chain', 1); }
    else { t = S.p[ME].ap ? 'Your turn. Drag a card up to play it.' : 'No action points left.'; h = b('pass', 'End turn', 1); }
    if (!S.pend && !pay && S.step !== 'defend' && S.step !== 'arsenal') { const l = S.p[ME].banp.filter(u => E.quick(S, ME, u) && usable(u)); if (l.length) t = `${l.length === 1 ? `${C(l[0]).name} is banished. Play it` : `${l.length} spells are banished. Play them`} any time this turn${S.tp === ME && S.step === 'main' && !S.stack.length ? '' : ', or pass'}.`; }
    P.textContent = t; B.innerHTML = h;
  }

  // ---- animation ----
  const rect = el => el && el.getBoundingClientRect();
  async function fly(html, a, b, ms = 300) { if (!a || !b || calm) return; const d = document.createElement('div'); d.innerHTML = html; const el = d.firstChild; $('fly').append(el); const s = b.width / a.width, w = el.offsetWidth || a.width; const an = el.animate([{ transform: `translate(${a.left}px,${a.top}px) scale(${a.width / w})`, transformOrigin: '0 0' }, { transform: `translate(${(a.left + b.left) / 2}px,${Math.min(a.top, b.top) - 30}px) scale(${a.width / w * (1 + (s - 1) / 2)}) rotate(${a.left < b.left ? 7 : -7}deg)`, transformOrigin: '0 0' }, { transform: `translate(${b.left}px,${b.top}px) scale(${b.width / w})`, transformOrigin: '0 0' }], { duration: ms, easing: 'cubic-bezier(.4,.1,.3,1)' }); await an.finished.catch(() => {}); el.remove(); }
  const spot = () => { const r = rect($('field')); return { left: r.left + r.width / 2 - 50, top: r.bottom - 190, width: 100 }; };
  const from = (pl, u) => pl === ME ? rect(document.querySelector(`#hand [data-u="${u}"], #az [data-u="${u}"], #me .toks [data-u="${u}"]`)) : rect($('foehand'));
  function say(t) { const e = $('say'); e.classList.remove('show'); void e.offsetWidth; e.innerHTML = t; e.classList.add('show'); }
  function num(pl, n, col) { const r = rect($('field')), d = document.createElement('div'); d.className = 'num'; d.innerHTML = rich(String(n)); d.style.left = r.left + r.width / 2 - 24 + 'px'; d.style.top = r.top + r.height * .22 + 'px'; if (col) d.style.color = col; $('fly').append(d); setTimeout(() => d.remove(), 1000); }
  // Arcane damage flies across the table as a bolt of light.
  async function bolt(pl) {
    if (calm) return; const r = rect($('field')), d = document.createElement('div'), x = r.left + r.width / 2, a = pl === ME ? r.top + 30 : r.bottom - 30, z = pl === ME ? r.bottom - 10 : r.top + 10; d.className = 'bolt'; $('fly').append(d);
    const at = (y, s) => `translate(${x}px,${y}px) scale(${s})`; const an = d.animate([{ transform: at(a, .2), opacity: 0 }, { transform: at(a, 1), opacity: 1, offset: .35 }, { transform: at(z, 1.1), opacity: 1, offset: .85 }, { transform: at(z, 2.4), opacity: 0 }], { duration: 480, easing: 'ease-in' }); await Promise.race([an.finished.catch(() => {}), wait(600)]); d.remove();
  }
  function shake() { if (calm) return; const a = $('app'); a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake'); }
  const who = i => i === ME ? 'You' : C(S.p[1].hero).name;
  function note(t) { log.push(t); if (log.length > 150) log.shift(); }
  // Both revealed cards side by side, then the winner. It closes by itself, or on a tap.
  async function showClash(e, tk) {
    const name = i => i === ME ? 'You' : C(S.p[1].hero).name, val = i => e.us[i] === null ? 'No card' : rich(e.pw[i] + '{p}');
    const side = i => `<div class="cl${e.win === i ? ' won' : e.win === null ? '' : ' lost'}"><b>${esc(name(i))}</b>${e.us[i] === null ? '<div class="back"></div>' : face(C(e.us[i]))}<span>${val(i)}</span></div>`;
    const prize = plain(G.Rules.phrase(e.x.gives, 'the attack')), t = e.win === null ? 'A tie. Nobody wins.' : `${e.win === ME ? 'You win' : esc(name(e.win)) + ' wins'} the clash.`;
    const own = e.x.gives.length === 1 && e.x.gives[0].do === 'wearown' && e.x.gives[0], lost = 1 - e.win, more = e.win === null ? '' : e.x.prize === 'loser' ? plain(own ? lost === ME ? `You ${G.Rules.wearOwn(own)}.` : `${esc(name(lost))} ${G.Rules.wearOwn(own, 1)}.` : `${lost === ME ? 'You do' : esc(name(lost)) + ' does'} this: ${prize}.`) : e.got ? `Reward: ${prize}.` : 'There is no reward for that.';
    note(`Clash from ${e.src && e.src.k ? Cards.tokenName(e.src.k) : C(e.src.u).name}: ${[ME, 1 - ME].map(i => `${name(i)} revealed ${e.us[i] === null ? 'nothing' : `${C(e.us[i]).name} (${e.pw[i]} power)`}`).join(', ')}. ${t}`);
    render(); snd.card(); sheet(`<div class="box clash"><h3>Clash</h3><div class="cls">${side(ME)}<i>vs</i>${side(1 - ME)}</div><p class="clr"><b>${t}</b>${more ? ` <br>${rich(more)}` : ''}</p><button class="go" data-do="shut">Continue</button></div>`);
    for (let i = 0; i < 45 && tk === token && !$('sheet').hidden; i++) await wait(100);
    if (tk === token && !$('sheet').hidden && document.querySelector('#sheetin .clash')) shut();
  }
  // The computer player's revealed cards, for a moment or until a tap. Mine are only noted.
  async function showReveal(e, tk) {
    const names = e.us.map(u => C(u).name).join(', '), src = e.src ? nameOf(e.src) : ''; note(`${who(e.pl)} revealed ${names}${src ? ` for ${src}` : ''}.`); snd.card(); render();
    if (e.pl === ME) { say(`<span class="long">Revealed ${rich(names)}</span>`); return wait(500); }
    sheet(`<div class="box clash"><h3>${esc(who(e.pl))} reveals</h3><div class="cls">${e.us.map(u => `<div class="cl">${face(C(u))}<span class="nm">${rich(C(u).name)}</span></div>`).join('')}</div>${src ? `<p class="clr">For ${rich(src)}. It stays in their hand.</p>` : ''}<button class="go" data-do="shut">Continue</button></div>`);
    for (let i = 0; i < 40 && tk === token && !$('sheet').hidden; i++) await wait(100);
    if (tk === token && !$('sheet').hidden && document.querySelector('#sheetin .clash')) shut();
  }
  async function show1(e, tk) {
    const s3 = S3();
    switch (e.t) {
      case 'phase': shown = e.k; phases(); await wait(e.k === 'damage' ? 200 : 260); break;
      case 'pitch': note(`${who(e.pl)} pitched ${C(e.u).name} for ${C(e.u).pitch}.`); if (e.pl !== ME) await fly(face(C(e.u), 'style="--w:60px"'), rect($('foehand')), rect($('opz')), 300); break;
      case 'play': { note(`${who(e.pl)} played ${C(e.u).name}.`); snd.card(); const a = e.from || from(e.pl, e.u); if (!e.skip) await fly(face(C(e.u), 'style="--w:100px"'), a, spot(), 300); render(); if (e.pl !== ME) await wait(C(e.u).type === 'attack' ? 120 : 650); break; }
      case 'weapon': note(`${who(e.pl)} attacked with ${C(e.u).name}.`); snd.card(); render(); await wait(180); break;
      case 'toss': note(`${who(e.pl)} discarded ${C(e.u).name} for its ability.`); snd.card(); await fly(face(C(e.u), 'style="--w:100px"'), from(e.pl, e.u), spot(), 300); say(esc(C(e.u).name)); render(); if (e.pl !== ME) await wait(650); break;
      case 'use': note(`${who(e.pl)} used ${C(e.u).name}.`); say(esc(C(e.u).name)); render(); await wait(350); break;
      case 'link': shown = 'attack'; render(); { const l = E.link(S); if (l && l.u === e.u && E.combo(S, l.u, l.pl, l)) { say('Combo!'); note(`${who(e.pl)} landed the Combo on ${C(e.u).name}.`); } } attackSound(); shake(); if (s3) { s3.focus(e.pl); s3.attack(e.pl); } await wait(e.pl === ME ? 320 : 620); break;
      case 'lost': { const k = G.Rules.kwName(e.kw).toLowerCase(); note(`${C(e.u).name} lost ${k} and can't gain it.`); say(`<span class="long">Loses ${esc(k)}</span>`); render(); await wait(420); break; }
      case 'gained': note(`${C(e.u).name} gained ${plain(G.Rules.hitText(e.x))}.`); say('Gained an on-hit'); render(); await wait(320); break;
      case 'named': note(`${C(e.u).name} got the ${e.n > 0 ? '+' : ''}${e.n} power that was waiting for it.`); say(`${e.n > 0 ? '+' : ''}${e.n} power`); await wait(420); break;
      case 'defend': if (e.us.length + e.eq.length) { note(`${who(e.pl)} blocked with ${e.us.map(u => C(u).name).concat(e.eq.map(i => C(S.p[e.pl].eq[i].u).name)).join(', ')}.`); render(); blockSound(); if (s3) s3.block(e.pl); await wait(e.pl === ME ? 250 : 750); } else { note(`${who(e.pl)} did not block.`); if (e.pl !== ME) { say('No block'); await wait(420); } } break;
      case 'react': render(); if (e.pl !== S.tp && C(e.u).plays.includes('defensereaction')) blockSound(); await wait(420); break;
      case 'clash': { render(); const q = document.querySelector('#chain .link:last-child .sum'); if (q) q.classList.add('clash'); await wait(260); break; }
      case 'reveal': await showReveal(e, tk); break;
      case 'clashed': await showClash(e, tk); break;
      case 'amped': note(`${who(e.pl)} amped ${e.n}. The next arcane damage ${e.pl === ME ? 'you deal' : 'they deal'} this turn is ${e.all} higher.`); say(`<span class="long arc">Amp ${e.n}</span>`); render(); await wait(450); break;
      case 'infusing': note(`The next card ${e.pl === ME ? 'you play' : 'they play'} this turn with an arcane damage effect deals ${e.n} more.`); say(`<span class="long arc">Next arcane card +${e.n}</span>`); render(); await wait(450); break;
      case 'infused': note(`${C(e.u).name} deals ${e.n} more with each arcane damage on it.`); say(`<span class="long arc">+${e.n} arcane</span>`); render(); await wait(400); break;
      case 'arcane': { const up = [e.plus ? `+${e.plus} on the card` : '', e.amp ? `+${e.amp} from amp` : ''].filter(Boolean); note(`${e.src.hero ? `${C(S.p[1 - e.pl].hero).name} (${nameOf(e.src)})` : nameOf(e.src)}: ${e.n} arcane damage to ${e.pl === ME ? 'you' : C(S.p[e.pl].hero).name}${up.length ? ` (${e.n - (e.plus || 0) - (e.amp || 0)}, ${up.join(', ')})` : ''}.`); if (e.amp) render(); } say(`<span class="long arc">${e.n} arcane damage</span>`); await bolt(e.pl); await wait(e.pl === ME ? 350 : 200); break;
      case 'voided': note(`Spellvoid prevented ${e.n} arcane damage.`); render(); say(`<span class="long arc">Spellvoid: ${e.n} prevented</span>`); await wait(700); break;
      case 'barrier': note(`${who(e.pl)} paid ${e.paid} for Arcane Barrier and prevented ${e.n} arcane damage.`); render(); say(`<span class="long arc">Arcane Barrier: ${e.n} prevented</span>`); await wait(700); break;
      case 'damage': note(`${who(e.pl)} took ${e.n} ${e.arc ? 'arcane ' : ''}damage.`); num(e.pl, '-' + e.n, e.arc ? '#a9c4ff' : ''); { const dead = S.over === 1 - e.pl && !S.p[e.pl].life; if (dead) overSound(); else hurtSound(e.pl, e.n, e.arc); e.dead = dead; } shake(); if (s3) { s3.focus(e.pl); s3.hit(e.pl); } render(); await wait(e.dead ? 900 : 560); break;
      case 'prevent': say(`${e.n} prevented`); await wait(300); break;
      case 'heal': if (e.n > 0) effect((a, o) => choir(a, o, e.pl !== ME)); note(`${who(e.pl)} gained ${e.n} life.`); num(e.pl, `+${e.n}{l}`, '#b9d94c'); render(); await wait(300); break;
      case 'goagain': say('Go again'); await wait(240); break;
      case 'paylife': note(`${who(e.pl)} lost ${e.n} life.`); num(e.pl, '-' + e.n); render(); await wait(400); break;
      case 'lose': note(`${C(e.u).name} got -${e.n}{p}.`); say(rich(`-${e.n}{p}`)); render(); await wait(400); break;
      case 'aimed': note(`${nameOf(e.src)} targets ${C(e.u).name}.`); break;
      case 'guard': { const t = `${e.n > 0 ? '+' : '-'}${Math.abs(e.n)}{d}`; note(`${C(e.u).name} got ${t}.`); say(rich(t)); render(); await wait(400); break; }
      case 'take': note(`${who(e.pl)} took ${C(e.u).name} back from the graveyard.`); say('Back to hand'); render(); await wait(350); break;
      case 'tolled': note(e.hero ? `${who(e.pl)} tapped ${C(S.p[e.pl].hero).name}${e.u != null ? ' for ' + C(e.u).name : ''}.` : `${who(e.pl)} paid the extra cost${e.u != null ? ' for ' + C(e.u).name : ''}.`); render(); await wait(250); break;
      case 'discard': note(`${who(e.pl)} discarded ${C(e.u).name}.`); say('Discarded'); render(); await wait(350); break;
      case 'intimidate': note(`${e.pl === ME ? 'You lose' : who(e.pl) + ' loses'} a random card until end of turn.`); say('Intimidated'); render(); await wait(450); break;
      case 'topped': note(e.pl === ME ? `You put ${C(e.u).name} on ${e.bot ? 'the bottom' : 'top'} of your deck.` : `${who(e.pl)} put a card from hand on ${e.bot ? 'the bottom' : 'top'} of the deck.`); say(e.bot ? 'To the bottom' : 'Back on top'); render(); await wait(350); break;
      case 'flat': note(`${who(e.pl)} can't gain attack power during ${e.pl === ME ? 'your' : 'their'} next action phase.`); say("Can't gain power"); render(); await wait(450); break;
      case 'capped': note(`${C(e.u).name} can't gain power this turn.`); break;
      case 'arsenal': note(e.pl === ME ? `You set ${C(e.u).name} face down in your arsenal.` : `${who(e.pl)} set a card face down in the arsenal.`); break;
      case 'heave': note(`${who(e.pl)} heaved ${C(e.u).name}: it is face up in the arsenal.`); render(); { const z = document.querySelector(e.pl === ME ? '#az .card' : '#oaz .card'); if (z) z.classList.add('turned'); } say(`<span class="long">Heave: ${rich(C(e.u).name)}</span>`); await wait(e.pl === ME ? 700 : 1100); break;
      case 'flip': note(`${who(e.pl)} turned ${C(e.u).name} face up in the arsenal.${e.fit ? ` It gets ${plain(G.Rules.DO.flip.say({ ...e.x, cards: null }).replace(/^.*It (gets )?/, ''))}.` : ''}`); render(); { const z = document.querySelector(e.pl === ME ? '#az .card' : '#oaz .card'); if (z) z.classList.add('turned'); } say(`Face up: ${esc(C(e.u).name)}`); await wait(e.pl === ME ? 700 : 1100); break;
      case 'untap': note(`${e.pl === ME ? 'Your' : C(S.p[1].hero).name + "'s"} cards untapped.`); break;
      case 'token': note(`${who(e.pl)} got ${e.n} ${esc(Cards.tokenName(e.k))} token${e.n > 1 ? 's' : ''}${e.to ? { hand: ', put into hand', arena: ', put into the arena', banish: ', put into the banished zone' }[e.to] : ''}.`); say(`${e.pl === ME ? 'You get' : 'Opponent gets'} ${e.n} ${esc(Cards.tokenName(e.k))}`); render(); await wait(320); break;
      case 'spent': note(`${who(e.pl)} used ${e.n} ${esc(Cards.tokenName(e.k))} token${e.n > 1 ? 's' : ''}.`); say(`${esc(Cards.tokenName(e.k))}${e.stays ? '' : ' used'}`); render(); await wait(320); break;
      case 'banish': note(`${C(e.u).name} was banished from ${e.pl === ME ? 'your' : C(S.p[1].hero).name + "'s"} deck.`); say('Banished'); render(); await wait(320); break;
      case 'chose': note(`${who(e.pl)} chose: ${plain(option(e, e.i))}.`); if (e.pl !== ME || e.only) say(`<span class="long">${rich(option(e, e.i))}</span>`); render(); await wait(e.pl !== ME ? 900 : e.only ? 600 : 150); break;
      case 'barred': note(`${who(e.pl)} can't play ${barSay(e.cards)} ${e.now ? 'this turn' : `until the end of ${e.pl === ME ? 'your' : 'their'} next turn`}.`); say(`<span class="long">${rich(`Can't play ${barSay(e.cards)}`)}</span>`); render(); await wait(900); break;
      case 'notoken': note(`${who(e.pl)} can't create tokens during ${e.pl === ME ? 'your' : 'their'} next turn.`); say('No tokens next turn'); render(); await wait(500); break;
      case 'nomake': note(`${who(e.pl)} could not create ${esc(Cards.tokenName(e.k))}: no tokens this turn.`); say('No token created'); await wait(450); break;
      case 'silence': note(`${C(S.p[e.pl].hero).name} lost all hero card abilities until the end of ${e.pl === ME ? 'your' : 'their'} next turn.`); say('Hero abilities off'); render(); await wait(450); break;
      case 'tokbreak': { const t = `${e.n} ${esc(Cards.tokenName(e.k))} token${e.n > 1 ? 's' : ''}`; note(`${who(e.pl)} lost ${t}. ${e.n > 1 ? 'They were' : 'It was'} destroyed${e.src && e.src.u != null ? ' by ' + C(e.src.u).name : ''}.`); say(`${esc(Cards.tokenName(e.k))} destroyed`); render(); await wait(600); break; }
      case 'arsbreak': note(`${C(e.u).name} was destroyed in ${e.pl === ME ? 'your' : "the opponent's"} arsenal.`); say('Arsenal destroyed'); render(); await wait(450); break;
      case 'arsbottom': note(`${who(e.pl)} put ${e.pl === ME ? C(e.u).name : 'the card'} from the arsenal on the bottom of the deck.`); say('Arsenal to the bottom'); render(); await wait(450); break;
      case 'draw': if (e.was) { // the card slides from its deck into the hand
        const mine = e.pl === ME, a = rect($(mine ? 'me' : 'foe').querySelector('.stats span[title="Cards in deck"]')); effect(G.Setup.sounds.drawn); render(); const el = mine ? $('hand').querySelector(`[data-u="${e.u}"]`) : $('foehand').lastElementChild; note(`${who(e.pl)} drew a card.`);
        if (el && a) { const r = rect(el); el.style.visibility = 'hidden'; await fly('<div class="back"></div>', { left: a.left, top: a.top, width: 34 }, { left: r.left, top: r.top, width: el.offsetWidth }, 330); el.style.visibility = ''; if (mine) el.classList.add('dealt'); }
        await wait(170); } break;
      case 'opted': note(`${who(e.pl)} opted: ${e.top} on top, ${e.bot} on the bottom of the deck.`); say(`<span class="long">Opt ${e.top + e.bot}</span>`); render(); await wait(e.pl === ME ? 200 : 500); break;
      case 'energy': { const g = C(e.u).name, s = Math.abs(e.n) === 1 ? '' : 's'; note(`${g} ${e.n > 0 ? 'got' : 'lost'} ${Math.abs(e.n)} energy counter${s}. It has ${e.left}.`); render(); { const z = document.querySelector(`${e.pl === ME ? '#me' : '#foe'} .en`); if (z) z.classList.add('pop'); } say(`<span class="long arc">${e.n > 0 ? '+' : '-'}${Math.abs(e.n)} energy</span>`); await wait(500); break; }
      case 'readied': note(`${who(e.pl)} banished ${C(e.u).name} from hand and may play it as an instant this turn.`); say(`<span class="long">${rich(C(e.u).name)} banished</span>`); render(); await wait(500); break;
      case 'opt': note(`${who(e.pl)} put ${e.n > 1 ? e.n + ' cards' : 'a card'} ${e.bot ? 'on the bottom' : 'back on top'} of the deck.`); break;
      case 'phantasm': note(`${C(e.u).name} was destroyed by a strong block.`); say('Phantasm broken'); await wait(500); break;
      case 'debt': note(`${who(e.pl)} lost ${e.n} life to blood debt.`); num(e.pl, '-' + e.n); say('Blood debt'); render(); await wait(500); break;
      case 'worn': { const g = C(S.p[e.pl].eq[e.i].u).name; note(`${g} got ${e.n} -1{d} counter${e.n > 1 ? 's' : ''} from ${e.kw ? Cards.KEYTEXT[e.kw] : nameOf(e.src)}.`); if (!e.kw) { say(`<span class="long">${rich(`${g} -${e.n}{d}`)}</span>`); render(); await wait(700); } if (e.kw === 'guardwell') { say(`Guardwell -${e.n}`); render(); await wait(500); } break; }
      case 'tick': { const t = C(S.p[e.pl].eq[e.i].u).name; note(`${t} lost a suspense counter. ${e.n ? `${e.n} left.` : 'It has none left.'}`); say(`<span class="long">${rich(t)}: ${e.n || 'no'} suspense left</span>`); render(); await wait(550); break; }
      case 'bottomed': note(`${who(e.pl)} put ${e.n === 1 ? 'a pitched card' : `${e.n} pitched cards`} on the bottom of the deck.`); break;
      case 'began': note(`${e.k ? Cards.tokenName(e.k) : C(e.u).name}: the start of ${e.pl === ME ? 'your' : 'their'} ${e.as === 'end' ? 'end' : 'action'} phase.`); break;
      case 'left': note(`${C(e.u).name} left the arena, and its effect happened.`); break;
      case 'arena': note(`${C(e.u).name} entered ${e.pl === ME ? 'your' : "the opponent's"} arena${S.p[e.pl].eq[e.i].sus ? ` with ${S.p[e.pl].eq[e.i].sus} suspense counters` : ''}.`); render(); await wait(350); break;
      case 'eqbreak': note(`${C(S.p[e.pl].eq[e.i].u).name} was destroyed.`); if (S.p[e.pl].eq[e.i].perm) { say(`<span class="long">${rich(C(S.p[e.pl].eq[e.i].u).name)} destroyed</span>`); render(); await wait(450); } break;
      case 'close': { const c = $('chain'); if (c.children.length && !calm) { toGrave(c); c.classList.add('snap'); effect(chainBreak); await wait(480); if (tk !== token) return; c.innerHTML = ''; c.classList.remove('snap'); } note('The combat chain closed.'); render(); break; }
      case 'turn': note(`Turn ${e.n}: ${e.pl === ME ? 'yours' : C(S.p[1].hero).name}.`); if (s3) s3.focus(e.pl); render(); say(e.pl === ME ? 'Your turn' : esc(C(S.p[1].hero).name)); snd.card(); await wait(650); break;
      case 'over': if (s3) { s3.focus(1 - e.pl); s3.fall(1 - e.pl); } overSound(); await wait(1000); break;
    }
  }
  let hurt = 0; // when damage was last shown, until something it set off has been
  async function go(a, opt = {}) {
    if (busy) return false; const mine = E.actor(S) === ME && !opt.auto ? { S: E.clone(S), log: log.slice() } : null, tk = token, before = S.stack.length || S.step !== 'main' ? phaseNow() : null, by = E.actor(S); S.ev = []; ticking(); // what is on the clock so far belongs to whoever moves now
    if (!E.apply(S, a)) { S.ev = []; render(); return false; }
    if (mine) { past.push(mine); if (past.length > 60) past.shift(); }
    busy = true; mover = by; pay = null; shown = before; sel = null; const evs = S.ev; S.ev = []; save();
    const real = S, cuts = evs.filter(e => e.was); if (cuts.length) { truth = { tk, S: real }; S = cuts[0].was; }
    // A drop already placed the card, so it needs no second flight.
    for (const e of evs) { if (e.t === 'play' && opt.placed) e.skip = 1; if (e.t === 'play' && opt.from) e.from = opt.from; 
      if (e.t === 'struck' && hurt) { const left = 790 - (performance.now() - hurt); hurt = 0; if (left > 0) { await wait(left); if (tk !== token) return true; } } // the damage sinks in before what it sets off
      if (e.was) { cuts.shift(); S = cuts.length ? cuts[0].was : real; } if (e.t === 'damage') hurt = performance.now();
      await show1(e, tk); if (tk !== token) return true; }
    S = real; truth = null; ticking(); busy = false; shown = null; render(); next(); return true;
  }
  // Opt: every card that was looked at, in two rows. Cards are dragged between the rows and along them, and a tap reads one.
  let arr = null, od = null; // od: the card under the finger
  const sorting = () => !!S.pend && (S.pend.k === 'order' || (S.pend.k === 'opt' && !!S.pend.of)); // one row for pitched cards, two for opt
  const optRow = k => $('sheetin').querySelector(`[data-row="${k}"]`), optSub = { top: n => n > 1 ? 'Number 1 is drawn first' : 'Drawn first', bot: n => n > 1 ? 'Last one is at the very end' : 'Drawn last' };
  function optSheet() {
    const us = S.pend.us, key = us.join(); if (!arr || arr.key !== key) arr = { key, top: us.slice(), bot: [], on: us[0] };
    const n = us.length, c = C(arr.on), w = Math.floor(Math.max(38, Math.min(innerHeight < 700 ? 78 : 92, (Math.min(innerWidth - 32, 440) - 50 - 9 * (n - 1)) / n)));
    const row = (k, t) => `<div class="optr"><h4>${t}</h4><small></small><div class="optc" data-row="${k}" style="--w:${w}px">${arr[k].map(u => `<button class="opt1${u === arr.on ? ' on' : ''}" data-do="optsel" data-u="${u}" aria-pressed="${u === arr.on}" aria-label="${esc(C(u).name)}">${face(C(u), `style="--w:${w}px"`)}<b></b></button>`).join('')}<p>Drag a card here</p></div></div>`;
    sheet(`<div class="box optb">${S.pend.k === 'order' ? `<h3>Pitched cards</h3><p class="opth">They go to the bottom of your deck. Drag them side to side to choose their order. Only you know it. Hold a card to view it.</p>${row('top', 'Bottom of your deck')}` : `<h3>Opt ${S.pend.of}</h3><p class="opth">${n > 1 ? 'Drag cards between top and bottom, or side to side to change their order.' : 'Drag the card to the top or the bottom.'} Hold a card to view it.</p>${row('top', 'Top of your deck')}${row('bot', 'Bottom of your deck')}`}
      <p class="optt"><b>${rich(c.name)}</b>${c.pitch ? ` <small>${rich(`costs ${c.cost} {r}, pitches for ${c.pitch} {r}`)}</small>` : ''}<br>${rich(c.text) || 'No extra effects.'}</p>
      <button class="go" data-do="optgo">Done</button></div>`); optMark();
  }
  // The numbers on the cards and the words beside each row.
  function optMark() {
    for (const k of ['top', 'bot']) { const r = optRow(k); if (!r) continue; const n = arr[k].length; r.previousElementSibling.textContent = optSub[k](n); r.classList.toggle('none', !n); arr[k].forEach((u, i) => { const b = r.querySelector(`[data-u="${u}"] > b`); b.textContent = i + 1; b.hidden = n < 2; }); }
  }
  // Puts a card in a row at a place. The others slide over to make room.
  function optPut(u, k, i) {
    const from = arr.top.includes(u) ? 'top' : 'bot'; if (from === k && arr[k].indexOf(u) === i) return false;
    const all = [...$('sheetin').querySelectorAll('.opt1')], was = all.map(e => rect(e)), el = all.find(e => +e.dataset.u === u), row = optRow(k);
    arr[from].splice(arr[from].indexOf(u), 1); arr[k].splice(i, 0, u); const next = arr[k][i + 1]; row.insertBefore(el, next == null ? row.querySelector('p') : row.querySelector(`[data-u="${next}"]`)); optMark();
    if (!calm) all.forEach((e, j) => { if (od && e === el) return; e.getAnimations().forEach(a => a.cancel()); const b = rect(e), x = was[j].left - b.left, y = was[j].top - b.top; if (x || y) e.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.2,.8,.3,1)' }); });
    return true;
  }
  // Holding a card still opens it in full. Closing it comes back to the rows as they were.
  let optAt = null;
  function optHold() { const d = od; od = null; if (!d || !arr || !d.el.isConnected || $('sheet').hidden) return; try { $('sheet').setPointerCapture(d.id); held = 1; } catch { /* the finger is already up */ } const at = $('sheet').scrollTop; arr.on = d.u; zoom(C(d.u)); optAt = at; }
  function optDown(e) {
    if (held === 1) held = 0; const el = e.target.closest('.opt1'); if (!el || od || e.button > 0 || !arr || !ready() || !sorting()) return;
    od = { el, u: +el.dataset.u, x: e.clientX, y: e.clientY, id: e.pointerId, b: rect(el), r: 0, t: setTimeout(optHold, 420) };
  }
  function optMove(e) {
    if (!od || e.pointerId !== od.id) return; if (!od.el.isConnected || !arr) return optEnd();
    if (!od.c) {
      if (Math.hypot(e.clientX - od.x, e.clientY - od.y) < 7) return; clearTimeout(od.t); try { $('sheet').setPointerCapture(od.id); } catch { /* the finger is already up */ }
      const t = document.createElement('div'); t.innerHTML = face(C(od.u), `style="--w:${Math.round(od.b.width * 1.12)}px;--glow:0 14px 30px #1a0410"`); od.c = t.firstChild; od.c.classList.add('optfly'); document.body.append(od.c); od.el.classList.add('ghost'); snd.card();
    }
    const v = e.clientX - (od.px ?? e.clientX); od.px = e.clientX; od.r = od.r * .8 + Math.max(-16, Math.min(16, v * 1.6)) * .2;
    od.c.style.transform = `translate(${e.clientX - (od.x - od.b.left) * 1.12}px,${e.clientY - (od.y - od.b.top) * 1.12 - 8}px) rotate(${od.r}deg)`;
    const k = !optRow('bot') || e.clientY < rect(optRow('bot').parentNode).top ? 'top' : 'bot', row = optRow(k), x = e.clientX - rect(row).left + row.scrollLeft, i = [...row.querySelectorAll('.opt1')].filter(o => o !== od.el && x > o.offsetLeft + o.offsetWidth / 2).length;
    if (optPut(od.u, k, i)) flicks(1);
  }
  function optEnd() { const d = od; od = null; if (d) clearTimeout(d.t); if (d && d.c) { d.c.remove(); d.el.classList.remove('ghost'); } }
  function optUp(e) {
    if (!od || e.pointerId !== od.id) return; const d = od; if (!d.c || !d.el.isConnected || !arr) { optEnd(); if (e.type === 'pointerup' && arr && d.el.isConnected) optRead(d.u); return; } od = null;
    const done = () => { d.c.remove(); d.el.classList.remove('ghost'); if (arr && d.el.isConnected) optRead(d.u); }; if (calm) return done();
    const b = rect(d.el), an = d.c.animate([{ transform: d.c.style.transform }, { transform: `translate(${b.left + b.width / 2 - d.c.offsetWidth / 2}px,${b.top + b.height / 2 - d.c.offsetHeight / 2}px) scale(${b.width / d.c.offsetWidth})` }], { duration: 150, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }); an.onfinish = an.oncancel = done;
  }
  // Shows what a card does, under the rows.
  function optRead(u) { if (od) return; const at = $('sheet').scrollTop, foc = document.activeElement && document.activeElement.classList.contains('opt1'); arr.on = u; optSheet(); $('sheet').scrollTop = at; if (foc) $('sheetin').querySelector('.opt1.on').focus({ preventScroll: true }); }
  // The same moves with the arrow keys.
  function optKey(e) {
    const el = e.target.closest('.opt1'), way = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!el || !arr || od || !ready() || !(way || e.key === 'ArrowUp' || e.key === 'ArrowDown')) return; e.preventDefault(); e.stopPropagation();
    const u = +el.dataset.u, k = arr.top.includes(u) ? 'top' : 'bot', to = way || !optRow('bot') ? k : e.key === 'ArrowUp' ? 'top' : 'bot', i = way ? arr[k].indexOf(u) + way : to === k ? arr[k].indexOf(u) : arr[to].length; if (i < 0 || (way && i >= arr[k].length)) return;
    if (optPut(u, to, i)) { flicks(1); el.focus({ preventScroll: true }); }
  }
  function optDo(k, u) {
    if (!ready() || !sorting() || !arr || od) return;
    if (k === 'optgo') { const { top, bot } = arr; const by = S.pend.k === 'order' ? { t: 'order', us: top } : { t: 'opt', top, bot }; arr = null; shut(); return go(by); }
    if (k === 'optsel') optRead(u);
  }
  // Which spell to banish with an ability, and how many counters it takes. A card with two amounts is listed once for each.
  let casting = null, offers = [];
  const castRow = (u, x, k, off) => { const c = C(u), due = E.cost(S, ME, u); return `<button class="to pick castp" data-do="${k}">${face(c, 'style="--w:46px"')}<span>${rich(c.name)}<small>${rich([x != null ? `Remove ${x} energy counter${x === 1 ? '' : 's'}.` : '', off ? '' : due ? `Playing it later this turn costs ${due} {r}.` : 'It is free to play.', off].filter(Boolean).join(' '))}</small></span></button>`; };
  function castSheet(i) {
    const e = S.p[ME].eq[i], c = C(e.u), n = E.energy(S, ME, e.u), seen = new Set(), base = E.useCost(S, ME, c.use);
    offers = E.spells(S, ME, c.use, e.u).filter(x => { const k = S.defs[x.u] + '/' + x.x; return !seen.has(k) && seen.add(k); }).map(x => ({ ...x, i, off: E.canAfford(S, ME, base + E.cost(S, ME, x.u), x.u) ? '' : 'You cannot pay for it right now. It would wait in your banished zone, and you may only play it this turn.' }));
    sheet(`${XBTN}<div class="box"><h3>${rich(c.name)}</h3><p>${E.bill(c.use.cost).ex ? `You have ${n} energy counter${n === 1 ? '' : 's'}. ` : ''}Choose a card to banish. You can then play it as an instant whenever you like, until the end of this turn.</p>${offers.map((x, j) => castRow(x.u, x.x, 'offer' + j, x.off)).join('')}</div>`);
  }
  function castOne() { sheet(`<div class="box"><h3>${rich(nameOf(S.pend.src))}</h3><p>${S.pend.may ? 'You may banish a card' : 'Choose a card to banish'}${S.pend.max != null ? rich(` that costs ${S.pend.max} {r} or less`) : ''}. You may play it this turn as an instant. If you don't, it stays banished.</p>${E.castFit(S, S.pend).map(u => castRow(u, null, 'castu' + u)).join('')}${S.pend.may ? '<button data-do="castno">No, keep my cards</button>' : ''}</div>`); }
  const canCast = () => S.p[ME].eq.some((e, i) => E.canGear(S, ME, i) === 'use' && E.spells(S, ME, C(e.u).use, e.u).some(x => E.canAfford(S, ME, E.useCost(S, ME, C(e.u).use) + E.cost(S, ME, x.u), x.u)));
  function look() { if (sorting()) return optSheet(); const c = C(S.pend.us[0]); sheet(`${face(c)}<div class="box"><h3>Top of your deck</h3><p>${rich(c.name)}. ${rich(c.text)}</p><p>${S.pend.n > 1 ? S.pend.n - 1 + ' more to look at after this one.' : 'This is the last one.'}</p><button class="go" data-do="opt0">${E.lets(S.pend).length > 1 ? 'Keep on top' : 'OK'}</button>${E.lets(S.pend).includes(1) ? '<button data-do="opt1">Put on the bottom</button>' : ''}${E.lets(S.pend).includes(2) ? '<button data-do="opt2">Banish it</button>' : ''}</div>`); }
  // When the chain closes, each card that goes to a graveyard flies to its owner's pile; weapons and gear simply drop away.
  function toGrave(c) {
    // The cards of a folded link fly from its symbol, unless they are open beside it.
    for (const b of c.querySelectorAll('[data-fold]')) if (!b.classList.contains('on')) for (const u of b.dataset.us.split(',').map(Number)) { const i = S.p.findIndex(p => p.grave.includes(u)), a = rect(b), h = i < 0 ? null : rect(document.querySelector(`.pile.grave.${i ? 'theirs' : 'mine'} .hole`)); if (h) fly(face(C(u), 'style="--w:40px"'), { left: a.left, top: a.top, width: 40 }, { left: h.left, top: h.top, width: h.width }, 460); }
    for (const el of c.querySelectorAll('[data-z]')) {
      const u = +el.dataset.z, i = S.p.findIndex(p => p.grave.includes(u)); if (i < 0) continue;
      const a = rect(el), w = Math.min(a.width, a.height), b = rect(document.querySelector(`.pile.grave.${i ? 'theirs' : 'mine'} .hole`)); if (!b) continue;
      fly(face(C(u), `style="--w:${w}px"`), { left: a.left + (a.width - w) / 2, top: a.top, width: w }, { left: b.left, top: b.top, width: b.width }, 460); el.style.visibility = 'hidden';
    }
  }
  const TO = { hand: ['Hand', 'Your hand', 'Play it or block with it whenever you like. It counts as a card in hand when you draw up.'], arena: ['Arena', 'The arena', 'It waits on the table, out of your hand, until you attack or block with it.'], banish: ['Banish', 'The banished zone', 'You can play it until the end of your turn. After that it is gone.'] };
  const tokWhat = () => `${S.pend.n > 1 ? S.pend.n + ' ' : ''}${Cards.tokenName(S.pend.t)}`;
  function chooseOne() { const d = S.pend, ok = E.picks(S, d.x, d.li), s = d.src, c = s.k ? Cards.CUSTOM[s.k] || Cards.TOKENS[s.k] : C(s.u); sheet(`${s.k && !Cards.CUSTOM[s.k] ? '' : face(c)}<div class="box"><h3>Choose 1</h3><p>${rich(nameOf(s))}</p>${d.x.options.map((_, i) => `<button class="to pick" data-do="pick${i}"${ok.includes(i) ? '' : ' disabled'}>${rich(option(d, i))}${ok.includes(i) ? '' : '<small>This attack is not a legal target.</small>'}</button>`).join('')}</div>`); }
  // The attacks on the combat chain that can be targeted, the newest first.
  function aimOne() {
    const d = S.pend, ok = E.targets(S, d.list), does = G.Rules.cap(d.list.filter(x => x.to === 'target').map(x => G.Rules.DO[x.do].say(x, 'this')).join(' and '));
    sheet(`<div class="box"><h3>Choose an attack</h3><p>${rich(`${nameOf(d.src)}: ${does}.`)}</p>${ok.slice().reverse().map(i => { const l = S.chain[i], c = C(l.u), now = l === E.link(S) && l.dmg === null; return `<button class="to pick castp" data-do="aim${i}">${face(c, 'style="--w:46px"')}<span>${rich(c.name)}<small>${rich(`Chain link ${i + 1}, ${l.pow}{p}. ${now ? 'Attacking now.' : 'Already attacked.'}`)}</small></span></button>`; }).join('')}</div>`);
  }
  function wearOne() { const n = S.pend.n, f = S.p[1 - ME]; sheet(`<div class="box"><h3>Wear down their equipment</h3><p>${rich(`${nameOf(S.pend.src)}: put ${n === 1 ? 'a' : n} -1{d} counter${n === 1 ? '' : 's'} on 1 piece.`)}</p>${E.wearable(S, 1 - ME, 'pick').map(i => { const c = C(f.eq[i].u), v = E.eqDef(S, f.eq[i]); return `<button class="to pick" data-do="wear${i}">${rich(c.name)}<small>${rich(`${Face.TYPE[c.type].replace(/^./, x => x.toUpperCase())}, blocks for ${v}{d}, then ${Math.max(0, v - n)}{d}`)}</small></button>`; }).join('')}</div>`); }
  function where() { const c = Cards.CUSTOM[S.pend.t]; if (!c) return go({ t: 'tok', to: 'hand' }); sheet(`${face(c)}<div class="box"><h3>Where does ${esc(tokWhat())} go?</h3>${E.places(c).map((k, i) => `<button class="to${i ? '' : ' go'}" data-do="to-${k}">${TO[k][1]}<small>${TO[k][2]}</small></button>`).join('')}</div>`); }
  function choices() { return S.p[ME].hand.concat(S.p[ME].ars, S.p[ME].banp, S.p[ME].fld).some(playable) || S.p[ME].hand.some(tossable) || canCast(); }
  // Priority windows: the moments when both players may act. off: the ones the player switched off, where the game passes for them.
  // Without "always hold priority" the game stops in a window only when there is something to use.
  const windowNow = () => { const x = S.stack[S.stack.length - 1]; if (x) return x.as === 'begin' ? 'begin' : x.as === 'hit' ? 'hit' : layered(x) ? 'layer' : ''; return { attack: 'attack', blocked: 'block', reaction: 'react', damage: 'damage', resolution: 'resolution' }[S.step] || (S.step === 'main' && S.tp !== ME ? 'end' : ''); };
  // An ability that can be used right now and paid for. One that banishes a spell counts only when the spell can be paid for as well.
  const abilities = () => canCast() || S.p[ME].eq.some((e, i) => E.canGear(S, ME, i) === 'use' && !C(e.u).use.do.some(d => d.do === 'cast') && E.canAfford(S, ME, E.useCost(S, ME, C(e.u).use), -1)) || Object.keys(S.p[ME].tok).some(k => E.canTok(S, ME, k) && E.canAfford(S, ME, E.useCost(S, ME, tokenCard(k).use), -1));
  function gearReady() { return S.p[ME].eq.some((e, i) => { const g = E.canGear(S, ME, i), c = C(e.u); return g && E.canAfford(S, ME, g === 'weapon' ? E.cost(S, ME, e.u) : E.useCost(S, ME, c.use), -1); }) || Object.keys(S.p[ME].tok).some(k => E.canTok(S, ME, k) && E.canAfford(S, ME, E.useCost(S, ME, tokenCard(k).use), -1)); }
  async function next() {
    if (!S || busy) return; const tk = token;
    if (paused) { await unpaused(); if (tk !== token || busy) return; }
    if (S.over !== null) { if (!seenOver) { seenOver = true; result(); } return; }
    if (E.actor(S) !== ME) { prompt(); const only = AI.moves(S, true), one = only.length === 1 && AI.moves(S).length === 1; const [a] = await Promise.all([one ? only[0].a : think(), wait(one || S.passes || S.step === 'reaction' || S.step === 'damage' ? 60 : 420)]); if (paused) await unpaused(); if (tk !== token) return;
      if (a.t === 'pass' && S.step === 'reaction' && S.tp === ME && !S.stack.length) { note(`${who(1)} did not react.`); say('No reaction'); await wait(380); if (tk !== token) return; }
      if (!await go(a) && tk === token) await go(AI.hint(S)); return; }
    if (sorting() || (S.pend && S.pend.k === 'opt')) return look();
    if (S.pend && S.pend.k === 'cast') { const u = casting; casting = null; return E.castFit(S, S.pend).includes(u) ? go({ t: 'cast', u }) : castOne(); } // it is only banished: playing it is a choice of its own
    if (S.pend && S.pend.k === 'tok') return where();
    if (S.pend && S.pend.k === 'take') return takeFrom();
    if (S.pend && S.pend.k === 'choose') return chooseOne();
    if (S.pend && S.pend.k === 'wear') return wearOne();
    if (S.pend && S.pend.k === 'aim') return aimOne();
    if (S.pend || S.step === 'arsenal') return;
    if (S.step === 'defend') { sel = { us: [], eq: [] }; render(); return; }
    if (S.step === 'end') return go({ t: 'pass' }, { auto: 1 }); // a duel saved when the end phase still had a window
    const mine = S.tp === ME, open = mine && !S.stack.length && (S.step === 'main' || S.step === 'resolution');
    if (queued != null) { const u = queued; if (S.step === 'main' && open) { queued = null; if (u.k) return tryTok(u.k); if (u.g != null) return tryGear(u.g); if (E.canPlay(S, ME, u)) return tryPlay(u); } else if (open) return go({ t: 'pass' }, { auto: 1 }); }
    const pass = () => go({ t: 'pass' }, { auto: 1 }), w = windowNow(), on = !w || !off.includes(w), can = choices() || abilities();
    if (open && S.step === 'main') { if (!hold && !can && !S.p[ME].ap) { await wait(260); if (tk === token && !busy) pass(); } return; }
    if (open) { if (!(S.p[ME].ap && (can || gearReady())) && !(on && (hold || can))) { await wait(260); if (tk === token && !busy) pass(); } return; } // with an action point left the chain can always be continued
    if (!w && !hold && S.stack[S.stack.length - 1].pl === ME) return pass(); // my own card or ability, not an attack
    if (!on) { if (w !== 'end' || !S.p[ME].banp.some(u => E.quick(S, ME, u) && playable(u))) pass(); return; } // a banished spell keeps its very last chance
    if (hold || can || (w === 'react' && mine)) return; // react, or pass to give the defender a turn to
    pass();
  }

  // ---- the opponent thinks in a worker so the table stays smooth ----
  let wk = null, wid = 0; const jobs = new Map();
  async function worker() {
    if (wk !== null) return wk;
    try { wk = new Worker('js/worker.js'); wk.onmessage = e => { const j = jobs.get(e.data.id); if (j) { jobs.delete(e.data.id); j(e.data.a || null); } }; wk.onerror = () => { wk = false; jobs.forEach(j => j(null)); jobs.clear(); }; } catch { wk = false; }
    return wk;
  }
  async function think() {
    const w = await worker(); let a = null;
    const send = ({ own, on, use, _w, _b, text, ...c }) => ({ ...c, full: 1 }), toks = Object.values(Cards.CUSTOM).map(send); // the rules travel with each card, keywords already filled in
    if (w) { const id = ++wid, T = setTimeout(() => { const j = jobs.get(id); if (j) { jobs.delete(id); j(null); } }, 12000); a = await new Promise(ok => { jobs.set(id, ok); w.postMessage({ id, S: { ...E.clone(S) }, level, defs: [...new Set(S.defs)].map(d => send(DB[d])).filter(c => c.custom).concat(toks) }); }); clearTimeout(T); }
    if (!a) { const L = AI.LEVELS[level]; await wait(30); a = L.iters > 60 ? AI.choose(S, 2) : AI.choose(S, level); }
    return a;
  }

  // ---- playing cards ----
  function tryPlay(u, placed) {
    if (!ready() || pay) return;
    const c = C(u);
    if (c.plays.includes('action') && !E.canPlay(S, ME, u) && S.step === 'resolution' && playable(u)) { queued = u; go({ t: 'pass' }); return; }
    if (!E.canPlay(S, ME, u)) { say(E.barred(S, ME, u) ? `Stopped by ${esc(nameOf(E.barred(S, ME, u)))}` : !E.timely(S, ME, u) ? why(c) : !E.legal(S, ME, u) ? 'Not a legal target' : 'Cannot pay its additional cost'); return render(); }
    const due = E.cost(S, ME, u); if (!E.canAfford(S, ME, due, u)) { say('Not enough to pitch'); return render(); }
    const { needs, nd } = E.playBill(c);
    if (S.p[ME].res >= due && !needs.length) return go({ t: 'play', u, pitch: [] }, { placed });
    pay = { u, cost: due, pitch: [], disc: [], needs, nd }; render();
  }
  const gearLater = i => { const e = S.p[ME].eq[i], c = C(e.u); return !!c.use && !e.dead && !(E.bill(c.use.cost).tap ? e.tap : e.used) && !(c.use.do.every(x => x.do === 'flip') && !E.faceDown(S, ME).length) && !(c.type === 'hero' && S.p[ME].mute) && afterChain(c.use); };
  function tryGear(i, x) { // x: the card and number picked, for an ability that banishes a spell
    if (!ready() || pay) return; const k = E.canGear(S, ME, i), c = C(S.p[ME].eq[i].u); if (!k && gearLater(i)) { queued = { g: i }; return go({ t: 'pass' }); } if (!k) return;
    if (k === 'use' && !x && c.use.do.some(d => d.do === 'cast')) return castSheet(i); if (x) casting = x.u; const X = x && x.x != null ? { x: x.x } : null;
    const cost = k === 'weapon' ? E.cost(S, ME, S.p[ME].eq[i].u) : E.useCost(S, ME, c.use), { needs, nd } = k === 'weapon' ? E.playBill(c) : E.bill(c.use.cost); if (k === 'weapon' ? !E.canAfford(S, ME, cost, -1) : !E.canBill(S, ME, -1, E.bill(c.use.cost), null, cost)) return say('Not enough to pay for it');
    if (S.p[ME].res >= cost && !needs.length) return go({ t: 'gear', i, pitch: [], ...X });
    pay = { gear: 1, i, ...X, u: -1, cost, pitch: [], disc: [], needs, nd }; render();
  }
  function tryTok(k) {
    if (ready() && !pay && E.tokUse(S, ME, k) && afterChain(tokenCard(k).use)) { queued = { k }; return go({ t: 'pass' }); }
    if (!ready() || pay || !E.canTok(S, ME, k)) return; const b = E.bill(tokenCard(k).use.cost), due = E.useCost(S, ME, tokenCard(k).use); if (!E.canBill(S, ME, -1, b, null, due)) return say('Not enough to pay for it');
    if (S.p[ME].res >= due && !b.needs.length) return go({ t: 'token', k, pitch: [] });
    pay = { tk: k, u: -1, cost: due, pitch: [], disc: [], needs: b.needs, nd: b.nd }; render();
  }
  function tryToss(u) {
    const r = tossRule(u); if (!r) return render(); const b = E.bill(r.cost), due = E.useCost(S, ME, r); if (!E.canAfford(S, ME, due, u)) { say('Not enough to pay for it'); return render(); }
    if (S.p[ME].res >= due && !b.needs.length) return go({ t: 'toss', u, pitch: [] });
    pay = { toss: 1, u, cost: due, pitch: [], disc: [], needs: b.needs, nd: b.nd }; render();
  }
  // Pays what a rule asks for.
  function toll() {
    if (!ready() || pay || !S.pend || S.pend.k !== 'pay') return; const b = E.bill(S.pend.r.cost);
    if (S.p[ME].res >= b.res && !b.needs.length) return go({ t: 'pay' });
    pay = { toll: 1, u: S.pend.r.when === 'heave' ? S.pend.src.u : -1, cost: b.res, pitch: [], disc: [], needs: b.needs, nd: b.nd }; render();
  }
  // Spellvoid: which piece to destroy when there is more than one.
  function voidSheet() { const { n, src } = S.pend; sheet(`<div class="box"><h3>${n} arcane damage</h3><p>${rich(`From ${nameOf(src)}. Destroy a piece with Spellvoid to prevent some of it.`)}</p>${E.voids(S, ME).map(i => { const e = S.p[ME].eq[i], v = Math.min(n, E.voidOf(S, ME, e)); return `<button class="to pick castp" data-do="sv${i}">${face(C(e.u), 'style="--w:46px"')}<span>${rich(C(e.u).name)}<small>Destroy it, prevent ${v}. ${n > v ? `${n - v} is left.` : 'You take no damage.'}</small></span></button>`; }).join('')}<button class="to pick" data-do="svno">Keep them all</button></div>`); }
  const useVoid = k => { if (ready() && S.pend && S.pend.k === 'sv') go(k === 'svno' ? { t: 'sv', no: 1 } : { t: 'sv', i: +k.slice(2) }); };
  // Arcane Barrier: how much to pay when there is more than one amount, then the cards to pitch for it.
  function barrier() { const { n, src } = S.pend, l = E.barriers(S, ME, n); sheet(`<div class="box"><h3>${n} arcane damage</h3><p>${rich(`From ${nameOf(src)}. Pay for your Arcane Barrier to prevent it.`)}</p>${l.slice().reverse().map(x => `<button class="to pick" data-do="ab${x}">${rich(`Pay ${x}{r}, prevent ${Math.min(x, n)}`)}<small>${rich(n > x ? `You take ${n - x}.` : 'You take no damage.')}</small></button>`).join('')}<button class="to pick" data-do="ab0">Pay nothing<small>You take ${n}.</small></button></div>`); }
  function ward(n) { if (!ready() || pay || !S.pend || S.pend.k !== 'ab') return; if (!n || S.p[ME].res >= n) return go({ t: 'ab', n }); shut(); pay = { ab: n, toll: 1, u: -1, cost: n, pitch: [], disc: [], needs: [], nd: 0 }; render(); }
  // Picking a card out of my graveyard.
  function takeFrom() { const l = S.p[ME].grave.filter(u => G.Rules.fits(S.pend.cards, C(u))); sheet(`<div class="box"><h3>Take a card back</h3><p>It goes to your hand.${S.pend.n > 1 ? ` ${S.pend.n} to choose.` : ''}</p><div class="grid">${l.map(u => `<button class="tile" data-do="take" data-u="${u}">${face(C(u))}</button>`).join('')}</div></div>`); }
  const paid = p => pay.ab ? { t: 'ab', n: pay.ab, pitch: p } : pay.toll ? { t: 'pay', pitch: p, disc: pay.disc } : pay.tk ? { t: 'token', k: pay.tk, pitch: p, disc: pay.disc } : pay.gear ? { t: 'gear', i: pay.i, pitch: p, disc: pay.disc, ...(pay.x != null ? { x: pay.x } : null) } : { t: pay.toss ? 'toss' : 'play', u: pay.u, pitch: p, disc: pay.disc };
  function pitch(u) {
    if (!pay || !usable(u)) return; (giving() ? pay.disc : pay.pitch).push(u);
    if (giving() || owed() > 0) return render();
    // drop any early small pitch that turned out not to be needed
    let p = pay.pitch.slice(); while (!E.payOk(S, ME, pay.cost, p, pay.u) && p.length > 1) { const k = p.reduce((a, x) => C(x).pitch < C(a).pitch ? x : a); p = p.filter(x => x !== k); }
    go(paid(p), { placed: 1 });
  }
  const why = c => c.type === 'block' ? 'This card only blocks' : c.type === 'resource' ? 'This card can only be pitched' : S.step === 'defend' ? 'Cannot block with that' : c.type === 'attackreaction' ? 'Wait for your attack' : c.type === 'defensereaction' ? 'Save it for their attack' : S.tp !== ME ? 'Not your turn' : !S.p[ME].ap ? 'No action points' : 'Not right now';
  function block(u) { if (!sel) return; const has = sel.us.includes(u), us = has ? sel.us.filter(x => x !== u) : sel.us.concat(u); if (!E.defOk(S, us, sel.eq)) { say(E.canDefend(S, ME, u) ? 'Only one card may block' : 'Cannot block with that'); return render(); } sel.us = us; snd.card(); render(); }
  function blockGear(i) { if (!sel || !E.canEqDefend(S, ME, i)) return; sel.eq = sel.eq.includes(i) ? sel.eq.filter(x => x !== i) : sel.eq.concat(i); snd.guard(); render(); }
  function dropCard(u, zone) {
    if (!ready()) return render();
    if (S.pend && !pay) return !['disc', 'top'].includes(S.pend.k) ? render() : go({ t: S.pend.k, u });
    if (S.step === 'arsenal') return S.p[ME].hand.includes(u) ? go({ t: 'ars', u }) : render();
    if (pay) return pitch(u);
    if (S.step === 'defend') { if (!sel.us.includes(u)) block(u); return; }
    if (zone === 'pz') { say('Play a card first'); return render(); }
    if (!playable(u) && tossable(u)) { render(); return zoom(C(u), { u }); } // it can only be discarded now, and that is asked first
    tryPlay(u, 1);
  }

  // ---- pointer: drag, tap, and hold to read ----
  let drag = null, held = 0; // held: 1 while the finger that opened a card is still down, then the moment it lifted
  // My hero opens with its ability button when it has one that can be used now.
  // A card on the chain: an attack comes with its power worked out, a blocker with just its card.
  function chainCard(z) {
    const u = +z.dataset.z, k = z.closest('.link').dataset.k, l = k[0] === 'l' && !z.closest('.guard') ? S.chain[parseInt(k.slice(1), 10)] : null, s = k[0] === 's' && S.stack[S.stack.length - 1];
    zoom(C(u), null, l && l.u === u ? powerBox(l) : s && s.u === u && s.as !== 'toss' && isAtk(C(u)) && !C(u).calm ? powerBox(E.preview(S, s.pl, u)) : '');
  }
  const isAtk = c => c.type === 'attack' || c.type === 'weapon';
  function powerBox(l, title = 'Attack power') {
    const base = C(l.u).power, rows = [], add = (t, n) => { const r = rows.find(x => x[0] === t); r ? r[1] += n : rows.push([t, n]); };
    for (const m of l.mods || []) add(m.k ? esc(Cards.tokenName(m.k)) + ' token' : m.u === l.u ? 'Its own effect' : rich(C(m.u).name), m.n);
    const rest = l.pow - base - rows.reduce((a, r) => a + r[1], 0); if (rest) rows.push([l.pow === 0 || rows.some(r => r[1] < 0) ? 'Power cannot go below 0' : 'Other effects', rest]);
    const sg = n => (n > 0 ? '+' : '') + n;
    return `<div class="pw"><b>${title}</b><dl><dt>Printed on the card</dt><dd>${base}</dd>${rows.map(([t, n]) => `<dt>${t}</dt><dd class="${n < 0 ? 'dn' : 'up'}">${sg(n)}</dd>`).join('')}<dt class="tt">Total</dt><dd class="tt">${rich(l.pow + '{p}')}</dd></dl>${rows.length ? '' : '<small>Nothing is changing its power.</small>'}${S.p[l.pl].flat ? `<small>It can't gain power this turn, because of ${esc(nameOf(S.p[l.pl].flat))}.</small>` : ''}${(l.gain || []).map(g => `<p class="gn">Gained: ${rich(G.Rules.hitText({ hits: g.r.when, gives: g.r.do }))} <small>from ${esc(nameOf(g.src))}</small></p>`).join('')}</div>`;
  }
  // For a card still in hand or a weapon at rest: what it would be if it attacked now.
  function wouldBe(u) {
    if (!S || S.over !== null || S.pend || S.tp !== ME || S.stack.length || !(S.step === 'main' || S.step === 'resolution') || !isAtk(C(u)) || C(u).calm) return '';
    return powerBox(E.preview(S, ME, u), 'If it attacks now');
  }
  function heroCard(i) { const g = i === ME ? S.p[ME].eq.findIndex(e => C(e.u).type === 'hero') : -1; zoom(C(S.p[i].hero), g < 0 ? null : { g }, i !== ME && S.p[i].eq.some(e => e.tap && C(e.u).type === 'hero') || i !== ME && E.heroTapped(S, i) ? '<p class="arsl"><b>Tapped.</b> It untaps at the end of their turn.</p>' : g < 0 && E.energy(S, i, S.p[i].hero) ? `<p class="arsl"><b>${E.energy(S, i, S.p[i].hero)} energy counters.</b></p>` : undefined); }
  function holdPile(el) {
    if (el) { if (el.isConnected && viewing) { held = 1; peek(+(el.dataset.own ?? el.dataset.u)); } return; }
    const l = S ? S.p[ME].hid : []; if (!l.length || !$('sheet').hidden) return; held = 1;
    if (l.length > 1) return openPile(ME, 'ban'); viewing = { i: ME, k: 'ban' }; peek(l[0]);
  }
  function down(e) {
    const h = e.target.closest('[data-hero]') || (S && heroOffer() && e.target.closest('[data-hart="0"]')); /* holding still reads the hero, only a tap says yes */ if (h && !drag && !(e.button > 0)) { drag = { hero: 1, x: e.clientX, y: e.clientY, id: e.pointerId, t: setTimeout(() => { drag = null; held = 1; if (S) heroCard(+(h.dataset.hero ?? h.dataset.hart)); }, 420) }; return; }
    if (e.target.closest('#chain')) stick = false;
    // In an open pile, holding any card reads it. Holding my banished pile on the table goes straight to a single face-down card.
    const pc = e.target.closest('.zg [data-own], .zg [data-do="peek"]'), ph = !pc && S && e.target.closest('.pile.mine[data-pile="ban"]');
    if ((pc || (ph && S.p[ME].hid.length)) && !drag && !(e.button > 0)) { drag = { hero: 1, x: e.clientX, y: e.clientY, id: e.pointerId, t: setTimeout(() => { drag = null; holdPile(pc); }, 420) }; return; }
    const cz = e.target.closest('#chain [data-z]'); if (cz && !drag && !(e.button > 0)) { drag = { hero: 1, x: e.clientX, y: e.clientY, id: e.pointerId, t: setTimeout(() => { drag = null; if (S && cz.isConnected) { held = 1; chainCard(cz); } }, 420) }; return; }
    const tk = e.target.closest('.toks [data-tk]'); if (tk && !drag && !(e.button > 0)) { const i = tk.closest('#me') ? ME : 1 - ME, k = tk.dataset.tk; drag = { hero: 1, x: e.clientX, y: e.clientY, id: e.pointerId, t: setTimeout(() => { drag = null; held = 1; if (S) showToken(i, k); }, 420) }; return; }
    const el = e.target.closest('#hand .card, #az .card, #me .slot, #me .tkn'); if (!el || drag || (e.button && e.button > 0)) return;
    drag = { el, x: e.clientX, y: e.clientY, id: e.pointerId, u: el.dataset.u != null ? +el.dataset.u : null, g: el.dataset.g != null ? +el.dataset.g : null, on: false, t: setTimeout(() => { if (drag && !drag.on) { const d = drag; drag = null; held = 1; zoom(d.u != null ? C(d.u) : C(S.p[ME].eq[d.g].u), d); } }, 420) };
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) { if (Math.hypot(dx, dy) < 9) return; clearTimeout(drag.t); if (drag.hero) { drag = null; return; } drag.on = true; const c = drag.u != null ? C(drag.u) : C(S.p[ME].eq[drag.g].u), t = document.createElement('div'); t.innerHTML = face(c, 'style="--w:112px;--glow:0 14px 30px #1a0410"'); drag.c = t.firstChild; $('fly').append(drag.c); drag.el.classList.add('ghost'); $('field').classList.toggle('hot', !pay && ready()); }
    const vx = e.clientX - (drag.px ?? e.clientX); drag.px = e.clientX; drag.r = (drag.r || 0) * .8 + Math.max(-16, Math.min(16, vx * 1.6)) * .2;
    // Low down it stays in the hand and slides between the other cards. Lifted out, it rises above the finger to be played.
    const low = drag.u != null && !!drag.el.closest('#hand') && e.clientY > rect($('hand')).top - 6; if (low) shuffle(e.clientX);
    drag.oy = (drag.oy ?? (low ? 84 : 120)) * .7 + (low ? 84 : 120) * .3;
    drag.c.style.transform = `translate(${e.clientX - 56}px,${e.clientY - drag.oy}px) rotate(${drag.r + (!low && S.step === 'defend' && !S.pend && ready() ? 90 : 0)}deg)`;
  }
  function up(e) {
    if (held === 1) held = performance.now();
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; clearTimeout(d.t); if (d.hero) return; $('field').classList.remove('hot');
    if (!d.on) return e.type === 'pointerup' ? tap(d) : undefined;
    $('hand').classList.remove('sorting'); if (d.moved) save();
    if (e.type === 'pointerup' && !calm && d.u != null && d.el.isConnected && d.el.closest('#hand') && e.clientY > rect($('hand')).top - 6) return settle(d);
    d.c.remove(); d.el.classList.remove('ghost');
    const inside = (id, m = 14) => { const r = rect($(id)); return e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m; };
    const zone = e.type === 'pointercancel' ? null : inside('pz') ? 'pz' : inside('az') ? 'az' : e.clientY < rect($('act')).top + 10 ? 'field' : null;
    if (!zone) return render();
    if (d.g != null) return S.step === 'defend' && ready() ? blockGear(d.g) : tryGear(d.g);
    dropCard(d.u, zone);
  }
  // A card let go over the hand glides into its place.
  function settle(d) {
    const b = rect($('hand')), v = k => parseFloat(d.el.style.getPropertyValue(k)) || 0, r = { left: b.left + b.width / 2 + v('--x'), top: b.top + d.el.offsetTop + v('--y') }, a = getComputedStyle(d.el).getPropertyValue('--a') || '0deg', done = () => { d.c.remove(); d.el.classList.remove('ghost'); if (S) hand(); };
    const an = d.c.animate([{ transform: d.c.style.transform }, { transform: `translate(${r.left - d.c.offsetWidth / 2}px,${r.top + d.el.offsetHeight / 2 - d.c.offsetHeight / 2}px) rotate(${a}) scale(${d.el.offsetWidth / d.c.offsetWidth})` }], { duration: 150, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }); an.onfinish = an.oncancel = done;
  }
  function tap(d) {
    if (d.g != null) { if (ready() && !S.pend && S.step === 'defend' && E.canEqDefend(S, ME, d.g)) return blockGear(d.g); return zoom(C(S.p[ME].eq[d.g].u), d); }
    if (ready() && pay && usable(d.u)) return pitch(d.u);
    if (ready() && !S.pend && S.step === 'defend' && E.canDefend(S, ME, d.u)) return block(d.u);
    zoom(C(d.u), d);
  }
  document.addEventListener('pointerdown', down); document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  $('sheet').addEventListener('pointerdown', optDown); document.addEventListener('pointermove', optMove); document.addEventListener('pointerup', optUp); document.addEventListener('pointercancel', optUp); $('sheet').addEventListener('keydown', optKey);
  // Lifting that finger must not press whatever the card opened on top of.
  for (const id of ['sheet', 'chain']) $(id).addEventListener('click', e => { if (held && (held === 1 || performance.now() - held < 350)) { e.stopImmediatePropagation(); e.preventDefault(); } held = 0; }, true);
  document.addEventListener('contextmenu', e => { if (e.target.closest('#table, .opt1, .zg')) e.preventDefault(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); if (S && e.key === 'Enter' && e.target.dataset && e.target.dataset.hero) return heroCard(+e.target.dataset.hero); const c = e.target.closest && e.target.closest('#hand .card, #az .card, #me .slot, #me .tkn[data-u]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap({ u: c.dataset.u != null ? +c.dataset.u : null, g: c.dataset.g != null ? +c.dataset.g : null }); } });

  // ---- sheets ----
  const XBTN = '<button class="xbtn" data-do="shut" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>';
  function sheet(h) { readAt = optAt = null; $('sheetin').innerHTML = h; $('sheet').hidden = false; }
  function shut() { $('sheet').hidden = true; viewing = null; if (paused) resume(); }
  // The pause menu stops the opponent and every automatic pass until it closes.
  const stance = () => [hold, ...off].join(); let paused = false, was = '', winsOpen = false; const waiting = [], unpaused = () => new Promise(r => waiting.push(r));
  function resume() {
    paused = false; if (waiting.length) return waiting.splice(0).forEach(r => r());
    if (stance() !== was && ready() && !pay && !S.pend && !['defend', 'arsenal'].includes(S.step)) next(); // the switch changed while the duel was waiting on you
  }

  const worn = e => { const i = S.p.findIndex(p => p.eq.includes(e)), n = i < 0 || e.dead ? 0 : E.energy(S, i, e.u); return (n ? `<p class="arsl"><b>${n} energy counter${n === 1 ? '' : 's'}.</b></p>` : '') + (i >= 0 && !e.dead && C(e.u).sv === 'X' ? `<p class="arsl"><b>Right now X is ${E.voidOf(S, i, e)}.</b></p>` : '') + marks(e); };
  const marks = e => e.sus && !e.dead ? `<p class="arsl"><b>${e.sus} suspense counter${e.sus > 1 ? 's' : ''} left.</b> One comes off at the start of ${S.p[ME].eq.includes(e) ? 'your' : 'their'} turn. With none left it is destroyed.</p>` : e.n > 0 && !e.dead ? `<p>It has ${e.n} -1${rich('{d}')} counter${e.n > 1 ? 's' : ''} on it.</p>` : '';
  // The big card you read has no numbers laid over it, so they are written out here instead.
  const facts = c => `<p><b>${[Face.typeText(c).replace(/^./, x => x.toUpperCase()), ['hero', 'offhand', 'head', 'chest', 'arms', 'legs', 'token'].includes(c.type) ? '' : 'costs ' + c.cost + ' {r}', c.power || (['attack', 'weapon'].includes(c.type) && !c.calm) ? 'attacks for ' + c.power + '{p}' : '', c.def != null && c.type !== 'hero' ? 'blocks for ' + c.def + '{d}' : '', c.pitch ? 'pitches for ' + c.pitch + ' {r}' : '', c.type === 'hero' ? `${c.life} life, draws up to ${c.int} cards` : ''].filter(Boolean).map(rich).join(', ')}</b></p>`;
  function zoom(c, d, pw) {
    if (pw == null) pw = d && d.u != null ? wouldBe(d.u) : d && d.g != null && !S.p[ME].eq[d.g].dead && !S.p[ME].eq[d.g].used ? wouldBe(S.p[ME].eq[d.g].u) : ''; if (d && d.g != null) pw = worn(S.p[ME].eq[d.g]) + pw;
    let b = ''; if (d && ready() && !pay) {
      if (d.g != null) { const k = E.canGear(S, ME, d.g); if (k || gearLater(d.g)) b = `<button class="go" data-do="gear" data-g="${d.g}">${k === 'weapon' ? 'Attack' : 'Use'}</button>`; }
      else if (d.k) { if (E.canTok(S, ME, d.k) || (E.tokUse(S, ME, d.k) && afterChain(c.use))) b = `<button class="go" data-do="tkn" data-k="${d.k}">Use</button>`; }
      else if (d.u != null && usable(d.u)) b = `<button class="go" data-do="drop" data-u="${d.u}">${S.pend ? S.pend.k === 'top' ? S.pend.bot ? 'Put on the bottom of my deck' : 'Put on top of my deck' : 'Discard' : S.step === 'arsenal' ? 'Put in arsenal' : S.step === 'defend' ? 'Block' : 'Play'}</button>`;
      if (d.u != null && !S.pend && tossable(d.u)) { const r = E.turned(S, tossRule(d.u), ME, S.chain[S.chain.length - 1] || null), T = G.Rules; b += `<button class="go toss" data-do="toss" data-u="${d.u}">Discard it<small>${rich(T.cap(T.phrase(r.do, 'the attack')))}</small></button>`; }
    }
    const turns = d && (d.g != null || d.k) && c.use && c.use.do.find(x => x.do === 'flip'), down = turns && S.over === null ? E.faceDown(S, ME)[0] : undefined;
    if (turns) pw += down === undefined ? '' : `<p class="arsl"><b>In your arsenal, face down:</b> ${rich(C(down).name)}. ${!turns.gives.length ? '' : G.Rules.fits(turns.cards, C(down)) ? 'It will get the bonus.' : 'It will not get the bonus.'}</p>`;
    if (d && d.u != null && S.p[ME].ars.includes(d.u)) pw = `<p class="arsl"><b>In your arsenal, ${E.isUp(S.p[ME], d.u) ? 'face up' : 'face down'}.</b> ${E.isUp(S.p[ME], d.u) ? 'Your opponent can see it.' : 'Your opponent cannot see what it is.'}</p>` + pw;
    let off = d && d.u != null && ready() && !pay && !S.pend && !['defend', 'arsenal'].includes(S.step) && E.timely(S, ME, d.u) && !E.legal(S, ME, d.u) ? '<p class="off">You cannot play this now: the attack on the table is not a legal target.</p>' : '';
    if (d && d.u != null && !S.pend && E.barred(S, ME, d.u)) { const b = E.barred(S, ME, d.u); off = `<p class="off">You can't play this ${b.left > 1 || (b.left && S.tp !== ME) ? 'until the end of your next turn' : 'until the end of this turn'}, because of ${esc(nameOf(b))}. You can still pitch it or block with it.</p>`; }
    if (!off && d && d.g != null && !b && ready() && !pay && !S.pend) { const e = S.p[ME].eq[d.g]; const slow = c.use && G.Rules.speed(c.use) === 'action'; if (e.tap && !e.dead) off = '<p class="off">This is tapped. It untaps by itself at the end of your turn, after the arsenal and before you draw.</p>'; else if (c.use && !e.dead && c.use.if.some(x => x.is === 'foeturn' && !!x.not !== (S.tp === ME))) off = `<p class="off">You can activate this only during ${S.tp === ME ? "an opponent's" : 'your'} turn.</p>`; else if (turns && down === undefined && !e.dead) off = '<p class="off">You need a face-down card in your arsenal to use this.</p>'; else if (slow && !e.dead && !e.used && (S.tp !== ME || S.stack.length || S.step !== 'main' || !S.p[ME].ap)) off = `<p class="off">This ability is at action speed: use it on your turn, with an action point, while no attack is on the table.</p>`; else if (c.use && !e.dead && !e.used && c.use.do.some(x => x.do === 'cast')) off = '<p class="off">You cannot use this now: no card in your hand fits the energy counters you have.</p>'; else if (c.use && !e.dead && !e.used && !E.holds(S, c.use, ME, S.chain[S.chain.length - 1] || null)) off = '<p class="off">You cannot use this yet: what it needs has not happened.</p>'; }
    if (d && S && !pay) { const wp = d.g != null && c.type === 'weapon' && !c.calm, n = (d.g != null || d.k) && !wp ? c.use ? E.tax(S, ME, G.Rules.actKind(c, c.use)) : 0 : d.u != null || wp ? E.tax(S, ME, c.type) : 0; if (n) off += `<p class="off">${rich(`A tax on your actions makes this cost ${n} {r} more right now.`)}</p>`; }
    if (d && d.k && !b && c.use && ready() && !pay && !S.pend) off += `<p class="off">${!E.tokUse(S, ME, d.k) ? 'You have used it this turn.' : G.Rules.speed(c.use) === 'action' && (S.tp !== ME || S.stack.length || S.step !== 'main' || !S.p[ME].ap) ? 'This ability is at action speed: use it on your turn, with an action point, while no attack is on the table.' : 'You cannot use this yet.'}</p>`;
    if (viewing) b += `<button class="go" data-do="zone">Back to ${PILE[viewing.k].toLowerCase()}</button>`;
    const help = Cards.help(c).map(t => `<p>${rich(t)}</p>`).join('') + '';
    sheet(`${XBTN}${face(c, 'data-read')}<div class="box"><h3>${rich(c.name)}</h3>${c.sub ? `<p>${rich(c.sub)}</p>` : ''}${facts(c)}${pw}<p>${rich(c.text) || 'No extra effects.'}</p>${c.note ? `<p>${rich(c.note)}</p>` : ''}${help}${off}${b ? `<div class="btn">${b}</div>` : ''}</div>`); $('sheet').scrollTop = 0;
  }
  function options() { if (!paused) { paused = true; was = stance(); } sheet(`<div class="box"><h3>Paused</h3><button class="sw" role="switch" aria-checked="${hold}" data-do="hold"><span>Always hold priority<small>Stop in every window that is on, even when you have nothing to play.</small></span><i></i></button><details class="wins"${winsOpen ? ' open' : ''}><summary><span>Priority windows</span><b>${off.length ? `${Object.keys(WINDOWS).length - off.length} of ${Object.keys(WINDOWS).length} on` : 'All on'}</b></summary><p>On: the game stops for you there when you have something to use. Off: it passes for you there, on both players' turns.</p>${Object.entries(WINDOWS).map(([k, [n, s]]) => `<button class="sw" role="switch" aria-checked="${!off.includes(k)}" data-do="win-${k}"><span>${n}<small>${s}</small></span><i></i></button>`).join('')}</details><div class="log" id="logbox">${log.map(l => `<div>${rich(l)}</div>`).join('')}</div><div class="btn"><button data-assets>Card images</button><button data-do="mute">${muted ? 'Turn sound on' : 'Turn sound off'}</button><button data-do="leave">Leave duel</button></div><button class="go" data-do="shut">Back to the duel</button></div>`); $('logbox').scrollTop = 1e6; }

  // ---- stats ----
  // The first turn is turn 0, because both hands fill up after it. Then each number is one turn of both players: first whoever went second, then whoever went first.
  const COLS = [['Cards', [['cp', 'Played'], ['cb', 'Blocked'], ['cz', 'Pitched'], ['cl', 'Left']]], ['Resources', [['ru', 'Used'], ['rl', 'Left']]], ['Damage', [['th', 'Threatened'], ['de', 'Dealt'], ['bk', 'Blocked'], ['ta', 'Taken']]], ['Value', [['v', 'This turn']]]];
  const KEYS = COLS.flatMap(([, l]) => l.map(x => x[0])), worth = x => (x.th || 0) + (x.bk || 0) + (x.lg || 0) - (x.ll || 0) + (x.pv || 0);
  const plus = l => { const r = {}; for (const x of l) for (const k in x) r[k] = (r[k] || 0) + x[k]; r.v = worth(r); return r; };
  let side = 0, wide = null; // whose stats are showing, and the turn that is opened up
  function table(i) {
    const rows = [], over = S.over !== null; for (const t of Object.keys(S.stats || {}).map(Number).sort((a, b) => a - b)) {
      const x = { ...S.stats[t][i] }; delete x.v; const n = Math.floor(t / 2); if (over && t === S.turn) { if (x.rl == null) x.rl = S.p[i].res; if (x.cl == null) x.cl = S.p[i].hand.length + S.p[i].hid.length; } // the duel ended here
      if (!rows.length || rows[rows.length - 1].n !== n) rows.push({ n, l: [] }); rows[rows.length - 1].l.push({ t, x, own: (S.tp + S.turn - t) % 2 === 0 ? i === S.tp : i !== S.tp });
    }
    rows.forEach((r, k) => { r.x = plus(r.l.map(h => h.x)); r.off = (skip0 && r.n === 0) || (skipZ && k === rows.length - 1); }); const on = rows.filter(r => !r.off), sum = plus(on.map(r => r.x));
    return { rows, sum, n: on.length, avg: on.length ? sum.v / on.length : null };
  }
  // One player's turn in pictures: life before and after, each attack with what met it, the other cards and abilities, and what was pitched and left.
  function snapshot(t) {
    const [, , l = [], st] = S.stats[t], now = t === S.turn; if (!st) return '<p>This turn was played before snapshots were kept.</p>';
    const end = now ? E.standNote(S) : st, thumb = u => face(C(u), `data-do="peek" data-u="${u}" role="button" tabindex="0" aria-label="${esc(C(u).name)}"`), back = '<div class="back"></div>', who = i => i === ME ? 'You' : 'Opponent';
    const all = now ? l.concat(S.chain.filter(x => x.dmg === null).map(E.linkNote)) : l, bit = (w, us) => us.length ? `<div class="bit"><span>${w}</span>${us.map(thumb).join('')}</div>` : '';
    const hap = all.filter(x => x.k !== 'pitch').map(x => {
      if (x.k !== 'link') return `<div class="hap">${thumb(x.u)}<div><b>${rich(C(x.u).name)}</b><p>${who(x.pl)} ${x.k === 'use' ? 'used this ability' : 'played this'}</p></div></div>`;
      const v = x.def.reduce((a, d) => a + d[1], 0), did = x.dmg === null ? now && S.over === null ? 'still attacking' : 'never dealt damage' : x.dmg ? `<em>${x.dmg} damage</em>` : 'no damage';
      return `<div class="hap">${thumb(x.u)}<div><b>${rich(C(x.u).name)}</b><p>${rich(`${x.pow}{p}`)}${x.def.length ? rich(`, blocked ${v}{d}`) : ', no blocks'}, ${did}</p>${bit('Blocks', x.def.map(d => d[0]))}${bit('Reactions', x.re)}</div></div>`;
    }).join('');
    const pit = i => all.filter(x => x.k === 'pitch' && x.pl === i).flatMap(x => x.us), hid = i => i !== ME && S.over === null; // the opponent's hidden cards stay hidden while the duel goes on
    const own = i => { const h = end.h[i], a = end.a[i], f = end.f[i]; return bit(`${who(i)} pitched`, pit(i)) + (h.length ? `<div class="bit"><span>${who(i)} ${(now && S.over === null) || (t !== 1 && (S.tp + S.turn - t) % 2 !== i) ? 'holding' : 'left in hand'}</span>${h.map(u => hid(i) ? back : thumb(u)).join('')}</div>` : '') + (a.length ? `<div class="bit"><span>${who(i)} arsenal</span>${a.map(u => hid(i) && !f.includes(u) ? back : thumb(u)).join('')}</div>` : ''); };
    const hp = i => `<span>${who(i)} <b>${st.s[i]}${st.s[i] === end.e[i] ? '' : ` to ${end.e[i]}`}</b> life</span>`;
    return `<div class="snap"><div class="hp">${hp(0)}${hp(1)}</div>${clk[t] ? `<div class="hp"><span>You used <b>${mmss(used(0, t))}</b></span><span>Opponent used <b>${mmss(used(1, t))}</b></span></div>` : ''}${hap || '<p>No attacks or cards played.</p>'}${own(0)}${own(1)}</div>`;
  }
  const lastTurn = () => Math.floor(S.turn / 2);
  function openStats() {
    if (!paused && S.over === null) { paused = true; was = stance(); } const t = table(side), top = $('sheet').hidden ? 0 : $('sheet').scrollTop;
    const cells = x => KEYS.map(k => `<td class="k-${k}">${x[k] ?? (k === 'cl' || k === 'rl' ? '–' : 0)}</td>`).join(''), more = x => `Life gained ${x.lg || 0}, life lost by your own cards ${x.ll || 0}, damage prevented ${x.pv || 0}`.replace('your', side ? 'their' : 'your');
    const line = r => `<tr class="tn${r.off ? ' off' : ''}${wide === r.n ? ' open' : ''}" data-do="turn" data-n="${r.n}"><th scope="row"><button aria-expanded="${wide === r.n}" aria-label="Turn ${r.n}, show each player's turn">${r.n}</button></th>${cells(r.x)}</tr>` + (wide !== r.n ? '' : r.l.map(h => `<tr class="hd"><td colspan="12">${h.own ? (side ? "On the opponent's own turn" : 'On your own turn') : side ? 'On your turn' : "On your opponent's turn"}</td></tr><tr class="hf"><th></th>${cells({ ...h.x, v: worth(h.x) })}</tr><tr class="sn"><td colspan="12">${snapshot(h.t)}</td></tr>`).join('') + `<tr class="hd"><td colspan="12">${more(r.x)}</td></tr>`);
    const sw = (k, v, a) => `<button class="sw" role="switch" aria-checked="${v}" data-do="${k}"><span>${a}</span><i></i></button>`, late = t.rows.length && t.rows[0].n > 0;
    sheet(`${XBTN}<div class="box stt"><h3>Duel stats</h3><div class="row who2">${[0, 1].map(i => `<button aria-pressed="${side === i}" data-do="side${i}">${i ? 'Opponent' : 'You'}<small>${esc(C(S.p[i].hero).name)}</small></button>`).join('')}</div>
      <div class="avg"><b>${t.avg == null ? '–' : t.avg.toFixed(1)}</b><span>Overall value<small>${t.n ? `${t.sum.v} value over ${t.n} turn${t.n === 1 ? '' : 's'}` : 'No turns left to count'}</small></span></div>
      <div class="tm">${[0, 1].map(i => `<span${side === i ? ' class="on"' : ''}><b>${mmss(used(i))}</b><small>${i ? 'Opponent' : 'You'}, ${mmss(used(i) / Math.max(1, Object.keys(clk).length))} a turn</small></span>`).join('')}</div>
      <table><thead><tr><th rowspan="2" class="up"><span>Turn</span></th>${COLS.map(([n, l]) => `<th colspan="${l.length}" class="g${n === 'Value' ? ' k-v' : ''}">${n}</th>`).join('')}</tr><tr>${COLS.map(([, l]) => l.map(([k, n]) => `<th class="up k-${k}" scope="col"><span>${n}</span></th>`).join('')).join('')}</tr></thead><tbody>${t.rows.map(line).join('')}</tbody><tfoot><tr><th scope="row">All</th>${cells(t.sum)}</tr></tfoot></table>
      ${late ? '<p class="fine">This duel began before stats were kept, so its first turns are missing.</p>' : ''}${sw('skip0', skip0, 'Leave out turn 0')}${sw('skipZ', skipZ, 'Leave out the last turn')}
      <p class="fine">Time runs while a player has priority or is playing a card, and stops while the duel is paused. Tap a turn for a snapshot of it, and tap a card there to read it. Value is damage threatened + damage blocked + life gained - life lost by your own cards + damage prevented. ${more(t.sum)}.</p></div>`); $('sheet').scrollTop = top;
  }

  function result() { const w = S.over === ME; save(); sheet(`<div class="box"><h3>${w ? 'You broke the chain' : 'You were beaten'}</h3><p>${w ? `${esc(C(S.p[1].hero).name)} fell on turn ${S.turn}, with you on ${S.p[ME].life} life.` : `${esc(C(S.p[1].hero).name)} finished it on turn ${S.turn} with ${S.p[1].life} life left.`} Difficulty: ${AI.LEVELS[level].name}.</p><button class="go" data-do="again">Play again</button><button data-do="stats">Duel stats</button>${past.length ? '<button data-do="undo">Take back my last move</button>' : ''}<button data-do="leave">Back to menu</button></div>`); }
  let readAt = null; // reading a card from a snapshot: where the stats were scrolled to
  const leaveSheet = () => { if (optAt !== null && S && sorting() && arr) { const at = optAt; optSheet(); $('sheet').scrollTop = at; return; } if (readAt !== null && S) { const at = readAt; readAt = null; openStats(); $('sheet').scrollTop = at; return; } if (S && S.over !== null && $('sheetin').querySelector('.stt')) return result(); shut(); }; // stats opened from the result go back to it
  $('sheet').addEventListener('click', e => {
    const own = e.target.closest('[data-own]'); if (own) { if (!e.detail) peek(+own.dataset.own); return; } // a tap leaves it face down, the Enter key opens it
    const b = e.target.closest('[data-do]'); if (!b) {
      // A press beside what is showing closes it. Forms only close from the very edge, so nothing typed is lost by a near miss.
      const read = $('sheetin').querySelector('[data-read], .stt'), form = $('sheetin').querySelector('.ed, .edtop, input, textarea, select'), out = e.target === $('sheet') || (!form && !e.target.closest('.card, .box'));
      if (out && (read || !S || S.over === null)) leaveSheet(); return;
    }
    const k = b.dataset.do; if (k === 'shop') return;
    if (k === 'peek') { const at = b.closest('.stt') ? $('sheet').scrollTop : null, u = +b.dataset.u; peek(u); readAt = at; return; } if (k === 'zone') return openPile(viewing.i, viewing.k);
    if (k.startsWith('win-')) { const w = k.slice(4), at = $('sheet').scrollTop; off = off.includes(w) ? off.filter(x => x !== w) : off.concat(w); winsOpen = true; savePrefs(); options(); $('sheet').scrollTop = at; $('sheetin').querySelector(`[data-do="${k}"]`).focus({ preventScroll: true }); return; }
    if (k === 'hold' || k === 'mute') { const d = $('sheetin').querySelector('.wins'); if (d) winsOpen = d.open; if (k === 'hold') hold = !hold; else muted = !muted; savePrefs(); return options(); }
    if (k === 'stats') { side = 0; wide = lastTurn(); return openStats(); } if (k === 'turn') { const n = +b.dataset.n; wide = wide === n ? null : n; return openStats(); } if (/^side\d$/.test(k)) { side = +k[4]; return openStats(); }
    if (k === 'skip0' || k === 'skipZ') { if (k === 'skip0') skip0 = !skip0; else skipZ = !skipZ; savePrefs(); return openStats(); }
    if (k === 'shut') return leaveSheet(); if (/^opt(sel|go)$/.test(k)) return optDo(k, +b.dataset.u); shut();
    if (/^offer\d+$/.test(k)) { const x = offers[+k.slice(5)]; return tryGear(x.i, x); } if (k === 'castno') { if (ready() && S.pend && S.pend.k === 'cast') go({ t: 'cast', no: 1 }); return; } if (/^castu\d+$/.test(k)) { if (ready() && S.pend && S.pend.k === 'cast') go({ t: 'cast', u: +k.slice(5) }); return; }
    if (k === 'toss') tryToss(+b.dataset.u); else if (k === 'tkn') tryTok(b.dataset.k); else if (/^sv(no|\d+)$/.test(k)) useVoid(k); else if (/^ab\d+$/.test(k)) ward(+k.slice(2)); else if (/^wear\d+$/.test(k)) { if (ready() && S.pend && S.pend.k === 'wear') go({ t: 'wear', i: +k.slice(4) }); } else if (/^aim\d+$/.test(k)) { if (ready() && S.pend && S.pend.k === 'aim') go({ t: 'aim', i: +k.slice(3) }); } else if (k === 'gear') tryGear(+b.dataset.g); else if (k === 'take') { if (ready() && S.pend && S.pend.k === 'take') go({ t: 'take', u: +b.dataset.u }); } else if (k.startsWith('to-')) { if (ready() && S.pend && S.pend.k === 'tok') go({ t: 'tok', to: k.slice(3) }); } else if (/^pick\d$/.test(k)) { if (ready() && S.pend && S.pend.k === 'choose') go({ t: 'choose', i: +k[4] }); } else if (/^opt\d$/.test(k)) { if (ready() && S.pend && S.pend.us) go({ t: 'opt', bot: +k[3] }); } else if (k === 'drop') dropCard(+b.dataset.u); else if (k === 'again') start(); else if (k === 'undo') undo(); else if (k === 'leave') { save(); token++; S = null; $('chain').innerHTML = ''; $('hand').innerHTML = ''; show('menu'); menu(); if (S3()) S3().focus(0); }
  });
  $('table').addEventListener('click', e => {
    const b = e.target.closest('button'), id = b && b.id;
    if (b && b.dataset.hart === '0' && heroOffer()) { const late = held && (held === 1 || performance.now() - held < 350); held = 0; return late ? undefined : toll(); } if (b && b.dataset.hart) return heroCard(+b.dataset.hart); if (id === 'more') return options(); if (id === 'stats') { side = 0; wide = lastTurn(); return openStats(); } if (b && b.dataset.pile) { const late = held && (held === 1 || performance.now() - held < 350); held = 0; if (late) return; } if (b && b.dataset.pile) return openPile(+b.dataset.of, b.dataset.pile); if (id === 'again') return result();
    if (b && b.dataset.p === '1') return zoom(C(S.p[1].eq[+b.dataset.g].u), null, worn(S.p[1].eq[+b.dataset.g]));
    const see = e.target.closest('[data-see]'); if (see) return zoom(C(+see.dataset.see), null, '<p class="arsl"><b>Face up in your opponent\'s arsenal.</b></p>');
    const back = e.target.closest('[data-back]'); if (back && sel) { const u = +back.dataset.back; return sel.us.includes(u) ? block(u) : blockGear(S.p[ME].eq.findIndex(x => x.u === u)); }
    const fd = e.target.closest('[data-fold]'); if (fd) { opened = opened === fd.dataset.fold ? null : fd.dataset.fold; stick = !opened; return chain(); }
    const z = e.target.closest('[data-z]'); if (z) return chainCard(z);
    if (b && b.dataset.tk) { const k = b.dataset.tk; if (b.classList.contains('tkn')) return showToken(b.closest('#me') ? ME : 1 - ME, k); const md = /^mod\d/.test(k) && S.p[b.closest('#me') ? ME : 1 - ME].mods[+k.slice(3)]; if (k === 'amp') { const i = b.closest('#me') ? ME : 1 - ME, l = S.p[i].amp || []; return sheet(`<div class="box"><h3>Amp ${E.amps(S, i)}</h3><p>The next time ${i === ME ? 'you' : 'your opponent'} would deal arcane damage this turn, it is ${E.amps(S, i)} higher. The first arcane damage uses it up, whatever deals it. From ${esc([...new Set(l.map(nameOf))].join(', '))}.</p><button data-do="shut">Close</button></div>`); } if (/^inf\d/.test(k)) { const i = b.closest('#me') ? ME : 1 - ME, m = S.p[i].infuse[+k.slice(3)], l = S.p[i].infuse.filter(x => JSON.stringify(x.cards || null) === JSON.stringify(m.cards || null)), n = l.reduce((a, x) => a + x.n, 0); return sheet(`<div class="box"><h3>Next arcane card +${n}</h3><p>${rich(`The next ${G.Rules.noun(m.cards, 'card')} ${i === ME ? 'you play' : 'your opponent plays'} this turn with an arcane damage effect deals ${n} more with each arcane damage on it.`)} Damage a hero deals by being tapped for the card is not raised. A card already played misses it, and abilities do not use it up. From ${esc([...new Set(l.map(nameOf))].join(', '))}.</p><button data-do="shut">Close</button></div>`); } if (k === 'flat') { const p = S.p[b.closest('#me') ? ME : 1 - ME]; return sheet(`<div class="box"><h3>Attacks can't gain power</h3><p>${p.flat ? 'This lasts for the action phase of this turn' : 'This is for the whole action phase of the coming turn'}. Attacks keep their printed power and can still lose power. From ${esc(nameOf(p.flat || p.flatx))}.</p><button data-do="shut">Close</button></div>`); } if (/^bar\d/.test(k)) { const i = b.closest('#me') ? ME : 1 - ME, x = S.p[i].bars[+k.slice(3)]; return sheet(`<div class="box"><h3>Can't play certain cards</h3><p>${rich(`${i === ME ? 'You' : 'Your opponent'} can't play ${barSay(x.cards)} until the end of ${!x.left ? 'this' : `${i === ME ? 'your' : 'their'} ${x.left > 1 || S.tp !== i ? 'next' : 'current'}`} turn. Those cards can still be pitched, and they can still block. From ${nameOf(x)}.`)}</p><button data-do="shut">Close</button></div>`); } if (k === 'notok') { const i = b.closest('#me') ? ME : 1 - ME, p = S.p[i]; return sheet(`<div class="box"><h3>No new tokens</h3><p>${i === ME ? 'You' : 'Your opponent'} can't create tokens ${p.notok ? 'this turn' : `during ${i === ME ? 'your' : 'their'} next turn`}. Tokens already in the arena stay. From ${esc(nameOf(p.notok || p.notokx))}.</p><button data-do="shut">Close</button></div>`); } if (k === 'mute') { const i = b.closest('#me') ? ME : 1 - ME; return sheet(`<div class="box"><h3>Hero abilities off</h3><p>${esc(C(S.p[i].hero).name)} has no hero card abilities until the end of ${i === ME ? 'your' : 'their'} ${S.p[i].mute > 1 || S.tp !== i ? 'next' : 'current'} turn. Equipment still works.</p><button data-do="shut">Close</button></div>`); } return sheet(`<div class="box"><h3>Waiting effect</h3><p>${rich(md ? about(md) : '')}</p><button data-do="shut">Close</button></div>`); }
    if (id === 'undo') return undo();
    if (!ready()) return;
    if (id && id.startsWith('to-')) return go({ t: 'tok', to: id.slice(3) });
    if (id === 'cast') return castOne(); if (id === 'castno') return go({ t: 'cast', no: 1 }); if (id === 'look') return look(); if (/^opt\d$/.test(id)) return go({ t: 'opt', bot: +id[3] });
    if (id === 'pass') go({ t: 'pass' }); else if (id === 'skip') go({ t: 'ars', u: null }); else if (id === 'block') go({ t: 'def', us: sel.us, eq: sel.eq }); else if (id === 'cancel') { pay = null; render(); }
    else if (id === 'auto') { const c = AI.pays(S, ME, pay.cost, pay.u, 1, pay.disc)[0]; if (c) go(paid(c), { placed: 1 }); }
    else if (id === 'toll') toll(); else if (id === 'tollno') go({ t: 'pay', no: 1 }); else if (id === 'take') takeFrom(); else if (id === 'choose') chooseOne(); else if (id === 'wear') wearOne(); else if (id === 'aim') aimOne(); else if (id === 'svs') voidSheet(); else if (/^sv(no|\d+)$/.test(id)) useVoid(id); else if (id === 'abs') barrier(); else if (/^ab\d+$/.test(id)) ward(+id.slice(2));
  });
  $('start').onclick = start; $('resume').onclick = () => { const p = saved(); if (p) restore(p); }; $('toshop').onclick = () => { show('shop'); Shop.open(); };
  addEventListener('resize', () => S && render());
  function reload() { if ($('menu').hidden) return; try { const p = JSON.parse(localStorage.getItem('cf-prefs') || '{}'); if (Array.isArray(p.picks)) picks = p.picks; } catch { } menu(); }
  const swap = (a, b) => { if (picks[0] === a) picks[0] = b; else if (picks[1] === a) picks[1] = b; savePrefs(); };
  const pick = k => { picks[0] = k; savePrefs(); };
  G.UI = { effect, fireball, choir, redraw: () => { if (S && !$('table').hidden) render(); }, oof, flick, pick, picture, undo, past: () => past, menu, swap, chainBreak, shieldBlock, slash, gameOver, reload, show, sheet, shut, zoom, facts, state: now, busy: () => busy, sel: () => sel };
  menu(); show('menu');
  // On claude.ai a new version reloads the page; carry the duel across.
  const hot = G.claude && G.claude.hot; if (hot) { if (hot.snapshot) hot.snapshot(() => ({ game: pack() })); const back = d => { if (d && d.game && d.game.S.defs.every(x => DB[x])) restore(d.game); }; hot.ready ? hot.ready(back) : back(hot.data); }
})(globalThis);
