import { useState } from 'react';
import { wrappedImage } from '../lib/wrappedImage.js';
import { wrapped } from '../lib/wrapped.js';

const Panel = ({ title, rows, empty = 'Nothing recorded.' }) => (
  <section className="panel">
    <h3>{title}</h3>
    {rows.length ? <ul className="plain">{rows.map(([k, v]) => <li key={k} className="row"><span>{k}</span><strong>{v}</strong></li>)}</ul> : <p className="muted">{empty}</p>}
  </section>
);

export default function Wrapped({ list, notify }) {
  const now = new Date();
  // In January the year just finished is the interesting one.
  const [year, setYear] = useState(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
  const [mode, setMode] = useState('year');
  const [custom, setCustom] = useState({ from: `${year}-01-01`, to: now.toLocaleDateString('en-CA') });
  const [progress, setProgress] = useState('');
  const from = mode === 'year' ? new Date(year, 0, 1).getTime() : new Date(`${custom.from}T00:00:00`).getTime();
  const to = mode === 'year' ? new Date(year + 1, 0, 1).getTime() - 1 : new Date(`${custom.to}T23:59:59.999`).getTime();
  const data = wrapped(list, from, to);
  const live = mode === 'year' && year === now.getFullYear(); // this year is still going: it is a running tally
  // The same stretch of last year, so a running tally has something to be measured against.
  const before = live ? wrapped(list, new Date(year - 1, 0, 1).getTime(), new Date(year - 1, now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime()) : null;
  const period = mode === 'year' ? (live ? `so far in ${year}` : String(year)) : `${custom.from} to ${custom.to}`;

  async function save() {
    try {
      const blob = await wrappedImage(list.title, period, data, setProgress);
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: 'anime-wrapped.png' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { notify(error.message, true); }
    setProgress('');
  }

  return (
    <>
      <div className="row">
        <select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Period type"><option value="year">Calendar year</option><option value="custom">Custom dates</option></select>
        {mode === 'year'
          ? <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">{Array.from({ length: 6 }, (_, i) => now.getFullYear() - i).map((y) => <option key={y}>{y}</option>)}</select>
          : ['from', 'to'].map((k) => <label key={k}>{k === 'from' ? 'From' : 'To'}{' '}<input type="date" value={custom[k]} onChange={(e) => setCustom((c) => ({ ...c, [k]: e.target.value }))} /></label>)}
      </div>
      {live && <p className="muted">A running tally of {year}: it grows with every show you add, rank or watch.</p>}
      <p className="muted">
        {data.began ? `Recording for this list began on ${new Date(data.began).toLocaleDateString()}; earlier activity isn’t included.` : 'Nothing has been recorded for this list yet.'}
        {data.undated > 0 && ` ${data.undated} show(s) have no date and are not counted as added.`}
      </p>
      {!data.hasData ? <p className="panel">There is no recorded activity in this period.</p> : (
        <>
          <ul className="tiles">
            {[['Added', data.added, before?.added], ['Ranked', data.ranked, before?.ranked], ['Moves', data.moves, before?.moves], data.episodes > 0 && ['Episodes watched', data.episodes, before?.episodes], data.finished.length > 0 && ['Series finished', data.finished.length, before?.finished.length]].filter(Boolean).map(([k, v, was]) => (
              <li key={k} className="panel"><span>{k}</span><strong>{v}</strong>{before?.hasData && <small className="muted">{v === was ? `same as ${year - 1}` : `${v > was ? '+' : '-'}${Math.abs(v - was)} vs the same days of ${year - 1}`}</small>}</li>
            ))}
          </ul>
          <div className="stat-grid">
            <Panel title="Activity by month" rows={data.months.map((m) => [m.key, m.count])} />
            <Panel title="Tiers you used" rows={data.tierUse.map((t) => [t.key, t.count])} />
            <Panel title="Highlights" rows={[data.busiest && ['Busiest day', `${data.busiest.key} (${data.busiest.count})`], data.fullest && ['Fullest tier now', `${data.fullest.name} (${data.fullest.count})`]].filter(Boolean)} />
            {data.milestones.length > 0 && <Panel title="Milestones reached" rows={data.milestones.slice(0, 8).map((m) => [`${m.item.title}: ${m.label}`, new Date(m.t).toLocaleDateString()])} />}
            {data.finished.length > 0 && <Panel title="Finished" rows={data.finished.slice(0, 8).map((i) => [i.title, i.episodes ? `${i.episodes} episodes` : ''])} />}
            <Panel title="Highest scores" rows={data.best.map((i) => [i.title, i.score])} empty="No scored shows." />
            <Panel title="Genres" rows={data.genres.map((g) => [g.key, g.count])} empty="No genre details. Use “Fetch missing details” in the Library." />
            <Panel title="Studios" rows={data.studios.map((g) => [g.key, g.count])} empty="No studio details." />
            <Panel title="Decades" rows={data.decades.map((d) => [`${d.key}s`, d.count])} empty="No release years known." />
          </div>
          <button className="primary" disabled={!!progress} onClick={save}>{progress || 'Save as image'}</button>
        </>
      )}
    </>
  );
}
