/* Tile Match service worker.
 *
 * Strategy: network-first.
 *   - Online: always fetch the latest file, so a git push shows up right away.
 *     Successful (200) responses are saved into the cache.
 *   - Offline (network failure): serve the cached copy.
 *
 * Deck files (decks/...) are cached the first time they are fetched, so a deck
 * that has been played once keeps working in Airplane Mode.
 *
 * Bump CACHE_NAME if you ever want to force old caches to be cleared.
 */

const CACHE_NAME = "tile-match-v1";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./decks/index.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((response) => {
        // Only store real successes. A 404 (for example if the repo is removed)
        // is passed through and never overwrites a good cached copy.
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          // Offline navigation to the app itself: fall back to the cached page.
          if (req.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        })
      )
  );
});
