// Dragging shows between tiers and the Unranked tray, with dnd-kit.
// A mouse starts a drag after moving a few pixels (so a click still picks or opens a show);
// a finger starts one after holding still for a moment (so a swipe still scrolls the page).
// Big lists have thousands of shows, so dnd-kit is told about one thing to drag (whichever card was pressed) and
// one place to drop per row; which card the pointer is over is asked of the page itself.
import { createContext, useContext, useRef, useState, useSyncExternalStore } from 'react';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';

const IDLE = { zone: null, before: undefined, active: null };

// What is being dragged and where it would land. Rows read only their own part, so a drag redraws no other row.
function createMark() {
  let mark = IDLE;
  const listeners = new Set();
  return {
    get: () => mark,
    set(next) {
      if (mark.zone === next.zone && mark.before === next.before && mark.active === next.active) return;
      mark = next;
      listeners.forEach((l) => l());
    },
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
  };
}
const Mark = createContext(createMark());

/** The one draggable: pressing a card makes it stand for that card. */
function Grab({ pressed, children }) {
  const { listeners, setNodeRef } = useDraggable({ id: 'show' });
  const start = (name) => (e) => {
    const slot = e.target.closest?.('.slot[data-id]');
    if (!slot) return;
    pressed.current = slot.dataset.id;
    setNodeRef(slot);
    listeners?.[name]?.(e);
  };
  return <div className="contents" onMouseDown={start('onMouseDown')} onTouchStart={start('onTouchStart')}>{children}</div>;
}

export function BoardDnd({ onMove, renderCard, children }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
  );
  const [mark] = useState(createMark);
  const pressed = useRef(null);
  const pointer = useRef(null);
  const [active, setActive] = useState(null);

  // With no pointer over a row, the row the card covers most.
  const [collide] = useState(() => (args) => {
    pointer.current = args.pointerCoordinates;
    const hits = pointerWithin(args);
    if (hits.length) return hits;
    pointer.current = null;
    return rectIntersection(args);
  });

  // Where a drop lands: before which show in which row (null = end of the row).
  const placeOf = (drag, over) => {
    if (!over) return null;
    const { zone } = over.data.current;
    const rect = drag.rect.current.translated;
    const middle = rect ? rect.left + rect.width / 2 : 0;
    const at = pointer.current ?? (rect && { x: middle, y: rect.top + rect.height / 2 });
    const slot = at && document.elementsFromPoint(at.x, at.y).find((el) => el.matches('.slot[data-id]') && el.closest('.zone')?.dataset.zone === zone);
    if (!slot) return { zone, before: null };
    const box = slot.getBoundingClientRect();
    return { zone, before: middle < box.left + box.width / 2 ? slot.dataset.id : slot.nextElementSibling?.dataset.id ?? null };
  };
  const show = (event) => mark.set({ ...(placeOf(event.active, event.over) ?? { zone: null, before: undefined }), active: pressed.current });
  const clear = () => { mark.set(IDLE); setActive(null); };
  return (
    <DndContext sensors={sensors} collisionDetection={collide} autoScroll={{ threshold: { x: 0, y: 0.15 } }}
      onDragStart={() => { mark.set({ ...IDLE, active: pressed.current }); setActive(pressed.current); }}
      onDragOver={show}
      onDragMove={show}
      onDragEnd={(event) => {
        const place = placeOf(event.active, event.over);
        const id = pressed.current;
        clear();
        if (place && place.before !== id) onMove([id], place.zone, place.before);
      }}
      onDragCancel={clear}>
      <Mark.Provider value={mark}><Grab pressed={pressed}>{children}</Grab></Mark.Provider>
      <DragOverlay dropAnimation={null}>{active ? renderCard(active) : null}</DragOverlay>
    </DndContext>
  );
}

/** The drop marker for one row: the show the drop goes in front of, null for the end, undefined when not over this row. */
export function useDropMark(zone) {
  const mark = useContext(Mark);
  const read = () => (mark.get().zone === zone ? mark.get().before : undefined);
  return useSyncExternalStore(mark.subscribe, read, read);
}

/** The id being dragged if it is in this row, else null. */
export function useDragged(ids) {
  const mark = useContext(Mark);
  const read = () => { const { active } = mark.get(); return active && ids.includes(active) ? active : null; };
  return useSyncExternalStore(mark.subscribe, read, read);
}

/** A row that takes drops. */
export function useZoneDrop(zone, locked) {
  return useDroppable({ id: `zone:${zone}`, data: { zone }, disabled: locked }).setNodeRef;
}
