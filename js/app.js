import { allApps, deleteApp } from './database.js';
import { importZip } from './importer.js';
import { launchApp, stopApp } from './runner.js';

const home = document.getElementById('home');
const runner = document.getElementById('runner');
const grid = document.getElementById('appGrid');
const status = document.getElementById('status');
const zipInput = document.getElementById('zipInput');
const emptyState = document.getElementById('emptyState');
const libraryBar = document.getElementById('libraryBar');
const appCount = document.getElementById('appCount');

function message(text) { status.textContent = text; }

function showHome() {
  stopApp();
  runner.hidden = true;
  home.hidden = false;
  history.replaceState({ view: 'home' }, '', location.pathname + location.search);
}

function showRunner() {
  home.hidden = true;
  runner.hidden = false;
  history.pushState({ view: 'runner' }, '', location.pathname + location.search + '#running');
}

function openItch() {
  // A direct user-initiated navigation opens itch.io in a separate browser page.
  const link = document.createElement('a');
  link.href = 'https://itch.io/';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.referrerPolicy = 'no-referrer';
  document.body.append(link);
  link.click();
  link.remove();
}

function createItchTile() {
  const tile = document.createElement('article');
  tile.className = 'app-card store-card';
  const button = document.createElement('a');
  button.className = 'store-launch';
  button.href = 'https://itch.io/';
  button.target = '_blank';
  button.rel = 'noopener noreferrer';
  button.referrerPolicy = 'no-referrer';
  button.setAttribute('aria-label', 'Open itch.io in a new browser page');
  button.title = 'Open itch.io';
  const img = document.createElement('img');
  img.className = 'app-icon store-icon';
  img.src = './assets/icons/itch-mark.svg';
  img.alt = 'itch.io';
  const name = document.createElement('span');
  name.className = 'app-name store-name';
  name.textContent = 'itch.io';
  button.append(img, name);
  tile.append(button);
  return tile;
}

function createAddTile() {
  const tile = document.createElement('article');
  tile.className = 'add-card';
  const button = document.createElement('button');
  button.className = 'add-button';
  button.type = 'button';
  button.textContent = '+';
  button.setAttribute('aria-label', 'Import an application');
  button.title = 'Import an application';
  button.addEventListener('click', () => zipInput.click());
  tile.append(button);
  return tile;
}

async function render() {
  // Keep the two built-in launcher tiles visible even if app storage is slow or unavailable.
  grid.replaceChildren(createItchTile(), createAddTile());

  let apps;
  try {
    apps = await allApps();
  } catch (error) {
    emptyState.hidden = false;
    libraryBar.hidden = true;
    appCount.textContent = '';
    message('Your built-in store and import button are available, but the app library could not be read: ' + (error.message || 'storage error'));
    return;
  }

  grid.replaceChildren(createItchTile());
  emptyState.hidden = apps.length !== 0;
  libraryBar.hidden = apps.length === 0;
  appCount.textContent = `${apps.length} ${apps.length === 1 ? 'app' : 'apps'}`;

  for (const app of apps) {
    const card = document.createElement('article');
    card.className = 'app-card';

    const img = document.createElement('img');
    img.className = 'app-icon';
    img.alt = '';
    if (app.iconData) img.src = URL.createObjectURL(app.iconData);
    else if (app.remoteIcon) img.src = app.remoteIcon;
    else img.src = './assets/icons/icon-192.png';

    const name = document.createElement('p');
    name.className = 'app-name';
    name.textContent = app.name;

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const play = document.createElement('button');
    play.className = 'play-button';
    play.type = 'button';
    play.textContent = 'Play';
    play.addEventListener('click', async () => {
      try {
        message('Preparing ' + app.name + '…');
        await launchApp(app.id);
        showRunner();
        message('');
      } catch (error) {
        message(error.message || 'Could not launch this application.');
      }
    });

    const remove = document.createElement('button');
    remove.className = 'remove-button';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Remove ' + app.name);
    remove.addEventListener('click', async () => {
      if (confirm(`Remove “${app.name}” and its stored files?`)) {
        await deleteApp(app.id);
        await render();
        message('Application removed.');
      }
    });

    actions.append(play, remove);
    card.append(img, name, actions);
    grid.append(card);
  }

  // The import tile stays last; itch.io stays first and is never removable.
  grid.append(createAddTile());
}

zipInput.addEventListener('change', async () => {
  const file = zipInput.files?.[0];
  if (!file) return;
  try {
    message('Importing application…');
    const app = await importZip(file, (done, total) => message(`Extracting files ${done}/${total}…`));
    await render();
    message(`${app.name} installed successfully.`);
  } catch (error) {
    message(error.message || 'Import failed.');
  } finally {
    zipInput.value = '';
  }
});

window.addEventListener('popstate', () => {
  showHome();
});

(async () => {
  try {
    // Show the browser's native alert once per site storage profile. Clearing site data resets it.
    const introKey = 'html-launcher-intro-acknowledged-v1';
    if (!localStorage.getItem(introKey)) {
      window.alert('HTML Launcher keeps your imported projects on this device, so you can open and use them directly from your app library.');
      localStorage.setItem(introKey, 'yes');
    }

    // A fresh PWA launch always starts at home; the running iframe is never restored.
    history.replaceState({ view: 'home' }, '', location.pathname + location.search);
    await render();

    // Ask the browser to protect the launcher's IndexedDB data from routine storage eviction.
    if (navigator.storage?.persist) {
      try { await navigator.storage.persist(); } catch {}
    }

    if ('serviceWorker' in navigator) {
      const swUrl = new URL('./service-worker.js', location.href);
      const scope = new URL('./', location.href).pathname;
      const registration = await navigator.serviceWorker.register(swUrl, { scope });
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => {
          const timer = setTimeout(resolve, 5000);
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            clearTimeout(timer);
            resolve();
          }, { once: true });
        });
      }
      if (!navigator.serviceWorker.controller && registration.active) {
        message('Launcher is still activating its offline support. Reload once, then try launching an app.');
      }
    }
  } catch (error) {
    message('Startup error: ' + error.message);
  }
})();
