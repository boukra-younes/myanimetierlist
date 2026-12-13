import { computeStats } from "../lib/stats.js";
import MetadataButton from "./MetadataButton.jsx";

const num = (v) => (v === null ? "—" : v.toFixed(2));

/** Horizontal bars with the value written beside each one, so nothing depends on colour or hover. */
function Bars({ rows, label }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key ?? r.label}>
          <span className="bar-label">{r.swatch && <i style={{ background: r.swatch }} aria-hidden="true" />}{r.label}</span>
          <span className="bar-track" aria-hidden="true"><span style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <span className="bar-value">{r.text ?? r.count}</span>
        </li>
      ))}
    </ul>
  );
}

const Tile = ({ label, value, note }) => (
  <div className="tile"><span className="hint">{label}</span><b>{value}</b>{note && <span className="hint">{note}</span>}</div>
);

function Titles({ title, group }) {
  return (
    <div className="panel">
      <h2>{title}{group.score !== null && ` (${group.score}/10)`}</h2>
      {!group.items.length ? <p className="hint">No scored shows yet.</p> : (
        <>
          <ul className="title-list">{group.items.slice(0, 8).map((i) => <li key={i.id}>{i.title}</li>)}</ul>
          {group.items.length > 8 && <p className="hint">and {group.items.length - 8} more with the same score</p>}
        </>
      )}
    </div>
  );
}

export default function StatsView({ list, dispatch }) {
  const s = computeStats(list);
  if (!s.total) return <section className="panel"><h2>Statistics</h2><p className="hint">Load your list in the Editor to see statistics.</p></section>;
  return (
    <section className="stack">
      <h2>Statistics · {list.title}</h2>
      <div className="tiles">
        <Tile label="Total anime" value={s.total} />
        <Tile label="Ranked" value={s.ranked} />
        <Tile label="Unranked" value={s.unranked} />
        <Tile label="Average MAL score" value={num(s.averageScore)} note={`your scores · ${s.scoredCount} of ${s.total} scored`} />
      </div>
      <div className="stat-grid">
        <div className="panel">
          <h2>Anime per tier</h2>
          <p className="hint">Count and share of ranked anime</p>
          <Bars label="Anime per tier" rows={s.tiers.map((t) => ({ key: t.id, label: t.name, swatch: t.color, count: t.count, text: `${t.count} · ${t.percent.toFixed(1)}%` }))} />
        </div>
        <div className="panel">
          <h2>Average score per tier</h2>
          <p className="hint">Unscored shows are left out</p>
          <Bars label="Average score per tier" rows={s.tiers.map((t) => ({ key: t.id, label: t.name, swatch: t.color, count: t.averageScore || 0, text: t.averageScore === null ? "—" : `${num(t.averageScore)} (${t.scoredCount})` }))} />
        </div>
        <Titles title="Highest rated" group={s.highest} />
        <Titles title="Lowest rated" group={s.lowest} />
        <div className="panel"><h2>Status</h2><Bars label="Status distribution" rows={s.statuses} /></div>
        <div className="panel">
          <h2>Genres</h2>
          <p className="hint">Known for {s.genreKnown} of {s.total}. A show can have several.</p>
          {s.genres.length ? <Bars label="Genre distribution" rows={s.genres.slice(0, 15)} /> : <p className="hint">No genre data yet.</p>}
        </div>
        <div className="panel">
          <h2>Release year</h2>
          <p className="hint">Known for {s.yearKnown} of {s.total}</p>
          {s.years.length ? <Bars label="Release year distribution" rows={s.years} /> : <p className="hint">No year data yet.</p>}
        </div>
      </div>
      <MetadataButton list={list} dispatch={dispatch} />
    </section>
  );
}
