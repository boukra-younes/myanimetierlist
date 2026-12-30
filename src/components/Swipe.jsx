import { useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Covered } from '../lib/covered.js';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getDetails, getDiscover, getFollows, getMalFacts, getSeason, getSeedLinks, toItem } from '../lib/anilist.js';
import { prepareFamily } from '../lib/family.js';
import { loadMal } from '../lib/ranking.js';
import { pickSeeds, recommend } from '../lib/recommend.js';
import { currentSeason, genreTaste, tasteMatch } from '../lib/season.js';
import { KINDS, taste as likes } from '../lib/shelves.js';
import { pref } from '../lib/storage.js';
import { AnimatePresence, motion, useIsPresent, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { buildDeck, direction } from '../lib/swipeDeck.js';
import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import Icon from './Icon.jsx';
import Options from './Options.jsx';
import TabRow from './TabRow.jsx';
import { ICON_BUTTON } from '../lib/ui.js';
import { usePhone } from '../lib/usePhone.js';
import { useSites } from '../lib/sites.js';

const DECKS = { foryou: ['foryou', 'For you'], popular: ['fire', 'Popular'], season: ['seasonal', 'This season'], top: ['trophy', 'Top rated'], movies: ['film', 'Movies'] };
const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
const FORMATS = ['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA'];
const SEEN = ['completed', 'watching', 'on_hold', 'dropped'];
const PAGES = 8; // pages fetched by itself before asking whether to keep looking
const readSkipped = () => { try { return JSON.parse(pref.get('skipped')) ?? {}; } catch { return {}; } };
let session = { list: '', history: [] }; // survives leaving the page

/** One page of a deck: { shows, more, cursor }. */
async function loadDeck(deck, { genre, year, format }, cursor, { list, seeds }) {
  if (deck === 'foryou') {
    // Cards from the favourites come first; popular shows of the favourite genres join when those run low.
    const links = await getSeedLinks(seeds.map((s) => s.id), true);
    const extra = [];
    for (const { name } of cursor ? likes(links, seeds, 'genres', 2) : []) {
      const found = await getDiscover({ genre: name, year: '', format: '' }, 1, true).catch(() => null);
      if (found) extra.push(...found.shows);
    }
    const shows = recommend(seeds, links, new Set(Object.keys(list.items)), 300, extra).map((p) => ({ ...p.show, why: p.why[0] }));
    return { shows, more: !cursor, cursor: cursor + 1 };
  }
  if (deck === 'top') {
    const page = await loadMal({ ranking: 'all' }, cursor);
    // MyAnimeList rankings do not say what follows what, so AniList is asked.
    const follows = await getFollows(page.shows.map((s) => s.id)).catch(() => ({}));
    return { shows: page.shows.map((s) => ({ ...s, follows: follows[s.id] })), more: page.next != null, cursor: page.next };
  }
  const page = cursor + 1;
  const data = deck === 'season'
    ? await getSeason(currentSeason().season, currentSeason().year, page, false, true)
    : await getDiscover({ genre, year, format: deck === 'movies' ? 'MOVIE' : format }, page, true);
  return { shows: data.shows, more: data.more, cursor: page };
}

export default function Swipe({ ws, list, malIds, act, synced, onAdd, onLater, onDetails, notify }) {
  const sites = useSites();
  const covered = useContext(Covered);
  const [seeds] = useState(() => pickSeeds(list));
  const [source, setSource] = useState(() => {
    const saved = pref.get('swipe-deck');
    if (DECKS[saved] && (saved !== 'foryou' || seeds.length)) return saved;
    return seeds.length ? 'foryou' : 'popular';
  });
  const [filters, setFilters] = useState({ genre: '', year: '', format: '', min: '' });
  const [include, setInclude] = useState(false);
  const [later, setLater] = useState(false);
  const [ask, setAsk] = useState(() => pref.get('swipe-ask') !== 'no');
  const phone = usePhone();
  const [panel, setPanel] = useState(false);
  const [view, setView] = useState('deck');
  const [full, setFull] = useState(false);
  const [stored, setStored] = useState({ key: '' });
  const [skipped, setSkipped] = useState(readSkipped);
  const [history, setHistory] = useState(() => (session.list === list.id ? session.history : []));
  const [facts, setFacts] = useState({});
  const [exit, setExit] = useState('skip');
  const [rating, setRating] = useState(false);
  const [status, setStatus] = useState('completed');
  const [extra, setExtra] = useState({});
  session = { list: list.id, history };

  const { genre, year, format } = filters;
  const min = Number(filters.min) || 0;
  const key = `${source}|${source === 'popular' || source === 'movies' ? `${genre}|${year}|${format}` : ''}`;
  const feed = stored.key === key ? stored : { key, shows: [], cursor: 0, pages: 0, limit: PAGES, more: true, status: 'idle' };

  const listed = new Set(Object.values(ws.lists).flatMap((l) => Object.keys(l.items)));
  const watched = new Set([...listed, ...malIds].filter((id) => !ws.watchlist[id]));
  const collection = new Set([...listed, ...malIds, ...Object.keys(ws.watchlist)]);
  const gone = new Set([...history.map((h) => h.show.id), ...Object.keys(skipped), ...Object.keys(ws.dismissed)]);
  const means = Object.fromEntries([...feed.shows.filter((s) => s.mean).map((s) => [s.id, s.mean]), ...Object.entries(facts).filter(([, f]) => !f.error).map(([id, f]) => [id, f.mean])]);
  const deck = buildDeck(feed.shows, { gone, collection, watched, include, later, genre, year, format: source === 'movies' ? '' : format, min, means });
  const top = deck[0];
  // With a minimum score, each card is checked before it is shown.
  const current = !min || means[top?.id] >= min ? top : null;
  const factsError = min > 0 && top && facts[top.id]?.error;

  const wantMore = deck.length < 4 && feed.more && feed.status === 'idle' && feed.pages < feed.limit;
  useEffect(() => {
    if (!wantMore) return;
    setStored({ ...feed, status: 'loading' });
    loadDeck(source, filters, feed.cursor, { list, seeds }).then(
      (data) => setStored((f) => (f.key !== key ? f : {
        ...f, shows: [...f.shows, ...data.shows.filter((s) => !f.shows.some((o) => o.id === s.id))],
        cursor: data.cursor, pages: f.pages + 1, more: data.more, status: 'idle',
      })),
      (error) => setStored((f) => (f.key !== key ? f : { ...f, status: 'error', error: error.message })),
    );
  }, [wantMore, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!top || top.mean || facts[top.id]) return;
    getMalFacts(top.id).then(
      (f) => setFacts((all) => ({ ...all, [top.id]: { mean: f.mean ?? 0 } })),
      (error) => setFacts((all) => ({ ...all, [top.id]: { error: error.message } })),
    );
  }, [top?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Some decks come without a story. It is fetched once a card has been looked at for a moment, not for every swipe.
  useEffect(() => {
    if (!current || current.synopsis || extra[current.id]) return undefined;
    const timer = setTimeout(() => getDetails(current.id).then((d) => setExtra((e) => ({ ...e, [d.id]: d })), () => setExtra((e) => ({ ...e, [current.id]: {} }))), 700);
    return () => clearTimeout(timer);
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The rest of a story is fetched while its card is looked at, so the question after a swipe opens at once.
  useEffect(() => {
    if (!current || !ask) return undefined;
    const timer = setTimeout(() => prepareFamily(current.id), 250);
    return () => clearTimeout(timer);
  }, [current?.id, ask]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSkipped = (next) => { setSkipped(next); pref.set('skipped', JSON.stringify(next)); };
  const reset = () => setRating(false);
  const change = (name, value) => { setFilters((f) => ({ ...f, [name]: value })); reset(); };
  const choose = (next) => { setSource(next); pref.set('swipe-deck', next); setView('deck'); reset(); };
  const tiers = list.tiers.filter((t) => !t.locked);
  const offer = ask && 'quiet';

  function swipe(kind, tier) {
    const show = current;
    if (!show) return;
    let added = false;
    if (kind === 'add' && !ws.watchlist[show.id] && !list.items[show.id]) { onLater(show, offer); added = true; }
    if (kind === 'skip') saveSkipped({ ...skipped, [show.id]: { id: show.id, title: show.title, img: show.img } });
    if (kind === 'seen') {
      added = !list.items[show.id];
      if (added) onAdd(toItem(show), status, 'quiet'); // the next card is not covered unless there is something to ask
      if (tier) {
        act({ type: 'move', ids: [show.id], to: tier.id });
        notify(`Ranked “${show.title}” in ${tier.name}`);
      }
    }
    setHistory((h) => [...h, { show, kind, added, tier: tier?.name, color: tier?.color }]);
    setExit(kind);
    pref.set('swiped', '1');
    reset();
  }

  function undo() {
    const last = history.at(-1);
    if (!last) return;
    const { id, title } = last.show;
    if (last.kind === 'add' && last.added && ws.watchlist[id]) onLater(last.show, offer);
    if (last.kind === 'skip') { const next = { ...skipped }; delete next[id]; saveSkipped(next); }
    if (last.kind === 'seen' && last.added && list.items[id]) {
      act({ type: 'remove', ids: [id] });
      notify(synced ? `Removed “${title}” from your tier list. Your ${sites} keeps its entry.` : `Removed “${title}” from your tier list`);
    }
    setHistory((h) => h.slice(0, -1));
    reset();
  }

  useLayoutEffect(() => { // in place as soon as a card is drawn, so no key press is lost
    const onKey = (e) => {
      if (covered || view !== 'deck' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.dlg') || e.target.closest?.('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      if (k === 'enter' && e.target.closest?.('button, a')) return;
      let run;
      if (rating) {
        if (k === 'escape') run = () => setRating(false);
        else if (k === '0') run = () => swipe('seen');
        else if (tiers[Number(k) - 1]) run = () => swipe('seen', tiers[Number(k) - 1]);
      } else {
        run = {
          arrowleft: () => swipe('skip'), arrowright: () => swipe('add'), arrowup: () => current && setRating(true),
          enter: () => current && onDetails(current.id), z: undo, backspace: undo, escape: full ? () => setFull(false) : undefined,
        }[k];
      }
      if (run) { e.preventDefault(); run(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    if (!full || covered) return undefined;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [full, covered]);

  const release = (x, y) => {
    const to = direction(x, y);
    if (to === 'seen') setRating(true);
    else if (to) swipe(to);
  };

  const myTaste = useMemo(() => genreTaste(Object.values(list.items)), [list]);
  const story = current && (current.synopsis ?? extra[current.id]?.synopsis);
  const trailer = current && (current.trailer ?? extra[current.id]?.trailer);
  const match = current && tasteMatch(myTaste, current.genres);
  const mean = current && means[current.id];
  const why = current && (current.follows?.some((id) => watched.has(id)) ? 'Continues something you watched'
    : current.why ?? (source === 'top' && current.position ? `#${current.position} on MyAnimeList` : source === 'season' ? 'Out this season' : null));
  const count = (kind) => history.filter((h) => h.kind === kind).length;
  const picks = history.filter((h) => h.kind !== 'skip').reverse();
  const tally = new Map();
  for (const p of picks) for (const g of p.show.genres) tally.set(g, (tally.get(g) ?? 0) + 1);
  const mood = [...tally].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  const skippedList = Object.values(skipped);
  const active = Object.values(filters).filter(Boolean).length + include + later;

  const select = (name, label, options) => (
    <select aria-label={label} value={filters[name]} onChange={(e) => change(name, e.target.value)}>
      <option value="">{label}: any</option>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );

  return (
    <section className={`sw ${full ? 'full fixed inset-0 z-9 p-3 overflow-y-auto bg-bg' : ''}`} aria-label="Swipe">
      <div className="flex flex-wrap justify-between items-center gap-2 mt-2.5 mb-4 max-tab:flex-nowrap max-tab:mt-0 max-tab:mb-2 [&_button]:flex-none [&_button]:whitespace-nowrap">
        <TabRow label="Deck" value={view === 'deck' ? source : ''} className={`segmented ${BAR} max-tab:flex-1 max-tab:min-w-0 max-tab:mr-0! max-tab:w-auto!`}>
          {Object.entries(DECKS).filter(([k]) => k !== 'foryou' || seeds.length).map(([k, [icon, label]]) => (
            <button key={k} aria-pressed={source === k && view === 'deck'} onClick={() => choose(k)}><Icon name={icon} /> {label}</button>
          ))}
        </TabRow>
        {phone ? (
          <>
            <button className={`${ICON_BUTTON} ${active ? 'border-accent text-accent' : ''}`} aria-haspopup="dialog" aria-label={`Filters${active ? ` (${active})` : ''}`} onClick={() => setPanel(true)}><Icon name="filters" /></button>
            <button className={ICON_BUTTON} aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={() => setFull((f) => !f)}><Icon name={full ? 'shrink' : 'expand'} /></button>
          </>
        ) : (
          <div className={BAR}>
            <button aria-expanded={panel} onClick={() => setPanel((p) => !p)}>Filters{active ? ` (${active})` : ''}</button>
            <button aria-pressed={view === 'skipped'} onClick={() => setView((v) => (v === 'skipped' ? 'deck' : 'skipped'))}>Skipped ({skippedList.length})</button>
            <button aria-pressed={full} onClick={() => setFull((f) => !f)}><Icon name={full ? 'shrink' : 'expand'} /> {full ? 'Exit full screen' : 'Full screen'}</button>
          </div>
        )}
      </div>
      {panel && (
        <Options title="Swipe options" onClose={() => setPanel(false)}>
          {select('genre', 'Genre', GENRES.map((g) => [g, g]))}
          {select('year', 'Year', Array.from({ length: 60 }, (_, i) => new Date().getFullYear() + 1 - i).map((y) => [String(y), String(y)]))}
          {source !== 'movies' && select('format', 'Format', FORMATS.map((f) => [f, words(f)]))}
          {select('min', 'Min MAL score', [6, 7, 8].map((n) => [String(n), `${n}+`]))}
          <label className="check"><input type="checkbox" checked={later} onChange={(e) => { setLater(e.target.checked); reset(); }} /> Show later seasons</label>
          <label className="check"><input type="checkbox" checked={include} onChange={(e) => { setInclude(e.target.checked); reset(); }} /> Include my collection</label>
          <label className="check"><input type="checkbox" checked={ask} onChange={(e) => { setAsk(e.target.checked); pref.set('swipe-ask', e.target.checked ? 'yes' : 'no'); }} /> Ask about sequels when saving</label>
          {phone && <button className="col-span-full" onClick={() => { setPanel(false); setView((v) => (v === 'skipped' ? 'deck' : 'skipped')); }}>{view === 'skipped' ? 'Back to the deck' : `See skipped shows (${skippedList.length})`}</button>}
        </Options>
      )}

      {view === 'skipped' ? (
        <ul className="list-none p-0 m-0 grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2.5 [&_li]:flex [&_li]:items-center [&_li]:gap-2.5 [&_li]:m-0 [&_li>span:nth-child(2)]:flex-1 [&_li>span:nth-child(2)]:min-w-0">
          {!skippedList.length && <li>Nothing skipped.</li>}
          {skippedList.map((s) => (
            <li key={s.id} className="panel">
              <span className="thumb"><Cover item={s} /></span><span>{s.title}</span>
              <button onClick={() => { const next = { ...skipped }; delete next[s.id]; saveSkipped(next); setHistory((h) => h.filter((x) => x.show.id !== s.id)); }}>Bring back</button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className={`relative max-w-[780px] mx-auto ${full ? 'h-[clamp(380px,calc(100dvh-230px),640px)]' : 'h-[clamp(380px,calc(100dvh-390px),500px)] max-tab:h-[clamp(240px,calc(100dvh-394px-env(safe-area-inset-bottom)-env(safe-area-inset-top)),580px)]'}`}>
            {deck.slice(1, 3).map((s, i) => <div key={s.id} className={`absolute inset-0 border border-line rounded-3xl bg-surface origin-bottom ${i ? 'translate-y-[18px] scale-95 opacity-60' : 'translate-y-[9px] scale-[.975] z-1'}`} aria-hidden="true" />)}
            <AnimatePresence custom={exit} initial={false}>
            {current && (
              <Card key={current.id} show={current} still={rating} full={full} onRelease={release}>
                <div className="flex flex-col gap-2 min-w-0 min-h-0 p-6 overflow-hidden [&_p]:m-0 [&_h3]:text-[clamp(1.25rem,2.6vw,1.9rem)] [&_h3]:m-0 max-[700px]:px-3.5 max-[700px]:py-2.5 max-[700px]:gap-1 max-[700px]:[&_h3]:text-[1.1rem] max-[700px]:[&_h3]:line-clamp-2 max-[700px]:[&_h3]:flex-none">
                  {rating ? (
                    <div className="sw-rate flex flex-col gap-2.5 min-h-0 overflow-y-auto" role="group" aria-label="Where does it rank?">
                      <h3>{current.title}</h3>
                      <p className="muted">Seen it? Where does it rank?</p>
                      {!list.items[current.id] && (
                        <select aria-label="Watch status" value={status} onChange={(e) => setStatus(e.target.value)}>
                          {SEEN.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                        </select>
                      )}
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(62px,1fr))] gap-2 [&_button]:min-h-12 [&_button]:p-1 [&_button]:border-0 [&_button]:rounded-[14px] [&_button]:bg-(--tier) [&_button]:text-[#17171a] [&_button]:text-[1.15rem] [&_button]:font-extrabold [&_button]:overflow-hidden [&_button]:text-ellipsis">
                        {tiers.map((t) => <button key={t.id} style={{ '--tier': t.color }} onClick={() => swipe('seen', t)}>{t.name}</button>)}
                      </div>
                      <div className="row">
                        <button onClick={() => swipe('seen')}>Add without ranking</button>
                        <button onClick={() => setRating(false)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {why && <p className="text-accent font-semibold text-[.85rem]"><Icon name="foryou" /> {why}</p>}
                      <h3>{current.title}</h3>
                      <p className="flex flex-wrap items-center gap-3.5 text-[1.15rem]">
                        {(mean > 0 || current.anilistScore) && <strong><Icon name="star" /> {mean > 0 ? mean.toFixed(2) : `${current.anilistScore}%`}</strong>}
                        {match >= 50 && <strong className="text-[.8rem] px-3 py-0.5 rounded-full bg-accent/16 text-accent">{match}% your taste</strong>}
                      </p>
                      <p className="muted">{[current.year, words(current.format), current.episodes && `${current.episodes} eps`, current.studio, current.airing === 'RELEASING' && 'Airing', current.story && KINDS[current.story]].filter(Boolean).join(' · ')}</p>
                      <p className="flex flex-wrap gap-1.5 text-[.8rem] max-[700px]:hidden">{current.genres.slice(0, 4).map((g) => <span key={g} className="tag">{g}</span>)}</p>
                      <p className="sw-story flex-[1_1_0] min-h-0 overflow-y-auto whitespace-pre-line touch-pan-y max-[700px]:hidden">{story ?? (extra[current.id] ? 'No description available.' : 'Loading the story…')}</p>
                      <div className="flex flex-wrap justify-between gap-2 mt-auto [&_a]:font-bold [&_a]:no-underline max-[700px]:hidden">
                        <button className="link" onClick={() => onDetails(current.id)}>All details</button>
                        {trailer && <a href={`https://www.youtube.com/watch?v=${trailer}`} target="_blank" rel="noreferrer"><Icon name="play" /> Trailer</a>}
                      </div>
                    </>
                  )}
                </div>
              </Card>
            )}
            </AnimatePresence>
            {!current && (
              <div className={`${CARD} grid-cols-1 grid-rows-[minmax(0,1fr)] place-items-center p-6 text-center`}>
                {feed.status === 'error' ? (
                  <p role="alert">{feed.error} <button onClick={() => setStored({ ...feed, status: 'idle' })}>Try again</button></p>
                ) : factsError ? (
                  <p role="alert">The minimum score filter needs MyAnimeList data: {factsError} <button onClick={() => change('min', '')}>Remove filter</button></p>
                ) : top || feed.status === 'loading' || wantMore ? (
                  <p role="status">Shuffling the deck…</p>
                ) : feed.more ? (
                  <p role="status">Nothing new so far. <button onClick={() => setStored({ ...feed, limit: feed.limit + PAGES })}>Keep looking</button></p>
                ) : (
                  <p role="status">You reached the end of this deck. Pick another one above.</p>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5 max-w-[520px] mt-[30px] mx-auto mb-1.5 max-[700px]:mt-6 max-[700px]:gap-2 max-[400px]:gap-1.5 [&_button]:flex [&_button]:justify-center [&_button]:items-center [&_button]:gap-2 [&_button]:min-h-[50px] [&_button]:px-2 [&_button]:rounded-full [&_button]:font-bold [&_button]:whitespace-nowrap max-[700px]:[&_button]:min-h-[46px] max-[700px]:[&_button]:text-[.82rem] max-[400px]:[&_button]:gap-[5px] max-[400px]:[&_button]:px-1 max-[400px]:[&_button]:text-[.78rem]">
            <button className="[&_.ic]:text-danger" disabled={!current} onClick={() => swipe('skip')} aria-label="Skip"><Icon name="x" /><span>Skip</span></button>
            <button className="[&_.ic]:text-accent" disabled={!current} aria-pressed={rating} onClick={() => setRating((r) => !r)} aria-label="Seen it"><Icon name="check" /><span>Seen it</span></button>
            <button className="bg-brand border-transparent text-on-brand" disabled={!current} onClick={() => swipe('add')} aria-label="Watch later"><Icon name="heart" /><span>Watch later</span></button>
          </div>
          <div className="flex flex-wrap justify-center items-center gap-x-5 gap-y-1 text-[.82rem]">
            <button className="link" disabled={!history.length} onClick={undo} aria-label="Undo last swipe"><Icon name="undo" /> Undo</button>
            <span className="muted max-[700px]:hidden">Arrow keys: <Icon name="left" /> skip <Icon name="up" /> seen it <Icon name="right" /> later</span>
            <span className="muted">{count('add')} saved · {count('seen')} seen · {count('skip')} skipped</span>
          </div>

          {picks.length > 0 && (
            <div className="panel max-w-[780px] mt-4 mx-auto mb-0 [&_ul]:list-none [&_ul]:my-2 [&_ul]:mx-0 [&_ul]:p-0 [&_ul]:grid [&_ul]:grid-cols-[repeat(auto-fill,minmax(62px,1fr))] [&_ul]:gap-2 [&_li]:relative [&_li]:m-0 [&_li_button]:block [&_li_button]:w-full [&_li_button]:aspect-[2/3] [&_li_button]:p-0 [&_li_button]:border-0 [&_li_button]:rounded-[10px] [&_li_button]:overflow-hidden [&_li_:is(img,.nocover)]:size-full [&_li_:is(img,.nocover)]:object-cover [&_li_:is(img,.nocover)]:text-[.55rem] [&_li>span]:absolute [&_li>span]:-right-1 [&_li>span]:-bottom-1 [&_li>span]:min-w-[22px] [&_li>span]:px-[5px] [&_li>span]:rounded-lg [&_li>span]:bg-[var(--tier,var(--accent))] [&_li>span]:text-[#17171a] [&_li>span]:text-[.72rem] [&_li>span]:font-extrabold [&_li>span]:text-center">
              <h3>This session’s picks</h3>
              <ul>
                {picks.slice(0, 12).map((p) => (
                  <li key={p.show.id}>
                    <button onClick={() => onDetails(p.show.id)} aria-label={`Details of ${p.show.title}`}><Cover item={p.show} /></button>
                    <span style={{ '--tier': p.color }} aria-hidden="true">{p.kind === 'add' ? <Icon name="heart" /> : p.tier ?? <Icon name="check" />}</span>
                  </li>
                ))}
              </ul>
              {mood.length > 0 && <p className="muted">You’re leaning towards {mood.join(', ')}.</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}

const BAR = 'flex gap-1 max-w-full flex-wrap overflow-visible [scrollbar-width:none] max-[700px]:flex-[0_1_auto]';
const CARD = 'absolute inset-0 z-2 grid overflow-hidden border border-line rounded-3xl bg-surface shadow-card';
const STAMP = 'absolute inset-x-3 top-3 flex justify-center items-center gap-2 p-2.5 rounded-[14px] text-white font-extrabold text-[1.2rem] pointer-events-none';

const FLY = {
  enter: { opacity: 0, scale: 0.96 },
  rest: { opacity: 1, scale: 1, x: 0, y: 0, transition: { duration: 0.2 } },
  gone: (kind) => ({
    x: kind === 'skip' ? -480 : kind === 'add' ? 480 : 0,
    y: kind === 'seen' ? -360 : 0,
    rotate: kind === 'skip' ? -10 : kind === 'add' ? 10 : 0,
    opacity: 0,
    transition: { duration: 0.32, ease: 'easeIn' },
  }),
};

// The front card. Motion handles the drag, the spring back and the fly-out when it is swiped away.
function Card({ show, still, full, onRelease, children }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, (v) => v / 40);
  const calm = useReducedMotion();
  const here = useIsPresent();
  const stamp = (kind) => useTransform([x, y], ([a, b]) => (direction(a * 2.5, b * 2.5) === kind ? Math.min(1, Math.max(Math.abs(a), -b, 0) / 140) : 0));
  const later = stamp('add');
  const skip = stamp('skip');
  const seen = stamp('seen');
  return (
    <motion.article
      className={`sw-card ${CARD} grid-cols-[auto_minmax(0,1fr)] max-[700px]:grid-cols-1 grid-rows-[minmax(0,1fr)] max-[700px]:grid-rows-[minmax(0,1.5fr)_minmax(0,1fr)] max-[700px]:has-[.sw-rate]:grid-rows-[minmax(0,.4fr)_minmax(0,1.6fr)] ${here ? 'front z-2 select-none cursor-grab' : 'pointer-events-none z-3'}`}
      aria-hidden={here ? undefined : true}
      inert={here ? undefined : ''}
      style={{ x, y, rotate, touchAction: full ? 'none' : 'pan-y' }}
      drag={!still}
      dragSnapToOrigin
      dragElastic={0.9}
      dragMomentum={false}
      onDragEnd={(_, info) => onRelease(info.offset.x, info.offset.y)}
      variants={calm ? undefined : FLY}
      initial="enter"
      animate="rest"
      exit="gone"
      whileDrag={{ cursor: 'grabbing' }}
    >
      <div className="relative w-[clamp(180px,34vw,330px)] max-[700px]:w-full min-h-0 overflow-hidden [&_:is(img,.nocover)]:absolute [&_:is(img,.nocover)]:inset-0 [&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover max-[700px]:[&_img]:object-[50%_20%]">
        <Cover item={show} />
        <motion.span className={`${STAMP} bg-ok`} style={{ opacity: later }}><Icon name="heart" /> Later</motion.span>
        <motion.span className={`${STAMP} bg-danger`} style={{ opacity: skip }}><Icon name="x" /> Skip</motion.span>
        <motion.span className={`${STAMP} bg-accent`} style={{ opacity: seen }}><Icon name="check" /> Seen it</motion.span>
      </div>
      {children}
    </motion.article>
  );
}
