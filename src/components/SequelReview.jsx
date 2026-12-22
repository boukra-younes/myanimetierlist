import { useEffect, useMemo, useState } from 'react';
import { getRelations } from '../lib/anilist.js';
import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const about = (s) => [words(s.format), s.year ?? (s.airing === 'NOT_YET_RELEASED' && 'Not aired yet')].filter(Boolean).join(' · ');

/**
 * The sequels of shows that were watched but are not on the list, show by show. Everything starts ticked; a sequel
 * (or a whole show) can be unticked to skip it. `found` is [{ from, to }]; `onAdd(shows)` saves the ticked ones to
 * Plan to Watch and `onSkip(ids)` remembers the unticked ones so they are not mentioned again.
 */
export default function SequelReview({ found, list, onAdd, onSkip, onClose }) {
  const [state, setState] = useState({ status: 'loading', shows: new Map() });
  const [off, setOff] = useState(() => new Set()); // sequel ids unticked
  const key = found.map((f) => `${f.from}>${f.to}`).join();
  useEffect(() => {
    let live = true;
    (async () => {
      const wanted = new Set(found.map((f) => f.to));
      const shows = new Map();
      try {
        const froms = [...new Set(found.map((f) => f.from))];
        for (let i = 0; i < froms.length; i += 25) {
          for (const media of await getRelations(froms.slice(i, i + 25))) {
            for (const { type, show } of media.relations) if (type === 'SEQUEL' && wanted.has(show.id)) shows.set(show.id, show);
          }
        }
        if (live) setState({ status: 'ok', shows });
      } catch { if (live) setState({ status: 'error', shows }); }
    })();
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Per show that was watched: the sequels that could be looked up. A sequel AniList cannot describe is left out.
  const groups = useMemo(() => {
    const by = new Map();
    for (const { from, to } of found) {
      const show = state.shows.get(to);
      if (!show) continue;
      if (!by.has(from)) by.set(from, []);
      by.get(from).push(show);
    }
    return [...by];
  }, [found, state.shows]);
  const all = groups.flatMap(([, shows]) => shows);
  const chosen = all.filter((s) => !off.has(s.id));
  const flip = (ids, on) => setOff((o) => { const next = new Set(o); for (const id of ids) (on ? next.delete(id) : next.add(id)); return next; });

  return (
    <Dialog title="Sequels not on your list" onClose={onClose}>
      <p>Pick the sequels to save to Plan to Watch. Untick the ones you do not want; those will not be mentioned again.</p>
      {state.status === 'loading' && <p role="status">Looking up the sequels…</p>}
      {state.status === 'error' && !all.length && <p role="alert">Could not reach AniList right now. Try again in a moment.</p>}
      {all.length > 0 && (
        <div className="row">
          <button onClick={() => flip(all.map((s) => s.id), true)}>Select all</button>
          <button onClick={() => flip(all.map((s) => s.id), false)}>Select none</button>
        </div>
      )}
      <ul className="plain grid gap-3 my-2.5">
        {groups.map(([from, shows]) => {
          const ticked = shows.filter((s) => !off.has(s.id)).length;
          return (
            <li key={from} className="border border-line rounded-xl p-2.5 grid gap-2">
              <label className="flex items-center gap-2.5 cursor-pointer m-0 [&_input]:inline-block [&_input]:w-auto [&_input]:flex-none [&_input]:m-0 [&_input]:p-0">
                <input type="checkbox" checked={ticked > 0} onChange={(e) => flip(shows.map((s) => s.id), e.target.checked)} aria-label={`Add the sequels of ${list.items[from]?.title ?? from}`} />
                <span>After <strong>{list.items[from]?.title ?? from}</strong></span>
              </label>
              <ul className="plain grid gap-2">
                {shows.map((show) => (
                  <li key={show.id}>
                    <label className="flex items-center gap-2.5 cursor-pointer m-0 [&_input]:inline-block [&_input]:w-auto [&_input]:flex-none [&_input]:m-0 [&_input]:p-0 [&>span:last-child]:grid [&>span:last-child]:min-w-0">
                      <input type="checkbox" checked={!off.has(show.id)} onChange={(e) => flip([show.id], e.target.checked)} aria-label={`Add ${show.title}`} />
                      <span className="part-cover w-10 flex-none [&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover"><Cover item={show} /></span>
                      <span><strong>{show.title}</strong><span className="muted">{about(show)}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <div className="row end">
        <button onClick={onClose}>Decide later</button>
        <button className="primary" disabled={state.status === 'loading'} onClick={() => { onSkip(all.filter((s) => off.has(s.id)).map((s) => s.id)); onAdd(chosen); onClose(); }}>
          <Icon name="lists" /> {chosen.length ? `Add ${chosen.length} to Plan to Watch` : 'Done'}
        </button>
      </div>
    </Dialog>
  );
}
