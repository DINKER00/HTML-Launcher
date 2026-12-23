# HTML Launcher

A mobile-first Progressive Web App for importing ZIP archives containing HTML applications and launching them in a full-viewport embedded frame.

## Deploy to GitHub Pages

1. Extract `HTML-Launcher.zip`.
2. Create a GitHub repository.
3. Upload the **contents** of the extracted `html-launcher` folder to the repository root (so `index.html` is at the repository root).
4. In the repository, open **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Select your branch (usually `main`) and the `/ (root)` folder, then save.
7. Wait for GitHub Pages to publish. Open the URL shown in the Pages settings.

The project uses relative URLs and a service-worker scope derived from its deployment path, so it is designed to work from a repository URL such as `https://username.github.io/repository-name/`.

## Install on iPhone

1. Open the published HTTPS URL in Safari.
2. Tap the Share button.
3. Choose **Add to Home Screen**.
4. Confirm the name and tap **Add**.
5. Launch it from the Home Screen.

## Install on Android

1. Open the published HTTPS URL in Chrome.
2. Open the browser menu.
3. Choose **Install app** or **Add to Home screen**.
4. Confirm installation and launch it from your app list or Home Screen.

## Importing applications

Use **Import** and select a ZIP archive containing an HTML project. The archive should contain an `index.html` (or one unambiguous HTML entry point), plus its related assets. The launcher extracts and stores project files in IndexedDB.

## Important browser limitations

- This is a browser-based PWA, not a native app. iOS and Android impose different restrictions on fullscreen, file access, storage quotas, and embedded content.
- The runner uses a service worker to serve imported files from locally stored blobs. A project must be launched after the launcher service worker has activated. If the service worker was just installed, reload the PWA once and launch again.
- Current implementation supports standard ZIP entries using stored or DEFLATE compression. Encrypted ZIPs and ZIP64 archives are not supported.
- The ZIP importer uses the browser's `DecompressionStream('deflate-raw')`; browsers without that API cannot extract compressed ZIPs.
- Imported apps that depend on remote servers, external APIs, remote assets, or unsupported browser APIs may not work offline or inside an iframe.
- Some HTML apps may require iframe permissions or capabilities that the browser does not expose to embedded content.
- Browser-level zoom behavior cannot be controlled perfectly on every iOS release. The launcher avoids applying its touch restrictions to the embedded frame, but device/browser behavior can still differ.
- Browser storage can be cleared by the user or evicted under storage pressure. This app requests persistent storage when available but cannot guarantee that every browser will retain data indefinitely.

## Local development

Serve this directory over HTTPS or localhost. Service workers do not work from ordinary `file://` URLs. GitHub Pages provides HTTPS automatically.
