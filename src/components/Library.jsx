import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { saveText } from '../lib/saveFile.js';
import { NO_FILTERS, SORTS, facets, filterItems, filterLabel, tierOfMap, toCSV } from '../lib/filters.js';
import { fetchDetails } from '../lib/mal.js';
import { pref } from '../lib/storage.js';
import { collect, seriesScore } from '../lib/series.js';
import { words } from '../lib/words.js';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import { AddToList, ManageLists } from './Lists.jsx';
import { SheetDone, SheetFields, SheetGroup } from './Options.jsx';
import TabRow from './TabRow.jsx';
import { PAGE_TITLE } from '../lib/ui.js';
import { NOT_LOGGED_IN, useSites } from '../lib/sites.js';
import { usePhone } from '../lib/usePhone.js';
import MalControls from './MalControls.jsx';
import SeenIt from './SeenIt.jsx';
import Icon from './Icon.jsx';
import { useKept } from '../lib/useKept.js';
import { libraryQuery, readLibrary } from '../lib/libraryAddress.js';
import { PATHS } from '../lib/route.js';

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
// A show in the Library: a poster card, or a row. The list (LIB) says which, with data-view.
const LIB = "group/lib list-none p-0 grid data-[view=grid]:grid-cols-[repeat(auto-fill,minmax(140px,1fr))] data-[view=grid]:gap-3 data-[view=grid]:max-tab:grid-cols-3 data-[view=grid]:max-tab:gap-2 data-[view=rows]:grid-cols-[repeat(auto-fill,minmax(min(100%,420px),1fr))] data-[view=rows]:gap-2";
const ENTRY = "entry relative m-0 p-0 overflow-hidden min-w-0 [content-visibility:visible] @container flex flex-col bg-surface border border-line rounded-[18px] max-tab:rounded-xl shadow-[0_4px_16px_rgb(0_0_0/.08)] [transition:transform_var(--fast),box-shadow_var(--fast)] group-data-[view=grid]/lib:hover:[transform:translateY(-3px)] group-data-[view=grid]/lib:hover:shadow-card group-data-[view=rows]/lib:grid group-data-[view=rows]/lib:grid-cols-[84px_minmax(0,1fr)]";
const SELECTED = "outline-3 outline-accent outline-offset-0";
const COVER = "cover block relative w-full aspect-[225/320] p-0 border-0 rounded-none overflow-hidden [&_img]:size-full [&_img]:object-cover [&_img]:block [&_.nocover]:h-full [&_.ongoing]:top-3.5 [&_.ongoing]:left-11 [&_.ongoing:hover]:top-[11px] group-data-[view=rows]/lib:h-full group-data-[view=rows]/lib:aspect-auto group-data-[view=rows]/lib:min-h-[104px] group-data-[view=rows]/lib:[&_.ongoing]:top-11 group-data-[view=rows]/lib:[&_.ongoing]:left-3.5 group-data-[view=rows]/lib:[&_.ongoing:hover]:top-11";
const SCORE = "score absolute right-1.5 bottom-1.5 bg-[rgb(0_0_0/.78)] text-white rounded-full px-2 text-[.75rem] group-data-[view=rows]/lib:hidden";
const BADGE = "absolute max-w-[70%] overflow-hidden whitespace-nowrap text-ellipsis";
const BADGE_ON = "left-2 bottom-2 min-w-[34px] h-[34px] grid place-items-center py-0 px-2.5 rounded-[11px] text-[1rem] font-extrabold text-[#17171a] bg-(--tier) shadow-[inset_0_1px_0_rgb(255_255_255/.55),0_4px_12px_rgb(0_0_0/.35)]";
const BADGE_OFF = "left-1.5 bottom-1.5 rounded-full py-px px-2.5 text-[.72rem] bg-[rgb(0_0_0/.72)] text-white font-semibold group-data-[view=rows]/lib:hidden";
const REMOVE = "entry-remove absolute top-2 right-2 z-2 grid place-items-center size-[26px] min-w-0 min-h-0 p-0 border-2 border-white enabled:hover:border-muted rounded-full bg-[rgb(0_0_0/.5)] text-white shadow-[0_1px_6px_rgb(0_0_0/.4)] enabled:hover:bg-danger focus-visible:bg-danger disabled:opacity-45 [&_svg]:size-3 group-data-[view=rows]/lib:top-1.5 group-data-[view=rows]/lib:right-auto group-data-[view=rows]/lib:left-10";
const PICK = "pick absolute top-2 left-2 m-0 p-0 min-w-0 min-h-0 appearance-none size-[26px] rounded-full border-2 border-white bg-[rgb(0_0_0/.5)] shadow-[0_1px_6px_rgb(0_0_0/.4)] grid place-items-center accent-accent cursor-pointer checked:bg-accent checked:after:content-[''] checked:after:w-1.5 checked:after:h-[11px] checked:after:-mt-0.5 checked:after:border-solid checked:after:border-white checked:after:border-t-0 checked:after:border-l-0 checked:after:border-r-3 checked:after:border-b-3 checked:after:rotate-45 max-tab:scale-85 max-tab:origin-top-left group-data-[view=rows]/lib:size-[22px] group-data-[view=rows]/lib:top-1.5 group-data-[view=rows]/lib:left-1.5";
const INFO = "info flex flex-col flex-1 min-w-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--tier)_22%,var(--surface)),var(--surface)_75%)] group-data-[view=grid]/lib:justify-start group-data-[view=grid]/lib:p-2 group-data-[view=grid]/lib:gap-1 group-data-[view=rows]/lib:gap-[5px] group-data-[view=rows]/lib:pt-2.5 group-data-[view=rows]/lib:px-2.5 group-data-[view=rows]/lib:pb-3";
const NAME = "[display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden leading-[1.3] min-w-0 group-data-[view=grid]/lib:text-[.85rem] group-data-[view=grid]/lib:min-h-[2.6em] group-data-[view=rows]/lib:text-[.9rem]";
const META = "meta muted whitespace-nowrap overflow-hidden text-ellipsis group-data-[view=grid]/lib:text-[.72rem] group-data-[view=grid]/lib:max-tab:hidden"
const META_ROWS = "group-data-[view=rows]/lib:text-[.75rem]";
const SERIES_ROWS = "group-data-[view=rows]/lib:text-[.8rem]";;
const CONTROLS = "grid gap-1.5 mt-auto pt-1 [&>*]:w-full [&>*]:min-w-0 [&>*]:min-h-8 [&>*]:text-[.75rem] [&>*]:py-[3px] [&>:not(select)]:px-2 [&_select]:px-1.5 [&_select]:max-w-full [&>.tier-pick]:col-span-full [&>.tag]:col-span-full [&>.tag]:grid [&>.tag]:place-items-center [&_.tier-pick]:font-extrabold [&_.tier-pick]:border [&_.tier-pick]:border-transparent [&_.tier-pick]:bg-[color-mix(in_srgb,var(--tier)_28%,var(--surface))] group-data-[view=grid]/lib:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] group-data-[view=grid]/lib:@max-[190px]:grid-cols-1 group-data-[view=grid]/lib:[&>select]:pl-1.5 group-data-[view=grid]/lib:[&>select]:pr-0.5 group-data-[view=grid]/lib:max-tab:grid-cols-1 group-data-[view=grid]/lib:max-tab:gap-1 group-data-[view=grid]/lib:max-tab:[&_:is(select,button)]:text-[.72rem] group-data-[view=grid]/lib:max-tab:[&_:is(select,button)]:py-[3px] group-data-[view=grid]/lib:max-tab:[&_:is(select,button)]:px-1 group-data-[view=grid]/lib:max-tab:[&_:is(select,button)]:min-h-7 group-data-[view=grid]/lib:max-tab:[&>select]:pl-1 group-data-[view=grid]/lib:max-tab:[&>select]:pr-1 group-data-[view=rows]/lib:flex group-data-[view=rows]/lib:flex-wrap group-data-[view=rows]/lib:[&>*]:w-auto group-data-[view=rows]/lib:[&_.tier-pick]:flex-none";
const GROUPS = { '': 'No grouping', tier: 'Tier', status: 'Status', year: 'Year' };
const fetching = new Set(); // lists whose details are being loaded

const Entry = memo(function Entry({ item, checked, tierId, tierColor, tiers, onToggle, onMove, onDetails, onEdit, onAdd, onLater, onRemove }) {
  const locked = tiers.find((t) => t.id === tierId)?.locked;
  return (
    <li className={`${ENTRY}${checked ? ` selected ${SELECTED}` : ''}`} style={{ '--tier': tierColor ?? 'var(--line)' }}>
      <button className={COVER} onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`}>
        <Cover item={item} />
        {item.score > 0 && <span className={SCORE}><Icon name="star" /> {item.score}</span>}
        <span className={`${BADGE} ${tierColor ? BADGE_ON : BADGE_OFF}`}>{item.planned ? 'Plan to Watch' : tiers.find((t) => t.id === tierId)?.name}</span>
      </button>
 {item.planned && <button className={REMOVE} disabled={!!locked} title={locked ? 'Unlock its tier first' : 'Remove from your list'} aria-label={`Remove ${item.title} from your list`} onClick={() => onRemove(item)}><Icon name="x" /></button>}
      <input type="checkbox" className={PICK} checked={checked} onClick={(e) => onToggle(item.id, e.shiftKey)} onChange={() => {}} aria-label={`Select ${item.title}`} />
      <div className={INFO}>
        <strong className={NAME} title={item.title}>{item.title}</strong>
        <span className={`${META} ${META_ROWS}`}>{[item.year, words(item.format), item.studio].filter(Boolean).join(' · ') || STATUS_LABELS[item.status]}</span>
        <div className={CONTROLS}>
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
    <li className={`${ENTRY} series-entry`} style={{ '--tier': tier?.color ?? 'var(--line)' }}>
      <button className={COVER} onClick={() => onOpen(lead.id)} aria-label={`All parts of ${lead.title}`}>
        <Cover item={lead} />
        <span className="parts-count"><Icon name="cards" /> {members.length}</span>
        {score > 0 && <span className={SCORE}><Icon name="star" /> {score}</span>}
      </button>
      <div className={INFO}>
        <strong className={NAME} title={lead.title}>{lead.title}</strong>
        <span className={`${META} ${SERIES_ROWS}`}>{[watched.length && `${watched.length} watched`, members.length - watched.length && `${members.length - watched.length} planned`].filter(Boolean).join(' · ')}</span>
        <div className={CONTROLS}><button onClick={() => onOpen(lead.id)}>See all parts</button></div>
      </div>
    </li>
  );
});

export default function Library({ top, tools, series, seriesBusy, bySeries, onBySeries, onSeries, onRemoved, onRemoveMal, watchlist, collections = [], onCollections, onQueue, onLater, onAdd, list: board, preset, searchRef, act, dispatch, onDetails, notify, onEdit }) {
  // Asked for by the address or by the page that led here; otherwise as they were left.
  const [asked] = useState(() => readLibrary(window.location.search) ?? (preset && !window.history.state?.usr?.used ? { query: '', filters: { ...NO_FILTERS, ...preset } } : null));
  const [query, setQuery] = useKept('library-query', '', asked?.query);
  const [filters, setFilters] = useKept('library-filters', NO_FILTERS, asked?.filters);
  useEffect(() => {
    const write = () => { // also after a step back, which may land on an older address of this page
      if (window.location.pathname !== PATHS.library) return;
      // From here on the address says what is shown, not what the page that led here asked for.
      const at = window.history.state;
      window.history.replaceState(at?.usr ? { ...at, usr: { ...at.usr, used: true } } : at, '', PATHS.library + libraryQuery(query, filters));
    };
    write();
    window.addEventListener('popstate', write);
    return () => window.removeEventListener('popstate', write);
  }, [query, filters]);
  const [sort, setSort] = useState(() => (SORTS[pref.get('lib-sort')] ? pref.get('lib-sort') : 'title'));
  const [reverse, setReverse] = useKept('library-reverse', false);
  const [view, setView] = useState(() => pref.get('lib-view') ?? 'grid');
  const [group, setGroup] = useKept('library-group', '');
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
  const phone = usePhone();
  const sites = useSites();
  const sortControls = (
    <>
      <select value={sort} onChange={(e) => { setSort(e.target.value); pref.set('lib-sort', e.target.value); }} aria-label="Sort">{Object.entries(SORTS).map(([v, t]) => <option key={v} value={v}>Sort: {t}</option>)}</select>
      <button onClick={() => setReverse((r) => !r)} aria-pressed={reverse} aria-label="Reverse order" title="Reverse order"><Icon name="sort" />{phone && ' Reverse'}</button>
      <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group by">{Object.entries(GROUPS).map(([v, t]) => <option key={v} value={v}>{v ? `Group: ${t}` : t}</option>)}</select>
    </>
  );
  const layoutControls = (
    <>
      <button aria-pressed={bySeries} onClick={() => onBySeries(!bySeries)} title="Put the seasons, parts and movies of an anime together"><Icon name="cards" /> One per series</button>
      <span className="segmented max-tab:col-span-full max-tab:grid max-tab:grid-cols-2" role="group" aria-label="Layout">
        {[['grid', 'Posters'], ['rows', 'Rows']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); pref.set('lib-view', v); }}>{t}</button>)}
      </span>
    </>
  );
  const fields = (
    <>
      {select('score', 'Score', [...[10, 9, 8, 7, 6, 5].map((n) => [String(n), `${n}+`]), ['none', 'Unscored'], ...(filters.score.startsWith('=') ? [[filters.score, `Exactly ${filters.score.slice(1)}`]] : [])])}
      {select('genre', 'Genre', genres.map((g) => [g, g]))}
      {select('year', 'Year', years.map((y) => [String(y), String(y)]))}
      {select('format', 'Format', formats.map((f) => [f, words(f)]))}
      {select('studio', 'Studio', studios.map((s) => [s, s]))}
      {select('tier', 'Tier', tiers.map((t) => [t.id, t.name]))}
      {select('ranked', 'Ranked', [['yes', 'Ranked'], ['no', 'Not ranked']])}
      {onCollections && select('collection', 'List', collections.map((c) => [c.id, `${c.name} (${c.ids.length})`]))}
      {onCollections && <button className="max-tab:col-span-full" onClick={() => setManaging(true)}><Icon name="lists" /> Manage lists</button>}
    </>
  );
  // On phones these sit in the same sheet as the filters, which closes once one is used.
  const use = (run) => () => { if (phone) setShowFilters(false); run(); };
  const actions = (
    <>
      <button disabled={!shown.length} onClick={use(() => setChecked((c) => new Set([...c, ...shown.map((i) => i.id)])))}>Select all</button>
      <button disabled={!shown.length} onClick={use(() => onDetails(shown[Math.floor(Math.random() * shown.length)].id))}>Surprise me</button>
      <button disabled={!shown.length} onClick={use(() => saveText(`${list.title.replace(/[^\w-]+/g, '_')}.csv`, toCSV(list, shown), notify))}>Export CSV</button>
    </>
  );
  const statusCount = (s) => all.filter((i) => i.status === s).length;

  return (
    <>
      <h1 className={PAGE_TITLE}>Library</h1>
      {top}
      <TabRow label="Status" value={filters.status} className="row status-tabs max-tab:mt-0 [&_.n]:opacity-65 [&_.n]:font-medium">
        {[['', 'All', all.length], ...STATUSES.map((s) => [s, STATUS_LABELS[s], statusCount(s)])].filter(([s, , n]) => !s || n).map(([s, label, n]) => (
          <button key={s} aria-pressed={filters.status === s} className={filters.status === s ? 'primary' : ''} onClick={() => setFilters((f) => ({ ...f, status: s }))}>{label} <span className="n">{n}</span></button>
        ))}
      </TabRow>
      <span className="block h-0 scroll-mt-20 max-tab:scroll-mt-[calc(env(safe-area-inset-top)+64px)]" ref={markRef} aria-hidden="true" />
      <div className={`row lib-search sticky top-[72px] z-3 flex-nowrap -mx-2 py-1.5 px-2 border rounded-3xl transition-[background-color,box-shadow,border-color] duration-180 ease-(--ease) motion-reduce:transition-none max-tab:top-[calc(env(safe-area-inset-top)+57px)] max-tab:z-2 max-tab:-mx-1.5 max-tab:py-[5px] max-tab:px-1.5 ${stuck ? 'stuck bg-glass backdrop-blur-[18px] border-line shadow-card' : 'border-transparent'}`}>
        <input ref={searchRef} type="search" className="flex-1 min-w-[180px]" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={phone ? 'Title or #MAL id' : 'Title or #MAL id (/)'} aria-label="Search library" />
        {!phone && sortControls}
        <button aria-expanded={showFilters} aria-haspopup={phone ? 'dialog' : undefined} onClick={() => {
          // On a wide window filters open below the controls: from far down the list, go back up to them.
          if (!phone && !showFilters && stuck) markRef.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          setShowFilters((v) => !v);
        }}>{phone && <><Icon name="filters" />{' '}</>}Filters{active.length ? ` (${active.length})` : ''}</button>
      </div>
      {showFilters && !phone && <div className="row panel filter-panel gap-3">{fields}</div>}
      {showFilters && phone && (
        <Dialog title="Sort and filter" className="sheet" onClose={() => setShowFilters(false)}>
          <SheetGroup title="Sort and layout"><SheetFields>{sortControls}{layoutControls}</SheetFields></SheetGroup>
          <SheetGroup title="Filter by"><SheetFields className="filter-panel">{fields}</SheetFields></SheetGroup>
          <SheetGroup title="These shows"><div className="grid grid-cols-3 gap-2 [&_button]:px-1.5 [&_button]:text-[.82rem]">{actions}</div></SheetGroup>
          <SheetDone onClick={() => setShowFilters(false)}>Show {shown.length} anime</SheetDone>
        </Dialog>
      )}
      {active.length > 0 && (
        <div className="row">
          {active.map(([k, v]) => <button key={k} className="pill" onClick={() => setFilters((f) => ({ ...f, [k]: '' }))} aria-label={`Remove filter ${filterLabel(k, v, list, collections)}`}>{filterLabel(k, v, list, collections)} <Icon name="x" /></button>)}
          <button className="link" onClick={() => setFilters(NO_FILTERS)}>Clear all filters</button>
        </div>
      )}

      <div className="row tab:[&_button]:py-[5px] tab:[&_button]:px-3 [&_button]:text-[.82rem] [&_button]:min-h-8 max-tab:my-1 max-tab:flex-nowrap">
        <span className="muted max-tab:mr-auto max-tab:text-[.85rem]" role="status">{phone ? `${shown.length === all.length ? '' : `${shown.length} of `}${all.length} anime` : `${shown.length} of ${all.length} anime match`}{scored.length > 0 && ` · mean${phone ? '' : ' score'} ${(scored.reduce((n, i) => n + i.score, 0) / scored.length).toFixed(1)}`}</span>
        {progress ? <span className="muted max-tab:hidden" role="status">{progress}</span> : missing.length > 0 && <button className="max-tab:min-w-0 max-tab:truncate" onClick={loadDetails}>Fetch missing details ({missing.length})</button>}
        {!phone && actions}
        {tools}
        {!phone && <span className="row m-0 ml-auto">{layoutControls}</span>}
      </div>
      {bySeries && seriesBusy && <p className="muted" role="status">{seriesBusy}</p>}
      {!shown.length && <p className="panel">{all.length ? 'Nothing matches. Try clearing filters.' : 'This list is empty. Import anime in the Editor.'}</p>}

      {/* Only the rows near the screen are drawn (TanStack Virtual); the probe tells how many shows fit across. */}
      <ul ref={probe} data-view={view} className={`library ${LIB} !m-0 !h-0 overflow-hidden`} aria-hidden="true" />
      <div ref={listRef} className="relative" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((v) => {
          const row = rows[v.index];
          return (
            <div key={v.key} data-index={v.index} ref={virtual.measureElement} className="absolute inset-x-0 top-0 pb-3"
              style={{ transform: `translateY(${v.start - virtual.options.scrollMargin}px)` }}>
              {row.head ? <h2 className="group-name">{row.head} <span className="muted">{row.count}</span></h2> : (
                <ul data-view={view} className={`library ${LIB} !m-0`}>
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
        <div className="sticky bottom-2.5 z-3 flex flex-wrap gap-2 items-center my-3 py-3 px-4 bg-[color-mix(in_srgb,var(--surface)_96%,transparent)] border border-line rounded-card shadow-card max-tab:bottom-[calc(var(--tabbar)+8px)] max-tab:[&_:is(select,button)]:text-[.8rem] max-tab:[&_:is(select,button)]:py-1 max-tab:[&_:is(select,button)]:px-2.5" role="group" aria-label="Selected anime">
          <strong role="status">{selected.length} selected{hidden > 0 ? ` (${hidden} hidden by filters)` : ''}</strong>
          <select value="" aria-label="Move selected to tier" disabled={!onBoard.length} onChange={(e) => act({ type: 'move', ids: onBoard, to: e.target.value })}>
            <option value="" disabled>Move to tier…</option>
            {open.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="pool">Unranked</option>
          </select>
          {onCollections && <button onClick={() => setListing(true)}><Icon name="lists" /> Add to list</button>}
          {onQueue && plannedSelected.some((id) => watchlist[id]) && (
            <button onClick={() => { onQueue(plannedSelected.filter((id) => watchlist[id])); setChecked(new Set()); }}>Add to Up next</button>
          )}
          {onEdit && onBoard.length > 0 && (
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
        <Dialog title={`Change ${onBoard.length} anime on ${sites}?`} onClose={() => setMalBulk(null)}>
          <p>{malBulk.status ? `Status becomes “${STATUS_LABELS[malBulk.status]}”.` : `Score becomes ${malBulk.score || 'empty'}.`} This edits your real list and Undo does not reverse it.</p>
          {plannedSelected.length > 0 && <p className="muted">{plannedSelected.length === 1 ? 'The selected Plan to Watch show is' : `The ${plannedSelected.length} selected Plan to Watch shows are`} left as {plannedSelected.length === 1 ? 'it is' : 'they are'}.</p>}
          <div className="row end">
            <button onClick={() => setMalBulk(null)}>Cancel</button>
            <button className="primary" onClick={() => { onBoard.forEach((id) => onEdit(id, malBulk)); setMalBulk(null); }}>Change them</button>
          </div>
        </Dialog>
      )}
      {removeOne && (
        <Dialog title={`Remove “${removeOne.title}”?`} onClose={() => setRemoveOne(null)}>
          <p>{onRemoveMal ? `It is removed from Plan to Watch and from your ${sites}, and that cannot be undone.` : `It is removed from Plan to Watch. ${NOT_LOGGED_IN}`}</p>
          <div className="row end">
            <button onClick={() => setRemoveOne(null)}>Cancel</button>
            <button className="danger" onClick={() => {
              onLater(removeOne, false); // only Plan to Watch shows have the button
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
            ? `They are also deleted from your ${sites}, with their status and score. That cannot be undone: Undo in the Editor only brings shows on your tier list back here.`
            : `${NOT_LOGGED_IN} ${plannedSelected.length > 0 ? 'Undo brings back the shows on your tier list, not the Plan to Watch ones.' : 'You can undo this.'}`}</p>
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
