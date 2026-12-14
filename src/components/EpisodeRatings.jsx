import { useEffect, useRef, useState } from 'react';
import { getEpisodeRatings } from '../lib/anilist.js';
import { bySeason, hereOf, seenTest } from '../lib/episodes.js';
import { pref } from '../lib/storage.js';

// One blue, light to dark: a low rating is pale, a high one deep.
const RAMP = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e'];
const LOW = 6.5, HIGH = 9.5;
const step = (r) => Math.max(0, Math.min(RAMP.length - 1, Math.round(((r - LOW) / (HIGH - LOW)) * (RAMP.length - 1))));
const fill = (r) => RAMP[step(r)];
const ink = (r) => (step(r) >= 6 ? '#fff' : '#17171a');
const label = (e) => `S${e.season} E${e.n}${e.title && !/^Episode #?\d/.test(e.title) ? ` · ${e.title}` : ''}`;
const about = (e) => (e.rating ? `${e.rating.toFixed(1)} from ${e.votes.toLocaleString()} votes` : 'Not rated on IMDb yet');

function Grid({ seasons, seen, hide, here, current, tip }) {
  const rows = Math.max(...seasons.map((s) => s.episodes.length));
  const hidden = (e) => hide && !seen(e.season, e.n);
  return (
    <div className="ep-scroll">
      <table className="ep-grid">
        <thead><tr><th scope="col"><span className="sr">Episode</span></th>{seasons.map((s) => <th key={s.season} scope="col" className={s.season === current ? 'mine' : ''}>S{s.season}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              <th scope="row">E{i + 1}</th>
              {seasons.map((s) => {
                const e = s.episodes[i];
                if (!e) return <td key={s.season} />;
                const masked = hidden(e);
                return (
                  <td key={s.season}>
                    <span
                      className={`ep${masked ? ' masked' : ''}${e === here ? ' here' : ''}${!e.rating && !masked ? ' unrated' : ''}`}
                      style={!masked && e.rating ? { background: fill(e.rating), color: ink(e.rating) } : undefined}
                      onMouseMove={(ev) => tip(ev, masked ? `S${e.season} E${e.n} · not watched yet` : `${label(e)} · ${about(e)}`)}
                      onMouseLeave={() => tip(null)}
                      aria-label={masked ? `Season ${e.season} episode ${e.n}, hidden` : `Season ${e.season} episode ${e.n}, ${about(e)}`}
                    >{masked ? '' : e.rating ? e.rating.toFixed(1) : '–'}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Line({ seasons, seen, hide, here, tip }) {
  const all = seasons.flatMap((s) => s.episodes);
  const shown = all.filter((e) => e.rating && (!hide || seen(e.season, e.n)));
  const W = Math.max(640, all.length * 7), H = 220, L = 34, R = 12, T = 18, B = 28;
  const low = Math.min(7, Math.floor(Math.min(...shown.map((e) => e.rating), 10)));
  const x = (i) => L + (all.length < 2 ? 0 : (i * (W - L - R)) / (all.length - 1));
  const y = (r) => T + ((10 - r) * (H - T - B)) / (10 - low);
  const index = new Map(all.map((e, i) => [e, i]));
  const seasonStarts = [];
  let at = 0;
  for (const s of seasons) { seasonStarts.push([s.season, at, at + s.episodes.length - 1]); at += s.episodes.length; }
  // A path breaks at hidden or unrated episodes instead of jumping across them.
  let d = '', open = false;
  for (const e of all) {
    const on = e.rating && (!hide || seen(e.season, e.n));
    if (on) { d += `${open ? 'L' : 'M'}${x(index.get(e)).toFixed(1)},${y(e.rating).toFixed(1)}`; open = true; } else open = false;
  }
  const ticks = Array.from({ length: 10 - low + 1 }, (_, i) => low + i);
  const near = (ev) => {
    const box = ev.currentTarget.getBoundingClientRect();
    const px = ((ev.clientX - box.left) / box.width) * W;
    let best = null;
    for (const e of shown) if (!best || Math.abs(x(index.get(e)) - px) < Math.abs(x(index.get(best)) - px)) best = e;
    return best;
  };
  const [hover, setHover] = useState(null);
  return (
    <div className="ep-scroll">
      <svg className="ep-line" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Episode ratings across the series"
        onMouseMove={(ev) => { const e = near(ev); setHover(e); tip(e && ev, e && `${label(e)} · ${about(e)}`); }}
        onMouseLeave={() => { setHover(null); tip(null); }}>
        {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="gridline" /><text x={L - 8} y={y(v) + 4} textAnchor="end" className="axis">{v}</text></g>)}
        {seasonStarts.map(([s, from, to], i) => (
          <g key={s}>
            {i > 0 && <line x1={x(from) - 3} x2={x(from) - 3} y1={T} y2={H - B} className="divider" />}
            <text x={(x(from) + x(to)) / 2} y={H - 8} textAnchor="middle" className="axis">{seasons.length > 12 ? s : `Season ${s}`}</text>
          </g>
        ))}
        <path d={d} className="trend" />
        {all.length <= 150 && shown.map((e) => <circle key={`${e.season}:${e.n}`} cx={x(index.get(e))} cy={y(e.rating)} r="4" className="point" />)}
        {here && <g><line x1={x(index.get(here))} x2={x(index.get(here))} y1={T} y2={H - B} className="here-line" />{(() => { const hx = x(index.get(here)); const flip = hx > W - 90; return <text x={flip ? hx - 5 : hx + 5} y={T - 4} textAnchor={flip ? 'end' : 'start'} className="here-text">You are here</text>; })()}</g>}
        {hover && <circle cx={x(index.get(hover))} cy={y(hover.rating)} r="6" className="point hover" />}
      </svg>
    </div>
  );
}

/** IMDb ratings of every episode of the series a show belongs to, like a series graph. */
export default function EpisodeRatings({ id, item }) {
  const [state, setState] = useState({ status: 'loading' });
  const [view, setView] = useState(() => pref.get('ep-view') || 'grid');
  const [hide, setHide] = useState(() => pref.get('ep-spoilers') !== 'show');
  const [tipState, setTip] = useState(null);
  const box = useRef(null);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    getEpisodeRatings(id).then((data) => live && setState({ status: 'ok', data }), (e) => live && setState({ status: 'error', error: e.message }));
    return () => { live = false; };
  }, [id]);

  if (state.status === 'loading') return <section className="ep-ratings" aria-label="Episode ratings"><h3>Episode ratings</h3><p className="muted" role="status">Loading IMDb ratings…</p></section>;
  if (state.status === 'error') return <section className="ep-ratings" aria-label="Episode ratings"><h3>Episode ratings</h3><p className="muted">{state.error}</p></section>;
  const { data } = state;
  if (!data.found || !data.episodes?.length) return <section className="ep-ratings" aria-label="Episode ratings"><h3>Episode ratings</h3><p className="muted">IMDb has no episode ratings linked to this show.</p></section>;

  const seasons = bySeason(data.episodes);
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
    <section className="ep-ratings" aria-label="Episode ratings" ref={box}>
      <div className="row ep-head">
        <h3>Episode ratings {data.title && <span className="muted">{data.title} on IMDb</span>}</h3>
        <span className="segmented" role="group" aria-label="Chart">
          {[['grid', 'Grid'], ['line', 'Line']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => choose('ep-view', v, setView)}>{t}</button>)}
        </span>
        <span className="segmented" role="group" aria-label="Spoilers">
          {[[true, 'Hide unwatched'], [false, 'Show all']].map(([v, t]) => <button key={t} aria-pressed={hide === v} onClick={() => choose('ep-spoilers', v, setHide)}>{t}</button>)}
        </span>
      </div>
      {hiddenCount > 0 && <p className="muted ep-note">{hiddenCount} episodes you have not watched are hidden.</p>}
      {view === 'grid'
        ? <Grid seasons={seasons} seen={seen} hide={hide} here={here} current={data.season} tip={tip} />
        : <Line seasons={seasons} seen={seen} hide={hide} here={here} tip={tip} />}
      {view === 'grid' && (
        <div className="ep-key" aria-hidden="true">
          <span style={{ background: fill(LOW) }} /> {LOW} or lower <span style={{ background: fill(8) }} /> 8 <span style={{ background: fill(HIGH) }} /> {HIGH} and up
          {hide && <><span className="masked-key" /> not watched yet</>}
        </div>
      )}
      <p className="muted ep-credit">
        Ratings from <a href={`https://www.imdb.com/title/${data.imdb}/episodes/`} target="_blank" rel="noreferrer">IMDb</a>, updated daily
        {data.updatedAt ? ` (last ${new Date(data.updatedAt).toLocaleDateString()})` : ''}. Information courtesy of IMDb (www.imdb.com). Used with permission.
      </p>
      {tipState && <div className="ep-tip" style={{ left: tipState.left, top: tipState.top }}>{tipState.text}</div>}
    </section>
  );
}
