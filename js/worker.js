const read = f => { const x = new XMLHttpRequest(); x.open('GET', f, false); x.send(); return JSON.parse(x.responseText); }; // waiting is fine here, off the page
self.CARD_DATA = { cards: read('../cards.json'), decks: read('../decks.json') };
importScripts('rules.js', 'legacy.js', 'cards.js', 'engine.js', 'ai.js');
onmessage = e => {
  const { id, S, level, defs } = e.data; // cards arrive with every rule already on them
  for (const k in Cards.CUSTOM) delete Cards.CUSTOM[k]; // tokens removed since the last message
  for (const d of defs) Cards.define(d);
  try { postMessage({ id, a: AI.choose(S, level) }); } catch (err) { postMessage({ id, err: String(err) }); }
};
