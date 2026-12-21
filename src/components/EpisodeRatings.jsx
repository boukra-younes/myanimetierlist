import { useEffect, useRef, useState } from 'react';
import { getEpisodeRatings } from '../lib/anilist.js';
import { bySeason, hereOf, seenTest } from '../lib/episodes.js';
import { pref } from '../lib/storage.js';
import { CartesianGrid, Line as RLine, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';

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
const SCALE = `linear-gradient(90deg, ${STOPS.map(([at, c]) => `rgb(${c.join(',')}) ${Math.round(((at - LOW) / (HIGH - LOW)) * 100)}%`).join(', ')})`;
const label = (e) => `S${e.season} E${e.n}${e.title && !/^Episode #?\d/.test(e.title) ? ` · ${e.title}` : ''}`;
const about = (e) => (e.rating ? `${e.rating.toFixed(1)}/10 on MyAnimeList` : 'Not rated on MyAnimeList yet');

const MASK = '[background:repeating-linear-gradient(135deg,var(--raised)_0_4px,var(--line)_4px_8px)]';
const SCROLL = 'overflow-auto max-h-[460px] mt-2.5 rounded-[10px]';

function Cell({ e, hide, seen, here, tip }) {
  const masked = hide && !seen(e.season, e.n);
  return (
    <span
      className={`ep w-11 h-7 rounded grid place-items-center text-[.76rem] font-semibold tabular-nums cursor-default${masked ? ` ${MASK}` : ''}${e === here ? ' outline-2 outline-accent outline-offset-1' : ''}${!e.rating && !masked ? ' bg-raised text-muted' : ''}`}
      style={!masked && e.rating ? { background: fill(e.rating), color: ink(e.rating) } : undefined}
      onMouseMove={(ev) => tip(ev, masked ? `S${e.season} E${e.n} · not watched yet` : `${label(e)} · ${about(e)}`)}
      onMouseLeave={() => tip(null)}
      aria-label={masked ? `Season ${e.season} episode ${e.n}, hidden` : `Season ${e.season} episode ${e.n}, ${about(e)}`}
    >{masked ? '' : e.rating ? e.rating.toFixed(1) : '–'}</span>
  );
}

/** Seasons as columns: the classic grid, for series that are not too tall. */
function Columns({ seasons, current, ...rest }) {
  const rows = Math.max(...seasons.map((s) => s.episodes.length));
  return (
    <div className={SCROLL}>
      <table className="border-separate border-spacing-0.5 [&_th]:text-[.72rem] [&_th]:text-muted [&_th]:font-semibold [&_th]:py-0.5 [&_th]:px-1 [&_th]:sticky [&_th]:bg-surface [&_thead_th]:top-0 [&_thead_th]:z-2 [&_tbody_th]:left-0 [&_tbody_th]:z-1 [&_tbody_th]:text-right [&_thead_th.mine]:text-accent [&_td]:p-0">
        <thead><tr><th scope="col"><span className="sr-only">Episode</span></th>{seasons.map((s) => <th key={s.season} scope="col" className={s.season === current ? 'mine' : ''} title={s.title ?? undefined}>S{s.season}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              <th scope="row">E{i + 1}</th>
              {seasons.map((s) => <td key={s.season}>{s.episodes[i] && <Cell e={s.episodes[i]} {...rest} />}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Seasons as rows of small cells that wrap: long series stay wide instead of a thousand rows tall. */
function Flow({ seasons, current, ...rest }) {
  const average = (s) => { const r = s.episodes.filter((e) => e.rating && (!rest.hide || rest.seen(e.season, e.n))).map((e) => e.rating); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0; };
  return (
    <div className={`${SCROLL} grid gap-3.5 [&_h4]:mt-0 [&_h4]:mx-0 [&_h4]:mb-1.5 [&_h4]:text-[.85rem] [&_h4]:sticky [&_h4]:left-0 [&_h4.mine]:text-accent [&_h4_.muted]:font-medium [&_h4_.muted]:ml-1.5 [&_.ep]:w-9 [&_.ep]:h-[26px] [&_.ep]:text-[.7rem]`}>
      {seasons.map((s) => (
        <section key={s.season} aria-label={`Season ${s.season}`}>
          <h4 className={s.season === current ? 'mine' : ''}>Season {s.season} <span className="muted">{s.episodes.length} episodes{average(s) ? ` · average ${average(s).toFixed(1)}` : ''}</span></h4>
          <div className="flex flex-wrap gap-0.5">{s.episodes.map((e) => <Cell key={e.n} e={e} {...rest} />)}</div>
        </section>
      ))}
    </div>
  );
}

function Grid(props) {
  const rows = Math.max(...props.seasons.map((s) => s.episodes.length));
  // Columns suit several short seasons. One or two seasons, or long ones, read better as wrapping rows
  // than as a tall column you have to scroll.
  const n = props.seasons.length;
  return n >= 3 && n <= 14 && rows <= 14 ? <Columns {...props} /> : <Flow {...props} />;
}

/** The whole series as one line (Recharts). It breaks at hidden or unrated episodes instead of jumping across them. */
function Line({ seasons, seen, hide, here }) {
  const all = seasons.flatMap((s) => s.episodes);
  const data = all.map((e, i) => ({ i, e, rating: e.rating && (!hide || seen(e.season, e.n)) ? e.rating : null }));
  const rated = data.filter((d) => d.rating);
  const low = Math.min(7, Math.floor(Math.min(...rated.map((d) => d.rating), 10)));
  const W = Math.max(640, all.length * 7);
  const starts = [];
  let at = 0;
  for (const s of seasons) { starts.push({ season: s.season, from: at, mid: at + (s.episodes.length - 1) / 2 }); at += s.episodes.length; }
  const hereAt = here ? all.indexOf(here) : -1;
  const dot = ({ cx, cy, payload }) => (payload.rating && all.length <= 150
    ? <circle key={payload.i} cx={cx} cy={cy} r={4} fill={fill(payload.rating)} stroke="var(--surface)" strokeWidth={1} /> : null);
  return (
    <div className={SCROLL}>
      <div style={{ width: W, height: 230 }} role="img" aria-label="Episode ratings across the series">
        <LineChart width={W} height={230} data={data} margin={{ top: 20, right: 12, bottom: 4, left: -10 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="i" type="number" domain={[0, Math.max(1, all.length - 1)]} ticks={starts.map((s) => s.mid)} axisLine={false} tickLine={false}
            tick={{ fontSize: 11, fill: 'var(--muted)' }} tickFormatter={(v) => { const s = starts.find((x) => x.mid === v); return s ? (seasons.length > 12 ? s.season : `Season ${s.season}`) : ''; }} />
          <YAxis domain={[low, 10]} ticks={Array.from({ length: 10 - low + 1 }, (_, i) => low + i)} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
          {starts.slice(1).map((s) => <ReferenceLine key={s.season} x={s.from - 0.5} stroke="var(--line)" strokeWidth={2} />)}
          {hereAt >= 0 && <ReferenceLine x={hereAt} stroke="var(--accent)" strokeDasharray="4 3" label={{ value: 'You are here', position: hereAt > all.length * 0.85 ? 'insideTopRight' : 'insideTopLeft', fill: 'var(--accent)', fontSize: 11, fontWeight: 700 }} />}
          <Tooltip cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }} content={({ active, payload }) => {
            const d = active && payload?.[0]?.payload;
            return d && d.rating ? <div className="rounded-xl border border-line bg-surface px-3 py-1.5 text-[13px] text-fg shadow-card">{`${label(d.e)} · ${about(d.e)}`}</div> : null;
          }} />
          <RLine dataKey="rating" stroke="var(--accent)" strokeWidth={2} connectNulls={false} dot={dot} activeDot={{ r: 6 }} isAnimationActive={false} />
        </LineChart>
      </div>
    </div>
  );
}

/** MyAnimeList scores of every episode of the series a show belongs to (out of 10), like a series graph. */
export default function EpisodeRatings({ id, item }) {
  const [state, setState] = useState({ status: 'loading' });
  const [view, setView] = useState(() => pref.get('ep-view') || 'grid');
  const [hide, setHide] = useState(() => pref.get('ep-spoilers') !== 'show');
  const [tipState, setTip] = useState(null);
  const box = useRef(null);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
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

  if (state.status === 'loading') return <section className="ep-ratings relative my-[18px] mx-0" aria-label="Episode ratings"><h3>Episode ratings</h3><p className="muted" role="status">Loading MyAnimeList ratings…</p></section>;
  if (state.status === 'error') return <section className="ep-ratings relative my-[18px] mx-0" aria-label="Episode ratings"><h3>Episode ratings</h3><p className="muted">{state.error}</p></section>;
  const { data } = state;
  if (!data.found || !data.episodes?.length) return <section className="ep-ratings relative my-[18px] mx-0" aria-label="Episode ratings"><h3>Episode ratings</h3><p className="muted">{data.unavailable ? 'MyAnimeList could not be reached just now. Try again in a minute.' : 'MyAnimeList has no episode scores for this show yet.'}</p></section>;

  const seasons = bySeason(data.episodes).map((s) => ({ ...s, title: data.seasons?.find((x) => x.season === s.season)?.title ?? null }));
  const seen = seenTest(seasons, item, data.season);
  const here = hereOf(seasons, item, seen);
  const hiddenCount = hide ? seasons.reduce((n, s) => n + s.episodes.filter((e) => !seen(e.season, e.n)).length, 0) : 0;
  const tip = (ev, text) => {
    if (!ev || !text) return setTip(null);
    const r = box.current.getBoundingClientRect();
    setTip({ text, left: ev.clientX - r.left + 12, top: ev.clientY - r.top + 12 });
  };
  const choose = (key, value, set) => { set(value); pref.set(key, typeof value === 'boolean' ? (value ? 'hide' : 'show') : value); };

  return (
    <section className="ep-ratings relative my-[18px] mx-0" aria-label="Episode ratings" ref={box}>
      <div className="row justify-between items-center [&_h3]:m-0 [&_h3_.muted]:font-medium [&_h3_.muted]:text-[.85rem] [&_h3_.muted]:ml-1.5">
        <h3>Episode ratings <span className="muted">out of 10</span></h3>
        <span className="segmented" role="group" aria-label="Chart">
          {[['grid', 'Grid'], ['line', 'Line']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => choose('ep-view', v, setView)}>{t}</button>)}
        </span>
        <span className="segmented" role="group" aria-label="Spoilers">
          {[[true, 'Hide unwatched'], [false, 'Show all']].map(([v, t]) => <button key={t} aria-pressed={hide === v} onClick={() => choose('ep-spoilers', v, setHide)}>{t}</button>)}
        </span>
      </div>
      {hiddenCount > 0 && <p className="muted text-[.85rem] mt-1.5 mx-0 mb-0">{hiddenCount} episodes you have not watched are hidden.</p>}
      {view === 'grid'
        ? <Grid seasons={seasons} seen={seen} hide={hide} here={here} current={data.season} tip={tip} />
        : <Line seasons={seasons} seen={seen} hide={hide} here={here} />}
      {view === 'grid' && (
        <div className="flex flex-wrap items-center gap-1.5 text-[.75rem] text-muted mt-2.5 [&_span]:w-6 [&_span]:h-3 [&_span]:rounded-[3px] [&_span]:inline-block" aria-hidden="true">
          {LOW} or lower <span className="w-[140px]!" style={{ background: SCALE }} /> {HIGH} and up
          {hide && <><span className="[background:repeating-linear-gradient(135deg,var(--raised)_0_4px,var(--line)_4px_8px)]" /> not watched yet</>}
        </div>
      )}
      {data.seasons?.length > 0 && (
        <ul className="list-none p-0 mt-3 mb-0 grid gap-1 text-[.8rem]" aria-label="Season scores">
          {data.seasons.map((s) => (
            <li key={s.season} className={`flex flex-wrap gap-x-2.5 ${s.season === data.season ? 'text-accent font-semibold' : ''}`}>
              <span className="font-semibold">S{s.season}</span>
              <span className="min-w-0 truncate max-w-[22em]">{s.title}</span>
              <span className="text-muted">MyAnimeList <b className="text-fg">{s.mal ? s.mal.toFixed(2) : '–'}</b></span>
              <span className="text-muted">AniList <b className="text-fg">{s.anilist ? s.anilist.toFixed(1) : '–'}</b></span>
            </li>
          ))}
        </ul>
      )}
      <p className="muted text-[.75rem] mt-2">
        Episode scores from <a href={`https://myanimelist.net/anime/${data.malId}/_/episode`} target="_blank" rel="noreferrer">MyAnimeList</a> episode polls (1 to 5, shown doubled), season scores from MyAnimeList and AniList. Updated weekly.
      </p>
      {tipState && <div className="absolute pointer-events-none z-5 bg-brand text-on-brand py-1.5 px-2.5 rounded-lg text-[.8rem] max-w-[260px]" style={{ left: tipState.left, top: tipState.top }}>{tipState.text}</div>}
    </section>
  );
}
