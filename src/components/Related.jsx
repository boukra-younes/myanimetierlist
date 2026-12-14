import { useState } from 'react';
import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { words } from './Details.jsx';
import Dialog from './Dialog.jsx';

const about = (s) => [words(s.format), s.year].filter(Boolean).join(' · ');

export default function Related({ found, onAdd, onClose }) {
  const { root, status, saved, choices } = found;
  const [picked, setPicked] = useState(() => new Set());
  const [as, setAs] = useState(status);
  const toggle = (id) => setPicked((p) => { const next = new Set(p); if (!next.delete(id)) next.add(id); return next; });

  return (
    <Dialog title={`More from “${root.title}”`} onClose={onClose}>
      {saved.length > 0 && (
        <>
          <p>Saved {saved.length} sequel(s) and prequel(s) to Plan to Watch:</p>
          <ul>{saved.map((s) => <li key={s.id}>{s.title} <span className="muted">{about(s)}</span></li>)}</ul>
        </>
      )}
      {choices.length > 0 && (
        <>
          <h3>Did you also watch these?</h3>
          <button className="link" onClick={() => setPicked(picked.size === choices.length ? new Set() : new Set(choices.map((c) => c.show.id)))}>{picked.size === choices.length ? 'Select none' : 'Select all'}</button>
          <ul className="plain choices">
            {choices.map(({ show, kind }) => (
              <li key={show.id}>
                <label><input type="checkbox" checked={picked.has(show.id)} onChange={() => toggle(show.id)} /> <span>{show.title} <span className="muted">{[kind, about(show)].filter(Boolean).join(' · ')}</span></span></label>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="row end">
        {choices.length > 0 && (
          <select value={as} onChange={(e) => setAs(e.target.value)} aria-label="Status for the selected">
            {STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        )}
        <button onClick={onClose}>{choices.length ? 'Skip' : 'Done'}</button>
        {choices.length > 0 && <button className="primary" disabled={!picked.size} onClick={() => { onAdd(choices.filter((c) => picked.has(c.show.id)).map((c) => c.show), as); onClose(); }}>Add {picked.size || ''} selected</button>}
      </div>
    </Dialog>
  );
}
