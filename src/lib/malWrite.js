// Optimistic MAL edits: show the change at once, send writes one at a time, roll back if MAL refuses.
// apply(id, byList) sets item fields per list; current(id) reads {listId: {status, score}}.
export function createMalWriter({ post, current, apply, notify, name = 'MyAnimeList' }) {
  let chain = Promise.resolve();
  const state = new Map(); // id -> {good: byList, pending: [patch]}

  // A list that was being read while a show was changed has the show as it was before: such shows are left as they are here.
  const busy = new Map(); // id -> changes on their way
  const last = new Map(); // id -> when it was last changed or saved
  /** Marks a show as being changed until the returned function is called. */
  function hold(id) {
    busy.set(id, (busy.get(id) ?? 0) + 1);
    last.set(id, Date.now());
    return () => { busy.set(id, busy.get(id) - 1); if (!busy.get(id)) busy.delete(id); last.set(id, Date.now()); };
  }
  /** The shows changed since `time`, or being changed now. */
  const changedSince = (time) => new Set([...busy.keys(), ...[...last].filter(([, at]) => at >= time).map(([id]) => id)]);

  const spread = (byList, patch) => Object.fromEntries(Object.keys(byList).map((l) => [l, { ...byList[l], ...patch }]));

  function write(id, patch, { onlyIfMissing = false } = {}) {
    const entry = state.get(id) ?? { good: current(id), pending: [] };
    state.set(id, entry);
    entry.pending.push(patch);
    const release = hold(id);
    apply(id, spread(current(id), patch));
    const run = chain.then(async () => {
      let res;
      try { res = await post({ id, ...patch, onlyIfMissing }); } catch { res = { status: 0 }; }
      entry.pending.shift();
      const later = Object.assign({}, ...entry.pending);
      if (res.status === 200) {
        const saved = { status: res.body.status ?? patch.status, score: res.body.score ?? patch.score, progress: res.body.progress ?? patch.progress };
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
        notify(`${name} was not updated: ${res.body?.error ?? 'no connection'}`, true);
      }
      if (!entry.pending.length) state.delete(id);
    }).finally(release);
    chain = run.catch(() => {});
    return run;
  }
  // Takes a show off the MAL list, after any earlier write. Without `everything` only a Plan to Watch entry goes;
  // with it (the person confirmed removing that show) the entry goes whatever its status.
  function remove(id, { everything = false } = {}) {
    const release = hold(id);
    const run = chain.then(async () => {
      let res;
      try { res = await post({ id, remove: true, ...(everything && { everything: true }) }); } catch { res = { status: 0 }; }
      if (res.status !== 200) notify(`Not removed from ${name}: ${res.body?.error ?? 'no connection'}`, true);
      else if (res.body.kept) notify(`Kept on ${name}: it is not a Plan to Watch entry there`, true);
      else if (everything) notify(`Also removed from ${name}`);
    }).finally(release);
    chain = run.catch(() => {});
    return run;
  }
  return { write, remove, hold, changedSince };
}
