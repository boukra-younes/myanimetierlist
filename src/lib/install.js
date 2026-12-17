import { useEffect, useState } from 'react';
import { isNativeApp } from './native.js';

// Installing the app. Chrome, Edge and Android offer their own install prompt, handed over once in
// `beforeinstallprompt`; it is kept here so a button can open it later. iPhone and iPad have no prompt: the person
// uses Share, then Add to Home Screen. Firefox and desktop Safari get a short note instead.
let offer = null;
let installed = false;
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn());

export function watchInstall(win = window) {
  win.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); offer = event; tell(); });
  win.addEventListener('appinstalled', () => { offer = null; installed = true; tell(); });
}

/** Opens the browser's own install prompt. True when the person accepted. */
export async function promptInstall() {
  if (!offer) return false;
  const event = offer;
  offer = null; // a prompt can be shown only once
  tell();
  await event.prompt();
  const choice = await event.userChoice.catch(() => null);
  if (choice?.outcome === 'accepted') { installed = true; tell(); return true; }
  return false;
}

/** How this browser installs: 'prompt' (a button works), 'ios' (Share > Add to Home Screen), 'installed', 'other',
 *  or 'native' inside the iPhone and Android apps, which are already installed and have nothing to offer. */
export function installWay(win = window) {
  if (isNativeApp(win)) return 'native';
  const standalone = win.matchMedia?.('(display-mode: standalone)').matches || win.navigator.standalone === true;
  if (installed || standalone) return 'installed';
  if (offer) return 'prompt';
  const ua = win.navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && win.navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
}

export function useInstall() {
  const [way, setWay] = useState(installWay);
  useEffect(() => {
    const update = () => setWay(installWay());
    listeners.add(update);
    update();
    return () => { listeners.delete(update); };
  }, []);
  return way;
}

export function registerServiceWorker(win = window) {
  if (!('serviceWorker' in win.navigator) || !import.meta.env.PROD) return;
  win.addEventListener('load', () => { win.navigator.serviceWorker.register('/sw.js').catch(() => { /* the site works the same without it */ }); });
}
