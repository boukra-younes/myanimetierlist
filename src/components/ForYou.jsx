import { useEffect, useMemo, useRef, useState } from 'react';
import { getDiscover, getSeedLinks, toItem } from '../lib/anilist.js';
import { pickSeeds, recommend } from '../lib/recommend.js';
import { KINDS, LENGTHS, MOODS, NO_PICK_FILTERS, filterPicks, kind, matchLabel, shelves, taste } from '../lib/shelves.js';
import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import SeenIt from './SeenIt.jsx';
import Icon from './Icon.jsx';
import Options from './Options.jsx';
import TabRow from './TabRow.jsx';
import { usePhone } from '../lib/usePhone.js';
import { MATCH, PAGE_TITLE, REC, REC_ACTIONS, REC_BODY, REC_COVER, REC_GRID, REC_META, REC_TITLE, REC_TOOLS, REC_WHY, SHELF, SHELF_HEAD, SHELF_ROW, STORY, STORY_TONE } from '../lib/ui.js';
import { useKept } from '../lib/useKept.js';

const facts = (s) => [s.year, words(s.format), s.episodes && `${s.episodes} eps`, s.anilistScore && `${s.anilistScore}% score`].filter(Boolean);

function Actions({ show, saved, onLater, onAdd, onDetails, onHide, onSimilar }) {
  return (
    <div className="actions max-tab:w-full max-tab:grid max-tab:grid-cols-[1fr_1fr_44px] max-tab:[&>*]:w-full max-tab:[&>*]:min-w-0 max-tab:[&>*]:px-2 max-tab:[&>:nth-child(n+3)]:order-1 max-tab:[&>:nth-child(4)]:col-span-2 max-tab:[&>:nth-child(5)]:order-0!">
      <button className={saved ? '' : 'primary'} aria-pressed={saved} onClick={() => onLater(show)}>{saved ? <><Icon name="check" /> Saved</> : 'Watch later'}</button>
      <SeenIt onPick={(status) => onAdd(toItem(show), status)} />
      <button onClick={() => onDetails(show.id)}>Details</button>
      {onSimilar && <button onClick={() => onSimilar(show)}>More like this</button>}
      {onHide && <button onClick={() => onHide(show)} aria-label={`Not interested in ${show.title}`} title="Not interested"><Icon name="x" /></button>}
    </div>
  );
}

function Card({ pick, best, saved, onLater, onAdd, onDetails, onHide, onSimilar }) {
  const { show, why } = pick;
  return (
    <li className={REC}>
      <div className="relative">
        <button className={REC_COVER} onClick={() => onDetails(show.id)} aria-label={`Details of ${show.title}`}>
          <Cover item={show} />
          {best > 0 && <span className={MATCH}>{matchLabel(pick.score, best)}</span>}
          {show.story && <span className={`${STORY} ${STORY_TONE[show.story === 'side' ? 'side' : 'main']}`}>{KINDS[show.story]}</span>}
        </button>
        <span className={REC_TOOLS}>
          <button onClick={() => onSimilar(show)} aria-label={`More like ${show.title}`} title="More like this"><Icon name="similar" /></button>
          <button onClick={() => onHide(show)} aria-label={`Not interested in ${show.title}`} title="Not interested"><Icon name="x" /></button>
        </span>
      </div>
      <div className={REC_BODY}>
        <strong className={REC_TITLE} title={show.title}>{show.title}</strong>
        <span className={REC_META}>{facts(show).join(' · ')}</span>
        {why[0] && <span className={REC_WHY} title={why.join('\n')}>{why[0]}</span>}
        <div className={REC_ACTIONS}>
          <button className={saved ? '' : 'primary'} aria-pressed={saved} onClick={() => onLater(show)}>{saved ? <><Icon name="check" /> Saved</> : 'Watch later'}</button>
          <SeenIt onPick={(status) => onAdd(toItem(show), status)} />
        </div>
      </div>
    </li>
  );
}

function Shelf({ title, about, className = "", children }) {
  const row = useRef(null);
  const scroll = (by) => row.current.scrollBy({ left: by * row.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className={`${SHELF} ${className}`} aria-label={title}>
      <div className={SHELF_HEAD}>
        <div><h2>{title}</h2>{about && <p className="muted">{about}</p>}</div>
        <button onClick={() => scroll(-1)} aria-label={`Scroll ${title} back`}><Icon name="chevronLeft" /></button>
        <button onClick={() => scroll(1)} aria-label={`Scroll ${title} forward`}><Icon name="chevronRight" /></button>
      </div>
      <ul ref={row} className={SHELF_ROW}>{children}</ul>
    </section>
  );
}

export default function ForYou({ ws, list, malIds, dispatch, onAdd, onLater, onDetails }) {
  const seeds = useMemo(() => pickSeeds(list), [list]);
  // Adding a show must not reload everything, so seeds are frozen until the tab is reopened or refreshed.
  const [frozen, setFrozen] = useState(() => seeds);
  const [result, setResult] = useState({ status: 'loading', links: [], extra: [] });
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(() => new Set());
  const [filters, setFilters] = useKept('foryou-filters', NO_PICK_FILTERS);
  const [spot, setSpot] = useState(0);
  const phone = usePhone();
  const [sheet, setSheet] = useState(false); // phones: the filters
  const [similar, setSimilar] = useState(null);

  useEffect(() => {
    if (!frozen.length) return undefined;
    let live = true;
    setResult((r) => ({ ...r, status: 'loading' }));
    getSeedLinks(frozen.map((s) => s.id)).then(async (links) => {
      if (!live) return;
      setResult({ status: 'ok', links, extra: [] });
      // Popular shows of the favourite genres widen the pool; the page is already usable without them.
      for (const { name } of taste(links, frozen, 'genres', 2)) {
        const found = await getDiscover({ genre: name, year: '', format: '' }, 1).catch(() => null);
        if (!live || !found) return;
        setResult((r) => ({ ...r, extra: [...r.extra, ...found.shows] }));
      }
    }, (e) => live && setResult({ status: 'error', error: e.message, links: [], extra: [] }));
    return () => { live = false; };
  }, [frozen, attempt]);

  const inLists = Object.values(ws.lists).flatMap((l) => Object.keys(l.items));
  // Anything already listed, saved, dismissed or on MyAnimeList is not news.
  const excluded = new Set([...inLists, ...malIds, ...Object.keys(ws.watchlist), ...Object.keys(ws.dismissed), ...hidden]);
  // Watched as a season or as a movie: the other version is not news.
  const watched = new Set([...inLists, ...malIds]);
  const seenOtherVersion = (show) => show.versionOf?.some((id) => watched.has(id));
  const picks = result.status === 'ok' || result.links.length ? recommend(frozen, result.links, excluded, 200, result.extra).filter((p) => !seenOtherVersion(p.show)) : [];
  const best = picks[0]?.score ?? 0;
  const extras = Object.entries(filters).filter(([k, v]) => v && k !== 'mood').length; // filters besides the mood
  const filtering = Object.values(filters).some(Boolean);
  // Side material comes last, and is never the spotlight unless asked for.
  const shown = (filtering ? filterPicks(picks, filters) : picks).toSorted((a, b) => (kind(a.show) === 'side') - (kind(b.show) === 'side'));
  const spotlight = filters.kind ? shown : shown.filter((p) => kind(p.show) !== 'side');
  const genres = taste(result.links, frozen, 'genres');
  const themes = taste(result.links, frozen, 'themes');
  const studios = taste(result.links, frozen, 'studio', 4);
  const hero = spotlight.length ? spotlight[spot % spotlight.length] : null;
  const rows = filtering ? [] : shelves(picks.filter((p) => p !== hero), frozen, genres.map((g) => g.name));
  const saved = Object.values(ws.watchlist).sort((a, b) => b.at - a.at);
  const dismissed = Object.keys(ws.dismissed);
  const allGenres = [...new Set(picks.flatMap((p) => p.show.genres))].sort();

  async function moreLike(show) {
    setSimilar({ show, status: 'loading', found: [] });
    setTimeout(() => document.querySelector('.foryou .similar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    try {
      const [link] = await getSeedLinks([show.id]);
      const found = [...(link?.relations.map((r) => r.show) ?? []), ...(link?.liked ?? [])];
      setSimilar({ show, status: 'ok', found: [...new Map(found.map((s) => [s.id, s])).values()] });
    } catch (e) { setSimilar({ show, status: 'error', error: e.message, found: [] }); }
  }

  const actions = {
    onLater, onAdd, onDetails, onSimilar: moreLike,
    onHide: (show) => dispatch({ type: 'dismiss', id: show.id, show }),
  };
  const card = (pick) => <Card key={pick.show.id} pick={pick} best={best} saved={!!ws.watchlist[pick.show.id]} {...actions} />;
  const select = (key, label, options) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => { setFilters((f) => ({ ...f, [key]: e.target.value })); setSpot(0); }}>
      <option value="">{label}: any</option>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );

  const choices = (
    <>
      {select('kind', 'Type', Object.entries(KINDS))}
      {select('length', 'Length', Object.entries(LENGTHS))}
      {select('genre', 'Genre', allGenres.map((g) => [g, g]))}
      {select('score', 'AniList score', [70, 75, 80, 85].map((n) => [String(n), `${n}%+`]))}
      {select('era', 'Era', [['2020', '2020s'], ['2010', '2010s'], ['2000', '2000s'], ['older', 'Before 2000']])}
      <label className="check"><input type="checkbox" checked={filters.fresh} onChange={(e) => { setFilters((f) => ({ ...f, fresh: e.target.checked })); setSpot(0); }} /> Only new stories (no sequels)</label>
      {filtering && <button className="link" onClick={() => { setFilters(NO_PICK_FILTERS); setSpot(0); }}>Clear filters</button>}
    </>
  );

  return (
    <div className="foryou">
      <div className="flex flex-wrap gap-2 items-center [&>div]:mr-auto [&_h1]:mb-1 max-tab:flex-nowrap max-tab:[&>button]:flex-auto max-tab:[&>button]:min-w-0 max-tab:[&>button]:px-1.5 max-tab:[&>button]:text-[.85rem] max-tab:[&>button]:whitespace-nowrap">
        <div className={PAGE_TITLE}>
          <h1>For you</h1>
          <p className="muted">Built from your tiers, scores and finished shows in “{list.title}”. Every pick says why.</p>
        </div>
        <button disabled={!shown.length} onClick={() => setSpot(Math.floor(Math.random() * Math.min(spotlight.length, 40)))}><Icon name="foryou" /> Surprise me</button>
        <button disabled={result.status === 'loading'} onClick={() => { setFrozen(seeds); setHidden(new Set()); setSpot(0); setSimilar(null); setAttempt((a) => a + 1); }}><Icon name="refresh" /> Refresh</button>
        {phone && picks.length > 0 && <button aria-haspopup="dialog" onClick={() => setSheet(true)}><Icon name="filters" /> Filters{extras ? ` (${extras})` : ''}</button>}
      </div>

      {!frozen.length && <p className="panel">Rank or score some shows you like, then press Refresh.</p>}
      {frozen.length > 0 && result.status === 'loading' && !picks.length && <p role="status" className="panel">Finding recommendations…</p>}
      {result.status === 'error' && <p role="alert" className="warning">{result.error} <button onClick={() => setAttempt((a) => a + 1)}>Try again</button></p>}

      {hero && (
        <article className="relative overflow-hidden isolate flex gap-6 p-7 mt-3 mb-[18px] rounded-[28px] border border-line bg-[linear-gradient(120deg,color-mix(in_srgb,var(--accent)_22%,var(--surface)),var(--surface)_70%)] shadow-card max-tab:grid max-tab:grid-cols-[112px_minmax(0,1fr)] max-tab:grid-rows-[auto_auto_1fr] max-tab:gap-x-3.5 max-tab:gap-y-2 max-tab:p-3.5 max-tab:rounded-3xl [&_h2]:text-[clamp(1.3rem,3vw,2.3rem)] max-tab:[&_h2]:line-clamp-3 [&_h2]:m-0 [&_p]:m-0 [&_p]:max-w-[70ch]" aria-label="Spotlight">
          {hero.show.banner && <img className="absolute inset-0 size-full object-cover -z-1 opacity-28 [mask-image:linear-gradient(90deg,transparent,#000_60%)]" src={hero.show.banner} alt="" decoding="async" />}
          <div className="flex-none w-[210px] max-tab:w-full max-tab:row-span-3 max-tab:self-start max-tab:rounded-xl aspect-[225/320] rounded-[18px] overflow-hidden shadow-card [&_img]:size-full [&_img]:object-cover [&_img]:block [&_.nocover]:h-full"><Cover item={hero.show} /></div>
          {/* On phones the match, title and facts sit beside the cover, and the rest runs under both. */}
          <div className="flex-1 min-w-0 flex flex-col gap-2 items-start max-tab:contents max-tab:[&>:nth-child(-n+3)]:col-start-2 max-tab:[&>:nth-child(-n+3)]:justify-self-start max-tab:[&>:nth-child(n+4)]:col-span-full max-tab:[&_.badges]:content-start max-tab:[&_.badges]:self-start max-tab:[&_.clamp]:line-clamp-3 max-tab:[&_ul]:text-[.82rem]">
            <span className={MATCH}>{matchLabel(hero.score, best)}{hero.show.story && ` · ${KINDS[hero.show.story]}`}</span>
            <h2>{hero.show.title}</h2>
            <p className="badges">{[...facts(hero.show), ...hero.show.genres.slice(0, 3)].map((b) => <span key={b} className="tag">{b}</span>)}</p>
            {hero.show.synopsis && <p className="clamp">{hero.show.synopsis}</p>}
            <ul className="m-0 pl-[18px] text-muted text-[.9rem]">{hero.why.map((w) => <li key={w}>{w}</li>)}</ul>
            <Actions show={hero.show} saved={false} {...actions} />
            <div className="actions max-tab:w-full max-tab:flex-nowrap max-tab:[&>*]:flex-1 max-tab:[&>*]:px-2 max-tab:[&>*]:whitespace-nowrap max-tab:[&>*]:text-center max-tab:[&>*]:text-[.85rem]">
              <button onClick={() => setSpot((n) => n + 1)}>Show another <Icon name="right" /></button>
              <button onClick={() => setHidden((h) => new Set([...h, hero.show.id]))}>Hide for now</button>
              {hero.show.trailer && <a href={`https://www.youtube.com/watch?v=${hero.show.trailer}`} target="_blank" rel="noreferrer"><Icon name="play" /> Trailer</a>}
            </div>
          </div>
        </article>
      )}

      {picks.length > 0 && (
        <>
          <TabRow label="Mood" value={filters.mood} className="row [&_button]:text-[.85rem]">
            <span className="muted">I’m in the mood for</span>
            {Object.entries(MOODS).map(([k, [label]]) => (
              <button key={k} aria-pressed={filters.mood === k} className={filters.mood === k ? 'primary' : ''} onClick={() => { setFilters((f) => ({ ...f, mood: f.mood === k ? '' : k })); setSpot(0); }}>{label}</button>
            ))}
          </TabRow>
          {!phone && <div className="row">{choices}</div>}
          {phone && sheet && <Options done={`Show ${shown.length} picks`} onClose={() => setSheet(false)}>{choices}</Options>}
        </>
      )}

      {similar && (
        <Shelf className="similar" title={`More like ${similar.show.title}`} about={similar.status === 'loading' ? 'Looking…' : similar.error ?? `${similar.found.length} related or also liked.`}>
          {similar.found.filter((s) => !excluded.has(s.id) && !seenOtherVersion(s)).map((show) => card({ show, why: [], likedBy: [], score: 0 }))}
          <li className={`${REC} justify-center`}><button onClick={() => setSimilar(null)}>Close</button></li>
        </Shelf>
      )}

      {filtering && (
        <section aria-label="Matches">
          <h2>{shown.length} match your mood</h2>
          {!shown.length && <p className="panel">Nothing fits all of these. Try clearing one.</p>}
          <ul className={REC_GRID}>{shown.slice(0, 60).map(card)}</ul>
        </section>
      )}
      {rows.map((r) => <Shelf key={r.key} title={r.title} about={r.about}>{r.items.map(card)}</Shelf>)}
      {result.status === 'ok' && frozen.length > 0 && !picks.length && <p className="panel">Nothing new to suggest right now.</p>}

      {saved.length > 0 && (
        <Shelf title={`Saved for later (${saved.length})`} about="Your watch-later shelf. It never touches your tier list until you say you’ve seen it.">
          {saved.map((w) => {
            const show = { ...w, genres: [] };
            return (
              <li key={w.id} className={REC}>
                <button className={REC_COVER} onClick={() => onDetails(w.id)} aria-label={`Details of ${w.title}`}><Cover item={show} /></button>
                <div className={REC_BODY}>
                  <strong className={REC_TITLE} title={w.title}>{w.title}</strong>
                  <span className={REC_META}>{[w.year, words(w.format)].filter(Boolean).join(' · ')}</span>
                  <div className={REC_ACTIONS}>
                    <SeenIt onPick={(status) => onAdd({ id: w.id, title: w.title, img: w.img, format: w.format, year: w.year }, status)} />
                    <button onClick={() => onLater(show)}>Remove</button>
                  </div>
                </div>
              </li>
            );
          })}
        </Shelf>
      )}

      {genres.length > 0 && (
        <section className="panel [&_li]:grid [&_li]:grid-cols-[110px_minmax(0,1fr)] [&_li]:gap-2 [&_li]:items-center [&_li]:text-[.85rem] [&_li_i]:block [&_li_i]:h-2 [&_li_i]:rounded-full [&_li_i]:bg-accent" aria-label="Your taste">
          <h2>Your taste</h2>
          <div className="tool-grid">
            {[['Genres', genres], ['Themes', themes], ['Studios', studios]].filter(([, rowsOf]) => rowsOf.length).map(([title, entries]) => (
              <div key={title}>
                <h3>{title}</h3>
                <ul className="plain">{entries.map((e) => <li key={e.name}><span>{e.name}</span><i style={{ width: `${Math.max(8, e.share * 100)}%` }} /></li>)}</ul>
              </div>
            ))}
          </div>
          <p className="muted">Based on: {frozen.slice(0, 6).map((s) => s.title).join(', ')}{frozen.length > 6 && ` and ${frozen.length - 6} more`}.</p>
        </section>
      )}
      {dismissed.length > 0 && (
        <div className="row">
          <span className="muted">{dismissed.length} marked “Not interested”.</span>
          <button onClick={() => dismissed.forEach((id) => dispatch({ type: 'dismiss', id, remove: true }))}>Restore all</button>
        </div>
      )}
    </div>
  );
}
