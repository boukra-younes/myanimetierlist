import { useEffect, useRef, useState } from "react";
import Modal from "./Modal.jsx";
import { renderPng } from "../lib/exportImage.js";
import { downloadBlob, slug } from "../lib/files.js";

export default function ExportDialog({ list, username, onClose }) {
  const [titles, setTitles] = useState(list.settings.titles);
  const [scores, setScores] = useState(list.settings.scores);
  const [showUser, setShowUser] = useState(!!username);
  const [layout, setLayout] = useState("compact");
  const [unranked, setUnranked] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function run() {
    setBusy(true);
    try {
      const out = await renderPng(list, { titles, scores, username: showUser ? username : "", layout, unranked },
        (m) => alive.current && setStatus(m));
      if (!alive.current) return; // closed while rendering: don't download behind their back
      downloadBlob(`${slug(list.title)}.png`, out.blob);
      setStatus(`Saved ${out.width} × ${out.height} PNG.` +
        (out.missing ? ` ${out.missing} cover${out.missing === 1 ? "" : "s"} couldn't be loaded and show the title instead.` : "") +
        (out.scale < 1 ? " This list is very large, so the resolution was reduced." : ""));
    } catch (e) {
      if (alive.current) setStatus(`Export failed: ${e.message}`);
    }
    if (alive.current) setBusy(false);
  }

  const check = (label, value, set, disabled) => (
    <label className="chk"><input type="checkbox" checked={value} disabled={disabled} onChange={(e) => set(e.target.checked)} /> {label}</label>
  );

  return (
    <Modal title="Export as PNG" onClose={onClose}>
      <p className="hint">{list.title}</p>
      {check("Show titles", titles, setTitles)}
      {check("Show MAL scores", scores, setScores)}
      {check(username ? `Show username (${username})` : "Show username (load your list or log in first)", showUser, setShowUser, !username)}
      {check("Include unranked shows", unranked, setUnranked)}
      <label className="field">Layout
        <select value={layout} onChange={(e) => setLayout(e.target.value)}>
          <option value="compact">Compact</option>
          <option value="spacious">Spacious</option>
        </select>
      </label>
      <p className="hint" role="status">{status}</p>
      <div className="row dlg-actions">
        <button type="button" onClick={onClose}>Close</button>
        <button type="button" className="primary" onClick={run} disabled={busy}>{busy ? "Working…" : "Download PNG"}</button>
      </div>
    </Modal>
  );
}
