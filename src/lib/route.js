// Pages in the address bar: /#library, /#stats, … (the tier list has no hash). Back and forward move between them,
// a reload stays on the page, and going back returns to where it was scrolled. An open dialog counts as one step,
// so Back (or the phone's back gesture) closes it instead of leaving the page.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const SCROLL = 'atl:scroll';
const dialogs = []; // close functions of the open dialogs, the newest last
let going = false; // our own history.back() is on its way
let waiting = []; // moves asked for meanwhile
let timer = null;

const newKey = () => Math.random().toString(36).slice(2, 10);
const base = () => location.pathname + location.search;

// Keeps one history step for all open dialogs together. Runs after React is done, so one dialog that replaces another
// does not count as closing.
function settle() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (going) return;
    const marked = !!history.state?.dialog;
    if (dialogs.length && !marked) history.pushState({ ...history.state, dialog: true }, '');
    else if (!dialogs.length && marked) { going = true; history.back(); }
  }, 0);
}

function onPop(event) {
  const own = going;
  going = false;
  if (!own && dialogs.length && !event.state?.dialog) dialogs.at(-1)();
  const next = waiting;
  waiting = [];
  next.forEach((move) => move());
  settle();
}

/** Registers an open dialog; returns the function that takes it off again. */
export function openDialog(close) {
  dialogs.push(close);
  settle();
  return () => { dialogs.splice(dialogs.indexOf(close), 1); settle(); };
}

const places = (() => { try { return new Map(JSON.parse(sessionStorage.getItem(SCROLL) ?? '[]')); } catch { return new Map(); } })();
const keep = () => { try { sessionStorage.setItem(SCROLL, JSON.stringify([...places].slice(-50))); } catch { /* storage blocked */ } };

/** The page in the address: [{ view, data }, go]. `go(view, data)` opens one; `data` stays with that step in the history. */
export function useRoute(views) {
  const read = useCallback(() => {
    const name = location.hash.slice(1);
    let state = history.state;
    if (!state?.key) { state = { ...state, key: newKey() }; history.replaceState(state, ''); }
    return { view: views.includes(name) ? name : views[0], data: state.data ?? null, key: state.key };
  }, [views]);
  const [route, setRoute] = useState(() => {
    if (history.state?.dialog) history.replaceState({ ...history.state, dialog: false }, ''); // reloaded with a dialog open
    return read();
  });
  const live = useRef(route);

  useEffect(() => {
    history.scrollRestoration = 'manual';
    const pop = (event) => {
      onPop(event);
      const next = read();
      if (next.key === live.current.key) return; // only a dialog closed
      live.current = next;
      setRoute(next);
    };
    const scrolled = () => { places.set(live.current.key, Math.round(scrollY)); };
    window.addEventListener('popstate', pop);
    window.addEventListener('scroll', scrolled, { passive: true });
    window.addEventListener('pagehide', keep);
    return () => {
      keep();
      window.removeEventListener('popstate', pop);
      window.removeEventListener('scroll', scrolled);
      window.removeEventListener('pagehide', keep);
    };
  }, [read]);

  const go = useCallback((view, data = null) => {
    if (going) { waiting.push(() => go(view, data)); return; }
    const same = view === live.current.view && JSON.stringify(data) === JSON.stringify(live.current.data);
    if (same) { window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
    const state = { key: newKey(), data };
    // From inside a dialog, the page takes the dialog's place in the history.
    history[history.state?.dialog ? 'replaceState' : 'pushState'](state, '', base() + (view === views[0] ? '' : `#${view}`));
    live.current = { view, data, key: state.key };
    setRoute(live.current);
  }, [views]);

  // A new page starts at its top; one gone back to, where it was. What it shows may still be loading, so keep trying
  // for a moment, but never against the person's own scrolling.
  useLayoutEffect(() => {
    const top = places.get(route.key) ?? 0;
    window.scrollTo(0, top);
    if (!top) return undefined;
    let frame = 0;
    const until = performance.now() + 2500;
    let still = 0; // since when it has stayed there: long lists measure their rows and shift a little at first
    const stop = () => cancelAnimationFrame(frame);
    const again = () => {
      const now = performance.now();
      if (now > until || (still && now - still > 400)) return;
      if (Math.abs(scrollY - top) < 2) still ||= now;
      else { still = 0; window.scrollTo(0, top); }
      frame = requestAnimationFrame(again);
    };
    frame = requestAnimationFrame(again);
    for (const kind of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(kind, stop, { once: true, passive: true });
    return () => { stop(); for (const kind of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.removeEventListener(kind, stop); };
  }, [route.key]);

  return [route, go];
}
