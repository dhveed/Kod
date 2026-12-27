// The card image settings: where pictures come from, changed while the game runs and kept in this browser.
(function (G) {
  const { getAssetConfig, saveAssetConfig, resolveCardImage } = G.Assets, { esc, card } = G.Face, $ = id => document.getElementById(id);
  const MODES = { placeholder: ['Placeholder', 'Text cards only. No pictures are loaded.'], local: ['Local', 'Pictures in the cards folder beside the game.'], remote: ['Remote', 'Pictures from a web address you enter.'] };
  let draft = getAssetConfig(), timer = 0;
  const sample = () => G.Cards.DB[G.Cards.DECKS.isolde.main[0]];
  // Only addresses a page can load pictures from. A page on https cannot load them from http, except from this device.
  const problem = c => { if (c.mode !== 'remote') return ''; if (!c.baseUrl) return 'Enter the web address your pictures are under.'; let u; try { u = new URL(c.baseUrl); } catch { return 'That is not a full web address. It should start with https://.'; } return u.protocol === 'https:' || (u.protocol === 'http:' && (location.protocol === 'http:' || /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) ? u.search || u.hash ? 'Leave out everything from ? or # on.' : '' : 'The address has to start with https://.'; };
  const read = () => { draft = { mode: document.querySelector('#as-form [name=mode]:checked').value, baseUrl: $('as-url').value.trim(), extension: $('as-ext').value.trim().replace(/^\.+/, '').toLowerCase() || 'webp' }; return draft; };
  function open() {
    draft = getAssetConfig();
    G.UI.sheet(`<form class="box" id="as-form"><h3>Card images</h3><p>The game comes without card pictures. Use your own, or play with text cards.</p>
      <fieldset class="asm"><legend>Where pictures come from</legend>${Object.entries(MODES).map(([k, [n, s]]) => `<label><input type="radio" name="mode" value="${k}"${draft.mode === k ? ' checked' : ''}><span>${n}<small>${s}</small></span></label>`).join('')}</fieldset>
      <div class="f"><label class="w" id="as-urlrow">Base URL<input id="as-url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://example.com/my-cards" value="${esc(draft.baseUrl)}"></label><label class="w" id="as-extrow">File extension<input id="as-ext" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="6" value="${esc(draft.extension)}"></label></div>
      <div class="asp"><div id="as-card"></div><p id="as-note" role="status"></p></div>
      <div class="btn"><button type="button" data-do="shut">Cancel</button><button class="go">Save</button></div></form>`);
    preview();
  }
  // Tries one card with what is entered, so a wrong address shows before it is saved.
  function preview() {
    const c = read(), bad = problem(c), s = sample(), src = bad ? null : resolveCardImage({ id: G.Face.imageId(s), imageUrl: s.imageUrl }, c), note = t => { if ($('as-note')) $('as-note').textContent = t; };
    $('as-urlrow').hidden = c.mode !== 'remote'; $('as-extrow').hidden = c.mode === 'placeholder'; $('as-card').innerHTML = card(s, 'style="--w:112px"', src);
    if (bad) return note(bad); if (!src) return note('This is how a card looks without a picture.');
    note(`Looking for ${src}`); const im = $('as-card').querySelector('img.pic'); if (!im) return note(`No picture at ${src}, so the text card is shown.`);
    im.loading = 'eager'; im.addEventListener('load', () => note(`Found ${src}`)); im.addEventListener('error', () => note(`No picture at ${src}, so the text card is shown.`));
  }
  document.addEventListener('input', e => { if (!e.target.closest || !e.target.closest('#as-form')) return; G.Face.forget(); clearTimeout(timer); timer = setTimeout(() => { if ($('as-form')) preview(); }, e.target.name === 'mode' ? 0 : 500); });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'as-form') return; e.preventDefault(); const c = read(), bad = problem(c); if (bad) { preview(); return; }
    try { saveAssetConfig(c); } catch { $('as-note').textContent = 'This browser would not save the setting. Private browsing can cause that.'; return; }
    G.Face.forget(); G.UI.shut(); G.UI.reload(); G.UI.redraw(); if (!$('shop').hidden) G.Shop.open();
  });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-assets]')) open(); });
  G.AssetSettings = { open };
})(globalThis);
