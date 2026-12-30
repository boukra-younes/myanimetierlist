import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line as RLine, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { getEpisodeRatings } from '../lib/anilist.js';
import { average, hereOf, readSeries, seenTest, whichEpisode } from '../lib/episodes.js';
import { pref } from '../lib/storage.js';
import Icon from './Icon.jsx';

// Red through amber and yellow to green. Every cell also prints its number, so colour is never the only signal.
const STOPS = [[6.5, [214, 69, 80]], [7.5, [239, 138, 67]], [8.3, [242, 208, 75]], [8.9, [134, 196, 104]], [9.5, [31, 157, 107]]];
const LOW = STOPS[0][0], HIGH = STOPS.at(-1)[0];
const rgb = (r) => {
  const v = Math.max(LOW, Math.min(HIGH, r));
  const i = Math.max(0, STOPS.findIndex(([at]) => at >= v) - 1);
  const [a, ca] = STOPS[i], [b, cb] = STOPS[i + 1];
  const t = (v - a) / (b - a);
  return ca.map((c, k) => Math.round(c + (cb[k] - c) * t));
};
const lum = (c) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const fill = (r) => `rgb(${rgb(r).join(',')})`;
// Whichever of near-black and white reads better on the cell.
const ink = (r) => { const l = lum(rgb(r)); return (l + 0.05) / 0.058 >= 1.05 / (l + 0.05) ? '#17171a' : '#fff'; };
const paint = (r) => ({ background: fill(r), color: ink(r) });
const SCALE = `linear-gradient(90deg, ${STOPS.map(([at, c]) => `rgb(${c.join(',')}) ${Math.round(((at - LOW) / (HIGH - LOW)) * 100)}%`).join(', ')})`;
const about = (e) => (e.rating ? `${e.rating.toFixed(1)} from ${e.votes.toLocaleString()} votes` : 'Not rated on IMDb yet');
const score = (r) => (r >= 9.95 ? '10' : r.toFixed(1));
const count = (n) => `${n.toLocaleString()} ${n === 1 ? 'episode' : 'episodes'}`;

const MASK = '[background:repeating-linear-gradient(135deg,var(--raised)_0_4px,var(--line)_4px_8px)]';
const MANY = 60; // episodes of one season: from here on the rows are tens, so a number is found without counting
/** A long season a hundred episodes at a time; a short rest stays with the hundred before it. */
function blocksOf(episodes) {
  if (episodes.length <= 130) return [episodes];
  const from = Array.from({ length: Math.max(1, Math.round((episodes.length + 20) / 100)) }, (_, i) => i * 100);
  return from.map((at, i) => episodes.slice(at, from[i + 1]));
}
const CHIP = 'inline-grid place-items-center rounded-md font-bold tabular-nums';

const keyOf = (e) => `${e.extra === undefined ? 's' : 'x'}${e.extra ?? e.x}:${e.n}`;
const Cell = memo(function Cell({ e, masked, here, on, name }) {
  const state = masked ? 'hidden' : about(e);
  return (
    <span role="img" data-ep={keyOf(e)} data-here={here || undefined} aria-label={`${name}, ${state}`}
      className={`h-10 rounded-md grid content-center justify-items-center leading-none tabular-nums cursor-default select-none ${masked ? MASK : e.rating ? '' : 'bg-raised text-muted'} ${on ? 'outline-2 outline-fg' : here ? 'outline-2 outline-accent outline-offset-1' : ''}`}
      style={!masked && e.rating ? paint(e.rating) : undefined}>
      <span aria-hidden="true" className={`text-[.65rem] font-medium ${masked ? 'text-muted' : 'opacity-70 mb-[3px]'}`}>{e.n}</span>
      {!masked && <span aria-hidden="true" className="text-[.82rem] font-bold">{e.rating ? score(e.rating) : '–'}</span>}
    </span>
  );
});

/**
 * The cells of one entry. A long one opens a hundred at a time, starting with where the person is (`here`), or with its beginning when
 * it is the open show (`mine`). `on`: the episode that is pointed at, when it is in here.
 */
const Cells = memo(function Cells({ series, episodes, seen, hide, here, on, mine }) {
  const [turned, setTurned] = useState({}); // block -> open or closed by hand
  const blocks = useMemo(() => blocksOf(episodes), [episodes]);
  const cells = (block) => (
    <div className={`grid gap-1 ${episodes.length > MANY ? 'grid-cols-5 @min-[330px]:grid-cols-10 @min-[680px]:grid-cols-20' : 'grid-cols-[repeat(auto-fill,minmax(38px,1fr))] @min-[600px]:grid-cols-13'}`}>
      {block.map((e) => <Cell key={e.n} e={e} masked={hide && !seen(e)} here={e === here} on={e === on} name={whichEpisode(series, e)} />)}
    </div>
  );
  if (blocks.length === 1) return cells(episodes);
  const start = here ? blocks.findIndex((b) => b.includes(here)) : mine ? 0 : -1;
  return blocks.map((block, i) => {
    const open = turned[i] ?? i === start;
    return (
      <div key={i} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <button className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg bg-raised border-transparent text-[.85rem] font-medium text-left tabular-nums" aria-expanded={open} onClick={() => setTurned({ ...turned, [i]: !open })}>
          Episodes {block[0].n}–{block.at(-1).n}
          <span className="ml-auto flex items-center gap-2"><Average value={average(block.filter((e) => !hide || seen(e)))} /><span className={`inline-flex transition-transform ${open ? 'rotate-90' : ''}`}><Icon name="chevronRight" /></span></span>
        </button>
        {open && cells(block)}
      </div>
    );
  });
});

const Average = ({ value, small }) => value !== null && (
  <span className={`${CHIP} ${small ? 'h-5 w-8 text-[.72rem]' : 'h-6 w-8 text-[.78rem]'}`} style={paint(value)} title="Average"><span className="sr-only">Average </span>{score(value)}</span>
);

/** A season with everything that belongs to it: one entry, or its parts below each other. */
function Season({ series, group, mine, seen, hide, here, on }) {
  const { parts } = group;
  const single = series.seasons.length === 1;
  const shown = (s) => (s.episodes ?? []).filter((e) => !hide || seen(e));
  const total = parts.reduce((n, s) => n + (s.episodes?.length ?? s.n ?? 0), 0);
  const isMine = (s) => s.id !== null && s.id === mine;
  const lone = parts.length === 1;
  const facts = (s) => [s.n || s.episodes ? count(s.episodes?.length ?? s.n) : null, s.open && 'airing'].filter(Boolean).join(' · ');
  const missing = <p className="m-0 text-muted text-[.85rem]">No ratings on IMDb yet.</p>;
  const cells = (s) => (s.episodes ? <Cells series={series} episodes={s.episodes} seen={seen} hide={hide} here={here?.x === s.x ? here : null} on={on?.extra === undefined && on?.x === s.x ? on : null} mine={isMine(s)} /> : missing);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] content-start gap-2" aria-label={single ? 'Episodes' : group.label} data-mine={parts.some(isMine) || undefined}>
      <header className="flex items-center gap-2">
        <h4 aria-current={(lone && isMine(parts[0])) || undefined} className={`m-0 text-[.95rem] font-bold min-w-0 truncate ${lone && isMine(parts[0]) && !single ? 'text-accent' : ''}`}>
          {single ? 'All episodes' : group.label}{!single && group.name && <span className="font-medium"> · {group.name}</span>}
        </h4>
        <span className="text-muted text-[.8rem] ml-auto whitespace-nowrap">{lone ? facts(parts[0]) : count(total)}</span>
        <Average value={average(parts.flatMap(shown))} />
      </header>
      {lone ? cells(parts[0]) : parts.map((s) => (
        <div key={s.x} className="grid grid-cols-[minmax(0,1fr)] gap-1.5" role="group" aria-label={s.label}>
          <p className="m-0 flex items-center gap-2 text-[.82rem]">
            <span aria-current={isMine(s) || undefined} className={`font-semibold min-w-0 truncate ${isMine(s) ? 'text-accent' : ''}`}>Part {s.part}{s.also && <span className="font-medium"> · {s.also}</span>}</span>
            <span className="text-muted text-[.78rem] ml-auto whitespace-nowrap">{facts(s)}</span>
            <Average value={average(shown(s))} small />
          </p>
          {cells(s)}
        </div>
      ))}
    </section>
  );
}

/** Where a special belongs: with the season it leads into, or after the one it follows. */
function placeOf(series, x) {
  if (series.seasons.length < 2) return null;
  const into = x.of && series.seasons.find((s) => s.id === x.of);
  const text = into ? `part of ${into.label}` : x.after >= 0 && `after ${series.seasons[x.after].label}`;
  return text ? <span className="text-muted text-[.8rem]"> · {text}</span> : null;
}

/** OVAs, specials and recaps: beside the seasons, never counted with them. */
function Extras({ series, mine, seen, hide, on }) {
  if (!series.extras.length) return null;
  return (
    <section className="grid gap-2" aria-label="Specials and OVAs">
      <h4 className="m-0 text-[.95rem] font-bold">Specials and OVAs</h4>
      <ul className="plain grid gap-1.5 m-0">
        {series.extras.map((x, i) => {
          const masked = (e) => hide && !seen(e);
          const title = x.name ?? (x.episodes.length === 1 && !masked(x.episodes[0]) ? x.episodes[0].title : null);
          return (
            <li key={i} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5" data-mine={(x.id !== null && x.id === mine) || undefined}>
              <span className="flex flex-wrap gap-[3px] [&>*]:w-9">
                {x.episodes.map((e) => <Cell key={e.n} e={e} masked={masked(e)} on={e === on} name={whichEpisode(series, e)} />)}
              </span>
              <span className={`text-[.88rem] min-w-0 flex-[1_1_180px] ${x.id !== null && x.id === mine ? 'text-accent font-semibold' : ''}`}>
                {title ?? 'Special'}{placeOf(series, x)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What is pointed at, or the best episode there is to show. It stays in its place, so nothing jumps or hides under a finger. */
function Info({ series, e, masked, best }) {
  const at = e ?? best;
  if (!at) return null;
  const which = whichEpisode(series, at);
  const more = [!e && 'Highest rated', masked ? 'Not watched yet' : at.rating ? `${at.votes.toLocaleString()} votes` : 'Not rated on IMDb yet'].filter(Boolean).join(' · ');
  return (
    <div className="flex items-center gap-3 rounded-xl bg-raised px-3 py-2 min-h-[58px] max-tab:min-h-[78px] sticky top-0 max-tab:top-[env(safe-area-inset-top)] z-2 outline-4 outline-surface" data-info>
      <span className={`${CHIP} w-11 h-9 shrink-0 text-[.95rem] ${masked ? MASK : at.rating ? '' : 'bg-surface text-muted'}`} style={!masked && at.rating ? paint(at.rating) : undefined}>{masked ? '' : at.rating ? score(at.rating) : '–'}</span>
      <div className="grid min-w-0 text-[.85rem] leading-snug [&>*]:truncate">
        <strong>{(!masked && at.title) || which}</strong>
        <span className="text-muted">{!masked && at.title && <>{which}<span className="max-tab:hidden"> · </span></>}<span className="max-tab:block">{more}</span></span>
      </div>
    </div>
  );
}

/** The whole series as one line (Recharts). It breaks at hidden or unrated episodes instead of jumping across them. */
function Line({ series, seen, hide, here }) {
  const groups = series.groups.map((g) => ({ ...g, episodes: g.parts.flatMap((s) => s.episodes ?? []) })).filter((g) => g.episodes.length);
  const all = groups.flatMap((g) => g.episodes);
  if (!all.length) return <p className="muted m-0">Only specials have ratings: they are in the grid.</p>;
  const data = all.map((e, i) => ({ i, e, rating: e.rating && (!hide || seen(e)) ? e.rating : null }));
  const low = Math.min(7, Math.floor(Math.min(...data.filter((d) => d.rating).map((d) => d.rating), 10)));
  const W = Math.max(640, all.length * 7);
  const starts = [];
  let at = 0;
  for (const g of groups) { starts.push({ label: g.label, no: g.no, from: at, mid: at + (g.episodes.length - 1) / 2 }); at += g.episodes.length; }
  const hereAt = here ? all.indexOf(here) : -1;
  const dot = ({ cx, cy, payload }) => (payload.rating && all.length <= 150
    ? <circle key={payload.i} cx={cx} cy={cy} r={4} fill={fill(payload.rating)} stroke="var(--surface)" strokeWidth={1} /> : null);
  return (
    <div className="overflow-auto">
      <div style={{ width: W, height: 230 }} role="img" aria-label="Episode ratings across the series">
        <LineChart width={W} height={230} data={data} margin={{ top: 20, right: 12, bottom: 4, left: -10 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="i" type="number" domain={[0, Math.max(1, all.length - 1)]} ticks={groups.length > 1 ? starts.map((s) => s.mid) : undefined} axisLine={false} tickLine={false}
            tick={{ fontSize: 11, fill: 'var(--muted)' }} tickFormatter={(v) => { if (groups.length < 2) return Math.round(v) + 1; const s = starts.find((x) => x.mid === v); return s ? (groups.length > 8 && s.no ? s.no : s.label) : ''; }} />
          <YAxis domain={[low, 10]} ticks={Array.from({ length: 10 - low + 1 }, (_, i) => low + i)} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
          {starts.slice(1).map((s) => <ReferenceLine key={s.from} x={s.from - 0.5} stroke="var(--line)" strokeWidth={2} />)}
          {hereAt >= 0 && <ReferenceLine x={hereAt} stroke="var(--accent)" strokeDasharray="4 3" label={{ value: 'You are here', position: hereAt > all.length * 0.85 ? 'insideTopRight' : 'insideTopLeft', fill: 'var(--accent)', fontSize: 11, fontWeight: 700 }} />}
          <Tooltip cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }} content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload;
            return d && d.rating ? <div className="rounded-xl border border-line bg-surface px-3 py-1.5 text-[13px] text-fg shadow-card">{[whichEpisode(series, d.e, true), d.e.title, about(d.e)].filter(Boolean).join(' · ')}</div> : null;
          }} />
          <RLine dataKey="rating" stroke="var(--accent)" strokeWidth={2} connectNulls={false} dot={dot} activeDot={{ r: 6 }} isAnimationActive={false} />
        </LineChart>
      </div>
    </div>
  );
}

const Frame = ({ title, children }) => (
  <section className="ep-ratings @container relative my-[18px] mx-0 grid grid-cols-[minmax(0,1fr)] gap-3" aria-label="Episode ratings">{title ?? <h3 className="m-0">Episode ratings</h3>}{children}</section>
);

/** IMDb ratings of every episode of the series a show belongs to: one season after the other, as MyAnimeList has them. */
export default function EpisodeRatings({ id, item, items }) {
  const [state, setState] = useState({ status: 'loading' });
  const [view, setView] = useState(() => pref.get('ep-view') || 'grid');
  const [hide, setHide] = useState(() => pref.get('ep-spoilers') !== 'show');
  const [at, setAt] = useState(null); // which episode is pointed at, by its key: the list may be read again meanwhile
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    setAt(null);
    let timer;
    // The server reads English names a little at a time on long series: ask again until it is finished.
    const load = (tries, force) => getEpisodeRatings(id, force).then((data) => {
      if (!live) return;
      setState({ status: 'ok', data });
      if (data.partial && tries < 12) timer = setTimeout(() => load(tries + 1, true), 1200);
    }, (e) => live && setState((s) => (s.status === 'ok' ? s : { status: 'error', error: e.message })));
    load(0, false);
    return () => { live = false; clearTimeout(timer); };
  }, [id]);

  const { data } = state;
  const series = useMemo(() => readSeries(data), [data]);
  const seen = useMemo(() => seenTest(series, item, items), [series, item, items]);
  const here = useMemo(() => hereOf(series, item), [series, item]);
  const all = useMemo(() => [...series.seasons.flatMap((s) => s.episodes ?? []), ...series.extras.flatMap((x) => x.episodes)], [series]);
  const on = useMemo(() => (at ? all.find((e) => keyOf(e) === at) ?? null : null), [all, at]);
  const point = useCallback((ev) => { const key = ev.target.closest?.('[data-ep]')?.dataset.ep; if (key) setAt(key); }, []);

  if (state.status === 'loading') return <Frame><p className="muted" role="status">Loading IMDb ratings…</p></Frame>;
  if (state.status === 'error') return <Frame><p className="muted">{state.error}</p></Frame>;
  if (!data.found || !all.some((e) => e.rating)) return <Frame><p className="muted">IMDb has no episode ratings linked to this show.</p></Frame>;

  const hidden = hide ? all.filter((e) => !seen(e)).length : 0;
  const best = all.reduce((b, e) => (e.rating && (!hide || seen(e)) && !(b?.rating >= e.rating) ? e : b), null);
  const choose = (key, value, set) => { set(value); pref.set(key, typeof value === 'boolean' ? (value ? 'hide' : 'show') : value); };
  const mine = String(id);
  const props = { series, mine, seen, hide, here, on };
  // IMDb has some seasons under a title of their own.
  const source = [...series.seasons, ...series.extras].find((s) => s.id === mine)?.from ?? data;

  return (
    <Frame title={(
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="m-0 mr-auto">Episode ratings</h3>
        <span className="segmented" role="group" aria-label="Chart">
          {[['grid', 'Grid'], ['line', 'Line']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => choose('ep-view', v, setView)}>{t}</button>)}
        </span>
        <span className="segmented" role="group" aria-label="Spoilers">
          {[[true, 'Hide unwatched'], [false, 'Show all']].map(([v, t]) => <button key={t} aria-pressed={hide === v} onClick={() => choose('ep-spoilers', v, setHide)}>{t}</button>)}
        </span>
      </div>
    )}>
      {hidden > 0 && <p className="muted text-[.85rem] m-0">{hidden === 1 ? '1 episode you have not watched is hidden.' : `${hidden.toLocaleString()} episodes you have not watched are hidden.`}</p>}
      {view === 'grid' ? (
        <>
          <Info series={series} e={on} masked={!!on && hide && !seen(on)} best={best} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5" onPointerOver={point} onPointerDown={point} onPointerLeave={(ev) => { if (ev.pointerType === 'mouse') setAt(null); }}>
            {series.groups.map((g) => <Season key={g.parts[0].x} group={g} {...props} />)}
            <Extras {...props} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[.75rem] text-muted [&_span]:w-6 [&_span]:h-3 [&_span]:rounded-[3px] [&_span]:inline-block" aria-hidden="true">
            {LOW} or lower <span className="w-[140px]! max-tab:w-20!" style={{ background: SCALE }} /> {HIGH} and up
            {hidden > 0 && <b className="font-normal inline-flex items-center gap-1.5 whitespace-nowrap"><span className={MASK} /> not watched yet</b>}
          </div>
        </>
      ) : <Line series={series} seen={seen} hide={hide} here={here} />}
      <p className="muted text-[.75rem] m-0">
        Ratings from <a href={`https://www.imdb.com/title/${source.imdb}/episodes/`} target="_blank" rel="noreferrer">IMDb</a>{source.title ? ` (${source.title})` : ''}, updated daily
        {data.updatedAt ? `, last on ${new Date(data.updatedAt).toLocaleDateString()}` : ''}. Seasons as on MyAnimeList. Information courtesy of IMDb (www.imdb.com). Used with permission.
      </p>
    </Frame>
  );
}
