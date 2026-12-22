// Pages and dialogs that are downloaded when first needed, or a moment after the site is ready.
import { Component, Suspense, lazy, useState } from 'react';

const RELOADED = 'atl:reloaded-at';
const isMissingFile = (error) => /dynamically imported module|module script failed|Failed to fetch|preload CSS/i.test(error?.message ?? '');

// After an update of the site, a page still open asks for files that no longer exist: one reload brings the new ones.
class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) {
    if (!isMissingFile(error) || navigator.onLine === false) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 60_000) return; // tried just now
      sessionStorage.setItem(RELOADED, String(Date.now()));
    } catch { return; }
    location.reload();
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <p className="warning" role="alert">
        {isMissingFile(error) ? 'This part of the site could not be loaded. Check your connection.' : 'Something went wrong here. Your list is safe.'}{' '}
        <button onClick={() => location.reload()}>Reload</button>
      </p>
    );
  }
}

const all = [];

/** `load`: () => import(...). `fallback` is shown while the file is on its way. */
export function lazyPage(load, fallback = null) {
  let ready = null;
  let pending = null;
  const get = () => (pending ??= load().then((m) => { ready = m.default; return m; }, (error) => { pending = null; throw error; }));
  all.push(get);
  function Page(props) {
    const [View] = useState(() => ready ?? lazy(get)); // downloaded already: drawn at once, with no "Loading…" between
    return <Boundary><Suspense fallback={fallback}><View {...props} /></Suspense></Boundary>;
  }
  Page.preload = () => get().catch(() => {});
  return Page;
}

/** Downloads the remaining pages one by one while nothing else is going on, unless the person saves data. */
export function preloadPages(win = window) {
  if (win.navigator.connection?.saveData) return () => {};
  const idle = win.requestIdleCallback ?? ((fn) => win.setTimeout(fn, 200));
  let stopped = false;
  const next = (i) => { if (!stopped && i < all.length) idle(() => all[i]().then(() => next(i + 1), () => {})); };
  const timer = win.setTimeout(() => next(0), 1500);
  return () => { stopped = true; win.clearTimeout(timer); };
}
