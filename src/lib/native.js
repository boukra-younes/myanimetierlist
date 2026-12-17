// Inside the iPhone and Android apps (Capacitor), the page is the live site, as on the web. Only what a phone app does
// differently is handled here, and only there: links to other sites open in an in-app browser sheet instead of
// replacing the app, and Android's back button closes what is open before leaving the app.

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
  const dialogs = doc.querySelectorAll('dialog[open]');
  if (dialogs.length) return dialogs[dialogs.length - 1].close(); // the same as its close button
  if (doc.querySelector('.avatar-menu')) return doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
  if (doc.fullscreenElement) return doc.exitFullscreen();
  const overlay = doc.querySelector('.overlay');
  if (overlay) return overlay.classList.remove('overlay');
  const main = doc.querySelector('main[data-view]');
  if (main && main.dataset.view !== 'editor') {
    const editor = [...doc.querySelectorAll('nav button')].find((b) => b.textContent.trim() === 'Editor');
    if (editor) return editor.click();
  }
  return leave();
}

export async function startNativeApp(win = window) {
  if (!isNativeApp(win)) return;
  const [{ Browser }, { App }] = await Promise.all([import('@capacitor/browser'), import('@capacitor/app')]);
  openLinksInApp(win, (url) => Browser.open({ url }));
  if (win.androidBridge) await App.addListener('backButton', () => goBack(win, () => App.minimizeApp()));
}
