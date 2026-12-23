import { useDeferredValue, useMemo, useState } from 'react';
import { formatBinge } from '../lib/binge.js';
import { MAX_QUEUE, dequeue, enqueue, putBefore } from '../lib/queue.js';
import { TAB_ROW } from '../lib/ui.js';
import { SORTS, TIMES, filterPlanned, lasting, lengthOf, sortPlanned } from '../lib/upnext.js';
import { allOf, countOf, partsNote } from '../lib/seasons.js';
import { usePlanned } from '../lib/usePlanned.js';
import { useStories } from '../lib/useStories.js';
import { words } from '../lib/words.js';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const PAGE = 60;
const FILL = '[&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover [&_:is(img,.nocover)]:block';
export const FACT = 'inline-flex items-center gap-1 whitespace-nowrap [&_svg]:size-[.95em]';
const NO_FILTERS = { time: '', genre: '', kind: '' };

/** The watch time of every season together; nothing for a show that stands alone. */
export function AllSeasons({ story, short, className = '' }) {
  if (!story) return null;
  return <span className={`all-seasons ${FACT} ${className}`} title={partsNote(story)}><Icon name="cards" /> {formatBinge(story.minutes)}{story.unknown > 0 && '+'}{short ? ` · ${countOf(story)}` : ` ${allOf(story)}`}</span>;
}

/** Length, score and format of a show in one line; what is not known is left out. `whole`: also all its seasons together. */
export function Facts({ show, whole, className = '' }) {
  return (
    <span className={`flex flex-wrap gap-x-2.5 gap-y-0.5 text-muted ${className}`}>
      {show.binge && <span className={FACT}><Icon name="clock" /> {formatBinge(show.binge.minutes)}</span>}
      <AllSeasons story={whole} />
      {show.community > 0 && <span className={FACT} title="AniList average"><Icon name="star" /> {show.community}%</span>}
      <span className={FACT}>{[show.format && words(show.format), show.binge && show.format !== 'MOVIE' && `${show.binge.episodes} ep`, show.year].filter(Boolean).join(' · ')}</span>
    </span>
  );
}

export function Why({ show, className = '' }) {
  if (!show.why) return null;
  return <span className={`text-[.76rem] font-semibold ${show.warn ? 'text-muted' : 'text-accent'} ${className}`}>{show.why}</span>;
}

/** The show to start with: the best fit for what is chosen, with another one a tap away. */
function Spotlight({ show, whole, more, onAdd, onNext, onDetails }) {
  return (
    <section aria-label="Suggestion" className="relative isolate overflow-hidden rounded-[20px] border border-line p-4 max-tab:p-3 grid grid-cols-[112px_minmax(0,1fr)] max-tab:grid-cols-[84px_minmax(0,1fr)] gap-4 max-tab:gap-3 items-center">
      {show.img && <img src={show.img} alt="" aria-hidden="true" decoding="async" className="absolute inset-0 -z-2 size-full object-cover blur-[34px] saturate-150 scale-125 opacity-60" />}
      <span className="absolute inset-0 -z-1 bg-[linear-gradient(100deg,color-mix(in_srgb,var(--surface)_62%,transparent),color-mix(in_srgb,var(--surface)_90%,transparent)_60%)]" />
      <button className={`aspect-[225/320] w-full p-0 border-0 rounded-xl overflow-hidden shadow-card ${FILL}`} onClick={() => onDetails(show.id)} aria-label={`Details of ${show.title}`}><Cover item={show} badge={false} /></button>
      <div key={show.id} className="grid gap-1.5 min-w-0 justify-items-start">
        <span className="text-[.72rem] font-bold tracking-[.06em] uppercase text-muted">Watch this next?</span>
        <strong className="font-display text-[1.35rem] max-tab:text-[1.08rem] leading-tight line-clamp-2">{show.title}</strong>
        <Facts show={show} whole={whole} className="text-[.84rem] max-tab:text-[.78rem]" />
        <Why show={show} className="text-[.84rem]!" />
        <span className="flex flex-wrap gap-2 mt-1 [&_button]:whitespace-nowrap max-tab:[&_button]:px-3">
          <button className="primary inline-flex items-center gap-1.5" onClick={() => onAdd(show.id)}><Icon name="plus" /> Line it up</button>
          <button className="inline-flex items-center gap-1.5" disabled={!more} onClick={onNext}><Icon name="shuffle" /> Another</button>
        </span>
      </div>
    </section>
  );
}

/** A planned show as a poster: a tap lines it up or takes it off again, and its place in the queue is on the cover. */
export function PlannedCard({ show, whole, place, full, onToggle, onDetails }) {
  const on = place > 0;
  return (
    <li className="relative m-0 min-w-0">
      <button className="group/pick block w-full p-0 border-0 bg-transparent text-left rounded-xl disabled:opacity-60" disabled={full && !on} aria-pressed={on} onClick={() => onToggle(show.id)}
        aria-label={on ? `Take ${show.title} off Up next` : `Line up ${show.title}`}>
        <span className={`relative block aspect-[225/320] rounded-xl overflow-hidden bg-raised [transition:box-shadow_var(--fast),transform_var(--fast)] ${FILL} ${on ? 'shadow-[0_0_0_3px_var(--accent)]' : 'pointer-fine:group-hover/pick:-translate-y-0.5 pointer-fine:group-hover/pick:shadow-card'}`}>
          <Cover item={show} />
          {on && <span className="absolute inset-0 bg-[rgb(0_0_0/.38)]" />}
          <span className={`absolute bottom-2 right-2 grid place-items-center size-8 rounded-full font-extrabold text-[.85rem] tabular-nums [transition:background_var(--fast)] ${on ? 'place bg-accent text-surface' : 'bg-[rgb(0_0_0/.66)] text-white pointer-fine:group-hover/pick:bg-accent pointer-fine:group-hover/pick:text-surface'}`}>
            {on ? place : <Icon name="plus" />}
          </span>
        </span>
        <span className="grid gap-0.5 pt-2 px-0.5 min-w-0">
          <strong className="text-[.86rem] leading-[1.25] line-clamp-2">{show.title}</strong>
          <Facts show={show} className="text-[.74rem] gap-x-2! h-[1.5em] overflow-hidden max-tab:[&>:first-child:not(:last-child)>.ic]:hidden [&>:last-child:not(:first-child)]:hidden" />
          <AllSeasons short story={whole} className="text-[.74rem] max-tab:text-[.69rem] text-muted truncate max-tab:[&>.ic]:hidden" />
          <Why show={show} className="line-clamp-2 leading-[1.25]" />
        </span>
      </button>
      <button className="absolute top-1.5 right-1.5 grid place-items-center size-8 min-h-0 min-w-0 p-0 border-0 rounded-full bg-[rgb(0_0_0/.55)] text-white" onClick={() => onDetails(show.id)} aria-label={`Details of ${show.title}`} title="Details"><Icon name="info" /></button>
    </li>
  );
}

const Choice = ({ on, onClick, title, children }) => (
  <button aria-pressed={on} title={title} onClick={onClick} className={`text-[.85rem] whitespace-nowrap ${on ? 'bg-brand text-on-brand border-transparent' : ''}`}>{children}</button>
);

/** Browse Plan to Watch and line shows up. Every tap is saved at once: there is nothing to confirm. */
export default function QueuePicker({ list, watchlist, queue, pace, onChange, onDetails, onClose }) {
  const { shows, loading } = usePlanned(list, watchlist, true);
  const [text, setText] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sort, setSort] = useState('best');
  const [passed, setPassed] = useState([]); // suggestions asked to be swapped for another
  const [offer, setOffer] = useState(null); // { id, ids }: earlier parts to put in front of the show just added
  const [size, setSize] = useState(PAGE);
  const query = useDeferredValue(text);
  const byId = useMemo(() => new Map(shows.map((s) => [s.id, s])), [shows]);
  const place = useMemo(() => new Map(queue.map((id, i) => [id, i + 1])), [queue]);
  const genres = useMemo(() => {
    const count = new Map();
    for (const s of shows) for (const g of s.genres) count.set(g, (count.get(g) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]);
  }, [shows]);
  const matching = useMemo(() => filterPlanned(shows, { ...filters, text: query }), [shows, filters, query]);
  const sorted = useMemo(() => sortPlanned(matching, sort), [matching, sort]);
  const free = useMemo(() => sortPlanned(matching.filter((s) => !place.has(s.id) && s.suggest), 'best'), [matching, place]);
  const fresh = free.filter((s) => !passed.includes(s.id));
  const pick = query.trim() ? null : fresh[0] ?? free[0];
  const full = queue.length >= MAX_QUEUE;
  const stories = useStories([...new Set([pick?.id, ...sorted.slice(0, size).map((s) => s.id)].filter(Boolean))]);
  const change = (patch) => { setFilters((f) => ({ ...f, ...patch })); setSize(PAGE); };
  const active = !!(filters.time || filters.genre || filters.kind);

  const toggle = (id) => {
    if (place.has(id)) { onChange(dequeue(queue, id)); setOffer(null); return; }
    onChange(enqueue(queue, [id]));
    const ids = (byId.get(id)?.story?.before ?? []).filter((x) => !place.has(x));
    setOffer(ids.length && queue.length + 1 + ids.length <= MAX_QUEUE ? { id, ids } : null);
  };
  const another = () => setPassed((p) => (fresh.length > 1 ? [...p, pick.id] : free.length > 1 ? [pick.id] : [])); // all seen: around again
  const line = queue.map((id) => byId.get(id)).filter(Boolean);
  const total = lengthOf(line);
  const first = offer && watchlist[offer.ids[0]];

  return (
    <Dialog title="Add to Up next" onClose={onClose} className="full w-[min(1080px,calc(100vw-32px))] max-tab:w-full tab:h-[min(900px,calc(100dvh-32px))] tab:max-h-none [&_.dialog-body]:min-h-full [&_.dialog-body]:flex [&_.dialog-body]:flex-col [&_.dialog-body]:pb-0 tab:[&_.dialog-body]:px-6 tab:[&_.dialog-body]:pt-5 [&_.dialog-body>header]:items-center [&_.dialog-body>header_h2]:m-0 [&_.dialog-body>header_h2]:text-[1.35rem] max-tab:[&_.dialog-body>header_h2]:text-[1.15rem]">
      <div className="grid gap-3 mt-3 content-start flex-1">
        <div className="flex gap-2 max-tab:flex-wrap">
          <input className="flex-1 min-w-0 max-tab:basis-full" type="search" value={text} onChange={(e) => { setText(e.target.value); setSize(PAGE); }} placeholder={`Search ${shows.length} planned shows`} aria-label="Search Plan to Watch" />
          <select className="max-tab:flex-1 min-w-0" value={filters.genre} onChange={(e) => change({ genre: e.target.value })} aria-label="Genre">
            <option value="">Any genre</option>
            {genres.map(([g, n]) => <option key={g} value={g}>{g} ({n})</option>)}
          </select>
          <select className="max-tab:flex-1 min-w-0" value={sort} onChange={(e) => { setSort(e.target.value); setSize(PAGE); }} aria-label="Sort">
            {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div role="group" aria-label="Time you have" className={`flex flex-wrap items-center gap-1.5 ${TAB_ROW}`}>
          <span className="muted text-[.85rem] mr-1">I have</span>
          {Object.entries(TIMES).map(([key, [label, about]]) => <Choice key={key} title={about} on={filters.time === key} onClick={() => change({ time: filters.time === key ? '' : key })}>{label}</Choice>)}
          <span className="w-px h-5 bg-line mx-1" aria-hidden="true" />
          {[['movie', 'Movies'], ['series', 'Series'], ['story', 'Continues a story']].map(([key, label]) => <Choice key={key} on={filters.kind === key} onClick={() => change({ kind: filters.kind === key ? '' : key })}>{label}</Choice>)}
          {active && <button className="text-[.85rem] bg-transparent border-transparent text-accent whitespace-nowrap" onClick={() => change(NO_FILTERS)}>Clear</button>}
        </div>
        {pick && !full && <Spotlight show={pick} whole={stories.get(pick.id)} more={free.length > 1} onAdd={toggle} onNext={another} onDetails={onDetails} />}
        <p className="muted m-0 text-[.85rem]" role="status">
          {full ? `Up next is full (${MAX_QUEUE}). Take something off to add more.` : sorted.length ? `${sorted.length} ${sorted.length === 1 ? 'show' : 'shows'}${loading ? ', reading lengths and scores…' : ''}` : 'Nothing in Plan to Watch fits that.'}
        </p>
        <ul aria-label="Plan to Watch shows" className="list-none m-0 p-0 pb-4 grid gap-x-3 gap-y-4 grid-cols-[repeat(auto-fill,minmax(136px,1fr))] max-tab:grid-cols-[repeat(auto-fill,minmax(98px,1fr))] max-tab:gap-x-2.5">
          {sorted.slice(0, size).map((s) => <PlannedCard key={s.id} show={s} whole={stories.get(s.id)} place={place.get(s.id) ?? 0} full={full} onToggle={toggle} onDetails={onDetails} />)}
        </ul>
        {sorted.length > size && <button className="justify-self-center mb-4" onClick={() => setSize((n) => n + PAGE)}>Show more ({sorted.length - size} left)</button>}
      </div>
      <div className="tray sticky bottom-0 z-2 -mx-4 tab:-mx-6 px-4 tab:px-6 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] grid gap-2 bg-surface border-t border-line">
        {first && (
          <p className="m-0 flex flex-wrap items-center gap-2 text-[.88rem]" role="status">
            <span className="flex-1 min-w-[180px]">{first.title} comes first and is in your Plan to Watch.</span>
            <button className="primary text-[.85rem]" onClick={() => { onChange(putBefore(queue, offer.ids, offer.id)); setOffer(null); }}>{offer.ids.length > 1 ? `Add the ${offer.ids.length} before it` : 'Add it before'}</button>
            <button className="text-[.85rem]" onClick={() => setOffer(null)}>No thanks</button>
          </p>
        )}
        <div className="flex items-center gap-3">
          <span className="flex flex-none pl-2.5" aria-hidden="true">
            {line.slice(0, 6).map((s, i) => <span key={s.id} className={`w-8 aspect-[225/320] -ml-2.5 rounded-md overflow-hidden bg-raised border-2 border-surface max-tab:nth-[n+4]:hidden ${FILL}`} style={{ zIndex: 6 - i }}><Cover item={s} badge={false} /></span>)}
          </span>
          <span className="grid flex-1 min-w-0 leading-tight">
            <strong>{line.length ? `${line.length} lined up` : 'Nothing lined up yet'}</strong>
            <span className="muted text-[.8rem] truncate">
              {line.length ? [total.minutes > 0 && formatBinge(total.minutes), pace && total.episodes > 0 && `${lasting(total.episodes, pace)} at your pace`].filter(Boolean).join(' · ') : 'Tap a cover to line it up.'}
            </span>
          </span>
          <button className="primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Dialog>
  );
}
