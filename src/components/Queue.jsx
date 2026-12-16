import { useState } from 'react';
import { MAX_QUEUE } from '../lib/queue.js';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const meta = (s) => [s.format, s.year].filter(Boolean).join(' · ');

/** Choose which Plan to Watch shows to queue next. */
function Picker({ candidates, room, onAdd, onClose }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState([]);
  const q = text.trim().toLowerCase();
  const shown = candidates.filter((s) => !q || s.title.toLowerCase().includes(q));
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < room ? [...p, id] : p));
  return (
    <Dialog title="Add to Up next" onClose={onClose}>
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search Plan to Watch" aria-label="Search Plan to Watch" />
      <ul className="queue-pick choices" aria-label="Plan to Watch shows">
        {shown.map((s) => (
          <li key={s.id}>
            <label><input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} /> <span>{s.title}</span> <span className="muted">{meta(s)}</span></label>
          </li>
        ))}
        {!shown.length && <li className="muted">Nothing matches.</li>}
      </ul>
      <div className="row end">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!picked.length} onClick={() => { onAdd(picked); onClose(); }}>Add {picked.length || ''}</button>
      </div>
    </Dialog>
  );
}

/** "Up next": the Plan to Watch shows lined up to be started, in order. */
export default function Queue({ queue, watchlist, onMove, onRemove, onAdd, onStart, onDetails }) {
  const [adding, setAdding] = useState(false);
  const shows = queue.map((id) => watchlist[id]).filter(Boolean);
  const candidates = Object.values(watchlist).filter((s) => !queue.includes(s.id)).sort((a, b) => a.title.localeCompare(b.title));
  if (!shows.length && !candidates.length) return null;
  return (
    <section className="panel queue" aria-label="Up next">
      <div className="row">
        <h2>Up next{shows.length > 0 && <span className="muted"> ({shows.length})</span>}</h2>
        <button disabled={!candidates.length || shows.length >= MAX_QUEUE} onClick={() => setAdding(true)}>+ Add from Plan to Watch</button>
      </div>
      {!shows.length ? <p className="muted">Line up the shows you want to start next, in the order you want to watch them.</p> : (
        <ol className="queue-list">
          {shows.map((s, i) => (
            <li key={s.id}>
              <span className="queue-n" aria-hidden="true">{i + 1}</span>
              <button className="queue-cover" onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`}><Cover item={s} /></button>
              <span className="queue-name"><strong>{s.title}</strong><span className="muted">{meta(s)}</span></span>
              <span className="queue-actions">
                <button className="primary" onClick={() => onStart(s)} aria-label={`Start watching ${s.title}`} title="Start watching"><Icon name="play" /><span className="queue-start">Start</span></button>
                <button onClick={() => onMove(s.id, -1)} disabled={!i} aria-label={`Move ${s.title} up`} title="Move up"><Icon name="up" /></button>
                <button onClick={() => onMove(s.id, 1)} disabled={i === shows.length - 1} aria-label={`Move ${s.title} down`} title="Move down"><Icon name="down" /></button>
                <button onClick={() => onRemove(s.id)} aria-label={`Take ${s.title} off Up next`} title="Take off Up next"><Icon name="x" /></button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {adding && <Picker candidates={candidates} room={MAX_QUEUE - shows.length} onAdd={onAdd} onClose={() => setAdding(false)} />}
    </section>
  );
}
