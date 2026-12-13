import { useCallback, useEffect, useRef, useState } from "react";
import CoverFace from "./CoverFace.jsx";
import { readDevice, writeDevice } from "../lib/device.js";
import { FORMATS, browseVars, undoPlan, usable } from "../lib/swipe.js";
import { FORMAT_LABEL, seasonText } from "../lib/media.js";

const SKIPPED = "mal-swipe-skipped-v1";
const GENRES = ["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Horror", "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller"];
const THRESHOLD = 90;

/** One suggestion at a time. Swipe (or use the buttons / arrow keys): right adds it to Unranked, left skips it. */
export default function DiscoverView({ catalog, list, onAdd, onOpen, dispatch, setStatus }) {
  const [filters, setFilters] = useState({ genre: "", year: "", format: "", minMal: 0, includeListed: false });
  const [skipped, setSkipped] = useState(() => readDevice(SKIPPED, {}));
  const [queue, setQueue] = useState([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const [history, setHistory] = useState([]);
  const [tab, setTab] = useState("discover");
  const [mal, setMal] = useState(null); // MAL details of the front card, when available
  const [malOff, setMalOff] = useState(false);
  const seen = useRef(new Set());
  const gen = useRef(0);
  const drag = useRef(null);
  const [dx, setDx] = useState(0);

  const front = queue[0];
  const save = (next) => { setSkipped(next); writeDevice(SKIPPED, next); };

  const load = useCallback(async (p, reset = false) => {
    const mine = ++gen.current;
    setLoading(true); setError("");
    try {
      const r = await catalog.browse(browseVars(filters, p), { onWait: (s) => mine === gen.current && setWait(s) });
      if (mine !== gen.current) return;
      const fresh = usable(r.value.media, { list, skipped, seen: seen.current, includeListed: filters.includeListed });
      fresh.forEach((m) => seen.current.add(m.malId));
      setQueue((q) => (reset ? fresh : [...q, ...fresh]));
      setPage(p); setHasNext(r.value.hasNext);
      if (r.error) setError(`Showing a saved copy (${r.error.message}).`);
    } catch (e) {
      if (mine === gen.current) setError(e.message);
    }
    if (mine === gen.current) { setLoading(false); setWait(0); }
  }, [catalog, filters, list, skipped]);

  // new filters = a new deck
  useEffect(() => { seen.current = new Set(); setQueue([]); setHistory([]); load(1, true); }, [filters.genre, filters.year, filters.format, filters.includeListed]); // eslint-disable-line react-hooks/exhaustive-deps
  // keep a few cards ahead
  useEffect(() => { if (tab === "discover" && !loading && !error && hasNext && queue.length < 4) load(page + 1); }, [queue.length, loading, hasNext, error, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // MAL score of the front card (cached); lets the minimum-score filter work on MyAnimeList's own number
  useEffect(() => {
    setMal(null);
    if (!front || malOff) return;
    let live = true;
    catalog.mal(front.malId).then((m) => {
      if (!live) return;
      if (m.unavailable) { setMalOff(true); return; }
      setMal(m.value);
      if (filters.minMal && m.value?.score && m.value.score < filters.minMal) setQueue((q) => q.filter((x) => x.malId !== front.malId));
    }).catch(() => {});
    return () => { live = false; };
  }, [front?.malId, malOff]); // eslint-disable-line react-hooks/exhaustive-deps

  function act(action) {
    if (!front) return;
    const entry = { id: String(front.malId), media: front, action, addedNew: !list.items[String(front.malId)] };
    setHistory((h) => [...h, entry].slice(-30));
    setQueue((q) => q.slice(1));
    setDx(0);
    if (action === "add") onAdd(front);
    else save({ ...skipped, [front.malId]: { t: Date.now(), title: front.title, cover: front.cover } });
  }
  function undo() {
    const entry = history[history.length - 1];
    if (!entry) return;
    const plan = undoPlan(entry, list);
    if (plan.unskip) { const { [entry.media.malId]: _x, ...rest } = skipped; save(rest); }
    else if (plan.remove) { dispatch({ type: "remove", ids: [plan.remove] }); setStatus(`Removed “${entry.media.title}” again.`); }
    else setStatus(`“${entry.media.title}” was changed since, so it stays in your list.`);
    seen.current.delete(entry.media.malId);
    setQueue((q) => [entry.media, ...q]);
    setHistory((h) => h.slice(0, -1));
  }

  useEffect(() => {
    if (tab !== "discover") return;
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.key === "ArrowRight") act("add"); else if (e.key === "ArrowLeft") act("skip");
      else if (e.key === "Enter" && front) onOpen(front); else if (e.key === "z" || e.key === "Backspace") undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const dxRef = useRef(0);
  const pointer = {
    onPointerDown: (e) => { drag.current = e.clientX; dxRef.current = 0; e.currentTarget.setPointerCapture?.(e.pointerId); },
    onPointerMove: (e) => { if (drag.current !== null) { dxRef.current = e.clientX - drag.current; setDx(dxRef.current); } },
    onPointerUp: () => {
      const d = dxRef.current; drag.current = null; dxRef.current = 0;
      if (d > THRESHOLD) act("add"); else if (d < -THRESHOLD) act("skip"); else setDx(0);
    },
    onPointerCancel: () => { drag.current = null; setDx(0); },
  };
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const skippedList = Object.entries(skipped).sort((a, b) => b[1].t - a[1].t);
  const score = mal?.score;
  const hiddenByMal = filters.minMal > 0 && malOff;

  return (
    <div className="stack">
      <div className="tabs" role="group" aria-label="Discover sections">
        <button type="button" className="tab" aria-current={tab === "discover" ? "true" : undefined} onClick={() => setTab("discover")}>Discover</button>
        <button type="button" className="tab" aria-current={tab === "skipped" ? "true" : undefined} onClick={() => setTab("skipped")}>Skipped ({skippedList.length})</button>
      </div>

      {tab === "skipped" ? (
        !skippedList.length ? <p className="panel hint">Nothing skipped yet. Anime you skip are kept here so you can bring them back.</p> : (
          <ul className="media-grid">
            {skippedList.map(([id, s]) => (
              <li key={id} className="media-card">
                <button type="button" className="card media-cover" onClick={() => onOpen({ malId: +id, title: s.title, cover: s.cover })} aria-label={`Details for ${s.title}`}><CoverFace img={s.cover} title={s.title} showTitle={false} /></button>
                <div className="media-body"><h3>{s.title}</h3>
                  <div className="row"><button type="button" onClick={() => { const { [id]: _x, ...rest } = skipped; save(rest); }}>Bring back</button></div></div>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div className="panel row">
            <label className="field">Genre<select value={filters.genre} onChange={(e) => set({ genre: e.target.value })}><option value="">Any</option>{GENRES.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label className="field">Year<input type="number" min="1960" max="2100" placeholder="Any" value={filters.year} onChange={(e) => set({ year: e.target.value })} /></label>
            <label className="field">Format<select value={filters.format} onChange={(e) => set({ format: e.target.value })}><option value="">Any</option>{FORMATS.map((f) => <option key={f} value={f}>{FORMAT_LABEL[f] || f}</option>)}</select></label>
            <label className="field">Min MAL score<select value={filters.minMal} onChange={(e) => set({ minMal: +e.target.value })}>{[0, 6, 7, 7.5, 8, 8.5].map((n) => <option key={n} value={n}>{n ? `${n}+` : "Any"}</option>)}</select></label>
            <label className="chk"><input type="checkbox" checked={filters.includeListed} onChange={(e) => set({ includeListed: e.target.checked })} /> Include anime already in my lists</label>
          </div>
          {hiddenByMal && <p className="hint" role="note">MyAnimeList scores aren't available on this site (they need MAL_CLIENT_ID), so the minimum score isn't applied.</p>}
          {filters.minMal > 0 && !malOff && <p className="hint">The minimum MAL score is checked as each card comes up; anime below it are skipped automatically.</p>}

          {error && <div className="warn" role="alert">{error} <button type="button" onClick={() => load(page + (queue.length ? 1 : 0), !queue.length)}>Try again</button></div>}
          {front ? (
            <div className="swipe-wrap">
              <article className="swipe-card" style={{ transform: `translateX(${dx}px) rotate(${dx / 25}deg)` }} {...pointer} aria-label={front.title}>
                <div className="swipe-hint left" style={{ opacity: Math.min(1, -dx / THRESHOLD) }}>SKIP</div>
                <div className="swipe-hint right" style={{ opacity: Math.min(1, dx / THRESHOLD) }}>ADD</div>
                <div className="card static swipe-cover"><CoverFace img={front.cover} title={front.title} showTitle={false} /></div>
                <h3>{front.title}</h3>
                <p className="hint">{[FORMAT_LABEL[front.format] || front.format, seasonText(front), front.episodes && `${front.episodes} ep`, score ? `MAL ${score.toFixed(2)}` : front.alScore && `AniList ${front.alScore}%`].filter(Boolean).join(" · ")}</p>
                {front.genres.length > 0 && <p className="hint">{front.genres.slice(0, 4).join(" · ")}</p>}
                {front.synopsis && <p className="swipe-syn">{front.synopsis.slice(0, 180)}{front.synopsis.length > 180 ? "…" : ""}</p>}
              </article>
              <div className="row swipe-actions">
                <button type="button" onClick={() => act("skip")} aria-label="Skip">✕ Skip</button>
                <button type="button" onClick={() => onOpen(front)}>Details</button>
                <button type="button" onClick={undo} disabled={!history.length}>↶ Undo</button>
                <button type="button" className="primary" onClick={() => act("add")} aria-label="Add to my list">♥ Add to list</button>
              </div>
              <p className="hint">Swipe the card, or use the buttons. Keys: ← skip, → add, Enter details, Z undo. Added anime go to Unranked as Plan to Watch.</p>
            </div>
          ) : loading ? <p className="hint" role="status">{wait ? `Waiting ${wait}s for AniList's rate limit…` : "Finding anime…"}</p>
            : !error && (
              <div className="panel empty">
                <p>No more suggestions{filters.genre || filters.year || filters.format ? " for these filters" : ""}.</p>
                <p className="hint">Try other filters{!filters.includeListed ? ", include anime already in your lists," : ""} or bring back skipped anime.</p>
                {history.length > 0 && <button type="button" onClick={undo}>↶ Undo last swipe</button>}
              </div>
            )}
        </>
      )}
    </div>
  );
}
