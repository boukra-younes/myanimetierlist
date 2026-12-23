import { useEffect, useMemo, useState } from 'react';
import { REC, REC_ACTIONS, REC_BODY, REC_COVER, REC_GRID, REC_META, REC_TITLE, REC_WHY } from '../lib/ui.js';
import { words } from '../lib/words.js';
import { getSeedLinks } from '../lib/anilist.js';
import { Cover } from './AnimeCard.jsx';

/** What AniList users recommend most across your favourite shows, leaving out what you already have. */
export function pickRecommendations(links, have, take = 24) {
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

export default function AniRecs({ items, have, actions, onDetails }) {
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
    <ul className={REC_GRID}>
      {state.rows.map(({ show, from }) => (
        <li key={show.id} className={REC}>
          <button className={REC_COVER} onClick={() => onDetails(show.id)} aria-label={`Details of ${show.title}`}><Cover item={show} /></button>
          <div className={REC_BODY}>
            <strong className={REC_TITLE} title={show.title}>{show.title}</strong>
            <span className={REC_META}>{[show.year, words(show.format), show.anilistScore && `${show.anilistScore}%`].filter(Boolean).join(' · ')}</span>
            <span className={REC_WHY} title={from.join('\n')}>Because you liked {from.slice(0, 2).join(' and ')}{from.length > 2 ? ` and ${from.length - 2} more` : ''}</span>
            <div className={REC_ACTIONS}>{actions(show)}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
