// Optimistic MAL edits: show the change at once, send writes one at a time, roll back if MAL refuses.
// apply(id, byList) sets item fields per list; current(id) reads {listId: {status, score}}.
export function createMalWriter({ post, current, apply, notify }) {
  let chain = Promise.resolve();
  const state = new Map(); // id -> {good: byList, pending: [patch]}

  const spread = (byList, patch) => Object.fromEntries(Object.keys(byList).map((l) => [l, { ...byList[l], ...patch }]));

  function write(id, patch, { onlyIfMissing = false } = {}) {
    const entry = state.get(id) ?? { good: current(id), pending: [] };
    state.set(id, entry);
    entry.pending.push(patch);
    apply(id, spread(current(id), patch));
    const run = chain.then(async () => {
      let res;
      try { res = await post({ id, ...patch, onlyIfMissing }); } catch { res = { status: 0 }; }
      entry.pending.shift();
      const later = Object.assign({}, ...entry.pending);
      if (res.status === 200) {
        const saved = { status: res.body.status ?? patch.status, score: res.body.score ?? patch.score };
        for (const k of Object.keys(saved)) if (saved[k] === undefined) delete saved[k];
        entry.good = spread({ ...current(id), ...entry.good }, saved);
        if (res.body.existing) apply(id, spread(current(id), { ...saved, ...later }));
      } else {
        // Undo only the fields that no newer change has touched.
        const back = {};
        for (const [listId, was] of Object.entries(entry.good)) {
          back[listId] = Object.fromEntries(Object.keys(patch).filter((k) => !(k in later)).map((k) => [k, was[k]]));
        }
        apply(id, back);
        notify(`MyAnimeList was not updated: ${res.body?.error ?? 'no connection'}`, true);
      }
      if (!entry.pending.length) state.delete(id);
    });
    chain = run.catch(() => {});
    return run;
  }
  return { write, pending: () => [...state.keys()] };
}
