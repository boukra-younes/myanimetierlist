import { useEffect, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getSeason, toItem } from '../lib/anilist.js';
import { SEASONS, airingDays, currentSeason, genreTaste, shiftSeason, tasteMatch, until } from '../lib/season.js';
import { KINDS } from '../lib/shelves.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import SeenIt from './SeenIt.jsx';
import ShowCard from './ShowCard.jsx';
import Icon from './Icon.jsx';
import Options from './Options.jsx';
import { usePhone } from '../lib/usePhone.js';
import { ICON_BUTTON, MATCH, PAGE_TITLE, REC, REC_ACTIONS, REC_BODY, REC_COVER, REC_GRID, REC_META, REC_TITLE, REC_TOOLS, REC_WHY, SHELF, SHELF_GRID, STORY, STORY_TONE, TAB_ROW } from '../lib/ui.js';
import { useKept } from '../lib/useKept.js';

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

const TONE = { WINTER: '#4d8df6', SPRING: '#ec6a9c', SUMMER: '#f08a24', FALL: '#c2552d' };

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
    <li className={REC}>
      <div className="relative">
        <button className={REC_COVER} onClick={() => onDetails(show.id)} aria-label={`Details of ${show.title}`}>
          <Cover item={show} />
          {show.match >= 50 && <span className={MATCH}>{show.match}% your taste</span>}
          {show.story && <span className={`${STORY} ${STORY_TONE[show.story === 'side' ? 'side' : 'main']}`}>{KINDS[show.story]}</span>}
          {nextLine(show) && <span className="absolute right-2 bottom-2 [.story~&]:bottom-9 rounded-full px-2.5 py-0.5 text-[.72rem] font-bold bg-(--tone) text-[#17171a]">{nextLine(show)}</span>}
        </button>
        {show.trailer && <span className={REC_TOOLS}><a href={`https://www.youtube.com/watch?v=${show.trailer}`} target="_blank" rel="noreferrer" aria-label={`Trailer of ${show.title}`} title="Trailer"><Icon name="play" /></a></span>}
      </div>
      <div className={REC_BODY}>
        <h3 className={`rec-title ${REC_TITLE}`} title={show.title}>{show.title}</h3>
        <span className={REC_META}>{[words(show.format), show.episodes && `${show.episodes} eps`, show.anilistScore && `${show.anilistScore}% score`].filter(Boolean).join(' · ')}</span>
        <span className={REC_WHY}>{show.sequelTo ? `Continues ${show.sequelTo}` : [show.studio, ...show.genres.slice(0, 2)].filter(Boolean).join(' · ')}</span>
        <div className={REC_ACTIONS}><Actions show={show} mine={mine} saved={saved} onAdd={onAdd} onLater={onLater} /></div>
      </div>
    </li>
  );
}

export default function Seasonal({ tab: address, onTab, ws, list, onAdd, onLater, onDetails }) {
  const tab = address === 'watch' ? 'watch' : 'season'; // /seasonal/watch
  const setTab = (next) => { if (next !== tab) onTab(next === 'season' ? null : next); };
  const [view, setView] = useState(() => (VIEWS[pref.get('season-view')] ? pref.get('season-view') : 'posters'));
  const [at, setAt] = useKept('season-at', currentSeason);
  const [pages, setPages] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState({ status: 'loading', shows: [] });
  const [filters, setFilters] = useKept('season-filters', NONE);
  const [query, setQuery] = useKept('season-query', '');
  const [fresh, setFresh] = useKept('season-fresh', false); // hide what is already listed or saved
  const [onlyMine, setOnlyMine] = useKept('season-mine', false);
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useKept('season-sort', 'popularity');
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
  const phone = usePhone();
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

  const sorter = <label>Sort{' '}<select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).filter(([v]) => v !== 'match' || taste.size).map(([v, [t]]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  const finder = (
    <>
      <input type="search" className="grow min-w-[180px] max-tab:min-w-0" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find in this season" aria-label="Find in this season" />
      {!phone && sorter}
      <button aria-expanded={showFilters || (narrowed && !phone)} onClick={() => setShowFilters((v) => !v)}>{phone && <><Icon name="filters" />{' '}</>}Filters{narrowed ? ' (on)' : ''}</button>
    </>
  );
  const away = at.season !== now.season || at.year !== now.year;

  return (
    <div className="season [&_label.check]:inline-flex [&_label.check]:items-center [&_label.check]:gap-1.5 [&_h3.rec-title]:m-0" style={{ '--tone': TONE[at.season] ?? '#4d8df6' }}>
      <header className="grid grid-cols-[minmax(0,1fr)_auto] max-[700px]:grid-cols-1 gap-x-6 gap-y-3.5 items-end p-5 max-[700px]:p-3.5 max-tab:gap-y-2.5 mb-3.5 max-tab:mb-2.5 border border-line rounded-3xl bg-[linear-gradient(135deg,color-mix(in_srgb,var(--tone)_34%,var(--surface)),var(--surface)_70%)] shadow-[0_4px_16px_rgb(0_0_0/.08)] [&_h1]:m-0 [&_h1]:text-[.85rem] [&_h1]:tracking-[.14em] [&_h1]:uppercase [&_h1]:opacity-75">
        <div>
          <h1 className={PAGE_TITLE}>Seasonal</h1>
          <p className="mt-0.5 max-tab:mt-0 mb-0 text-[clamp(1.6rem,6vw,3rem)] font-extrabold leading-[1.1] flex flex-wrap items-center gap-3 [&_.pill]:text-[.75rem]">{words(at.season)} {at.year}{!away && <span className="pill">On now</span>}</p>
          {phone && result.status === 'ok' && <p className="m-0 mt-1 text-[.82rem] text-muted">{stats.filter(([label, n]) => n || label === 'shows').map(([label, n]) => `${n}${label === 'shows' && result.more ? '+' : ''} ${label}`).join(' · ')}</p>}
        </div>
        {!phone && result.status === 'ok' && (
          <dl className="flex flex-wrap gap-2 m-0 [&>div]:flex [&>div]:flex-col [&>div]:min-w-[92px] [&>div]:px-3.5 [&>div]:py-2 [&>div]:rounded-[14px] [&>div]:bg-surface [&>div]:border [&>div]:border-line [&_dd]:m-0 [&_dd]:text-[1.35rem] [&_dd]:font-extrabold [&_dt]:text-[.72rem] [&_dt]:text-muted">{stats.map(([label, n]) => <div key={label}><dd>{n}{label === 'shows' && result.more ? '+' : ''}</dd><dt>{label}</dt></div>)}</dl>
        )}
        <div className="row col-span-full m-0 max-tab:flex-nowrap max-tab:[&_select]:flex-1 max-tab:[&_select]:min-w-0 max-tab:[&_select]:pl-3 max-tab:[&_select]:pr-1.5">
          <button className={phone ? ICON_BUTTON : ''} aria-label={phone ? 'Previous season' : undefined} onClick={() => go(shiftSeason(at, -1))}><Icon name="left" />{!phone && ' Previous'}</button>
          <select value={at.season} onChange={(e) => go({ ...at, season: e.target.value })} aria-label="Season">{SEASONS.map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
          <select value={at.year} onChange={(e) => go({ ...at, year: Number(e.target.value) })} aria-label="Year">
            {Array.from({ length: Math.max(now.year + 2, at.year) - Math.min(1960, at.year) + 1 }, (_, i) => Math.max(now.year + 2, at.year) - i).map((y) => <option key={y}>{y}</option>)}
          </select>
          <button className={phone ? ICON_BUTTON : ''} aria-label={phone ? 'Next season' : undefined} onClick={() => go(shiftSeason(at, 1))}>{!phone && 'Next '}<Icon name="right" /></button>
          {!phone && <button onClick={() => go(now)}>Current season</button>}
          {!phone && <button onClick={() => setRefresh((r) => r + 1)}>Refresh</button>}
        </div>
        {phone && away && <button onClick={() => go(now)}>Back to the current season</button>}
      </header>

      <div className={`row ${TAB_ROW} max-tab:[&_.segmented_button]:px-2.5 max-tab:[&_.segmented_button]:text-[.85rem]`}>
        <span className="segmented" role="group" aria-label="View">
          <button aria-pressed={tab === 'season'} onClick={() => setTab('season')}>Season</button>
          <button aria-pressed={tab === 'watch'} onClick={() => setTab('watch')}>Watch later ({watchlist.length})</button>
        </span>
        {tab === 'season' && (
          <span className="segmented" role="group" aria-label="Layout">
            {Object.entries(VIEWS).map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); pref.set('season-view', v); }}>{t}</button>)}
          </span>
        )}
        {tab === 'season' && !phone && finder}
      </div>

      {tab === 'watch' ? (
        <>
          {!watchlist.length && <p className="panel">Nothing saved for later yet.</p>}
          <ul className="shows">{watchlist.map((w) => <ShowCard key={w.id} {...props({ ...w, genres: [] })} inList={!!list.items[w.id]} watched />)}</ul>
        </>
      ) : (
        <>
          {phone && <div className="row flex-nowrap [&>button]:flex-none [&>button]:whitespace-nowrap">{finder}</div>}
          {(showFilters || (narrowed && !phone)) && <Options title="Sort and filter" done={`Show ${shown.length} shows`} onClose={() => setShowFilters(false)} className="filter-panel">
            {phone && sorter}
            {select('airing', 'Status', AIRING)}
            {select('format', 'Format', options(all.map((s) => s.format)).map((f) => [f, words(f)]))}
            {select('genre', 'Genre', options(all.flatMap((s) => s.genres)).map((g) => [g, g]))}
            {select('studio', 'Studio', options(all.map((s) => s.studio)).map((s) => [s, s]))}
            <label className="check"><input type="checkbox" checked={fresh} onChange={(e) => { setFresh(e.target.checked); setOnlyMine(false); }} /> New to me</label>
            <label className="check"><input type="checkbox" checked={onlyMine} onChange={(e) => { setOnlyMine(e.target.checked); setFresh(false); }} /> Only my shows</label>
            {filtered && <button className="link" onClick={() => { setFilters(NONE); setQuery(''); setFresh(false); setOnlyMine(false); }}>Clear filters</button>}
            {phone && <button className="col-span-full" onClick={() => { setShowFilters(false); setRefresh((r) => r + 1); }}><Icon name="refresh" /> Reload this season</button>}
          </Options>}
          {result.status === 'loading' && <p role="status">Loading the season…</p>}
          {result.status === 'error' && <p role="alert" className="warning">{result.error} <button onClick={() => setRefresh((r) => r + 1)}>Try again</button></p>}
          {result.status === 'ok' && !shown.length && <p className="panel">No shows match.</p>}

          {view !== 'schedule' && !filtered && continuing.length > 0 && (
            <section className={SHELF} aria-label="Continuing your shows">
              <h2>Continuing your shows</h2>
              <ul className={SHELF_GRID}>{continuing.map((s) => <Poster key={s.id} {...props(s)} />)}</ul>
            </section>
          )}
          {view !== 'schedule' && !filtered && continuing.length > 0 && <h2>Everything this season</h2>}

          {view === 'posters' && <ul className={REC_GRID}>{shown.map((s) => <Poster key={s.id} {...props(s)} />)}</ul>}
          {view === 'details' && (
            <ul className="shows">
              {shown.map((s) => (
                <ShowCard key={s.id} {...props(s)} inList={!!list.items[s.id]} watched={!!ws.watchlist[s.id]}
                  extra={s.trailer && <a className="button" href={`https://www.youtube.com/watch?v=${s.trailer}`} target="_blank" rel="noreferrer">Trailer</a>}>
                  {(s.sequelTo || nextLine(s)) && <p className={REC_WHY}>{[s.sequelTo && `Continues ${s.sequelTo}`, nextLine(s)].filter(Boolean).join(' · ')}</p>}
                </ShowCard>
              ))}
            </ul>
          )}
          {view === 'schedule' && result.status === 'ok' && shown.length > 0 && !days.length && <p className="panel">No upcoming episodes here. The schedule covers shows that are still airing or about to start.</p>}
          {days.map((day) => (
            <section key={day.key}>
              <h2>{day.label} <span className="muted">{day.shows.length}</span></h2>
              <ul className="list-none mt-0 mb-[18px] p-0 grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2.5">
                {day.shows.map((s) => (
                  <li key={s.id} className={`flex gap-3 m-0 p-2.5 min-w-0 border border-line rounded-2xl ${has(s) || s.sequelTo ? 'bg-[color-mix(in_srgb,var(--tone)_18%,var(--surface))]' : 'bg-surface'}`}>
                    <button className="flex-none w-[72px] h-[102px] min-h-0 p-0 border-0 rounded-[10px] overflow-hidden [&_img]:size-full [&_img]:object-cover [&_.nocover]:size-full" onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`}><Cover item={s} /></button>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1 text-[.85rem] [&_time]:font-extrabold [&_time]:text-[1rem] [&_strong]:line-clamp-2">
                      <time dateTime={new Date(s.next.at).toISOString()}>{day.key === 7 ? `${new Date(s.next.at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ` : ''}{clock(s.next.at)}</time>
                      <strong title={s.title}>{s.title}</strong>
                      <span className="muted">Ep {s.next.episode} · {until(s.next.at)}</span>
                      <div className="flex flex-wrap gap-1.5 mt-auto pt-1 [&>*]:min-h-[30px] [&>*]:text-[.75rem] [&>*]:px-2.5 [&>*]:py-0.5"><Actions {...props(s)} /></div>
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
