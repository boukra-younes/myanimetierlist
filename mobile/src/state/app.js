// The app's state, as the website's Editor keeps it (src/App.jsx): the account, the workspace with undo, a local
// copy on the phone, and saving to the account. The reducers and the sync engine are the website's own files.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as api from '../../../src/lib/account.js';
import { initState, storeReducer } from '../../../src/lib/store.js';
import { keyFor, loadWorkspace, pref, saveWorkspace } from '../../../src/lib/storage.js';
import { createSync } from '../../../src/lib/syncEngine.js';
import { emptyWorkspace, mergeWorkspaces } from '../../../shared/schema.js';
import { useAiringOf } from '../../../src/lib/ongoing.js';
import { saveSnapshot, snapshotDue } from '../../../src/lib/snapshots.js';
import { createMalWriter } from '../../../src/lib/malWrite.js';
import { aniRemove, aniWrite, getToken, setToken } from '../../../src/lib/anilistSync.js';
import { STATUS_LABELS } from '../../../shared/schema.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

/** Who is logged in: null while asking, then { user } (user null when logged out), { offline } or { unavailable }. */
export function useAuth() {
  const [auth, setAuth] = useState(null);
  const [guest, setGuest] = useState(() => pref.get('guest') === '1');
  const refresh = useCallback(() => api.whoAmI().then(setAuth), []);
  useEffect(() => { refresh(); }, [refresh]);
  return {
    auth, guest, refresh,
    continueAsGuest: () => { pref.set('guest', '1'); setGuest(true); },
    signedIn: () => { pref.set('guest', ''); setGuest(false); return refresh(); },
    logout: async () => {
      const res = await api.logout().catch(() => null);
      if (res?.status === 200) { pref.set('guest', ''); setGuest(false); setAuth({ user: null }); }
      return res?.status === 200;
    },
  };
}

function boot(user) {
  const found = loadWorkspace(user?.id);
  let { ws } = found;
  if (user && !found.found && !found.unreadable) ws = mergeWorkspaces(emptyWorkspace(), loadWorkspace().ws);
  return ws;
}

export function AppProvider({ user, session, children }) {
  const [first] = useState(() => boot(user));
  useState(() => { if (user) pref.hydrate(first.prefs); });
  const [state, rawDispatch] = useReducer((s, a) => storeReducer(s, a), first, initState);
  const { ws } = state;
  useState(() => { pref.follow(user ? (key, value) => rawDispatch({ type: 'pref', key, value }) : null); });
  useEffect(() => () => pref.follow(null), []);
  const [sync, setSync] = useState({ status: user ? 'loading' : 'local' });
  const live = useRef({ ws });
  live.current.ws = ws;
  const engine = useRef(null);

  // Local copy first (with a snapshot now and then, for Backups), then the account.
  const savedWs = useRef(ws);
  useEffect(() => {
    if (savedWs.current !== ws && snapshotDue(keyFor(user?.id), savedWs.current, ws)) saveSnapshot(keyFor(user?.id), savedWs.current);
    savedWs.current = ws;
    saveWorkspace(user?.id, ws);
    engine.current?.changed();
  }, [ws, user]);

  useEffect(() => {
    if (!user) return undefined;
    const e = createSync({
      api: { load: api.loadRemote, save: api.saveRemote },
      getWorkspace: () => live.current.ws,
      applyWorkspace: (next) => { live.current.ws = next; rawDispatch({ type: 'replace', ws: next }); pref.hydrate(next.prefs); },
      onStatus: (status, detail) => setSync({ status, detail }),
    });
    engine.current = e;
    e.start().then(() => { for (const [key, value] of pref.unsynced(live.current.ws.prefs)) rawDispatch({ type: 'pref', key, value }); });
    // Back in the app: pick up changes made on other devices, and send what is waiting.
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') e.online(); });
    return () => { e.stop(); engine.current = null; sub.remove(); };
  }, [user]);

  const list = Object.values(ws.lists)[0];
  useAiringOf(useMemo(() => [...new Set([...Object.values(ws.lists).flatMap((l) => Object.keys(l.items)), ...Object.keys(ws.watchlist)])], [ws.lists, ws.watchlist]));
  const dispatch = useCallback((action) => rawDispatch(action), []);
  const act = useCallback((action) => rawDispatch({ type: 'board', listId: Object.values(live.current.ws.lists)[0].id, action }), []);
  const history = state.history[list.id] ?? { past: [], future: [] };

  // A short message at the bottom of the screen, as the website's toast.
  const [toast, setToast] = useState(null);
  const notify = useCallback((text, error = false) => setToast({ text, error, at: Date.now() }), []);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(null), toast.error ? 6000 : 3500); return () => clearTimeout(id); }, [toast]);

  // Changes to status, score and episodes go to MyAnimeList (and AniList after it), or to AniList alone: the website's writer.
  const wsRef = useRef(ws);
  wsRef.current = ws;
  const hasMal = !!user?.mal;
  const aniLive = useRef(!!user?.ani && !!getToken());
  useEffect(() => {
    if (!user?.ani) { setToken(''); aniLive.current = false; return; }
    if (getToken()) { aniLive.current = true; return; }
    api.anilistToken?.().then((tk) => { if (tk) { setToken(tk); aniLive.current = true; } }, () => {});
  }, [user]);
  const toAni = async (req) => {
    try {
      const body = req.remove ? await aniRemove(req.id, { everything: !!req.everything }) : await aniWrite(req.id, { status: req.status, score: req.score, progress: req.progress }, { onlyIfMissing: req.onlyIfMissing });
      return { status: 200, body };
    } catch (error) {
      if (error.expired) { setToken(''); aniLive.current = false; notify('Your AniList login expired. Link AniList again in Profile.', true); }
      return { status: error.expired ? 401 : 502, body: { error: error.message } };
    }
  };
  const [writer] = useState(() => createMalWriter({
    name: hasMal ? 'MyAnimeList' : 'AniList',
    post: async (req) => {
      if (!hasMal) return toAni(req);
      const res = await api.writeMal(req);
      if (res.status === 200 && aniLive.current && !res.body?.existing) toAni(req).then((r) => { if (r.status !== 200 && r.status !== 401) notify(`AniList was not updated: ${r.body.error}`, true); });
      return res;
    },
    current: (id) => Object.fromEntries(Object.values(wsRef.current.lists).filter((l) => l.items[id]).map((l) => [l.id, { status: l.items[id].status, score: l.items[id].score, progress: l.items[id].progress }])),
    apply: (id, byList) => {
      const action = { type: 'malEntry', id, byList };
      wsRef.current = storeReducer({ ws: wsRef.current, history: {} }, action).ws;
      rawDispatch(action);
    },
    notify: (...a) => notify(...a),
  }));
  const editMal = useMemo(() => (user ? (id, patch) => writer.write(id, patch) : undefined), [user, writer]);

  const addShow = useCallback((item, status = 'completed') => {
    const l = Object.values(wsRef.current.lists)[0];
    if (l.items[item.id]) return notify('Already in this list');
    const score = Object.values(wsRef.current.lists).find((x) => x.items[item.id])?.items[item.id].score ?? 0;
    const action = { type: 'board', listId: l.id, action: { type: 'addItems', items: [{ ...item, status, score }] } };
    rawDispatch(action);
    wsRef.current = storeReducer({ ws: wsRef.current, history: {} }, action).ws;
    if (wsRef.current.watchlist[item.id]) rawDispatch({ type: 'watch', id: item.id, remove: true });
    if (user) writer.write(item.id, { status });
    notify(`Added “${item.title}” to Unranked as ${STATUS_LABELS[status]}`);
  }, [user, writer, notify]);
  // Watch later: saves to Plan to Watch (never overwriting a MyAnimeList entry), or takes it off again.
  const watchLater = useCallback((show) => {
    if (wsRef.current.watchlist[show.id]) {
      rawDispatch({ type: 'watch', id: show.id, remove: true });
      if (user) writer.remove(show.id);
      notify(`Removed “${show.title}” from Plan to Watch`);
      return;
    }
    rawDispatch({ type: 'watch', id: show.id, show: { ...show, en: true } });
    if (user) writer.write(show.id, { status: 'plan_to_watch' }, { onlyIfMissing: true });
    notify(`Saved “${show.title}” to Plan to Watch`);
  }, [user, writer, notify]);
  const removeShow = useCallback((item) => {
    act({ type: 'remove', ids: [item.id] });
    if (user) writer.remove(item.id, { everything: true });
    notify(`Removed “${item.title}”`);
  }, [act, user, writer, notify]);

  // Details opens over any tab; a chart in Statistics or Profile can open the Library with filters set.
  const [details, setDetails] = useState(null);
  const [finished, setFinished] = useState(null);
  const [preset, setPreset] = useState(null);
  const drill = useCallback((filters) => { setPreset({ ...filters, at: Date.now() }); require('expo-router').router.navigate('/library'); }, []);

  const value = useMemo(() => ({
    user, session, ws, list, dispatch, act, sync, storageKey: keyFor(user?.id),
    notify, toast, editMal, addShow, watchLater, removeShow, details, openDetails: setDetails, finished, setFinished, preset, drill,
    canUndo: !!history.past?.length, canRedo: !!history.future?.length,
    undo: () => rawDispatch({ type: 'undo', listId: list.id }), redo: () => rawDispatch({ type: 'redo', listId: list.id }),
  }), [user, session, ws, list, dispatch, act, sync, history, notify, toast, editMal, addShow, watchLater, removeShow, details, finished, preset, drill]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
