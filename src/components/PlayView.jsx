import { Suspense, lazy, useState } from "react";

const TournamentView = lazy(() => import("./TournamentView.jsx"));
const WrappedView = lazy(() => import("./WrappedView.jsx"));
const DiscoverView = lazy(() => import("./DiscoverView.jsx"));

const MODES = [
  ["tournament", "Tournament", "Pick between two anime at a time to build a ranking."],
  ["wrapped", "Anime Wrapped", "A recap of what you added and ranked, with a shareable image."],
  ["discover", "Swipe discovery", "Swipe through suggestions and add what looks good."],
];

/** Optional extras, kept off the main ranking screen. */
export default function PlayView({ list, lists, onSwitch, dispatch, setStatus, catalog, onAdd, onOpen, username }) {
  const [mode, setMode] = useState(null);
  return (
    <section className="stack">
      <h2>Play · {list.title}</h2>
      <div className="play-modes">
        {MODES.map(([id, name, blurb]) => (
          <button key={id} type="button" className="play-mode" aria-pressed={mode === id} onClick={() => setMode(mode === id ? null : id)}>
            <b>{name}</b><span className="hint">{blurb}</span>
          </button>
        ))}
      </div>
      {!mode && <p className="hint">These are optional. Your tier list works the same without them, and nothing changes until you apply it.</p>}
      <Suspense fallback={<p className="hint" role="status">Loading…</p>}>
        {mode === "tournament" && <TournamentView key={list.id} list={list} dispatch={dispatch} setStatus={setStatus} />}
        {mode === "wrapped" && <WrappedView list={list} lists={lists} onSwitch={onSwitch} username={username} />}
        {mode === "discover" && <DiscoverView catalog={catalog} list={list} onAdd={onAdd} onOpen={onOpen} dispatch={dispatch} setStatus={setStatus} />}
      </Suspense>
    </section>
  );
}
