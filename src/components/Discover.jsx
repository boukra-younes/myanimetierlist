import { useEffect, useRef, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getDiscover, searchAniList, toItem } from '../lib/anilist.js';
import { loadMal } from '../lib/ranking.js';
import { mergeResults } from '../lib/searchRank.js';
import { KINDS, kind } from '../lib/shelves.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import MalControls from './MalControls.jsx';
import SeenIt from './SeenIt.jsx';
import Swipe from './Swipe.jsx';
import AniRecs from './AniRecs.jsx';
import Icon from './Icon.jsx';
import Options from './Options.jsx';
import TabRow from './TabRow.jsx';
import { usePhone } from '../lib/usePhone.js';
import { useSites } from '../lib/sites.js';
import { MATCH, PAGE_TITLE, REC, REC_ACTIONS, REC_BODY, REC_COVER, REC_GRID, REC_META, REC_TITLE, STORY, STORY_TONE } from '../lib/ui.js';
import { useKept } from '../lib/useKept.js';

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

const SWIPING = 'flex flex-wrap items-center gap-x-3.5 gap-y-1 [&_h1]:m-0 [&>.row:first-child]:m-0 [&_.sw]:order-2 [&_.sw]:flex-[0_0_100%] [&_.sw]:min-w-0 max-[700px]:[&>.segmented]:mt-0';
// Phones: how to discover on top, then the search, whichever way was chosen.
const PHONE = 'max-tab:flex max-tab:flex-col max-tab:flex-nowrap max-tab:items-stretch max-tab:gap-2 max-tab:[&>*]:min-w-0 max-tab:[&>*]:my-0! max-tab:[&>.discover-modes]:-order-1 max-tab:[&>.discover-modes]:grid max-tab:[&>.discover-modes]:grid-cols-4 max-tab:[&>.discover-modes_button]:px-1 max-tab:[&>.discover-modes_button]:whitespace-nowrap max-[380px]:[&>.discover-modes_button]:text-[.78rem]';
const RANKING = 'ranking list-none m-0 p-0 grid gap-2.5 [&>li]:grid [&>li]:grid-cols-[auto_84px_minmax(0,1fr)_130px_150px] [&>li:not(:has(.place))]:grid-cols-[84px_minmax(0,1fr)_130px_150px] [&>li]:gap-3.5 [&>li]:items-center [&>li]:m-0 [&>li]:p-3 [&>li]:transition-[box-shadow,border-color] [&>li]:duration-160 [&>li:hover]:border-accent max-tab:[&>li]:relative max-tab:[&>li]:grid-cols-[72px_minmax(0,1fr)] max-tab:[&>li:not(:has(.place))]:grid-cols-[72px_minmax(0,1fr)] max-tab:[&>li]:gap-x-2.5 max-tab:[&>li]:gap-y-2';

const MODES = ['swipe', 'recs', 'rankings', 'browse'];

export default function Discover({ tab: address, onTab, ws, list, malIds, searchRef, act, onAdd, onLater, onDetails, onEdit, notify }) {
  const [state, setState] = useState(kept);
  const [query, setQuery] = useState(kept.text.trim());
  const [filters, setFilters] = useKept('discover-filters', NO_FILTERS);
  const [sort, setSort] = useKept('discover-sort', 'default');
  const [hideMine, setHideMine] = useKept('discover-hide-mine', false);
  const [view, setView] = useState(() => pref.get('discover-view') ?? 'rows');
  const [recent, setRecent] = useState(recentSearches);
  const [attempt, setAttempt] = useState(0);
  const phone = usePhone();
  const sites = useSites() || 'MyAnimeList'; // logged out, a list loaded by username is MyAnimeList's
  const [sheet, setSheet] = useState(false); // phones: the filters
  const [result, setResult] = useState({ shows: [], next: null, loading: true });
  const current = useRef(0);
  const { ranking, text, genre, year, format, from } = state;
  const named = MODES.includes(address) ? address : null; // /discover/rankings
  const tab = named ?? state.tab;
  const more = useRef(null);
  const set = (patch) => setState((s) => (kept = { ...s, ...patch }));
  const pick = (next) => { set({ tab: next }); if (next !== tab) onTab(next === 'swipe' ? null : next); };
  useEffect(() => { // the address and the way of discovering say the same, also when Discover is come back to
    if (named) { if (named !== state.tab) set({ tab: named }); } else if (state.tab !== 'swipe') onTab(state.tab);
  }, [named]); // eslint-disable-line react-hooks/exhaustive-deps
  const searching = query.length >= 1;
  const mode = searching ? 'search' : tab;
  const swiping = mode === 'swipe';
  const recs = mode === 'recs';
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
    if (mode === 'swipe' || mode === 'recs') return; // these load their own shows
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
        {have(s.id) && <span className="tag">On your {sites}</span>}
        <button className={saved ? '' : 'primary'} aria-pressed={saved} onClick={() => onLater(s)}>{saved ? <><Icon name="check" /> Saved</> : 'Watch later'}</button>
        <SeenIt onPick={(status) => onAdd(toItem(s), status)} />
      </>
    );
  };

  const startAt = (
    <label>Start at{' '}
      <select value={from} onChange={(e) => set({ from: Number(e.target.value) })} aria-label="Start at rank">
        {[1, 100, 250, 500, 1000, 2000, 5000, 10000].map((n) => <option key={n} value={n === 1 ? 0 : n - 1}>#{n}</option>)}
      </select>
    </label>
  );

  return (
    <div className={`discover [&_.row_h1]:ml-0 [&_.row_h1]:mr-auto [&_.row_h1]:my-0 [&>.segmented]:mt-2.5 ${swiping ? SWIPING : ''} ${PHONE}`}>
      <div className={`row ${PAGE_TITLE}`}>
        <h1>Discover</h1>
        {!swiping && !recs && !phone && <button disabled={!shown.length} onClick={surprise}><Icon name="foryou" /> Surprise me</button>}
      </div>
      <input ref={searchRef} type="search" className={swiping ? 'order-1 max-tab:order-0 flex-[1_1_220px] max-tab:flex-none w-auto min-w-0 m-0 px-4 py-[7px] text-[length:inherit]' : 'w-full px-[18px] max-tab:px-4 py-3 max-tab:py-[7px] text-[1.05rem] max-tab:text-[1rem]'} value={text} onChange={(e) => set({ text: e.target.value })} placeholder={phone ? 'Search any anime…' : 'Search any anime… (/)'} aria-label="Search anime" maxLength={64} />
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
            {[['swipe', <><Icon name="cards" /> Swipe</>], ['recs', phone ? 'Picks' : 'Recommended'], ['rankings', 'Rankings'], ['browse', phone ? 'Genres' : 'Genre & year']].map(([v, t]) => <button key={v} aria-pressed={tab === v} onClick={() => pick(v)}>{t}</button>)}
          </span>
          {tab === 'rankings' ? (
            <TabRow label="Ranking" value={ranking} className="row">
              {Object.entries(RANKINGS).map(([key, label]) => (
                <button key={key} aria-pressed={ranking === key} className={ranking === key ? 'primary' : ''} onClick={() => set({ ranking: key, from: 0 })}>{label}</button>
              ))}
            </TabRow>
          ) : null}
          {tab === 'swipe' || tab === 'recs' || (tab === 'rankings' && phone) ? null : tab === 'rankings' ? (
            <div className="row">
              {startAt}
              <span className="muted">Keep scrolling to see every ranked show.</span>
            </div>
          ) : (
            <div className="row max-tab:grid max-tab:grid-cols-3 max-tab:[&_select]:min-w-0 max-tab:[&_select]:px-2.5 max-tab:[&_select]:text-[.85rem]">
              {select('Genre', genre, GENRES.map((g) => [g, g]), (v) => set({ genre: v }))}
              {select('Year', year, YEARS.map((y) => [String(y), String(y)]), (v) => set({ year: v }))}
              {select('Format', format, Object.entries(FORMATS), (v) => set({ format: v }))}
              <span className="muted max-tab:hidden">Most popular first</span>
            </div>
          )}
        </>
      )}

      {swiping && <Swipe ws={ws} list={list} malIds={malIds} act={act} synced={!!onEdit} onAdd={onAdd} onLater={onLater} onDetails={onDetails} notify={notify} />}
      {recs && (
        <section aria-label="Recommended" className="mt-5">
          <h2 className="mb-3 max-tab:text-[1.05rem]">Recommended by AniList users <span className="muted font-normal text-[.85rem]">from the shows you scored highest</span></h2>
          <AniRecs items={Object.values(list.items)} have={new Set([...lists.flatMap((l) => Object.keys(l.items)), ...Object.keys(ws.watchlist), ...malIds])} actions={actions} onDetails={onDetails} />
        </section>
      )}
      {!swiping && !recs && (<>
      {(!phone || sheet) && (
      <Options title="Sort and filter" done={`Show ${shown.length} shows`} onClose={() => setSheet(false)} className="tab:gap-2.5 tab:[&_.segmented]:ml-auto max-tab:[&_.segmented]:col-span-full max-tab:[&_.segmented]:grid max-tab:[&_.segmented]:grid-cols-2">
        {phone && mode === 'rankings' && startAt}
        {select('Type', filters.type, [['TV', 'TV series'], ['MOVIE', 'Movies'], ['OVA', 'OVAs'], ['story', KINDS.story], ['side', KINDS.side]], (type) => setFilters((f) => ({ ...f, type })))}
        {select('Score', filters.score, [7, 7.5, 8, 8.5, 9].map((n) => [String(n), `${n}+`]), (score) => setFilters((f) => ({ ...f, score })))}
        {select('Airing', filters.airing, [['FINISHED', 'Finished'], ['RELEASING', 'Airing now'], ['NOT_YET_RELEASED', 'Upcoming']], (airing) => setFilters((f) => ({ ...f, airing })))}
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([v, t]) => <option key={v} value={v}>Sort: {t}</option>)}</select>
        <label className="check"><input type="checkbox" checked={hideMine} onChange={(e) => setHideMine(e.target.checked)} /> Hide ones I have or saved</label>
        {active && <button className="link" onClick={() => { setFilters(NO_FILTERS); setHideMine(false); }}>Clear</button>}
        <span className="segmented" role="group" aria-label="Layout">
          {[['rows', 'Rows'], ['grid', 'Posters']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); pref.set('discover-view', v); }}>{t}</button>)}
        </span>
        {phone && <button className="col-span-full" disabled={!shown.length} onClick={() => { setSheet(false); surprise(); }}><Icon name="foryou" /> Surprise me</button>}
      </Options>
      )}

      <div className="row">
        <h2>{searching ? `Results for “${query}”` : tab === 'rankings' ? RANKINGS[ranking] : [genre || 'All genres', year, FORMATS[format]].filter(Boolean).join(' · ')} <span className="muted">({shown.length})</span></h2>
        {phone && <button aria-haspopup="dialog" onClick={() => setSheet(true)}><Icon name="filters" /> Filters{active ? ' (on)' : ''}</button>}
        {result.shows.length > 0 && (
          <span className="muted inline-flex items-center gap-2 ml-auto max-tab:ml-0 max-tab:w-full max-tab:justify-between text-[.85rem] [&_progress]:w-[120px]">You have {seenCount} of these {result.shows.length}<progress value={seenCount} max={result.shows.length} aria-label="Share of these you have" /></span>
        )}
      </div>

      <ol key={`${mode}|${source}`} className={view === 'grid' ? REC_GRID : RANKING}>
        {shown.map((s) => (
          <li key={s.id} className={view === 'grid' ? REC : 'panel'}>
            {view === 'rows' && s.position && <span className={`place min-w-11 text-center font-extrabold ${s.position <= 3 ? 'text-accent text-[1.7rem]' : 'text-muted text-[1.3rem]'} max-tab:absolute max-tab:left-1.5 max-tab:top-1.5 max-tab:z-1 max-tab:min-w-0 max-tab:px-2 max-tab:rounded-full max-tab:text-[.8rem] max-tab:bg-black/75 max-tab:text-white`}>{s.position}</span>}
            <button className={view === 'grid' ? REC_COVER : 'block w-[84px] h-[120px] max-tab:w-[72px] max-tab:h-[102px] max-tab:row-span-2 max-tab:self-start p-0 overflow-hidden rounded-[10px] [&_img]:size-full [&_img]:object-cover [&_.nocover]:size-full'} onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`}>
              <Cover item={s} />
              {view === 'grid' && s.position && <span className={MATCH}>#{s.position}</span>}
              {view === 'grid' && s.story && <span className={`${STORY} ${STORY_TONE[s.story === 'side' ? 'side' : 'main']}`}>{KINDS[s.story]}</span>}
            </button>
            {view === 'grid' ? (
              <>
                <div className={REC_BODY}>
                  <strong className={REC_TITLE} title={s.title}>{s.title}</strong>
                  <span className={REC_META}>{[s.year, words(s.format), scoreOf(s) > 0 && `${scoreOf(s).toFixed(2)} score`].filter(Boolean).join(' · ')}</span>
                  <div className={REC_ACTIONS}>{actions(s)}</div>
                </div>
              </>
            ) : (
              <>
                <div className="what flex flex-col gap-0.5 text-[.85rem] [&>strong]:text-[1rem] [&_.tag]:ml-2 [&_.tag]:text-[.7rem] [&_p]:mt-1 [&_p]:mb-0 max-tab:[&_p]:hidden">
                  <strong>{s.title}{s.story && <span className="tag">{KINDS[s.story]}</span>}</strong>
                  <span className="muted">{[s.year, words(s.format), s.episodes && `${s.episodes} eps`, s.studio, s.airing === 'RELEASING' && 'Airing', s.airing === 'NOT_YET_RELEASED' && 'Upcoming'].filter(Boolean).join(' · ')}</span>
                  <span className="muted">{s.genres.slice(0, 4).join(', ')}</span>
                  {s.synopsis && <p className="clamp">{s.synopsis}</p>}
                </div>
                <div className="flex flex-col max-tab:flex-row max-tab:flex-wrap max-tab:gap-2 max-tab:items-baseline text-[.8rem] [&_strong]:text-[1.1rem]">
                  <strong><Icon name="star" /> {scoreOf(s) ? scoreOf(s).toFixed(2) : '–'}</strong>
                  {s.rank && <span className="muted">Ranked #{s.rank}</span>}
                  {s.members && <span className="muted">{s.members.toLocaleString()} members</span>}
                </div>
              </>
            )}
            {view === 'rows' && <div className="actions flex-col items-stretch flex-nowrap max-tab:flex-row max-tab:col-span-full [&>*]:w-full [&>*]:min-h-8 [&>*]:text-center max-tab:[&>*]:flex-1 max-tab:[&>*]:min-w-0 [&_button]:text-[.8rem] [&_button]:px-2.5 [&_button]:py-1 [&_select]:text-[.8rem] [&_select]:px-2.5 [&_select]:py-1 [&_select]:max-w-full">{actions(s)}</div>}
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
