# Kodachi

An original one-on-one card battler for phones and computers, played against a computer opponent. It is a plain web page with nothing to build or install.

## Put it online with GitHub Pages

1. On github.com, choose **New repository**. Name it `kodachi`, set it to **Public**, and create it.
2. Unzip this download on a computer. On the repository page choose **Add file > Upload files**, then drag in everything that is *inside* the `kodachi` folder, including all the folders. `index.html` must sit at the top level.
3. Choose **Commit changes**.
4. Open **Settings > Pages**. Under **Branch** pick `main` and `/ (root)`, then **Save**.
5. After a minute or two the same page shows your link, such as `https://YOUR-NAME.github.io/kodachi/`. Send that to your friends.

Opening `index.html` by double-clicking it does not work, because browsers block parts of a page opened that way.

## Card pictures

The game ships without card pictures. Every card is drawn as a text card from its data. To use your own pictures, press the gear on the start screen, or **Pause > Card images** in a duel:

| Mode | Where a picture comes from |
| --- | --- |
| Placeholder | Nowhere: text cards only. This is the default. |
| Local | `cards/<card id>.<extension>`, beside the game. |
| Remote | `<base URL>/<card id>.<extension>`. The address has to start with `https://`. |

- The choice is kept in that browser, under `tcg_asset_config`. The default for everyone is in `config/assets.config.json`.
- A card with an `imageUrl` in `cards.json` uses that address in Local and Remote mode.
- If a picture is missing or does not load, the card falls back to its text card.
- For a card in a player's own deck, the file name is the card's name and pitch, such as `my-card-1`, so one file serves every deck. A picture added to a card in the workshop comes before all of these.
- Only use pictures you made or have permission to use.

## Files

- `cards.json`: every built-in card and token, with its stats, rules and an empty `imageUrl`.
- `decks.json`: the two built-in decks, by card id.
- `utils/resolveCardImage.js`: decides where a picture comes from.
- `js/face.js`: draws the cards. `js/assets.js`: the settings window. `js/boot.js`: loads the data and starts the game.

## Good to know

- Decks, cards, pictures and settings made in the workshop are kept in each player's own browser. Nobody else sees them, and clearing the browser's data removes them.
- An internet connection is needed: the 3D library (three.js) and the fonts load from jsDelivr and Google Fonts.
- See `CREDITS.md` for the sounds. Keep that file with the game.
