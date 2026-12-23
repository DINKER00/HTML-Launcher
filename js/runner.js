import { getApp, appFiles } from './database.js';

const frame = document.getElementById('appFrame');
let currentId = null;
let activeUrls = [];

function normalizePath(path, base = '') {
  try {
    const url = new URL(path, `https://html-launcher.invalid/${base}`);
    if (url.origin !== 'https://html-launcher.invalid') return null;
    const clean = decodeURIComponent(url.pathname.replace(/^\//, ''));
    if (!clean || clean.split('/').includes('..')) return null;
    return clean;
  } catch { return null; }
}

function resolveLocal(value, basePath, urlMap) {
  const raw = String(value || '').trim();
  if (!raw || raw.startsWith('#') || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(raw)) return value;
  const path = normalizePath(raw, basePath);
  return path && urlMap.has(path) ? urlMap.get(path) : value;
}

function rewriteCss(css, cssPath, urlMap) {
  const base = cssPath.includes('/') ? cssPath.slice(0, cssPath.lastIndexOf('/') + 1) : '';
  let output = css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (whole, quote, value) => {
    const next = resolveLocal(value, base, urlMap);
    return `url("${next}")`;
  });
  output = output.replace(/(@import\s+)(['"])(.*?)\2/gi, (whole, prefix, quote, value) => `${prefix}${quote}${resolveLocal(value, base, urlMap)}${quote}`);
  return output;
}

function rewriteJs(source, jsPath, urlMap) {
  const base = jsPath.includes('/') ? jsPath.slice(0, jsPath.lastIndexOf('/') + 1) : '';
  const replaceSpecifier = value => resolveLocal(value, base, urlMap);
  // Rewrite ordinary ES module specifiers so imported modules also load from the extracted archive.
  source = source.replace(/(\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?)(['"])(\.\.?\/[^'"]+)\2/g,
    (whole, prefix, quote, value) => `${prefix}${quote}${replaceSpecifier(value)}${quote}`);
  source = source.replace(/(\bimport\s*\(\s*)(['"])(\.\.?\/[^'"]+)\2(\s*\))/g,
    (whole, prefix, quote, value, suffix) => `${prefix}${quote}${replaceSpecifier(value)}${quote}${suffix}`);
  return source;
}

function injectStorageBridge(html, appId, urlMap, entryBase, savedLocalStorage) {
  const bridge = `<script>
(() => {
  const APP_ID = ${JSON.stringify(appId)};
  const ASSETS = ${JSON.stringify(Object.fromEntries(urlMap))};
  const SAVED_LOCAL = ${JSON.stringify(savedLocalStorage || {})};
  let sequence = 0;
  const pending = new Map();
  addEventListener('error', event => parent.postMessage({ __htmlLauncherAppError: true, appId: APP_ID, message: event.message || 'Application script error.' }, '*'));
  addEventListener('unhandledrejection', event => parent.postMessage({ __htmlLauncherAppError: true, appId: APP_ID, message: String(event.reason?.message || event.reason || 'Unhandled application promise rejection.') }, '*'));
  addEventListener('message', event => {
    const message = event.data;
    if (!message || message.__htmlLauncherReply !== true) return;
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    message.error ? request.reject(new Error(message.error)) : request.resolve(message.value);
  });
  const call = (op, key, value) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    parent.postMessage({ __htmlLauncherStorage: true, appId: APP_ID, id, op, key, value }, '*');
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('Storage request timed out.')); } }, 15000);
  });
  Object.defineProperty(window, 'launcherStorage', { configurable: false, value: Object.freeze({
    get: key => call('get', String(key)),
    set: (key, value) => call('set', String(key), value),
    remove: key => call('remove', String(key)),
    clear: () => call('clear'),
    keys: () => call('keys')
  }) });
  // Provide the familiar synchronous localStorage interface, backed by this app's
  // own IndexedDB namespace in the launcher. Existing HTML apps can keep using it.
  const localValues = new Map(Object.entries(SAVED_LOCAL).map(([key, value]) => [key.slice(14), String(value)]));
  const persistLocal = (op, key, value) => parent.postMessage({
    __htmlLauncherStorage: true, appId: APP_ID, op: 'nativeLocalStorage', localOp: op, key, value
  }, '*');
  const localStorageShim = {
    get length() { return localValues.size; },
    key(index) { return [...localValues.keys()][Number(index)] ?? null; },
    getItem(key) { key = String(key); return localValues.has(key) ? localValues.get(key) : null; },
    setItem(key, value) { key = String(key); value = String(value); localValues.set(key, value); persistLocal('set', key, value); },
    removeItem(key) { key = String(key); localValues.delete(key); persistLocal('remove', key); },
    clear() { localValues.clear(); persistLocal('clear'); }
  };
  try { Object.defineProperty(window, 'localStorage', { configurable: false, value: localStorageShim }); } catch {}
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    try {
      const url = new URL(typeof input === 'string' ? input : input.url, document.baseURI);
      if (url.origin === 'https://html-launcher.invalid') {
        const key = decodeURIComponent(url.pathname.replace(/^\\//, ''));
        if (ASSETS[key]) return originalFetch(ASSETS[key], init);
      }
    } catch {}
    return originalFetch(input, init);
  };
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    try {
      const parsed = new URL(url, document.baseURI);
      if (parsed.origin === 'https://html-launcher.invalid') {
        const key = decodeURIComponent(parsed.pathname.replace(/^\\//, ''));
        if (ASSETS[key]) url = ASSETS[key];
      }
    } catch {}
    return originalOpen.call(this, method, url, ...rest);
  };
})();
</script>`;
  const base = `<base href="https://html-launcher.invalid/${entryBase}">`;
  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, match => match + base + bridge);
  } else {
    html = base + bridge + html;
  }
  return html;
}

async function buildDocument(appId, entry) {
  const records = await appFiles(appId);
  const { allAppData } = await import('./database.js');
  const savedData = await allAppData(appId);
  const savedLocalStorage = Object.fromEntries(Object.entries(savedData).filter(([key]) => key.startsWith('@localStorage:')));
  if (!records.length) throw new Error('This application has no stored files. Re-import its ZIP archive.');
  const urlMap = new Map();
  for (const record of records) {
    const type = record.type || record.blob.type || 'application/octet-stream';
    let blob = record.blob;
    if (/\.css$/i.test(record.path)) blob = new Blob([rewriteCss(await blob.text(), record.path, urlMap)], { type: 'text/css' });
    urlMap.set(record.path, URL.createObjectURL(blob));
    activeUrls.push(urlMap.get(record.path));
  }
  // Rebuild CSS now that the complete asset map exists, including forward references.
  for (const record of records.filter(item => /\.css$/i.test(item.path))) {
    const revised = new Blob([rewriteCss(await record.blob.text(), record.path, urlMap)], { type: 'text/css' });
    const oldUrl = urlMap.get(record.path);
    const newUrl = URL.createObjectURL(revised);
    urlMap.set(record.path, newUrl);
    activeUrls.push(newUrl);
    URL.revokeObjectURL(oldUrl);
  }
  // Rewrite local HTML asset attributes and inline CSS. JS module references are rewritten too.
  for (const record of records.filter(item => /\.(?:js|mjs)$/i.test(item.path))) {
    const rewritten = rewriteJs(await record.blob.text(), record.path, urlMap);
    const oldUrl = urlMap.get(record.path);
    const newUrl = URL.createObjectURL(new Blob([rewritten], { type: record.type || 'text/javascript' }));
    urlMap.set(record.path, newUrl);
    activeUrls.push(newUrl);
    URL.revokeObjectURL(oldUrl);
  }

  const entryRecord = records.find(item => item.path === entry);
  if (!entryRecord) throw new Error(`The entry file “${entry}” is missing from stored application files.`);
  let html = await entryRecord.blob.text();
  const entryBase = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const element of doc.querySelectorAll('[src], [href], [poster], [data], [srcset]')) {
    for (const attr of ['src', 'href', 'poster', 'data']) {
      if (element.hasAttribute(attr)) element.setAttribute(attr, resolveLocal(element.getAttribute(attr), entryBase, urlMap));
    }
    if (element.hasAttribute('srcset')) {
      const rewritten = element.getAttribute('srcset').split(',').map(part => {
        const pieces = part.trim().split(/\s+/);
        pieces[0] = resolveLocal(pieces[0], entryBase, urlMap);
        return pieces.join(' ');
      }).join(', ');
      element.setAttribute('srcset', rewritten);
    }
  }
  for (const element of doc.querySelectorAll('[style]')) element.setAttribute('style', rewriteCss(element.getAttribute('style'), entryBase, urlMap));
  for (const style of doc.querySelectorAll('style')) style.textContent = rewriteCss(style.textContent, entryBase, urlMap);
  // Preserve the app's own viewport settings; the launcher document remains non-zoomable.
  html = '<!doctype html>\n' + doc.documentElement.outerHTML;
  return injectStorageBridge(html, appId, urlMap, entryBase, savedLocalStorage);
}

window.addEventListener('message', async event => {
  const message = event.data;
  if (event.source !== frame.contentWindow || !message) return;
  if (message.__htmlLauncherAppError === true) {
    if (message.appId === currentId) {
      const status = document.getElementById('status');
      if (status) status.textContent = 'App error: ' + String(message.message || 'Unknown application error.').slice(0, 240);
    }
    return;
  }
  if (message.__htmlLauncherStorage !== true) return;
  const reply = { __htmlLauncherReply: true, id: message.id };
  try {
    if (!currentId || message.appId !== currentId) throw new Error('Storage request does not match the running application.');
    const { getAppData, setAppData, removeAppData, clearAppData, database } = await import('./database.js');
    const key = String(message.key ?? '');
    if (message.op === 'nativeLocalStorage') {
      const storageKey = '@localStorage:' + key;
      if (message.localOp === 'set') await setAppData(currentId, storageKey, String(message.value));
      else if (message.localOp === 'remove') await removeAppData(currentId, storageKey);
      else if (message.localOp === 'clear') {
        const db = await database();
        await new Promise((resolve, reject) => {
          const tx = db.transaction('appData', 'readwrite');
          const request = tx.objectStore('appData').openCursor();
          request.onsuccess = () => { const cursor = request.result; if (cursor) { if (cursor.value.appId === currentId && String(cursor.value.key).startsWith('@localStorage:')) cursor.delete(); cursor.continue(); } };
          tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
        });
      }
      return;
    }
    switch (message.op) {
      case 'get': reply.value = await getAppData(currentId, key); break;
      case 'set': await setAppData(currentId, key, message.value); reply.value = true; break;
      case 'remove': await removeAppData(currentId, key); reply.value = true; break;
      case 'clear': await clearAppData(currentId); reply.value = true; break;
      case 'keys': {
        const db = await database();
        reply.value = await new Promise((resolve, reject) => {
          const keys = [];
          const request = db.transaction('appData').objectStore('appData').openCursor();
          request.onsuccess = () => { const cursor = request.result; if (!cursor) return resolve(keys); if (cursor.value.appId === currentId && !String(cursor.value.key).startsWith('@localStorage:')) keys.push(cursor.value.key); cursor.continue(); };
          request.onerror = () => reject(request.error);
        });
        break;
      }
      default: throw new Error('Unsupported storage operation.');
    }
  } catch (error) { reply.error = error.message || 'Storage operation failed.'; }
  try { event.source.postMessage(reply, '*'); } catch {}
});

export async function launchApp(id) {
  const app = await getApp(id);
  if (!app) throw new Error('This application is no longer installed.');
  if (!app.entry) throw new Error('This application has no saved HTML entry point. Re-import its ZIP file.');
  stopApp();
  currentId = id;
  try {
    frame.srcdoc = await buildDocument(id, app.entry);
  } catch (error) {
    currentId = null;
    throw error;
  }
}

export function stopApp() {
  currentId = null;
  frame.srcdoc = '<!doctype html><title></title>';
  for (const url of activeUrls) URL.revokeObjectURL(url);
  activeUrls = [];
}

export function runningApp() { return currentId; }
