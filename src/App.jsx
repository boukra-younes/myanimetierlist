import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Header from "./components/Header.jsx";
import Loader, { initialUsername } from "./components/Loader.jsx";
import TierBoard from "./components/TierBoard.jsx";
import Pool from "./components/Pool.jsx";
import ListBar from "./components/ListBar.jsx";
import ListsView from "./components/ListsView.jsx";
import { loadPref, savePref } from "./lib/tierState.js";
import { activeList, historyInfo, initStore, listsInOrder, storeReducer } from "./lib/store.js";
import { loadWorkspace, saveWorkspace, switchOwner } from "./lib/storage.js";
import ExportDialog from "./components/ExportDialog.jsx";
import Stage from "./components/Stage.jsx";
import BoardTools from "./components/BoardTools.jsx";
import LibraryView from "./components/LibraryView.jsx";
import StatsView from "./components/StatsView.jsx";
import PlayView from "./components/PlayView.jsx";
import ShortcutsDialog from "./components/ShortcutsDialog.jsx";
import InfoPanel from "./components/InfoPanel.jsx";
import RecommendationsView from "./components/RecommendationsView.jsx";
import SeasonalView from "./components/SeasonalView.jsx";
import { catalog } from "./lib/catalog.js";
import { toListItem, toWatchEntry } from "./lib/add.js";
import { getMe, loadSaved, saveRemote, updateMal } from "./lib/account.js";
import { loadSnapshots, planSnapshot, saveSnapshots } from "./lib/snapshots.js";
import { fetchListByUsername } from "./lib/mal.js";
import { BACKGROUNDS, itemCount, mergeWorkspaces, migrateAny, rankedCount, workspaceSignature } from "../shared/schema.js";

export default function App() {
  const [store, dispatchStore] = useReducer(storeReducer, null, () => initStore(loadWorkspace(), loadPref("active")));
  const storeRef = useRef(store);
  storeRef.current = store;
  const list = activeList(store); // the open list; it carries { items, pool, tiers } directly
  const { canUndo, canRedo } = historyInfo(store);

  const dispatch = useCallback((action) => dispatchStore({ type: "board", action }), []);
  const undo = useCallback(() => dispatchStore({ type: "undo" }), []);
  const redo = useCallback(() => dispatchStore({ type: "redo" }), []);
  const setOptions = useCallback((patch) => dispatchStore({ type: "settings", patch }), []);
  const options = list.settings;

  const [view, setView] = useState("editor");
  const [libFilter, setLibFilter] = useState(null); // set when a statistic is followed to the Library
  const [status, setStatusRaw] = useState({ msg: "", err: false });
  const setStatus = useCallback((msg, err = false) => setStatusRaw({ msg, err, n: Date.now() }), []);
  // notices fade on their own (errors stay a little longer)
  useEffect(() => {
    if (!status.msg) return;
    const t = setTimeout(() => setStatusRaw({ msg: "", err: false }), status.err ? 12000 : 6000);
    return () => clearTimeout(t);
  }, [status]);
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState(initialUsername);

  // drag (desktop) and tap-to-place (phone)
  const [dragId, setDragId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const drag = useMemo(() => ({ id: dragId, start: setDragId, end: () => setDragId(null) }), [dragId]);
  // information panel: { target, fromBoard, opener }
  const [panel, setPanel] = useState(null);
  const openPanel = useCallback((target, fromBoard = false) => setPanel({ target, fromBoard, opener: document.activeElement }), []);
  const openItem = useCallback((id, fromBoard = false) => {
    const it = activeList(storeRef.current).items[id];
    if (it) openPanel({ malId: /^\d+$/.test(it.id) ? +it.id : null, title: it.title, cover: it.img }, fromBoard);
  }, [openPanel]);
  const closePanel = useCallback(() => {
    const opener = panel?.opener;
    setPanel(null);
    // a card moved from the panel is a new element in its new row
    requestAnimationFrame(() => {
      const moved = opener?.dataset?.id && document.querySelector(`.card[data-id="${CSS.escape(opener.dataset.id)}"]`);
      (opener?.isConnected ? opener : moved)?.focus({ preventScroll: true });
    });
  }, [panel]);
  const selection = useMemo(() => ({
    id: selectedId,
    open: (id) => openItem(id, true),
    clear: () => setSelectedId(null),
  }), [selectedId, openItem]);

  useEffect(() => { setSelectedId(null); }, [store.activeId, view]);

  // keyboard: Esc cancels a selection; Ctrl/Cmd+Z undo; Ctrl/Cmd+Shift+Z or Ctrl+Y redo (never while typing in a field)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setSelectedId(null);
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector("dialog[open]")) {
        if (e.key === "/") { const box = document.getElementById(view === "library" ? "library-search" : "pool-search"); if (box) { e.preventDefault(); box.focus(); } }
        else if (e.key === "?") { e.preventDefault(); setDialog("keys"); }
      }
      if (view !== "editor" || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, undo, redo]);

  // keep a copy in this browser
  const [localOk, setLocalOk] = useState(true);
  useEffect(() => { setLocalOk(saveWorkspace(store.ws)); }, [store.ws]);
  useEffect(() => { savePref("active", store.activeId); }, [store.activeId]);

  // automatic local snapshots (also protects people who never log in)
  const prevWs = useRef(store.ws);
  const snaps = useRef(null);
  useEffect(() => {
    const prev = prevWs.current;
    prevWs.current = store.ws;
    if (prev === store.ws) return;
    snaps.current ??= loadSnapshots();
    const next = planSnapshot(snaps.current, prev, store.ws);
    if (next !== snaps.current) snaps.current = saveSnapshots(next);
  }, [store.ws]);

  const [dialog, setDialog] = useState(null); // "export" | "share"

  /* ---------- account: login + saving to the site ---------- */
  const [account, setAccount] = useState({ available: null, me: null });
  const accountRef = useRef(account);
  accountRef.current = account;
  const [syncState, setSyncState] = useState({ text: "", kind: "info" });
  const setSync = useCallback((text, kind = "info") => setSyncState({ text, kind }), []);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [retry, setRetry] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const remoteReady = useRef(false);
  const remoteRev = useRef(0); // the account revision our copy is based on
  const lastSynced = useRef(""); // signature of what the account is known to hold

  const pushNow = useCallback(async (ws) => {
    setSync("Saving…", "saving");
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { rev } = await saveRemote(ws, remoteRev.current);
        remoteRev.current = rev;
        lastSynced.current = workspaceSignature(ws);
        setSync("Saved to your account", "saved");
        return true;
      } catch (e) {
        if (e.loggedOut) { setAccount((a) => ({ ...a, me: null })); remoteReady.current = false; setSync("Logged out. Log in again to keep saving. Your changes are kept on this device.", "error"); return false; }
        if (e.conflict) { // another device saved first: merge its changes with ours, then try again
          try {
            ws = mergeWorkspaces(storeRef.current.ws, migrateAny(e.workspace).ws);
          } catch { setSync("Couldn't merge with your account. Export a JSON backup to be safe.", "error"); return false; }
          remoteRev.current = e.rev;
          dispatchStore({ type: "replaceWorkspace", ws });
          continue;
        }
        const offline = e instanceof TypeError || navigator.onLine === false; // fetch() throws TypeError when the network is down
        setSync(offline ? "Can't reach the server. Changes are kept on this device and will sync automatically." : `Couldn't save (${e.message}). Your changes are kept on this device and will be retried.`, offline ? "offline" : "error");
        setTimeout(() => setRetry((n) => n + 1), 20000);
        return false;
      }
    }
    setSync("Your account changed on another device while saving. Will retry.", "error");
    setTimeout(() => setRetry((n) => n + 1), 5000);
    return false;
  }, []);

  /** Resolves true once the account holds what's on screen. */
  const flush = useCallback(async () => {
    if (!remoteReady.current) return false;
    const ws = storeRef.current.ws;
    return workspaceSignature(ws) === lastSynced.current ? true : pushNow(ws);
  }, [pushNow]);

  useEffect(() => {
    const up = () => { setOnline(true); setRetry((n) => n + 1); };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  // first load: who's logged in, and their saved tier lists
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    if (params.has("login")) {
      if (params.get("login") === "error") setStatus(`MyAnimeList login didn't finish: ${params.get("reason") || "unknown error"}`, true);
      window.history.replaceState(null, "", window.location.pathname);
    } else if (itemCount(activeList(storeRef.current))) {
      setStatus("Restored your last tier list from this browser.");
    }

    (async () => {
      const { available, me } = await getMe();
      if (cancelled) return;
      setAccount({ available, me: me || null });
      if (!me) return;

      setSync("Loading your saved tier lists…", "saving");
      const anyItems = (ws) => Object.values(ws.lists).some((l) => itemCount(l) > 0);

      // "owner" = the account this browser last synced with
      const owner = loadPref("owner");
      let localWs = storeRef.current.ws;
      if (owner && owner !== me.id) {
        const next = switchOwner(owner, me.id, localWs, loadSnapshots());
        localWs = next.ws;
        snaps.current = saveSnapshots(next.snapshots);
        prevWs.current = localWs; // don't snapshot the other person's lists into this person's backups
        dispatchStore({ type: "replaceWorkspace", ws: localWs });
      }
      savePref("owner", me.id);
      const firstSync = loadPref("synced") !== me.id;

      let hasItems = anyItems(localWs);
      try {
        const saved = await loadSaved();
        if (cancelled) return;
        remoteReady.current = true;
        if (saved) {
          const remote = migrateAny(saved.workspace).ws;
          remoteRev.current = saved.rev || 0;
          lastSynced.current = workspaceSignature(remote);
          const current = owner && owner !== me.id ? localWs : storeRef.current.ws;
          const merged = mergeWorkspaces(current, remote, { firstSync });
          dispatchStore({ type: "replaceWorkspace", ws: merged }); // if this differs from the account, the save effect pushes it
          hasItems = anyItems(merged);
          setSync("Loaded from your account", "saved");
          setStatus(`Welcome back, ${me.name}. Your saved tier lists are loaded.`);
        } else if (hasItems) {
          await pushNow(storeRef.current.ws); // first login: keep what's in this browser
        } else {
          setSync("");
        }
        savePref("synced", me.id);
      } catch (e) {
        // never save over an account we haven't read: try loading again instead
        setSync(`Couldn't load your saved lists (${e.message}). Working from this device and retrying.`, e instanceof TypeError ? "offline" : "error");
        setTimeout(() => setLoadAttempt((n) => n + 1), 15000);
        return;
      }

      // nothing at all yet: fetch their MAL list automatically
      if (!hasItems) {
        setUsername(me.name);
        setBusy(true);
        try {
          const items = await fetchListByUsername(me.name, [2, 1], (m) => setStatus(m));
          dispatch({ type: "import", list: items });
          setStatus(`Loaded ${items.length} shows for ${me.name}. Start ranking below.`);
        } catch (e) {
          setStatus(e.message, true);
        }
        setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [pushNow, setStatus, dispatch, loadAttempt]);

  // save to the account a moment after each change
  useEffect(() => {
    if (!account.me || !remoteReady.current) return;
    if (workspaceSignature(store.ws) === lastSynced.current) return;
    setSync("Unsaved changes…", "unsaved");
    const t = setTimeout(() => pushNow(store.ws), 1200);
    return () => clearTimeout(t);
  }, [store.ws, account.me, pushNow, retry]);

  /* ---------- list loading helpers ---------- */
  const importList = useCallback((items) => dispatch({ type: "import", list: items }), [dispatch]);
  const addCovers = useCallback((covers) => dispatch({ type: "covers", covers }), [dispatch]);
  /** Adds one show to the open list's unranked pool. A show already there is left exactly as it is. */
  const addToPool = useCallback((media) => {
    if (!media.malId || activeList(storeRef.current).items[String(media.malId)]) return;
    const item = { ...toListItem(media), status: "Plan to Watch" };
    dispatch({ type: "import", list: [item] });
    setStatus(`Added “${media.title}” to Unranked as Plan to Watch. Undo is in the editor (Ctrl+Z).`);
    if (accountRef.current.me) updateMal(item.id, { status: "Plan to Watch" })
      .then(() => setStatus(`“${media.title}” is now Plan to Watch on your MyAnimeList.`))
      .catch((e) => setStatus(`Added locally, but MyAnimeList wasn't updated: ${e.message}`, true));
  }, [dispatch, setStatus]);
  /** Changes status/score of a show here and on the real MyAnimeList (when logged in). */
  const changeMal = useCallback(async (id, change) => {
    const prev = activeList(storeRef.current).items[id];
    dispatch({ type: "setMal", id, ...change });
    if (!accountRef.current.me) return setStatus("Changed here only. Log in with MyAnimeList to update your real list.");
    try { await updateMal(id, change); setStatus("Updated on MyAnimeList."); }
    catch (e) {
      dispatch({ type: "setMal", id, status: prev?.status ?? "", score: prev?.score ?? 0 });
      setStatus(`MyAnimeList wasn't updated: ${e.message}`, true);
    }
  }, [dispatch, setStatus]);
  const addToWatchlist = useCallback((media) => dispatchStore({ type: "watch", entry: toWatchEntry(media) }), []);
  // shows that don't already have a cover image from an earlier load
  const needsCover = useCallback((ids) => ids.filter((id) => !activeList(storeRef.current).items[id]?.img), []);

  const statusLine = (
    <div className={`toast${status.err ? " err" : ""}${status.msg ? " show" : ""}`} role={status.err ? "alert" : "status"} aria-live="polite">
      <span>{status.msg}</span>
      {status.msg && <button type="button" className="toast-x" aria-label="Dismiss message" onClick={() => setStatusRaw({ msg: "", err: false })}>✕</button>}
    </div>
  );

  return (
    <div className={`wrap${options.titles ? "" : " hide-titles"}${selectedId ? " selecting" : ""}`}>
      <Header account={account} sync={syncState} online={online} options={options} setOptions={setOptions} setStatus={setStatus} />

      <nav className="tabs" aria-label="Sections">
        {[["editor", "Editor"], ["library", "Library"], ["stats", "Statistics"], ["foryou", "For you"], ["seasonal", "Seasonal"], ["play", "Play"], ["lists", "My Lists"]].map(([id, label]) => (
          <button key={id} type="button" className="tab" data-view={id} aria-current={view === id ? "page" : undefined} ref={view === id ? (el) => el?.scrollIntoView?.({ inline: "center", block: "nearest" }) : undefined} onClick={() => { setView(id); setStatus(""); }}><span>{label}</span></button>
        ))}
        <button type="button" className="tab-list" onClick={() => setView("lists")} title="Active tier list — open My Lists" aria-label={`Active list: ${list.title}. Open My Lists`}><span>{list.title}</span></button>
        <button type="button" className="tab tab-end" onClick={() => setDialog("keys")} title="Keyboard shortcuts (?)"><span>Shortcuts</span></button>
      </nav>
      <main className="main">
      {!localOk && (
        <div className="warn" role="alert">This browser couldn't store your lists (storage is full or blocked). Use My Lists → Export to keep a copy.</div>
      )}

      {view === "library" ? (
        <>
          {statusLine}
          <LibraryView key={`${list.id}:${libFilter?.n || 0}`} initial={libFilter} list={list} dispatch={dispatch} setStatus={setStatus} onOpen={openItem} />
        </>
      ) : view === "foryou" ? (
        <>
          {statusLine}
          <RecommendationsView key={list.id} catalog={catalog} list={list} dismissed={store.ws.dismissed} dispatchStore={dispatchStore} onAdd={addToPool} onOpen={openPanel} />
        </>
      ) : view === "seasonal" ? (
        <>
          {statusLine}
          <SeasonalView catalog={catalog} list={list} watchlist={store.ws.watchlist} dispatchStore={dispatchStore} onAdd={addToPool} onOpen={openPanel} />
        </>
      ) : view === "stats" ? (
        <StatsView list={list} lists={listsInOrder(store)} dispatch={dispatch}
          onSwitch={(id) => dispatchStore({ type: "switchList", id })}
          onShow={(f) => { setLibFilter({ ...f, n: Date.now() }); setView("library"); }}
          onOpen={(id) => openItem(id)} />
      ) : view === "play" ? (
        <>
          {statusLine}
          <PlayView list={list} lists={listsInOrder(store)} onSwitch={(id) => dispatchStore({ type: "switchList", id })} dispatch={dispatch} setStatus={setStatus}
            catalog={catalog} onAdd={addToPool} onOpen={openPanel} username={account.me?.name || loadPref("user")} />
        </>
      ) : view === "lists" ? (
        <>
          {statusLine}
          <ListsView store={store} dispatch={dispatchStore} account={account} setStatus={setStatus} onOpenEditor={() => setView("editor")} flush={flush} />
        </>
      ) : (
        <>
          <details className="importer" open={!itemCount(list) || undefined}>
            <summary><b>Import anime</b> <span className="hint">from MyAnimeList, an export file or an example</span></summary>
          <Loader
            username={username}
            setUsername={setUsername}
            importList={importList}
            addCovers={addCovers}
            needsCover={needsCover}
            setStatus={setStatus}
            busy={busy}
            setBusy={setBusy}
          />
          </details>
          {statusLine}

          <section className="stack">
            <ListBar
              lists={listsInOrder(store)}
              activeId={store.activeId}
              description={list.description}
              canUndo={canUndo}
              canRedo={canRedo}
              onSwitch={(id) => dispatchStore({ type: "switchList", id })}
              onUndo={undo}
              onRedo={redo}
              onManage={() => setView("lists")}
            />
            <div className="toolbar" role="toolbar" aria-label="Board actions">
              <button type="button" onClick={() => dispatch({ type: "addTier" })}>+ Add tier</button>
              <button type="button" title="Place shows into tiers from the score you gave them on MAL"
                onClick={() => { dispatch({ type: "autoScore" }); setStatus("Placed shows by your MAL score. Unscored shows stayed in Unranked."); }}>
                Auto-fill from scores
              </button>
              <button type="button" onClick={() => dispatch({ type: "unrankAll" })}>Unrank all</button>
              <span className="grow" />
              <button type="button" className="primary" onClick={() => setDialog("export")} disabled={!itemCount(list)}>Export PNG</button>
            </div>
            <BoardTools key={list.id} list={list} templates={store.ws.templates} dispatch={dispatch} dispatchStore={dispatchStore} setOptions={setOptions} />
            <p className="hint tip">Click a tier name to rename · ▲ ▼ reorder · ● color · Ctrl+Z undoes.</p>
          </section>

          <Stage
            compact={!!options.compact}
            comfy={!!options.comfy}
            onDensity={(d) => setOptions({ compact: d === "compact", comfy: d === "comfy" })}
            list={list}
            onMove={(move) => dispatch({ type: "move", ...move })}
            counts={`${itemCount(list)} anime · ${rankedCount(list)} ranked · ${list.pool.length} unranked`}
          >
            <TierBoard state={list} dispatch={dispatch} drag={drag} selection={selection} showScore={options.scores} background={BACKGROUNDS[options.bg] || options.bg} />
            <Pool state={list} dispatch={dispatch} drag={drag} selection={selection} showScore={options.scores} />
          </Stage>
        </>
      )}
      </main>
      {panel && (
        <InfoPanel key={`${panel.target.malId || panel.target.alId}`} target={panel.target} catalog={catalog} list={list} watchlist={store.ws.watchlist}
          dispatch={dispatch} dispatchStore={dispatchStore} onAdd={addToPool} onWatch={addToWatchlist} onMal={changeMal} loggedIn={!!account.me} onClose={closePanel}
          onPick={panel.fromBoard ? (id) => { setSelectedId(id); closePanel(); } : null} />
      )}
      {dialog === "keys" && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === "export" && <ExportDialog list={list} username={account.me?.name || loadPref("user")} onClose={() => setDialog(null)} />}
    </div>
  );
}
