# HTML Launcher

A mobile-first Progressive Web App for importing ZIP archives containing HTML applications and running them inside a full-viewport embedded browser frame.

## Deploy to GitHub Pages

1. Extract `HTML-Launcher.zip`.
2. Create a GitHub repository.
3. Upload the **contents** of the `html-launcher` folder to the repository root (so `index.html` is at the repository root).
4. Open **Settings → Pages** in the repository.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Select your branch (usually `main`) and the `/ (root)` folder, then save.
7. Wait for GitHub Pages to publish, then open the HTTPS URL shown in Pages settings.

The launcher uses relative URLs and works from a GitHub Pages project path such as `https://username.github.io/repository-name/`.

## Install on iPhone

1. Open the published HTTPS URL in Safari.
2. Tap Share.
3. Choose **Add to Home Screen**.
4. Confirm the name and tap **Add**.
5. Launch HTML Launcher from the Home Screen.

## Install on Android

1. Open the published HTTPS URL in Chrome.
2. Open the browser menu.
3. Choose **Install app** or **Add to Home screen**.
4. Confirm installation and launch it.

## Import applications

Tap the single **+** tile and select a ZIP archive containing an HTML project. The archive must contain an `index.html` entry point and its related assets. The launcher first checks the ZIP root, then accepts one unambiguous nested `index.html` if no root entry exists. It validates that the HTML looks like an application or game before installing it. Multiple nested entry points, missing entry points, empty documents, and ordinary HTML pages without recognizable app UI are rejected with an explanation. The launcher never moves or rewrites project files. Missing titles use the ZIP filename, and missing icons use the launcher default. The plus tile stays at the end of the grid.

## How applications are opened

Imported project files stay in IndexedDB. When an app launches, the runner gives the iframe a virtual URL under the launcher's service-worker scope (for example, `__html_apps/<app-id>/`). The service worker looks up each requested project file in IndexedDB and returns it with its correct content type. The browser can therefore resolve ordinary relative paths itself instead of relying on temporary Blob URLs or a short list of rewritten JavaScript references.

This supports normal HTML resource loading, including images, CSS background images, fonts, scripts, ES modules, relative `fetch()`/`XMLHttpRequest` calls, audio, video, and common dynamically assigned image or texture URLs. Root-relative project paths are also mapped into the app's own virtual directory. CSS files that use root-relative asset paths are adjusted by the service worker.

The launcher still runs imported apps in a sandboxed iframe. Apps that require their own service worker, unusual server rewrite rules, native browser APIs unavailable to sandboxed frames, or remote resources may need adaptation. This is not a complete emulation of a separately hosted website, but it uses the browser's normal resource-loading pipeline for bundled files.

## Persistent data

- Installed application records and extracted project files are stored in IndexedDB.
- Each imported app has a separate persistent data namespace through `window.launcherStorage`.
- App data remains available after the PWA is closed or the device is restarted, unless browser/site data is cleared or the browser evicts storage.
- The launcher requests persistent storage when the browser supports it, but the browser makes the final decision.
- Removing an app deletes its installed files and its saved data.

Example inside an imported app:

```js
// Save data
await window.launcherStorage.set('save-slot-1', { level: 4, score: 1200 });

// Load data
const save = await window.launcherStorage.get('save-slot-1');

// Other operations
await window.launcherStorage.remove('save-slot-1');
const keys = await window.launcherStorage.keys();
await window.launcherStorage.clear();
```

The API is asynchronous because it writes to IndexedDB. For compatibility with existing HTML apps, the launcher also provides a synchronous, per-app `localStorage` compatibility layer backed by the same persistent database. Common `localStorage.getItem()`, `setItem()`, `removeItem()`, `clear()`, `key()`, and `length` usage continues to work without changing the app. Apps that use the native IndexedDB API directly should use `window.launcherStorage` instead. Storage is local to the current browser/PWA installation and is not synced between devices.

## Zoom and app lifecycle

The launcher page prevents page zoom. The imported app is rendered in its own iframe document, and its viewport settings are preserved rather than replaced with the launcher's settings. Whether pinch-zoom is available inside an iframe is ultimately controlled by the browser and the imported app's own viewport configuration; mobile browsers do not all implement iframe zoom identically.

While the PWA remains alive in the background, the running iframe stays open and should resume when the user returns. A fresh page/PWA startup opens the launcher home screen. Browsers and mobile operating systems can terminate a background PWA at any time under memory pressure; web apps cannot reliably distinguish an intentional force-quit from an operating-system process kill.

## Browser limitations

- This is a browser-based PWA, not a native application. Safari, Chrome, and other browsers impose different restrictions on storage, file access, iframe permissions, and lifecycle behavior.
- Imported apps that depend on remote servers, external APIs, remote assets, or unsupported browser APIs may not work offline.
- ZIP64 archives and encrypted ZIP files are not supported. The ZIP reader supports standard stored and DEFLATE entries.
- Browser storage can be cleared by the user or evicted under storage pressure. A persistent-storage request reduces eviction risk where granted but cannot guarantee permanent retention.

## Local development

Serve this directory over HTTPS or localhost. Service workers do not work from ordinary `file://` URLs. GitHub Pages provides HTTPS automatically.


### Imported app compatibility note

The app frame uses the launcher's same-origin virtual file route so browser-native resource loading and ES modules can resolve imported project files. Imported ZIPs should only contain applications you trust, because same-origin iframe access can expose launcher-page capabilities to the imported app. Runtime JavaScript errors are reported in the launcher status area where possible.

## Launcher icons

- `assets/icons/launcher-icon.webp` is used for the browser favicon, installed-app fallback icon, and web app manifest icon.
- `assets/icons/launcher-icon-master.webp` is used for the iPhone Home Screen `apple-touch-icon`.
- Both supplied images are kept at their original 1080 × 1080 resolution.

## Built-in itch.io shortcut

The home screen includes a permanent, non-removable itch.io tile. Selecting it opens `https://itch.io/` in a new browser tab/window, outside the launcher's page. The exact presentation depends on the browser and whether the PWA is installed.

To install a downloadable HTML game, download its ZIP from itch.io, return to HTML Launcher, use the **+** tile, and select the downloaded ZIP. The PWA cannot intercept another website's download or silently access the browser's download manager; the user must select the archive through the browser's file picker.
