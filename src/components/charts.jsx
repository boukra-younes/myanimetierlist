import { useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';

export const percent = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '0%');

/** Horizontal bars with every value written out; a row is a button when it can drill down. `rows`: { key, label, value, text, color?, note? } */
export function Bars({ rows, onPick, max: fixedMax, label }) {
  const max = fixedMax ?? Math.max(1, ...rows.map((r) => r.value));
  const Tag = onPick ? 'button' : 'div';
  return (
    <ul className="bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <Tag className="bar-row" {...(onPick ? { onClick: () => onPick(r.key), title: `Show ${r.label} in the Library` } : { title: r.note })}>
            <span className="bar-label">{r.label}</span>
            <span className="bar-track" aria-hidden="true"><i style={{ width: `${Math.max(1, (r.value / max) * 100)}%`, background: r.color }} /></span>
            <span className="bar-value">{r.text}</span>
          </Tag>
        </li>
      ))}
    </ul>
  );
}

/** Bars that fold: the first `shown` rows, the rest on request. */
export function FoldedBars({ rows, shown = 10, ...rest }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <Bars rows={all ? rows : rows.slice(0, shown)} {...rest} />
      {rows.length > shown && <button className="link" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </>
  );
}

export function Donut({ statuses, total, drill }) {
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

export function Histogram({ data, drill }) {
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

/**
 * Vertical columns for a short series (months, weekdays, hours, years). `data`: { key, label, value, tip }.
 * Labels are thinned to about `labels` of them so they never run into each other.
 */
export function Columns({ data, labels = 12, height = 110, onPick, label, unit = '' }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const every = Math.max(1, Math.ceil(data.length / labels));
  return (
    <ol className="ss-columns" style={{ '--h': `${height}px` }} aria-label={label}>
      {data.map((d, i) => {
        const Tag = onPick && d.value ? 'button' : 'div';
        return (
          <li key={d.key}>
            <Tag className="ss-col" {...(onPick && d.value ? { onClick: () => onPick(d.key) } : {})} title={d.tip ?? `${d.label}: ${d.value}${unit}`} aria-label={d.tip ?? `${d.label}: ${d.value}${unit}`}>
              <i style={{ height: `${d.value ? Math.max(3, (d.value / max) * height) : 0}px` }} />
              <b aria-hidden="true">{i % every === 0 ? d.label : ''}</b>
            </Tag>
          </li>
        );
      })}
    </ol>
  );
}

/** Weeks as columns, Monday first; `weeks` comes from heatmap(). Month names sit above the first week of each month. */
export function Heatmap({ weeks }) {
  const CELL = 11, GAP = 3, LEFT = 26, TOP = 16;
  const width = LEFT + weeks.length * (CELL + GAP);
  const names = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
  let lastMonth = '';
  return (
    <div className="ss-heat-scroll">
      <svg className="ss-heat" style={{ minWidth: Math.min(640, width * 1.2), maxWidth: width * 1.6 }} viewBox={`0 0 ${width} ${TOP + 7 * (CELL + GAP)}`} role="img" aria-label="Activity per day over the last year">
        {names.map((n, d) => n && <text key={d} x="0" y={TOP + d * (CELL + GAP) + CELL - 1} className="ss-heat-label">{n}</text>)}
        {weeks.map((week, w) => {
          const month = week[0].day.slice(0, 7);
          const first = month !== lastMonth && week[0].day.slice(8) <= '07';
          if (first) lastMonth = month;
          return (
            <g key={week[0].day}>
              {first && <text x={LEFT + w * (CELL + GAP)} y="10" className="ss-heat-label">{new Date(`${week[0].day}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })}</text>}
              {week.map((d, i) => !d.future && (
                <rect key={d.day} x={LEFT + w * (CELL + GAP)} y={TOP + i * (CELL + GAP)} width={CELL} height={CELL} rx="3" className={`ss-cell l${d.level}`}>
                  <title>{`${new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}: ${d.count ? `${d.count} ${d.count === 1 ? 'thing' : 'things'}` : 'nothing'}`}</title>
                </rect>
              ))}
            </g>
          );
        })}
      </svg>
      <p className="ss-heat-key muted" aria-hidden="true">Less <i className="ss-cell l0" /><i className="ss-cell l1" /><i className="ss-cell l2" /><i className="ss-cell l3" /><i className="ss-cell l4" /> More</p>
    </div>
  );
}

/** Your score against the crowd's, one dot per show; dots on the diagonal are shows you rate like everyone else. */
export function Scatter({ pairs, onPick }) {
  const S = 220, P = 26;
  const at = (v) => P + (v / 10) * (S - P - 8);
  const y = (v) => S - P - (v / 10) * (S - P - 22);
  return (
    <svg className="ss-scatter" viewBox={`0 0 ${S} ${S}`} role="img" aria-label="Your score against the AniList score, one dot per show">
      {[0, 2, 4, 6, 8, 10].map((v) => (
        <g key={v}>
          <line x1={at(0)} x2={at(10)} y1={y(v)} y2={y(v)} className="ss-grid" />
          <text x={P - 6} y={y(v) + 3} textAnchor="end" className="ss-axis">{v}</text>
          <text x={at(v)} y={S - P + 12} textAnchor="middle" className="ss-axis">{v}</text>
        </g>
      ))}
      <line x1={at(0)} y1={y(0)} x2={at(10)} y2={y(10)} className="ss-diagonal" />
      <text x={at(10)} y={S - 2} textAnchor="end" className="ss-axis">AniList score</text>
      <text x="2" y="9" className="ss-axis">Your score</text>
      {pairs.map((p) => (
        <circle key={p.item.id} cx={at(p.crowd)} cy={y(p.item.score)} r="3.6" className="ss-dot" tabIndex={onPick ? 0 : undefined}
          onClick={onPick ? () => onPick(p.item.id) : undefined} onKeyDown={onPick ? (e) => e.key === 'Enter' && onPick(p.item.id) : undefined}>
          <title>{`${p.item.title}: you ${p.item.score}, AniList ${p.crowd.toFixed(1)}`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** One segmented bar made of parts, with a 2px gap between them. `parts`: { key, label, value, text, className }. */
export function Stacked({ parts }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  if (!total) return null;
  return (
    <>
      <div className="ss-stack" role="img" aria-label={parts.filter((p) => p.value).map((p) => `${p.label} ${p.text}`).join(', ')}>
        {parts.filter((p) => p.value).map((p) => <i key={p.key} className={p.className} style={{ flexGrow: p.value }} title={`${p.label}: ${p.text}`} />)}
      </div>
      <ul className="plain ss-stack-key">
        {parts.map((p) => <li key={p.key}><i className={p.className} aria-hidden="true" /> {p.label}: <strong>{p.text}</strong></li>)}
      </ul>
    </>
  );
}
