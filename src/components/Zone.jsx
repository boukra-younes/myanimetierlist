import { memo, useState } from 'react';
import AnimeCard from './AnimeCard.jsx';

// Where a drop at this pointer position lands: before which card (null = end of row).
function beforeAt(event) {
  const card = event.target.closest('.card');
  if (!card) return null;
  const box = card.getBoundingClientRect();
  if (event.clientX < box.left + box.width / 2) return card.dataset.id;
  return card.parentElement.nextElementSibling?.dataset.id ?? null;
}

function Zone({ id, ids, items, selected, settings, locked, label, empty, onMove, onSelect }) {
  const [mark, setMark] = useState(undefined); // undefined = not hovered
  const cardId = (e) => e.target.closest('.card')?.dataset.id;
  return (
    <div
      className={`zone${locked ? ' locked' : ''}${mark !== undefined ? ' over' : ''}${mark === null ? ' over-end' : ''}`}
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
      {ids.map((itemId) => (
        <span key={itemId} className={`slot${mark === itemId ? ' drop-before' : ''}`} data-id={itemId}>
          <AnimeCard item={items[itemId]} selected={selected === itemId} showTitle={settings.titles} showScore={settings.scores} />
        </span>
      ))}
      {!ids.length && <span className="hint">{empty}</span>}
    </div>
  );
}
export default memo(Zone);
