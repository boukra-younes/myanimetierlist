import { useState } from 'react';
import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { words } from './Details.jsx';
import Dialog from './Dialog.jsx';

const about = (s) => [words(s.format), s.year ?? (s.airing === 'NOT_YET_RELEASED' && 'Not aired yet')].filter(Boolean).join(' · ');

function Picks({ rows, picked, onChange }) {
  const all = picked.size === rows.length;
  const toggle = (id) => { const next = new Set(picked); if (!next.delete(id)) next.add(id); onChange(next); };
  return (
    <>
      <button className="link" onClick={() => onChange(new Set(all ? [] : rows.map((r) => r.show.id)))}>{all ? 'Select none' : 'Select all'}</button>
      <ul className="plain choices">
        {rows.map(({ show, kind }) => (
          <li key={show.id}>
            <label><input type="checkbox" checked={picked.has(show.id)} onChange={() => toggle(show.id)} /> <span>{show.title} <span className="muted">{[kind, about(show)].filter(Boolean).join(' · ')}</span></span></label>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Related({ found, onConfirm, onClose }) {
  const { root, status, chain, choices } = found;
  const [later, setLater] = useState(() => new Set(chain.map((s) => s.id)));
  const [seen, setSeen] = useState(() => new Set());
  const [as, setAs] = useState(status ?? 'completed');
  const count = later.size + seen.size;

  return (
    <Dialog title={`More from “${root.title}”`} onClose={onClose}>
      {chain.length > 0 && (
        <>
          <h3>Add the sequels and prequels to Plan to Watch?</h3>
          <Picks rows={chain.map((show) => ({ show }))} picked={later} onChange={setLater} />
        </>
      )}
      {choices.length > 0 && (
        <>
          <h3>Did you also watch these?</h3>
          <Picks rows={choices} picked={seen} onChange={setSeen} />
          <label>Add those as{' '}
            <select value={as} onChange={(e) => setAs(e.target.value)} aria-label="Status for the selected">
              {STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
          </label>
        </>
      )}
      <div className="row end">
        <button onClick={onClose}>No thanks</button>
        <button className="primary" disabled={!count} onClick={() => {
          onConfirm(chain.filter((s) => later.has(s.id)), choices.filter((c) => seen.has(c.show.id)).map((c) => c.show), as);
          onClose();
        }}>Add {count || ''} selected</button>
      </div>
    </Dialog>
  );
}

export function RemoveRelated({ found, onConfirm, onClose }) {
  const { root, rows } = found;
  // Plan to Watch is ticked; anything already watched has to be chosen on purpose.
  const [picked, setPicked] = useState(() => new Set(rows.filter((r) => r.planned).map((r) => r.show.id)));
  return (
    <Dialog title={`Also remove from “${root.title}”?`} onClose={onClose}>
      <p>You removed it. Remove these sequels and prequels too?</p>
      <Picks rows={rows} picked={picked} onChange={setPicked} />
      <p className="muted">Plan to Watch shows are also removed from MyAnimeList. Watched shows only leave this tier list.</p>
      <div className="row end">
        <button onClick={onClose}>Keep them</button>
        <button className="danger" disabled={!picked.size} onClick={() => { onConfirm(rows.filter((r) => picked.has(r.show.id))); onClose(); }}>Remove {picked.size || ''} selected</button>
      </div>
    </Dialog>
  );
}
