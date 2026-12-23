import { useEffect, useRef, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ReferenceLine, ResponsiveContainer, Scatter as RScatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';

const LEVEL_FILL = ['fill-raised', 'fill-[color-mix(in_srgb,var(--accent)_28%,var(--raised))]', 'fill-[color-mix(in_srgb,var(--accent)_52%,var(--raised))]', 'fill-[color-mix(in_srgb,var(--accent)_76%,var(--raised))]', 'fill-accent'];
const LEVEL_BG = ['bg-raised', 'bg-[color-mix(in_srgb,var(--accent)_28%,var(--raised))]', 'bg-[color-mix(in_srgb,var(--accent)_52%,var(--raised))]', 'bg-[color-mix(in_srgb,var(--accent)_76%,var(--raised))]', 'bg-accent'];
const KEY_CELL = 'inline-block size-[11px] rounded-[3px] align-[-1px] mx-px';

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

// Charts drawn with Recharts. Each chart is one labelled image for screen readers; anything you can click in it
// (a status, a score, a year) also has a real button, so the keyboard reaches it too.
const STATUS_COLOR = (key) => `var(--st-${key})`;
const AXIS = { fontSize: 11, fill: 'var(--muted)' };
const TIP = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)', fontSize: 13 }, itemStyle: { color: 'var(--text)' }, labelStyle: { color: 'var(--muted)' }, cursor: { fill: 'color-mix(in srgb, var(--accent) 12%, transparent)' } };

/** A web of values from 0 to 100; the dashed line is where most people are. `rows`: { key, label, value, usual } */
export function Web({ rows, label }) {
  return (
    <div className="w-full h-[270px]" role="img" aria-label={`${label}: ${rows.map((r) => `${r.label} ${r.value} of 100`).join(', ')}`}>
      <ResponsiveContainer>
        {/* The names need their room on the smallest phones. */}
        <RadarChart data={rows} outerRadius={window.innerWidth < 370 ? '46%' : '72%'}>
          <PolarGrid stroke="var(--line)" />
          <PolarAngleAxis dataKey="label" tick={{ fontSize: window.innerWidth < 370 ? 11 : 12, fontWeight: 600, fill: 'var(--text)' }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Radar name="Usual" dataKey="usual" stroke="var(--muted)" strokeDasharray="4 4" fill="none" isAnimationActive={false} />
          <Radar name="You" dataKey="value" stroke="var(--accent)" strokeWidth={2.5} fill="var(--accent)" fillOpacity={0.28} dot={{ r: 3, fill: 'var(--accent)' }} isAnimationActive={false} />
          <Tooltip {...TIP} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Donut({ statuses, total, drill }) {
  const present = statuses.filter((s) => s.count);
  return (
    <div className="donut">
      <div className="size-[150px] flex-none" role="img" aria-label={present.map((s) => `${STATUS_LABELS[s.key]} ${s.count}`).join(', ')}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={present} dataKey="count" nameKey="key" innerRadius="66%" outerRadius="100%" startAngle={90} endAngle={-270}
              paddingAngle={present.length > 1 ? 1.5 : 0} stroke="none" isAnimationActive={false}
              onClick={drill ? (slice) => drill({ status: slice.key }) : undefined} className={drill ? 'cursor-pointer' : ''}>
              {present.map((s) => <Cell key={s.key} fill={STATUS_COLOR(s.key)} />)}
            </Pie>
            <Tooltip {...TIP} formatter={(value, key) => [`${value} (${percent(value, total)})`, STATUS_LABELS[key]]} />
          </PieChart>
        </ResponsiveContainer>
      </div>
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
  return (
    <div>
      <div className="h-[150px]" role="img" aria-label={`Scores: ${data.map((d) => `${d.key}: ${d.count}`).join(', ')}`}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 16, right: 4, left: 4, bottom: 0 }}>
            <XAxis dataKey="key" tick={AXIS} axisLine={false} tickLine={false} />
            <Tooltip {...TIP} formatter={(value) => [`${value} anime`, 'Shows']} labelFormatter={(key) => `Score ${key}`} />
            <Bar dataKey="count" fill="var(--accent)" radius={[6, 6, 0, 0]} isAnimationActive={false} label={{ position: 'top', fontSize: 11, fill: 'var(--muted)' }}
              onClick={drill ? (d) => d.count && drill({ score: `=${d.key}` }) : undefined} className={drill ? 'cursor-pointer' : ''} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {drill && (
        <div className="sr-only">
          {data.map((d) => <button key={d.key} disabled={!d.count} onClick={() => drill({ score: `=${d.key}` })}>{`Score ${d.key}: ${d.count} anime`}</button>)}
        </div>
      )}
    </div>
  );
}

/**
 * Vertical columns for a short series (months, weekdays, hours, years). `data`: { key, label, value, tip }.
 * Labels are thinned to about `labels` of them so they never run into each other.
 */
export function Columns({ data, labels = 12, height = 110, onPick, label, unit = '' }) {
  const every = Math.max(1, Math.ceil(data.length / labels));
  const tipOf = (d) => d.tip ?? `${d.label}: ${d.value}${unit}`;
  return (
    <div>
      <div style={{ height: height + 26 }} role="img" aria-label={label}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 0 }} barCategoryGap="18%">
            <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval={every - 1} />
            <Tooltip {...TIP} content={({ active, payload }) => (active && payload?.[0]
              ? <div className="rounded-xl border border-line bg-surface px-3 py-1.5 text-[13px] text-fg shadow-card">{tipOf(payload[0].payload)}</div> : null)} />
            <Bar dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} minPointSize={(v) => (v ? 3 : 0)} isAnimationActive={false}
              onClick={onPick ? (d) => d.value && onPick(d.key) : undefined} className={onPick ? 'cursor-pointer' : ''} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {onPick && <div className="sr-only">{data.filter((d) => d.value).map((d) => <button key={d.key} onClick={() => onPick(d.key)}>{tipOf(d)}</button>)}</div>}
    </div>
  );
}

/** Weeks as columns, Monday first; `weeks` comes from heatmap(). Month names sit above the first week of each month.
 * When the year does not fit the width at a readable size, it is cut into shorter runs of weeks stacked under each other,
 * so nothing has to be scrolled sideways. */
export function Heatmap({ weeks }) {
  const CELL = 11, GAP = 3, LEFT = 26, TOP = 16, STEP = CELL + GAP;
  const ref = useRef(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);
  // Drawn no smaller than 85% and no larger than 160% of its natural size.
  const fit = room ? Math.max(4, Math.floor((room / 0.85 - LEFT) / STEP)) : weeks.length;
  const runs = Math.ceil(weeks.length / fit);
  const per = Math.ceil(weeks.length / runs);
  const width = LEFT + per * STEP;
  const height = TOP + 7 * STEP;
  const names = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
  return (
    <div className="ss-heat-wrap" ref={ref}>
      <div role="img" aria-label="Activity per day over the last year">
        {Array.from({ length: runs }, (_, r) => {
          const part = weeks.slice(r * per, (r + 1) * per);
          let lastMonth = '';
          return (
            <svg key={r} className="ss-heat block w-full h-auto" aria-hidden="true" style={{ maxWidth: width * 1.6 }} viewBox={`0 0 ${width} ${height}`}>
              {names.map((n, d) => n && <text key={d} x="0" y={TOP + d * STEP + CELL - 1} className="fill-muted text-[9px]">{n}</text>)}
              {part.map((week, w) => {
                const month = week[0].day.slice(0, 7);
                const first = month !== lastMonth && (week[0].day.slice(8) <= '07' || (w === 0 && r > 0));
                if (first) lastMonth = month;
                return (
                  <g key={week[0].day}>
                    {first && w < part.length - 1 && <text x={LEFT + w * STEP} y="10" className="fill-muted text-[9px]">{new Date(`${week[0].day}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })}</text>}
                    {week.map((d, i) => !d.future && (
                      <rect key={d.day} x={LEFT + w * STEP} y={TOP + i * STEP} width={CELL} height={CELL} rx="3" className={LEVEL_FILL[d.level]}>
                        <title>{`${new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}: ${d.count ? `${d.count} ${d.count === 1 ? 'thing' : 'things'}` : 'nothing'}`}</title>
                      </rect>
                    ))}
                  </g>
                );
              })}
            </svg>
          );
        })}
      </div>
      <p className="muted text-[.75rem] mt-1.5 mb-0" aria-hidden="true">Less <i className={`${KEY_CELL} ${LEVEL_BG[0]}`} /><i className={`${KEY_CELL} ${LEVEL_BG[1]}`} /><i className={`${KEY_CELL} ${LEVEL_BG[2]}`} /><i className={`${KEY_CELL} ${LEVEL_BG[3]}`} /><i className={`${KEY_CELL} ${LEVEL_BG[4]}`} /> More</p>
    </div>
  );
}

/** Your score against the crowd's, one dot per show; dots on the diagonal are shows you rate like everyone else. */
export function Scatter({ pairs, onPick }) {
  const points = pairs.map((p) => ({ x: p.crowd, y: p.item.score, id: p.item.id, title: p.item.title }));
  const ticks = [0, 2, 4, 6, 8, 10];
  return (
    <div>
      <div className="ss-scatter aspect-square max-w-[320px]" role="img" aria-label="Your score against the AniList score, one dot per show">
        <ResponsiveContainer>
          <ScatterChart margin={{ top: 8, right: 10, bottom: 18, left: -6 }}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis type="number" dataKey="x" domain={[0, 10]} ticks={ticks} tick={AXIS} axisLine={false} tickLine={false}
              label={{ value: 'AniList score', position: 'insideBottomRight', offset: -12, ...AXIS }} />
            <YAxis type="number" dataKey="y" domain={[0, 10]} ticks={ticks} tick={AXIS} axisLine={false} tickLine={false}
              label={{ value: 'Your score', angle: -90, position: 'insideLeft', offset: 18, ...AXIS }} />
            <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 10, y: 10 }]} stroke="var(--muted)" strokeDasharray="4 4" />
            <Tooltip {...TIP} content={({ active, payload }) => (active && payload?.[0]
              ? <div className="rounded-xl border border-line bg-surface px-3 py-1.5 text-[13px] text-fg shadow-card">{`${payload[0].payload.title}: you ${payload[0].payload.y}, AniList ${payload[0].payload.x.toFixed(1)}`}</div> : null)} />
            <RScatter data={points} fill="var(--accent)" fillOpacity={0.75} isAnimationActive={false}
              onClick={onPick ? (p) => onPick(p.id) : undefined} className={onPick ? 'cursor-pointer' : ''} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      {onPick && <div className="sr-only">{points.map((p) => <button key={p.id} onClick={() => onPick(p.id)}>{`${p.title}: you ${p.y}, AniList ${p.x.toFixed(1)}`}</button>)}</div>}
    </div>
  );
}

/** One segmented bar made of parts, with a 2px gap between them. `parts`: { key, label, value, text, className }. */
export function Stacked({ parts }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  if (!total) return null;
  return (
    <>
      <div className="ss-stack flex gap-0.5 h-4 rounded-full overflow-hidden my-2 [&_i]:block [&_i]:min-w-[3px]" role="img" aria-label={parts.filter((p) => p.value).map((p) => `${p.label} ${p.text}`).join(', ')}>
        {parts.filter((p) => p.value).map((p) => <i key={p.key} className={p.className} style={{ flexGrow: p.value }} title={`${p.label}: ${p.text}`} />)}
      </div>
      <ul className="plain flex flex-wrap gap-x-[18px] gap-y-1 text-[.88rem] [&_i]:inline-block [&_i]:size-2.5 [&_i]:rounded-[3px] [&_i]:mr-1">
        {parts.map((p) => <li key={p.key}><i className={p.className} aria-hidden="true" /> {p.label}: <strong>{p.text}</strong></li>)}
      </ul>
    </>
  );
}
