// Dragging shows between tiers and the Unranked tray, with dnd-kit.
// A mouse starts a drag after moving a few pixels (so a click still picks or opens a show);
// a finger starts one after holding still for a moment (so a swipe still scrolls the page).
import { createContext, useContext, useState } from 'react';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';

const Mark = createContext({ zone: null, before: undefined, active: null });

// Over a card beats over its row; with no pointer (keyboard or scroll), the nearest rectangle.
function collide(args) {
  const hits = pointerWithin(args);
  const found = hits.length ? hits : rectIntersection(args);
  return [...found].sort((a, b) => Number(b.id.startsWith('card:')) - Number(a.id.startsWith('card:')));
}

// Where a drop lands: before which show in which row (null = end of the row).
function placeOf(active, over) {
  if (!over) return null;
  const { zone, itemId, next } = over.data.current;
  if (!itemId) return { zone, before: null };
  const rect = active.rect.current.translated;
  const middle = rect ? rect.left + rect.width / 2 : 0;
  return { zone, before: middle < over.rect.left + over.rect.width / 2 ? itemId : next };
}

export function BoardDnd({ onMove, renderCard, children }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
  );
  const [state, setState] = useState({ zone: null, before: undefined, active: null });
  const clear = () => setState({ zone: null, before: undefined, active: null });
  return (
    <DndContext sensors={sensors} collisionDetection={collide} autoScroll={{ threshold: { x: 0, y: 0.15 } }}
      onDragStart={({ active }) => setState({ zone: null, before: undefined, active: active.id })}
      onDragOver={({ active, over }) => {
        const place = placeOf(active, over);
        setState((s) => (place ? { ...s, ...place } : { ...s, zone: null, before: undefined }));
      }}
      onDragMove={({ active, over }) => {
        const place = placeOf(active, over);
        if (place) setState((s) => (s.zone === place.zone && s.before === place.before ? s : { ...s, ...place }));
      }}
      onDragEnd={({ active, over }) => {
        const place = placeOf(active, over);
        clear();
        if (place && place.before !== active.id) onMove([active.id], place.zone, place.before);
      }}
      onDragCancel={clear}>
      <Mark.Provider value={state}>{children}</Mark.Provider>
      <DragOverlay dropAnimation={null}>{state.active ? renderCard(state.active) : null}</DragOverlay>
    </DndContext>
  );
}

/** The drop marker for one row: `before` is the show the drop goes in front of, null for the end, undefined when not over this row. */
export function useDropMark(zone) {
  const mark = useContext(Mark);
  return { before: mark.zone === zone ? mark.before : undefined, active: mark.active };
}

/** A row that takes drops. */
export function useZoneDrop(zone, locked) {
  return useDroppable({ id: `zone:${zone}`, data: { zone }, disabled: locked }).setNodeRef;
}

/** One show in a row: it can be dragged, and dropped on to place another show beside it. */
export function Slot({ zone, itemId, next, locked, className, children }) {
  const drag = useDraggable({ id: itemId, data: { zone } });
  const drop = useDroppable({ id: `card:${itemId}`, data: { zone, itemId, next }, disabled: locked });
  const ref = (node) => { drag.setNodeRef(node); drop.setNodeRef(node); };
  return (
    <span ref={ref} className={`${className}${drag.isDragging ? ' opacity-40' : ''}`} data-id={itemId} {...drag.listeners}>
      {children}
    </span>
  );
}
