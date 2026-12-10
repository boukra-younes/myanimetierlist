import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Header from "./components/Header.jsx";
import Loader, { initialUsername } from "./components/Loader.jsx";
import TierBoard from "./components/TierBoard.jsx";
import Pool from "./components/Pool.jsx";
import { freshState, isTierState, loadLocal, saveLocal, tierReducer } from "./lib/tierState.js";
import { getMe, loadSaved, saveRemote } from "./lib/account.js";
import { fetchListByUsername } from "./lib/mal.js";

export default function App() {
  const [state, dispatch] = useReducer(tierReducer, null, () => loadLocal() || freshState());
  const stateRef = useRef(state);
  stateRef.current = state;

  const [status, setStatusRaw] = useState({ msg: "", err: false });
  const setStatus = useCallback((msg, err = false) => setStatusRaw({ msg, err }), []);
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState(initialUsername);
  const [options, setOptions] = useState({ titles: true, scores: false });

  // drag (desktop) and tap-to-place (phone)
  const [dragId, setDragId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const drag = useMemo(() => ({ id: dragId, start: setDragId, end: () => setDragId(null) }), [dragId]);
  const selection = useMemo(() => ({
    id: selectedId,
    toggle: (id) => setSelectedId((cur) => (cur === id ? null : id)),
    clear: () => setSelectedId(null),
  }), [selectedId]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") setSelectedId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // keep a copy in this browser
  useEffect(() => { saveLocal(state); }, [state]);

  /* ---------- account: login + saving to the site ---------- */
  const [account, setAccount] = useState({ available: null, me: null });
  const [sync, setSync] = useState("");
  const remoteReady = useRef(false);
  const lastSynced = useRef("");

  const pushNow = useCallback(async (s) => {
    const json = JSON.stringify(s);
    setSync("Saving…");
    try {
      await saveRemote(s);
      lastSynced.current = json;
      setSync("Saved to your account");
    } catch (e) {
      if (e.loggedOut) { setAccount((a) => ({ ...a, me: null })); remoteReady.current = false; setSync("Logged out. Log in again to keep saving."); }
      else setSync(`Couldn't save (${e.message}). Will retry on your next change.`);
    }
  }, []);

  // first load: who's logged in, and their saved tier list
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    if (params.has("login")) {
      if (params.get("login") === "error") setStatus(`MyAnimeList login didn't finish: ${params.get("reason") || "unknown error"}`, true);
      window.history.replaceState(null, "", window.location.pathname);
    } else if (Object.keys(stateRef.current.items).length) {
      setStatus("Restored your last tier list from this browser.");
    }

    (async () => {
      const { available, me } = await getMe();
      if (cancelled) return;
      setAccount({ available, me: me || null });
      if (!me) return;

      setSync("Loading your saved tier list…");
      let hasItems = Object.keys(stateRef.current.items).length > 0;
      try {
        const saved = await loadSaved();
        if (cancelled) return;
        if (saved && isTierState(saved)) {
          const { savedAt, ...tierState } = saved;
          lastSynced.current = JSON.stringify(tierState);
          dispatch({ type: "replace", state: tierState });
          hasItems = Object.keys(tierState.items).length > 0;
          setSync("Loaded from your account");
          setStatus(`Welcome back, ${me.name}. Your saved tier list is loaded.`);
        } else if (hasItems) {
          await pushNow(stateRef.current); // first login: keep what's in this browser
        } else {
          setSync("");
        }
      } catch (e) {
        setSync(`Couldn't load your saved list (${e.message}).`);
      }
      remoteReady.current = true;

      // nothing at all yet: fetch their MAL list automatically
      if (!hasItems) {
        setUsername(me.name);
        setBusy(true);
        try {
          const list = await fetchListByUsername(me.name, [2, 1], (m) => setStatus(m));
          dispatch({ type: "import", list });
          setStatus(`Loaded ${list.length} shows for ${me.name}. Start ranking below.`);
        } catch (e) {
          setStatus(e.message, true);
        }
        setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [pushNow, setStatus]);

  // save to the account a moment after each change
  useEffect(() => {
    if (!account.me || !remoteReady.current) return;
    if (JSON.stringify(state) === lastSynced.current) return;
    setSync("Unsaved changes…");
    const t = setTimeout(() => pushNow(state), 1200);
    return () => clearTimeout(t);
  }, [state, account.me, pushNow]);

  /* ---------- list loading helpers ---------- */
  const importList = useCallback((list) => dispatch({ type: "import", list }), []);
  const addCovers = useCallback((covers) => dispatch({ type: "covers", covers }), []);
  // shows that don't already have a cover image from an earlier load
  const needsCover = useCallback((ids) => ids.filter((id) => !stateRef.current.items[id]?.img), []);

  return (
    <div className={`wrap${options.titles ? "" : " hide-titles"}${selectedId ? " selecting" : ""}`}>
      <Header account={account} sync={sync} options={options} setOptions={setOptions} setStatus={setStatus} />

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
      <div className={`status${status.err ? " err" : ""}`} role="status">{status.msg}</div>

      <section className="stack">
        <div className="row spread">
          <h2>2. Rank them</h2>
          <div className="row">
            <button type="button" onClick={() => dispatch({ type: "addTier" })}>Add tier</button>
            <button type="button" title="Place shows into tiers from the score you gave them on MAL"
              onClick={() => { dispatch({ type: "autoScore" }); setStatus("Placed shows by your MAL score. Unscored shows stayed in Unranked."); }}>
              Auto-fill from my scores
            </button>
            <button type="button" onClick={() => dispatch({ type: "unrankAll" })}>Move all back to unranked</button>
          </div>
        </div>
        <TierBoard state={state} dispatch={dispatch} drag={drag} selection={selection} showScore={options.scores} />
        <p className="hint">Click a tier name to rename it. Use ▲ ▼ to reorder tiers and ● to change color.</p>
      </section>

      <Pool state={state} dispatch={dispatch} drag={drag} selection={selection} showScore={options.scores} />
    </div>
  );
}
