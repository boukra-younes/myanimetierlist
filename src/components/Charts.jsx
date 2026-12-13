// Small SVG/HTML charts. Every value is also written as text, so nothing depends on colour or hover.
const PALETTE = ["#7c5cff", "#ff6b9a", "#2bb3a3", "#f2a33a", "#4aa3ff", "#9ccc3c", "#e5584f", "#a78bfa"];
const pct = (n, total) => (total ? `${((n / total) * 100).toFixed(1)}%` : "0%");

/** Horizontal bars. `rows`: [{ key?, label, count, text?, swatch?, onClick? }] */
export function Bars({ rows, label }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key ?? r.label}>
          <span className="bar-label">
            {r.swatch && <i style={{ background: r.swatch }} aria-hidden="true" />}
            {r.onClick ? <button type="button" className="link" onClick={r.onClick} title="Show these anime in the Library">{r.label}</button> : r.label}
          </span>
          <span className="bar-track" aria-hidden="true"><span style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <span className="bar-value">{r.text ?? r.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** Donut + legend. Shows the biggest `max` slices and folds the rest into "Other". */
export function Donut({ rows, label, max = 7 }) {
  const all = rows.filter((r) => r.count > 0);
  const total = all.reduce((n, r) => n + r.count, 0);
  if (!total) return <p className="hint">Nothing to chart yet.</p>;
  const head = all.slice(0, max);
  const rest = all.slice(max).reduce((n, r) => n + r.count, 0);
  const slices = rest ? [...head, { label: "Other", count: rest }] : head;
  const R = 15.915; // circumference 100
  let offset = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 42 42" role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${pct(s.count, total)}`).join(", ")}`}>
        <circle cx="21" cy="21" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="6" />
        {slices.map((s, i) => {
          const len = (s.count / total) * 100;
          const el = <circle key={s.label} cx="21" cy="21" r={R} fill="none" stroke={s.color || PALETTE[i % PALETTE.length]} strokeWidth="6"
            strokeDasharray={`${len} ${100 - len}`} strokeDashoffset={25 - offset} />;
          offset += len;
          return el;
        })}
        <text x="21" y="22.5" textAnchor="middle" className="donut-total">{total}</text>
      </svg>
      <ul className="legend">
        {slices.map((s, i) => (
          <li key={s.label}><i style={{ background: s.color || PALETTE[i % PALETTE.length] }} aria-hidden="true" /><span>{s.label}</span><b>{s.count}</b><span className="hint">{pct(s.count, total)}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** Score histogram, bins 1–10. `bins`: [{ score, count }] */
export function Histogram({ bins, label, color = "var(--accent)" }) {
  const max = Math.max(...bins.map((b) => b.count));
  if (!max) return <p className="hint">No scored shows.</p>;
  const w = 300, h = 110, bw = w / bins.length;
  return (
    <svg className="hist" viewBox={`0 0 ${w} ${h + 22}`} role="img" aria-label={`${label}: ${bins.filter((b) => b.count).map((b) => `${b.score}: ${b.count}`).join(", ")}`}>
      {bins.map((b, i) => {
        const bh = (b.count / max) * h;
        return (
          <g key={b.score}>
            <rect x={i * bw + 3} y={h - bh} width={bw - 6} height={bh} rx="3" fill={color} />
            {b.count > 0 && <text x={i * bw + bw / 2} y={h - bh - 3} textAnchor="middle" className="hist-n">{b.count}</text>}
            <text x={i * bw + bw / 2} y={h + 15} textAnchor="middle" className="hist-x">{b.score}</text>
          </g>
        );
      })}
    </svg>
  );
}
