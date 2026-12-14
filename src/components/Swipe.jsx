import { useEffect, useMemo, useRef, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getDetails, getDiscover, getFollows, getMalFacts, getSeason, getSeedLinks, toItem } from '../lib/anilist.js';
import { loadMal } from '../lib/ranking.js';
import { pickSeeds, recommend } from '../lib/recommend.js';
import { currentSeason, genreTaste, tasteMatch } from '../lib/season.js';
import { KINDS, taste as likes } from '../lib/shelves.js';
import { pref } from '../lib/storage.js';
import { buildDeck, direction } from '../lib/swipeDeck.js';
import { Cover } from './AnimeCard.jsx';
import { words } from './Details.jsx';

const DECKS = { foryou: ['✨', 'For you'], popular: ['🔥', 'Popular'], season: ['🌸', 'This season'], top: ['🏆', 'Top rated'], movies: ['🎬', 'Movies'] };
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
  const [panel, setPanel] = useState(false);
  const [view, setView] = useState('deck');
  const [full, setFull] = useState(false);
  const [stored, setStored] = useState({ key: '' });
  const [skipped, setSkipped] = useState(readSkipped);
  const [history, setHistory] = useState(() => (session.list === list.id ? session.history : []));
  const [facts, setFacts] = useState({});
  const [drag, setDrag] = useState({ x: 0, y: 0, on: false });
  const [flipped, setFlipped] = useState(false);
  const [rating, setRating] = useState(false);
  const [status, setStatus] = useState('completed');
  const [leaving, setLeaving] = useState(null);
  const [burst, setBurst] = useState(0);
  const [extra, setExtra] = useState({});
  const start = useRef(null);
  const turn = useRef(0);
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

  // Story and trailer are only fetched for a card that is turned over.
  useEffect(() => {
    if (!flipped || !current || current.synopsis || extra[current.id]) return;
    getDetails(current.id).then((d) => setExtra((e) => ({ ...e, [d.id]: d })), () => setExtra((e) => ({ ...e, [current.id]: {} })));
  }, [flipped, current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSkipped = (next) => { setSkipped(next); pref.set('skipped', JSON.stringify(next)); };
  const reset = () => { setDrag({ x: 0, y: 0, on: false }); setFlipped(false); setRating(false); };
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
      if (added) onAdd(toItem(show), status);
      if (tier) {
        act({ type: 'move', ids: [show.id], to: tier.id });
        notify(`Ranked “${show.title}” in ${tier.name}`);
      }
    }
    const n = ++turn.current;
    setHistory((h) => [...h, { show, kind, added, tier: tier?.name, color: tier?.color }]);
    setLeaving({ show, kind, x: drag.x, y: drag.y, n });
    setTimeout(() => setLeaving((l) => (l?.n === n ? null : l)), 450);
    if (kind !== 'skip') setBurst(n);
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
      notify(synced ? `Removed “${title}” from your tier list. MyAnimeList keeps its entry.` : `Removed “${title}” from your tier list`);
    }
    setHistory((h) => h.slice(0, -1));
    setLeaving(null);
    reset();
  }

  useEffect(() => {
    const onKey = (e) => {
      if (view !== 'deck' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      if ((k === 'enter' || k === ' ') && e.target.closest?.('button, a')) return;
      let run;
      if (rating) {
        if (k === 'escape') run = () => setRating(false);
        else if (k === '0') run = () => swipe('seen');
        else if (tiers[Number(k) - 1]) run = () => swipe('seen', tiers[Number(k) - 1]);
      } else {
        run = {
          arrowleft: () => swipe('skip'), arrowright: () => swipe('add'), arrowup: () => current && setRating(true),
          arrowdown: () => setFlipped((f) => !f), ' ': () => setFlipped((f) => !f),
          enter: () => current && onDetails(current.id), z: undo, backspace: undo, escape: full ? () => setFull(false) : undefined,
        }[k];
      }
      if (run) { e.preventDefault(); run(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    if (!full) return undefined;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [full]);

  const pointer = {
    onPointerDown: (e) => {
      if (rating || e.target.closest('button, a')) return;
      start.current = { x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e) => start.current && setDrag({ x: e.clientX - start.current.x, y: e.clientY - start.current.y, on: true }),
    onPointerUp: (e) => {
      if (!start.current) return;
      const x = e.clientX - start.current.x;
      const y = e.clientY - start.current.y;
      start.current = null;
      const to = direction(x, y);
      if (to === 'seen') { setDrag({ x: 0, y: 0, on: false }); setRating(true); }
      else if (to) swipe(to);
      else {
        setDrag({ x: 0, y: 0, on: false });
        if (Math.abs(x) < 6 && Math.abs(y) < 6) setFlipped((f) => !f);
      }
    },
    onPointerCancel: () => { start.current = null; setDrag({ x: 0, y: 0, on: false }); },
  };

  const myTaste = useMemo(() => genreTaste(Object.values(list.items)), [list]);
  const info = current && { ...current, ...(extra[current.id]?.synopsis ? { synopsis: extra[current.id].synopsis, trailer: current.trailer ?? extra[current.id].trailer } : {}) };
  const match = current && tasteMatch(myTaste, current.genres);
  const mean = current && means[current.id];
  const why = current && (current.follows?.some((id) => watched.has(id)) ? 'Continues something you watched'
    : current.why ?? (source === 'top' && current.position ? `#${current.position} on MyAnimeList` : source === 'season' ? 'Out this season' : null));
  const pull = Math.min(1, Math.max(Math.abs(drag.x), -drag.y, 0) / 140);
  const lean = direction(drag.x * 2.5, drag.y * 2.5);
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
    <section className={`sw${full ? ' full' : ''}`} aria-label="Swipe">
      {current?.img && <img className="sw-ambient" src={current.img} alt="" key={current.id} />}
      <div className="sw-head">
        <div className="sw-decks" role="group" aria-label="Deck">
          {Object.entries(DECKS).filter(([k]) => k !== 'foryou' || seeds.length).map(([k, [icon, label]]) => (
            <button key={k} aria-pressed={source === k && view === 'deck'} onClick={() => choose(k)}><span aria-hidden="true">{icon}</span> {label}</button>
          ))}
        </div>
        <div className="sw-tools">
          <button aria-expanded={panel} onClick={() => setPanel((p) => !p)}>Filters{active ? ` (${active})` : ''}</button>
          <button aria-pressed={view === 'skipped'} onClick={() => setView((v) => (v === 'skipped' ? 'deck' : 'skipped'))}>Skipped ({skippedList.length})</button>
          <button aria-pressed={full} onClick={() => setFull((f) => !f)}>{full ? '✕ Exit full screen' : '⛶ Full screen'}</button>
        </div>
      </div>
      {panel && (
        <div className="sw-panel">
          {select('genre', 'Genre', GENRES.map((g) => [g, g]))}
          {select('year', 'Year', Array.from({ length: 60 }, (_, i) => new Date().getFullYear() + 1 - i).map((y) => [String(y), String(y)]))}
          {source !== 'movies' && select('format', 'Format', FORMATS.map((f) => [f, words(f)]))}
          {select('min', 'Min MAL score', [6, 7, 8].map((n) => [String(n), `${n}+`]))}
          <label><input type="checkbox" checked={later} onChange={(e) => { setLater(e.target.checked); reset(); }} /> Show later seasons</label>
          <label><input type="checkbox" checked={include} onChange={(e) => { setInclude(e.target.checked); reset(); }} /> Include my collection</label>
          <label><input type="checkbox" checked={ask} onChange={(e) => { setAsk(e.target.checked); pref.set('swipe-ask', e.target.checked ? 'yes' : 'no'); }} /> Ask about sequels when saving</label>
        </div>
      )}

      {view === 'skipped' ? (
        <ul className="sw-skipped">
          {!skippedList.length && <li>Nothing skipped.</li>}
          {skippedList.map((s) => (
            <li key={s.id}>
              <span className="thumb"><Cover item={s} /></span><span>{s.title}</span>
              <button onClick={() => { const next = { ...skipped }; delete next[s.id]; saveSkipped(next); setHistory((h) => h.filter((x) => x.show.id !== s.id)); }}>Bring back</button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="sw-body">
          <div className="sw-intro">
            <h2>Find your next obsession</h2>
            <ul className="sw-keys">
              <li><kbd>→</kbd> Watch later</li>
              <li><kbd>←</kbd> Skip</li>
              <li><kbd>↑</kbd> Seen it, rank it</li>
              <li><kbd>Space</kbd> or tap to read the story</li>
              <li><kbd>Z</kbd> Undo</li>
            </ul>
          </div>

          <div className="sw-play">
            <div className="sw-deck">
              {deck.slice(1, 3).reverse().map((s, i, all) => {
                const depth = all.length - i;
                return (
                  <div key={s.id} className="sw-card behind" aria-hidden="true" style={{ transform: `translateY(${(depth - pull) * 11}px) scale(${1 - (depth - pull) * 0.05})` }}>
                    <Cover item={s} />
                  </div>
                );
              })}
              {current && (
                <article key={current.id} className={`sw-card top${drag.on ? ' dragging' : ''}${flipped ? ' flipped' : ''}`} style={{ transform: `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 22}deg)` }} {...pointer}>
                  <div className="sw-flip">
                    <div className="sw-face front">
                      <Cover item={current} />
                      <div className="sw-badges">
                        {match >= 50 && <span className="sw-match">{match}% your taste</span>}
                        {current.story && <span>{KINDS[current.story]}</span>}
                        {current.airing === 'RELEASING' && <span>Airing</span>}
                      </div>
                      {(mean > 0 || current.anilistScore) && <span className="sw-score">★ {mean > 0 ? mean.toFixed(2) : `${current.anilistScore}%`}</span>}
                      <div className="sw-info">
                        <h3>{current.title}</h3>
                        <p>{[current.year, words(current.format), current.episodes && `${current.episodes} eps`, current.studio].filter(Boolean).join(' · ')}</p>
                        <p className="sw-genres">{current.genres.slice(0, 4).map((g) => <span key={g}>{g}</span>)}</p>
                        {why && <p className="sw-why">{why}</p>}
                      </div>
                    </div>
                    <div className="sw-face back" inert={flipped ? undefined : ''}>
                      {flipped && (
                        <>
                          <strong>{info.title}</strong>
                          <p>{info.synopsis ?? (extra[current.id] ? 'No description available.' : 'Loading the story…')}</p>
                          <p className="sw-genres">{info.genres.map((g) => <span key={g}>{g}</span>)}</p>
                          <div className="sw-links">
                            {info.trailer && <a href={`https://www.youtube.com/watch?v=${info.trailer}`} target="_blank" rel="noreferrer">▶ Trailer</a>}
                            <button onClick={() => onDetails(current.id)}>All details</button>
                            <button onClick={() => setFlipped(false)}>Back to poster</button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="sw-stamp add" style={{ opacity: lean === 'add' ? pull : 0 }}>LATER</span>
                  <span className="sw-stamp skip" style={{ opacity: lean === 'skip' ? pull : 0 }}>SKIP</span>
                  <span className="sw-stamp seen" style={{ opacity: lean === 'seen' ? pull : 0 }}>SEEN IT</span>
                  {rating && (
                    <div className="sw-rate" role="group" aria-label="Where does it rank?">
                      <strong>Seen it? Where does it rank?</strong>
                      {!list.items[current.id] && (
                        <select aria-label="Watch status" value={status} onChange={(e) => setStatus(e.target.value)}>
                          {SEEN.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                        </select>
                      )}
                      <div className="sw-tiers">
                        {tiers.map((t) => <button key={t.id} style={{ '--tier': t.color }} onClick={() => swipe('seen', t)}>{t.name}</button>)}
                      </div>
                      <button onClick={() => swipe('seen')}>Add without ranking</button>
                      <button onClick={() => setRating(false)}>Cancel</button>
                    </div>
                  )}
                </article>
              )}
              {leaving && (
                <div key={leaving.n} className={`sw-card leaving ${leaving.kind}`} aria-hidden="true" style={{ '--x': `${leaving.x}px`, '--y': `${leaving.y}px` }}>
                  <Cover item={leaving.show} />
                </div>
              )}
              {!current && (
                <div className="sw-card empty">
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
              {burst > 0 && <span key={burst} className="sw-burst" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--a': `${i * 30}deg` }} />)}</span>}
            </div>
            <div className="sw-actions">
              <button className="undo" disabled={!history.length} onClick={undo} aria-label="Undo last swipe"><b aria-hidden="true">↺</b><small aria-hidden="true">Undo</small></button>
              <button className="skip" disabled={!current} onClick={() => swipe('skip')} aria-label="Skip"><b aria-hidden="true">✕</b><small aria-hidden="true">Skip</small></button>
              <button className="seen" disabled={!current} aria-pressed={rating} onClick={() => setRating((r) => !r)} aria-label="Seen it"><b aria-hidden="true">✓</b><small aria-hidden="true">Seen it</small></button>
              <button className="add" disabled={!current} onClick={() => swipe('add')} aria-label="Watch later"><b aria-hidden="true">♥</b><small aria-hidden="true">Later</small></button>
              <button className="more" disabled={!current} onClick={() => onDetails(current.id)} aria-label="Details"><b aria-hidden="true">i</b><small aria-hidden="true">Details</small></button>
            </div>
          </div>

          <div className="sw-session">
            <dl>
              <div><dd>{count('add')}</dd><dt>saved</dt></div>
              <div><dd>{count('seen')}</dd><dt>seen</dt></div>
              <div><dd>{count('skip')}</dd><dt>skipped</dt></div>
            </dl>
            <h3>This session’s picks</h3>
            {!picks.length && <p className="muted">Shows you save or rank land here.</p>}
            <ul>
              {picks.slice(0, 12).map((p) => (
                <li key={p.show.id}>
                  <button onClick={() => onDetails(p.show.id)} aria-label={`Details of ${p.show.title}`}><Cover item={p.show} /></button>
                  <span style={{ '--tier': p.color }} aria-hidden="true">{p.kind === 'add' ? '♥' : p.tier ?? '✓'}</span>
                </li>
              ))}
            </ul>
            {mood.length > 0 && <p className="muted">You’re leaning towards {mood.join(', ')}.</p>}
          </div>
        </div>
      )}
    </section>
  );
}
