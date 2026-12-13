import Modal from "./Modal.jsx";

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");
const mod = mac ? "⌘" : "Ctrl";
const ROWS = [
  [`${mod}+Z`, "Undo"],
  [`${mod}+Shift+Z  or  ${mod}+Y`, "Redo"],
  ["/", "Search (unranked pool, or the Library search)"],
  ["Esc", "Deselect / close"],
  ["Enter or Space on a card", "Open details (or place the selected show)"],
  ["← → ↑ ↓", "Move between cards"],
  ["Shift + arrows", "Move the focused show (within or between tiers)"],
  ["1 – 9", "Send the focused show to that tier"],
  ["0 or Backspace", "Send the focused show back to Unranked"],
  ["?", "Show this list"],
];

export default function ShortcutsDialog({ onClose }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose}>
      <table className="kbd-table"><tbody>{ROWS.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}</tbody></table>
      <p className="hint">Shortcuts are switched off while you type in a field.</p>
      <div className="row dlg-actions"><button type="button" className="primary" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
