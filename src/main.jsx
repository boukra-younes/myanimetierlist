import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { registerServiceWorker, watchInstall } from './lib/install.js';
import { startNativeApp } from './lib/native.js';
import { captureToken, finishAnilistLogin } from './lib/anilistSync.js';
import './styles.css';
// AniList sends the person back with a token in the address: log in (or link AniList) with it, then start again.
const aniToken = captureToken();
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
  : <App />);
