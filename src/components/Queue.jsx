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
      <ul className="choices list-none my-2 p-0 max-h-[50vh] overflow-auto [&_li]:m-0" aria-label="Plan to Watch shows">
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
    <section className="panel" aria-label="Up next">
      <div className="row">
        <h2>Up next{shows.length > 0 && <span className="muted"> ({shows.length})</span>}</h2>
        <button disabled={!candidates.length || shows.length >= MAX_QUEUE} onClick={() => setAdding(true)}>+ Add from Plan to Watch</button>
      </div>
      {!shows.length ? <p className="muted">Line up the shows you want to start next, in the order you want to watch them.</p> : (
        <ol className="list-none mt-2 mb-0 p-0 grid gap-2">
          {shows.map((s, i) => (
            <li key={s.id} className="grid grid-cols-[26px_52px_minmax(0,1fr)_auto] gap-2.5 items-center m-0 p-2 border border-line rounded-2xl bg-surface max-[600px]:grid-cols-[22px_46px_minmax(0,1fr)]">
              <span className="grid place-items-center size-[26px] rounded-full bg-[color-mix(in_srgb,var(--accent)_26%,transparent)] font-extrabold text-[.8rem] max-[600px]:size-[22px]" aria-hidden="true">{i + 1}</span>
              <button className="w-[52px] aspect-[225/320] p-0 overflow-hidden rounded-[10px] border-0 [&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover [&_:is(img,.nocover)]:block max-[600px]:w-[46px]" onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`}><Cover item={s} /></button>
              <span className="queue-name grid gap-0.5 min-w-0 [&_strong]:overflow-hidden [&_strong]:[display:-webkit-box] [&_strong]:[-webkit-line-clamp:2] [&_strong]:[-webkit-box-orient:vertical]"><strong>{s.title}</strong><span className="muted">{meta(s)}</span></span>
              <span className="flex gap-1.5 items-center [&_button]:inline-flex [&_button]:items-center [&_button]:justify-center [&_button]:gap-1.5 [&_button]:py-1.5 [&_button]:px-2.5 max-[600px]:col-span-full max-[600px]:justify-end max-[600px]:[&_.primary]:mr-auto">
                <button className="primary" onClick={() => onStart(s)} aria-label={`Start watching ${s.title}`} title="Start watching"><Icon name="play" /><span>Start</span></button>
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
