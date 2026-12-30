import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { upgradeAddress } from './lib/route.js';
import { registerServiceWorker, watchInstall } from './lib/install.js';
import { forget } from './lib/session.js';
import { startNativeApp } from './lib/native.js';
import { captureToken, finishAnilistLogin } from './lib/anilistSync.js';
import './index.css';
// AniList sends the person back with a token in the address: log in (or link AniList) with it, then start again.
const aniToken = captureToken();
if (aniToken || new URLSearchParams(location.search).has('linked')) forget(); // the logins changed: ask the server before showing the list
upgradeAddress(); // after the token above, which also arrives after the #
watchInstall(); // before anything renders: the browser offers installing only once, early
registerServiceWorker();
startNativeApp().catch(() => { /* the page works the same without the app's extras */ });
// A link someone shared opens its list without any login.
const shared = /^[A-Za-z0-9_-]{10,16}$/.test(new URLSearchParams(location.search).get('share') ?? '') ? new URLSearchParams(location.search).get('share') : null;
const SharedList = lazy(() => import('./components/SharedList.jsx'));
const root = createRoot(document.getElementById('root'));
if (aniToken) {
  root.render(<p className="loading" role="status">Logging in with AniList…</p>);
  finishAnilistLogin(aniToken).then((next) => location.replace(next));
} else root.render(shared
  ? <Suspense fallback={<p className="loading" role="status">Loading…</p>}><SharedList id={shared} /></Suspense>
  // A page is drawn with the click or key that asks for it, so the next key press is already heard by it.
  : <BrowserRouter useTransitions={false}><App /></BrowserRouter>);
