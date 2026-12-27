// @ts-check
// Decides where a card's picture comes from. The game ships without any: players bring their own.
// The settings saved in this browser win over config/assets.config.json.

/**
 * @typedef {'placeholder' | 'local' | 'remote'} AssetMode
 * @typedef {{ mode: AssetMode, baseUrl: string, extension: string }} AssetConfig
 * @typedef {{ id: string, imageUrl?: string }} CardImageSource
 */
(function (/** @type {any} */ G) {
  const KEY = 'tcg_asset_config', MODES = ['placeholder', 'local', 'remote'];
  /** @type {AssetConfig} */
  const DEFAULTS = { mode: 'placeholder', baseUrl: '', extension: 'webp' };

  /** Fills in whatever is missing or makes no sense. @param {any} c @param {AssetConfig} base @returns {AssetConfig} */
  function clean(c, base) {
    const o = c && typeof c === 'object' ? c : {}, ext = String(o.extension ?? base.extension).trim().replace(/^\.+/, '').toLowerCase();
    return { mode: MODES.includes(o.mode) ? o.mode : base.mode, baseUrl: typeof o.baseUrl === 'string' ? o.baseUrl.trim() : base.baseUrl, extension: /^[a-z0-9]{2,5}$/.test(ext) ? ext : base.extension };
  }

  /** @returns {AssetConfig} */
  function getAssetConfig() {
    const shipped = clean(G.ASSET_CONFIG, DEFAULTS);
    try { const saved = localStorage.getItem(KEY); return saved ? clean(JSON.parse(saved), shipped) : shipped; } catch { return shipped; }
  }

  /** @param {AssetConfig} config */
  function saveAssetConfig(config) { localStorage.setItem(KEY, JSON.stringify(clean(config, DEFAULTS))); }

  /**
   * The address of a card's picture, or null when the text card should be shown.
   * @param {CardImageSource} card
   * @param {AssetConfig} [config]
   * @returns {string | null}
   */
  function resolveCardImage(card, config = getAssetConfig()) {
    if (config.mode === 'placeholder') return null;
    if (card.imageUrl) return card.imageUrl;
    const file = `${encodeURIComponent(card.id)}.${config.extension}`;
    if (config.mode === 'local') return `./cards/${file}`;
    const cleanBaseUrl = config.baseUrl.replace(/\/+$/, '');
    return cleanBaseUrl ? `${cleanBaseUrl}/${file}` : null;
  }

  G.Assets = { getAssetConfig, saveAssetConfig, resolveCardImage };
})(globalThis);
