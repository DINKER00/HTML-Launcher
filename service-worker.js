const CACHE = 'html-launcher-shell-v2';
const SHELL = [
  './', './index.html', './css/style.css', './js/app.js', './js/database.js',
  './js/importer.js', './js/runner.js', './js/zip.js', './manifest.json',
  './assets/icons/icon-192.png', './assets/icons/icon-512.png'
];
const DB_NAME = 'html-launcher-db';
const DB_VERSION = 1;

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

function openProjectDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Project storage is currently busy.'));
  });
}

async function readProjectFile(appId, path) {
  const db = await openProjectDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('files', 'readonly');
      const request = transaction.objectStore('files').get([appId, path]);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function serveProjectFile(url) {
  const marker = '/__html_apps/';
  const markerIndex = url.pathname.indexOf(marker);
  if (markerIndex < 0) return new Response('Invalid application route.', { status: 400 });

  let appId;
  let path;
  try {
    const parts = url.pathname.slice(markerIndex + marker.length).split('/');
    appId = decodeURIComponent(parts.shift() || '');
    path = parts.map(decodeURIComponent).join('/');
  } catch {
    return new Response('Invalid encoded application path.', { status: 400 });
  }

  if (!appId || !path || path.split('/').includes('..') || path.startsWith('/')) {
    return new Response('Invalid application file path.', { status: 400 });
  }

  try {
    const record = await readProjectFile(appId, path);
    if (!record?.blob) {
      return new Response('Application file not found in local storage. Return to HTML Launcher and import the project again if the problem continues.', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }

    return new Response(record.blob, {
      status: 200,
      headers: {
        'Content-Type': record.type || record.blob.type || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (error) {
    return new Response('Could not read the locally stored application: ' + error.message, {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const marker = '/__html_apps/';

  if (url.origin === self.location.origin && url.pathname.includes(marker)) {
    event.respondWith(serveProjectFile(url));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      try {
        const response = await fetch(event.request);
        if (response.ok && event.request.method === 'GET') cache.put(event.request, response.clone());
        return response;
      } catch {
        return (await cache.match('./index.html')) || new Response('Offline', { status: 503 });
      }
    })());
  }
});
