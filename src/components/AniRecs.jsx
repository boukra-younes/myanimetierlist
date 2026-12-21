import { useEffect, useMemo, useState } from 'react';
import { STRIP } from '../lib/ui.js';
import { getSeedLinks } from '../lib/anilist.js';
import { Cover } from './AnimeCard.jsx';

/** What AniList users recommend most across your favourite shows, leaving out what you already have. */
export function pickRecommendations(links, have, take = 12) {
  const map = new Map();
  links.forEach(({ seed, liked }) => {
    liked.forEach((show, rank) => {
      if (!show || have.has(show.id)) return;
      const r = map.get(show.id) ?? { show, from: [], weight: 0 };
      if (!r.from.includes(seed.title)) r.from.push(seed.title);
      r.weight += 6 - Math.min(rank, 5); // a higher place in a show's recommendations counts more
      map.set(show.id, r);
    });
  });
  return [...map.values()].sort((a, b) => b.from.length - a.from.length || b.weight - a.weight).slice(0, take);
}

export default function AniRecs({ items, have, onDetails }) {
  const seeds = useMemo(() => items.filter((i) => i.status === 'completed' && i.score >= 8).sort((a, b) => b.score - a.score).slice(0, 15).map((i) => i.id), [items]);
  const [state, setState] = useState({ status: 'loading', rows: [] });
  const key = seeds.join(',');
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    getSeedLinks(key.split(',')).then(
      (links) => live && setState({ status: 'ok', rows: pickRecommendations(links, have) }),
      () => live && setState({ status: 'error', rows: [] }),
    );
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!key) return <p className="panel muted">Score some finished shows 8 or more to get recommendations.</p>;
  if (state.status === 'loading') return <p className="muted" role="status">Asking AniList…</p>;
  if (state.status === 'error') return <p className="panel muted">AniList did not answer. Try again later.</p>;
  if (!state.rows.length) return <p className="panel muted">You already have everything AniList users recommend for your favourites.</p>;
  return (
    <ul className={`${STRIP} grid-flow-row grid-cols-[repeat(auto-fill,minmax(112px,1fr))] overflow-visible`}>
      {state.rows.map(({ show, from }) => (
        <li key={show.id}>
          <button onClick={() => onDetails(show.id)} aria-label={`Details of ${show.title}`} title={show.title}><Cover item={show} /></button>
          <span className="text-[.85rem] font-semibold overflow-hidden [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical]">{show.title}</span>
          <small className="muted">Because you liked {from.slice(0, 2).join(' and ')}{from.length > 2 ? ` and ${from.length - 2} more` : ''}</small>
        </li>
      ))}
    </ul>
  );
}
