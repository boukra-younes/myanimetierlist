import { useEffect, useMemo, useState } from "react";
import CoverFace from "./CoverFace.jsx";
import { clearDevice, readDevice, writeDevice } from "../lib/device.js";
import { createTournament, distribute, finished, nextPair, progress, ranking, record, skip, undoLast } from "../lib/tournament.js";

const key = (listId) => `mal-tournament-v1-${listId}`;
const MAX_DEFAULT = 40;

function Choice({ item, onPick, label }) {
  return (
    <button type="button" className="duel-card" onClick={onPick} aria-label={`Prefer ${item.title}`}>
      <span className="card static duel-cover"><CoverFace img={item.img} title={item.title} showTitle={false} /></span>
      <b>{item.title}</b>
      <span className="hint">{[item.score > 0 && `your score ${item.score}`, item.year].filter(Boolean).join(" · ") || " "}</span>
      <span className="duel-key">{label}</span>
    </button>
  );
}

function Setup({ list, onStart }) {
  const [scope, setScope] = useState(list.pool.length ? "unranked" : "all");
  const [max, setMax] = useState(MAX_DEFAULT);
  const pool = useMemo(() => {
    const ids = scope === "all" ? Object.keys(list.items) : scope === "unranked" ? list.pool : list.tiers.find((t) => t.id === scope)?.items || [];
    return ids.filter((id) => list.items[id]);
  }, [list, scope]);
  const picked = pool.slice(0, max);
  return (
    <div className="panel stack">
      <h3>New tournament</h3>
      <p className="hint">You'll be shown two anime at a time and pick the one you prefer. Nothing in “{list.title}” changes until you review the result and apply it.</p>
      <div className="row">
        <label className="field">Include
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="unranked">Unranked anime ({list.pool.length})</option>
            <option value="all">Everything ({Object.keys(list.items).length})</option>
            {list.tiers.map((t) => <option key={t.id} value={t.id}>Tier {t.name} ({t.items.length})</option>)}
          </select>
        </label>
        <label className="field">At most
          <input type="number" min="3" max="200" value={max} onChange={(e) => setMax(Math.max(3, Math.min(200, +e.target.value || 3)))} />
        </label>
      </div>
      <p className="hint">{picked.length < 3 ? "Pick a group with at least 3 anime." : `${picked.length} anime${pool.length > max ? ` (the first ${max} of ${pool.length}; raise the limit to include more)` : ""}. About ${Math.ceil(picked.length * Math.log2(picked.length))} choices give a good order, and you can stop at any time.`}</p>
      <div><button type="button" className="primary" disabled={picked.length < 3} onClick={() => onStart(createTournament(picked))}>Start</button></div>
    </div>
  );
}

function Review({ list, t, onApply, onBack }) {
  const order = useMemo(() => ranking(t), [t]);
  const [shape, setShape] = useState("even");
  const tiers = list.tiers.filter((x) => !x.locked);
  const groups = useMemo(() => distribute(order.map((o) => o.id), tiers.length, shape), [order, tiers.length, shape]);
  const low = order.filter((o) => o.lowConfidence).length;
  if (!tiers.length) return <div className="panel"><p>All your tiers are locked or there are none, so a ranking can't be applied. Unlock a tier first.</p><button type="button" onClick={onBack}>Back</button></div>;
  return (
    <div className="panel stack">
      <h3>Suggested ranking · {order.length} anime, {t.results.length} choices</h3>
      {low > 0 && <p className="hint">⚠ {low} anime were compared fewer than 2 times, so their place is a guess. Keep going to firm it up.</p>}
      <label className="field">Spread across your tiers
        <select value={shape} onChange={(e) => setShape(e.target.value)}>
          <option value="even">Evenly</option>
          <option value="pyramid">Few at the top, more below</option>
        </select>
      </label>
      <div className="board-preview">
        {tiers.map((tier, i) => (
          <div key={tier.id} className="tier-preview">
            <b style={{ background: tier.color, color: "#15131c" }}>{tier.name}</b>
            <span>{groups[i].map((id) => { const o = order.find((x) => x.id === id); return <span key={id} className={`chip${o.lowConfidence ? " low" : ""}`} title={`rating ${Math.round(o.rating)} · ${o.wins}W ${o.losses}L ${o.ties}T`}>{list.items[id].title}{o.lowConfidence && " ⚠"}</span>; })}</span>
          </div>
        ))}
      </div>
      <p className="hint">Applying moves these anime into the tiers above (after anything already there). Other anime and locked tiers stay as they are, and you can undo it with Ctrl+Z.</p>
      <div className="row">
        <button type="button" onClick={onBack}>Back to the tournament</button>
        <button type="button" className="primary" onClick={() => onApply(tiers.map((x) => x.id), groups)}>Apply to my list</button>
      </div>
    </div>
  );
}

/** Head-to-head ranking. Progress is kept on this device per list, so you can stop and come back. */
export default function TournamentView({ list, dispatch, setStatus }) {
  const [t, setT] = useState(() => readDevice(key(list.id)));
  const [reviewing, setReviewing] = useState(false);
  useEffect(() => { if (t) writeDevice(key(list.id), t); }, [t, list.id]);
  // drop anime that were removed from the list since
  const live = useMemo(() => (t ? { ...t, ids: t.ids.filter((id) => list.items[id]) } : null), [t, list.items]);
  const pair = useMemo(() => (live && live.ids.length >= 2 ? nextPair(live) : null), [live]);

  useEffect(() => {
    if (!live || reviewing || !pair) return;
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]")) return;
      if (e.key === "ArrowLeft") choose("a"); else if (e.key === "ArrowRight") choose("b");
      else if (e.key === "ArrowDown" || e.key === "t") choose("tie"); else if (e.key === "s") skipPair();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!live) return <Setup list={list} onStart={setT} />;
  const choose = (w) => pair && setT(record(live, pair[0], pair[1], w));
  const skipPair = () => pair && setT(skip(live, pair[0], pair[1]));
  const p = progress(live);
  const stop = () => { clearDevice(key(list.id)); setT(null); setReviewing(false); };

  if (reviewing) {
    return <Review list={list} t={live} onBack={() => setReviewing(false)} onApply={(tierIds, groups) => {
      dispatch({ type: "applyRanking", tierIds, groups });
      setStatus(`Applied the tournament ranking to “${list.title}”. Undo is in the editor (Ctrl+Z).`);
      stop();
    }} />;
  }
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="row spread">
          <span><b>{p.done}</b> of about {p.goal} choices{p.skipped ? ` · ${p.skipped} skipped` : ""}</span>
          <span className="hint">Saved on this device. You can leave and resume.</span>
        </div>
        <progress max={100} value={p.percent} aria-label="Tournament progress" />
      </div>
      {pair && !finished(live) ? (
        <div className="duel" role="group" aria-label="Which do you prefer?">
          <Choice item={list.items[pair[0]]} onPick={() => choose("a")} label="←" />
          <div className="duel-mid"><span>or</span><button type="button" onClick={() => choose("tie")}>Can't choose (tie)</button><button type="button" onClick={skipPair}>Skip</button></div>
          <Choice item={list.items[pair[1]]} onPick={() => choose("b")} label="→" />
        </div>
      ) : (
        <div className="panel"><p>{pair === null && p.done < p.goal ? "You've compared every possible pair." : "That's enough choices for a stable order."} Review the result, or keep going if you like.</p></div>
      )}
      <div className="row">
        <button type="button" className="primary" onClick={() => setReviewing(true)} disabled={!p.done}>Review result</button>
        <button type="button" onClick={() => setT(undoLast(live))} disabled={!live.results.length}>Undo last choice</button>
        <button type="button" className="danger-outline" onClick={() => { if (confirm("Discard this tournament and its choices? Your list is not affected.")) stop(); }}>Discard tournament</button>
      </div>
      <p className="hint">Keyboard: ← or → to pick, ↓ for a tie, S to skip.</p>
    </div>
  );
}
