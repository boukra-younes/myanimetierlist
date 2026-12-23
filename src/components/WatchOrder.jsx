import { Fragment, useState } from 'react';
import { CARD, LABEL, SUB } from '../lib/ui.js';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getFamily } from '../lib/family.js';
import { words } from '../lib/words.js';
import Icon from './Icon.jsx';

const FORMATS = { TV: 'TV series', TV_SHORT: 'Short', MOVIE: 'Movie', ONA: 'ONA', OVA: 'OVA', SPECIAL: 'Special' };

/** The story of a franchise in the order to watch it, with where each part stands on the person's list. */
const ROW = 'grid grid-cols-[1.6em_minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-0.5 [&_.tag]:col-start-3 [&_.tag]:row-span-2 [&_.tag]:row-start-1 [&_.tag]:self-center';

export default function WatchOrder({ root, list, watchlist, onOpen }) {
  const [state, setState] = useState({ status: 'idle' });
  const load = () => {
    setState({ status: 'loading' });
    getFamily(root.id).then(
      (found) => setState({ status: 'ready', found }),
      () => setState({ status: 'error' }),
    );
  };
  const stand = (id) => {
    const item = list.items[id];
    if (item) return item.status === 'plan_to_watch' ? 'Plan to Watch' : STATUS_LABELS[item.status];
    return watchlist[id] ? 'Plan to Watch' : null;
  };

  if (state.status !== 'ready') {
    return (
      <section className={CARD} aria-label="Watch order">
        <h3 className={LABEL}>Watch order</h3>
        <p className="muted">Every season and movie of this story, in the order to watch it.</p>
        {state.status === 'error' && <p role="alert">Could not look up the series right now.</p>}
        <button disabled={state.status === 'loading'} onClick={load}>{state.status === 'loading' ? 'Looking it up…' : <><Icon name="lists" /> {state.status === 'error' ? 'Try again' : 'Show the watch order'}</>}</button>
      </section>
    );
  }
  const { main, extras, upcoming, before, aside } = state.found;
  const story = [...main];
  if (!aside) story.splice(before, 0, root);
  const row = (s, i, mark) => (
    <li key={s.id} className={`${ROW}${s.id === root.id ? ' [&_.wo-title]:text-accent' : ''}`}>
      <span className="row-span-2 text-muted font-bold text-right" aria-hidden="true">{mark ?? i + 1}</span>
      {s.id === root.id
        ? <span className="wo-title text-left justify-self-start font-semibold">{s.title} <span className="muted">(this show)</span></span>
        : <button className="link wo-title text-left justify-self-start font-semibold" onClick={() => onOpen(s)}>{s.title}</button>}
      <span className="muted col-start-2 text-[.82rem]">{[FORMATS[s.format] ?? words(s.format), s.year].filter(Boolean).join(' · ')}</span>
      {stand(s.id) && <span className="tag">{stand(s.id)}</span>}
    </li>
  );
  const watchedCount = story.filter((s) => list.items[s.id] && !['plan_to_watch'].includes(list.items[s.id].status)).length;
  return (
    <section className={CARD} aria-label="Watch order">
      <h3 className={LABEL}>Watch order</h3>
      <p className="muted">{story.length === 1 ? 'This story has no other seasons or movies.' : `${story.length} parts in story order · ${watchedCount} on your list as started or finished.`}</p>
      <ol className="plain grid gap-2 mt-2 mx-0 mb-0">{story.map((s, i) => row(s, i))}</ol>
      {upcoming.length > 0 && (
        <>
          <h4 className={SUB}>Coming next</h4>
          <ul className="plain grid gap-2 mt-2 mx-0 mb-0">{upcoming.map((s) => row(s, 0, '·'))}</ul>
        </>
      )}
      {[['version', 'Optional: other versions of the story'], ['side', 'Optional: side stories, spin-offs and recaps']].map(([group, name]) => extras.some((x) => x.group === group) && (
        <Fragment key={group}>
          <h4 className={SUB}>{name}</h4>
          <ul className="plain grid gap-2 mt-2 mx-0 mb-0">
            {extras.filter((x) => x.group === group).map(({ show, kind }) => (
              <li key={show.id} className={ROW}>
                <span className="row-span-2 text-muted font-bold text-right" aria-hidden="true">·</span>
                <button className="link wo-title text-left justify-self-start font-semibold" onClick={() => onOpen(show)}>{show.title}</button>
                <span className="muted col-start-2 text-[.82rem]">{[kind, FORMATS[show.format] ?? words(show.format), show.year].filter(Boolean).join(' · ')}</span>
                {stand(show.id) && <span className="tag">{stand(show.id)}</span>}
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </section>
  );
}
