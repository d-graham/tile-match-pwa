# Tile Match

A small 4×6 tile-matching game (12 pairs) built as an installable web app (PWA).
It is plain HTML, CSS, and JavaScript — no build step, no npm.

Decks live in `decks/`. Each deck is a folder with a `deck.json`, an `images/` folder, and a `sounds/` folder. Two starter decks are included: **Animals** and **Space**.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page shell: header (Decks, Moves, Matches, Sound, New Game), board, deck picker, win screen. |
| `styles.css` | Layout and look. Keeps the 4×6 board as square tiles that fit one phone screen. |
| `app.js` | Game logic, deck loading, deck picker, sounds. Settings you can tweak are at the top. |
| `manifest.json` | App name, icons, and full-screen (`standalone`) display for install. |
| `sw.js` | Service worker. Network-first, with cache fallback so played decks work offline. |
| `icon-192.png`, `icon-512.png` | Home-screen icons. |
| `decks/index.json` | List of deck folder names the game loads. |
| `decks/<id>/` | One deck: `deck.json` plus images and sounds. |
| `HOW_TO_ADD_A_DECK.md` | How to drop in a new deck. |

## Put it on GitHub Pages

1. Create a new **public** GitHub repo and push this folder's contents to the root of `main`.
2. On GitHub: **Settings → Pages → Build and deployment**. Source: **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
3. After about a minute the Pages screen shows the live URL, like `https://<username>.github.io/<repo>/`.

All paths in the app are relative, so it works from that project subpath.

## Install on the Pixel (Brave)

1. Open the live URL in Brave.
2. Tap the three-dot menu → **Add to Home screen** → **Install**.
3. Open it from the home screen. It launches full-screen.

To check offline: play a deck once while online, turn on Airplane Mode, and open the app from the home screen.

## Update loop

Edit files, commit, `git push`. Reload the app on the phone while online and the new version appears.

## Try it on a computer

Opening `index.html` directly as a file will not load decks, because browsers block `fetch` from `file://`. Serve the folder instead:

```bash
cd tile-match-pwa
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.
