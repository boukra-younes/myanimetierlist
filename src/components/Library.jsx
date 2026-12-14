import { memo, useEffect, useState } from 'react';
import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { NO_FILTERS, SORTS, facets, filterItems, filterLabel, tierOfMap } from '../lib/filters.js';
import { fetchDetails } from '../lib/mal.js';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import MalControls from './MalControls.jsx';

const Entry = memo(function Entry({ item, checked, tierName, tierColor, onToggle, onDetails, onEdit }) {
  return (
    <li className={`entry${checked ? ' selected' : ''}`}>
      <label>
        <input type="checkbox" checked={checked} onChange={() => onToggle(item.id)} />
        <span className="thumb"><Cover item={item} /></span>
        <span className="name">{item.title}</span>
      </label>
      <div className="row">
        <span className="tag" style={tierColor ? { background: tierColor, color: '#14152a' } : undefined}>{tierName}</span>
        {onEdit ? <MalControls item={item} onEdit={onEdit} /> : item.score > 0 && <span>★ {item.score}</span>}
        <button onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`}>Details</button>
      </div>
    </li>
  );
});

export default function Library({ list, preset, searchRef, act, dispatch, onDetails, notify, onEdit }) {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS, ...preset }));
  const [sort, setSort] = useState('title');
  const [checked, setChecked] = useState(() => new Set());
  const [removing, setRemoving] = useState(false);
  const [progress, setProgress] = useState('');

  const shown = filterItems(list, query, filters, sort);
  const tierOf = tierOfMap(list);
  const { genres, years } = facets(list);
  const total = Object.keys(list.items).length;
  const selected = [...checked].filter((id) => list.items[id]);
  const hidden = selected.length - shown.filter((i) => checked.has(i.id)).length;
  const missing = Object.values(list.items).filter((i) => !i.genres).map((i) => i.id);
  const open = list.tiers.filter((t) => !t.locked);
  const lockedSelected = selected.filter((id) => tierOf.get(id)?.locked).length;

  // Drop ids that no longer exist (removed, or undone).
  useEffect(() => { setChecked((c) => ([...c].every((id) => list.items[id]) ? c : new Set([...c].filter((id) => list.items[id])))); }, [list.items]);

  const [toggle] = useState(() => (id) => setChecked((c) => {
    const next = new Set(c);
    if (!next.delete(id)) next.add(id);
    return next;
  }));
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const select = (key, label, options) => (
    <label>{label}{' '}
      <select value={filters[key]} onChange={set(key)}>
        <option value="">Any</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );

  async function loadDetails() {
    setProgress(`Fetching 0 of ${missing.length}…`);
    try {
      await fetchDetails(missing, (metaById, done) => {
        dispatch({ type: 'meta', listId: list.id, metaById });
        setProgress(`Fetching ${done} of ${missing.length}…`);
      });
      notify('Details updated');
    } catch (error) { notify(error.message, true); }
    setProgress('');
  }

  const active = Object.entries(filters).filter(([, v]) => v);
  return (
    <>
      <h1>Library</h1>
      <div className="row">
        <input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title or #MAL id (/)" aria-label="Search library" />
        <label>Sort{' '}<select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        {missing.length > 0 && <button onClick={loadDetails} disabled={!!progress}>{progress || `Fetch missing details (${missing.length})`}</button>}
      </div>
      <div className="row">
        {select('score', 'Score', [...[10, 9, 8, 7, 6, 5].map((n) => [String(n), `${n}+`]), ['none', 'Unscored'], ...(filters.score.startsWith('=') ? [[filters.score, `Exactly ${filters.score.slice(1)}`]] : [])])}
        {select('status', 'Status', STATUSES.map((s) => [s, STATUS_LABELS[s]]))}
        {select('genre', 'Genre', genres.map((g) => [g, g]))}
        {select('year', 'Year', years.map((y) => [String(y), String(y)]))}
        {select('tier', 'Tier', [...list.tiers.map((t) => [t.id, t.name]), ['pool', 'Unranked']])}
        {select('ranked', 'Ranked', [['yes', 'Ranked'], ['no', 'Not ranked']])}
      </div>
      {active.length > 0 && (
        <div className="row">
          {active.map(([k, v]) => <button key={k} className="pill" onClick={() => setFilters((f) => ({ ...f, [k]: '' }))} aria-label={`Remove filter ${filterLabel(k, v, list)}`}>{filterLabel(k, v, list)} ✕</button>)}
          <button className="link" onClick={() => setFilters(NO_FILTERS)}>Clear all filters</button>
        </div>
      )}

      <div className="bulk panel">
        <div className="row">
          <strong role="status">{selected.length} selected{hidden > 0 ? ` (${hidden} hidden by filters)` : ''}</strong>
          <button disabled={!shown.length} onClick={() => setChecked((c) => new Set([...c, ...shown.map((i) => i.id)]))}>Select all visible</button>
          <button disabled={!shown.length} onClick={() => setChecked((c) => {
            const next = new Set(c);
            for (const { id } of shown) if (!next.delete(id)) next.add(id);
            return next;
          })}>Invert selection</button>
          <button disabled={!selected.length} onClick={() => setChecked(new Set())}>Deselect all</button>
        </div>
        <div className="row">
          <select value="" disabled={!selected.length} aria-label="Move selected to tier" onChange={(e) => act({ type: 'move', ids: selected, to: e.target.value })}>
            <option value="" disabled>Move to tier…</option>
            {open.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button disabled={!selected.length} onClick={() => act({ type: 'move', ids: selected, to: 'pool' })}>Return to unranked</button>
          <button className="danger" disabled={selected.length === lockedSelected} onClick={() => setRemoving(true)}>Remove from list</button>
          {lockedSelected > 0 && <span className="muted">{lockedSelected} in locked tiers will not change</span>}
        </div>
      </div>

      <p className="muted" role="status">{shown.length} of {total} anime match</p>
      {!shown.length && <p>{total ? 'Nothing matches. Try clearing filters.' : 'This list is empty. Import anime in the Editor.'}</p>}
      <ul className="library">
        {shown.map((item) => (
          <Entry key={item.id} item={item} checked={checked.has(item.id)} tierName={tierOf.get(item.id)?.name ?? 'Unranked'} tierColor={tierOf.get(item.id)?.color} onToggle={toggle} onDetails={onDetails} onEdit={onEdit} />
        ))}
      </ul>

      {removing && (
        <Dialog title={`Remove ${selected.length - lockedSelected} anime?`} onClose={() => setRemoving(false)}>
          <ul className="scroll">{selected.filter((id) => !tierOf.get(id)?.locked).map((id) => <li key={id}>{list.items[id].title}</li>)}</ul>
          <p>You can undo this.</p>
          <div className="row end">
            <button onClick={() => setRemoving(false)}>Cancel</button>
            <button className="danger" onClick={() => { act({ type: 'remove', ids: selected }); setRemoving(false); }}>Remove from list</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
