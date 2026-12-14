import { useEffect, useRef, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { searchAniList, toItem } from '../lib/anilist.js';
import { mergeResults } from '../lib/searchRank.js';
import { Cover } from './AnimeCard.jsx';
import { words } from './Details.jsx';
import SeenIt from './SeenIt.jsx';

const RANKINGS = {
  all: 'Top rated', airing: 'Top airing', bypopularity: 'Most popular', favorite: 'Most favourited', upcoming: 'Most anticipated',
  tv: 'TV series', movie: 'Movies', ova: 'OVAs', special: 'Specials',
};
const pages = new Map(); // kept while the site is open, so going back is instant

async function load(key, offset) {
  const url = `/api/anime?${new URLSearchParams({ ...key, offset })}`;
  if (!pages.has(url)) {
    const res = await fetch(url);
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.shows) throw new Error(body?.error ?? 'Discover needs the deployed site (the server function is not available here)');
    pages.set(url, body);
  }
  return pages.get(url);
}

export default function Discover({ ws, list, malIds, onAdd, onLater, onDetails }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [ranking, setRanking] = useState('all');
  const [genre, setGenre] = useState('');
  const [newOnly, setNewOnly] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ shows: [], next: null, loading: true });
  const current = useRef(0);
  const searching = query.length >= 1;

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]);

  async function fetchPage(offset) {
    const turn = offset ? current.current : ++current.current;
    setResult((r) => ({ shows: offset ? r.shows : [], next: null, loading: true }));
    const show = (change) => { if (turn === current.current) setResult(change); };
    if (!searching) {
      try {
        const page = await load({ ranking }, offset);
        show((r) => ({ shows: [...r.shows, ...page.shows], next: page.next, loading: false }));
      } catch (error) { show((r) => ({ ...r, loading: false, error: error.message })); }
      return;
    }
    // MyAnimeList needs 3 characters; AniList answers shorter titles and fills its gaps.
    const mal = query.length >= 3 ? load({ q: query.slice(0, 64) }, offset) : Promise.resolve({ shows: [], next: null });
    let first = [];
    let failed;
    try {
      const page = await mal;
      first = page.shows;
      show((r) => ({ shows: offset ? mergeResults(query, r.shows, first) : mergeResults(query, first), next: page.next, loading: !offset }));
    } catch (error) { failed = error.message; }
    if (offset) { if (failed) show((r) => ({ ...r, loading: false, error: failed })); return; }
    try {
      const other = await searchAniList(query);
      show((r) => ({ ...r, shows: mergeResults(query, r.shows, other), loading: false }));
    } catch (error) { show((r) => ({ ...r, loading: false, error: failed ?? (r.shows.length ? undefined : error.message) })); }
  }
  useEffect(() => { fetchPage(0); }, [searching ? query : ranking, searching, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const owned = (id) => list.items[id];
  const genres = [...new Set(result.shows.flatMap((s) => s.genres))].sort();
  const shown = result.shows.filter((s) => (!genre || s.genres.includes(genre)) && !(newOnly && (owned(s.id) || malIds.has(s.id))));

  return (
    <div className="discover">
      <h1>Discover</h1>
      <input type="search" className="discover-search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search any anime…" aria-label="Search anime" maxLength={64} />
      {!searching && (
        <div className="row" role="group" aria-label="Ranking">
          {Object.entries(RANKINGS).map(([key, label]) => (
            <button key={key} aria-pressed={ranking === key} className={ranking === key ? 'primary' : ''} onClick={() => { setRanking(key); setGenre(''); }}>{label}</button>
          ))}
        </div>
      )}
      <div className="row">
        <h2>{searching ? `Results for “${query}”` : RANKINGS[ranking]}</h2>
        <select value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Genre">
          <option value="">All genres</option>
          {[...new Set([...genres, ...(genre ? [genre] : [])])].map((g) => <option key={g}>{g}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} /> Hide ones I have</label>
      </div>

      <ol className="ranking">
        {shown.map((s) => (
          <li key={s.id} className="panel">
            {!searching && <span className={`place${s.position <= 3 ? ' podium' : ''}`}>{s.position}</span>}
            <button className="thumb" onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`}><Cover item={s} /></button>
            <div className="what">
              <strong>{s.title}</strong>
              <span className="muted">{[s.year, words(s.format), s.episodes && `${s.episodes} eps`, s.studio].filter(Boolean).join(' · ')}</span>
              <span className="muted">{s.genres.slice(0, 4).join(', ')}</span>
              {s.synopsis && <p className="clamp">{s.synopsis}</p>}
            </div>
            <div className="numbers">
              <strong>★ {s.mean?.toFixed(2) ?? '–'}</strong>
              {s.rank && <span className="muted">Ranked #{s.rank}</span>}
              {s.members && <span className="muted">{s.members.toLocaleString()} members</span>}
            </div>
            <div className="actions">
              {owned(s.id)
                ? <span className="tag">In your list · {STATUS_LABELS[owned(s.id).status]}</span>
                : (
                  <>
                    <button aria-pressed={!!ws.watchlist[s.id]} onClick={() => onLater(s)}>{ws.watchlist[s.id] ? '✓ Saved' : 'Watch later'}</button>
                    <SeenIt onPick={(status) => onAdd(toItem(s), status)} />
                  </>
                )}
            </div>
          </li>
        ))}
      </ol>
      {result.loading && <p role="status">Loading…</p>}
      {result.error && <p role="alert" className="warning">{result.error} <button onClick={() => setAttempt((a) => a + 1)}>Try again</button></p>}
      {!result.loading && !result.error && !shown.length && <p className="panel">{result.shows.length ? 'Nothing matches these filters.' : 'Nothing found.'}</p>}
      {result.next != null && <button className="load-more" onClick={() => fetchPage(result.next)}>Show more</button>}
    </div>
  );
}
