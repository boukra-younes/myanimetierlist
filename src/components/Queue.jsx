import { useEffect, useMemo, useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { getDetails } from '../lib/anilist.js';
import { bingeOf, formatBinge } from '../lib/binge.js';
import { MAX_QUEUE, dequeue, enqueue, moveTo, shift } from '../lib/queue.js';
import { lasting, lengthOf, paceOf, sortPlanned } from '../lib/upnext.js';
import { useCards } from '../lib/useCards.js';
import { useStories } from '../lib/useStories.js';
import { usePlanned } from '../lib/usePlanned.js';
import { Cover } from './AnimeCard.jsx';
import Icon from './Icon.jsx';
import QueuePicker, { AllSeasons, Facts, PlannedCard } from './QueuePicker.jsx';

const SHOWN = 5; // the first show and four behind it; the rest opens on request
const FIRST = 'first'; // the big card, as a place to drop on
const ROUND = 'grid place-items-center size-9 pointer-coarse:size-11 min-w-0 p-0 rounded-full flex-none';
const POSTER = 'p-0 border-0 overflow-hidden aspect-[225/320] [&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover [&_:is(img,.nocover)]:block';

/** What can be done with a queued show besides starting it. */
function More({ show, at, last, act, className = ROUND }) {
  const item = (icon, label, run, disabled) => (
    <Menu.Item disabled={disabled} onSelect={run} className="flex min-h-[38px] pointer-coarse:min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-[.9rem] outline-none data-[highlighted]:bg-raised data-[disabled]:opacity-40 data-[disabled]:cursor-default"><Icon name={icon} /> {label}</Menu.Item>
  );
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild><button className={className} aria-label={`More for ${show.title}`} title="More"><Icon name="more" /></button></Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className="z-50 flex min-w-[210px] flex-col gap-0.5 rounded-card border border-line bg-surface p-2 text-fg shadow-card">
          {item('info', 'Details', () => act.details(show.id))}
          {item('top', 'Watch this first', () => act.to(show.id, 0), at === 0)}
          {item('up', 'Move up', () => act.by(show.id, -1), at === 0)}
          {item('down', 'Move down', () => act.by(show.id, 1), last)}
          {item('x', 'Take off Up next', () => act.remove(show.id))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** The show to start now. Dropping another one here puts that one first. */
function First({ show, whole, last, act, wide }) {
  const { setNodeRef, isOver, active } = useDroppable({ id: FIRST });
  const [about, setAbout] = useState(null);
  useEffect(() => {
    let live = true;
    getDetails(show.id).then((d) => live && setAbout({ id: show.id, text: d.synopsis }), () => {});
    return () => { live = false; };
  }, [show.id]);
  return (
    <article ref={setNodeRef} aria-label={show.title} className={`queue-first relative isolate overflow-hidden rounded-[20px] border p-4 max-tab:p-3 grid grid-cols-[170px_minmax(0,1fr)] max-tab:grid-cols-[88px_minmax(0,1fr)] gap-5 max-tab:gap-3 items-center ${isOver ? 'border-accent shadow-[0_0_0_2px_var(--accent)]' : 'border-line'} ${wide ? 'tab:col-span-full' : ''}`}>
      {show.img && <img src={show.img} alt="" aria-hidden="true" decoding="async" className="absolute inset-0 -z-2 size-full object-cover blur-[36px] saturate-150 scale-125 opacity-65" />}
      <span className="absolute inset-0 -z-1 bg-[linear-gradient(110deg,color-mix(in_srgb,var(--surface)_55%,transparent),color-mix(in_srgb,var(--surface)_88%,transparent)_65%)]" />
      <button className={`${POSTER} w-full rounded-xl shadow-card`} onClick={() => act.details(show.id)} aria-label={`Details of ${show.title}`}><Cover item={show} /></button>
      <div className="queue-name grid gap-1.5 min-w-0 justify-items-start">
        <span className="text-[.72rem] font-bold tracking-[.06em] uppercase text-accent">{active && isOver ? 'Drop to watch this first' : 'Watch next'}</span>
        <strong className="font-display text-[1.45rem] max-tab:text-[1.1rem] leading-tight line-clamp-2">{show.title}</strong>
        <Facts show={show} whole={whole} className="text-[.86rem] max-tab:text-[.78rem]" />
        {about?.id === show.id && about.text && <p className="muted m-0 text-[.85rem] line-clamp-3 max-tab:hidden">{about.text}</p>}
        <span className="flex flex-wrap gap-2 mt-1 items-center">
          <button className="primary inline-flex items-center gap-1.5 whitespace-nowrap max-tab:px-3.5" onClick={() => act.start(show)} aria-label={`Start watching ${show.title}`}><Icon name="play" /> <span>Start<span className="max-tab:hidden"> watching</span></span></button>
          <More show={show} at={0} last={last} act={act} />
        </span>
      </div>
    </article>
  );
}

function Row({ show, whole, at, last, act }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: show.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative m-0 flex items-center gap-2.5 max-tab:gap-1.5 p-1.5 pr-2 rounded-2xl border bg-surface ${isDragging ? 'z-2 border-accent shadow-card' : 'border-line'}`}>
      <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="grid place-items-center w-7 max-tab:w-6 h-11 min-w-0 p-0 border-0 bg-transparent text-muted cursor-grab active:cursor-grabbing touch-none flex-none" aria-label={`Drag ${show.title} to another place`}><Icon name="grip" /></button>
      <button className={`${POSTER} relative w-11 min-w-0 min-h-0 rounded-lg flex-none`} onClick={() => act.details(show.id)} aria-label={`Details of ${show.title}`}>
        <Cover item={show} badge={false} />
        <span className="absolute left-0 bottom-0 grid place-items-center min-w-5 h-5 px-1 rounded-tr-lg bg-[rgb(0_0_0/.75)] text-white text-[.72rem] font-extrabold tabular-nums" aria-hidden="true">{at + 1}</span>
      </button>
      <span className="queue-name grid gap-0.5 flex-1 min-w-0"><strong className="truncate" title={show.title}>{show.title}</strong><Facts show={show} whole={whole} className="text-[.78rem] max-tab:gap-x-2 h-[1.5em] overflow-hidden max-tab:[&>.all-seasons]:hidden max-tab:[&>:last-child:not(:first-child)]:hidden" /><AllSeasons short story={whole} className="tab:hidden text-[.78rem] text-muted truncate" /></span>
      <button className={ROUND} onClick={() => act.start(show)} aria-label={`Start watching ${show.title}`} title="Start watching"><Icon name="play" /></button>
      <More show={show} at={at} last={last} act={act} />
    </li>
  );
}

/** With nothing lined up: a few good ones to begin with. */
function Ideas({ list, watchlist, onAdd, onDetails }) {
  const { shows, loading: reading, settled } = usePlanned(list, watchlist, true);
  const loading = reading || !settled;
  const ideas = useMemo(() => sortPlanned(shows.filter((s) => s.suggest), 'best').slice(0, 8), [shows]);
  const stories = useStories(loading ? [] : ideas.map((s) => s.id));
  if (loading || !ideas.length) return null;
  return (
    <ul aria-label="Ideas from Plan to Watch" className="list-none mt-3 mb-0 mx-0 p-0 grid gap-3 grid-cols-8 max-wide:grid-cols-6 max-wide:[&>:nth-child(n+7)]:hidden max-tab:grid-cols-3 max-tab:gap-2.5">
      {ideas.map((s) => <PlannedCard key={s.id} show={s} whole={stories.get(s.id)} place={0} onToggle={onAdd} onDetails={onDetails} />)}
    </ul>
  );
}

// Over the big card the pointer decides; between the rows, the nearest one.
const collide = (args) => {
  const first = pointerWithin(args).find((c) => c.id === FIRST);
  return first ? [first] : closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => c.id !== FIRST) });
};

/** "Up next": the Plan to Watch shows lined up to be started, in order. `onChange` gets the new order. */
export default function Queue({ list, queue, watchlist, onChange, onStart, onDetails }) {
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const { cards } = useCards(queue);
  const stories = useStories(queue);
  const pace = useMemo(() => paceOf(list.activity), [list.activity]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const shows = useMemo(() => queue.map((id) => {
    const card = cards.get(id);
    return { ...card, ...watchlist[id], community: card?.anilistScore, binge: bingeOf(card) };
  }), [queue, watchlist, cards]);
  if (!Object.keys(watchlist).length) return null;

  const act = {
    start: onStart,
    details: onDetails,
    to: (id, index) => onChange(moveTo(queue, id, index)),
    by: (id, by) => onChange(shift(queue, id, by)),
    remove: (id) => onChange(dequeue(queue, id)),
  };
  const total = lengthOf(shows);
  const [first, ...rest] = shows;
  const rows = all ? rest : rest.slice(0, SHOWN - 1);
  const name = (id) => watchlist[id]?.title ?? 'the first place';
  const announcements = {
    onDragStart: ({ active }) => `Picked up ${name(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${name(active.id)} is now at ${name(over.id)}.` : `${name(active.id)} is not over a place.`),
    onDragEnd: ({ active, over }) => (over ? `${name(active.id)} was moved.` : `${name(active.id)} stays where it was.`),
    onDragCancel: ({ active }) => `${name(active.id)} stays where it was.`,
  };
  const drop = ({ active, over }) => {
    if (!over || over.id === active.id) return;
    act.to(active.id, over.id === FIRST ? 0 : queue.indexOf(over.id));
  };
  return (
    <section className="panel" aria-label="Up next">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="mr-auto min-w-0">
          <h2 className="m-0">Up next{shows.length > 0 && <span className="muted"> ({shows.length})</span>}</h2>
          {total.minutes > 0 && <p className="muted m-0 text-[.85rem]">{formatBinge(total.minutes)} of watching{pace && total.episodes > 0 ? `, about ${lasting(total.episodes, pace)} at your pace` : ''}</p>}
        </div>
        <button className="inline-flex items-center gap-1.5" disabled={queue.length >= MAX_QUEUE && Object.keys(watchlist).length <= queue.length} onClick={() => setAdding(true)}><Icon name="plus" /> Add from Plan to Watch</button>
      </div>
      {!first ? (
        <>
          <p className="muted mt-1 mb-0">Line up the shows you want to start next, in the order you want to watch them. A tap on a cover adds it.</p>
          {!adding && <Ideas list={list} watchlist={watchlist} onAdd={(id) => onChange(enqueue(queue, [id]))} onDetails={onDetails} />}
        </>
      ) : (
        <DndContext sensors={sensors} collisionDetection={collide} onDragEnd={drop} accessibility={{ announcements }}>
          <div className={`mt-3 grid gap-3 tab:grid-cols-2 ${all ? 'items-start' : ''}`}>
            <First show={first} whole={stories.get(first.id)} last={shows.length === 1} act={act} wide={!rest.length} />
            {rest.length > 0 && (
              <div className="min-w-0">
                <SortableContext items={rows.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                  <ol className="list-none m-0 p-0 grid grid-cols-[minmax(0,1fr)] gap-2" start={2} aria-label="After that">
                    {rows.map((s, i) => <Row key={s.id} show={s} whole={stories.get(s.id)} at={i + 1} last={i + 2 === shows.length} act={act} />)}
                  </ol>
                </SortableContext>
                {shows.length > SHOWN && <button className="mt-2 w-full bg-transparent" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${shows.length - SHOWN} more`}</button>}
              </div>
            )}
          </div>
        </DndContext>
      )}
      {adding && <QueuePicker list={list} watchlist={watchlist} queue={queue} pace={pace} onChange={onChange} onDetails={onDetails} onClose={() => setAdding(false)} />}
    </section>
  );
}
