import { useEffect, useRef, useState } from 'react';
import { getDiscover, getMalFacts } from '../lib/anilist.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { words } from './Details.jsx';

const THRESHOLD = 90;
const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
const FORMATS = ['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA'];
const readSkipped = () => { try { return JSON.parse(pref.get('skipped')) ?? {}; } catch { return {}; } };

export default function Swipe({ ws, onLater, onDetails }) {
  const [tab, setTab] = useState('deck');
  const [filters, setFilters] = useState({ genre: '', year: '', format: '', min: '' });
  const [include, setInclude] = useState(false);
  const [feed, setFeed] = useState({ shows: [], page: 0, more: true, status: 'idle' });
  const [skipped, setSkipped] = useState(readSkipped);
  const [history, setHistory] = useState([]);
  const [score, setScore] = useState(null);
  const [dx, setDx] = useState(0);
  const start = useRef(null);
  const query = `${filters.genre}|${filters.year}|${filters.format}`;

  const saveSkipped = (next) => { setSkipped(next); pref.set('skipped', JSON.stringify(next)); };
  const change = (key, value) => {
    setFilters((f) => ({ ...f, [key]: value }));
    if (key !== 'min') setFeed({ shows: [], page: 0, more: true, status: 'idle' });
  };

  const collection = new Set([...Object.values(ws.lists).flatMap((l) => Object.keys(l.items)), ...Object.keys(ws.watchlist)]);
  const swiped = new Set(history.map((h) => h.show.id));
  const deck = feed.shows.filter((s) => !swiped.has(s.id) && !skipped[s.id] && (include || !collection.has(s.id)));
  const top = deck[0];
  const min = Number(filters.min) || 0;
  // With a minimum score, each card is checked before it is shown.
  const checked = top && score?.id === top.id ? score : null;
  const current = !min ? top : checked?.mean >= min ? top : null;

  const needMore = deck.length < 3 && feed.more && feed.status === 'idle';
  const alive = useRef(query);
  alive.current = query;
  useEffect(() => {
    if (!needMore) return;
    setFeed((f) => ({ ...f, status: 'loading' }));
    getDiscover(filters, feed.page + 1).then(
      (data) => alive.current === query && setFeed((f) => ({ shows: [...f.shows, ...data.shows.filter((s) => !f.shows.some((o) => o.id === s.id))], page: f.page + 1, more: data.more, status: 'idle' })),
      (error) => alive.current === query && setFeed((f) => ({ ...f, status: 'error', error: error.message })),
    );
  }, [needMore, query]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!top) return undefined;
    let live = true;
    getMalFacts(top.id).then(
      (facts) => live && setScore({ id: top.id, mean: facts.mean ?? 0 }),
      (error) => live && setScore({ id: top.id, error: error.message }),
    );
    return () => { live = false; };
  }, [top?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drop cards that fail the minimum score.
  useEffect(() => {
    if (min && checked && !checked.error && checked.mean < min) setFeed((f) => ({ ...f, shows: f.shows.filter((s) => s.id !== checked.id) }));
  }, [min, checked]);

  function swipe(kind) {
    setDx(0);
    if (!current) return;
    const added = kind === 'add' && !ws.watchlist[current.id];
    if (added) onLater(current);
    if (kind === 'skip') saveSkipped({ ...skipped, [current.id]: { id: current.id, title: current.title, img: current.img } });
    setHistory((h) => [...h, { show: current, kind, added }]);
  }
  function undo() {
    const last = history[history.length - 1];
    if (!last) return;
    if (last.added && ws.watchlist[last.show.id]) onLater(last.show);
    if (last.kind === 'skip') { const next = { ...skipped }; delete next[last.show.id]; saveSkipped(next); }
    setHistory((h) => h.slice(0, -1));
  }

  useEffect(() => {
    if (tab !== 'deck') return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea, button, a')) return;
      const run = { arrowleft: () => swipe('skip'), arrowright: () => swipe('add'), enter: () => current && onDetails(current.id), z: undo, backspace: undo }[e.key.toLowerCase()];
      if (run) { e.preventDefault(); run(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const select = (key, label, options) => (
    <label>{label}{' '}
      <select value={filters[key]} onChange={(e) => change(key, e.target.value)}>
        <option value="">Any</option>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
  const skippedList = Object.values(skipped);

  return (
    <>
      <div className="row">
        <span className="segmented" role="group" aria-label="View">
          <button aria-pressed={tab === 'deck'} onClick={() => setTab('deck')}>Discover</button>
          <button aria-pressed={tab === 'skipped'} onClick={() => setTab('skipped')}>Skipped ({skippedList.length})</button>
        </span>
      </div>
      {tab === 'skipped' ? (
        <ul className="plain">
          {!skippedList.length && <li>Nothing skipped.</li>}
          {skippedList.map((s) => (
            <li key={s.id} className="row">
              <span className="thumb"><Cover item={s} /></span><span>{s.title}</span>
              <button onClick={() => { const next = { ...skipped }; delete next[s.id]; saveSkipped(next); setHistory((h) => h.filter((x) => x.show.id !== s.id)); }}>Bring back</button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="row">
            {select('genre', 'Genre', GENRES.map((g) => [g, g]))}
            {select('year', 'Year', Array.from({ length: 60 }, (_, i) => new Date().getFullYear() - i).map((y) => [String(y), String(y)]))}
            {select('format', 'Format', FORMATS.map((f) => [f, words(f)]))}
            {select('min', 'Min MAL score', [6, 7, 8].map((n) => [String(n), `${n}+`]))}
            <label><input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} /> Include my collection</label>
          </div>
          {min > 0 && checked?.error && <p className="warning" role="alert">The minimum score filter needs MyAnimeList data: {checked.error} <button onClick={() => change('min', '')}>Remove filter</button></p>}
          {feed.status === 'error' && <p className="warning" role="alert">{feed.error} <button onClick={() => setFeed((f) => ({ ...f, status: 'idle' }))}>Try again</button></p>}
          {!current && feed.status !== 'error' && !(min && checked?.error) && (
            <p role="status">{top || feed.more ? 'Loading…' : 'Nothing left for these filters.'}</p>
          )}
          {current && (
            <article
              className="swipe panel" style={{ transform: `translateX(${dx}px) rotate(${dx / 30}deg)` }}
              onPointerDown={(e) => { if (e.target.closest('button')) return; start.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => start.current !== null && setDx(e.clientX - start.current)}
              onPointerUp={() => { start.current = null; if (dx > THRESHOLD) swipe('add'); else if (dx < -THRESHOLD) swipe('skip'); else setDx(0); }}
              onPointerCancel={() => { start.current = null; setDx(0); }}
            >
              {dx > 30 && <span className="stamp add">LATER</span>}
              {dx < -30 && <span className="stamp skip">SKIP</span>}
              <div className="poster"><Cover item={current} /></div>
              <h2>{current.title}</h2>
              <p className="muted">{[current.year, words(current.format), current.episodes && `${current.episodes} eps`, current.studio].filter(Boolean).join(' · ')}</p>
              <p>MAL score: {checked ? (checked.error ? 'unavailable' : checked.mean || 'unknown') : '…'}</p>
              <div className="row center">{current.genres.map((g) => <span key={g} className="tag">{g}</span>)}</div>
              {current.synopsis && <p className="clamp">{current.synopsis}</p>}
            </article>
          )}
          <div className="row center">
            <button disabled={!current} onClick={() => swipe('skip')}>✕ Skip</button>
            <button disabled={!current} onClick={() => onDetails(current.id)}>Details</button>
            <button className="primary" disabled={!current} onClick={() => swipe('add')}>♥ Watch later</button>
            <button disabled={!history.length} onClick={undo}>Undo last swipe</button>
          </div>
        </>
      )}
    </>
  );
}
