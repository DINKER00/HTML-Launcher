# HTML Launcher

A mobile-first Progressive Web App for importing ZIP archives containing HTML applications and launching them in a full-viewport embedded frame.

## Deploy to GitHub Pages

1. Extract `HTML-Launcher.zip`.
2. Create a GitHub repository.
3. Upload the **contents** of the `html-launcher` folder to the repository root (so `index.html` is at the repository root).
4. In the repository, open **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Select your branch (usually `main`) and the `/ (root)` folder, then save.
7. Wait for GitHub Pages to publish. Open the HTTPS URL shown in the Pages settings.

The app uses relative paths and derives its virtual application routes from the active service-worker scope. It is designed to work from a repository URL such as `https://username.github.io/repository-name/`.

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

## Importing applications

Tap the single **+** tile in the application grid and select a ZIP archive containing an HTML project. The archive should contain an `index.html` (or one unambiguous HTML entry point), plus its related assets. The launcher extracts and stores project files in IndexedDB. The plus tile stays at the end of the grid: it is the first tile when the library is empty and moves after installed applications as the library grows.

## Local application runner

Imported files are served by the service worker from IndexedDB. The runner builds its virtual URL from the service worker's actual scope, so the route remains inside the GitHub Pages repository path. The service worker reads project files from IndexedDB on every request instead of relying on temporary in-memory worker state; this avoids losing the virtual file map when the browser stops and restarts the worker.

If the app was just installed and the service worker has not taken control yet, reload the PWA once before launching an imported application.

## Important browser limitations

- This is a browser-based PWA, not a native app. iOS and Android impose different restrictions on fullscreen, file access, storage quotas, and embedded content.
- The runner uses a sandboxed iframe. Some HTML projects may require permissions or capabilities that a browser does not expose to embedded content.
- The launcher does not restore the last running application after a fresh launch; it always opens to the home screen.
- The launcher interface is configured to prevent zooming. Zoom behavior inside an imported application is left to that application's own document settings, subject to browser behavior.
- Imported apps that depend on remote servers, external APIs, remote assets, or unsupported browser APIs may not work offline.
- ZIP64 archives and encrypted ZIP files are not supported. The ZIP reader supports standard stored and DEFLATE entries.
- Browser storage can be cleared by the user or evicted under storage pressure. The app requests persistent storage when available but cannot guarantee permanent retention.

## Local development

Serve this directory over HTTPS or localhost. Service workers do not work from ordinary `file://` URLs. GitHub Pages provides HTTPS automatically.
