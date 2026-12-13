import { useState } from "react";
import DropZone from "./DropZone.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";

function TierLabel({ tier, selection, onRename, onPlace }) {
  return (
    <div className="label" style={{ background: tier.color }}>
      <input
        id={`tier-name-${tier.id}`}
        className="label-input"
        value={tier.name}
        aria-label="Tier name"
        spellCheck={false}
        maxLength={40}
        readOnly={tier.locked}
        onChange={(e) => onRename(e.target.value)}
        onBlur={(e) => { if (!e.target.value.trim()) onRename("?"); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        onMouseDown={(e) => {
          // with a show selected, tapping the tier name places it there instead of editing
          if (selection.id) { e.preventDefault(); onPlace(); }
        }}
      />
      <span className="tier-count" aria-label={`${tier.items.length} anime`}>{tier.items.length}</span>
    </div>
  );
}

export default function TierBoard({ state, dispatch, drag, selection, showScore, background }) {
  const move = (id, to, before) => dispatch({ type: "move", id, to, before });
  const last = state.tiers.length - 1;
  const [deleting, setDeleting] = useState(null); // { tier, to }
  const askDelete = (tier) => (tier.items.length ? setDeleting({ tier, to: "pool" }) : dispatch({ type: "deleteTier", id: tier.id }));

  return (
    <div className="board" style={background ? { background } : undefined}>
      {state.tiers.map((tier, i) => (
        <div className={`tier${tier.locked ? " locked" : ""}`} key={tier.id}>
          <TierLabel
            tier={tier}
            selection={selection}
            onRename={(name) => dispatch({ type: "renameTier", id: tier.id, name })}
            onPlace={() => { move(selection.id, tier.id, null); selection.clear(); }}
          />
          <DropZone
            zoneId={tier.id}
            ids={tier.items}
            locked={tier.locked}
            items={state.items}
            drag={drag}
            selection={selection}
            showScore={showScore}
            onMove={move}
          />
          <div className="tools">
            <button type="button" aria-pressed={!!tier.locked} title={tier.locked ? "Unlock tier" : "Lock tier"} aria-label={`${tier.locked ? "Unlock" : "Lock"} tier ${tier.name}`}
              onClick={() => dispatch({ type: "toggleLock", id: tier.id })}>{tier.locked ? "🔒" : "🔓"}</button>
            <button type="button" title="Move tier up" aria-label="Move tier up" disabled={i === 0 || tier.locked || state.tiers[i - 1]?.locked}
              onClick={() => dispatch({ type: "moveTier", id: tier.id, dir: -1 })}>▲</button>
            <button type="button" title="Move tier down" aria-label="Move tier down" disabled={i === last || tier.locked || state.tiers[i + 1]?.locked}
              onClick={() => dispatch({ type: "moveTier", id: tier.id, dir: 1 })}>▼</button>
            <label className={`color-btn${tier.locked ? " disabled" : ""}`} title="Pick a colour">
              <input type="color" aria-label={`Colour of tier ${tier.name}`} disabled={tier.locked} value={tier.color}
                onChange={(e) => dispatch({ type: "setTierColor", id: tier.id, color: e.target.value })} />
              <span aria-hidden="true" style={{ background: tier.color }} />
            </label>
            <button type="button" title="Duplicate tier (same look, no shows)" aria-label={`Duplicate tier ${tier.name}`}
              onClick={() => dispatch({ type: "duplicateTier", id: tier.id })}>⧉</button>
            <button type="button" disabled={tier.locked} title="Delete tier" aria-label={`Delete tier ${tier.name}`}
              onClick={() => askDelete(tier)}>✕</button>
          </div>
        </div>
      ))}
      <ConfirmDialog open={!!deleting} danger title={`Delete tier “${deleting?.tier.name}”?`} confirmLabel="Delete tier"
        onCancel={() => setDeleting(null)} onConfirm={() => { dispatch({ type: "deleteTier", id: deleting.tier.id, to: deleting.to }); setDeleting(null); }}>
        <p>It holds {deleting?.tier.items.length} anime. They are not deleted. Where should they go?</p>
        <label className="field">Move them to
          <select value={deleting?.to} onChange={(e) => setDeleting({ ...deleting, to: e.target.value })}>
            <option value="pool">Unranked</option>
            {state.tiers.filter((t) => t.id !== deleting?.tier.id && !t.locked).map((t) => <option key={t.id} value={t.id}>Tier {t.name}</option>)}
          </select>
        </label>
      </ConfirmDialog>
      {!state.tiers.length && <div className="empty">No tiers. Click “Add tier” to make one.</div>}
    </div>
  );
}
