import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ringOf } from '../lib/same.js';
import AnimeCard from './AnimeCard.jsx';

// Where a drop at this pointer position lands: before which card (null = end of row).
function beforeAt(event) {
  const card = event.target.closest('.card');
  if (!card) return null;
  const box = card.getBoundingClientRect();
  if (event.clientX < box.left + box.width / 2) return card.dataset.id;
  return card.parentElement.nextElementSibling?.dataset.id ?? null;
}

function Zone({ id, ids, items, same, selected, settings, locked, label, empty, center, onMove, onSelect }) {
  const [mark, setMark] = useState(undefined); // undefined = not hovered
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
      ref={ref}
      className={`zone${oneLine ? ' one-line' : ''}${locked ? ' locked' : ''}${mark !== undefined ? ' over' : ''}${mark === null ? ' over-end' : ''}`}
      data-zone={id} aria-label={label} role="group"
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', cardId(e)); e.dataTransfer.effectAllowed = 'move'; e.target.classList.add('dragging'); }}
      onDragEnd={(e) => e.target.classList.remove('dragging')}
      onDragOver={(e) => { if (locked) return; e.preventDefault(); setMark(beforeAt(e)); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMark(undefined); }}
      onDrop={(e) => {
        e.preventDefault();
        setMark(undefined);
        const dragged = e.dataTransfer.getData('text/plain');
        if (dragged) onMove([dragged], id, beforeAt(e));
      }}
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
          <span key={itemId} className={`slot${mark === itemId ? ' drop-before' : ''}${prev ? ' twin-prev' : ''}${next ? ' twin-next' : ''}`} data-id={itemId}>
            <AnimeCard item={items[itemId]} selected={selected === itemId} twin={prev || next} showTitle={settings.titles} showScore={settings.scores} />
          </span>
        );
      })}
      {!ids.length && <span className="hint">{empty}</span>}
    </div>
  );
}
export default memo(Zone);
