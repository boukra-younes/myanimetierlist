import { useState } from "react";
import AnimeCard from "./AnimeCard.jsx";

/** A row of anime cards that accepts drops (desktop) and taps (phone). */
export default function DropZone({ zoneId, ids, items, className = "", locked = false, empty, drag, selection, showScore, onMove }) {
  const [over, setOver] = useState(false);
  const [mark, setMark] = useState(undefined); // card the dragged show would land before (null = at the end)

  function beforeIdAt(zoneEl, x, y, movingId) {
    const cards = [...zoneEl.querySelectorAll(".card")].filter((c) => c.dataset.id !== movingId);
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) return c.dataset.id;
    }
    return null;
  }

  return (
    <div
      className={`zone ${className}${over ? " over" : ""}${over && mark === null ? " end-mark" : ""}`}
      data-zone={zoneId}
      onDragOver={(e) => {
        if (locked) return;
        if (!drag.id && !e.dataTransfer.types.includes("text/plain")) return;
        e.preventDefault();
        if (!over) setOver(true);
        const b = beforeIdAt(e.currentTarget, e.clientX, e.clientY, drag.id);
        if (b !== mark) setMark(b);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) { setOver(false); setMark(undefined); }
      }}
      onDrop={(e) => {
        setOver(false);
        setMark(undefined);
        const id = drag.id || e.dataTransfer.getData("text/plain");
        if (!id) return;
        e.preventDefault();
        onMove(id, zoneId, beforeIdAt(e.currentTarget, e.clientX, e.clientY, id));
        drag.end();
      }}
      onClick={() => {
        if (selection.id && !locked) { onMove(selection.id, zoneId, null); selection.clear(); }
      }}
    >
      {ids.map((id) =>
        items[id] ? (
          <AnimeCard
            key={id}
            item={items[id]}
            selected={selection.id === id}
            locked={locked}
            dropBefore={over && mark === id}
            showScore={showScore}
            onDragStart={drag.start}
            onDragEnd={drag.end}
            onSelect={(cardId) => {
              if (!selection.id) return selection.open(cardId);
              if (selection.id === cardId) return selection.clear();
              if (locked) return;
              onMove(selection.id, zoneId, cardId);
              selection.clear();
            }}
          />
        ) : null
      )}
      {empty && <div className="empty">{empty}</div>}
    </div>
  );
}
