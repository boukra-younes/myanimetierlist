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

  useEffect(() => {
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

  const value = useMemo(() => ({
    user, session, ws, list, dispatch, act, sync, storageKey: keyFor(user?.id),
    canUndo: !!history.past?.length, canRedo: !!history.future?.length,
    undo: () => rawDispatch({ type: 'undo', listId: list.id }), redo: () => rawDispatch({ type: 'redo', listId: list.id }),
  }), [user, session, ws, list, dispatch, act, sync, history]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
