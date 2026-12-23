// The service worker is used only to cache the launcher shell for offline startup.
// Imported applications are rendered by the browser in an iframe using Blob URLs;
// they never use synthetic /__html_apps/ routes or depend on service-worker routing.
const CACHE = 'html-launcher-shell-v6';
const SHELL = [
  './', './index.html', './css/style.css', './js/app.js', './js/database.js',
  './js/importer.js', './js/runner.js', './js/zip.js', './manifest.json',
  './assets/icons/icon-192.png', './assets/icons/icon-512.png', './assets/icons/itch-mark.svg'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('html-launcher-shell-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return (await cache.match('./index.html')) || new Response('Offline', { status: 503 });
    }
  })());
});
