import { useState } from "react";
import DropZone from "./DropZone.jsx";

export default function Pool({ state, dispatch, drag, selection, showScore }) {
  const [search, setSearch] = useState("");
  const [armed, setArmed] = useState(false);

  const q = search.trim().toLowerCase();
  const shown = state.pool.filter((id) => !q || (state.items[id]?.title || "").toLowerCase().includes(q) || id === q.replace(/^#/, ""));
  const hasItems = Object.keys(state.items).length > 0;

  let empty = null;
  if (!hasItems) empty = "Your shows will appear here after you load your list (or try the example list).";
  else if (!state.pool.length) empty = "Everything is ranked.";
  else if (!shown.length) empty = `No unranked shows match “${search}”.`;

  function clearAll() {
    if (!armed) {
      setArmed(true);
      setTimeout(() => setArmed(false), 3000);
      return;
    }
    setArmed(false);
    dispatch({ type: "clear" });
  }

  return (
    <section className="stack">
      <div className="pool-head">
        <h2>Unranked ({state.pool.length})</h2>
        <div className="row">
          <input id="pool-search" type="search" placeholder="Search title or ID" aria-label="Search unranked titles"
            value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" onClick={clearAll}>{armed ? "Click again to clear" : "Clear everything"}</button>
        </div>
      </div>
      <DropZone
        zoneId="pool"
        className="pool"
        ids={shown}
        items={state.items}
        empty={empty}
        drag={drag}
        selection={selection}
        showScore={showScore}
        onMove={(id, to, before) => dispatch({ type: "move", id, to, before })}
      />
    </section>
  );
}
