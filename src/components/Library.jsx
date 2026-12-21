import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { download } from '../lib/download.js';
import { NO_FILTERS, SORTS, facets, filterItems, filterLabel, tierOfMap, toCSV } from '../lib/filters.js';
import { fetchDetails } from '../lib/mal.js';
import { pref } from '../lib/storage.js';
import { collect, seriesScore } from '../lib/series.js';
import { words } from './Details.jsx';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import { AddToList, ManageLists } from './Lists.jsx';
import MalControls from './MalControls.jsx';
import SeenIt from './SeenIt.jsx';
import Icon from './Icon.jsx';

/** How many shows fit across the list, read from the grid the stylesheet lays out. */
function useColumns(probe, view) {
  const [cols, setCols] = useState(1);
  useEffect(() => {
    const el = probe.current;
    if (!el) return undefined;
    const measure = () => setCols(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length));
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [probe, view]);
  return cols;
}
const GROUPS = { '': 'No grouping', tier: 'Tier', status: 'Status', year: 'Year' };
const fetching = new Set(); // lists whose details are being loaded

const Entry = memo(function Entry({ item, checked, tierId, tierColor, tiers, onToggle, onMove, onDetails, onEdit, onAdd, onLater, onRemove }) {
  const locked = tiers.find((t) => t.id === tierId)?.locked;
  return (
    <li className={`entry${checked ? ' selected' : ''}`} style={{ '--tier': tierColor ?? 'var(--line)' }}>
      <button className="cover" onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`}>
        <Cover item={item} />
        {item.score > 0 && <span className="score"><Icon name="star" /> {item.score}</span>}
        <span className={`tier-badge${tierColor ? '' : ' none'}`}>{item.planned ? 'Plan to Watch' : tiers.find((t) => t.id === tierId)?.name}</span>
      </button>
 {item.planned && <button className="entry-remove" disabled={!!locked} title={locked ? 'Unlock its tier first' : 'Remove from your list'} aria-label={`Remove ${item.title} from your list`} onClick={() => onRemove(item)}><Icon name="x" /></button>}
      <input type="checkbox" className="pick" checked={checked} onClick={(e) => onToggle(item.id, e.shiftKey)} onChange={() => {}} aria-label={`Select ${item.title}`} />
      <div className="info">
        <strong className="name" title={item.title}>{item.title}</strong>
        <span className="muted meta">{[item.year, words(item.format), item.studio].filter(Boolean).join(' · ') || STATUS_LABELS[item.status]}</span>
        <div className="controls">
          {item.planned ? (
            <>
              <SeenIt onPick={(status) => onAdd({ id: item.id, title: item.title, img: item.img, format: item.format, year: item.year, en: true }, status)} />
            </>
          ) : (
            <>
              <select className="tier-pick" value={tierId} disabled={locked} aria-label={`Tier of ${item.title}`} onChange={(e) => onMove(item.id, e.target.value)}>
                {tiers.map((t) => <option key={t.id} value={t.id} disabled={t.locked}>{t.name}</option>)}
              </select>
              {onEdit ? <MalControls item={item} onEdit={onEdit} /> : <span className="tag">{STATUS_LABELS[item.status]}</span>}
            </>
          )}
        </div>
      </div>
    </li>
  );
});

/** One series in the Library: the parts on the list, watched or saved, behind one cover. */
const SeriesEntry = memo(function SeriesEntry({ members, items, same, series, tierOf, onOpen }) {
  const lead = items[members[0]];
  const watched = members.filter((id) => !items[id].planned);
  const score = seriesScore(watched, series, (id) => items[id].score, same);
  const tier = tierOf.get(lead.id);
  return (
    <li className="entry series-entry" style={{ '--tier': tier?.color ?? 'var(--line)' }}>
      <button className="cover" onClick={() => onOpen(lead.id)} aria-label={`All parts of ${lead.title}`}>
        <Cover item={lead} />
        <span className="parts-count"><Icon name="cards" /> {members.length}</span>
        {score > 0 && <span className="score"><Icon name="star" /> {score}</span>}
      </button>
      <div className="info">
        <strong className="name" title={lead.title}>{lead.title}</strong>
        <span className="muted meta progress-line">{[watched.length && `${watched.length} watched`, members.length - watched.length && `${members.length - watched.length} planned`].filter(Boolean).join(' · ')}</span>
        <div className="controls"><button onClick={() => onOpen(lead.id)}>See all parts</button></div>
      </div>
    </li>
  );
});

export default function Library({ top, tools, series, seriesBusy, bySeries, onBySeries, onSeries, onRemoved, onRemoveMal, watchlist, collections = [], onCollections, onQueue, onLater, onAdd, list: board, preset, searchRef, act, dispatch, onDetails, notify, onEdit }) {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS, ...preset }));
  const [sort, setSort] = useState(() => (SORTS[pref.get('lib-sort')] ? pref.get('lib-sort') : 'title'));
  const [reverse, setReverse] = useState(false);
  const [view, setView] = useState(() => pref.get('lib-view') ?? 'grid');
  const [group, setGroup] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  // The search bar floats under the top of the screen while the list scrolls, and settles back in place at the top.
  const markRef = useRef(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const mark = markRef.current;
    const bar = mark?.nextElementSibling;
    if (!mark || !bar || typeof IntersectionObserver === 'undefined') return undefined;
    const top = Math.ceil(parseFloat(getComputedStyle(bar).top) || 0);
    const watch = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < top + 1), { rootMargin: `-${top + 1}px 0px 0px 0px` });
    watch.observe(mark);
    return () => watch.disconnect();
  }, []);
  const [checked, setChecked] = useState(() => new Set());
  const [removing, setRemoving] = useState(false);
  const [removeOne, setRemoveOne] = useState(null);
  const [malBulk, setMalBulk] = useState(null);
  const [listing, setListing] = useState(false); // choosing a list for the selected shows
  const [managing, setManaging] = useState(false);
  const [progress, setProgress] = useState('');
  const listRef = useRef(null);
  const probe = useRef(null);
  const last = useRef(null);

  // Plan to Watch lives outside the boards; the Library shows it alongside.
  // Saved shows carry only a title and cover, so their details are fetched here for sorting and filtering.
  const [extra, setExtra] = useState({});
  const bare = Object.keys(watchlist).filter((id) => !board.items[id] && !extra[id]);
  useEffect(() => {
    if (!bare.length) return;
    fetchDetails(bare, (found) => setExtra((e) => ({ ...e, ...found }))).catch(() => {}); // they still sort by title and date
  }, [bare.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const planned = Object.values(watchlist).filter((w) => !board.items[w.id])
      .map((w) => ({ ...extra[w.id], ...w, addedAt: w.at, status: 'plan_to_watch', score: 0, planned: true }));
    return { ...board, items: { ...board.items, ...Object.fromEntries(planned.map((p) => [p.id, p])) }, pool: [...board.pool, ...planned.map((p) => p.id)] };
  }, [board, watchlist, extra]);
  // Sorting and filtering thousands of shows is not redone for a checkbox or the next page; typing stays ahead of the results.
  const all = useMemo(() => Object.values(list.items), [list]);
  const deferredQuery = useDeferredValue(query);
  const members = useMemo(() => new Set(collections.find((c) => c.id === filters.collection)?.ids ?? []), [collections, filters.collection]);
  const shown = useMemo(() => filterItems(list, deferredQuery, filters, sort, reverse, members), [list, deferredQuery, filters, sort, reverse, members]);
  const tierOf = useMemo(() => tierOfMap(list), [list]);
  const { genres, years, formats, studios } = useMemo(() => facets(list), [list]);
  const selected = [...checked].filter((id) => list.items[id]);
  const onBoard = selected.filter((id) => board.items[id]);
  const plannedSelected = selected.filter((id) => !board.items[id]);
  const hidden = selected.length - shown.filter((i) => checked.has(i.id)).length;
  const missing = all.filter((i) => !i.genres && !i.planned).map((i) => i.id);
  const open = list.tiers.filter((t) => !t.locked);
  const lockedSelected = selected.filter((id) => tierOf.get(id)?.locked).length;
  const scored = shown.filter((i) => i.score);
  const active = Object.entries(filters).filter(([, v]) => v);

  // Stable across moves, so only the moved entry renders again.
  const tierKey = JSON.stringify(list.tiers.map((t) => [t.id, t.name, !!t.locked]));
  const tiers = useMemo(() => [...JSON.parse(tierKey).map(([id, name, locked]) => ({ id, name, locked })), { id: 'pool', name: 'Unranked' }], [tierKey]);

  const groupOf = {
    tier: (i) => tierOf.get(i.id)?.name ?? 'Unranked',
    status: (i) => STATUS_LABELS[i.status],
    year: (i) => (i.year ? String(i.year) : 'Year unknown'),
  }[group];
  const order = {
    tier: [...list.tiers.map((t) => t.name), 'Unranked'],
    status: STATUSES.map((s) => STATUS_LABELS[s]),
    year: [...years.map(String), 'Year unknown'],
  }[group];
  const arranged = groupOf ? [...shown].sort((a, b) => order.indexOf(groupOf(a)) - order.indexOf(groupOf(b))) : shown;
  const visible = arranged;
  // The list as rows: a heading row per group, then rows of as many shows as fit across.
  const cols = useColumns(probe, view);
  const rows = useMemo(() => {
    const out = [];
    let name = null;
    let entries = [];
    const flush = () => { for (let i = 0; i < entries.length; i += cols) out.push({ key: `r${out.length}`, entries: entries.slice(i, i + cols) }); entries = []; };
    const units = bySeries ? collect(arranged.map((i) => i.id), series, (id) => list.items[id], list.same).filter((m) => list.items[m[0]]).map((m) => ({ item: list.items[m[0]], members: m.length > 1 ? m : null })) : arranged.map((item) => ({ item }));
    for (const unit of units) {
      const group = groupOf ? groupOf(unit.item) : '';
      if (group !== name) {
        flush();
        name = group;
        if (group) out.push({ key: `h${group}`, head: group, count: arranged.filter((i) => groupOf(i) === group).length });
      }
      entries.push(unit);
    }
    flush();
    return out;
  }, [arranged, cols, bySeries, series, list, group]); // eslint-disable-line react-hooks/exhaustive-deps
  const virtual = useWindowVirtualizer({
    count: rows.length,
    estimateSize: (i) => (rows[i].head ? 52 : view === 'rows' ? 140 : 330),
    overscan: 3,
    scrollMargin: listRef.current?.offsetTop ?? 0,
    getItemKey: (i) => rows[i].key,
  });
  // Drop ids that no longer exist (removed, or undone).
  useEffect(() => { setChecked((c) => ([...c].every((id) => list.items[id]) ? c : new Set([...c].filter((id) => list.items[id])))); }, [list.items]);

  async function loadDetails() {
    if (fetching.has(list.id) || !missing.length) return;
    fetching.add(list.id);
    setProgress(`Loading details 0 of ${missing.length}…`);
    try {
      await fetchDetails(missing, (metaById, done) => {
        dispatch({ type: 'meta', listId: list.id, metaById });
        setProgress(`Loading details ${done} of ${missing.length}…`);
      });
      setProgress('');
    } catch (error) { setProgress(''); notify(error.message, true); }
    fetching.delete(list.id);
  }
  // Genres, years and studios load by themselves; the button remains for retrying.
  useEffect(() => { loadDetails(); }, [missing.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stable handlers that always see the latest render, so entries can stay memoised.
  const latest = useRef({});
  latest.current = { visible, act, onDetails, onAdd, onLater };
  const [handlers] = useState(() => ({
    toggle(id, shift) {
      const ids = latest.current.visible.map((i) => i.id);
      const from = ids.indexOf(last.current);
      const to = ids.indexOf(id);
      const range = shift && from >= 0 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];
      last.current = id;
      setChecked((c) => {
        const next = new Set(c);
        const on = !c.has(id);
        for (const x of range) if (on) next.add(x); else next.delete(x);
        return next;
      });
    },
    move: (id, to) => latest.current.act({ type: 'move', ids: [id], to }),
    remove: (item) => setRemoveOne(item),
    details: (id) => latest.current.onDetails(id),
    add: (item, status) => latest.current.onAdd(item, status),
    later: (item) => latest.current.onLater(item),
  }));

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const select = (key, label, options) => (
    <label>{label}{' '}
      <select aria-label={label} value={filters[key]} onChange={set(key)}>
        <option value="">Any</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
  const statusCount = (s) => all.filter((i) => i.status === s).length;

  return (
    <>
      <h1>Library</h1>
      {top}
      <div className="row status-tabs" role="group" aria-label="Status">
        {[['', 'All', all.length], ...STATUSES.map((s) => [s, STATUS_LABELS[s], statusCount(s)])].filter(([s, , n]) => !s || n).map(([s, label, n]) => (
          <button key={s} aria-pressed={filters.status === s} className={filters.status === s ? 'primary' : ''} onClick={() => setFilters((f) => ({ ...f, status: s }))}>{label} <span className="n">{n}</span></button>
        ))}
      </div>
      <span className="lib-mark" ref={markRef} aria-hidden="true" />
      <div className={`row lib-search${stuck ? ' stuck' : ''}`}>
        <input ref={searchRef} type="search" className="grow" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title or #MAL id (/)" aria-label="Search library" />
        <button aria-expanded={showFilters} onClick={() => {
          // Filters open below the controls: from far down the list, go back up to them.
          if (!showFilters && stuck) markRef.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          setShowFilters((v) => !v);
        }}>Filters{active.length ? ` (${active.length})` : ''}</button>
      </div>
      <div className="row lib-controls">
        <select value={sort} onChange={(e) => { setSort(e.target.value); pref.set('lib-sort', e.target.value); }} aria-label="Sort">{Object.entries(SORTS).map(([v, t]) => <option key={v} value={v}>Sort: {t}</option>)}</select>
        <button onClick={() => setReverse((r) => !r)} aria-pressed={reverse} aria-label="Reverse order" title="Reverse order"><Icon name="sort" /></button>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group by">{Object.entries(GROUPS).map(([v, t]) => <option key={v} value={v}>{v ? `Group: ${t}` : t}</option>)}</select>
        <button aria-pressed={bySeries} onClick={() => onBySeries(!bySeries)} title="Put the seasons, parts and movies of an anime together"><Icon name="cards" /> One per series</button>
        <span className="segmented" role="group" aria-label="Layout">
          {[['grid', 'Posters'], ['rows', 'Rows']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); pref.set('lib-view', v); }}>{t}</button>)}
        </span>
      </div>
      {showFilters && (
        <div className="row panel filter-panel">
          {select('score', 'Score', [...[10, 9, 8, 7, 6, 5].map((n) => [String(n), `${n}+`]), ['none', 'Unscored'], ...(filters.score.startsWith('=') ? [[filters.score, `Exactly ${filters.score.slice(1)}`]] : [])])}
          {select('genre', 'Genre', genres.map((g) => [g, g]))}
          {select('year', 'Year', years.map((y) => [String(y), String(y)]))}
          {select('format', 'Format', formats.map((f) => [f, words(f)]))}
          {select('studio', 'Studio', studios.map((s) => [s, s]))}
          {select('tier', 'Tier', tiers.map((t) => [t.id, t.name]))}
          {select('ranked', 'Ranked', [['yes', 'Ranked'], ['no', 'Not ranked']])}
          {onCollections && select('collection', 'List', collections.map((c) => [c.id, `${c.name} (${c.ids.length})`]))}
          {onCollections && <button onClick={() => setManaging(true)}><Icon name="lists" /> Manage lists</button>}
        </div>
      )}
      {active.length > 0 && (
        <div className="row">
          {active.map(([k, v]) => <button key={k} className="pill" onClick={() => setFilters((f) => ({ ...f, [k]: '' }))} aria-label={`Remove filter ${filterLabel(k, v, list, collections)}`}>{filterLabel(k, v, list, collections)} <Icon name="x" /></button>)}
          <button className="link" onClick={() => setFilters(NO_FILTERS)}>Clear all filters</button>
        </div>
      )}

      <div className="row summary">
        <span className="muted" role="status">{shown.length} of {all.length} anime match{scored.length > 0 && ` · mean score ${(scored.reduce((n, i) => n + i.score, 0) / scored.length).toFixed(1)}`}</span>
        {progress ? <span className="muted" role="status">{progress}</span> : missing.length > 0 && <button onClick={loadDetails}>Fetch missing details ({missing.length})</button>}
        <button disabled={!shown.length} onClick={() => setChecked((c) => new Set([...c, ...shown.map((i) => i.id)]))}>Select all</button>
        <button disabled={!shown.length} onClick={() => onDetails(shown[Math.floor(Math.random() * shown.length)].id)}>Surprise me</button>
        <button disabled={!shown.length} onClick={() => download(`${list.title.replace(/[^\w-]+/g, '_')}.csv`, toCSV(list, shown))}>Export CSV</button>
        {tools}
      </div>
      {bySeries && seriesBusy && <p className="muted" role="status">{seriesBusy}</p>}
      {!shown.length && <p className="panel">{all.length ? 'Nothing matches. Try clearing filters.' : 'This list is empty. Import anime in the Editor.'}</p>}

      {/* Only the rows near the screen are drawn (TanStack Virtual); the probe tells how many shows fit across. */}
      <ul ref={probe} className={`library ${view} !m-0 !h-0 overflow-hidden`} aria-hidden="true" />
      <div ref={listRef} className="relative" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((v) => {
          const row = rows[v.index];
          return (
            <div key={v.key} data-index={v.index} ref={virtual.measureElement} className="absolute inset-x-0 top-0 pb-3"
              style={{ transform: `translateY(${v.start - virtual.options.scrollMargin}px)` }}>
              {row.head ? <h2 className="group-name">{row.head} <span className="muted">{row.count}</span></h2> : (
                <ul className={`library ${view} !m-0`}>
                  {row.entries.map(({ item, members }) => {
                    if (members) return <SeriesEntry key={`s${item.id}`} members={members} items={list.items} same={list.same} series={series} tierOf={tierOf} onOpen={onSeries} />;
                    const tier = tierOf.get(item.id);
                    return <Entry key={item.id} item={item} checked={checked.has(item.id)} tierId={tier?.id ?? 'pool'} tierColor={tier?.color} tiers={tiers} onToggle={handlers.toggle} onMove={handlers.move} onDetails={handlers.details} onEdit={onEdit} onAdd={handlers.add} onLater={handlers.later} onRemove={handlers.remove} />;
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {selected.length > 0 && (
        <div className="bulk" role="group" aria-label="Selected anime">
          <strong role="status">{selected.length} selected{hidden > 0 ? ` (${hidden} hidden by filters)` : ''}</strong>
          <select value="" aria-label="Move selected to tier" onChange={(e) => act({ type: 'move', ids: onBoard, to: e.target.value })}>
            <option value="" disabled>Move to tier…</option>
            {open.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="pool">Unranked</option>
          </select>
          {onCollections && <button onClick={() => setListing(true)}><Icon name="lists" /> Add to list</button>}
          {onQueue && plannedSelected.some((id) => watchlist[id]) && (
            <button onClick={() => { onQueue(plannedSelected.filter((id) => watchlist[id])); setChecked(new Set()); }}>Add to Up next</button>
          )}
          {onEdit && (
            <>
              <select value="" aria-label="Set MAL status of selected" onChange={(e) => setMalBulk({ status: e.target.value })}>
                <option value="" disabled>Set status…</option>
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
              <select value="" aria-label="Set MAL score of selected" onChange={(e) => setMalBulk({ score: Number(e.target.value) })}>
                <option value="" disabled>Set score…</option>
                {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((n) => <option key={n} value={n}>{n || 'No score'}</option>)}
              </select>
            </>
          )}
          <button className="danger" disabled={selected.length === lockedSelected} onClick={() => setRemoving(true)}>Remove</button>
          <button onClick={() => setChecked(new Set())}>Deselect all</button>
          {lockedSelected > 0 && <span className="muted">{lockedSelected} in locked tiers will not move or be removed</span>}
        </div>
      )}

      {listing && <AddToList lists={collections} ids={selected} onChange={onCollections} notify={notify} onClose={() => { setListing(false); setChecked(new Set()); }} />}
      {managing && <ManageLists lists={collections} onChange={onCollections} onShow={(id) => setFilters((f) => ({ ...f, collection: id }))} onClose={() => setManaging(false)} />}

      {malBulk && (
        <Dialog title={`Change ${selected.length} anime on MyAnimeList?`} onClose={() => setMalBulk(null)}>
          <p>{malBulk.status ? `Status becomes “${STATUS_LABELS[malBulk.status]}”.` : `Score becomes ${malBulk.score || 'empty'}.`} This edits your real list and Undo does not reverse it.</p>
          <div className="row end">
            <button onClick={() => setMalBulk(null)}>Cancel</button>
            <button className="primary" onClick={() => { onBoard.forEach((id) => onEdit(id, malBulk)); setMalBulk(null); }}>Change them</button>
          </div>
        </Dialog>
      )}
      {removeOne && (
        <Dialog title={`Remove “${removeOne.title}”?`} onClose={() => setRemoveOne(null)}>
          <p>{removeOne.planned
            ? 'It is removed from Plan to Watch and from your MyAnimeList, and that cannot be undone.'
            : 'It comes off your tier list but stays on your MyAnimeList. You can undo this in the Editor.'}</p>
          <div className="row end">
            <button onClick={() => setRemoveOne(null)}>Cancel</button>
            <button className="danger" onClick={() => {
              if (removeOne.planned) onLater(removeOne, false);
              else act({ type: 'remove', ids: [removeOne.id] });
              onRemoved([removeOne]);
              setChecked((c) => { const n = new Set(c); n.delete(removeOne.id); return n; });
              setRemoveOne(null);
            }}>Remove from list</button>
          </div>
        </Dialog>
      )}
      {removing && (
        <Dialog title={`Remove ${selected.length - lockedSelected} anime?`} onClose={() => setRemoving(false)}>
          <ul className="scroll">{selected.filter((id) => !tierOf.get(id)?.locked).map((id) => <li key={id}>{list.items[id].title}</li>)}</ul>
          <p>{onRemoveMal
            ? 'They are also deleted from your MyAnimeList, with their status and score. That cannot be undone: Undo in the Editor only brings them back here.'
            : plannedSelected.length > 0 ? 'Plan to Watch shows are also removed from your MyAnimeList, and that cannot be undone.' : 'You are not logged in with MyAnimeList, so their entries there stay. You can undo this.'}</p>
          <div className="row end">
            <button onClick={() => setRemoving(false)}>Cancel</button>
            <button className="danger" onClick={() => {
              // One question for everything removed, whether it was watched or only saved.
              const gone = selected.filter((id) => !tierOf.get(id)?.locked).map((id) => list.items[id]);
              act({ type: 'remove', ids: onBoard });
              onRemoveMal?.(onBoard.filter((id) => !tierOf.get(id)?.locked));
              plannedSelected.forEach((id) => onLater(list.items[id], false));
              if (gone.length) onRemoved(gone);
              setRemoving(false); }}>Remove from list</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
