// Every page has its own address (/library, /stats, …), through React Router. On top of it: an open dialog counts as
// one step in the history, so Back (or the phone's back gesture) closes it instead of leaving the page, and going back
// to a page returns to where it was scrolled.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

export const PATHS = { editor: '/', library: '/library', stats: '/stats', foryou: '/foryou', discover: '/discover', seasonal: '/seasonal', play: '/play', profile: '/profile', settings: '/settings', share: '/share' };

const ITEM_PAGES = ['anime', 'series']; // /anime/:id and /series/:id
/** Pages that open on top of the one they were asked for from, which stays as it was underneath. */
export const OVER = [...ITEM_PAGES, 'settings', 'share'];
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * The page an address shows, and what on it: which show or series, or which tab or game of a section (/stats/genres).
 * The tier list for an address that names no page.
 */
export function pageAt(pathname) {
  const [, name, part] = pathname.split('/');
  const id = ID.test(part ?? '') ? part : null;
  if (ITEM_PAGES.includes(name)) return id ? { view: name, id } : { view: 'editor', id: null };
  return Object.hasOwn(PATHS, name) && name !== 'editor' ? { view: name, id } : { view: 'editor', id: null };
}
export const viewAt = (pathname) => pageAt(pathname).view;
const pathOf = (view, id) => (id ? `/${view}/${id}` : PATHS[view]);

/** Addresses from before pages had paths of their own (/#library) still lead there; ones that name nothing go home. */
export function upgradeAddress(loc = location, hist = history) {
  const name = loc.hash.slice(1);
  const first = loc.pathname.split('/')[1];
  if (Object.hasOwn(PATHS, name)) hist.replaceState(hist.state, '', PATHS[name] + loc.search);
  else if (first && !Object.hasOwn(PATHS, first) && pageAt(loc.pathname).view === 'editor') hist.replaceState(hist.state, '', `/${loc.search}${loc.hash}`);
}

const SCROLL = 'atl:scroll';
const dialogs = []; // close functions of the open dialogs, the newest last
let going = false; // our own history.back() is on its way
let waiting = []; // moves asked for meanwhile
let leaving = null; // a page is to be left: what to do when there is none before it
let timer = null;

// Keeps one history step for all open dialogs together. Runs after React is done, so one dialog that replaces another
// does not count as closing.
function settle() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (going) return;
    const marked = !!history.state?.dialog;
    // The same page and key to the router, one step further along.
    if (dialogs.length) { if (!marked) history.pushState({ ...history.state, dialog: true, idx: (history.state?.idx ?? 0) + 1 }, ''); }
    else if (marked) { going = true; history.back(); }
    else if (leaving) {
      const home = leaving;
      leaving = null;
      if (history.state?.idx > 0) { going = true; history.back(); } else home();
    }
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

/** Back to the page before this one, once any dialog on it has closed. `home` runs when there is none. */
export function leavePage(home) {
  leaving = home;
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

/**
 * The page in the address: [{ view, id, data, key }, go]. `go(view, data, id)` opens one; `data` stays with that step
 * in the history, and `key` names the step.
 */
export function useRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  useState(() => { if (history.state?.dialog) history.replaceState({ ...history.state, dialog: false }, ''); }); // reloaded with a dialog open
  const { view, id } = pageAt(location.pathname);
  const key = `${location.key}${location.pathname}`;
  const at = useRef(key); // the step on screen
  const router = useRef(navigate);
  router.current = navigate;

  useEffect(() => {
    history.scrollRestoration = 'manual';
    const scrolled = () => { places.set(at.current, Math.round(scrollY)); };
    window.addEventListener('popstate', onPop);
    window.addEventListener('scroll', scrolled, { passive: true });
    window.addEventListener('pagehide', keep);
    return () => {
      keep();
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('scroll', scrolled);
      window.removeEventListener('pagehide', keep);
    };
  }, []);

  const go = useCallback((to, data = null, item = null, replace = false) => {
    if (going) { waiting.push(() => go(to, data, item, replace)); return; }
    const path = pathOf(to, item);
    const same = window.location.pathname === path && JSON.stringify(data) === JSON.stringify(history.state?.usr ?? null);
    if (same) { window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
    // From inside a dialog, the page takes the dialog's place in the history.
    router.current(path, { state: data, replace: replace || !!history.state?.dialog });
  }, []);

  // A new page starts at its top; one gone back to, where it was. What it shows may still be loading, so keep trying
  // for a moment, but never against the person's own scrolling.
  useLayoutEffect(() => {
    at.current = key;
    if (location.state?.stay && !places.has(key)) { places.set(key, Math.round(scrollY)); return undefined; } // another tab of the same page: stay where you are
    const top = places.get(key) ?? 0;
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
  }, [key]);

  return [{ view, id, data: location.state ?? null, key: location.key }, go];
}
