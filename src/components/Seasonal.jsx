import { useEffect, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getSeason, toItem } from '../lib/anilist.js';
import { SEASONS, airingDays, currentSeason, genreTaste, shiftSeason, tasteMatch, until } from '../lib/season.js';
import { KINDS } from '../lib/shelves.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { words } from './Details.jsx';
import SeenIt from './SeenIt.jsx';
import ShowCard from './ShowCard.jsx';
import Icon from './Icon.jsx';

const SORTS = {
  popularity: ['Popularity', (a, b) => (b.alPopularity ?? 0) - (a.alPopularity ?? 0)],
  match: ['Best for you', (a, b) => (b.match ?? -1) - (a.match ?? -1) || (b.alPopularity ?? 0) - (a.alPopularity ?? 0)],
  score: ['Score', (a, b) => (b.anilistScore ?? 0) - (a.anilistScore ?? 0)],
  next: ['Next episode', (a, b) => (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity)],
  title: ['Title', (a, b) => a.title.localeCompare(b.title)],
};
const VIEWS = { posters: 'Posters', schedule: 'Schedule', details: 'Details' };
const AIRING = [['RELEASING', 'Airing'], ['NOT_YET_RELEASED', 'Upcoming'], ['FINISHED', 'Finished']];
const NONE = { airing: '', format: '', genre: '', studio: '' };
const clock = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const nextLine = (show) => show.next && until(show.next.at) !== 'aired' && `Ep ${show.next.episode} ${until(show.next.at)}`;

function Actions({ show, mine, saved, onAdd, onLater }) {
  if (mine) return <span className="tag"><Icon name="check" /> {STATUS_LABELS[mine.status] ?? 'In your list'}</span>;
  return (
    <>
      <button className={saved ? '' : 'primary'} aria-pressed={saved} onClick={() => onLater(show)}>{saved ? <><Icon name="check" /> Saved</> : 'Watch later'}</button>
      <SeenIt onPick={(status) => onAdd(show, status)} />
    </>
  );
}

function Poster({ show, mine, saved, onAdd, onLater, onDetails }) {
  return (
    <li className="rec">
      <div className="rec-top">
        <button className="rec-cover" onClick={() => onDetails(show.id)} aria-label={`Details of ${show.title}`}>
          <Cover item={show} />
          {show.match >= 50 && <span className="match">{show.match}% your taste</span>}
          {show.story && <span className={`story ${show.story}`}>{KINDS[show.story]}</span>}
          {nextLine(show) && <span className="countdown">{nextLine(show)}</span>}
        </button>
        {show.trailer && <span className="rec-tools"><a href={`https://www.youtube.com/watch?v=${show.trailer}`} target="_blank" rel="noreferrer" aria-label={`Trailer of ${show.title}`} title="Trailer"><Icon name="play" /></a></span>}
      </div>
      <div className="rec-body">
        <h3 className="rec-title" title={show.title}>{show.title}</h3>
        <span className="muted rec-meta">{[words(show.format), show.episodes && `${show.episodes} eps`, show.anilistScore && `${show.anilistScore}% score`].filter(Boolean).join(' · ')}</span>
        <span className="rec-why">{show.sequelTo ? `Continues ${show.sequelTo}` : [show.studio, ...show.genres.slice(0, 2)].filter(Boolean).join(' · ')}</span>
        <div className="actions"><Actions show={show} mine={mine} saved={saved} onAdd={onAdd} onLater={onLater} /></div>
      </div>
    </li>
  );
}

export default function Seasonal({ ws, list, onAdd, onLater, onDetails }) {
  const [tab, setTab] = useState('season');
  const [view, setView] = useState(() => (VIEWS[pref.get('season-view')] ? pref.get('season-view') : 'posters'));
  const [at, setAt] = useState(() => currentSeason());
  const [pages, setPages] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState({ status: 'loading', shows: [] });
  const [filters, setFilters] = useState(NONE);
  const [query, setQuery] = useState('');
  const [fresh, setFresh] = useState(false); // hide what is already listed or saved
  const [onlyMine, setOnlyMine] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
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

  const taste = genreTaste(Object.values(list.items));
  const all = result.shows.map((s) => {
    const earlier = s.follows?.map((id) => list.items[id]).find((it) => it && it.status !== 'dropped' && it.status !== 'plan_to_watch');
    return { ...s, match: tasteMatch(taste, s.genres), sequelTo: earlier?.title };
  });
  const has = (s) => !!list.items[s.id] || !!ws.watchlist[s.id];
  const q = query.trim().toLowerCase();
  const shown = all
    .filter((s) => (!filters.airing || s.airing === filters.airing) && (!filters.format || s.format === filters.format)
      && (!filters.genre || s.genres.includes(filters.genre)) && (!filters.studio || s.studio === filters.studio)
      && (!q || [s.title, ...(s.altTitles ?? [])].some((t) => t.toLowerCase().includes(q)))
      && (!fresh || !has(s)) && (!onlyMine || has(s) || s.sequelTo))
    .sort(SORTS[sort][1]);
  const continuing = all.filter((s) => s.sequelTo && !list.items[s.id]).sort(SORTS.popularity[1]);
  const options = (values) => [...new Set(values)].filter(Boolean).sort();
  const select = (key, label, values) => (
    <label>{label}{' '}
      <select value={filters[key]} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}>
        <option value="">Any</option>
        {values.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
  const props = (show) => ({ show, mine: list.items[show.id], saved: !!ws.watchlist[show.id], onDetails, onAdd: (s, status) => onAdd(toItem(s), status), onLater });
  const watchlist = Object.values(ws.watchlist).sort((a, b) => b.at - a.at);
  const now = currentSeason();
  const narrowed = fresh || onlyMine || Object.values(filters).some(Boolean);
  const filtered = q || fresh || onlyMine || Object.values(filters).some(Boolean);
  const days = view === 'schedule' ? airingDays(shown) : [];
  const stats = [
    ['shows', all.length],
    ['airing now', all.filter((s) => s.airing === 'RELEASING').length],
    ['continue yours', continuing.length],
    ['listed or saved', all.filter(has).length],
  ];

  return (
    <div className={`season ${at.season.toLowerCase()}`}>
      <header className="season-hero">
        <div>
          <h1>Seasonal</h1>
          <p className="season-name">{words(at.season)} {at.year}{at.season === now.season && at.year === now.year && <span className="pill">On now</span>}</p>
        </div>
        {result.status === 'ok' && (
          <dl className="season-stats">{stats.map(([label, n]) => <div key={label}><dd>{n}{label === 'shows' && result.more ? '+' : ''}</dd><dt>{label}</dt></div>)}</dl>
        )}
        <div className="row season-nav">
          <button onClick={() => go(shiftSeason(at, -1))}><Icon name="left" /> Previous</button>
          <select value={at.season} onChange={(e) => go({ ...at, season: e.target.value })} aria-label="Season">{SEASONS.map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
          <select value={at.year} onChange={(e) => go({ ...at, year: Number(e.target.value) })} aria-label="Year">
            {Array.from({ length: Math.max(now.year + 2, at.year) - Math.min(1960, at.year) + 1 }, (_, i) => Math.max(now.year + 2, at.year) - i).map((y) => <option key={y}>{y}</option>)}
          </select>
          <button onClick={() => go(shiftSeason(at, 1))}>Next <Icon name="right" /></button>
          <button onClick={() => go(now)}>Current season</button>
          <button onClick={() => setRefresh((r) => r + 1)}>Refresh</button>
        </div>
      </header>

      <div className="row">
        <span className="segmented" role="group" aria-label="View">
          <button aria-pressed={tab === 'season'} onClick={() => setTab('season')}>Season</button>
          <button aria-pressed={tab === 'watch'} onClick={() => setTab('watch')}>Watch later ({watchlist.length})</button>
        </span>
        {tab === 'season' && (
          <span className="segmented" role="group" aria-label="Layout">
            {Object.entries(VIEWS).map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); pref.set('season-view', v); }}>{t}</button>)}
          </span>
        )}
      </div>

      {tab === 'watch' ? (
        <>
          {!watchlist.length && <p className="panel">Nothing saved for later yet.</p>}
          <ul className="shows">{watchlist.map((w) => <ShowCard key={w.id} {...props({ ...w, genres: [] })} inList={!!list.items[w.id]} watched />)}</ul>
        </>
      ) : (
        <>
          <div className="row">
            <input type="search" className="grow" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find in this season" aria-label="Find in this season" />
            <label>Sort{' '}<select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).filter(([v]) => v !== 'match' || taste.size).map(([v, [t]]) => <option key={v} value={v}>{t}</option>)}</select></label>
            <button aria-expanded={showFilters || narrowed} onClick={() => setShowFilters((v) => !v)}>Filters{narrowed ? ' (on)' : ''}</button>
          </div>
          {(showFilters || narrowed) && <div className="row panel filter-panel">
            {select('airing', 'Status', AIRING)}
            {select('format', 'Format', options(all.map((s) => s.format)).map((f) => [f, words(f)]))}
            {select('genre', 'Genre', options(all.flatMap((s) => s.genres)).map((g) => [g, g]))}
            {select('studio', 'Studio', options(all.map((s) => s.studio)).map((s) => [s, s]))}
            <label className="check"><input type="checkbox" checked={fresh} onChange={(e) => { setFresh(e.target.checked); setOnlyMine(false); }} /> New to me</label>
            <label className="check"><input type="checkbox" checked={onlyMine} onChange={(e) => { setOnlyMine(e.target.checked); setFresh(false); }} /> Only my shows</label>
            {filtered && <button className="link" onClick={() => { setFilters(NONE); setQuery(''); setFresh(false); setOnlyMine(false); }}>Clear filters</button>}
          </div>}
          {result.status === 'loading' && <p role="status">Loading the season…</p>}
          {result.status === 'error' && <p role="alert" className="warning">{result.error} <button onClick={() => setRefresh((r) => r + 1)}>Try again</button></p>}
          {result.status === 'ok' && !shown.length && <p className="panel">No shows match.</p>}

          {view !== 'schedule' && !filtered && continuing.length > 0 && (
            <section className="shelf continuing" aria-label="Continuing your shows">
              <h2>Continuing your shows</h2>
              <ul>{continuing.map((s) => <Poster key={s.id} {...props(s)} />)}</ul>
            </section>
          )}
          {view !== 'schedule' && !filtered && continuing.length > 0 && <h2>Everything this season</h2>}

          {view === 'posters' && <ul className="rec-grid">{shown.map((s) => <Poster key={s.id} {...props(s)} />)}</ul>}
          {view === 'details' && (
            <ul className="shows">
              {shown.map((s) => (
                <ShowCard key={s.id} {...props(s)} inList={!!list.items[s.id]} watched={!!ws.watchlist[s.id]}
                  extra={s.trailer && <a className="button" href={`https://www.youtube.com/watch?v=${s.trailer}`} target="_blank" rel="noreferrer">Trailer</a>}>
                  {(s.sequelTo || nextLine(s)) && <p className="rec-why">{[s.sequelTo && `Continues ${s.sequelTo}`, nextLine(s)].filter(Boolean).join(' · ')}</p>}
                </ShowCard>
              ))}
            </ul>
          )}
          {view === 'schedule' && result.status === 'ok' && shown.length > 0 && !days.length && <p className="panel">No upcoming episodes here. The schedule covers shows that are still airing or about to start.</p>}
          {days.map((day) => (
            <section key={day.key} className="day">
              <h2>{day.label} <span className="muted">{day.shows.length}</span></h2>
              <ul>
                {day.shows.map((s) => (
                  <li key={s.id} className={`airing-slot${has(s) || s.sequelTo ? ' mine' : ''}`}>
                    <button className="thumb" onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`}><Cover item={s} /></button>
                    <div className="what">
                      <time dateTime={new Date(s.next.at).toISOString()}>{day.key === 7 ? `${new Date(s.next.at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ` : ''}{clock(s.next.at)}</time>
                      <strong title={s.title}>{s.title}</strong>
                      <span className="muted">Ep {s.next.episode} · {until(s.next.at)}</span>
                      <div className="actions"><Actions {...props(s)} /></div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {result.more && <button className="load-more" disabled={result.status === 'loading'} onClick={() => setPages((p) => p + 1)}>Load more</button>}
        </>
      )}
    </div>
  );
}
