// Keeps the MyAnimeList and AniList lists the same. For a show on both, the side changed last wins; a show on one
// side only is copied to the other, unless it was on both last time (then it was removed there, and goes here too).
// `paired`: the shows that were on both lists after the last sync on this device.

import { apart, fitCount } from './aniParts.js';

const FIELDS = ['status', 'score', 'progress'];
const DATES = ['started', 'finished'];

/** True when `x` must change to become `want`. Dates are only ever filled in, never cleared. */
export function differs(x, want) {
  return FIELDS.some((k) => (x[k] ?? 0) !== (want[k] ?? 0)) || DATES.some((k) => want[k] && x[k] !== want[k]);
}

const pick = (e) => ({ status: e.status, score: e.score ?? 0, progress: e.progress ?? 0 });

// A show in parts on AniList (`parts`, see aniParts.js) that was never the same on both: the side that is further along
// wins, so a part finished on AniList is not taken back because MyAnimeList was changed later. Once both have been the
// same (`agreed`), and for every other show, the side changed last wins: that is how an episode is taken back.
function winner(m, a, agreed) {
  if (a.parts && !agreed && (a.progress ?? 0) !== (m.progress ?? 0)) return (a.progress ?? 0) > (m.progress ?? 0) ? [a, m] : [m, a];
  return (a.updated ?? 0) > (m.updated ?? 0) ? [a, m] : [m, a];
}

/**
 * mal, ani: entries {id (MAL id), status, score 0-10, progress, started?, finished?, updated (ms)}; ani entries also
 * carry aniId and entryId. Returns {merged, toMal, toAni, delMal, delAni, both}.
 * `agreed`: the shows in parts on AniList that have been the same on both.
 * Removals are only copied when there are few of them: many at once is more likely a list that failed to load.
 */
export function planSync(mal, ani, paired = new Set(), agreed = new Set()) {
  const M = new Map(mal.map((e) => [e.id, e]));
  const A = new Map(ani.map((e) => [e.id, e]));
  const merged = [];
  const toMal = [];
  const toAni = [];
  const both = [];
  let delMal = [];
  let delAni = [];
  for (const [id, m] of M) {
    const raw = A.get(id);
    if (!raw) {
      if (paired.has(id)) delMal.push(m);
      else { toAni.push({ id, ...pick(m), ...dates(m), episodes: m.episodes }); merged.push(m); }
      continue;
    }
    both.push(id);
    // The two sites count the show differently, and it is not in known parts.
    let a = raw;
    if (!raw.parts && m.episodes > 0 && raw.episodes > 0 && m.episodes !== raw.episodes) {
      const least = Math.min(m.episodes, raw.episodes);
      const beyond = [m, raw].some((e) => e.status === 'completed' || (e.progress ?? 0) > least);
      // Far apart (one has the seasons as one show): past what both have, each keeps its own; the app follows MyAnimeList.
      if (beyond && apart(m.episodes, raw.episodes)) { merged.push({ ...raw, ...m }); continue; }
      const agree = raw.status === m.status && fitCount(pick(m), m.episodes, raw.episodes).progress === (raw.progress ?? 0);
      a = { ...raw, progress: agree ? m.progress ?? 0 : raw.status === 'completed' ? m.episodes : Math.min(raw.progress ?? 0, m.episodes) };
    }
    const [w, l] = winner(m, a, agreed.has(id));
    const want = { ...pick(w), ...(a.parts && { score: w.score || l.score || 0 }), ...dates(w, l) };
    if (differs(m, want)) toMal.push({ id, ...want });
    // REPEATING on AniList reads as Completed; it is not turned into Completed.
    if (differs(a, want)) toAni.push({ id, aniId: a.aniId, ...want, episodes: m.episodes });
    merged.push({ ...a, ...m, img: m.img ?? a.img, ...want });
  }
  for (const [id, a] of A) {
    if (M.has(id)) continue;
    if (paired.has(id)) delAni.push(a);
    else { toMal.push({ id, ...pick(a), ...dates(a) }); merged.push(a); }
  }
  const cap = Math.max(5, Math.floor((M.size + A.size) / 2 * 0.05));
  if (delMal.length + delAni.length > cap) {
    for (const m of delMal) { toAni.push({ id: m.id, ...pick(m), ...dates(m), episodes: m.episodes }); merged.push(m); }
    for (const a of delAni) { toMal.push({ id: a.id, ...pick(a), ...dates(a) }); merged.push(a); }
    delMal = [];
    delAni = [];
  }
  return { merged, toMal, toAni, delMal, delAni, both };
}

function dates(w, l = {}) {
  const out = {};
  for (const k of DATES) if (w[k] ?? l[k]) out[k] = w[k] ?? l[k];
  return out;
}

const KEY = (acct) => `atl:paired:${acct}`;
/** For the shows in parts that agree on both lists, use `${acct}:parts`. */
export function readPaired(acct, store = globalThis.localStorage) {
  try { return new Set(JSON.parse(store.getItem(KEY(acct)) ?? '[]')); } catch { return new Set(); }
}
export function savePaired(acct, ids, store = globalThis.localStorage) {
  try { store.setItem(KEY(acct), JSON.stringify([...ids])); } catch { /* storage full: the next sync copies instead of removing */ }
}

const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const BATCH = 20;

/**
 * Carries out a plan. ani: {ids(malIds) -> Map, save(entries), remove(entryIds)} one batch per call; writeMal(change)
 * -> {status, body}. Resolves {paired, toAni, toMal, removed, missing, error}: what is now on both lists, how many
 * changes went each way, and the first error that stopped a side (the other side still goes ahead).
 */
export async function applySync(plan, { ani, writeMal, onProgress = () => {}, onWait = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const paired = new Set(plan.both);
  const result = { toAni: 0, toMal: 0, removed: 0, missing: 0, error: null, failed: new Set() };
  const total = plan.toAni.length + plan.delAni.length + plan.toMal.length + plan.delMal.length;
  let n = 0;
  const step = (k = 1) => { n += k; onProgress(n, total); };
  // AniList allows only so many requests a minute: when it says it is busy, wait a minute and go on.
  let size = BATCH;
  const patient = async (run) => {
    for (let tries = 0; ; tries++) {
      try { return await run(); } catch (error) {
        if (!error.busy || tries >= 20) throw error;
        size = Math.max(5, Math.floor(size / 2));
        onWait();
        await wait(60000);
      }
    }
  };

  try {
    const need = plan.toAni.filter((e) => !e.aniId).map((e) => e.id);
    const found = need.length ? await patient(() => ani.ids(need)) : new Map();
    const save = plan.toAni.map((e) => ({ ...e, aniId: e.aniId ?? found.get(e.id) })).filter((e) => e.aniId);
    result.missing = plan.toAni.length - save.length;
    step(result.missing);
    for (let i = 0; i < save.length;) {
      const part = await patient(async () => { const p = save.slice(i, i + size); await ani.save(p); return p; }); // smaller after a wait
      for (const e of part) paired.add(e.id);
      result.toAni += part.length;
      i += part.length;
      step(part.length);
    }
    const gone = plan.delAni.flatMap((a) => a.entryIds ?? a.entryId).filter(Boolean);
    for (let i = 0; i < gone.length;) {
      const part = await patient(async () => { const p = gone.slice(i, i + size); await ani.remove(p); return p; });
      result.removed += part.length;
      i += part.length;
      step(part.length);
    }
  } catch (error) { result.error ??= error; }

  for (const e of plan.toMal) {
    const change = { id: e.id, status: e.status, score: e.score ?? 0, progress: e.progress ?? 0 };
    if (FULL_DATE.test(e.started ?? '')) change.started = e.started;
    if (FULL_DATE.test(e.finished ?? '')) change.finished = e.finished;
    const res = await writeMal(change).catch(() => ({ status: 0, body: null }));
    if (res.status === 401) { result.error ??= new Error(res.body?.error ?? 'Your MyAnimeList login expired'); break; }
    if (res.status === 200) { paired.add(e.id); result.toMal += 1; } else result.failed.add(e.id);
    step();
  }
  for (const m of plan.delMal) {
    const res = await writeMal({ id: m.id, remove: true, everything: true }).catch(() => ({ status: 0 }));
    if (res.status === 401) break;
    if (res.status === 200) result.removed += 1;
    step();
  }
  return { ...result, paired };
}
