import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ringOf } from '../lib/same.js';
import AnimeCard from './AnimeCard.jsx';
import { Slot, useDropMark, useZoneDrop } from './BoardDnd.jsx';

function Zone({ id, ids, items, same, selected, settings, locked, label, empty, center, onMove, onSelect }) {
  const { before: mark } = useDropMark(id); // undefined = not hovered
  const dropRef = useZoneDrop(id, locked);
  const ref = useRef(null);
  const [oneLine, setOneLine] = useState(false);
  // A row that fits on one line is centred; once it wraps, the shows run from the left as usual.
  useEffect(() => {
    const el = ref.current;
    if (!center || !el) return undefined;
    const measure = () => {
      const slots = el.querySelectorAll('.slot');
      setOneLine(slots.length > 0 && slots[0].offsetTop === slots[slots.length - 1].offsetTop);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [center, ids.length]);
  const ring = useMemo(() => ringOf(same), [same]);
  const cardId = (e) => e.target.closest('.card')?.dataset.id;
  return (
    <div
      ref={(node) => { ref.current = node; dropRef(node); }}
      className={`zone flex flex-wrap gap-1.5 content-start p-1.5 min-h-[calc(var(--card)*1.42+12px)] border-2 border-dashed [&>.hint]:self-center [&>.hint]:m-auto${oneLine ? ' one-line' : ''}${locked ? ' bg-[repeating-linear-gradient(45deg,transparent_0_10px,var(--raised)_10px_20px)]' : ''}${mark !== undefined ? ' border-accent bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]' : ' border-transparent'}${mark === null ? " after:content-[''] after:w-1 after:self-stretch after:min-h-[calc(var(--card)*1.4)] after:bg-accent after:rounded-xs" : ''}`}
      data-zone={id} aria-label={label} role="group"
      onClick={(e) => {
        const clicked = cardId(e);
        if (clicked) onSelect(clicked, id);
        else if (selected) onMove([selected], id, null);
      }}
    >
      {ids.map((itemId, i) => {
        // Shows that count as one item are joined when they sit side by side.
        const mates = ring.get(itemId);
        const prev = !!mates && mates.includes(ids[i - 1]);
        const next = !!mates && mates.includes(ids[i + 1]);
        return (
          <Slot key={itemId} zone={id} itemId={itemId} next={ids[i + 1] ?? null} locked={locked}
            className={`slot block relative w-(--card) [contain-intrinsic-size:var(--card)_calc(var(--card)*1.42)]${mark === itemId ? " [content-visibility:visible] before:content-[''] before:absolute before:-left-[5px] before:inset-y-0 before:w-1 before:bg-accent before:rounded-xs" : ' [content-visibility:auto]'}${prev ? ' [&_.card]:rounded-l-[3px]' : ''}${next ? ' -mr-1 [&_.card]:rounded-r-[3px]' : ''}`}>
            <AnimeCard item={items[itemId]} selected={selected === itemId} twin={prev || next} showTitle={settings.titles} showScore={settings.scores} />
          </Slot>
        );
      })}
      {!ids.length && <span className="hint">{empty}</span>}
    </div>
  );
}
export default memo(Zone);
