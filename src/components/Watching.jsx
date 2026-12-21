import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LABEL } from '../lib/ui.js';
import { freshEpisodes } from '../lib/alerts.js';
import { getAiring } from '../lib/anilist.js';
import { milestones, nextMilestone } from '../lib/milestones.js';
import { Cover } from './AnimeCard.jsx';
import Icon from './Icon.jsx';

const inDays = (at) => {
  const hours = Math.max(0, Math.round((at - Date.now()) / 3600000));
  return hours < 24 ? (hours <= 1 ? 'within the hour' : `in ${hours} hours`) : `in ${Math.round(hours / 24)} days`;
};

/** Where a watched show stands: progress, episode count (MAL, else AniList) and what airs next. */
export function standing(item, airing) {
  const episodes = item.episodes || airing?.episodes || 0;
  const progress = item.progress ?? 0;
  const next = airing?.next;
  const caughtUp = !!next && progress >= next.episode - 1;
  const done = !!episodes && progress >= episodes;
  return { episodes, progress, next, caughtUp, done, fresh: freshEpisodes(item, airing) };
}

function WatchCard({ item, airing, parts, onEdit, onDetails, onFinished }) {
  const { episodes, progress, next, caughtUp, done, fresh } = standing(item, airing);
  const marks = milestones(episodes, progress).filter((m) => m.at !== episodes);
  const reached = marks.filter((m) => m.at <= progress).slice(-2);
  const ahead = nextMilestone(episodes, progress);
  const share = episodes ? Math.min(100, (progress / episodes) * 100) : 0;
  return (
    <article className="watch" aria-label={item.title}>
      <button className="relative w-[66px] aspect-[225/320] p-0 overflow-hidden rounded-lg border-0 [&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover" onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`}>
        <Cover item={item} />
        {parts > 1 && <span className="parts-count absolute top-1 left-1 inline-flex items-center gap-[3px] text-[.65rem] font-semibold bg-brand text-on-brand rounded-full px-1.5 [&_svg]:size-[.8em]" title={`${parts} parts on your list`}><Icon name="cards" /> {parts}</span>}
      </button>
      <div className="watch-body">
        <strong className="watch-title" title={item.title}>{item.title}</strong>
        <span className="muted watch-count">Episode {progress}{episodes ? ` of ${episodes}` : ''}{next ? (caughtUp ? ' · caught up' : ' · airing') : ''}</span>
        {episodes > 0 && (
          <div className="watch-bar" role="progressbar" aria-valuemin={0} aria-valuemax={episodes} aria-valuenow={progress} aria-label={`${item.title} progress`}>
            <i style={{ width: `${share}%` }} />
            {episodes <= 100 && marks.map((m) => <b key={m.at} style={{ left: `${(m.at / episodes) * 100}%` }} />)}
          </div>
        )}
        <div className="watch-chips">
          {fresh > 0 && <span className="chip fresh"><Icon name="fire" /> {fresh} new {fresh === 1 ? 'episode' : 'episodes'} out</span>}
          {reached.map((m) => <span key={m.at} className="chip got"><Icon name="check" /> {m.label}</span>)}
          {ahead && !done && <span className="chip">{ahead.label === 'Finale' ? 'Finale' : ahead.label} in {ahead.at - progress}</span>}
          {caughtUp && next && <span className="chip"><Icon name="seasonal" /> Episode {next.episode} {inDays(next.at)}</span>}
        </div>
        <div className="row watch-actions">
          {onEdit && (
            <button className="primary" disabled={caughtUp || done} title={caughtUp ? 'The next episode has not aired yet' : undefined}
              onClick={() => { onEdit(item.id, { progress: progress + 1 }); if (episodes && progress + 1 >= episodes) onFinished(item); }}>
              +1 episode
            </button>
          )}
          <button onClick={() => onDetails(item.id)}>Details</button>
        </div>
      </div>
    </article>
  );
}

/** Counting episodes of one show, in its details. */
export function Tracker({ item, onEdit, onFinished }) {
  const [airing, setAiring] = useState(null);
  const [jump, setJump] = useState('');
  useEffect(() => {
    let live = true;
    getAiring([item.id]).then((a) => live && setAiring(a[item.id]), () => {});
    return () => { live = false; };
  }, [item.id]);
  const { episodes, progress, next, caughtUp, done } = standing(item, airing);
  const marks = milestones(episodes, progress).filter((m) => m.at !== episodes);
  const ahead = nextMilestone(episodes, progress);
  const share = episodes ? Math.min(100, (progress / episodes) * 100) : 0;
  const set = (value) => {
    const n = Math.max(0, Math.min(episodes || 9999, Math.round(value)));
    if (!Number.isFinite(n) || n === progress) return;
    onEdit(item.id, { progress: n });
    if (episodes && n >= episodes) onFinished?.(item);
  };
  return (
    <section className="tracker" aria-label="Episode tracking">
      <h3 className={LABEL}>Episode tracking</h3>
      <div className="tracker-top">
        <strong>Episode {progress}{episodes ? <span className="muted"> of {episodes}</span> : ''}</strong>
        <span className="muted">{done ? 'Finished' : caughtUp ? 'Caught up' : ahead ? `${ahead.label} in ${ahead.at - progress}` : ''}</span>
      </div>
      {episodes > 0 && (
        <div className="watch-bar" role="progressbar" aria-valuemin={0} aria-valuemax={episodes} aria-valuenow={progress} aria-label="Progress">
          <i style={{ width: `${share}%` }} />
          {episodes <= 100 && marks.map((m) => <b key={m.at} style={{ left: `${(m.at / episodes) * 100}%` }} />)}
        </div>
      )}
      {caughtUp && next && <span className="chip"><Icon name="seasonal" /> Episode {next.episode} {inDays(next.at)}</span>}
      {onEdit ? (
        <div className="row">
          <button disabled={progress <= 0} onClick={() => set(progress - 1)} aria-label="Back one episode">−1</button>
          <button className="primary" disabled={caughtUp || done} title={caughtUp ? 'The next episode has not aired yet' : undefined} onClick={() => set(progress + 1)}>+1 episode</button>
          <form className="tracker-set" onSubmit={(e) => { e.preventDefault(); set(Number(jump)); setJump(''); }}>
            <input type="number" min="0" max={episodes || undefined} value={jump} onChange={(e) => setJump(e.target.value)} placeholder="Episode" aria-label="Jump to episode" />
            <button disabled={jump === ''}>Set</button>
          </form>
        </div>
      ) : <p className="muted">Log in with MyAnimeList to count episodes.</p>}
    </section>
  );
}

/** Shows being watched, with their progress and milestones. */
export default function Watching({ list, parts = {}, seriesOf = {}, onEdit, onDetails, onFinished }) {
  const shows = Object.values(list.items).filter((i) => i.status === 'watching')
    .sort((a, b) => (b.progress ?? 0) / (b.episodes || 1e4) - (a.progress ?? 0) / (a.episodes || 1e4) || a.title.localeCompare(b.title));
  const ids = shows.map((s) => s.id);
  const [airing, setAiring] = useState({});
  const [open, setOpen] = useState({}); // series whose other watched seasons are shown too
  const [all, setAll] = useState(false); // with a mouse the cards wrap, so only the first row shows until asked
  const strip = useRef(null);
  const [perRow, setPerRow] = useState(4);
  useLayoutEffect(() => { // measured before the first paint, so the cards past the first row never flash
    const el = strip.current;
    if (!el) return undefined;
    const measure = () => setPerRow(Math.max(1, Math.floor((el.clientWidth + 12) / 312))); // 300px cards, 12px apart
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [shows.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // With one card per series, seasons being watched together share a card; the others fold under it.
  const stacks = [];
  const at = new Map();
  for (const item of shows) {
    const key = seriesOf[item.id];
    if (key && at.has(key)) { at.get(key).rest.push(item); continue; }
    const stack = { key, item, rest: [] };
    stacks.push(stack);
    if (key) at.set(key, stack);
  }
  useEffect(() => {
    if (!ids.length) return undefined;
    let live = true;
    getAiring(ids).then((a) => live && setAiring(a), () => {}); // without AniList the MAL counts still show
    return () => { live = false; };
  }, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shows.length) return null;
  const cards = stacks.flatMap(({ key, item, rest }) => {
    const card = (s) => <WatchCard key={s.id} item={s} airing={airing[s.id]} parts={parts[s.id]} onEdit={onEdit} onDetails={onDetails} onFinished={onFinished} />;
    const more = rest.length ? (
      <button key={`${item.id}-more`} className="watch-more" aria-expanded={!!open[key]} onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>
        {open[key] ? 'Hide' : `Also watching ${rest.length} more season${rest.length > 1 ? 's' : ''} of ${item.title}`}
      </button>
    ) : null;
    return [card(item), ...(open[key] ? rest.map(card) : []), more].filter(Boolean);
  });
  const few = Math.max(2, perRow);
  const newCount = shows.filter((s) => freshEpisodes(s, airing[s.id]) > 0).length;
  return (
    <section className={`panel watching${all ? ' all' : ''}`} aria-label="Currently watching">
      <h2>Currently watching <span className="muted">{shows.length}</span>{newCount > 0 && <span className="chip fresh" role="status"><Icon name="fire" /> {newCount} with new episodes</span>}</h2>
      {!onEdit && <p className="muted">Log in with MyAnimeList to count episodes from here.</p>}
      <div className="watch-strip" ref={strip}>
        {cards.map((c, i) => (all || i < few ? c : <div key={c.key} className="watch-later">{c}</div>))}
      </div>
      {cards.length > few && (
        <button className="watch-all" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${cards.length}`}</button>
      )}
    </section>
  );
}

const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** The milestones of one show, in its details: passed ones with the date they were reached. */
export function Timeline({ item }) {
  const episodes = item.episodes || 0;
  const progress = item.progress ?? 0;
  if (!Number.isInteger(item.progress) || (!episodes && !progress)) return null;
  let marks = milestones(episodes, progress);
  // Long shows: the last two passed and the next two, not every hundred.
  if (marks.length > 6) {
    const i = marks.findIndex((m) => m.at > progress);
    const from = Math.max(0, (i < 0 ? marks.length : i) - 2);
    marks = [...marks.slice(from, from + 4), ...(episodes && marks.at(-1).at === episodes && from + 4 < marks.length ? [marks.at(-1)] : [])];
  }
  const stops = [{ at: 0, label: 'Started', date: item.addedAt }, ...marks.map((m) => ({ ...m, date: item.marks?.[m.at] }))];
  const done = stops.filter((s) => s.at <= progress).length;
  return (
    <section className="timeline-wrap" aria-label="Milestones">
      <h3>Milestones <span className="muted">{progress}{episodes ? ` of ${episodes}` : ''} episodes</span></h3>
      <ol className="timeline" style={{ '--stops': stops.length, '--done': Math.max(0, done - 1) / Math.max(1, stops.length - 1) }}>
        {stops.map((s) => (
          <li key={s.at} className={s.at <= progress ? 'done' : ''}>
            <span className="dot">{s.at <= progress && <Icon name="check" />}</span>
            <span>{s.label}{s.at && s.label !== `${s.at} episodes` ? ` · ep ${s.at}` : ''}</span>
            {s.at <= progress && <span className="muted">{s.date ? day(s.date) : 'Reached'}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
