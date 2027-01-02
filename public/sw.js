// Offline support: network first, falling back to the last copy that was cached.
// Authentication, API, and no-store/private responses are never intercepted or cached.
const CACHE = 'boss-grid-v11';
const START = ["/"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(START)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // /api and /__/ (Firebase Auth handler/iframe) responses must never be intercepted or cached on the device
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/')
  ) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        const cacheControl = (response.headers.get('Cache-Control') || '').toLowerCase();
        const uncacheable = cacheControl.includes('no-store') || cacheControl.includes('private');
        // a missing file is answered with the home page: never keep that under the file's name
        const page = (response.headers.get('Content-Type') || '').includes('text/html');
        if (response.ok && !uncacheable && (request.mode === 'navigate' || !page)) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match(START[0]))),
  );
});
