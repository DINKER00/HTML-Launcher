import { getApp, appFiles, allAppData } from './database.js';

const frame = document.getElementById('appFrame');
let currentId = null;

function encodeProjectPath(path) {
  return String(path).split('/').map(segment => encodeURIComponent(segment)).join('/');
}

function virtualAppUrls(appId, entry) {
  const root = new URL(`__html_apps/${encodeURIComponent(appId)}/`, new URL('./', location.href));
  const entryDirectory = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '';
  return {
    root: root.href,
    document: new URL(encodeProjectPath(entryDirectory), root).href
  };
}

function injectStorageBridge(html, appId, appDocumentUrl, appRootUrl, savedLocalStorage) {
  const bridge = `<script>
(() => {
  const APP_ID = ${JSON.stringify(appId)};
  const APP_ROOT = ${JSON.stringify(appRootUrl)};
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

  // Relative URLs naturally resolve against the virtual app URL. Convert common
  // origin-rooted paths (for example /images/player.png) into this app's namespace.
  const mapRootPath = value => {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return value;
    return APP_ROOT + value.slice(1);
  };
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    try {
      if (typeof input === 'string') {
        const mapped = mapRootPath(input);
        if (mapped !== input) input = mapped;
      } else if (input instanceof URL && input.origin === location.origin) {
        const mapped = mapRootPath(input.pathname + input.search + input.hash);
        if (mapped !== input.pathname + input.search + input.hash) input = mapped;
      } else if (input instanceof Request && new URL(input.url).origin === location.origin) {
        const requestUrl = new URL(input.url);
        const mapped = mapRootPath(requestUrl.pathname + requestUrl.search + requestUrl.hash);
        if (mapped !== requestUrl.pathname + requestUrl.search + requestUrl.hash) input = new Request(mapped, input);
      }
    } catch {}
    return nativeFetch(input, init);
  };
  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    try { if (typeof url === 'string') url = mapRootPath(url); } catch {}
    return nativeOpen.call(this, method, url, ...rest);
  };
  for (const [prototype, property] of [[HTMLImageElement.prototype, 'src'], [HTMLMediaElement.prototype, 'src'], [HTMLSourceElement.prototype, 'src'], [HTMLScriptElement.prototype, 'src'], [HTMLLinkElement.prototype, 'href']]) {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(prototype, property);
      if (descriptor?.set && descriptor.get) Object.defineProperty(prototype, property, { ...descriptor, set(value) { return descriptor.set.call(this, mapRootPath(String(value))); } });
    } catch {}
  }
  const rewriteStyle = value => String(value).replace(/url\\(\\s*(['"]?)(\\/(?!\\/)[^)'"\\s]+)\\1\\s*\\)/gi, (whole, quote, path) => 'url("' + APP_ROOT + path.slice(1) + '")');
  const normalizeElement = element => {
    if (!(element instanceof Element)) return;
    for (const attr of ['src', 'href', 'poster', 'data']) {
      if (element.hasAttribute(attr)) {
        const oldValue = element.getAttribute(attr);
        const nextValue = mapRootPath(oldValue);
        if (nextValue !== oldValue) element.setAttribute(attr, nextValue);
      }
    }
    if (element.hasAttribute('srcset')) {
      const oldValue = element.getAttribute('srcset');
      if (!/^\s*data:/i.test(oldValue)) {
        const nextValue = oldValue.split(',').map(candidate => { const parts = candidate.trim().split(/\s+/); if (parts[0]) parts[0] = mapRootPath(parts[0]); return parts.join(' '); }).join(', ');
        if (nextValue !== oldValue) element.setAttribute('srcset', nextValue);
      }
    }
    if (element.hasAttribute('style')) {
      const oldValue = element.getAttribute('style');
      const nextValue = rewriteStyle(oldValue);
      if (nextValue !== oldValue) element.setAttribute('style', nextValue);
    }
  };
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') normalizeElement(record.target);
      for (const node of record.addedNodes || []) {
        if (node instanceof Element) {
          normalizeElement(node);
          node.querySelectorAll?.('[src], [href], [poster], [data], [srcset], [style]').forEach(normalizeElement);
        }
      }
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href', 'poster', 'data', 'srcset', 'style'] });
})();
</script>`;

  const doc = new DOMParser().parseFromString(html, 'text/html');
  // A packaged <base> must not redirect requests outside the imported project.
  doc.querySelectorAll('base').forEach(node => node.remove());
  const base = doc.createElement('base');
  base.href = appDocumentUrl;
  doc.head.prepend(base);
  const serialized = doc.documentElement.outerHTML.replace(/(<base\b[^>]*>)/i, match => match + bridge);
  return '<!doctype html>\n' + serialized;
}

async function buildDocument(appId, entry) {
  const records = await appFiles(appId);
  const savedData = await allAppData(appId);
  const savedLocalStorage = Object.fromEntries(Object.entries(savedData).filter(([key]) => key.startsWith('@localStorage:')));
  if (!records.length) throw new Error('This application has no stored files. Re-import its ZIP archive.');
  if (!records.some(record => record.path === entry)) throw new Error(`The entry file “${entry}” is missing from stored application files.`);

  const urls = virtualAppUrls(appId, entry);
  const entryHtml = await records.find(record => record.path === entry).blob.text();
  const doc = new DOMParser().parseFromString(entryHtml, 'text/html');
  doc.querySelectorAll('base').forEach(node => node.remove());
  const base = doc.createElement('base');
  base.href = urls.document;
  doc.head.prepend(base);

  // Keep root-relative references inside the imported app instead of the host site.
  const rootMap = value => {
    const raw = String(value || '').trim();
    return raw.startsWith('/') && !raw.startsWith('//') ? urls.root + raw.slice(1) : value;
  };
  for (const element of doc.querySelectorAll('[src], [href], [poster], [data]')) {
    for (const attr of ['src', 'href', 'poster', 'data']) {
      if (element.hasAttribute(attr)) element.setAttribute(attr, rootMap(element.getAttribute(attr)));
    }
  }
  for (const element of doc.querySelectorAll('[srcset]')) {
    const value = element.getAttribute('srcset');
    if (!/^\s*data:/i.test(value)) {
      element.setAttribute('srcset', value.split(',').map(candidate => {
        const parts = candidate.trim().split(/\s+/);
        if (parts[0]) parts[0] = rootMap(parts[0]);
        return parts.join(' ');
      }).join(', '));
    }
  }
  for (const element of doc.querySelectorAll('[style]')) {
    element.setAttribute('style', element.getAttribute('style').replace(/url\(\s*(['"]?)(\/[^)'"\s]+)\1\s*\)/gi, (whole, quote, path) => `url("${urls.root}${path.slice(1)}")`));
  }
  for (const style of doc.querySelectorAll('style')) {
    style.textContent = style.textContent.replace(/url\(\s*(['"]?)(\/[^)'"\s]+)\1\s*\)/gi, (whole, quote, path) => `url("${urls.root}${path.slice(1)}")`);
  }

  const html = '<!doctype html>\n' + doc.documentElement.outerHTML;
  return injectStorageBridge(html, appId, urls.document, urls.root, savedLocalStorage);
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
  if (!navigator.serviceWorker?.controller) throw new Error('The launcher file server is not ready yet. Reload HTML Launcher once, then try again.');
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
}

export function runningApp() { return currentId; }
