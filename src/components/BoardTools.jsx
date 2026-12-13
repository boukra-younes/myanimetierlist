import { useState } from "react";
import Modal from "./Modal.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import CoverFace from "./CoverFace.jsx";
import { BACKGROUNDS, COLORS, DEFAULT_TIERS, LIMITS } from "../../shared/schema.js";
import { pickRandom, recent } from "../lib/filters.js";

const BUILT_IN = [
  { id: "builtin-sf", name: "S to F (default)", tiers: DEFAULT_TIERS.map(([name, color]) => ({ name, color })) },
  { id: "builtin-sd", name: "S to D", tiers: DEFAULT_TIERS.slice(0, 5).map(([name, color]) => ({ name, color })) },
  { id: "builtin-feel", name: "Loved / Liked / Okay / Nope", tiers: ["Loved", "Liked", "Okay", "Nope"].map((name, i) => ({ name, color: COLORS[i * 2] })) },
];

function Picker({ list, dispatch, onClose }) {
  const [scope, setScope] = useState(list.pool.length ? "unranked" : "all");
  const [id, setId] = useState(() => pickRandom(list, list.pool.length ? "unranked" : "all"));
  const item = list.items[id];
  const where = list.tiers.find((t) => t.items.includes(id));
  return (
    <Modal title="Random pick" onClose={onClose}>
      <label className="field">From
        <select value={scope} onChange={(e) => { setScope(e.target.value); setId(pickRandom(list, e.target.value)); }}>
          <option value="unranked">Unranked</option>
          <option value="all">Whole list</option>
        </select>
      </label>
      {!item ? <p className="hint">Nothing to pick from.</p> : (
        <div className="pick">
          <div className="card static"><CoverFace img={item.img} title={item.title} showTitle={false} /></div>
          <div className="stack">
            <h3 aria-live="polite">{item.title}</h3>
            <p className="hint">{where ? `In tier ${where.name}` : "Unranked"}{item.score > 0 && ` · your score ${item.score}`}</p>
            <div className="row">
              {list.tiers.map((t) => (
                <button key={t.id} type="button" style={{ background: t.color, color: "#15131c" }} disabled={t.locked || where?.locked || where?.id === t.id}
                  onClick={() => dispatch({ type: "move", id, to: t.id })}>{t.name}</button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="row dlg-actions">
        <button type="button" onClick={onClose}>Close</button>
        <button type="button" className="primary" onClick={() => setId(pickRandom(list, scope, id))}>Pick another</button>
      </div>
    </Modal>
  );
}

function Recent({ title, items, empty }) {
  return (
    <div>
      <h3>{title}</h3>
      {items.length ? <ol className="title-list">{items.map((i) => <li key={i.id}>{i.title}</li>)}</ol> : <p className="hint">{empty}</p>}
    </div>
  );
}

/** Everything that isn't needed for plain drag-and-drop lives in this folded panel. */
export default function BoardTools({ list, templates, dispatch, dispatchStore, setOptions }) {
  const [name, setName] = useState("");
  const [picking, setPicking] = useState(false);
  const [applying, setApplying] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [open, setOpen] = useState(false);
  const bg = list.settings.bg || "";
  const custom = bg.startsWith("#");
  const hasLock = list.tiers.some((t) => t.locked);
  const saved = Object.values(templates || {}).sort((a, b) => a.createdAt - b.createdAt);

  return (
    <details className="panel tools-panel" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Board tools: templates, background, random pick, recent activity</summary>
      {open && (
        <div className="stat-grid">
          <div className="stack">
            <h3>Look</h3>
            <label className="field">Background
              <select aria-label="Board background" value={custom ? "custom" : bg} onChange={(e) => setOptions({ bg: e.target.value === "custom" ? "#1f2a44" : e.target.value })}>
                <option value="">Theme default</option>
                {Object.keys(BACKGROUNDS).map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}
                <option value="custom">Custom colour</option>
              </select>
              {custom && <input type="color" aria-label="Background colour" value={bg} onChange={(e) => setOptions({ bg: e.target.value })} />}
            </label>
            <div><button type="button" disabled={!Object.keys(list.items).length} onClick={() => setPicking(true)}>Random anime</button></div>
            <p className="hint">Keyboard, with a card focused: arrows to move around, Shift+arrows to move the show, 1–9 send to a tier, 0 returns it to unranked.</p>
          </div>

          <div className="stack">
            <h3>Tier templates</h3>
            <form className="row" onSubmit={(e) => { e.preventDefault(); dispatchStore({ type: "saveTemplate", name }); setName(""); }}>
              <input type="text" className="grow" placeholder="Template name" aria-label="Template name" maxLength={LIMITS.title} value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" disabled={!name.trim() || !list.tiers.length || saved.length >= LIMITS.templates}>Save current tiers</button>
            </form>
            {hasLock && <p className="hint">Unlock all tiers to apply a template.</p>}
            <ul className="backup-list">
              {[...BUILT_IN, ...saved].map((t) => (
                <li key={t.id} className="row spread">
                  <span>{t.name} <span className="hint">· {t.tiers.length} tiers</span></span>
                  <span className="row">
                    <button type="button" disabled={hasLock} onClick={() => setApplying(t)}>Apply</button>
                    {!t.id.startsWith("builtin-") && <button type="button" className="danger-outline" onClick={() => setDeleting(t)}>Delete</button>}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <Recent title="Recently ranked" items={recent(list, "rankedAt")} empty="Shows you move into a tier appear here." />
          <Recent title="Recently imported" items={recent(list, "addedAt")} empty="Shows you load from now on appear here." />
        </div>
      )}

      {picking && <Picker list={list} dispatch={dispatch} onClose={() => setPicking(false)} />}
      <ConfirmDialog open={!!applying} title={`Apply “${applying?.name}”?`} confirmLabel="Apply"
        onCancel={() => setApplying(null)} onConfirm={() => { dispatch({ type: "applyTemplate", tiers: applying.tiers }); setApplying(null); }}>
        <p>This replaces your tiers. Shows stay in a tier with the same name; the rest go back to unranked. You can undo it.</p>
      </ConfirmDialog>
      <ConfirmDialog open={!!deleting} danger title={`Delete template “${deleting?.name}”?`} confirmLabel="Delete"
        onCancel={() => setDeleting(null)} onConfirm={() => { dispatchStore({ type: "deleteTemplate", id: deleting.id }); setDeleting(null); }}>
        <p>Your tier lists aren't affected.</p>
      </ConfirmDialog>
    </details>
  );
}
