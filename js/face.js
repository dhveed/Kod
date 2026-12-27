// Card faces: the player's own picture when there is one, and otherwise a text card made from the card's data.
(function (G) {
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  // Codes in card text that are drawn as symbols. Each one is img/<code>.png.
  const SYM = { r: 'resource', d: 'defense', p: 'power', l: 'life', t: 'tap' }, swap = (s, f) => esc(s).replace(/\{([rdplt])\}/gi, (_, k) => f(k.toLowerCase()));
  const rich = s => swap(s, k => `<img class="ri" src="img/${k}.png" alt="${SYM[k]}" draggable="false">`).replace(/([+-]?\d*)(<img class="ri"[^>]*>)([.,:;)]*)/g, (m, a, i, z) => a || z ? `<span class="nb">${m}</span>` : m), plain = s => swap(s, k => SYM[k]);
  const IC = { glass: '<path d="M5 2h14v3c0 4-3 5.5-5 7 2 1.5 5 3 5 7v3H5v-3c0-4 3-5.5 5-7-2-1.5-5-3-5-7z"/>',
    blade: '<image href="img/p.png" width="24" height="24"/>', shield: '<image href="img/d.png" width="24" height="24"/>',
    deck: '<path d="M7 2h11a2 2 0 0 1 2 2v13h-2V4H7zM4 6h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/>', drop: '<path d="M12 2c4 5 7 9 7 13a7 7 0 0 1-14 0c0-4 3-8 7-13z"/>',
    bolt: '<path d="M13 1 4 14h7l-1 9 9-13h-7z"/>', grave: '<path d="M6 22V9a6 6 0 0 1 12 0v13zM3 20h18v2H3z"/>', hand: '<path d="m4 7 7-3 6 14-7 3zM14 4l6 1-2 11z"/>'
  };
  IC.tap = '<image href="img/t.png" width="24" height="24"/>'; IC.ban = '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3a7 7 0 0 1 4 1.300L6.300 16A7 7 0 0 1 12 5zm0 14a7 7 0 0 1-4-1.300L17.700 8A7 7 0 0 1 12 19z"/>'; IC.token = '<path d="M12 2 22 12 12 22 2 12z"/>';
  const I = n => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${IC[n]}</svg>`;
  // Pictures shaped like a whole card get a class, so small boxes can show the art window instead of the text below it.
  const scan = {}, isScan = im => { const r = im.naturalWidth / im.naturalHeight; return r > .66 && r < .77; };
  // The text card is always there underneath, and a picture that has loaded covers it. When one can't be loaded it is taken away, and
  // that address is not tried again until the settings change or the page is opened again.
  const found = new Set(), missing = new Set(), mine = e => e.target.classList && e.target.classList.contains('pic') && e.target.tagName === 'IMG' && e.target;
  const forget = () => { found.clear(); missing.clear(); };
  document.addEventListener('load', e => { const t = mine(e); if (!t) return; const k = t.getAttribute('src'); found.add(k); t.classList.add('ok'); scan[k] = isScan(t); t.classList.toggle('scan', scan[k]); }, true);
  document.addEventListener('error', e => { const t = mine(e); if (!t) return; const k = t.getAttribute('src'); found.delete(k); if (!k.startsWith('blob:')) missing.add(k); t.remove(); }, true);
  // A picture's file name is the card's id. A card in a player's own deck has the deck in front of its id, which is left out, so one file serves every deck.
  const imageId = c => c.id.replace(/^(?!token--).*?--/, '');
  // A picture the player added to this very card in the workshop comes first, then what the settings say.
  const source = c => G.Store.artFor(c) || G.Assets.resolveCardImage({ id: imageId(c), imageUrl: c.imageUrl });
  const hasImage = c => { const u = source(c); return !!u && !missing.has(u); };
  const initials = n => n.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const blank = c => `<div class="ph p${c.pitch || 0}" aria-hidden="true"><div class="phm">${esc(initials(c.name))}</div><div class="phn">${rich(c.name)}</div><div class="pht">${typeText(c)}</div><div class="phx">${rich(c.text) || ''}</div></div>`;
  function pic(c, u = source(c)) {
    return blank(c) + (u && !missing.has(u) ? `<img class="pic${found.has(u) ? ' ok' : ''}${scan[u] ? ' scan' : ''}" src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" draggable="false">` : '');
  }
  // 'action - aura', 'attack reaction / instant', 'item token'
  const typeText = c => { const s = (c.types || []).filter(k => G.Rules.SUBS.includes(k)); return c.type === 'weapon' && c.hands ? c.hands + 'H weapon' : c.type === 'token' ? [...s, 'token'].join(' ') : (c.plays || [c.type]).map(k => TYPE[k]).join(' / ') + (s.length ? ' - ' + s.join(' ') : '') + (c.token ? ' token' : ''); };
  const TYPE = { attack: 'attack action', action: 'action', attackreaction: 'attack reaction', defensereaction: 'defense reaction', instant: 'instant', block: 'block', resource: 'resource', weapon: 'weapon', offhand: 'off-hand', head: 'head', chest: 'chest', arms: 'arms', legs: 'legs', hero: 'hero', token: 'token' };
  // How cards look: art to the edges, the whole picture uncropped, or the older frame with a name strip.
  const FITS = { art: 'Art only, filling the card', whole: 'Art only, whole picture', frame: 'Framed, with name and cost' };
  let fit = 'art', crop = { z: 100, y: 50 };
  try { const f = localStorage.getItem('cf-look'); if (FITS[f]) fit = f; const c = JSON.parse(localStorage.getItem('cf-crop')); if (c && +c.z >= 100 && +c.z <= 260 && +c.y >= 0 && +c.y <= 100) crop = { z: +c.z, y: +c.y }; } catch { }
  const setFit = f => { if (!FITS[f]) return; fit = f; try { localStorage.setItem('cf-look', f); } catch { } };
  // One zoom and height for every uploaded picture, so a set of matching images is lined up in one go.
  function setCrop(c) { crop = { ...crop, ...c }; const r = document.documentElement.style; r.setProperty('--pz', crop.z / 100); r.setProperty('--py', crop.y + '%'); try { localStorage.setItem('cf-crop', JSON.stringify(crop)); } catch { } }
  setCrop({});
  // imageSrc: only to try out an address that is not in the settings yet.
  function card(c, attr = '', imageSrc) {
    const look = fit === 'frame' ? '' : ' art' + (fit === 'whole' ? ' whole' : ''), img = pic(c, imageSrc);
    const gearish = ['weapon', 'offhand', 'head', 'chest', 'arms', 'legs', 'hero', 'token'].includes(c.type);
    return `<div class="card p${c.pitch}${gearish || !c.pitch ? '' : ' lit'}${look}" ${attr} role="button" tabindex="0" aria-label="${plain(c.name)}, ${typeText(c)}${c.pitch ? ', pitches for ' + c.pitch : ''}, cost ${c.cost}${c.power ? ', power ' + c.power : ''}${c.def !== null ? ', defense ' + c.def : ''}">${img}`
      + (gearish || c.type === 'block' || c.type === 'resource' ? '' : `<div class="co">${c.cost}</div>`)
      + `<div class="nm">${rich(c.name)}</div><div class="st"><span class="${c.power || c.type === 'attack' ? 'a' : ''}">${c.power || c.type === 'attack' ? c.power + I('blade') : c.type === 'hero' ? c.life : ''}</span><span class="ty">${typeText(c)}</span><span class="d">${c.def || (c.def === 0 && !G.Rules.ARMOR.includes(c.type)) ? c.def + I('shield') : ''}</span></div></div>`;
  }
  G.Face = { typeText, FITS, setFit, getFit: () => fit, setCrop, getCrop: () => crop, card, pic, hasImage, imageId, forget, I, esc, rich, TYPE };
})(globalThis);
