/* Tile Match — a 4x6 memory matching game with drop-in decks.
 *
 * How decks work:
 *   decks/index.json        lists the deck folder names, e.g. ["animals", "space"]
 *   decks/<id>/deck.json    one deck: name, colors, and its cards (image + optional sound)
 *
 * To add a deck, see HOW_TO_ADD_A_DECK.md. You should not need to edit this file,
 * but the settings below are safe to tweak.
 */

// ---------------------------------------------------------------------------
// Settings you can tweak
// ---------------------------------------------------------------------------
const COLS = 4;
const ROWS = 6;
const PAIRS_PER_GAME = (COLS * ROWS) / 2;   // 12 pairs = 24 tiles
const MISMATCH_DELAY_MS = 750;             // how long a wrong pair stays visible
const WIN_DELAY_MS = 700;                  // pause after the last match before the win screen

const STORAGE_DECK = "tileMatch.deck";
const STORAGE_SOUND = "tileMatch.sound";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const state = {
  deckIndex: [],      // deck ids from decks/index.json
  decks: {},          // id -> loaded deck.json (plus its id)
  deckId: null,
  deck: null,
  tiles: [],          // [{ card, matched }]
  firstPick: null,    // index of the first flipped tile this turn, or null
  lock: false,        // true while a mismatched pair is being shown
  moves: 0,
  matches: 0,
  pairsInPlay: PAIRS_PER_GAME,
  soundOn: true,
  gameToken: 0,       // bumped on every new game so stale timers do nothing
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

function readStorage(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, value); } catch (e) { /* private mode etc. */ }
}

/** Fisher-Yates shuffle (in place). */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Path to a file inside a deck folder. Relative, so GitHub Pages subpaths work. */
function deckFile(deckId, relativePath) {
  return "./decks/" + encodeURIComponent(deckId) + "/" + relativePath;
}

async function loadJSON(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error("Could not load " + url + " (" + res.status + ")");
  return res.json();
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------
let audioCtx = null;
const soundOk = new Map();   // url -> true/false once we've tried it
let currentAudio = null;     // currently playing <audio> element, so flips cut it off
let soundRequestId = 0;      // cancels stale async plays if another card is flipped

function stopCurrentSound() {
  soundRequestId++;
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch (e) {}
    currentAudio = null;
  }
}

function getAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

/** Play one synthesized tone with the Web Audio API. */
function tone(freq, start, dur, type = "sine", vol = 0.18) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t0 = ctx.currentTime + start;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Gentle fallback chime. "match" is a little brighter than a plain flip. */
function playChime(kind) {
  if (!state.soundOn) return;
  if (kind === "match") {
    tone(660, 0, 0.18, "triangle");
    tone(880, 0.09, 0.22, "triangle");
  } else {
    tone(520, 0, 0.14, "sine", 0.14);
  }
}

function playFanfare() {
  if (!state.soundOn) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.13, 0.32, "triangle", 0.2));
  tone(1318.5, 0.55, 0.5, "sine", 0.16);
}

/** Try to play an audio file, cutting off any earlier sound. Resolves true if started. */
function playFile(url) {
  stopCurrentSound();
  const reqId = soundRequestId;
  return new Promise((resolve) => {
    if (soundOk.get(url) === false) { resolve(false); return; }
    const audio = new Audio(url);
    currentAudio = audio;
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      soundOk.set(url, ok);
      resolve(ok);
    };
    audio.addEventListener("ended", () => {
      if (currentAudio === audio) currentAudio = null;
    }, { once: true });
    audio.addEventListener("error", () => {
      if (currentAudio === audio) currentAudio = null;
      done(false);
    }, { once: true });
    const p = audio.play();
    if (p && p.then) {
      p.then(() => {
        if (reqId !== soundRequestId) {
          try { audio.pause(); audio.currentTime = 0; } catch (e) {}
          done(true);
          return;
        }
        done(true);
      }).catch(() => {
        if (currentAudio === audio) currentAudio = null;
        done(false);
      });
    } else {
      done(true);
    }
  });
}

/** Card sound if the deck provides one and it loads; otherwise the chime. */
async function playCardSound(card, kind) {
  stopCurrentSound();
  if (!state.soundOn) return;
  const reqId = soundRequestId;
  if (card && card.sound && state.deckId) {
    const ok = await playFile(deckFile(state.deckId, card.sound));
    if (ok) return;
    if (reqId !== soundRequestId - 1) return; // superseded by a newer flip
  }
  playChime(kind);
}

async function playWinSound() {
  stopCurrentSound();
  if (!state.soundOn) return;
  if (state.deck && state.deck.winSound) {
    const ok = await playFile(deckFile(state.deckId, state.deck.winSound));
    if (ok) return;
  }
  playFanfare();
}

function setSound(on) {
  state.soundOn = on;
  if (!on) stopCurrentSound();
  writeStorage(STORAGE_SOUND, on ? "on" : "off");
  const btn = $("soundBtn");
  btn.textContent = on ? "🔊" : "🔇";
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.setAttribute("aria-label", on ? "Sound on" : "Sound off");
}

// ---------------------------------------------------------------------------
// Deck loading
// ---------------------------------------------------------------------------
async function loadDeckList() {
  const ids = await loadJSON("./decks/index.json");
  state.deckIndex = Array.isArray(ids) ? ids : [];
  const loaded = [];
  for (const id of state.deckIndex) {
    try {
      const deck = await loadJSON("./decks/" + encodeURIComponent(id) + "/deck.json");
      deck.id = id;
      deck.cards = Array.isArray(deck.cards) ? deck.cards.filter((c) => c && c.image) : [];
      // Give every card a stable id even if deck.json leaves it out.
      deck.cards.forEach((c, i) => { if (!c.id) c.id = "card-" + i; });
      state.decks[id] = deck;
      loaded.push(deck);
    } catch (err) {
      console.warn("Skipping deck", id, err);
    }
  }
  return loaded;
}

function applyDeckTheme(deck) {
  const root = document.documentElement.style;
  if (deck.accentColor) root.setProperty("--accent", deck.accentColor);
  if (deck.cardBackColor) root.setProperty("--card-back", deck.cardBackColor);
}

/** Cover shown in the deck picker: deck.coverImage, else the first card's image. */
function coverFor(deck) {
  if (deck.coverImage) return deckFile(deck.id, deck.coverImage);
  if (deck.cards.length) return deckFile(deck.id, deck.cards[0].image);
  return "./icon-192.png";
}

// ---------------------------------------------------------------------------
// Game setup
// ---------------------------------------------------------------------------

/**
 * Choose which cards appear this game.
 *  - 12 or more cards: pick 12 at random (bigger decks vary from game to game).
 *  - fewer than 12: repeat cards so the board still fills with 12 pairs.
 *  - fewer than 12 tiles' worth is impossible unless the deck is empty.
 */
function chooseCardsForGame(cards) {
  if (!cards.length) return [];
  if (cards.length >= PAIRS_PER_GAME) {
    return shuffle(cards.slice()).slice(0, PAIRS_PER_GAME);
  }
  const pool = shuffle(cards.slice());
  const chosen = [];
  for (let i = 0; i < PAIRS_PER_GAME; i++) chosen.push(pool[i % pool.length]);
  return chosen;
}

function startGame(deckId) {
  const deck = state.decks[deckId];
  if (!deck) return;

  stopCurrentSound();
  state.gameToken++;
  state.deckId = deckId;
  state.deck = deck;
  writeStorage(STORAGE_DECK, deckId);
  applyDeckTheme(deck);
  hideWin();

  const chosen = chooseCardsForGame(deck.cards);
  state.moves = 0;
  state.matches = 0;
  state.firstPick = null;
  state.lock = false;
  state.pairsInPlay = chosen.length;

  if (!chosen.length) {
    state.tiles = [];
    renderBoard();
    showStatus("This deck has no cards yet.");
    updateStats();
    return;
  }
  showStatus("");

  // Two tiles per chosen card, then shuffle.
  const tiles = [];
  chosen.forEach((card) => {
    tiles.push({ card, matched: false });
    tiles.push({ card, matched: false });
  });
  state.tiles = shuffle(tiles);
  renderBoard();
  updateStats();
}

function renderBoard() {
  const board = $("board");
  board.innerHTML = "";
  const symbol = (state.deck && state.deck.cardBackSymbol) || "?";
  const backIsImage = state.deck && state.deck.cardBackImage;

  state.tiles.forEach((tile, index) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tile";
    btn.dataset.index = String(index);
    btn.setAttribute("aria-label", "Hidden tile");

    const inner = document.createElement("div");
    inner.className = "tile-inner";

    const back = document.createElement("div");
    back.className = "face face-back";
    if (backIsImage) {
      const img = document.createElement("img");
      img.className = "back-image";
      img.src = deckFile(state.deckId, state.deck.cardBackImage);
      img.alt = "";
      back.appendChild(img);
    } else {
      back.textContent = symbol;
    }

    const front = document.createElement("div");
    front.className = "face face-front";
    const img = document.createElement("img");
    img.src = deckFile(state.deckId, tile.card.image);
    img.alt = tile.card.name || "";
    img.draggable = false;
    img.addEventListener("error", () => {
      // Missing image: show the card name instead of a broken icon.
      const label = document.createElement("span");
      label.className = "fallback-name";
      label.textContent = tile.card.name || "?";
      img.replaceWith(label);
    }, { once: true });
    front.appendChild(img);

    inner.appendChild(back);
    inner.appendChild(front);
    btn.appendChild(inner);
    btn.addEventListener("click", () => onTileTap(index));
    board.appendChild(btn);
  });
}

function tileEl(index) {
  return $("board").querySelector('.tile[data-index="' + index + '"]');
}

function updateStats() {
  $("moves").textContent = String(state.moves);
  $("matches").textContent = state.matches + " / " + state.pairsInPlay;
}

function showStatus(msg) {
  const el = $("status");
  el.textContent = msg;
  el.hidden = !msg;
}

// ---------------------------------------------------------------------------
// Turn logic
// ---------------------------------------------------------------------------
function onTileTap(index) {
  if (state.lock) return;
  const tile = state.tiles[index];
  if (!tile || tile.matched) return;
  if (state.firstPick === index) return;

  const el = tileEl(index);
  if (el.classList.contains("is-flipped")) return;

  el.classList.add("is-flipped");
  el.setAttribute("aria-label", tile.card.name || "Tile");

  // First tile of the turn.
  if (state.firstPick === null) {
    state.firstPick = index;
    playCardSound(tile.card, "flip");
    return;
  }

  // Second tile: this completes one move.
  const firstIndex = state.firstPick;
  const first = state.tiles[firstIndex];
  state.firstPick = null;
  state.moves++;
  updateStats();

  const isMatch = first.card.id === tile.card.id;
  playCardSound(tile.card, isMatch ? "match" : "flip");

  if (isMatch) {
    first.matched = true;
    tile.matched = true;
    state.matches++;
    updateStats();
    const a = tileEl(firstIndex);
    const b = el;
    a.classList.add("is-matched");
    b.classList.add("is-matched");
    a.disabled = true;
    b.disabled = true;

    if (state.matches === state.pairsInPlay) {
      const token = state.gameToken;
      state.lock = true;
      setTimeout(() => { if (token === state.gameToken) showWin(); }, WIN_DELAY_MS);
    }
    return;
  }

  // Mismatch: lock input, show both briefly, then flip back.
  state.lock = true;
  const token = state.gameToken;
  setTimeout(() => {
    if (token !== state.gameToken) return;
    const a = tileEl(firstIndex);
    a.classList.remove("is-flipped");
    el.classList.remove("is-flipped");
    a.setAttribute("aria-label", "Hidden tile");
    el.setAttribute("aria-label", "Hidden tile");
    state.lock = false;
  }, MISMATCH_DELAY_MS);
}

// ---------------------------------------------------------------------------
// Deck picker
// ---------------------------------------------------------------------------
function renderDeckPicker() {
  const list = $("deckList");
  list.innerHTML = "";
  const decks = state.deckIndex.map((id) => state.decks[id]).filter(Boolean);
  if (!decks.length) {
    list.textContent = "No decks found. Check decks/index.json.";
    return;
  }
  decks.forEach((deck) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "deck-card" + (deck.id === state.deckId ? " is-current" : "");

    const img = document.createElement("img");
    img.src = coverFor(deck);
    img.alt = "";
    img.addEventListener("error", () => { img.src = "./icon-192.png"; }, { once: true });

    const name = document.createElement("span");
    name.className = "deck-name";
    name.textContent = deck.name || deck.id;

    const count = document.createElement("span");
    count.className = "deck-count";
    count.textContent = deck.cards.length + (deck.cards.length === 1 ? " card" : " cards");

    btn.appendChild(img);
    btn.appendChild(name);
    btn.appendChild(count);
    btn.addEventListener("click", () => {
      closeDeckPicker();
      startGame(deck.id);
    });
    list.appendChild(btn);
  });
}

function openDeckPicker() {
  renderDeckPicker();
  $("deckModal").hidden = false;
}

function closeDeckPicker() {
  $("deckModal").hidden = true;
}

// ---------------------------------------------------------------------------
// Win screen
// ---------------------------------------------------------------------------
function showWin() {
  const moves = state.moves;
  const deckName = (state.deck && state.deck.name) || "this deck";
  $("winMessage").textContent =
    "You matched all " + state.pairsInPlay + " pairs in " + moves +
    (moves === 1 ? " move" : " moves") + "! (" + deckName + ")";
  $("winModal").hidden = false;
  playWinSound();
}

function hideWin() {
  $("winModal").hidden = true;
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------
function bindUI() {
  $("deckBtn").addEventListener("click", openDeckPicker);
  $("deckCloseBtn").addEventListener("click", closeDeckPicker);
  $("deckModal").addEventListener("click", (e) => {
    if (e.target === $("deckModal")) closeDeckPicker();
  });

  $("newGameBtn").addEventListener("click", () => {
    if (state.deckId) startGame(state.deckId);
  });

  $("soundBtn").addEventListener("click", () => {
    setSound(!state.soundOn);
    if (state.soundOn) playChime("flip");
  });

  $("playAgainBtn").addEventListener("click", () => {
    hideWin();
    if (state.deckId) startGame(state.deckId);
  });

  $("winDecksBtn").addEventListener("click", () => {
    hideWin();
    openDeckPicker();
  });

  // Unlock audio on the first touch (mobile browsers require a user gesture).
  document.addEventListener("pointerdown", () => getAudioCtx(), { once: true });
}

async function init() {
  bindUI();
  setSound(readStorage(STORAGE_SOUND) !== "off");

  try {
    const decks = await loadDeckList();
    if (!decks.length) {
      showStatus("No decks found. Check decks/index.json.");
      return;
    }
    const saved = readStorage(STORAGE_DECK);
    const startId = saved && state.decks[saved] ? saved : decks[0].id;
    startGame(startId);
  } catch (err) {
    console.error(err);
    showStatus("Could not load decks. If you opened this file directly, serve it with a local web server or GitHub Pages.");
  }

  if ("serviceWorker" in navigator) {
    // Register right away. init() waits for deck files, so the window "load"
    // event may already have fired by the time we get here.
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW registration failed", err));
  }
}

init();
