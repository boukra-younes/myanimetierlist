import { useEffect, useMemo, useState } from 'react';
import { getSeedLinks, toItem } from '../lib/anilist.js';
import { pickSeeds, recommend } from '../lib/recommend.js';
import ShowCard from './ShowCard.jsx';

export default function ForYou({ ws, list, dispatch, onAdd, onDetails }) {
  const seeds = useMemo(() => pickSeeds(list), [list]);
  const key = seeds.map((s) => s.id).sort().join(',');
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(() => new Set());
  // Adding a show must not reload everything, so seeds are frozen until the tab is reopened.
  const [frozen] = useState(() => ({ seeds, key }));

  useEffect(() => {
    if (!frozen.seeds.length) return undefined;
    let live = true;
    setResult({ status: 'loading' });
    getSeedLinks(frozen.seeds.map((s) => s.id)).then(
      (links) => live && setResult({ status: 'ok', links }),
      (e) => live && setResult({ status: 'error', error: e.message }),
    );
    return () => { live = false; };
  }, [frozen, attempt]);

  const inLists = new Set(Object.values(ws.lists).flatMap((l) => Object.keys(l.items)));
  const excluded = new Set([...inLists, ...Object.keys(ws.dismissed), ...hidden]);
  const picks = result.status === 'ok' ? recommend(frozen.seeds, result.links, excluded) : [];
  const dismissed = Object.keys(ws.dismissed);

  return (
    <>
      <h1>For you</h1>
      <p className="muted">Picked from your tiers, scores and finished shows in “{list.title}”, using simple rules. Every pick says why.</p>
      {!frozen.seeds.length && <p className="panel">Rank or score some shows you like first.</p>}
      {frozen.seeds.length > 0 && result.status === 'loading' && <p role="status">Finding recommendations…</p>}
      {result.status === 'error' && <p role="alert" className="warning">{result.error} <button onClick={() => setAttempt((a) => a + 1)}>Try again</button></p>}
      {result.status === 'ok' && !picks.length && <p className="panel">Nothing new to suggest right now.</p>}
      <ul className="shows">
        {picks.map(({ show, why }) => (
          <ShowCard
            key={show.id} show={show} watched={!!ws.watchlist[show.id]} onDetails={onDetails}
            onAdd={(s) => onAdd(toItem(s))}
            onWatch={(s) => dispatch({ type: 'watch', id: s.id, show: s, remove: !!ws.watchlist[s.id] })}
            extra={(
              <>
                <button onClick={() => dispatch({ type: 'dismiss', id: show.id, show })}>Not interested</button>
                <button onClick={() => setHidden((h) => new Set([...h, show.id]))}>Hide for now</button>
              </>
            )}
          >
            <details open><summary>Why this was picked</summary><ul>{why.map((w) => <li key={w}>{w}</li>)}</ul></details>
          </ShowCard>
        ))}
      </ul>
      {dismissed.length > 0 && (
        <div className="row">
          <span className="muted">{dismissed.length} marked “Not interested”.</span>
          <button onClick={() => dismissed.forEach((id) => dispatch({ type: 'dismiss', id, remove: true }))}>Restore all</button>
        </div>
      )}
    </>
  );
}
