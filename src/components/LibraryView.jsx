import { useMemo, useState } from "react";
import CoverFace from "./CoverFace.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import MetadataButton from "./MetadataButton.jsx";
import { NO_FILTERS, activeFilters, facets, filterItems, popularityKey } from "../lib/filters.js";
import { lockedIds } from "../lib/tierState.js";

/** Search, filter and bulk-edit. Filtering is view-only; only the bulk buttons change the list. */
export default function LibraryView({ list, dispatch, setStatus, onOpen, initial }) {
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS, ...(initial ? Object.fromEntries(Object.entries(initial).filter(([k]) => k in NO_FILTERS)) : {}) }));
  const [picked, setPicked] = useState(() => new Set());
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState(null); // "remove" | "pool"

  const shown = useMemo(() => filterItems(list, filters), [list, filters]);
  const active = useMemo(() => activeFilters(list, filters), [list, filters]);
  const options = useMemo(() => facets(list), [list]);
  const locked = lockedIds(list);
  const total = Object.keys(list.items).length;
  const selected = [...picked].filter((id) => list.items[id]);
  const hidden = selected.length - shown.filter((r) => picked.has(r.item.id)).length;
  const movable = selected.filter((id) => !locked.has(id));
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const tierId = list.tiers.some((t) => t.id === target && !t.locked) ? target : list.tiers.find((t) => !t.locked)?.id || "";

  function apply(action, verb) {
    // keep the order people see on screen, then anything selected but filtered out
    const visible = shown.map((r) => r.item.id).filter((id) => picked.has(id));
    const ids = [...new Set([...visible, ...selected])];
    dispatch({ ...action, ids });
    const skipped = ids.length - movable.length;
    setStatus(`${verb} ${movable.length} anime.${skipped ? ` ${skipped} in locked tiers were left alone.` : ""} Undo is in the editor (Ctrl+Z).`);
    setPicked(new Set());
    setConfirm(null);
  }

  const toggle = (id) => setPicked((cur) => {
    const next = new Set(cur);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const select = (label, key, entries) => (
    <label className="field">{label}
      <select value={filters[key]} onChange={(e) => set({ [key]: e.target.value })}>
        {entries.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );

  return (
    <section className="stack">
      <h2>Library · {list.title}</h2>
      <div className="panel">
        <div className="row">
          <input type="search" className="grow" id="library-search" placeholder="Search title or MAL ID" aria-label="Search by title or MAL ID" value={filters.q} onChange={(e) => set({ q: e.target.value })} />
          {select("Score", "score", [["any", "Any"], ...[10, 9, 8, 7, 6, 5].map((n) => [String(n), n === 10 ? "10" : `${n} and up`]), ["none", "Unscored"]])}
          {select("Status", "status", [["", "Any"], ...options.statuses.map((s) => [s, s])])}
          {select("Genre", "genre", [["", options.genres.length ? "Any" : "No data"], ...options.genres.map((g) => [g, g])])}
          {select("Year", "year", [["", options.years.length ? "Any" : "No data"], ...options.years.map((y) => [String(y), y])])}
          {select("Tier", "tier", [["", "Any"], ["unranked", "Unranked"], ...list.tiers.map((t) => [t.id, t.name])])}
          {select("Sort by", "sort", [["title", "Title A–Z"], ["score", "MAL score"], ["year", "Release year"], ["added", "Recently added"], ["ranked", "Recently ranked"], ...(popularityKey(list) ? [["popularity", "Popularity"]] : [])])}
        </div>
        <div className="row">
          <span className="hint" role="status">{shown.length} of {total} anime match</span>
          {active.map((a) => (
            <span key={a.key} className="chip">{a.label}<button type="button" aria-label={`Clear filter ${a.label}`} onClick={() => set({ [a.key]: NO_FILTERS[a.key] })}>✕</button></span>
          ))}
          {active.length > 1 && <button type="button" onClick={() => setFilters((f) => ({ ...NO_FILTERS, sort: f.sort }))}>Clear all filters</button>}
        </div>
        <MetadataButton list={list} dispatch={dispatch} />
      </div>

      <div className="bulkbar">
        <div className="row">
          <button type="button" disabled={!shown.length} onClick={() => setPicked((cur) => new Set([...cur, ...shown.map((r) => r.item.id)]))}>Select all visible</button>
          <button type="button" disabled={!shown.length} onClick={() => setPicked((cur) => new Set(shown.map((r) => r.item.id).filter((id) => !cur.has(id))))}>Invert selection</button>
          <button type="button" disabled={!selected.length} onClick={() => setPicked(new Set())}>Deselect all</button>
          <span className="hint">{selected.length} selected{hidden > 0 && ` (${hidden} hidden by filters)`}</span>
        </div>
        <div className="row">
          <select aria-label="Tier to move to" value={tierId} onChange={(e) => setTarget(e.target.value)}>
            {list.tiers.map((t) => <option key={t.id} value={t.id} disabled={t.locked}>{t.name}{t.locked ? " (locked)" : ""}</option>)}
          </select>
          <button type="button" className="primary" disabled={!movable.length || !tierId} onClick={() => apply({ type: "moveMany", to: tierId }, "Moved")}>Move to tier</button>
          <button type="button" disabled={!movable.length} onClick={() => setConfirm("pool")}>Return to unranked</button>
          <button type="button" className="danger-outline" disabled={!movable.length} onClick={() => setConfirm("remove")}>Remove from list</button>
        </div>
      </div>

      {!shown.length ? (
        <div className="empty">
          {total ? (
            <>
              <p>Nothing matches{active.length ? ` ${active.map((a) => a.label).join(" + ")}` : ""}.</p>
              <p className="hint">Try fewer filters, a shorter search, or a MAL ID. Filters only change what you see, never your ranking.</p>
              <button type="button" className="primary" onClick={() => setFilters(NO_FILTERS)}>Clear all filters</button>
            </>
          ) : "Load your list in the Editor first."}
        </div>
      ) : (
        <ul className="library">
          {shown.map(({ item, tier }) => (
            <li key={item.id}>
              <label className={`card${picked.has(item.id) ? " sel" : ""}`} title={item.title}>
                <CoverFace img={item.img} title={item.title} />
                <input type="checkbox" checked={picked.has(item.id)} onChange={() => toggle(item.id)} aria-label={`Select ${item.title}`} />
                {item.score > 0 && <span className="score">{item.score}</span>}
              </label>
              <span className="tag" style={tier ? { background: tier.color, color: "#15131c" } : undefined}>
                {tier ? tier.name : "Unranked"}{locked.has(item.id) && " 🔒"}
              </span>
              <button type="button" className="details-btn" aria-label={`Details for ${item.title}`} onClick={() => onOpen(item.id)}>Details</button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog open={confirm === "remove"} danger title={`Remove ${movable.length} anime from this list?`} confirmLabel="Remove"
        onCancel={() => setConfirm(null)} onConfirm={() => apply({ type: "remove" }, "Removed")}>
        <p>They leave <b>{list.title}</b> along with their tier placement. Other lists aren't affected.</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirm === "pool"} title={`Return ${movable.length} anime to unranked?`} confirmLabel="Return"
        onCancel={() => setConfirm(null)} onConfirm={() => apply({ type: "moveMany", to: "pool" }, "Unranked")}>
        <p>Their tier placement is cleared.</p>
      </ConfirmDialog>
    </section>
  );
}
