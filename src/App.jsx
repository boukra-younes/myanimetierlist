import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { emptyWorkspace, mergeWorkspaces, rankedCount, migrateAny, newId, STATUS_LABELS } from '../shared/schema.js';
import Login from './components/Login.jsx';
import AvatarMenu from './components/Avatar.jsx';
import NavBar from './components/NavBar.jsx';
import Dialog from './components/Dialog.jsx';
import { SheetGroup } from './components/Options.jsx';
import { ICON_BUTTON } from './lib/ui.js';
import { usePhone } from './lib/usePhone.js';
import { getAiring, getMalFacts, toItem } from './lib/anilist.js';
import { loadCards } from './lib/cards.js';
import { familyRows, getFamily } from './lib/family.js';
import Icon from './components/Icon.jsx';
import { Toaster, toast } from 'sonner';
import { planAlerts } from './lib/alerts.js';
import { isNativeApp, scheduleEpisodeAlerts } from './lib/native.js';
import { readCollections } from './lib/collections.js';
import Importer from './components/Importer.jsx';
import InstallApp from './components/Install.jsx';
import { promptInstall, useInstall } from './lib/install.js';
import Watching from './components/Watching.jsx';
import { byItem, cardOf, collect, keepTogether, moveSeries, seriesBoard, unseenSequels } from './lib/series.js';
import { useSeries } from './lib/useSeries.js';
import TierBoard from './components/TierBoard.jsx';
import Zone from './components/Zone.jsx';
import AnimeCard from './components/AnimeCard.jsx';
import { BoardDnd } from './components/BoardDnd.jsx';
import logoIcon from './logos/MyAnimeTierList-Classic-Violet-icon.svg';
import * as api from './lib/account.js';
import { saveText } from './lib/saveFile.js';
import { createMalWriter } from './lib/malWrite.js';
import { focusNeighbour } from './lib/keyboard.js';
import { syncTargets } from './lib/malSync.js';
import { fetchCovers, fetchMalList, fetchTitles } from './lib/mal.js';
import { recoverable, saveSnapshot, snapshotDue } from './lib/snapshots.js';
import { dequeue, enqueue, readQueue, tidyQueue } from './lib/queue.js';
import { initState, storeReducer } from './lib/store.js';
import { keyFor, loadWorkspace, pref, saveWorkspace } from './lib/storage.js';
import { createSync } from './lib/syncEngine.js';
import { forget, startSession } from './lib/session.js';
import { OVER, PATHS, leavePage, useRoute, viewAt } from './lib/route.js';
import { Covered } from './lib/covered.js';
import { forgetKept } from './lib/useKept.js';
import { useWidgets } from './lib/useWidgets.js';
import { clearWidgets } from './lib/widgets.js';
import { lazyPage, preloadPages } from './lib/lazyPage.jsx';
import { aniDeleteBatch, aniIds, aniRemove, aniSaveBatch, aniWrite, fetchAniList, getToken, setToken, wholeShows } from './lib/anilistSync.js';
import { applySync, planSync, readPaired, savePaired } from './lib/listSync.js';
import { locationOf, restingIn } from './lib/tierState.js';
import { useAiringOf } from './lib/ongoing.js';
import { Sites, siteNames } from './lib/sites.js';

// Everything but the tier list itself is downloaded after it, in this order (see preloadPages).
const WAIT = <p className="muted" role="status">Loading…</p>;
const Details = lazyPage(() => import('./components/Details.jsx'));
const DetailsPage = lazyPage(() => import('./components/Details.jsx'), WAIT); // the same, at an address of its own
const Queue = lazyPage(() => import('./components/Queue.jsx'));
const TierNumbers = lazyPage(() => import('./components/TierNumbers.jsx'));
const Library = lazyPage(() => import('./components/Library.jsx'), WAIT);
const Settings = lazyPage(() => import('./components/Settings.jsx'));
const Related = lazyPage(() => import('./components/Related.jsx'));
const RemoveRelated = lazyPage(() => import('./components/Related.jsx').then((m) => ({ default: m.RemoveRelated })));
const Discover = lazyPage(() => import('./components/Discover.jsx'), WAIT);
const ForYou = lazyPage(() => import('./components/ForYou.jsx'), WAIT);
const Seasonal = lazyPage(() => import('./components/Seasonal.jsx'), WAIT);
const Series = lazyPage(() => import('./components/Series.jsx'));
const SeriesPage = lazyPage(() => import('./components/Series.jsx'), WAIT);
const SettingsPage = lazyPage(() => import('./components/Settings.jsx'), WAIT);
const SharePage = lazyPage(() => import('./components/Share.jsx'), WAIT);
const SequelReview = lazyPage(() => import('./components/SequelReview.jsx'));
const ShareImage = lazyPage(() => import('./components/ShareImage.jsx'));
const ShareLink = lazyPage(() => import('./components/ShareLink.jsx'));
const Stats = lazyPage(() => import('./components/Stats.jsx'), WAIT);
const Profile = lazyPage(() => import('./components/Profile.jsx'), WAIT);
const Play = lazyPage(() => import('./components/Play.jsx'), WAIT);

const BADGE = {
  local: 'Saved on this device', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved to your account',
  loaded: 'Loaded from your account', offline: 'Offline — kept on this device, will sync when back online',
  loggedout: 'Logged out — saved on this device', mergefail: 'Couldn’t merge — export a backup',
};

// The app frame in Tailwind. Phones (below "tab") get a top bar and a bottom tab bar; wider screens a floating bar (NavBar.jsx).
const SHELL = 'app grid min-h-screen content-start [grid-template:"nav"_auto_"top"_auto_"main"_1fr/minmax(0,1fr)] max-tab:[grid-template:"top"_auto_"main"_1fr/minmax(0,1fr)]';
const TOP = [
  'top [grid-area:top] flex flex-wrap items-center justify-end gap-x-4 gap-y-2 px-[max(16px,calc((100%-1280px)/2+16px))] pt-3 text-[.85rem] text-muted',
  'max-tab:sticky max-tab:top-0 max-tab:z-[3] max-tab:flex-nowrap max-tab:justify-start max-tab:gap-2.5 max-tab:border-b max-tab:border-line max-tab:bg-bg max-tab:supports-[animation-timeline:scroll()]:[animation:top-solid_linear_both] max-tab:supports-[animation-timeline:scroll()]:[animation-timeline:scroll(root)] max-tab:supports-[animation-timeline:scroll()]:[animation-range:0_40px] max-tab:px-[var(--edge)] max-tab:pt-[calc(env(safe-area-inset-top)+8px)] max-tab:pb-2 max-tab:text-fg',
].join(' ');
// A tile of a phone sheet: its icon in a tinted square over its name; the open section is outlined.
const MORE_TILE = 'flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-transparent bg-raised px-1 py-2.5 text-[.8rem] font-semibold current:border-accent current:text-accent [&_.ic]:grid [&_.ic]:size-11 [&_.ic]:place-items-center [&_.ic]:rounded-[14px] [&_.ic]:bg-[color-mix(in_srgb,var(--accent)_15%,transparent)] [&_.ic]:text-accent [&_svg]:size-[22px]';

// Editor toolbar: counts on the left, actions on the right. Phones show undo, redo and one Tools button that opens the rest in a sheet.
const TOOL_ACTIONS = 'row tool-actions flex-wrap gap-1.5 m-0 ml-auto justify-end [&>button]:py-1.5 [&>button]:px-3 [&>button]:text-[.85rem] [&>button]:min-h-[34px] [&_.segmented_button]:py-1.5 [&_.segmented_button]:px-3 [&_.segmented_button]:text-[.85rem] [&_.segmented_button]:min-h-[34px]';
// The unranked tray: docked at the bottom; on phones a drawer above the tab bar.
const POOL = "sticky bottom-2 z-2 mb-0 bg-surface shadow-card [&_.zone]:overflow-y-auto tab:[&_.zone.one-line]:justify-center max-tab:bottom-(--tabbar) max-tab:-mx-(--edge) max-tab:pt-2 max-tab:px-(--edge) max-tab:pb-2.5 max-tab:border-0 max-tab:border-t max-tab:border-line max-tab:rounded-t-[22px] max-tab:rounded-b-none max-tab:bg-surface max-tab:shadow-[0_-8px_24px_rgb(0_0_0/.12)] max-tab:[&_.zone]:p-0.5";
const POOL_SHORT = 'max-tab:[--card:64px] [&_.zone]:max-h-[calc(var(--card)*1.42+20px)] max-tab:[&_.zone]:flex-nowrap max-tab:[&_.zone]:overflow-x-auto max-tab:[&_.zone]:overflow-y-hidden max-tab:[&_.zone]:max-h-[calc(var(--card)*1.42+12px)] max-tab:[&_.zone]:min-h-0 max-tab:[&_.zone]:pt-0.5 max-tab:[&_.zone]:px-0 max-tab:[&_.zone]:pb-1 max-tab:[&_.zone]:[scrollbar-width:none] max-tab:[&_.zone]:overscroll-x-contain max-tab:[&_.zone::-webkit-scrollbar]:hidden max-tab:[&_.slot]:flex-none max-tab:[&_.zone>.hint]:my-2.5 max-tab:pointer-fine:[&_.zone]:flex-wrap max-tab:pointer-fine:[&_.zone]:overflow-x-hidden max-tab:pointer-fine:[&_.zone]:overflow-y-auto max-tab:pointer-fine:[&_.zone]:[scrollbar-width:thin]';
const POOL_TALL = 'tall [&_.zone]:max-h-[55vh] max-tab:[--card:calc((100vw-50px)/4)] max-tab:[&_.zone]:max-h-[48dvh]';
const POOL_ROW = 'mt-0 mb-2 max-tab:mb-1.5 max-tab:flex-wrap max-tab:gap-1.5 max-tab:[&_:is(button,select,input)]:text-[.8rem] max-tab:[&_:is(button,select,input)]:py-1 max-tab:[&_:is(button,select,input)]:px-2.5 max-tab:[&_input[type=search]]:order-2 max-tab:[&_input[type=search]]:min-w-[100px] max-tab:[&_select]:order-3 max-tab:[&_select]:max-w-[130px] max-tab:[&_h2]:flex-1 max-tab:[&_h2]:min-w-0 max-tab:[&_h2]:whitespace-nowrap max-tab:[&_h2]:text-[1rem] max-tab:[&_h2]:mr-auto';
const POOL_ROW_SHORT = 'max-tab:[&_:is(input,select)]:hidden max-tab:[&_input[type=search]]:flex-1';
const POOL_ROW_TALL = 'max-tab:[&_input[type=search]]:flex-[1_1_55%] max-tab:[&_select]:flex-[1_1_30%] max-tab:[&_select]:max-w-none';
// The picked show: its name, then a button for each tier.
const PLACING = 'mt-0 mb-2 pb-2 border-b border-line max-tab:flex-wrap max-tab:gap-2 max-tab:[&>*]:flex-none max-tab:[&_strong]:flex-auto max-tab:[&_strong]:min-w-0 max-tab:[&_strong]:overflow-hidden max-tab:[&_strong]:text-ellipsis max-tab:[&_strong]:whitespace-nowrap max-tab:[&_button]:min-h-[42px] max-tab:[&_button]:min-w-[42px] max-tab:[&_button]:py-0 max-tab:[&_button]:px-3.5 max-tab:[&_button]:rounded-[13px] max-tab:[&_button]:font-extrabold max-tab:[&_button:last-child]:-order-1 max-tab:[&_button]:text-[.8rem]';

export default function App() {
  // The account from last time, or the guest list, is shown at once; the server's answer replaces it only when it differs.
  const [auth, setAuth] = useState(() => {
    const user = startSession((next) => setAuth((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next)));
    return user || pref.get('guest') === '1' ? { user } : null;
  });
  const [guest, setGuest] = useState(() => pref.get('guest') === '1');
  useEffect(() => preloadPages(), []);
  const loggedOut = !!auth && !auth.user && !guest;
  useEffect(() => { if (loggedOut) clearWidgets().catch(() => {}); }, [loggedOut]); // the phone's widgets show nothing of the account any more
  if (!auth) return <p className="loading" role="status">Loading…</p>;
  if (!auth.user && !guest) return <Login auth={auth} onGuest={() => { pref.set('guest', '1'); setGuest(true); }} />;
  // Each account has its own local workspace, so the editor is remounted per owner.
  return <Editor key={auth.user ? [auth.user.id, auth.user.mal?.id, auth.user.ani?.id].join() : 'anon'} auth={auth} onSignIn={() => { pref.set('guest', ''); setGuest(false); }} onLogout={async () => {
    const res = await api.logout().catch(() => null);
    if (res?.status === 200) { forget(); pref.set('guest', ''); setGuest(false); setAuth({ user: null }); }
  }} />;
}

function boot(user) {
  const found = loadWorkspace(user?.id);
  let { ws } = found;
  // First time this account is used here: bring along what was made while logged out.
  if (user && !found.found && !found.unreadable) ws = mergeWorkspaces(emptyWorkspace(), loadWorkspace().ws);
  const lost = !found.found ? recoverable(keyFor(user?.id)) : null;
  return { ws, unreadable: found.unreadable, lost };
}

// The sections, and the pages that open on top of them (a show, a series, Settings, Share).
const TITLES = { editor: 'Tier list', library: 'Library', stats: 'Statistics', foryou: 'For you', discover: 'Discover', seasonal: 'Seasonal', play: 'Play', profile: 'Profile', anime: 'Details', series: 'Series', settings: 'Settings', share: 'Share' };
const PAGES = { library: Library, stats: Stats, foryou: ForYou, discover: Discover, seasonal: Seasonal, play: Play, profile: Profile };

function Editor({ auth, onLogout, onSignIn }) {
  const user = auth.user ?? null;
  const [first] = useState(() => boot(user));
  useState(() => { if (user) pref.hydrate(first.ws.prefs); }); // the account's preferences, before anything reads them
  const [lost, setLost] = useState(first.lost);
  const [state, rawDispatch] = useReducer((s, a) => storeReducer(s, a), first.ws, initState);
  const { ws } = state;
  // While logged in, the preferences the account keeps are stored in the workspace as they change.
  const [following] = useState(() => pref.follow(user ? (key, value) => rawDispatch({ type: 'pref', key, value }) : null));
  useEffect(() => () => pref.unfollow(following), [following]);
  const [prefEpoch, setPrefEpoch] = useState(0); // goes up when the account brought different preferences
  // `preset`: Library filters chosen in Statistics or on the Profile.
  const [{ view, id: pageId, data: preset, key: step }, setView] = useRoute();
  // A show, a series, Settings and Share have pages of their own, on top of the page they were opened from, which stays
  // as it was underneath.
  const detail = OVER.includes(view);
  const here = { view, preset, step, sub: pageId };
  const [under, setUnder] = useState(null);
  if (!detail && (under?.view !== view || under.step !== step)) setUnder(here);
  const base = detail ? under : here;
  useEffect(() => { if (!detail) document.title = view === 'editor' ? 'Anime Tier List' : `${TITLES[view]} · Anime Tier List`; }, [view, detail]); // the others name themselves
  const phone = usePhone();
  const [numbers, setNumbers] = useState(false); // the numbers of the tier list, under its toolbar
  const [tools, setTools] = useState(false); // the editor's tools, a sheet on phones
  const [full, setFull] = useState(false); // the tier list fills the screen
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  const [more, setMore] = useState(false); // the sheet behind the phone's last tab
  const install = useInstall();
  const [installHelp, setInstallHelp] = useState(false);
  const list = Object.values(ws.lists)[0];
  const [selected, setSelected] = useState(null);
  const [options, setOptions] = useState(false);
  const [poolSort, setPoolSort] = useState('added');
  const [tall, setTall] = useState(false);
  const [mal, setMal] = useState({ busy: '' });
  const [alerts, setAlerts] = useState(() => pref.get('alerts') === '1'); // phone notifications for new episodes
  const [sharing, setSharing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [malIds, setMalIds] = useState(() => new Set()); // everything on the MAL list, so it is never recommended
  const [malPlanned, setMalPlanned] = useState([]); // Plan to Watch on MAL: not put on the boards, but counted in Statistics
  const [accountReady, setAccountReady] = useState(!auth.user);
  const [details, setDetails] = useState(null);
  const [help, setHelp] = useState(false);
  const [search, setSearch] = useState('');
  const [sync, setSync] = useState({ status: 'local' });
  const [storageFull, setStorageFull] = useState(false);
  // One card per series: on the board it is a list setting, in the Library a preference of this device.
  const [libSeries, setLibSeries] = useState(() => pref.get('lib-series') === '1');
  const [seriesOpen, setSeriesOpen] = useState(null); // an id of the series to show
  const [finished, setFinished] = useState(null); // a show whose last episode was just counted
  const grouped = !!list.settings.series;
  const seriesIds = [...Object.keys(list.items), ...Object.keys(ws.watchlist)];
  // Which shows on any list are still airing (the green "Ongoing" badges).
  useAiringOf(useMemo(() => [...new Set([...Object.values(ws.lists).flatMap((l) => Object.keys(l.items)), ...Object.keys(ws.watchlist)])], [ws.lists, ws.watchlist]));
  const { series, records: seriesRecords, busy: seriesBusy, error: seriesError } = useSeries(seriesIds, (grouped && base?.view === 'editor') || (libSeries && base?.view === 'library') || !!seriesOpen || view === 'series', list.same);
  const board = grouped && series ? seriesBoard(list, series) : list;
  // What the Unranked tray shows. A card for a series is there as long as one of its shows is.
  const resting = useMemo(() => restingIn(list), [list]);
  const tray = resting.size ? board.pool.filter((id) => !(board.items[id].members ?? [id]).every((m) => resting.has(m))) : board.pool;
  // How many parts of its series are on the list, for the shows being watched.
  // Sequels of finished shows that are nowhere on the list: only told about, never added without asking.
  const [seenSequels, setSeenSequels] = useState(() => pref.get('seq-seen') ?? '');
  const readSkipped = () => { try { const v = JSON.parse(pref.get('seq-skip') || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
  const [skippedSequels, setSkippedSequels] = useState(readSkipped);
  // The watch queue (Up next) is an account preference; only shows still in Plan to Watch count.
  const [queued, setQueued] = useState(() => readQueue(pref.get('queue')));
  const upNext = useMemo(() => tidyQueue(queued, ws.watchlist, list.items), [queued, ws.watchlist, list.items]);
  // The person's own lists are an account preference too.
  const [collections, setCollections] = useState(() => readCollections(pref.get('collections')));
  const saveCollections = useCallback((next) => { setCollections(next); pref.set('collections', JSON.stringify(next)); }, []);
  const setQueue = useCallback((next) => { setQueued(next); pref.set('queue', JSON.stringify(next)); }, []);
  useEffect(() => { // the account's copy arrived with other preferences
    if (!prefEpoch) return;
    setLibSeries(pref.get('lib-series') === '1');
    setSeenSequels(pref.get('seq-seen') ?? '');
    setSkippedSequels(readSkipped());
    setQueued(readQueue(pref.get('queue')));
    setCollections(readCollections(pref.get('collections')));
    setAlerts(pref.get('alerts') === '1');
  }, [prefEpoch]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reviewing, setReviewing] = useState(false);
  const newSequels = useMemo(
    () => (seriesRecords ? unseenSequels(list, seriesRecords, new Set([...Object.keys(ws.watchlist), ...Object.keys(ws.dismissed), ...skippedSequels])) : []),
    [seriesRecords, list, ws.watchlist, ws.dismissed, skippedSequels],
  );
  const sequelKey = newSequels.map((s) => s.to).sort().join(',');
  const { partsOf, keyOf } = useMemo(() => {
    const parts = {};
    const key = {};
    if (!grouped || !series) return { partsOf: parts, keyOf: key };
    for (const members of collect([...Object.keys(list.items)], series, (id) => list.items[id], list.same)) {
      const n = byItem(members, list.same).length;
      for (const id of members) { parts[id] = n; key[id] = members[0]; }
    }
    return { partsOf: parts, keyOf: key };
  }, [grouped, series, list.items, list.same]);

  // Toasts come from Sonner. The text keeps its role, so screen readers announce it the same way as before.
  const notify = useCallback((text, error = false) => (error ? toast.error : toast)(<span role={error ? 'alert' : 'status'}>{text}</span>), []);
  useEffect(() => { // back from linking the other site
    const params = new URLSearchParams(location.search);
    const linked = params.get('linked');
    const failed = params.get('login') === 'link-failed' || params.get('login') === 'failed';
    if (!linked && !failed) return;
    window.history.replaceState(window.history.state, '', location.pathname); // `history` is the undo history in this component
    if (linked) notify(`${linked === 'ani' ? 'AniList' : 'MyAnimeList'} is linked. Your two lists are now kept the same.`);
    else notify(params.get('why')?.slice(0, 200) || 'Linking did not finish. Please try again.', true);
  }, [notify]);
  const live = useRef({});
  live.current = { ws, list: board, tray, selected, details, help, view, step, grouped: board !== list };
  // Shows and series open on their own pages. Over a dialog, a fullscreen board or full-screen swiping they open on top
  // instead, so what is underneath is not left.
  const opened = useRef(new Map()); // by history step: what had the focus when a page was opened from it
  const onTop = () => !!(document.fullscreenElement || document.querySelector('.dlg, .overlay, .sw.full'));
  const openPage = useCallback((kind, id, title) => { // `title`: what to call the show until its details arrive
    opened.current.set(live.current.step, document.activeElement);
    setView(kind, title ? { title } : null, id);
  }, [setView]);
  // Settings and Share stay over a fullscreen board, which only shows what is inside it.
  const filled = () => !!(document.fullscreenElement || document.querySelector('.overlay'));
  const openSettings = () => (filled() ? setOptions(true) : openPage('settings'));
  const openShare = (way) => (filled() ? (way === 'link' ? setLinking(true) : setSharing(true)) : openPage('share', way === 'link' ? 'link' : null));
  const openShow = useCallback((id) => (live.current.details || onTop() ? setDetails(id) : openPage('anime', id)), [openPage]);
  const openSeries = useCallback((id) => (onTop() ? setSeriesOpen(id) : openPage('series', id)), [openPage]);
  const leaveItem = useCallback(() => leavePage(() => setView('editor', null, null, true)), [setView]);
  // The show is done with (removed): its dialog closes, or its page goes back.
  const closeShow = useCallback(() => { setDetails(null); if (viewAt(window.location.pathname) === 'anime') leaveItem(); }, [leaveItem]);
  useEffect(() => { // back from a show's page: the keyboard is where it was
    const from = !detail && opened.current.get(step);
    if (!from) return;
    opened.current.delete(step);
    if (from.isConnected) from.focus({ preventScroll: true });
  }, [detail, step]);
  const searchRef = useRef(null);
  const boardRef = useRef(null);
  const engine = useRef(null);
  const saved = useRef(first.ws);

  const dispatch = useCallback((action) => rawDispatch(action), []);

  // Local copy first, then the account.
  useEffect(() => {
    if (saved.current !== ws && snapshotDue(keyFor(user?.id), saved.current, ws)) saveSnapshot(keyFor(user?.id), saved.current);
    saved.current = ws;
    setStorageFull(!saveWorkspace(user?.id, ws));
    engine.current?.changed();
  }, [ws, user]);

  useEffect(() => {
    if (!user) return undefined;
    const e = createSync({
      api: { load: api.loadRemote, save: api.saveRemote },
      getWorkspace: () => live.current.ws,
      applyWorkspace: (next) => { live.current.ws = next; rawDispatch({ type: 'replace', ws: next }); if (pref.hydrate(next.prefs)) setPrefEpoch((n) => n + 1); },
      onStatus: (status, detail) => setSync({ status, detail }),
    });
    engine.current = e;
    // Load from MyAnimeList only after the account copy has arrived, so the two don't fight.
    e.start().then(() => {
      setAccountReady(true);
      // Preferences this browser has that the account has not seen yet go up now that the account's own are in.
      for (const [key, value] of pref.unsynced(live.current.ws.prefs)) rawDispatch({ type: 'pref', key, value });
    });
    window.addEventListener('online', e.online);
    let left = 0;
    const leave = () => { // timers may stop once a phone shows something else
      if (document.visibilityState === 'hidden') { left = Date.now(); e.flush(); } else if (left && Date.now() - left > 60_000 && isNativeApp()) e.reload(); // the app can stay open for days
    };
    document.addEventListener('visibilitychange', leave);
    return () => { e.stop(); engine.current = null; window.removeEventListener('online', e.online); document.removeEventListener('visibilitychange', leave); };
  }, [user]);

  const act = useCallback((action) => dispatch({ type: 'board', listId: live.current.list.id, action }), [dispatch]);
  const onMove = useCallback((ids, to, before = null) => {
    const { grouped: byseries, list: shown } = live.current;
    if (!byseries) act({ type: 'move', ids, to, before });
    else {
      const layout = moveSeries(shown, ids.map((id) => cardOf(shown, id)), to, before); // a part moves its whole series
      if (layout) act({ type: 'seriesLayout', layout });
    }
    setSelected(null);
  }, [act]);
  // Tap a card: open details (or the whole series). With "Choose a spot" active, a tap places the picked show instead.
  const onSelect = useCallback((id, zone) => {
    const { selected: picked } = live.current;
    // On a phone there is no dragging: a tap picks the show up (Details is one tap away in the bar), then a tier places it.
    if (!picked && window.matchMedia?.('(max-width: 860px) and (pointer: coarse)').matches) return setSelected(id);
    if (!picked) return live.current.grouped ? openSeries(id) : openShow(id);
    if (picked === id) return setSelected(null);
    return onMove([picked], zone, id);
  }, [onMove, openShow, openSeries]);

  // The writer lives as long as the editor, so it reads the latest workspace through a ref.
  const wsRef = useRef(ws);
  wsRef.current = ws;
  // Which lists a change is saved to: MyAnimeList and AniList, whichever the account has. With both, MyAnimeList
  // decides (an undo follows it) and AniList gets the same change after.
  const hasMal = !!user?.mal;
  const [aniReady, setAniReady] = useState(() => !!user?.ani && !!getToken());
  const aniLive = useRef(aniReady);
  aniLive.current = aniReady;
  const aniExpired = useCallback(() => { setToken(''); setAniReady(false); notify('Your AniList login expired. Log in with AniList again in Settings.', true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // this device gets the AniList login kept with the account
    if (!user) return;
    if (!user.ani) { setToken(''); setAniReady(false); return; }
    if (getToken()) return;
    api.anilistToken().then((t) => { if (t) { setToken(t); setAniReady(true); } });
  }, [user]);
  const toAni = async (req) => {
    try {
      const body = req.remove ? await aniRemove(req.id, { everything: !!req.everything }) : await aniWrite(req.id, { status: req.status, score: req.score, progress: req.progress }, { onlyIfMissing: req.onlyIfMissing, now: Object.values(wsRef.current.lists).find((l) => l.items[req.id])?.items[req.id].status });
      return { status: 200, body };
    } catch (error) {
      if (error.expired) aniExpired();
      return { status: error.expired ? 401 : 502, body: { error: error.message } };
    }
  };
  const [malWriter] = useState(() => createMalWriter({
    name: hasMal ? 'MyAnimeList' : 'AniList',
    post: async (req) => {
      if (!hasMal) return toAni(req);
      const res = await api.writeMal(req);
      if (res.status === 200 && aniLive.current && !res.body?.existing) {
        const release = malWriter.hold(req.id);
        toAni(req).finally(release).then((r) => { if (r.status !== 200 && r.status !== 401) notify(`AniList was not updated: ${r.body.error}`, true); });
      }
      return res;
    },
    current: (id) => Object.fromEntries(Object.values(wsRef.current.lists).filter((l) => l.items[id]).map((l) => [l.id, { status: l.items[id].status, score: l.items[id].score, progress: l.items[id].progress }])),
    apply: (id, byList) => {
      const action = { type: 'malEntry', id, byList };
      wsRef.current = storeReducer({ ws: wsRef.current, history: {} }, action).ws; // visible before the next render
      dispatch(action);
    },
    notify: (...args) => notify(...args),
  }));
  const editMal = useCallback((id, patch) => { malWriter.write(id, patch); }, [malWriter]);

  // Puts shows on a board. `main` is the one the person chose; the rest never overwrite their MAL entry.
  const addToBoard = (listId, items, status, main) => {
    const all = Object.values(wsRef.current.lists);
    const added = items.map((item) => ({ ...item, status, score: all.find((l) => l.items[item.id])?.items[item.id].score ?? 0 }));
    const action = { type: 'board', listId, action: { type: 'addItems', items: added } };
    dispatch(action);
    wsRef.current = storeReducer({ ws: wsRef.current, history: {} }, action).ws;
    for (const item of added) {
      if (wsRef.current.watchlist[item.id]) dispatch({ type: 'watch', id: item.id, remove: true });
      if (user) malWriter.write(item.id, { status }, { onlyIfMissing: item.id !== main });
    }
  };

  const [related, setRelated] = useState([]);
  // Puts a show on the watch-later list without ever overwriting a MAL entry.
  const saveLater = useCallback((show) => {
    dispatch({ type: 'watch', id: show.id, show: { ...show, en: true } });
    if (user) malWriter.write(show.id, { status: 'plan_to_watch' }, { onlyIfMissing: true });
  }, [user, malWriter, dispatch]);

  // Sequels and prequels are looked up after an add, then offered; nothing is added without a yes.
  const [looking, setLooking] = useState([]);
  // Questions opened from a show's details lead back there, so it can be scored.
  const returnTo = useRef(new Set());
  const goBack = (ticket, id) => { if (returnTo.current.delete(ticket)) setDetails(id); };
  const offerRelatives = useCallback(async (root, listId, status, quiet = false, back = false) => {
    // The question opens at once and fills in; after a swipe it only appears if there is something to ask.
    const ticket = quiet ? null : newId();
    if (back && live.current.details) returnTo.current.add(ticket); // from the dialog: it closes now and reopens after
    if (ticket) { setDetails(null); setRelated((q) => [...q, { ticket, listId, root, loading: true }]); }
    const slow = ticket ? null : setTimeout(() => setLooking((l) => [...l, root.title]), 500);
    const settle = (row) => setRelated((q) => (ticket ? q.flatMap((r) => (r.ticket !== ticket ? [r] : row ? [{ ...r, ...row, loading: false }] : [])) : row ? [...q, { listId, root, ...row }] : q));
    try {
      const found = await getFamily(root.id);
      const { lists, watchlist } = wsRef.current;
      const standing = (id) => {
        const item = Object.values(lists).map((l) => l.items[id]).find(Boolean);
        return item ? STATUS_LABELS[item.status] ?? 'On your list' : watchlist[id] ? STATUS_LABELS.plan_to_watch : malIds.has(id) ? 'On your list' : '';
      };
      const { story, optional } = familyRows(root, found, standing);
      // While swiping, a show saved for later only asks when the story itself has more parts.
      if (story.some((r) => r.tick) || (optional.length && (status || !quiet))) {
        if (!ticket) setDetails(null);
        settle({ story, optional });
      } else { settle(null); goBack(ticket, root.id); if (!quiet) notify(`No new sequels or prequels for “${root.title}”`); }
    } catch {
      settle(null);
      goBack(ticket, root.id);
      notify(`Could not look up the sequels and prequels of “${root.title}”. Try again in a minute.`, true);
    }
    clearTimeout(slow);
    setLooking((l) => l.filter((t) => t !== root.title));
  }, [malIds, notify]);

  const onAList = (id) => Object.values(wsRef.current.lists).some((l) => l.items[id]);
  // After a removal, offers the sequels and prequels that are still on Plan to Watch.
  const offerRemoval = useCallback(async (roots) => {
    const label = roots.length === 1 ? roots[0].title : `${roots.length} removed shows`;
    setLooking((l) => [...l, label]);
    try {
      const story = new Map();
      const optional = new Map();
      for (const found of await Promise.all(roots.slice(0, 15).map((root) => getFamily(root.id)))) {
        const add = (to, { show, ...more }) => {
          const saved = wsRef.current.watchlist[show.id];
          // Only shows saved for later. Anything watched or being watched stays.
          if (saved && !onAList(show.id) && !roots.some((r) => r.id === show.id)) to.set(show.id, { ...more, show: { ...show, title: saved.title } });
        };
        [...found.main, ...found.upcoming].forEach((show) => add(story, { show, tick: true }));
        found.extras.forEach((x) => add(optional, x));
      }
      for (const id of story.keys()) optional.delete(id);
      if (story.size + optional.size) {
        setDetails(null);
        setRelated((q) => [...q, { mode: 'remove', root: { id: roots[0].id, title: label }, story: [...story.values()], optional: [...optional.values()] }]);
      } else notify(`Removed. No sequels or prequels of ${label} are on Plan to Watch.`);
    } catch {
      notify(`Removed. Could not look up the sequels and prequels of ${label}.`, true);
    }
    setLooking((l) => l.filter((t) => t !== label));
  }, [notify]);

  // Takes one show off the list and, when logged in, off MyAnimeList too (the person confirmed), then offers its saved sequels and prequels.
  const removeShow = useCallback((item) => {
    act({ type: 'remove', ids: [item.id] });
    if (user) malWriter.remove(item.id, { everything: true });
    closeShow();
    offerRemoval([item]);
  }, [act, offerRemoval, user, malWriter, closeShow]);

  const unsave = useCallback((id) => {
    dispatch({ type: 'watch', id, remove: true });
    if (user) malWriter.remove(id);
  }, [user, malWriter, dispatch]);

  // Add to the board: only shows that were actually started.
  const addShow = (item, status = 'completed', after = '') => { // after: 'back' to its details, or 'quiet' while swiping
    if (list.items[item.id]) return notify('Already in this list');
    addToBoard(list.id, [item], status, item.id);
    notify(`Added “${item.title}” ${['on_hold', 'dropped'].includes(status) && !item.score ? '' : 'to Unranked '}as ${STATUS_LABELS[status]}`);
    offerRelatives(item, list.id, status, after === 'quiet', after === 'back');
  };

  const watchLater = useCallback((show, ask = true) => {
    if (wsRef.current.watchlist[show.id]) {
      unsave(show.id);
      notify(user ? `Removed “${show.title}” from Plan to Watch and ${siteNames(user)}` : `Removed “${show.title}” from Plan to Watch`);
      if (ask) offerRemoval([show]);
      return;
    }
    saveLater(show);
    notify(`Saved “${show.title}” to Plan to Watch`);
    if (ask) offerRelatives(show, list.id, null, ask === 'quiet'); // swiping does not want a note for every card
  }, [user, notify, saveLater, offerRelatives, offerRemoval, unsave, list.id]);

  const queueShows = useCallback((ids) => {
    const next = enqueue(upNext, ids);
    setQueue(next);
    const added = next.length - upNext.length;
    notify(added ? `Added ${added} to Up next` : 'Up next is full or already has them');
  }, [upNext, setQueue, notify]);
  // Starting a queued show moves it from Plan to Watch to the list as Watching (and on MyAnimeList, when logged in).
  const startQueued = (show) => {
    addToBoard(list.id, [{ ...show }], 'watching', show.id);
    notify(`Started “${show.title}”`);
  };

  const loading = useRef(false);
  const syncing = useRef(false);
  // Keeps MyAnimeList and AniList the same, in the background: the boards do not wait for it.
  const syncLists = useCallback(async (plan, unmatched, inParts, since) => {
    if (syncing.current) return;
    syncing.current = true;
    const token = getToken();
    const result = await applySync(plan, {
      ani: { ids: (malIds) => aniIds(malIds, token), save: (part) => { const changed = malWriter.changedSince(since); return aniSaveBatch(part.filter((e) => !changed.has(String(e.id))), token); }, remove: (part) => aniDeleteBatch(part, token) },
      writeMal: (change) => (malWriter.changedSince(since).has(String(change.id)) ? Promise.resolve({ status: 200 }) : api.writeMal(change)), // changed here meanwhile: newer than the plan
      onProgress: (n, total) => setMal((m) => ({ ...m, syncing: n < total ? `Syncing MyAnimeList and AniList… ${n} of ${total}` : '' })),
      onWait: () => setMal((m) => ({ ...m, syncing: `${m.syncing?.replace(/ · AniList asked.*$/, '') ?? 'Syncing'} · AniList asked to slow down, going on in a minute` })),
    });
    syncing.current = false;
    savePaired(user.id, result.paired);
    if (!result.error) savePaired(`${user.id}:parts`, inParts.filter((id) => result.paired.has(id) && !result.failed.has(id)));
    setMal((m) => ({ ...m, syncing: '' }));
    if (result.error?.expired) return aniExpired();
    const parts = [
      result.toAni && `${result.toAni} to AniList`, result.toMal && `${result.toMal} to MyAnimeList`, result.removed && `${result.removed} removed`,
    ].filter(Boolean);
    if (result.error) notify(`Sync stopped: ${result.error.message}${parts.length ? ` (copied ${parts.join(', ')})` : ''}`, true);
    else if (parts.length) notify(`MyAnimeList and AniList synced: ${parts.join(', ')}${result.missing ? `. ${result.missing} shows are not on AniList` : ''}`);
    if (unmatched && !pref.get('ani-unmatched-told')) {
      pref.set('ani-unmatched-told', '1');
      notify(`${unmatched} shows on your AniList are not on MyAnimeList, so they stay on AniList only`);
    }
  }, [user, aniExpired, notify, malWriter]);

  const loadMal = useCallback(async () => {
    const username = user ? null : pref.get('username');
    const withAni = !!user?.ani && !!getToken();
    if ((!user && !username) || loading.current || (user && !hasMal && !withAni)) return;
    const boards = Object.keys(syncTargets(wsRef.current)).length > 0;
    if (!boards && !withAni) return;
    loading.current = true;
    const since = Date.now();
    setMal((m) => ({ syncing: m.syncing, busy: hasMal || !user ? 'Loading your MyAnimeList…' : 'Loading your AniList…' }));
    try {
      const [malItems, aniRaw] = await Promise.all([
        hasMal || !user ? fetchMalList(username, (busy) => setMal((m) => ({ ...m, busy }))) : null,
        withAni ? fetchAniList(user.ani.id, getToken()) : null,
      ]);
      // MyAnimeList's episode counts (its list, else our own cards) show which entries are only a part on AniList.
      let aniList = null;
      if (aniRaw) {
        const totals = new Map((malItems ?? []).map((i) => [i.id, i]));
        const { cards } = await loadCards(aniRaw.items.map((i) => i.id).filter((id) => !totals.has(id)));
        aniList = await wholeShows(aniRaw, new Map([...cards, ...totals]), getToken());
      }
      let items = malItems ?? aniList.items;
      if (malItems && aniList) {
        const changed = malWriter.changedSince(since);
        const sure = (i) => !aniList.unsure.has(i.id) && !changed.has(i.id);
        const [paired, agreed] = [readPaired(user.id), readPaired(`${user.id}:parts`)];
        const plan = planSync(malItems.filter(sure), aniList.items.filter(sure), paired, agreed);
        plan.both.push(...malItems.filter((i) => !sure(i) && paired.has(i.id)).map((i) => i.id)); // left out this time, still on both
        const inParts = aniList.items.filter((i) => i.parts && (sure(i) || agreed.has(i.id))).map((i) => i.id);
        items = [...plan.merged, ...malItems.filter((i) => !sure(i))];
        if (plan.toAni.length + plan.toMal.length + plan.delAni.length + plan.delMal.length) syncLists(plan, aniList.unmatched, inParts, since);
        else { savePaired(user.id, new Set(plan.both)); savePaired(`${user.id}:parts`, inParts.filter((id) => plan.both.includes(id))); }
      }
      const before = wsRef.current;
      const action = { type: 'malSync', items, targets: syncTargets(before), skip: [...malWriter.changedSince(since)] };
      const added = Object.keys(action.targets).reduce((n, id) => {
        const after = storeReducer({ ws: before, history: {} }, action).ws.lists[id];
        return n + (after ? Object.keys(after.items).length - Object.keys(before.lists[id].items).length : 0);
      }, 0);
      if (boards) dispatch(action);
      setMalIds(new Set(items.map((i) => i.id)));
      setMalPlanned(items.filter((i) => i.status === 'plan_to_watch').map((i) => ({ id: i.id, title: i.title })));
      setMal((m) => ({ ...m, busy: '' }));
      if (added && boards) notify(`Loaded ${added} new anime from ${malItems ? 'MyAnimeList' : 'AniList'}`);
    } catch (error) {
      if (error.expired) aniExpired();
      setMal((m) => ({ ...m, busy: '', error: error.message }));
    }
    loading.current = false;
  }, [user, hasMal, malWriter, dispatch, notify, syncLists, aniExpired]);
  useEffect(() => { if (accountReady) loadMal(); }, [accountReady, loadMal, aniReady]);

  // The Android app's home-screen widgets: they get a copy of the lists, and what is changed on them comes in here.
  useWidgets({
    ready: accountReady, loading: !!mal.busy, ws, list, queue: upNext, user, malIds,
    saved: { rev: engine.current?.rev() ?? 0, all: !user || sync.status === 'saved' || sync.status === 'loaded' },
    edit: {
      items: () => wsRef.current.lists[list.id]?.items ?? {},
      watchlist: () => wsRef.current.watchlist,
      write: editMal,
      show: (id, patch, at) => { // MyAnimeList has it already
        if (Date.now() - at < 60_000) malWriter.hold(id)(); // a list being read right now may not have it yet
        const action = { type: 'malEntry', id, byList: Object.fromEntries(Object.values(wsRef.current.lists).filter((l) => l.items[id]).map((l) => [l.id, patch])) };
        wsRef.current = storeReducer({ ws: wsRef.current, history: {} }, action).ws;
        dispatch(action);
      },
      start: (show) => addToBoard(list.id, [{ ...show }], 'watching', show.id),
      saveLater: (show) => saveLater(show),
    },
    open: ({ show, view: page }) => { if (show) { setDetails(null); openPage('anime', show); } else if (Object.hasOwn(PATHS, page)) { setDetails(null); setView(page); } },
  });

  // Phone notifications: when the app opens, the next episodes of what is being watched are planned again.
  const watchingIds = Object.values(list.items).filter((i) => i.status === 'watching').map((i) => i.id).sort().join();
  useEffect(() => {
    if (!alerts || !accountReady) return;
    const watching = Object.values(list.items).filter((i) => i.status === 'watching');
    if (!watching.length) { scheduleEpisodeAlerts([]).catch(() => {}); return; }
    getAiring(watching.map((i) => i.id)).then((airing) => scheduleEpisodeAlerts(planAlerts(watching, airing))).catch(() => {});
  }, [alerts, accountReady, watchingIds]); // eslint-disable-line react-hooks/exhaustive-deps
  // A show just started has no episode count yet: it gets the one its MyAnimeList entry has, and that entry's name
  // when AniList's stands for a part of it only ("… Special 1").
  const uncounted = Object.values(list.items).filter((i) => i.status === 'watching' && !i.episodes).map((i) => i.id).sort().join();
  useEffect(() => {
    if (!accountReady || mal.busy || !uncounted) return undefined;
    let live = true;
    const wanted = uncounted.split(',');
    Promise.all([loadCards(wanted), Promise.all(wanted.slice(0, 20).map((id) => getMalFacts(id).then((f) => [id, f.episodes], () => [id])))]).then(([{ cards }, counts]) => {
      const metaById = {};
      const count = new Map(counts);
      for (const id of wanted) {
        const card = cards.get(id) ?? {};
        const episodes = count.get(id) || card.episodes;
        const item = wsRef.current.lists[list.id]?.items[id];
        if (!item || !episodes) continue;
        metaById[id] = { episodes, ...(card.title && item.title !== card.title && { title: card.title, altTitles: [...new Set([item.title, ...(item.altTitles ?? [])])].slice(0, 10) }) };
      }
      if (live && Object.keys(metaById).length) dispatch({ type: 'meta', listId: list.id, metaById });
    });
    return () => { live = false; };
  }, [accountReady, mal.busy, uncounted, list.id, dispatch]);
  // Shows saved under Japanese names get their English ones, a batch at a time.
  const titling = useRef(false);
  useEffect(() => {
    if (!accountReady || pref.get('titles') === '2') return;
    pref.set('titles', '2');
    dispatch({ type: 'recheckTitles' });
  }, [accountReady, dispatch]);
  const untitled = [...new Set([...Object.values(ws.lists).flatMap((l) => Object.values(l.items)), ...Object.values(ws.watchlist)].filter((i) => !i.en).map((i) => i.id))];
  useEffect(() => {
    if (!accountReady || mal.busy || titling.current || !untitled.length) return;
    titling.current = true;
    fetchTitles(untitled.slice(0, 50)).then((byId) => {
      titling.current = false;
      dispatch({ type: 'titles', byId });
    }, () => {}); // AniList unavailable: try again on the next visit
  }, [accountReady, mal.busy, untitled.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // While a card is being dragged, scroll the page when it nears the top, or just above the unranked tray.
  useEffect(() => {
    function onDragOver(e) {
      const tray = document.querySelector('.pool')?.getBoundingClientRect();
      if (e.clientY < 90) window.scrollBy(0, -16);
      else if (tray && e.clientY < tray.top && e.clientY > tray.top - 60) window.scrollBy(0, 16);
    }
    document.addEventListener('dragover', onDragOver);
    return () => document.removeEventListener('dragover', onDragOver);
  }, []);

  async function importItems(items) {
    const listId = list.id;
    act({ type: 'addItems', items });
    notify(`Imported ${items.length} anime`);
    const missing = items.filter((i) => !i.img && !list.items[i.id]?.img).map((i) => i.id);
    try { await fetchCovers(missing, (metaById) => dispatch({ type: 'meta', listId, metaById })); }
    catch { notify('Covers could not be loaded; showing titles only', true); }
  }

  useEffect(() => {
    function onKey(e) {
      const { list: l, selected: picked, details: d, help: h, view: v } = live.current;
      if (d || h || document.querySelector('.dlg') || e.target.closest?.('input, textarea, select')) return;
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) return setHelp(true); // from every page
      if (v !== 'editor' && v !== 'library' && !(v === 'discover' && e.key === '/')) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) {
        e.preventDefault();
        return dispatch({ type: key === 'y' || e.shiftKey ? 'redo' : 'undo', listId: l.id });
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (key === '/') { e.preventDefault(); return searchRef.current?.focus(); }
      if (v !== 'editor') return;
      if (key === 'escape') return setSelected(null);
      const card = e.target.closest?.('.card');
      if (!card) return;
      const id = card.dataset.id;
      const here = locationOf(l, id);
      const refocus = () => requestAnimationFrame(() => boardRef.current?.querySelector(`.card[data-id="${id}"]`)?.focus());
      if (key === 's') { e.preventDefault(); return setSelected(picked === id ? null : id); }
      if (/^[0-9]$/.test(key) || key === 'backspace') {
        const to = key === '0' || key === 'backspace' ? 'pool' : l.tiers[Number(key) - 1]?.id;
        e.preventDefault();
        if (to) { onMove([id], to); refocus(); }
        return;
      }
      if (!key.startsWith('arrow')) return;
      e.preventDefault();
      if (!e.shiftKey) return focusNeighbour(card, e.key);
      const ids = here === 'pool' ? live.current.tray : l.tiers.find((t) => t.id === here).items;
      const i = ids.indexOf(id);
      if (key === 'arrowleft' && i > 0) onMove([id], here, ids[i - 1]);
      else if (key === 'arrowright' && i < ids.length - 1) onMove([id], here, ids[i + 2] ?? null);
      else if (key === 'arrowup' || key === 'arrowdown') {
        const order = [...l.tiers.map((t) => t.id), 'pool'];
        const to = order[order.indexOf(here) + (key === 'arrowup' ? -1 : 1)];
        if (to) onMove([id], to);
      }
      refocus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch, onMove]);

  const settings = list.settings;
  const setting = (patch) => dispatch({ type: 'settings', listId: list.id, patch });
  const total = Object.keys(list.items).length;
  const ranked = rankedCount(list);
  const q = search.trim().toLowerCase();
  const found = q ? tray.filter((id) => board.items[id].title.toLowerCase().includes(q) || `#${id}` === q) : tray;
  const POOL_SORTS = {
    title: (a, b) => board.items[a].title.localeCompare(board.items[b].title),
    score: (a, b) => board.items[b].score - board.items[a].score,
  };
  const pool = list.same?.length ? keepTogether(POOL_SORTS[poolSort] ? [...found].sort(POOL_SORTS[poolSort]) : found, list.same) : POOL_SORTS[poolSort] ? [...found].sort(POOL_SORTS[poolSort]) : found;
  const history = state.history[list.id];
  const badge = sync.status === 'error' ? `Couldn’t save (${sync.detail}) — kept on this device and retried` : BADGE[sync.status];

  const undoRedo = [['undo', 'Undo', history?.past], ['redo', 'Redo', history?.future]].map(([type, label, steps]) => (
    <button key={type} className={phone ? ICON_BUTTON : ''} disabled={!steps?.length} aria-label={label} onClick={() => dispatch({ type, listId: list.id })}>{phone ? <Icon name={type} /> : label}</button>
  ));
  const toggleFull = () => {
    const el = boardRef.current;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => setFull(el.classList.toggle('overlay')));
    else setFull(el.classList.toggle('overlay'));
  };
  const seasons = (
    <span className="segmented max-tab:grid max-tab:grid-cols-2" role="group" aria-label="Seasons">
      {[[false, 'Every season'], [true, 'One per series']].map(([v, label]) => (
        <button key={label} aria-pressed={grouped === v} onClick={() => setting({ series: v })}>{label}</button>
      ))}
    </span>
  );
  const jump = (id) => { // to a card on the board, from whichever page
    setSearch('');
    if (view !== 'editor') setView('editor');
    let tries = 0;
    const find = () => { // the board may take a moment to be drawn, or to come out from under another page
      const card = live.current.view === 'editor' && boardRef.current?.querySelector(`.card[data-id="${cardOf(live.current.list, id)}"]`);
      if (!card) { if (tries++ < 30) requestAnimationFrame(find); return; }
      card.scrollIntoView({ block: 'center' });
      card.focus();
    };
    requestAnimationFrame(find);
  };

  const drill = (filters) => { setSelected(null); setView('library', filters); };
  // What a show's details are given, in the dialog and on its page.
  const about = {
    collections, onCollections: saveCollections, list, watchlist: ws.watchlist, queue: upNext, dispatch,
    onQueue: (id, on) => (on ? queueShows([id]) : setQueue(dequeue(upNext, id))),
    onAdd: (item, status) => addShow(item, status, 'back'), onLater: watchLater,
    onRelatives: (show, status) => offerRelatives(show, list.id, status, false, true),
    onFinished: setFinished, onEdit: user ? editMal : undefined, onMove, onSame: act, onRemove: removeShow,
    onPick: (id) => { setSelected(cardOf(board, id)); setView('editor'); },
  };
  // What Settings is given, on its page and over a fullscreen board.
  const settingsProps = {
    alerts,
    onAlerts: (on) => { setAlerts(on); pref.set('alerts', on ? '1' : ''); },
    onSignIn,
    onLogout,
    ws,
    list,
    user,
    dispatch,
    act,
    setting,
    onImport: importItems,
    onReload: user || pref.get('username') ? loadMal : null,
    notify,
    onJump: jump,
    onOpen: (id) => (filled() ? setDetails(id) : openPage('anime', id)),
  };
  // The parts of the series a show belongs to, on a page or in a dialog.
  const seriesOf = (id, page) => {
    const group = series?.groupOf.get(id) ?? id;
    const infoOf = (part) => list.items[part] ?? { ...ws.watchlist[part], status: 'plan_to_watch', score: 0, planned: true };
    const members = (series ? seriesIds.filter((part) => (series.groupOf.get(part) ?? part) === group) : [id]).filter((part) => list.items[part] || ws.watchlist[part]);
    if (!page && !members.length) return null;
    const year = (part) => infoOf(part).year || 9999;
    const isCanon = (part) => !series || series.canon.has(part);
    members.sort((a, b) => Number(isCanon(b)) - Number(isCanon(a)) || year(a) - year(b) || Number(a) - Number(b));
    const As = page ? SeriesPage : Series;
    return <As key={group} page={page} id={id} members={page && !series && !seriesError ? null : keepTogether(members, list.same)} same={list.same} series={series} infoOf={infoOf} watchlist={ws.watchlist}
      tierOf={(part) => list.tiers.find((t) => t.items.includes(part))?.name}
      onDetails={page ? openShow : (part) => { setSeriesOpen(null); setDetails(part); }}
      onLater={(show) => { saveLater(show); notify(`Saved “${show.title}” to Plan to Watch`); }}
      onClose={page ? leaveItem : () => setSeriesOpen(null)} />;
  };
  const account = { user, onProfile: () => setView('profile'), onSettings: openSettings, onShortcuts: () => setHelp(true), onLogout, onSignIn };

  // The Library's own tab, while it shows what another page asked for, shows everything again.
  const openSection = (next) => {
    if (next === 'library' && view === 'library' && preset) forgetKept('library-query', 'library-filters');
    setView(next);
  };
  // A tab of a page has its own address; changing tabs does not add a step to go back through.
  const tabbed = (page) => (next) => setView(page, { stay: true }, next, true);
  const section = ({ view, preset, step, sub }) => (
    view === 'discover' ? (
      <Discover tab={sub} onTab={tabbed('discover')} ws={ws} list={list} malIds={malIds} searchRef={searchRef} act={act} onEdit={user ? editMal : undefined} onAdd={addShow} onLater={watchLater} onDetails={openShow} notify={notify} />
    ) : view === 'profile' ? (
      <Profile {...account} ws={ws} list={list} badge={badge} onDetails={openShow} notify={notify}
        onGo={(next) => setView(next)}
        onDrill={drill}
        onSync={user ? loadMal : undefined} />
    ) : view === 'stats' ? (
      <Stats tab={sub} onTab={tabbed('stats')} list={list} watchlist={Object.values(ws.watchlist)} planned={malPlanned} user={user} notify={notify} onDetails={openShow} onDrill={drill} />
    ) : view === 'foryou' ? (
      <ForYou key={list.id} ws={ws} list={list} malIds={malIds} dispatch={dispatch} onAdd={addShow} onLater={watchLater} onDetails={openShow} />
    ) : view === 'seasonal' ? (
      <Seasonal tab={sub} onTab={tabbed('seasonal')} ws={ws} list={list} onAdd={addShow} onLater={watchLater} onDetails={openShow} />
    ) : view === 'play' ? (
      <Play key={list.id} game={sub} onGame={(game, replace = false) => setView('play', null, game, replace)} list={list} act={act} notify={notify} />
    ) : view === 'library' ? (
      <Library key={preset ? step : list.id} tools={undoRedo} collections={collections} onCollections={saveCollections} top={<Queue list={list} queue={upNext} watchlist={ws.watchlist} onChange={setQueue} onStart={startQueued} onDetails={openShow} />} series={libSeries ? series : null} seriesBusy={libSeries ? seriesError || seriesBusy : ''} bySeries={libSeries}
        onBySeries={(on) => { setLibSeries(on); pref.set('lib-series', on ? '1' : ''); }} onSeries={openSeries} onRemoved={offerRemoval} onRemoveMal={user ? (ids) => ids.forEach((id) => malWriter.remove(id, { everything: true })) : undefined} watchlist={ws.watchlist} onQueue={queueShows} onLater={watchLater} onAdd={addShow} list={list} preset={preset} searchRef={searchRef} act={act} dispatch={dispatch} onDetails={openShow} notify={notify} onEdit={user ? editMal : undefined} />
    ) : (
      <div ref={boardRef} className="editor">
        {!total && !user && <Importer key={list.id} open onImport={importItems} notify={notify} />}
        {newSequels.length > 0 && sequelKey !== seenSequels && (
          <section className="panel flex flex-wrap items-center justify-between gap-x-4 gap-y-2 [&_p]:m-0" aria-label="New sequels">
            <p>{newSequels.length === 1 ? 'A sequel of a show you watched is' : `${newSequels.length} sequels of shows you watched are`} not on your list.</p>
            <div className="row">
              <button className="primary" onClick={() => setReviewing(true)}>Choose which to add</button>
              <button onClick={() => { pref.set('seq-seen', sequelKey); setSeenSequels(sequelKey); }}>Not now</button>
            </div>
          </section>
        )}
        <Watching list={list} parts={partsOf} seriesOf={keyOf} onEdit={user ? editMal : undefined} onDetails={openShow} onFinished={setFinished} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-1 mb-3 max-tab:mt-0 max-tab:mb-2 max-tab:gap-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
            <button className="group inline-flex items-center gap-2.5 max-tab:gap-1.5 min-w-0 p-0 border-0 bg-transparent text-muted text-[.85rem] font-normal hover:text-fg" aria-expanded={numbers} aria-controls="tier-numbers" title="Numbers of this tier list" disabled={!total} onClick={() => setNumbers(!numbers)}>
            <span>{phone ? `${ranked} of ${total - resting.size} ranked` : `${total} anime · ${ranked} ranked · ${total - ranked - resting.size} unranked`}</span>
            {/* How the shows are spread over the tiers. */}
            <span className="flex w-[130px] max-tab:w-9 max-[370px]:hidden h-2 rounded-full overflow-hidden bg-raised" role="img" aria-label={`${Math.round((ranked / (total - resting.size || 1)) * 100)}% ranked`}>
              {list.tiers.map((t) => <i key={t.id} style={{ width: `${(t.items.length / (total - resting.size || 1)) * 100}%`, background: t.color }} />)}
            </span>
            <span className={`transition-transform ${numbers ? '-rotate-90' : 'rotate-90'}`}><Icon name="chevronRight" /></span>
            </button>
            {mal.busy && <span className="muted" role="status">{mal.busy}</span>}
            {mal.syncing && <span className="muted" role="status">{mal.syncing}</span>}
            {mal.error && <span className="text-danger text-[.85rem]" role="alert">{mal.error}</span>}
          </div>
          <div className={TOOL_ACTIONS}>
            {undoRedo}
            {phone ? (
              full ? <button onClick={toggleFull}><Icon name="shrink" /> Exit full screen</button>
                : <button aria-haspopup="dialog" onClick={() => setTools(true)}><Icon name="filters" /> Tools</button>
            ) : (
              <>
                {(user || pref.get('username')) && <button disabled={!!mal.busy} onClick={loadMal}><Icon name="refresh" /> Refresh</button>}
                <button onClick={toggleFull}><Icon name="expand" /> Fullscreen</button>
                {seasons}
                <button onClick={() => openShare('image')} disabled={!total}><Icon name="image" /> Save image</button>
                <button onClick={() => openShare('link')} disabled={!total}><Icon name="link" /> Share link</button>
                <button onClick={openSettings}><Icon name="gear" /> Settings</button>
              </>
            )}
          </div>
          {numbers && total > 0 && <TierNumbers id="tier-numbers" list={list} onDetails={openShow} onDrill={drill} onStats={() => setView('stats')} />}
        </div>
        <p className="touch-tip muted">Tap a show to pick it, then tap a tier to place it.</p>
        {grouped && (seriesBusy || seriesError || !series) && <p className="muted" role="status">{seriesError || seriesBusy || 'Grouping series…'}</p>}
        <div
          className={`board-area density-${settings.density}`}
          data-bg={settings.background || undefined}
          style={settings.background?.startsWith('#') ? { background: settings.background } : undefined}
          onContextMenu={(e) => {
            // Right click or long press picks a card up, then one tap on a tier button places it.
            const card = e.target.closest('.card');
            if (card) { e.preventDefault(); setSelected(card.dataset.id); }
          }}
        >
          <BoardDnd onMove={onMove} renderCard={(id) => board.items[id] && <AnimeCard item={board.items[id]} showTitle={settings.titles} showScore={settings.scores} />}>
          <TierBoard list={board} selected={selected} act={act} onMove={onMove} onSelect={onSelect} />
          <section className={`pool panel ${POOL} ${tall ? POOL_TALL : POOL_SHORT}`} aria-label="Unranked">
            {selected && board.items[selected] && (
              <div className={`row ${PLACING}`} role="group" aria-label="Place the picked show">
                <strong>{board.items[selected].title}</strong>
                {[...list.tiers.filter((t) => !t.locked), { id: 'pool', name: 'Unranked' }].map((t) => (
                  <button key={t.id} style={t.color ? { background: t.color, color: '#14152a' } : undefined} onClick={() => onMove([selected], t.id)}>{t.name}</button>
                ))}
                <button onClick={() => (board !== list ? openSeries(selected) : openShow(selected))}>Details</button>
                <button onClick={() => setSelected(null)}>Cancel</button>
              </div>
            )}
            <div className={`row ${POOL_ROW} ${tall ? POOL_ROW_TALL : POOL_ROW_SHORT}`}>
              <h2>Unranked ({tray.length})</h2>
              <input ref={searchRef} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search (/)" aria-label="Search unranked" />
              <select value={poolSort} onChange={(e) => setPoolSort(e.target.value)} aria-label="Sort unranked">
                <option value="added">List order</option><option value="title">Title</option><option value="score">My score</option>
              </select>
              <button className="order-1 max-tab:inline-flex max-tab:items-center max-tab:justify-center max-tab:order-0" disabled={!tray.length} onClick={() => { const from = list.pool.filter((id) => !resting.has(id)); openShow(from[Math.floor(Math.random() * from.length)]); }}>Random pick</button>
              <button aria-pressed={tall} onClick={() => setTall((t) => !t)}>{tall ? 'Shrink' : 'Expand'}</button>
            </div>
            {resting.size > 0 && (
              <p className={`muted text-[.8rem] m-0 mb-2 ${tall ? '' : 'max-tab:hidden'}`}>
                Not here until you score them: {[['on_hold', 'on hold'], ['dropped', 'dropped']].map(([status, name]) => [status, name, [...resting].filter((id) => list.items[id].status === status).length]).filter(([, , n]) => n).map(([status, name, n], i) => (
                  <span key={status}>{i > 0 && ', '}<button className="link" onClick={() => drill({ status, ranked: 'no', score: 'none' })}>{n} {name}</button></span>
                ))}
              </p>
            )}
            <Zone id="pool" center ids={pool} items={board.items} same={list.same} settings={settings} selected={selected} label="Unranked"
              empty={q ? 'No matches' : total ? 'Everything is ranked' : mal.busy || 'Import anime to begin'} onMove={onMove} onSelect={onSelect} />
          </section>
          </BoardDnd>
        </div>
      </div>
    )
  );

  return (
    <Sites.Provider value={siteNames(user)}>
    <div className={SHELL}>
      <header className={TOP}>
        {detail
          ? <button className={`${ICON_BUTTON} tab:hidden -ml-1.5 border-transparent bg-transparent text-fg [&_svg]:size-[22px]`} aria-label="Back" onClick={leaveItem}><Icon name="left" /></button>
          : <img className="hidden size-[30px] flex-none max-tab:block" src={logoIcon} alt="MyAnimeTierList" />}
        <span className="top-title hidden min-w-0 flex-1 truncate font-display text-[1.3rem] leading-tight font-bold tracking-[-.015em] max-tab:block" aria-hidden="true">{TITLES[view]}</span>
        <span className={`sync ${sync.status}`} role="status">{badge}</span>
        <AvatarMenu className="hidden max-tab:inline-flex" {...account} />
      </header>

      <NavBar view={base?.view ?? view} onView={openSection} onMore={() => setMore(true)} onEarly={(v) => PAGES[v]?.preload()} news={!pref.get('swiped')} account={account} />
      {installHelp && <Dialog title="Install the app" onClose={() => setInstallHelp(false)}><InstallApp notify={notify} /></Dialog>}
      {more && (
        <Dialog title="More" className="sheet" onClose={() => setMore(false)}>
          <div className="my-3 grid grid-cols-3 gap-2.5">
            {[['stats', 'Statistics'], ['seasonal', 'Seasonal'], ['play', 'Play'], ['profile', 'Profile']].map(([v, label]) => (
              <button key={v} className={MORE_TILE} aria-current={view === v ? 'page' : undefined} onClick={() => { setView(v); setMore(false); }}><Icon name={v === 'profile' ? 'user' : v} />{label}</button>
            ))}
            <button className={MORE_TILE} onClick={() => { setMore(false); openSettings(); }}><Icon name="gear" />Settings</button>
            <button className={MORE_TILE} onClick={() => { setMore(false); setHelp(true); }}><Icon name="keys" />Shortcuts</button>
            {(install === 'prompt' || install === 'ios') && (
              <button className={MORE_TILE} onClick={() => { setMore(false); if (install === 'prompt') promptInstall(); else setInstallHelp(true); }}><Icon name="download" />Install app</button>
            )}
          </div>
        </Dialog>
      )}

      {tools && (
        <Dialog title="Tier list tools" className="sheet" onClose={() => setTools(false)}>
          <div className="my-3 grid grid-cols-3 gap-2.5">
            {[
              ['image', 'Save image', () => openShare('image'), !total],
              ['link', 'Share link', () => openShare('link'), !total],
              ['expand', 'Full screen', toggleFull],
              ...(user || pref.get('username') ? [['refresh', 'Refresh', loadMal, !!mal.busy]] : []),
              ['gear', 'Settings', openSettings],
            ].map(([icon, label, run, off]) => (
              <button key={label} className={MORE_TILE} disabled={off} onClick={() => { setTools(false); run(); }}><Icon name={icon} />{label}</button>
            ))}
          </div>
          <SheetGroup title="Seasons of a series">{seasons}</SheetGroup>
        </Dialog>
      )}

      <main key={prefEpoch} data-view={view}>
        {storageFull && <p className="warning" role="alert">This browser’s storage is full or blocked, so changes are not saved on this device. Export a backup.</p>}
        {lost && (
          <p className="warning" role="alert">Your saved list is missing, but this device has a snapshot from {new Date(lost.at).toLocaleString()} with {lost.items} anime.{' '}
            <button onClick={() => {
              const restored = migrateAny(lost.workspace);
              if (!restored) return notify('That snapshot could not be read', true);
              dispatch({ type: 'addShows', listId: list.id, lists: Object.values(restored.lists) });
              setLost(null);
              notify('Restored');
            }}>Restore it</button>{' '}
            <button onClick={() => setLost(null)}>Dismiss</button>
          </p>
        )}
        {first.unreadable && (
          <p className="warning" role="alert">Your saved data could not be read. It has been set aside, not deleted.{' '}
            <button onClick={() => saveText(`unreadable-${Date.now()}.json`, first.unreadable, notify)}>Download it</button>{' '}
            <button onClick={openSettings}>See backups</button>
          </p>
        )}

        {base && (
          // Under a show's page it stays in place, unseen, with its filters, search and games as they were.
          <div className={detail ? 'invisible h-0 overflow-hidden' : 'contents'} data-page={base.view}>
            <Covered.Provider value={detail}>{section(base)}</Covered.Provider>
          </div>
        )}
        {view === 'anime' && <DetailsPage key={pageId} page titleHint={preset?.title} {...about} id={pageId} onClose={leaveItem} onShow={(id, title) => openPage('anime', id, title)} />}
        {view === 'series' && seriesOf(pageId, true)}
        {view === 'settings' && <SettingsPage page {...settingsProps} onClose={leaveItem} />}
        {view === 'share' && <SharePage tab={pageId} onTab={tabbed('share')} list={list} user={user} onSignIn={onSignIn} notify={notify} onClose={leaveItem} />}
      </main>

      {details && <Details key={details} {...about} id={details} onClose={() => setDetails(null)} />}
      {finished && (
        <Dialog title={`You finished “${finished.title}”`} onClose={() => setFinished(null)}>
          <p>Mark it Completed on {siteNames(user)}? You can score it next.</p>
          <div className="row end">
            <button onClick={() => setFinished(null)}>Not yet</button>
            <button className="primary" onClick={() => { editMal(finished.id, { status: 'completed' }); if (details) setDetails(finished.id); else if (!(view === 'anime' && pageId === finished.id)) openPage('anime', finished.id); setFinished(null); }}>Mark Completed</button>
          </div>
        </Dialog>
      )}
      {reviewing && (
        <SequelReview found={newSequels} list={list} onClose={() => setReviewing(false)}
          onAdd={(shows) => { shows.forEach((s) => watchLater(s, false)); if (shows.length) notify(`Saved ${shows.length} ${shows.length === 1 ? 'sequel' : 'sequels'} to Plan to Watch`); }}
          onSkip={(ids) => { const next = [...new Set([...skippedSequels, ...ids])].slice(-500); pref.set('seq-skip', JSON.stringify(next)); setSkippedSequels(next); }} />
      )}
      {seriesOpen && seriesOf(seriesOpen, false)}
      {linking && <ShareLink list={list} user={user} onSignIn={onSignIn} notify={notify} onClose={() => setLinking(false)} />}
      {sharing && <ShareImage list={list} notify={notify} onClose={() => setSharing(false)} />}
      {options && <Settings {...settingsProps} onClose={() => setOptions(false)} />}
      {looking.length > 0 && <p className="fixed left-1/2 -translate-x-1/2 bottom-4 z-30 m-0 py-2 px-4 w-max max-w-[92vw] text-[.85rem] bg-surface border border-accent rounded-full shadow-card max-tab:bottom-[calc(var(--tabbar)+10px)]" role="status">Looking for sequels and prequels of “{looking[looking.length - 1]}”…</p>}
      {related[0]?.mode === 'remove' && (
        <RemoveRelated key={related[0].root.id} found={related[0]}
          onConfirm={(rows) => {
            const gone = rows.filter((r) => !onAList(r.show.id));
            gone.forEach((r) => unsave(r.show.id));
            notify(`Removed ${gone.length} more from Plan to Watch`);
          }}
          onClose={() => setRelated((q) => q.slice(1))} />
      )}
      {related[0] && !related[0].mode && (
        <Related key={`${related[0].root.id}-${!!related[0].loading}`} found={related[0]}
          onConfirm={(shows, status) => {
            // Plan to Watch unless another status was chosen; what has not aired yet can only be planned.
            const later = shows.filter((x) => status === 'plan_to_watch' || x.airing === 'NOT_YET_RELEASED');
            const seen = shows.filter((x) => !later.includes(x));
            later.forEach(saveLater);
            if (seen.length) addToBoard(related[0].listId, seen.map(toItem), status);
            notify([later.length && `${later.length} added to Plan to Watch`, seen.length && `${seen.length} added as ${STATUS_LABELS[status]}`].filter(Boolean).join(', '));
          }}
          onClose={() => { setRelated((q) => q.slice(1)); goBack(related[0].ticket, related[0].root.id); }} />
      )}
      {help && (
        <Dialog title="Keyboard shortcuts" onClose={() => setHelp(false)}>
          <dl className="keys">
            {[['Ctrl/Cmd+Z', 'Undo'], ['Ctrl/Cmd+Shift+Z, Ctrl+Y', 'Redo'], ['/', 'Search'], ['Esc', 'Deselect or close'], ['Enter / Space', 'Open details, or place the picked show'], ['S', 'Pick up a show'], ['Arrows', 'Move focus'], ['Shift+Arrows', 'Move the show'], ['1–9', 'Send to tier'], ['0 / Backspace', 'Send to Unranked'], ['?', 'This help']]
              .map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
          </dl>
        </Dialog>
      )}
      <Toaster position="top-center" offset={84} mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 8px)' }} closeButton duration={6000} visibleToasts={3} theme="system"
        toastOptions={{ classNames: { toast: '!bg-raised !text-fg !border-line !rounded-full !shadow-card', error: '!border-danger', closeButton: '!bg-raised !text-fg !border-line' } }} />
    </div>
    </Sites.Provider>
  );
}
