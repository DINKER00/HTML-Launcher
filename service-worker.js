// Cache the launcher shell and serve imported project files from IndexedDB.
// The virtual app route lets the browser resolve assets using its normal URL rules,
// including dynamic image, CSS, module, audio, video, and WebGL texture requests.
const CACHE = 'html-launcher-shell-v16';
const SHELL = [
  './', './index.html', './css/style.css', './js/app.js', './js/database.js',
  './js/importer.js', './js/runner.js', './js/zip.js', './manifest.json',
  './assets/icons/launcher-icon.webp', './assets/icons/launcher-icon-header.webp', './assets/icons/launcher-icon-master.png', './assets/icons/itch-mark.svg'
];
const DB_NAME = 'html-launcher-db';
const APP_ROUTE = new URL(' __html_apps/'.trim(), self.registration.scope).pathname;
let databasePromise;

function openDatabase() {
  if (!databasePromise) databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => reject(new Error('Launcher database is not initialized yet.'));
  });
  return databasePromise;
}

async function readProjectFile(appId, path) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('files', 'readonly').objectStore('files').get([appId, path]);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

function parseAppPath(pathname) {
  if (!pathname.startsWith(APP_ROUTE)) return null;
  const remainder = pathname.slice(APP_ROUTE.length);
  const slash = remainder.indexOf('/');
  if (slash < 1) return null;
  try {
    const appId = decodeURIComponent(remainder.slice(0, slash));
    const path = remainder.slice(slash + 1).split('/').map(decodeURIComponent).join('/');
    if (!appId || !path || path.split('/').includes('..') || path.startsWith('/')) return null;
    return { appId, path };
  } catch { return null; }
}

async function responseForFile(record, request, appId) {
  let blob = record.blob;
  const contentType = record.type || blob.type || 'application/octet-stream';
  if (/^text\/css(?:;|$)/i.test(contentType)) {
    const appRoot = new URL(`${APP_ROUTE}${encodeURIComponent(appId)}/`, self.registration.scope).href;
    const css = await blob.text();
    const rewritten = css
      .replace(/url\(\s*(['\"]?)(\/(?!\/)[^)'\"\s]+)\1\s*\)/gi, (whole, quote, path) => `url(\"${appRoot}${path.slice(1)}\")`)
      .replace(/(@import\s+)(['\"])(\/(?!\/)[^'\"]+)\2/gi, (whole, prefix, quote, path) => `${prefix}${quote}${appRoot}${path.slice(1)}${quote}`);
    blob = new Blob([rewritten], { type: contentType });
  }
  const headers = new Headers({
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Accept-Ranges': 'bytes'
  });
  const range = request.headers.get('Range');
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const [startText, endText] = range.slice(6).split('-');
    const start = startText ? Number(startText) : 0;
    const end = endText ? Math.min(Number(endText), blob.size - 1) : blob.size - 1;
    if (start <= end && start < blob.size) {
      headers.set('Content-Range', `bytes ${start}-${end}/${blob.size}`);
      headers.set('Content-Length', String(end - start + 1));
      return new Response(blob.slice(start, end + 1), { status: 206, headers });
    }
    headers.set('Content-Range', `bytes */${blob.size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Length', String(blob.size));
  return new Response(request.method === 'HEAD' ? null : blob, { status: 200, headers });
}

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
  if (url.origin !== self.location.origin) return;

  const project = parseAppPath(url.pathname);
  if (project && (request.method === 'GET' || request.method === 'HEAD')) {
    event.respondWith((async () => {
      try {
        const record = await readProjectFile(project.appId, project.path);
        if (!record) return new Response(`Imported app file not found: ${project.path}`, { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
        return await responseForFile(record, request, project.appId);
      } catch (error) {
        return new Response(`Unable to read imported app file: ${error.message || 'storage error'}`, { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
      }
    })());
    return;
  }

  if (request.method !== 'GET') return;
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
