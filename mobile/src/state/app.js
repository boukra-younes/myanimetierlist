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
import { STATUS_LABELS, newId } from '../../../shared/schema.js';
import { aniDeleteBatch, aniIds, aniSaveBatch, fetchAniList } from '../../../src/lib/anilistSync.js';
import { applySync, planSync, readPaired, savePaired } from '../../../src/lib/listSync.js';
import { syncTargets } from '../../../src/lib/malSync.js';
import { fetchCovers, fetchMalList, fetchTitles } from '../../../src/lib/mal.js';
import { getAiring, getRelations, toItem } from '../../../src/lib/anilist.js';
import { franchise } from '../../../src/lib/franchise.js';
import { planAlerts } from '../../../src/lib/alerts.js';
import { readCollections } from '../../../src/lib/collections.js';
import { dequeue, enqueue, readQueue, shift as shiftQueue, tidyQueue } from '../../../src/lib/queue.js';
import { scheduleEpisodeAlerts } from '../lib/alerts';
import { useSeries } from '../../../src/lib/useSeries.js';
import { byItem, collect, moveSeries, seriesBoard, unseenSequels } from '../../../src/lib/series.js';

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
  const [accountReady, setAccountReady] = useState(!user);
  const live = useRef({ ws });
  live.current.ws = ws;
  const engine = useRef(null);
  const setPrefEpochRef = useRef(null);
  const setAniReadyRef = useRef(null);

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
      applyWorkspace: (next) => { live.current.ws = next; rawDispatch({ type: 'replace', ws: next }); if (pref.hydrate(next.prefs)) setPrefEpochRef.current?.((n) => n + 1); },
      onStatus: (status, detail) => setSync({ status, detail }),
    });
    engine.current = e;
    e.start().then(() => { setAccountReady(true); for (const [key, value] of pref.unsynced(live.current.ws.prefs)) rawDispatch({ type: 'pref', key, value }); });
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
    api.anilistToken?.().then((tk) => { if (tk) { setToken(tk); aniLive.current = true; setAniReadyRef.current?.((n) => n + 1); } }, () => {});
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

  // Details opens over any tab; a chart in Statistics or Profile can open the Library with filters set.
  const [details, setDetails] = useState(null);
  const [finished, setFinished] = useState(null);
  const [preset, setPreset] = useState(null);
  const drill = useCallback((filters) => { setPreset({ ...filters, at: Date.now() }); require('expo-router').router.navigate('/library'); }, []);

  // Puts shows on the board. `main` is the one the person chose; the rest never overwrite their MAL entry.
  const addToBoard = (items, status, main) => {
    const l = Object.values(wsRef.current.lists)[0];
    const all = Object.values(wsRef.current.lists);
    const added = items.map((item) => ({ ...item, status, score: all.find((x) => x.items[item.id])?.items[item.id].score ?? 0 }));
    const action = { type: 'board', listId: l.id, action: { type: 'addItems', items: added } };
    rawDispatch(action);
    wsRef.current = storeReducer({ ws: wsRef.current, history: {} }, action).ws;
    for (const item of added) {
      if (wsRef.current.watchlist[item.id]) rawDispatch({ type: 'watch', id: item.id, remove: true });
      if (user) writer.write(item.id, { status }, { onlyIfMissing: item.id !== main });
    }
  };
  const saveLater = (show) => {
    rawDispatch({ type: 'watch', id: show.id, show: { ...show, en: true } });
    if (user) writer.write(show.id, { status: 'plan_to_watch' }, { onlyIfMissing: true });
  };
  const unsave = useCallback((id) => {
    rawDispatch({ type: 'watch', id, remove: true });
    if (user) writer.remove(id);
  }, [user, writer]);
  const onAList = (id) => Object.values(wsRef.current.lists).some((l) => l.items[id]);

  // Sequels and prequels are looked up after an add or a save, then offered; nothing is added without a yes.
  const [related, setRelated] = useState([]);
  const [looking, setLooking] = useState([]);
  const [malIds, setMalIds] = useState(() => new Set());
  const [malPlanned, setMalPlanned] = useState([]);
  const malIdsRef = useRef(malIds);
  malIdsRef.current = malIds;
  const returnTo = useRef(new Set());
  const goBack = (ticket, id) => { if (returnTo.current.delete(ticket)) setDetails(id); };
  const offerRelatives = useCallback(async (root, status, quiet = false, back = false) => {
    const ticket = quiet ? null : newId();
    if (back) returnTo.current.add(ticket);
    if (ticket) { setDetails(null); setRelated((q) => [...q, { ticket, root, status, loading: true }]); }
    else setLooking((l) => [...l, root.title]);
    const settle = (row) => setRelated((q) => (ticket ? q.flatMap((r) => (r.ticket !== ticket ? [r] : row ? [{ ...r, ...row, loading: false }] : [])) : row ? [...q, { root, status, ...row }] : q));
    try {
      const found = await franchise(root.id, getRelations);
      const have = new Set([...Object.values(wsRef.current.lists).flatMap((l) => Object.keys(l.items)), ...Object.keys(wsRef.current.watchlist), ...malIdsRef.current]);
      const watched = new Set([...Object.values(wsRef.current.lists).flatMap((l) => Object.keys(l.items)), ...(status ? [root.id] : [])]);
      const fresh = (x) => !have.has(x.id) && !x.versionOf?.some((id) => watched.has(id));
      const chain = [...found.main, ...found.upcoming].filter(fresh);
      const choices = status ? found.extras.filter((c) => fresh(c.show)) : [];
      if (chain.length || choices.length) { if (!ticket) setDetails(null); settle({ chain, choices }); }
      else { settle(null); goBack(ticket, root.id); if (!quiet) notify(`No new sequels or prequels for “${root.title}”`); }
    } catch {
      settle(null); goBack(ticket, root.id);
      notify(`Could not look up the sequels and prequels of “${root.title}”. Try again in a minute.`, true);
    }
    setLooking((l) => l.filter((x) => x !== root.title));
  }, [notify]);
  const offerRemoval = useCallback(async (roots) => {
    const label = roots.length === 1 ? roots[0].title : `${roots.length} removed shows`;
    setLooking((l) => [...l, label]);
    try {
      const rows = new Map();
      for (const root of roots.slice(0, 15)) {
        const found = await franchise(root.id, getRelations);
        const chain = [...found.main, ...found.upcoming, ...found.extras.filter((c) => c.kind === 'Sequel' || c.kind === 'Prequel').map((c) => c.show)];
        for (const show of chain) {
          const saved = wsRef.current.watchlist[show.id];
          if (saved && !onAList(show.id) && !roots.some((r) => r.id === show.id)) rows.set(show.id, { show: { ...show, title: saved.title } });
        }
      }
      if (rows.size) { setDetails(null); setRelated((q) => [...q, { mode: 'remove', root: { id: roots[0].id, title: label }, rows: [...rows.values()] }]); }
      else notify(`Removed. No sequels or prequels of ${label} are on Plan to Watch.`);
    } catch { notify(`Removed. Could not look up the sequels and prequels of ${label}.`, true); }
    setLooking((l) => l.filter((x) => x !== label));
  }, [notify]);
  const closeRelated = () => { const top = related[0]; setRelated((q) => q.slice(1)); if (top) goBack(top.ticket, top.root.id); };

  const addShow = useCallback((item, status = 'completed', back = false) => {
    if (Object.values(wsRef.current.lists)[0].items[item.id]) return notify('Already in this list');
    addToBoard([item], status, item.id);
    notify(`Added “${item.title}” to Unranked as ${STATUS_LABELS[status]}`);
    offerRelatives(item, status, false, back);
  }, [user, writer, notify, offerRelatives]); // eslint-disable-line react-hooks/exhaustive-deps
  // Watch later: saves to Plan to Watch (never overwriting a MyAnimeList entry), or takes it off again.
  const watchLater = useCallback((show, ask = true) => {
    if (wsRef.current.watchlist[show.id]) {
      unsave(show.id);
      notify(user ? `Removed “${show.title}” from Plan to Watch and ${[user.mal && 'MyAnimeList', user.ani && 'AniList'].filter(Boolean).join(' and ')}` : `Removed “${show.title}” from Plan to Watch`);
      if (ask) offerRemoval([show]);
      return;
    }
    saveLater(show);
    notify(`Saved “${show.title}” to Plan to Watch`);
    if (ask) offerRelatives(show, null, ask === 'quiet');
  }, [user, writer, notify, unsave, offerRelatives, offerRemoval]); // eslint-disable-line react-hooks/exhaustive-deps
  const removeShow = useCallback((item) => {
    act({ type: 'remove', ids: [item.id] });
    if (user) writer.remove(item.id, { everything: true });
    setDetails(null);
    offerRemoval([item]);
  }, [act, user, writer, offerRemoval]);
  // The answer to a sequel question: the chosen ones go on the board with the status, or are saved for later.
  const takeRelated = useCallback((later, seen, status) => {
    later.forEach(saveLater);
    if (seen.length) addToBoard(seen.map(toItem), status, null);
    notify([later.length && `${later.length} added to Plan to Watch`, seen.length && `${seen.length} added to your list`].filter(Boolean).join(', '));
  }, [user, writer, notify]); // eslint-disable-line react-hooks/exhaustive-deps
  const dropRelated = useCallback((rows) => {
    const gone = rows.filter((r) => !onAList(r.show.id));
    gone.forEach((r) => unsave(r.show.id));
    notify(`Removed ${gone.length} more from Plan to Watch`);
  }, [unsave, notify]); // eslint-disable-line react-hooks/exhaustive-deps

  // Preferences kept with the account: Up next and the person's own lists.
  const [prefEpoch, setPrefEpoch] = useState(0);
  setPrefEpochRef.current = setPrefEpoch;
  const [queued, setQueued] = useState(() => readQueue(pref.get('queue')));
  const upNext = useMemo(() => tidyQueue(queued, ws.watchlist), [queued, ws.watchlist]);
  const setQueue = useCallback((next) => { setQueued(next); pref.set('queue', JSON.stringify(next)); }, []);
  const [collections, setCollections] = useState(() => readCollections(pref.get('collections')));
  const saveCollections = useCallback((next) => { setCollections(next); pref.set('collections', JSON.stringify(next)); }, []);
  const [alerts, setAlerts] = useState(() => pref.get('alerts') === '1');
  const setAlertsOn = useCallback((on) => { setAlerts(on); pref.set('alerts', on ? '1' : ''); }, []);
  useEffect(() => {
    if (!prefEpoch) return;
    setQueued(readQueue(pref.get('queue')));
    setCollections(readCollections(pref.get('collections')));
    setAlerts(pref.get('alerts') === '1');
  }, [prefEpoch]);
  const queueShows = useCallback((ids) => {
    const next = enqueue(upNext, ids);
    setQueue(next);
    const added = next.length - upNext.length;
    notify(added ? `Added ${added} to Up next` : 'Up next is full or already has them');
  }, [upNext, setQueue, notify]);
  const queue = useMemo(() => ({
    ids: upNext, set: setQueue, add: queueShows,
    remove: (id) => setQueue(dequeue(upNext, id)),
    shift: (id, by) => setQueue(shiftQueue(upNext, id, by)),
    start: (show) => { addToBoard([{ ...show }], 'watching', show.id); notify(`Started “${show.title}”`); },
  }), [upNext, setQueue, queueShows, notify]); // eslint-disable-line react-hooks/exhaustive-deps

  // Series: one card per series on the board (a list setting) and in the Library (a preference), the parts of one
  // series in a sheet, and the sequels of watched shows that are nowhere on the list.
  const [libSeries, setLibSeriesState] = useState(() => pref.get('lib-series') === '1');
  const setLibSeries = useCallback((on) => { setLibSeriesState(on); pref.set('lib-series', on ? '1' : ''); }, []);
  const [seriesOpen, setSeriesOpen] = useState(null);
  const grouped = !!list.settings.series;
  const seriesIds = useMemo(() => [...Object.keys(list.items), ...Object.keys(ws.watchlist)], [list.items, ws.watchlist]);
  const { series, records: seriesRecords, busy: seriesBusy, error: seriesError } = useSeries(seriesIds, grouped || libSeries || !!seriesOpen, list.same);
  const board = useMemo(() => (grouped && series ? seriesBoard(list, series) : list), [grouped, series, list]);
  const { partsOf, keyOf } = useMemo(() => {
    const parts = {}; const key = {};
    if (!grouped || !series) return { partsOf: parts, keyOf: key };
    for (const members of collect([...Object.keys(list.items)], series, (id) => list.items[id], list.same)) {
      const n = byItem(members, list.same).length;
      for (const id of members) { parts[id] = n; key[id] = members[0]; }
    }
    return { partsOf: parts, keyOf: key };
  }, [grouped, series, list.items, list.same]);
  const readSkipped = () => { try { const v = JSON.parse(pref.get('seq-skip') || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
  const [skippedSequels, setSkippedSequels] = useState(readSkipped);
  const [seenSequels, setSeenSequels] = useState(() => pref.get('seq-seen') ?? '');
  useEffect(() => {
    if (!prefEpoch) return;
    setLibSeriesState(pref.get('lib-series') === '1');
    setSeenSequels(pref.get('seq-seen') ?? '');
    setSkippedSequels(readSkipped());
  }, [prefEpoch]);
  const newSequels = useMemo(
    () => (seriesRecords ? unseenSequels(list, seriesRecords, new Set([...Object.keys(ws.watchlist), ...Object.keys(ws.dismissed), ...skippedSequels])) : []),
    [seriesRecords, list, ws.watchlist, ws.dismissed, skippedSequels],
  );
  const sequelKey = newSequels.map((x) => x.to).sort().join(',');
  const sequels = useMemo(() => ({
    found: newSequels, show: newSequels.length > 0 && sequelKey !== seenSequels,
    later: () => { pref.set('seq-seen', sequelKey); setSeenSequels(sequelKey); },
    skip: (ids) => { const next = [...new Set([...skippedSequels, ...ids])].slice(-500); pref.set('seq-skip', JSON.stringify(next)); setSkippedSequels(next); },
  }), [newSequels, sequelKey, seenSequels, skippedSequels]);
  // A move on the board: with one card per series, the whole series moves.
  const move = useCallback((ids, to, before = null) => {
    if (board === list) return act({ type: 'move', ids, to, before });
    const layout = moveSeries(board, ids, to, before);
    if (layout) act({ type: 'seriesLayout', layout });
  }, [board, list, act]);
  // Details can send a show to the board to be placed: the board picks it up.
  const [pick, setPick] = useState(null);

  // MyAnimeList (and AniList) are read when the app opens, after the account copy has arrived.
  const [mal, setMal] = useState({ busy: '' });
  const loading = useRef(false);
  const syncing = useRef(false);
  const syncLists = useCallback(async (plan, unmatched) => {
    if (syncing.current) return;
    syncing.current = true;
    const token = getToken();
    const result = await applySync(plan, {
      ani: { ids: (ids) => aniIds(ids, token), save: (part) => aniSaveBatch(part, token), remove: (part) => aniDeleteBatch(part, token) },
      writeMal: api.writeMal,
      onProgress: (n, total) => setMal((m) => ({ ...m, syncing: n < total ? `Syncing MyAnimeList and AniList… ${n} of ${total}` : '' })),
      onWait: () => setMal((m) => ({ ...m, syncing: `${m.syncing?.replace(/ · AniList asked.*$/, '') ?? 'Syncing'} · AniList asked to slow down, going on in a minute` })),
    });
    syncing.current = false;
    savePaired(user.id, result.paired);
    setMal((m) => ({ ...m, syncing: '' }));
    if (result.error?.expired) { setToken(''); aniLive.current = false; return notify('Your AniList login expired. Link AniList again in Profile.', true); }
    const parts = [result.toAni && `${result.toAni} to AniList`, result.toMal && `${result.toMal} to MyAnimeList`, result.removed && `${result.removed} removed`].filter(Boolean);
    if (result.error) notify(`Sync stopped: ${result.error.message}${parts.length ? ` (copied ${parts.join(', ')})` : ''}`, true);
    else if (parts.length) notify(`MyAnimeList and AniList synced: ${parts.join(', ')}${result.missing ? `. ${result.missing} shows are not on AniList` : ''}`);
    if (unmatched && !pref.get('ani-unmatched-told')) {
      pref.set('ani-unmatched-told', '1');
      notify(`${unmatched} shows on your AniList are not on MyAnimeList, so they stay on AniList only`);
    }
  }, [user, notify]);
  const loadMal = useCallback(async () => {
    const username = user ? null : pref.get('username');
    const withAni = !!user?.ani && !!getToken();
    if ((!user && !username) || loading.current || (user && !hasMal && !withAni)) return;
    const boards = Object.keys(syncTargets(wsRef.current)).length > 0;
    if (!boards && !withAni) return;
    loading.current = true;
    setMal((m) => ({ syncing: m.syncing, busy: hasMal || !user ? 'Loading your MyAnimeList…' : 'Loading your AniList…' }));
    try {
      const [malItems, aniList] = await Promise.all([
        hasMal || !user ? fetchMalList(username, (busy) => setMal((m) => ({ ...m, busy }))) : null,
        withAni ? fetchAniList(user.ani.id, getToken()) : null,
      ]);
      let items = malItems ?? aniList.items;
      if (malItems && aniList) {
        const plan = planSync(malItems, aniList.items, readPaired(user.id));
        items = plan.merged;
        if (plan.toAni.length + plan.toMal.length + plan.delAni.length + plan.delMal.length) syncLists(plan, aniList.unmatched);
        else savePaired(user.id, new Set(plan.both));
      }
      const before = wsRef.current;
      const action = { type: 'malSync', items, targets: syncTargets(before), skip: writer.pending() };
      const added = Object.keys(action.targets).reduce((n, id) => {
        const after = storeReducer({ ws: before, history: {} }, action).ws.lists[id];
        return n + (after ? Object.keys(after.items).length - Object.keys(before.lists[id].items).length : 0);
      }, 0);
      if (boards) rawDispatch(action);
      setMalIds(new Set(items.map((i) => i.id)));
      setMalPlanned(items.filter((i) => i.status === 'plan_to_watch').map((i) => ({ id: i.id, title: i.title })));
      setMal((m) => ({ ...m, busy: '' }));
      if (added && boards) notify(`Loaded ${added} new anime from ${malItems ? 'MyAnimeList' : 'AniList'}`);
    } catch (error) {
      if (error.expired) { setToken(''); aniLive.current = false; notify('Your AniList login expired. Link AniList again in Profile.', true); }
      setMal((m) => ({ ...m, busy: '', error: error.message }));
    }
    loading.current = false;
  }, [user, hasMal, writer, notify, syncLists]);
  const [aniReady, setAniReady] = useState(0);
  setAniReadyRef.current = setAniReady;
  useEffect(() => { if (accountReady) loadMal(); }, [accountReady, loadMal, aniReady]);
  const importItems = useCallback(async (items) => {
    const l = Object.values(wsRef.current.lists)[0];
    act({ type: 'addItems', items });
    notify(`Imported ${items.length} anime`);
    const missing = items.filter((i) => !i.img && !l.items[i.id]?.img).map((i) => i.id);
    try { await fetchCovers(missing, (metaById) => rawDispatch({ type: 'meta', listId: l.id, metaById })); }
    catch { notify('Covers could not be loaded; showing titles only', true); }
  }, [act, notify]);

  // Phone notifications: when the app opens, the next episodes of what is being watched are planned again.
  const watchingIds = Object.values(list.items).filter((i) => i.status === 'watching').map((i) => i.id).sort().join();
  useEffect(() => {
    if (!alerts || !accountReady) return;
    const watching = Object.values(list.items).filter((i) => i.status === 'watching');
    if (!watching.length) { scheduleEpisodeAlerts([]).catch(() => {}); return; }
    getAiring(watching.map((i) => i.id)).then((airing) => scheduleEpisodeAlerts(planAlerts(watching, airing))).catch(() => {});
  }, [alerts, accountReady, watchingIds]); // eslint-disable-line react-hooks/exhaustive-deps
  // Shows saved under Japanese names get their English ones, a batch at a time.
  const titling = useRef(false);
  useEffect(() => {
    if (!accountReady || pref.get('titles') === '2') return;
    pref.set('titles', '2');
    rawDispatch({ type: 'recheckTitles' });
  }, [accountReady]);
  const untitled = [...new Set([...Object.values(ws.lists).flatMap((l) => Object.values(l.items)), ...Object.values(ws.watchlist)].filter((i) => !i.en).map((i) => i.id))];
  useEffect(() => {
    if (!accountReady || mal.busy || titling.current || !untitled.length) return;
    titling.current = true;
    fetchTitles(untitled.slice(0, 50)).then((byId) => { titling.current = false; rawDispatch({ type: 'titles', byId }); }, () => {});
  }, [accountReady, mal.busy, untitled.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({
    user, session, ws, list, dispatch, act, sync, storageKey: keyFor(user?.id),
    notify, toast, editMal, addShow, watchLater, removeShow, details, openDetails: setDetails, finished, setFinished, preset, drill,
    related, closeRelated, takeRelated, dropRelated, unsave, looking, mal, loadMal, importItems, malIds, malPlanned, queue, collections, saveCollections, alerts, setAlerts: setAlertsOn,
    libSeries, setLibSeries, seriesOpen, setSeriesOpen, series, seriesBusy: seriesError || seriesBusy, board, partsOf, keyOf, sequels, move, pick, setPick, saveLater, offerRelatives, offerRemoval, writerRemove: (id) => writer.remove(id, { everything: true }),
    canUndo: !!history.past?.length, canRedo: !!history.future?.length,
    undo: () => rawDispatch({ type: 'undo', listId: list.id }), redo: () => rawDispatch({ type: 'redo', listId: list.id }),
  }), [user, session, ws, list, dispatch, act, sync, history, notify, toast, editMal, addShow, watchLater, removeShow, details, finished, preset, drill, related, closeRelated, takeRelated, dropRelated, unsave, looking, mal, loadMal, importItems, malIds, malPlanned, queue, collections, saveCollections, alerts, setAlertsOn, libSeries, setLibSeries, seriesOpen, series, seriesBusy, seriesError, board, partsOf, keyOf, sequels, move, pick]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
