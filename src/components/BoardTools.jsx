import { useState } from "react";
import Modal from "./Modal.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import CoverFace from "./CoverFace.jsx";
import { BACKGROUNDS, COLORS, DEFAULT_TIERS, LIMITS } from "../../shared/schema.js";
import { pickRandom, recent } from "../lib/filters.js";

const BUILT_IN = [
  { id: "builtin-sf", name: "S to F (default)", tiers: DEFAULT_TIERS.map(([name, color]) => ({ name, color })) },
  { id: "builtin-sd", name: "S to D", tiers: DEFAULT_TIERS.slice(0, 5).map(([name, color]) => ({ name, color })) },
  { id: "builtin-feel", name: "Favorites / Good / Average / Bad", tiers: [["Favorites", "#ff7f7f"], ["Good", "#bfff7f"], ["Average", "#ffdf7f"], ["Bad", "#7fbfff"]].map(([name, color]) => ({ name, color })) },
  { id: "builtin-5", name: "Five tiers", tiers: [["Masterpiece", "#ff7f7f"], ["Great", "#ffbf7f"], ["Good", "#ffff7f"], ["Okay", "#bfff7f"], ["Bad", "#7fbfff"]].map(([name, color]) => ({ name, color })) },
  { id: "builtin-3", name: "Three tiers", tiers: [["Good", "#7fff7f"], ["Okay", "#ffdf7f"], ["Bad", "#ff7f7f"]].map(([name, color]) => ({ name, color })) },
  { id: "builtin-empty", name: "Custom (start empty)", tiers: [{ name: "Tier 1", color: COLORS[0] }] },
];

/** Edit a template's tiers, then add them to the board or replace the current tiers. Nothing is lost silently. */
function ApplyDialog({ template, list, onApply, onClose }) {
  const [tiers, setTiers] = useState(template.tiers.map((t) => ({ ...t })));
  const locked = list.tiers.some((t) => t.locked);
  const [mode, setMode] = useState(locked || list.tiers.some((t) => t.items.length) ? "append" : "replace");
  const keep = new Set(tiers.map((t) => t.name.trim().toLowerCase()));
  const demoted = list.tiers.filter((t) => !keep.has(t.name.toLowerCase())).reduce((n, t) => n + t.items.length, 0);
  const edit = (i, patch) => setTiers(tiers.map((t, k) => (k === i ? { ...t, ...patch } : t)));
  const valid = tiers.length > 0 && tiers.every((t) => t.name.trim());
  return (
    <Modal title={`Apply “${template.name}”`} onClose={onClose}>
      <p className="hint">Change the names and colours first if you like.</p>
      <div className="stack">
        {tiers.map((t, i) => (
          <div key={i} className="tpl-row">
            <input type="text" aria-label={`Tier ${i + 1} name`} maxLength={40} value={t.name} onChange={(e) => edit(i, { name: e.target.value })} />
            <input type="color" aria-label={`Tier ${i + 1} colour`} value={t.color} onChange={(e) => edit(i, { color: e.target.value })} />
            <button type="button" aria-label={`Remove tier ${i + 1}`} onClick={() => setTiers(tiers.filter((_, k) => k !== i))}>✕</button>
          </div>
        ))}
        <div><button type="button" disabled={tiers.length >= LIMITS.tiers} onClick={() => setTiers([...tiers, { name: "New", color: COLORS[tiers.length % COLORS.length] }])}>Add a tier</button></div>
      </div>
      <fieldset className="stack">
        <legend className="hint">What should happen to your current tiers?</legend>
        <label className="chk"><input type="radio" name="tpl-mode" checked={mode === "append"} onChange={() => setMode("append")} /> Add these below my tiers (nothing moves)</label>
        <label className="chk"><input type="radio" name="tpl-mode" checked={mode === "replace"} disabled={locked} onChange={() => setMode("replace")} /> Replace my tiers{locked ? " (unlock all tiers first)" : ""}</label>
        {mode === "replace" && <p className="hint" role="status">{demoted > 0 ? `${demoted} ranked anime are in tiers that no longer exist and will return to Unranked (undo brings them back).` : "Every ranked show keeps its tier."}</p>}
      </fieldset>
      <div className="row dlg-actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="primary" disabled={!valid} onClick={() => onApply(tiers.map((t) => ({ name: t.name.trim(), color: t.color })), mode)}>{mode === "append" ? "Add tiers" : "Replace tiers"}</button>
      </div>
    </Modal>
  );
}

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
            <ul className="backup-list">
              {[...BUILT_IN, ...saved].map((t) => (
                <li key={t.id} className="row spread">
                  <span>{t.name} <span className="hint">· {t.tiers.length} tiers</span></span>
                  <span className="row">
                    <button type="button" onClick={() => setApplying(t)}>Apply…</button>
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
      {applying && <ApplyDialog template={applying} list={list} onClose={() => setApplying(null)}
        onApply={(tiers, mode) => { dispatch({ type: "applyTemplate", tiers, mode }); setApplying(null); }} />}
      <ConfirmDialog open={!!deleting} danger title={`Delete template “${deleting?.name}”?`} confirmLabel="Delete"
        onCancel={() => setDeleting(null)} onConfirm={() => { dispatchStore({ type: "deleteTemplate", id: deleting.id }); setDeleting(null); }}>
        <p>Your tier lists aren't affected.</p>
      </ConfirmDialog>
    </details>
  );
}
