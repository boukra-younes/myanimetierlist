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
      className={`zone${oneLine ? ' one-line' : ''}${locked ? ' locked' : ''}${mark !== undefined ? ' over' : ''}${mark === null ? ' over-end' : ''}`}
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
            className={`slot${mark === itemId ? ' drop-before' : ''}${prev ? ' twin-prev' : ''}${next ? ' twin-next' : ''}`}>
            <AnimeCard item={items[itemId]} selected={selected === itemId} twin={prev || next} showTitle={settings.titles} showScore={settings.scores} />
          </Slot>
        );
      })}
      {!ids.length && <span className="hint">{empty}</span>}
    </div>
  );
}
export default memo(Zone);
