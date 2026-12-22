import { useEffect, useState } from 'react';
import { getSeriesRecords } from '../lib/anilist.js';
import { twinsOf } from '../lib/same.js';
import { locationOf } from '../lib/tierState.js';
import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const about = (s) => [words(s.format), s.year, s.episodes > 0 && `${s.episodes} ep`].filter(Boolean).join(' · ');

/** Pairs of shows on the list that AniList calls alternative versions of each other, each pair once. */
export function candidates(records, list) {
  const pairs = new Map();
  for (const [id, r] of records) {
    if (!list.items[id]) continue;
    for (const [type, other] of r.e) {
      if (type !== 'ALTERNATIVE' || !list.items[other] || other === id) continue;
      const pair = Number(id) < Number(other) ? [id, other] : [other, id];
      pairs.set(pair.join('-'), pair);
    }
  }
  return [...pairs.values()];
}

/**
 * The choice for one pair: count them as one item, or separate them. They share a tier either way;
 * when they are ranked in different tiers the person says which one they both go to.
 */
export function SameToggle({ list, a, b, act }) {
  if (twinsOf(list, a).includes(b)) return <button onClick={() => act({ type: 'unlink', id: b })}>Separate them</button>;
  const taken = [a, b].find((id) => twinsOf(list, id).length > 1);
  if (taken) return <button disabled title="Each show can count as one item with only one other">{list.items[taken].title} already counts as one with another show</button>;
  const where = [a, b].map((id) => locationOf(list, id));
  const tier = (id) => list.tiers.find((t) => t.id === id);
  if (where.some((w) => tier(w)?.locked)) return <button disabled title="Unlock its tier first">Count as one item</button>;
  if (where[0] !== 'pool' && where[1] !== 'pool' && where[0] !== where[1]) {
    return (
      <span className="row">
        {[a, b].map((keep, i) => <button key={keep} onClick={() => act({ type: 'link', ids: [a, b], keep })}>Count as one in {tier(where[i]).name}</button>)}
      </span>
    );
  }
  return <button onClick={() => act({ type: 'link', ids: [a, b] })}>Count as one item</button>;
}

function Side({ item }) {
  return (
    <span className="flex items-center gap-2.5 min-w-0 [&_strong]:block [&_strong]:[overflow-wrap:anywhere] [&_.muted]:block [&_.muted]:[overflow-wrap:anywhere]">
      <span className="w-11 h-[62px] flex-none rounded-md overflow-hidden [&_img]:size-full [&_img]:object-cover [&_img]:block"><Cover item={item} /></span>
      <span><strong>{item.title}</strong><span className="muted">{about(item)}</span></span>
    </span>
  );
}

export default function Alternatives({ list, act, onClose }) {
  const [state, setState] = useState({ status: 'loading', note: '' });
  useEffect(() => {
    let live = true;
    getSeriesRecords(Object.keys(list.items), (done, total) => live && setState({ status: 'loading', note: `Looking through your list: ${done} of ${total}…` }))
      .then((records) => live && setState({ status: 'ok', records }), () => live && setState({ status: 'error' }));
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pairs = state.records ? candidates(state.records, list) : [];

  return (
    <Dialog title="Alternative versions" onClose={onClose}>
      <p>AniList lists some shows as an alternative version of another: a remake, a retelling or a different cut of the same story.
        If that is one show to you, count them as one item: they share a tier and stay side by side.</p>
      <p className="muted">AniList also uses the label for separate adaptations, so nothing is joined unless you choose it.</p>
      {state.status === 'loading' && <p role="status">{state.note || 'Looking through your list…'}</p>}
      {state.status === 'error' && <p role="alert">Could not reach AniList right now. Try again in a moment.</p>}
      {state.status === 'ok' && !pairs.length && <p role="status">No alternative versions found among the shows on your list.</p>}
      <ul className="plain alt-list grid gap-2.5 mt-2.5">
        {pairs.map(([a, b]) => {
          const linked = twinsOf(list, a).includes(b);
          return (
            <li key={`${a}-${b}`} className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 p-2.5 border rounded-xl max-[560px]:grid-cols-[minmax(0,1fr)] ${linked ? 'border-brand' : 'border-line'}`}>
              <Side item={list.items[a]} />
              <span className="inline-flex text-muted max-[560px]:hidden" aria-hidden="true"><Icon name="link" /></span>
              <Side item={list.items[b]} />
              <span className="col-span-full flex flex-wrap items-center justify-end gap-2 max-[560px]:justify-start">{linked && <span className="tag">Counts as one</span>}<SameToggle list={list} a={a} b={b} act={act} /></span>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
