import { useEffect, useState } from 'react';
import { getSeason, toItem } from '../lib/anilist.js';
import { SEASONS, currentSeason, shiftSeason } from '../lib/season.js';
import { words } from './Details.jsx';
import ShowCard from './ShowCard.jsx';

const SORTS = {
  popularity: (a, b) => (b.alPopularity ?? 0) - (a.alPopularity ?? 0),
  score: (a, b) => (b.anilistScore ?? 0) - (a.anilistScore ?? 0),
  title: (a, b) => a.title.localeCompare(b.title),
};

export default function Seasonal({ ws, list, dispatch, onAdd, onDetails }) {
  const [tab, setTab] = useState('season');
  const [at, setAt] = useState(() => currentSeason());
  const [pages, setPages] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState({ status: 'loading', shows: [] });
  const [filters, setFilters] = useState({ airing: '', format: '', genre: '' });
  const [sort, setSort] = useState('popularity');
  const go = (next) => { setAt(next); setPages(1); setRefresh(0); setResult({ status: 'loading', shows: [] }); };

  useEffect(() => {
    let live = true;
    setResult((r) => ({ ...r, status: 'loading' }));
    (async () => {
      const shows = new Map();
      let more = false;
      for (let page = 1; page <= pages; page++) {
        const data = await getSeason(at.season, at.year, page, refresh > 0);
        for (const s of data.shows) shows.set(s.id, s);
        more = data.more;
        if (!more) break;
      }
      if (live) setResult({ status: 'ok', shows: [...shows.values()], more });
    })().catch((e) => live && setResult((r) => ({ ...r, status: 'error', error: e.message })));
    return () => { live = false; };
  }, [at, pages, refresh]);

  const watch = (s) => dispatch({ type: 'watch', id: s.id, show: s, remove: !!ws.watchlist[s.id] });
  const card = (show) => (
    <ShowCard key={show.id} show={show} inList={!!list.items[show.id]} watched={!!ws.watchlist[show.id]} onDetails={onDetails} onAdd={(s) => onAdd(toItem(s))} onWatch={watch} />
  );
  const shown = result.shows
    .filter((s) => (!filters.airing || s.airing === filters.airing) && (!filters.format || s.format === filters.format) && (!filters.genre || s.genres.includes(filters.genre)))
    .sort(SORTS[sort]);
  const options = (values) => [...new Set(values)].filter(Boolean).sort();
  const select = (key, label, values) => (
    <label>{label}{' '}
      <select value={filters[key]} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}>
        <option value="">Any</option>
        {values.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
  const watchlist = Object.values(ws.watchlist).sort((a, b) => b.at - a.at);
  const now = currentSeason();

  return (
    <>
      <h1>Seasonal</h1>
      <div className="row">
        <span className="segmented" role="group" aria-label="View">
          <button aria-pressed={tab === 'season'} onClick={() => setTab('season')}>Season</button>
          <button aria-pressed={tab === 'watch'} onClick={() => setTab('watch')}>Watchlist ({watchlist.length})</button>
        </span>
      </div>
      {tab === 'watch' ? (
        <>
          {!watchlist.length && <p className="panel">Nothing saved for later yet.</p>}
          <ul className="shows">{watchlist.map((w) => card({ ...w, genres: [] }))}</ul>
        </>
      ) : (
        <>
          <div className="row">
            <button onClick={() => go(shiftSeason(at, -1))}>← Previous</button>
            <select value={at.season} onChange={(e) => go({ ...at, season: e.target.value })} aria-label="Season">{SEASONS.map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
            <select value={at.year} onChange={(e) => go({ ...at, year: Number(e.target.value) })} aria-label="Year">
              {Array.from({ length: Math.max(now.year + 2, at.year) - Math.min(1960, at.year) + 1 }, (_, i) => Math.max(now.year + 2, at.year) - i).map((y) => <option key={y}>{y}</option>)}
            </select>
            <button onClick={() => go(shiftSeason(at, 1))}>Next →</button>
            <button onClick={() => go(now)}>Current season</button>
            <button onClick={() => setRefresh((r) => r + 1)}>Refresh</button>
          </div>
          <div className="row">
            {select('airing', 'Status', [['RELEASING', 'Airing'], ['NOT_YET_RELEASED', 'Upcoming'], ['FINISHED', 'Finished']])}
            {select('format', 'Format', options(result.shows.map((s) => s.format)).map((f) => [f, words(f)]))}
            {select('genre', 'Genre', options(result.shows.flatMap((s) => s.genres)).map((g) => [g, g]))}
            <label>Sort{' '}<select value={sort} onChange={(e) => setSort(e.target.value)}><option value="popularity">Popularity</option><option value="score">Score</option><option value="title">Title</option></select></label>
          </div>
          {result.status === 'loading' && <p role="status">Loading the season…</p>}
          {result.status === 'error' && <p role="alert" className="warning">{result.error} <button onClick={() => setRefresh((r) => r + 1)}>Try again</button></p>}
          {result.status === 'ok' && !shown.length && <p className="panel">No shows match.</p>}
          <ul className="shows">{shown.map(card)}</ul>
          {result.more && <button disabled={result.status === 'loading'} onClick={() => setPages((p) => p + 1)}>Load more</button>}
        </>
      )}
    </>
  );
}
