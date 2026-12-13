/** Sits above the board: which list is open, plus undo / redo. */
export default function ListBar({ lists, activeId, description, canUndo, canRedo, onSwitch, onUndo, onRedo, onManage }) {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");
  const mod = mac ? "⌘" : "Ctrl+";
  return (
    <div className="listbar">
      <div className="row">
        <label className="listpick">
          <span className="sr-only">Tier list</span>
          <select value={activeId} onChange={(e) => onSwitch(e.target.value)} aria-label="Open tier list">
            {lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </label>
        <button type="button" onClick={onManage}>Manage lists</button>
      </div>
      <div className="row">
        <button type="button" onClick={onUndo} disabled={!canUndo} title={`Undo (${mod}Z)`} aria-label="Undo">↶ Undo</button>
        <button type="button" onClick={onRedo} disabled={!canRedo} title={`Redo (${mod}${mac ? "⇧Z" : "Shift+Z or Ctrl+Y"})`} aria-label="Redo">↷ Redo</button>
      </div>
      {description && <p className="hint listdesc">{description}</p>}
    </div>
  );
}
