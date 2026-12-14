import { useState } from 'react';
import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { words } from './Details.jsx';
import Dialog from './Dialog.jsx';

const about = (s) => [words(s.format), s.year].filter(Boolean).join(' · ');

export default function Related({ found, onAdd, onLater, saved, onClose }) {
  const { root, status, added, choices, upcoming } = found;
  const [picked, setPicked] = useState(() => new Set());
  const [as, setAs] = useState(status);
  const toggle = (id) => setPicked((p) => { const next = new Set(p); if (!next.delete(id)) next.add(id); return next; });

  return (
    <Dialog title={`More from “${root.title}”`} onClose={onClose}>
      {added.length > 0 && (
        <>
          <p>Added {added.length} sequel(s) too, as {STATUS_LABELS[status]}:</p>
          <ul>{added.map((s) => <li key={s.id}>{s.title} <span className="muted">{about(s)}</span></li>)}</ul>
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
      {upcoming.length > 0 && (
        <>
          <h3>Not aired yet</h3>
          <ul className="plain">
            {upcoming.map((s) => <li key={s.id} className="row">{s.title} <button aria-pressed={!!saved[s.id]} onClick={() => onLater(s)}>{saved[s.id] ? '✓ Saved' : 'Watch later'}</button></li>)}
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
