// Saved decks and art. On claude.ai they go to this page's private database and file store;
// opened anywhere else they stay in this browser (IndexedDB).
(function (G) {
  let db = null, assets = null, idb = null;
  const urls = {}; // art key -> image url
  const local = () => idb || (idb = new Promise((ok, no) => { const r = indexedDB.open('chainfall', 1); r.onupgradeneeded = () => { r.result.createObjectStore('decks'); r.result.createObjectStore('art'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const tx = (s, m, f) => local().then(d => new Promise((ok, no) => { const q = f(d.transaction(s, m).objectStore(s)); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }));
  const all = s => local().then(d => new Promise((ok, no) => { const o = {}, q = d.transaction(s).objectStore(s).openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return ok(o); o[c.key] = c.value; c.continue(); }; q.onerror = () => no(q.error); }));
  let ready = null; const load = () => ready || (ready = read());
  async function read() {
    if (G.claude && G.claude.use) { [db, assets] = await Promise.all([G.claude.use('db'), G.claude.use('assets')]); }
    const decks = [];
    if (db) {
      const [d, a] = await Promise.all([db.collection('decks').get(), db.collection('art').get()]);
      d.docs.forEach(x => decks.push(x.data())); a.docs.forEach(x => { const v = x.data(); if (/^[\w.-]+$/.test(v.asset || '')) urls[x.id] = '/_blob/' + v.asset; });
    } else {
      Object.values(await all('decks')).forEach(x => decks.push(x));
      for (const [k, b] of Object.entries(await all('art'))) urls[k] = URL.createObjectURL(b);
    }
    return { decks: JSON.parse(JSON.stringify(decks)), where: db ? 'account' : 'browser' };
  }
  const saveDeck = async d => (await load(), db ? db.doc('decks/' + d.id).set(d) : tx('decks', 'readwrite', s => s.put(d, d.id)));
  const dropDeck = async id => (await load(), db ? db.doc('decks/' + id).delete() : tx('decks', 'readwrite', s => s.delete(id)));
  async function shrink(file, max) { // 560px wide is plenty for a zoomed card on a phone
    const u = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = u; await im.decode();
      const k = Math.min(1, max / im.naturalWidth, Math.max(max, 1600) / im.naturalHeight), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('That image could not be read')), 'image/jpeg', .86));
    } finally { URL.revokeObjectURL(u); }
  }
  async function saveArt(key, file, max = 560) {
    await load(); await keep(key, await shrink(file, max));
  }
  // A font file goes up as it is; its first bytes say which kind it is, because phones often leave the type out.
  const FONTS = { '0,1,0,0': 'ttf', '116,114,117,101': 'ttf', '79,84,84,79': 'otf', '119,79,70,70': 'woff', '119,79,70,50': 'woff2' };
  async function saveFont(key, file) {
    if (file.size > 12e6) throw Error('That file is too big for a font.');
    const buf = await file.arrayBuffer(), sig = [...new Uint8Array(buf, 0, Math.min(4, buf.byteLength))].join(), kind = FONTS[sig];
    if (sig.startsWith('80,75')) throw Error('That is a zip file. Open it first, then choose the .otf or .ttf file inside.');
    if (!kind) throw Error('Choose a font file that ends in .otf, .ttf, .woff or .woff2.');
    await new FontFace('Kodachi Test', buf.slice(0)).load().catch(() => { throw Error('That font file could not be read.'); });
    await load(); await keep(key, new Blob([buf], { type: 'font/' + kind }));
  }
  async function keep(key, b) {
    if (db) { if (!assets) throw Error('Uploads are not available here'); const r = await assets.upload(b); await db.doc('art/' + key).set({ asset: r.id }); urls[key] = r.url; }
    else { await tx('art', 'readwrite', s => s.put(b, key)); urls[key] = URL.createObjectURL(b); }
  }
  async function copyArt(url, key) { // a renamed card keeps its picture
    await load(); if (db) await db.doc('art/' + key).set({ asset: url.split('/').pop() }); else { const old = Object.keys(urls).find(k => urls[k] === url), b = await tx('art', 'readonly', s => s.get(old)); await tx('art', 'readwrite', s => s.put(b, key)); }
    urls[key] = url;
  }
  async function dropArt(key) { const u = urls[key]; delete urls[key]; if (db) { await db.doc('art/' + key).delete(); if (assets && u && !Object.values(urls).includes(u)) await assets.delete(u.split('/').pop()).catch(() => {}); } else await tx('art', 'readwrite', s => s.delete(key)); }
  const artFor = c => { if (c.art) return c.art; const s = G.Cards.slug(c.name); return urls[s + '-' + c.pitch] || urls[s] || null; };
  G.Store = { load, saveDeck, dropDeck, saveArt, saveFont, copyArt, dropArt, artFor, urls };
})(globalThis);
