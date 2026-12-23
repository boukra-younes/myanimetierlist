import { useMemo, useState } from 'react';
import { MAX_FAVOURITES } from '../lib/animeType.js';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const POSTER = 'block w-full aspect-[225/320] p-0 rounded-xl overflow-hidden [&_:is(img,.nocover)]:size-full [&_img]:object-cover';
const SHOWN = 60;

/** Choose up to five, in the order they are tapped. */
function Pick({ list, chosen, onSave, onClose }) {
  const [ids, setIds] = useState(chosen);
  const [text, setText] = useState('');
  const found = useMemo(() => {
    const q = text.trim().toLowerCase();
    return Object.values(list.items).filter((i) => i.status !== 'plan_to_watch' && (!q || [i.title, ...(i.altTitles ?? [])].some((t) => t?.toLowerCase().includes(q))))
      .sort((a, b) => (b.score || 0) - (a.score || 0) || a.title.localeCompare(b.title)).slice(0, SHOWN);
  }, [list.items, text]);
  const full = ids.length >= MAX_FAVOURITES;
  const toggle = (id) => setIds((now) => (now.includes(id) ? now.filter((x) => x !== id) : now.length < MAX_FAVOURITES ? [...now, id] : now));
  return (
    <Dialog title="Your top five" onClose={onClose} className="full w-[min(760px,calc(100vw-24px))] max-tab:w-full">
      <p className="muted mt-0">Tap up to {MAX_FAVOURITES} shows, your number one first. {ids.length} of {MAX_FAVOURITES} chosen.</p>
      <input type="search" className="w-full" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search your list" aria-label="Search your list" />
      <ul className="list-none my-3 p-0 grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2.5 [&_li]:m-0" aria-label="Your shows">
        {found.map((item) => {
          const at = ids.indexOf(item.id);
          return (
            <li key={item.id} className="relative">
              <button className={`${POSTER} ${at >= 0 ? 'outline-3 outline-accent' : full ? 'opacity-40' : ''}`} aria-pressed={at >= 0} disabled={full && at < 0} onClick={() => toggle(item.id)} aria-label={item.title} title={item.title}><Cover item={item} badge={false} /></button>
              {at >= 0 && <span className="absolute left-1.5 top-1.5 grid place-items-center size-7 rounded-full bg-brand text-on-brand font-extrabold text-[.85rem] pointer-events-none">{at + 1}</span>}
            </li>
          );
        })}
      </ul>
      {!found.length && <p className="muted">Nothing on your list matches.</p>}
      <div className="row end sticky bottom-0 bg-surface py-2">
        <button onClick={() => { onSave([]); onClose(); }}>Use my best automatically</button>
        <button className="primary" disabled={!ids.length} onClick={() => { onSave(ids); onClose(); }}>Save</button>
      </div>
    </Dialog>
  );
}

/** Your top five: picked by you, or the best of your list until you do. */
export default function Favourites({ list, value, onChange, onDetails }) {
  const [open, setOpen] = useState(false);
  const { picked, shows } = value;
  if (!shows.length) return <p className="panel muted">Rank or score some shows and your five best stand here.</p>;
  return (
    <>
      <ol className="favourites list-none m-0 p-0 grid grid-cols-5 gap-3 max-tab:gap-2 [&_li]:m-0 [&_li]:min-w-0" aria-label="Your top five">
        {shows.map((item, i) => (
          <li key={item.id} className="relative">
            <button className={`${POSTER} border-0 shadow-card`} onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`} title={item.title}><Cover item={item} badge={false} /></button>
            <span className="absolute left-2 top-2 max-tab:left-1 max-tab:top-1 grid place-items-center min-w-7 h-7 max-tab:min-w-5 max-tab:h-5 rounded-full bg-black/75 text-white font-extrabold text-[.85rem] max-tab:text-[.7rem] pointer-events-none">{i + 1}</span>
            <span className="block mt-1.5 text-[.85rem] font-semibold truncate max-tab:hidden">{item.title}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 mb-0 flex flex-wrap items-center gap-x-3 gap-y-1"><button onClick={() => setOpen(true)}><Icon name="star" /> {picked ? 'Change them' : 'Choose your own'}</button>{!picked && <span className="muted text-[.85rem]">For now: the best of your tiers and scores.</span>}</p>
      {open && <Pick list={list} chosen={picked ? shows.map((s) => s.id) : []} onSave={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}
