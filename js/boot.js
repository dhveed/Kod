// Loads the card data and the asset settings, then starts the game. Everything after this can count on them.
(async function (G) {
  const read = async f => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw Error(f + ' could not be loaded'); return r.json(); };
  try {
    const [cards, decks, assets] = await Promise.all([read('cards.json'), read('decks.json'), read('config/assets.config.json').catch(() => null)]);
    G.CARD_DATA = { cards, decks }; G.ASSET_CONFIG = assets;
    const files = ['utils/resolveCardImage.js', ...['rules', 'legacy', 'cards', 'engine', 'ai', 'store', 'face', 'alive', 'voice', 'heart', 'ui', 'setup', 'builder', 'shop', 'assets'].map(n => `js/${n}.js`)];
    await Promise.all(files.map(src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = false; s.onload = ok; s.onerror = () => no(Error(src + ' could not be loaded')); document.body.append(s); }))); // async = false: they load together and run in this order
    import(new URL('js/scene.js', document.baseURI).href).catch(() => {});
  } catch (e) {
    const p = document.createElement('p'); p.className = 'failed'; p.textContent = location.protocol === 'file:' ? 'Kodachi has to be opened from a web address, such as GitHub Pages. Opening the file directly does not work.' : `Kodachi could not start. ${e.message}. Reload the page to try again.`; document.body.append(p);
  }
})(globalThis);
