import { useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { MIN_RANKED, MIN_TIERS, collection, insights, ranking, uniqueItems } from '../lib/stats.js';

const SHOWN = 10;
const fixed = (v) => (v === null ? '—' : v.toFixed(1));
const percent = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '0%');

function Panel({ title, about, children }) {
  return <section className="panel stat"><h2>{title}</h2><p className="muted">{about}</p>{children}</section>;
}

// Horizontal bars with every value written out; a row is a button when it can drill down.
function Bars({ rows, onPick }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const Tag = onPick ? 'button' : 'div';
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.key}>
          <Tag className="bar-row" {...(onPick ? { onClick: () => onPick(r.key), title: `Show ${r.label} in the Library` } : {})}>
            <span className="bar-label">{r.label}</span>
            <span className="bar-track" aria-hidden="true"><i style={{ width: `${(r.value / max) * 100}%`, background: r.color }} /></span>
            <span className="bar-value">{r.text}</span>
          </Tag>
        </li>
      ))}
    </ul>
  );
}

function Counted({ data, label = String, filter, drill }) {
  if (!data.length) return <p>No data yet.</p>;
  return (
    <>
      <Bars rows={data.slice(0, SHOWN).map((d) => ({ key: d.key, label: label(d.key), value: d.count, text: d.count }))} onPick={drill && ((key) => drill({ [filter]: String(key) }))} />
      {data.length > SHOWN && <p className="muted">{data.length - SHOWN} smaller entries not shown.</p>}
    </>
  );
}

function Donut({ statuses, total, drill }) {
  const R = 40, C = 2 * Math.PI * R;
  const present = statuses.filter((s) => s.count);
  let offset = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 100 100" role="img" aria-label={present.map((s) => `${STATUS_LABELS[s.key]} ${s.count}`).join(', ')}>
        {present.map((s) => {
          const length = (s.count / total) * C;
          const gap = present.length > 1 ? 1.2 : 0;
          const arc = (
            <circle key={s.key} r={R} cx="50" cy="50" fill="none" strokeWidth="14" className={`st-${s.key}`}
              strokeDasharray={`${Math.max(0.5, length - gap)} ${C}`} strokeDashoffset={-offset} transform="rotate(-90 50 50)">
              <title>{`${STATUS_LABELS[s.key]}: ${s.count} (${percent(s.count, total)})`}</title>
            </circle>
          );
          offset += length;
          return arc;
        })}
      </svg>
      <ul className="plain">
        {statuses.map((s) => (
          <li key={s.key}>
            <button className="legend" disabled={!drill || !s.count} onClick={() => drill({ status: s.key })}>
              <i className={`st-${s.key}`} aria-hidden="true" /> {STATUS_LABELS[s.key]}: {s.count} ({percent(s.count, total)})
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Histogram({ data, drill }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <ol className="histogram">
      {data.map((d) => (
        <li key={d.key}>
          <button disabled={!drill || !d.count} onClick={() => drill({ score: `=${d.key}` })} aria-label={`Score ${d.key}: ${d.count} anime`} title={`Score ${d.key}: ${d.count} anime`}>
            <span>{d.count}</span>
            <i style={{ height: `${(d.count / max) * 100}px` }} />
            <b>{d.key}</b>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Insights({ list }) {
  const found = insights(list);
  if (!found) return <Panel title="Insights" about={`Observations appear once at least ${MIN_RANKED} shows are ranked and there are at least ${MIN_TIERS} tiers.`} />;
  const gaps = (title, rows) => (
    <div>
      <h3>{title}</h3>
      {rows.length
        ? <ul>{rows.map((g) => <li key={g.item.id}>{g.item.title} — tier {g.tier}, score {g.item.score}</li>)}</ul>
        : <p className="muted">{found.scored < MIN_RANKED ? `Needs ${MIN_RANKED} ranked shows with a score.` : 'No clear cases.'}</p>}
    </div>
  );
  const sides = [[`Top ${found.third} tier(s)`, found.top], [`Bottom ${found.third} tier(s)`, found.bottom]];
  return (
    <Panel title="Insights" about="Descriptions of this ranking, not judgements. Higher or lower compares a show’s place among your tiers with its place among your scores.">
      <div className="tool-grid">
        {gaps('Ranked higher than its score suggests', found.higher)}
        {gaps('Ranked lower than its score suggests', found.lower)}
        {sides.map(([title, s]) => (
          <div key={title}>
            <h3>{title}</h3>
            <p>{s.count ? `${s.count} shows, average score ${fixed(s.average)}` : 'No shows there.'}</p>
            {s.genres.length > 0 && <p className="muted">Common genres: {s.genres.map((g) => `${g.key} (${g.count})`).join(', ')}</p>}
          </div>
        ))}
        <div>
          <h3>Decades by average tier</h3>
          {found.decades.length
            ? <ul>{found.decades.map((d) => <li key={d.key}>{d.key}s: tier {fixed(d.tier)} on average ({d.count} shows; 1 is the top)</li>)}</ul>
            : <p className="muted">Needs 3 ranked shows with a known year in one decade.</p>}
        </div>
      </div>
    </Panel>
  );
}

export default function Stats({ ws, activeId, onDrill }) {
  const [scope, setScope] = useState('one');
  const [listId, setListId] = useState(activeId);
  const lists = Object.values(ws.lists);
  const list = ws.lists[listId] ?? ws.lists[activeId];
  const one = scope === 'one';
  const items = one ? Object.values(list.items) : uniqueItems(lists);
  const data = collection(items);
  const rank = one ? ranking(list) : null;
  const drill = one ? (filters) => onDrill(list.id, filters) : null;
  const metadata = `${data.withMetadata} of ${data.total} shows have details. “Fetch missing details” in the Library fills the rest.`;
  const tiles = [
    ['Total anime', data.total],
    ...(one ? [['Ranked', `${rank.ranked} (${percent(rank.ranked, data.total)})`], ['Unranked', data.total - rank.ranked]] : []),
    ['Average MAL score', fixed(data.average), `${data.scored} of ${data.total} scored`],
  ];

  return (
    <>
      <h1>Statistics</h1>
      <div className="row">
        <span className="segmented" role="group" aria-label="Scope">
          <button aria-pressed={one} onClick={() => setScope('one')}>This tier list</button>
          <button aria-pressed={!one} onClick={() => setScope('all')}>All my lists ({lists.length})</button>
        </span>
        {one && <select value={list.id} onChange={(e) => setListId(e.target.value)} aria-label="List">{lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select>}
      </div>
      <p className="muted">{one ? 'Click a bar, tier, genre or status to see those shows in the Library.' : 'Each show is counted once. Tiers differ between lists, so ranking figures are left out.'}</p>

      {!data.total ? <p className="panel">Nothing to count yet. Import anime in the Editor.</p> : (
        <>
          <ul className="tiles">
            {tiles.map(([label, value, note]) => <li key={label} className="panel"><span>{label}</span><strong>{value}</strong>{note && <small className="muted">{note}</small>}</li>)}
          </ul>
          <div className="stat-grid">
            <Panel title="Watching status" about="Your MyAnimeList status for each show.">
              <Donut statuses={data.statuses} total={data.total} drill={drill} />
            </Panel>
            {one && (
              <>
                <Panel title="Anime per tier" about="Count and share of ranked shows in each tier.">
                  <Bars rows={rank.tiers.map((t) => ({ key: t.id, label: t.name, value: t.count, color: t.color, text: `${t.count} (${percent(t.count, rank.ranked)})` }))} onPick={(id) => drill({ tier: id })} />
                  {rank.ranked > 0 && <p>Most shows: {rank.most.join(', ')}{rank.most.length > 1 && ' (tie)'}. Fewest: {rank.least.join(', ')}{rank.least.length > 1 && ' (tie)'}.</p>}
                </Panel>
                <Panel title="Average score per tier" about="Mean of your MAL scores; unscored shows are ignored.">
                  <Bars rows={rank.tiers.map((t) => ({ key: t.id, label: t.name, value: t.average ?? 0, color: t.color, text: t.average === null ? 'no scores' : `${fixed(t.average)} (${t.scored})` }))} onPick={(id) => drill({ tier: id })} />
                </Panel>
                <Panel title="Score distribution" about="How often you gave each score.">
                  <Histogram data={data.histogram} drill={drill} />
                </Panel>
              </>
            )}
            <Panel title="Genres" about={metadata}><Counted data={data.genres} filter="genre" drill={drill} /></Panel>
            <Panel title="Formats" about="TV, movie, OVA and so on."><Counted data={data.formats} filter="format" drill={drill} /></Panel>
            <Panel title="Decades" about="By release year."><Counted data={data.decades} label={(d) => `${d}s`} filter="decade" drill={drill} /></Panel>
            <Panel title="Years" about="Most common release years."><Counted data={data.years} filter="year" drill={drill} /></Panel>
            <Panel title="Studios" about={metadata}><Counted data={data.studios} filter="studio" drill={drill} /></Panel>
          </div>
          {one && <Insights list={list} />}
        </>
      )}
    </>
  );
}
