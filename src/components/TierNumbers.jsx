import { useMemo } from 'react';
import { BAR_ROWS } from '../lib/ui.js';
import { scoreStats, tierStats } from '../lib/watchStats.js';
import { Cover } from './AnimeCard.jsx';
import { Bars, percent } from './charts.jsx';
import Icon from './Icon.jsx';

/** The numbers of the tier list itself: how the shows are spread, how each tier scores, and what was ranked last. */
export default function TierNumbers({ id, list, onDetails, onDrill, onStats }) {
  const items = useMemo(() => Object.values(list.items), [list.items]);
  const tiers = useMemo(() => tierStats(list, items), [list, items]);
  const ranked = tiers.reduce((n, t) => n + t.count, 0);
  const s = useMemo(() => scoreStats(items), [items]);
  const recent = useMemo(() => list.tiers.flatMap((t) => t.items.map((x) => ({ item: list.items[x], tier: t }))).filter((x) => x.item?.rankedAt).sort((a, b) => b.item.rankedAt - a.item.rankedAt).slice(0, 8), [list]);
  return (
    <section id={id} aria-label="Tier list numbers" className={`panel order-last basis-full min-w-0 grid grid-cols-2 max-tab:grid-cols-1 gap-x-8 gap-y-4 [&_h3]:text-[1rem] [&_h3]:mt-0 [&_h3]:mb-2 ${BAR_ROWS}`}>
      <div className="min-w-0">
        <h3>Shows per tier</h3>
        <Bars label="Shows per tier" onPick={(tier) => onDrill({ tier })} rows={tiers.map((t) => ({ key: t.id, label: t.name, value: t.count, color: t.color, text: `${t.count} (${percent(t.count, ranked)})${t.average === null ? '' : ` · ${t.average.toFixed(1)}`}` }))} />
        <p className="muted text-[.85rem] mt-2 mb-0">Share of the ranked shows, then your average score in that tier.</p>
      </div>
      <div className="min-w-0">
        <h3>Recently ranked</h3>
        {recent.length ? (
          <ul className="list-none m-0 p-0 grid grid-cols-8 max-tab:grid-cols-4 gap-2 [&_li]:m-0 [&_li]:relative">
            {recent.map(({ item, tier }) => (
              <li key={item.id}>
                <button className="block w-full aspect-[225/320] p-0 border-0 rounded-lg overflow-hidden [&_:is(img,.nocover)]:size-full [&_img]:object-cover [&_.nocover]:text-[.6rem]" onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`} title={item.title}><Cover item={item} badge={false} /></button>
                <span className="absolute left-1 bottom-1 px-1.5 rounded-md font-extrabold text-[.7rem] text-[#14141a] pointer-events-none max-w-[calc(100%-8px)] truncate" style={{ background: tier.color }}>{tier.name}</span>
              </li>
            ))}
          </ul>
        ) : <p className="muted m-0">Shows you place on a tier show up here.</p>}
        <p className="mt-3 mb-0 flex flex-wrap items-center gap-x-4 gap-y-1">
          {s.count > 0 && <span className="muted">Mean score <strong className="text-fg">{s.average.toFixed(1)}</strong> over {s.count} shows</span>}
          <button className="link" onClick={onStats}>All statistics <Icon name="right" /></button>
        </p>
      </div>
    </section>
  );
}
