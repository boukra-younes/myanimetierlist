// The person's own AniList list: reading it, saving changes to it, and keeping it the same as MyAnimeList.
// Login is AniList's browser (implicit) flow: only the public client id is needed. The server checks the token and
// keeps it with the account, so every device logged in to the account can use it (see server/accounts.js).
import { anilist, getMalFacts } from './anilist.js';
import { fitCount, joinParts, spreadParts } from './aniParts.js';
import { readMany, writeMany } from './cache.js';
import { englishName } from '../../shared/animeCard.js';

export const ANILIST_CLIENT_ID = '60445';
const KEY = 'atl:anilist-token';
const LINK_KEY = 'atl:anilist-link';
export const TO_ANI = { watching: 'CURRENT', completed: 'COMPLETED', on_hold: 'PAUSED', dropped: 'DROPPED', plan_to_watch: 'PLANNING' };
export const FROM_ANI = { CURRENT: 'watching', REPEATING: 'completed', COMPLETED: 'completed', PAUSED: 'on_hold', DROPPED: 'dropped', PLANNING: 'plan_to_watch' };
export const STATUS_MAP = TO_ANI;

export const anilistLoginUrl = () => `https://anilist.co/api/v2/oauth/authorize?client_id=${ANILIST_CLIENT_ID}&response_type=token`;
export const getToken = (store = globalThis.localStorage) => { try { return store.getItem(KEY) || ''; } catch { return ''; } };
export const setToken = (t, store = globalThis.localStorage) => { try { t ? store.setItem(KEY, t) : store.removeItem(KEY); } catch { /* storage blocked */ } };

/** Sends the person to AniList's login. `link` adds AniList to the account already logged in. */
export function startAnilistLogin(link = false, win = window) {
  try { win.sessionStorage.setItem(LINK_KEY, link ? '1' : ''); } catch { /* storage blocked */ }
  win.location.assign(anilistLoginUrl());
}

/** Takes the token from the address after AniList sends the person back, then clears it from the address bar. */
export function captureToken(loc = location, hist = history, store = localStorage) {
  const m = /[#&]access_token=([A-Za-z0-9._-]+)/.exec(loc.hash);
  if (!m) return null;
  setToken(m[1], store);
  hist.replaceState(null, '', loc.pathname + loc.search);
  return m[1];
}

/** Logs in (or links AniList) with a token from AniList's login; resolves the address to go to next. */
export async function finishAnilistLogin(token, win = window) {
  let link = false;
  try { link = win.sessionStorage.getItem(LINK_KEY) === '1'; win.sessionStorage.removeItem(LINK_KEY); } catch { /* storage blocked */ }
  const res = await win.fetch('/api/callback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anilist: token, link }) }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (res?.ok) return link ? '/?linked=ani' : '/';
  setToken('');
  return `/?login=${link ? 'link-failed' : 'failed'}&why=${encodeURIComponent(body?.error ?? 'AniList login did not finish')}`;
}

// ---- dates and entries ----
const pad = (n) => String(n).padStart(2, '0');
export function fromFuzzy(d) {
  if (!d?.year) return undefined;
  return d.month ? `${d.year}-${pad(d.month)}${d.day ? `-${pad(d.day)}` : ''}` : String(d.year);
}
function toFuzzy(text) {
  const [year, month, day] = text.split('-').map(Number);
  return `{year:${year}${month ? `,month:${month}` : ''}${day ? `,day:${day}` : ''}}`;
}

/** One AniList list entry in the app's shape (MAL ids; scores 0-10). Null for shows MAL does not have. */
export function fromAniEntry(e) {
  const m = e.media ?? {};
  if (!m.idMal) return null;
  const en = englishName(m);
  return {
    id: String(m.idMal), aniId: m.id, entryId: e.id, aniStatus: e.status,
    status: FROM_ANI[e.status] ?? 'plan_to_watch', score: Math.round((e.score ?? 0) / 10), progress: e.progress ?? 0,
    ...(fromFuzzy(e.startedAt) && { started: fromFuzzy(e.startedAt) }), ...(fromFuzzy(e.completedAt) && { finished: fromFuzzy(e.completedAt) }),
    ...(e.repeat > 0 && { rewatched: e.repeat }), updated: (e.updatedAt ?? 0) * 1000,
    title: (en || m.title?.romaji || `#${m.idMal}`).slice(0, 300), ...(en && { en: true }),
    ...(m.coverImage?.large && { img: m.coverImage.large }), ...(m.episodes > 0 && { episodes: m.episodes }),
  };
}

const ENTRY = 'id status score(format:POINT_100) progress repeat updatedAt startedAt{year month day} completedAt{year month day} media{id idMal episodes title{english romaji} synonyms coverImage{large}}';
const ids = new Map(); // MAL id -> AniList id
const split = new Map(); // MAL id -> its parts on AniList (aniParts.js), or null when it is one entry there too
const lengths = new Map(); // MAL id -> episodes of its AniList entry
const mine = new Map(); // AniList id -> { status, progress }: the person's entries, as last read or saved
const DAY = 24 * 3600 * 1000;

const LINKED = 'id idMal episodes relations{edges{relationType node{id idMal type episodes}}}';
const nextPart = (m) => (m?.relations?.edges ?? []).find((e) => e.relationType === 'SEQUEL' && e.node?.type === 'ANIME' && !e.node.idMal && e.node.episodes > 0)?.node;

/** The parts of an AniList entry that is only the start of a MyAnimeList show of `total` episodes, or null. */
async function followParts(media, total, token) {
  const parts = [{ aniId: media.id, episodes: media.episodes }];
  let count = media.episodes;
  for (let next = nextPart(media); next && count < total && parts.length < 6;) {
    parts.push({ aniId: next.id, episodes: next.episodes });
    count += next.episodes;
    if (count >= total) break;
    next = nextPart((await anilist(`query($ids:[Int]){Page(perPage:1){media(id_in:$ids,type:ANIME){${LINKED}}}}`, { ids: [next.id] }, false, token)).Page?.media?.[0]);
  }
  return count === total && parts.length > 1 ? parts : null; // only when it adds up exactly
}

/** Looks shows up on AniList: their ids there, and their parts. `totals`: Map MAL id -> episodes, where known. */
async function lookUp(malIds, token, totals = new Map()) {
  for (let i = 0; i < malIds.length; i += 50) {
    const batch = malIds.slice(i, i + 50);
    const data = await anilist(`query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){${LINKED}}}}`, { ids: batch.map(Number) }, false, token);
    const found = [];
    for (const m of data.Page?.media ?? []) {
      const id = String(m.idMal);
      let parts = null;
      if (nextPart(m) && m.episodes > 0) {
        const total = totals.get(id) ?? await getMalFacts(id).then((f) => f.episodes, () => 0);
        if (!total) { if (!ids.has(id)) ids.set(id, m.id); continue; } // not known now: its parts are asked again next time rather than guessed
        if (total > m.episodes) parts = await followParts(m, total, token);
      }
      if (!ids.has(id)) ids.set(id, m.id);
      split.set(id, parts);
      if (m.episodes) lengths.set(id, m.episodes);
      found.push([`parts3:${id}`, { aniId: m.id, parts, episodes: m.episodes ?? 0 }]);
    }
    await writeMany(found);
  }
}

/** Makes sure it is known whether these shows are in parts on AniList: from this visit, this browser, else AniList. */
async function knowParts(malIds, token, totals) {
  const need = malIds.filter((id) => !split.has(id));
  if (!need.length) return;
  for (const [key, { aniId, parts, episodes }] of Object.entries(await readMany(need.map((id) => `parts3:${id}`), 14 * DAY))) {
    const id = key.slice(7);
    if (!ids.has(id)) ids.set(id, aniId);
    split.set(id, parts);
    if (episodes) lengths.set(id, episodes);
  }
  await lookUp(need.filter((id) => !split.has(id)), token, totals);
}

/** The whole AniList anime list of `userId`. `unmatched`: entries for shows MyAnimeList does not have. */
export async function fetchAniList(userId, token, onProgress = () => {}) {
  mine.clear();
  const items = [];
  const loose = new Map(); // entries MyAnimeList has no id for: some are later parts of a show it does have
  let unmatched = 0;
  for (let chunk = 1; chunk < 40; chunk++) {
    const data = await anilist(`query($u:Int,$c:Int){MediaListCollection(userId:$u,type:ANIME,chunk:$c,perChunk:500){hasNextChunk lists{isCustomList entries{${ENTRY}}}}}`, { u: userId, c: chunk }, true, token);
    const col = data.MediaListCollection;
    for (const list of col?.lists ?? []) {
      if (list.isCustomList) continue; // the same entries again
      for (const e of list.entries) {
        const item = fromAniEntry(e);
        if (e.media?.id) mine.set(e.media.id, { status: FROM_ANI[e.status], progress: e.progress ?? 0 });
        if (!item) { unmatched += 1; if (e.media?.id) loose.set(e.media.id, fromAniEntry({ ...e, media: { ...e.media, idMal: -1 } })); continue; }
        ids.set(item.id, item.aniId);
        if (item.episodes) lengths.set(item.id, item.episodes);
        items.push(item);
      }
    }
    onProgress(`Loaded ${items.length} anime from AniList…`);
    if (!col?.hasNextChunk) break;
  }
  return { items, unmatched, loose };
}

/**
 * The AniList list in MyAnimeList's entries: shows AniList has in parts are put together. `totals`: Map MAL id ->
 * { episodes, title } as MyAnimeList has it. `unsure`: ids whose parts could not be looked up now, best left alone.
 */
export async function wholeShows({ items, loose, unmatched }, totals, token) {
  const short = [];
  for (const i of items) {
    const total = totals.get(i.id)?.episodes;
    if (!total) continue;
    if (i.episodes && total > i.episodes) short.push(i.id); else if (!split.get(i.id)) split.set(i.id, null);
  }
  const unsure = new Set();
  try { await knowParts(short, token, new Map(short.map((id) => [id, totals.get(id).episodes]))); } catch (error) {
    if (error.expired) throw error;
    for (const id of short) if (!split.has(id)) unsure.add(id);
  }
  let joined = 0;
  const whole = items.map((i) => {
    const parts = split.get(i.id);
    if (!parts) return i;
    joined += parts.filter((p) => loose.has(p.aniId)).length;
    const title = totals.get(i.id)?.title;
    return { ...joinParts(i.id, parts, new Map([[i.aniId, i], ...loose])), ...(title && { title }) };
  });
  return { items: whole, unmatched: unmatched - joined, unsure };
}

/** AniList ids of MAL shows, 50 at a time; shows AniList does not have are left out. */
export async function aniIds(malIds, token) {
  await lookUp([...new Set(malIds)].filter((id) => !ids.has(id)), token);
  return new Map(malIds.filter((id) => ids.has(id)).map((id) => [id, ids.get(id)]));
}

/** The arguments of one SaveMediaListEntry, written out (all values are numbers or known names). */
export function saveArgs(aniId, patch) {
  const args = [`mediaId:${Number(aniId)}`];
  if (TO_ANI[patch.status]) args.push(`status:${TO_ANI[patch.status]}`);
  if (Number.isFinite(patch.score)) args.push(`scoreRaw:${Math.max(0, Math.min(100, Math.round(patch.score * 10)))}`);
  if (Number.isFinite(patch.progress)) args.push(`progress:${Math.max(0, Math.floor(patch.progress))}`);
  if (patch.started) args.push(`startedAt:${toFuzzy(patch.started)}`);
  if (patch.finished) args.push(`completedAt:${toFuzzy(patch.finished)}`);
  return args.join(',');
}
export const mediaVariables = (aniId, patch) => {
  const v = { mediaId: aniId };
  if (TO_ANI[patch.status]) v.status = TO_ANI[patch.status];
  if (Number.isFinite(patch.score)) v.scoreRaw = Math.max(0, Math.min(100, Math.round(patch.score * 10)));
  if (Number.isFinite(patch.progress)) v.progress = Math.max(0, Math.floor(patch.progress));
  return v;
};

// ---- single edits, as they are made in the app ----
async function aniIdOf(malId, token) {
  const id = (await aniIds([String(malId)], token)).get(String(malId));
  if (!id) throw new Error('AniList does not have this show');
  return id;
}

/** The changes to make on AniList for changes to MyAnimeList shows: one each, or one per part. */
function toParts(entry) {
  const { id, aniId, episodes, ...patch } = entry; // episodes: MyAnimeList's count
  const parts = split.get(String(id));
  return parts ? spreadParts(parts, patch, mine) : [{ ...fitCount(patch, episodes, lengths.get(String(id))), aniId }];
}
const noteSaved = (e) => mine.set(e.aniId, { ...mine.get(e.aniId), ...(e.status && { status: e.status }), ...(Number.isFinite(e.progress) && { progress: e.progress }) });

/** Reads what the list has now for the parts of a show, as it can be changed on AniList too. */
async function readParts(parts, token) {
  const data = await anilist('query($ids:[Int]){Page(perPage:10){media(id_in:$ids,type:ANIME){id mediaListEntry{status progress}}}}', { ids: parts.map((p) => p.aniId) }, true, token);
  for (const m of data.Page?.media ?? []) {
    if (m.mediaListEntry) mine.set(m.id, { status: FROM_ANI[m.mediaListEntry.status], progress: m.mediaListEntry.progress ?? 0 });
    else mine.delete(m.id);
  }
}

const turns = new Map(); // MAL id -> its last save: changes to one show arrive in the order they were made
/**
 * Saves one change. `onlyIfMissing` never overwrites an entry already there, and returns it instead. `now`: the show's
 * status in the app, for a change of episodes alone.
 */
export function aniWrite(malId, patch, options) {
  const id = String(malId);
  const turn = (turns.get(id) ?? Promise.resolve()).catch(() => {}).then(() => writeOne(id, patch, options));
  turns.set(id, turn);
  return turn;
}
async function writeOne(malId, patch, { onlyIfMissing = false, token = getToken(), now } = {}) {
  const aniId = await aniIdOf(malId, token);
  await knowParts([String(malId)], token).catch(() => {}); // looked up with its id, or when the list was read
  if (onlyIfMissing) {
    const e = (await anilist('query($id:Int){Media(id:$id){mediaListEntry{status score(format:POINT_100) progress}}}', { id: aniId }, true, token)).Media?.mediaListEntry;
    if (e) return { existing: true, status: FROM_ANI[e.status], score: Math.round((e.score ?? 0) / 10), progress: e.progress ?? 0 };
  }
  const { episodes } = await getMalFacts(malId).catch(() => ({}));
  const parts = split.get(String(malId));
  if (parts) await readParts(parts, token).catch((error) => { if (error.expired) throw error; }); // else as last known
  // Going back from the last episode: AniList may have it as completed, and keeps that unless told.
  const again = !parts && now === 'watching' && !patch.status && Number.isFinite(patch.progress) && episodes > patch.progress;
  const changes = toParts({ ...patch, ...(again && { status: now }), id: malId, aniId, episodes });
  if (changes.length === 1) await anilist(`mutation{SaveMediaListEntry(${saveArgs(changes[0].aniId, changes[0])}){id}}`, {}, true, token);
  else if (changes.length) await aniSaveBatch(changes, token);
  changes.forEach(noteSaved);
  return { status: patch.status, score: patch.score, progress: patch.progress };
}

/** Takes a show off AniList: only a Planning entry, unless `everything` (the person confirmed it). */
export async function aniRemove(malId, { everything = false, token = getToken() } = {}) {
  const aniId = await aniIdOf(malId, token);
  const e = (await anilist('query($id:Int){Media(id:$id){mediaListEntry{id status}}}', { id: aniId }, true, token)).Media?.mediaListEntry;
  if (!e) return { removed: true };
  if (e.status !== 'PLANNING' && !everything) return { kept: FROM_ANI[e.status] };
  await anilist(`mutation{DeleteMediaListEntry(id:${Number(e.id)}){deleted}}`, {}, true, token);
  mine.delete(aniId);
  for (const p of (everything && split.get(String(malId))) || []) { // its other parts on AniList go too
    if (p.aniId === aniId || !mine.has(p.aniId)) continue;
    const part = (await anilist('query($id:Int){Media(id:$id){mediaListEntry{id}}}', { id: p.aniId }, true, token)).Media?.mediaListEntry;
    if (part) await anilist(`mutation{DeleteMediaListEntry(id:${Number(part.id)}){deleted}}`, {}, true, token);
    mine.delete(p.aniId);
  }
  return { removed: true };
}

/** Kept for the edit mirror: resolves 'ok', or 'skipped' when not connected. */
export async function mirrorToAnilist(malId, patch, { token = getToken() } = {}) {
  if (!token) return 'skipped';
  await aniWrite(malId, patch, { token });
  return 'ok';
}

// ---- many changes at once (keeping the two lists the same): one request per batch ----
export async function aniSaveBatch(changes, token) {
  const entries = changes.flatMap(toParts);
  if (!entries.length) return;
  await anilist(`mutation{${entries.map((e, k) => `s${k}:SaveMediaListEntry(${saveArgs(e.aniId, e)}){id}`).join(' ')}}`, {}, false, token);
  entries.forEach(noteSaved);
}
export const aniDeleteBatch = (entryIds, token) =>
  anilist(`mutation{${entryIds.map((id, k) => `d${k}:DeleteMediaListEntry(id:${Number(id)}){deleted}`).join(' ')}}`, {}, false, token);
