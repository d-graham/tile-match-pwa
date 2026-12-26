# How to add a deck

A deck is just a folder. Three steps.

## 1. Make a folder under `decks/`

Use a short folder name with no spaces, for example `decks/dinosaurs/`.

Inside it, add:

```
decks/dinosaurs/
  deck.json
  images/
    trex.png
    stegosaurus.png
    ...
  sounds/
    trex.mp3
    stegosaurus.mp3
    ...
```

Images can be `.png`, `.jpg`, `.svg`, or `.webp`. Square pictures look best.
Sounds can be `.mp3`, `.wav`, or `.ogg`. Sounds are optional.

## 2. Write `deck.json`

Copy an existing one, such as `decks/animals/deck.json`, and change the names and files.

```json
{
  "name": "Dinosaurs",
  "accentColor": "#22c55e",
  "cardBackColor": "#166534",
  "cardBackSymbol": "🦕",
  "coverImage": "images/trex.png",
  "cards": [
    { "id": "trex", "name": "T-Rex", "image": "images/trex.png", "sound": "sounds/trex.mp3" },
    { "id": "stego", "name": "Stegosaurus", "image": "images/stegosaurus.png", "sound": "sounds/stegosaurus.mp3" }
  ]
}
```

- `name` — shown in the deck picker.
- `accentColor` — buttons and match glow.
- `cardBackColor` — back of the tiles.
- `cardBackSymbol` — emoji or short text on the back. Optional: set `"cardBackImage": "images/back.png"` to use a picture instead.
- `coverImage` — thumbnail in the deck picker. Optional: if omitted, the first card's image is used.
- `winSound` — optional celebration sound, e.g. `"winSound": "sounds/win.mp3"`. If omitted, a built-in fanfare plays.
- `cards` — each card needs an `image`. `sound` is optional; if it is missing or fails to load, a gentle chime plays.

Paths inside `deck.json` are relative to that deck's folder.

A game uses 12 pairs. If the deck has more than 12 cards, each new game picks 12 at random. If it has fewer than 12, cards repeat so the board still fills.

## 3. List the folder in `decks/index.json`

Add the folder name:

```json
["animals", "space", "dinosaurs"]
```

Then commit and `git push`. Reload the app on the phone and open **Decks**.
