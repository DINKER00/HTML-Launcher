import { getApp } from './database.js';

const frame = document.getElementById('appFrame');
let currentId = null;

function encodeProjectPath(path) {
  return path.split('/').map(segment => encodeURIComponent(segment)).join('/');
}

async function waitForController(registration) {
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;

  await new Promise(resolve => {
    const timer = setTimeout(resolve, 5000);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });

  const controller = navigator.serviceWorker.controller;
  if (!controller) {
    throw new Error('The launcher service worker is not controlling this page yet. Reload HTML Launcher once, then try again.');
  }
  return controller;
}

export async function launchApp(id) {
  const app = await getApp(id);
  if (!app) throw new Error('This application is no longer installed.');
  if (!app.entry) throw new Error('This application has no saved HTML entry point. Re-import its ZIP file.');

  if (!('serviceWorker' in navigator)) {
    throw new Error('This browser does not support the local application runner.');
  }

  const registration = await navigator.serviceWorker.ready;
  await waitForController(registration);

  // Build the virtual URL from the actual service-worker scope. This is important
  // for GitHub Pages project sites, which are hosted below /repository-name/.
  const projectRoot = new URL(`__html_apps/${encodeURIComponent(id)}/`, registration.scope);
  const appUrl = new URL(encodeProjectPath(app.entry), projectRoot);

  currentId = id;
  frame.src = appUrl.href;
}

export function stopApp() {
  currentId = null;
  frame.src = 'about:blank';
}

export function runningApp() {
  return currentId;
}
