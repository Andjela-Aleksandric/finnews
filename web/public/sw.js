// FinNews: javni podaci se prvo traže sa mreže, a poslednji ispravni služe za offline čitanje.
// Lični podaci o portfoliju, tokeni i privatni zahtevi nikad ne ulaze u ovaj keš.
const CACHE = "finnews-public-v8";

const PUBLIC_EXACT = new Set([
  "",
  "index.html",
  "manifest.webmanifest",
  "data/meta.json",
  "data/periods.json",
  "data/stocks.json",
  "data/prices.json",
  "data/prices_all.json",
  "data/research.json",
  "data/macro.json",
  "data/today.json",
  "data/etf_lookthrough.json",
  "data/search/index.json",
  "data/search/vec.bin",
]);

const PUBLIC_PATTERNS = [
  /^assets\/[^/]+$/,
  /^icons\/[^/]+$/,
  /^data\/news\/(?:recent|\d{4}-\d{2})\.json$/,
];

const FORBIDDEN_PATTERN = /(portfolio|private|auth|token|secret|supabase)/i;

function relativePath(url) {
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return null;
  return url.pathname.slice(scope.pathname.length).replace(/^\/+/, "");
}

function isCacheablePublicRequest(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  if (request.headers.has("authorization") || request.headers.has("apikey")) return false;
  const rel = relativePath(url);
  if (rel === null || FORBIDDEN_PATTERN.test(rel)) return false;
  if (PUBLIC_EXACT.has(rel)) return true;
  return PUBLIC_PATTERNS.some((rx) => rx.test(rel));
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith("finnews-") && name !== CACHE)
        .map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (!isCacheablePublicRequest(event.request, url)) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok && response.status === 200 && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
