const CACHE_NAME = 'tribingo-v6';
const CORE_ASSETS = [
  './',
  './index.html',
  './cartones.html',
  './carton-movil.html',
  './qrcode.min.js?v=6',
  './styles.css?v=6',
  './app.js?v=6',
  './songs.js?v=6',
  './audio.js?v=6',
  './sfx.js?v=6',
  './manifest.json',
  './assets/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Don't intercept external audio streams or iTunes/Deezer API calls
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request.url, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
