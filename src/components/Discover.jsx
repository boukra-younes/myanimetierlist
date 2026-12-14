import { useEffect, useRef, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getDiscover, searchAniList, toItem } from '../lib/anilist.js';
import { loadMal } from '../lib/ranking.js';
import { mergeResults } from '../lib/searchRank.js';
import { KINDS, kind } from '../lib/shelves.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { words } from './Details.jsx';
import MalControls from './MalControls.jsx';
import SeenIt from './SeenIt.jsx';
import Swipe from './Swipe.jsx';
import Icon from './Icon.jsx';

const RANKINGS = {
  all: 'Top rated', airing: 'Top airing', bypopularity: 'Most popular', favorite: 'Most favourited', upcoming: 'Most anticipated',
  tv: 'TV series', movie: 'Movies', ova: 'OVAs', special: 'Specials',
};
const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
const FORMATS = { TV: 'TV', MOVIE: 'Movie', OVA: 'OVA', ONA: 'ONA', SPECIAL: 'Special' };
const SORTS = { default: 'Default order', score: 'Score', popular: 'Popularity', newest: 'Newest', title: 'Title A–Z' };
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 1959 }, (_, i) => THIS_YEAR + 1 - i);
const NO_FILTERS = { type: '', score: '', airing: '' };

let kept = { tab: 'swipe', ranking: 'all', text: '', genre: '', year: '', format: '', from: 0 }; // where you were

const recentSearches = () => { try { return JSON.parse(pref.get('searches')) ?? []; } catch { return []; } };
const scoreOf = (s) => s.mean ?? (s.anilistScore ? s.anilistScore / 10 : 0);
const popularity = (s) => s.members ?? (s.alPopularity ?? 0) * 5;
const ORDER = {
  score: (a, b) => scoreOf(b) - scoreOf(a),
  popular: (a, b) => popularity(b) - popularity(a),
  newest: (a, b) => (b.year ?? 0) - (a.year ?? 0),
  title: (a, b) => a.title.localeCompare(b.title),
};

export default function Discover({ ws, list, malIds, searchRef, act, onAdd, onLater, onDetails, onEdit, notify }) {
  const [state, setState] = useState(kept);
  const [query, setQuery] = useState(kept.text.trim());
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sort, setSort] = useState('default');
  const [hideMine, setHideMine] = useState(false);
  const [view, setView] = useState(() => pref.get('discover-view') ?? 'rows');
  const [recent, setRecent] = useState(recentSearches);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ shows: [], next: null, loading: true });
  const current = useRef(0);
  const { tab, ranking, text, genre, year, format, from } = state;
  const more = useRef(null);
  const set = (patch) => setState((s) => (kept = { ...s, ...patch }));
  const searching = query.length >= 1;
  const mode = searching ? 'search' : tab;
  const swiping = mode === 'swipe';
  const source = mode === 'search' ? query : mode === 'rankings' ? `${ranking}|${from}` : `${genre}|${year}|${format}`;

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]);
  // Remember searches that were typed out.
  useEffect(() => {
    if (query.length < 3) return undefined;
    const t = setTimeout(() => setRecent((r) => {
      const next = [query, ...r.filter((q) => q.toLowerCase() !== query.toLowerCase() && !query.toLowerCase().startsWith(q.toLowerCase()))].slice(0, 6);
      pref.set('searches', JSON.stringify(next));
      return next;
    }), 2000);
    return () => clearTimeout(t);
  }, [query]);

  async function fetchPage(offset) {
    if (mode === 'swipe') return; // the deck loads its own shows
    const turn = offset ? current.current : ++current.current;
    const wanted = () => turn === current.current;
    const show = (change) => { if (wanted()) setResult(change); };
    show((r) => ({ shows: offset ? r.shows : [], next: null, loading: true }));
    if (mode !== 'search') {
      try {
        const page = mode === 'rankings'
          ? await loadMal({ ranking }, offset || from)
          : await getDiscover({ genre, year, format }, offset || 1, true).then((p) => ({ shows: p.shows, next: p.more ? (offset || 1) + 1 : null }));
        show((r) => {
          const had = new Set(r.shows.map((s) => s.id));
          return { shows: [...r.shows, ...page.shows.filter((s) => !had.has(s.id) && had.add(s.id))], next: page.next, loading: false };
        });
      } catch (error) { show((r) => ({ ...r, loading: false, error: error.message })); }
      return;
    }
    // Every page from both sources. MyAnimeList needs 3 characters; AniList also answers shorter titles.
    const add = (shows) => show((r) => ({ ...r, shows: mergeResults(query, r.shows, shows) }));
    const fromMal = async () => {
      for (let at = 0; query.length >= 3 && at !== null && at <= 5000 && wanted();) {
        const page = await loadMal({ q: query.slice(0, 64) }, at);
        add(page.shows);
        at = page.next;
      }
    };
    const done = await Promise.allSettled([fromMal(), searchAniList(query, add, wanted)]);
    show((r) => ({ ...r, loading: false, error: r.shows.length ? undefined : done.find((d) => d.status === 'rejected')?.reason.message }));
  }
  useEffect(() => { fetchPage(0); }, [mode, source, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const lists = Object.values(ws.lists);
  const elsewhere = (id) => lists.find((l) => l.items[id]);
  const have = (id) => !!elsewhere(id) || (malIds.has(id) && !ws.watchlist[id]);
  const tierOf = new Map(list.tiers.flatMap((t) => t.items.map((id) => [id, t.id])));
  const filtered = result.shows.filter((s) => (!filters.type || kind(s) === filters.type || s.format === filters.type)
    && (!filters.score || scoreOf(s) >= Number(filters.score))
    && (!filters.airing || s.airing === filters.airing)
    && (!hideMine || (!have(s.id) && !ws.watchlist[s.id])));
  const shown = sort === 'default' ? filtered : [...filtered].sort(ORDER[sort]);
  const seenCount = result.shows.filter((s) => have(s.id)).length;
  const active = Object.values(filters).some(Boolean) || hideMine;

  function surprise() {
    const pool = shown.filter((s) => !have(s.id));
    if (pool.length) onDetails(pool[Math.floor(Math.random() * pool.length)].id);
  }

  const latest = useRef(fetchPage);
  latest.current = fetchPage;
  // The next page loads by itself near the bottom. Not while filtering: that could run through thousands.
  const auto = mode !== 'search' && !active && result.next != null;
  useEffect(() => {
    if (!auto || !more.current) return undefined;
    const watcher = new IntersectionObserver(([e]) => e.isIntersecting && latest.current(result.next), { rootMargin: '800px' });
    watcher.observe(more.current);
    return () => watcher.disconnect();
  }, [auto, result.next, mode, source]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = (label, value, options, change) => (
    <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
      <option value="">{label}: any</option>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );

  const actions = (s) => {
    const item = list.items[s.id];
    if (item) {
      const locked = list.tiers.find((t) => t.id === tierOf.get(s.id))?.locked;
      return (
        <>
          <select className="tier-pick" aria-label={`Tier of ${item.title}`} value={tierOf.get(s.id) ?? 'pool'} disabled={locked} onChange={(e) => act({ type: 'move', ids: [s.id], to: e.target.value })}>
            {list.tiers.map((t) => <option key={t.id} value={t.id} disabled={t.locked}>{t.name}</option>)}
            <option value="pool">Unranked</option>
          </select>
          {onEdit ? <MalControls item={item} onEdit={onEdit} /> : <span className="tag">{STATUS_LABELS[item.status]}</span>}
        </>
      );
    }
    const other = elsewhere(s.id);
    if (other) return <span className="tag">In “{other.title}”</span>;
    const saved = !!ws.watchlist[s.id];
    return (
      <>
        {have(s.id) && <span className="tag">On your MyAnimeList</span>}
        <button className={saved ? '' : 'primary'} aria-pressed={saved} onClick={() => onLater(s)}>{saved ? <><Icon name="check" /> Saved</> : 'Watch later'}</button>
        <SeenIt onPick={(status) => onAdd(toItem(s), status)} />
      </>
    );
  };

  return (
    <div className={`discover${swiping ? ' swiping' : ''}`}>
      <div className="row">
        <h1>Discover</h1>
        {!swiping && <button disabled={!shown.length} onClick={surprise}><Icon name="foryou" /> Surprise me</button>}
      </div>
      <input ref={searchRef} type="search" className="discover-search" value={text} onChange={(e) => set({ text: e.target.value })} placeholder="Search any anime… (/)" aria-label="Search anime" maxLength={64} />
      {!swiping && !text && recent.length > 0 && (
        <div className="row recent" aria-label="Recent searches">
          <span className="muted">Recent</span>
          {recent.map((q) => <button key={q} className="pill" onClick={() => { set({ text: q }); setQuery(q); }}>{q}</button>)}
          <button className="link" onClick={() => { setRecent([]); pref.set('searches', '[]'); }}>Clear</button>
        </div>
      )}
      {!searching && (
        <>
          <span className="segmented discover-modes" role="group" aria-label="Discover by">
            {[['swipe', <><Icon name="cards" /> Swipe</>], ['rankings', 'Rankings'], ['browse', 'Genre & year']].map(([v, t]) => <button key={v} aria-pressed={tab === v} onClick={() => set({ tab: v })}>{t}</button>)}
          </span>
          {tab === 'rankings' ? (
            <div className="row" role="group" aria-label="Ranking">
              {Object.entries(RANKINGS).map(([key, label]) => (
                <button key={key} aria-pressed={ranking === key} className={ranking === key ? 'primary' : ''} onClick={() => set({ ranking: key, from: 0 })}>{label}</button>
              ))}
            </div>
          ) : null}
          {tab === 'swipe' ? null : tab === 'rankings' ? (
            <div className="row">
              <label>Start at{' '}
                <select value={from} onChange={(e) => set({ from: Number(e.target.value) })} aria-label="Start at rank">
                  {[1, 100, 250, 500, 1000, 2000, 5000, 10000].map((n) => <option key={n} value={n === 1 ? 0 : n - 1}>#{n}</option>)}
                </select>
              </label>
              <span className="muted">Keep scrolling to see every ranked show.</span>
            </div>
          ) : (
            <div className="row">
              {select('Genre', genre, GENRES.map((g) => [g, g]), (v) => set({ genre: v }))}
              {select('Year', year, YEARS.map((y) => [String(y), String(y)]), (v) => set({ year: v }))}
              {select('Format', format, Object.entries(FORMATS), (v) => set({ format: v }))}
              <span className="muted">Most popular first</span>
            </div>
          )}
        </>
      )}

      {swiping && <Swipe ws={ws} list={list} malIds={malIds} act={act} synced={!!onEdit} onAdd={onAdd} onLater={onLater} onDetails={onDetails} notify={notify} />}
      {!swiping && (<>
      <div className="row panel discover-tools">
        {select('Type', filters.type, [['TV', 'TV series'], ['MOVIE', 'Movies'], ['OVA', 'OVAs'], ['story', KINDS.story], ['side', KINDS.side]], (type) => setFilters((f) => ({ ...f, type })))}
        {select('Score', filters.score, [7, 7.5, 8, 8.5, 9].map((n) => [String(n), `${n}+`]), (score) => setFilters((f) => ({ ...f, score })))}
        {select('Airing', filters.airing, [['FINISHED', 'Finished'], ['RELEASING', 'Airing now'], ['NOT_YET_RELEASED', 'Upcoming']], (airing) => setFilters((f) => ({ ...f, airing })))}
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([v, t]) => <option key={v} value={v}>Sort: {t}</option>)}</select>
        <label className="check"><input type="checkbox" checked={hideMine} onChange={(e) => setHideMine(e.target.checked)} /> Hide ones I have or saved</label>
        {active && <button className="link" onClick={() => { setFilters(NO_FILTERS); setHideMine(false); }}>Clear</button>}
        <span className="segmented" role="group" aria-label="Layout">
          {[['rows', 'Rows'], ['grid', 'Posters']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); pref.set('discover-view', v); }}>{t}</button>)}
        </span>
      </div>

      <div className="row">
        <h2>{searching ? `Results for “${query}”` : tab === 'rankings' ? RANKINGS[ranking] : [genre || 'All genres', year, FORMATS[format]].filter(Boolean).join(' · ')} <span className="muted">({shown.length})</span></h2>
        {result.shows.length > 0 && (
          <span className="muted seen-meter">You have {seenCount} of these {result.shows.length}<progress value={seenCount} max={result.shows.length} aria-label="Share of these you have" /></span>
        )}
      </div>

      <ol key={`${mode}|${source}`} className={view === 'grid' ? 'rec-grid' : 'ranking'}>
        {shown.map((s) => (
          <li key={s.id} className={view === 'grid' ? 'rec' : 'panel'}>
            {view === 'rows' && s.position && <span className={`place${s.position <= 3 ? ' podium' : ''}`}>{s.position}</span>}
            <button className={view === 'grid' ? 'rec-cover' : 'thumb'} onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`}>
              <Cover item={s} />
              {view === 'grid' && s.position && <span className="match">#{s.position}</span>}
              {view === 'grid' && s.story && <span className={`story ${s.story}`}>{KINDS[s.story]}</span>}
            </button>
            {view === 'grid' ? (
              <>
                <div className="rec-body">
                  <strong className="rec-title" title={s.title}>{s.title}</strong>
                  <span className="muted rec-meta">{[s.year, words(s.format), scoreOf(s) > 0 && `${scoreOf(s).toFixed(2)} score`].filter(Boolean).join(' · ')}</span>
                  <div className="actions">{actions(s)}</div>
                </div>
              </>
            ) : (
              <>
                <div className="what">
                  <strong>{s.title}{s.story && <span className="tag">{KINDS[s.story]}</span>}</strong>
                  <span className="muted">{[s.year, words(s.format), s.episodes && `${s.episodes} eps`, s.studio, s.airing === 'RELEASING' && 'Airing', s.airing === 'NOT_YET_RELEASED' && 'Upcoming'].filter(Boolean).join(' · ')}</span>
                  <span className="muted">{s.genres.slice(0, 4).join(', ')}</span>
                  {s.synopsis && <p className="clamp">{s.synopsis}</p>}
                </div>
                <div className="numbers">
                  <strong><Icon name="star" /> {scoreOf(s) ? scoreOf(s).toFixed(2) : '–'}</strong>
                  {s.rank && <span className="muted">Ranked #{s.rank}</span>}
                  {s.members && <span className="muted">{s.members.toLocaleString()} members</span>}
                </div>
              </>
            )}
            {view === 'rows' && <div className="actions">{actions(s)}</div>}
          </li>
        ))}
      </ol>
      {result.loading && <p role="status">{searching && shown.length ? `${shown.length} found, still looking…` : 'Loading…'}</p>}
      {result.error && <p role="alert" className="warning">{result.error} <button onClick={() => setAttempt((a) => a + 1)}>Try again</button></p>}
      {!result.loading && !result.error && !shown.length && <p className="panel">{result.shows.length ? 'Nothing matches these filters.' : 'Nothing found.'}</p>}
      {result.next != null && <button ref={more} className="load-more" onClick={() => fetchPage(result.next)}>Show more</button>}
      </>)}
    </div>
  );
}
