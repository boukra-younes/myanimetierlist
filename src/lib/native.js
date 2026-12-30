// Inside the iPhone and Android apps (Capacitor), the page is the live site, as on the web. Only what a phone app does
// differently is handled here, and only there: links to other sites open in an in-app browser sheet instead of
// replacing the app, Android's back button closes what is open before leaving the app, and MyAnimeList login runs in
// the browser sheet, where Google sign-in works, then comes back to the app (see server/auth.js).

import { forget } from './session.js';

const APP_SCHEME = 'com.myanimetierlist.app';
const LOGIN_KEY = 'atl:app-login';
const LOGIN_FROM_BUILD = 2; // app builds before this cannot receive the link back, so they log in in place
let loginInBrowser = null;

/** Starts the app's login in the browser sheet. False on the website and in older apps: they log in in place. */
export function startAppLogin(link = false) {
  if (!loginInBrowser) return false;
  loginInBrowser(link);
  return true;
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256 = async (win, text) => base64url(new Uint8Array(await win.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** The link back from the browser: posts its code with the secret kept here, then reloads logged in. */
export async function finishAppLogin(win, url, closeBrowser) {
  let link;
  try { link = new URL(url); } catch { return; }
  if (link.protocol !== `${APP_SCHEME}:` || link.hostname !== 'login') return;
  const verifier = win.localStorage.getItem(LOGIN_KEY);
  if (!verifier) return; // not a login this app started, or one already finished
  win.localStorage.removeItem(LOGIN_KEY);
  forget(); // the logins may have changed
  await closeBrowser();
  const code = link.searchParams.get('code');
  const done = code && await win.fetch('/api/callback', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier }),
  }).then((r) => r.ok, () => false);
  win.location.replace(done ? '/' : '/?login=failed');
}

/** True inside the iPhone or Android app: their native side adds this bridge before the page loads. */
export const isNativeApp = (win = window) => !!(win.androidBridge || win.webkit?.messageHandlers?.bridge);

/** Opens other sites' links (trailers, MyAnimeList pages) in the in-app browser sheet. */
export function openLinksInApp(win, open) {
  win.document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const url = new URL(link.href, win.location.href);
    if (!/^https?:$/.test(url.protocol) || url.origin === win.location.origin) return;
    event.preventDefault();
    open(url.href);
  });
}

/** What Android's back button does, in order: the first that applies. */
export function goBack(win, leave) {
  const doc = win.document;
  const dialogs = doc.querySelectorAll('.dlg');
  if (dialogs.length) return dialogs[dialogs.length - 1].querySelector('.dialog-body > header [aria-label="Close"]')?.click(); // its close button
  if (doc.querySelector('.avatar-menu')) return doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
  if (doc.fullscreenElement) return doc.exitFullscreen();
  const overlay = doc.querySelector('.overlay');
  if (overlay) return overlay.classList.remove('overlay');
  const main = doc.querySelector('main[data-view]');
  if (main && main.dataset.view !== 'editor') {
    if (win.history.state?.idx > 0) return win.history.back(); // the page before this one
    const editor = [...doc.querySelectorAll('nav a')].find((a) => a.textContent.trim() === 'Editor');
    if (editor) return editor.click(); // opened here directly: the tier list
  }
  return leave();
}

const linked = []; // who wants to know what a widget opened
let missed = null; // a link that came before anyone did
/** Calls `run(url)` for links into the app, also one that opened it a moment ago. Returns how to stop. */
export function onAppLink(run) {
  linked.push(run);
  if (missed) { const url = missed; missed = null; run(url); }
  return () => { linked.splice(linked.indexOf(run), 1); };
}
const LINK_SEEN = 'atl:app-link';
function openedBy(win, url) {
  if (!url?.startsWith(`${APP_SCHEME}://open`)) return;
  // The app keeps telling which link opened it, also after a reload: each one counts once.
  try { if (win.sessionStorage.getItem(LINK_SEEN) === url) return; win.sessionStorage.setItem(LINK_SEEN, url); } catch { /* storage blocked */ }
  if (linked.length) linked.forEach((run) => run(url)); else missed = url;
}

export async function startNativeApp(win = window) {
  if (!isNativeApp(win)) return;
  const [{ Browser }, { App }] = await Promise.all([import('@capacitor/browser'), import('@capacitor/app')]);
  openLinksInApp(win, (url) => Browser.open({ url }));
  if (win.androidBridge) await App.addListener('backButton', () => goBack(win, () => App.minimizeApp()));

  const info = await App.getInfo().catch(() => null);
  if (!(Number(info?.build) >= LOGIN_FROM_BUILD)) return;
  loginInBrowser = async (link) => {
    const verifier = base64url(win.crypto.getRandomValues(new Uint8Array(32)));
    win.localStorage.setItem(LOGIN_KEY, verifier);
    await Browser.open({ url: `${win.location.origin}/api/login?app=${await sha256(win, verifier)}${link ? '&link=1' : ''}` });
  };
  const finish = (url) => { openedBy(win, url); return finishAppLogin(win, url, () => Browser.close().catch(() => {})); };
  await App.addListener('appUrlOpen', ({ url }) => finish(url));
  const launch = await App.getLaunchUrl().catch(() => null); // the app was closed while the browser was open
  if (launch?.url) await finish(launch.url);
}

const ALERTS_FROM_BUILD = 3; // the build that carries the notification plugin
const ANILIST_FROM_BUILD = 4; // the build that lets AniList's login page open inside the app

/** AniList's login works on the website, and in app builds that let its page open inside the app. */
export async function anilistLoginAvailable(win = window) {
  if (!isNativeApp(win)) return true;
  try {
    const { App } = await import('@capacitor/app');
    return Number((await App.getInfo()).build) >= ANILIST_FROM_BUILD;
  } catch { return false; }
}

/** True in a phone app new enough to show notifications. */
export async function alertsAvailable(win = window) {
  if (!isNativeApp(win)) return false;
  try {
    const { App } = await import('@capacitor/app');
    return Number((await App.getInfo()).build) >= ALERTS_FROM_BUILD;
  } catch { return false; }
}

/**
 * Replaces the planned episode notifications. `ask` lets it show the phone's permission question (only when the person
 * has just turned alerts on). Returns 'ok', 'denied', or 'unavailable'.
 */
export async function scheduleEpisodeAlerts(plan, { ask = false, win = window } = {}) {
  if (!(await alertsAvailable(win))) return 'unavailable';
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  let { display } = await LocalNotifications.checkPermissions();
  if (display !== 'granted' && ask) ({ display } = await LocalNotifications.requestPermissions());
  if (display !== 'granted') return 'denied';
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications });
  if (plan.length) await LocalNotifications.schedule({ notifications: plan.map((p) => ({ id: p.id, title: p.title, body: p.body, schedule: { at: new Date(p.at), allowWhileIdle: true } })) });
  return 'ok';
}
