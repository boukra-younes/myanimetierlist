// The person's own AniList list: reading it, saving changes to it, and keeping it the same as MyAnimeList.
// Login is AniList's browser (implicit) flow: only the public client id is needed. The server checks the token and
// keeps it with the account, so every device logged in to the account can use it (see server/accounts.js).
import { anilist } from './anilist.js';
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

/** The whole AniList anime list of `userId`. `unmatched`: entries for shows MyAnimeList does not have. */
export async function fetchAniList(userId, token, onProgress = () => {}) {
  const items = [];
  let unmatched = 0;
  for (let chunk = 1; chunk < 40; chunk++) {
    const data = await anilist(`query($u:Int,$c:Int){MediaListCollection(userId:$u,type:ANIME,chunk:$c,perChunk:500){hasNextChunk lists{isCustomList entries{${ENTRY}}}}}`, { u: userId, c: chunk }, true, token);
    const col = data.MediaListCollection;
    for (const list of col?.lists ?? []) {
      if (list.isCustomList) continue; // the same entries again
      for (const e of list.entries) {
        const item = fromAniEntry(e);
        if (!item) { unmatched += 1; continue; }
        ids.set(item.id, item.aniId);
        items.push(item);
      }
    }
    onProgress(`Loaded ${items.length} anime from AniList…`);
    if (!col?.hasNextChunk) break;
  }
  return { items, unmatched };
}

/** AniList ids of MAL shows, 50 at a time; shows AniList does not have are left out. */
export async function aniIds(malIds, token) {
  const need = [...new Set(malIds)].filter((id) => !ids.has(id));
  for (let i = 0; i < need.length; i += 50) {
    const data = await anilist('query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){id idMal}}}', { ids: need.slice(i, i + 50).map(Number) }, false, token);
    for (const m of data.Page?.media ?? []) ids.set(String(m.idMal), m.id);
  }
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

/** Saves one change. `onlyIfMissing` never overwrites an entry already there, and returns it instead. */
export async function aniWrite(malId, patch, { onlyIfMissing = false, token = getToken() } = {}) {
  const aniId = await aniIdOf(malId, token);
  if (onlyIfMissing) {
    const e = (await anilist('query($id:Int){Media(id:$id){mediaListEntry{status score(format:POINT_100) progress}}}', { id: aniId }, true, token)).Media?.mediaListEntry;
    if (e) return { existing: true, status: FROM_ANI[e.status], score: Math.round((e.score ?? 0) / 10), progress: e.progress ?? 0 };
  }
  await anilist(`mutation{SaveMediaListEntry(${saveArgs(aniId, patch)}){id}}`, {}, true, token);
  return { status: patch.status, score: patch.score, progress: patch.progress };
}

/** Takes a show off AniList: only a Planning entry, unless `everything` (the person confirmed it). */
export async function aniRemove(malId, { everything = false, token = getToken() } = {}) {
  const aniId = await aniIdOf(malId, token);
  const e = (await anilist('query($id:Int){Media(id:$id){mediaListEntry{id status}}}', { id: aniId }, true, token)).Media?.mediaListEntry;
  if (!e) return { removed: true };
  if (e.status !== 'PLANNING' && !everything) return { kept: FROM_ANI[e.status] };
  await anilist(`mutation{DeleteMediaListEntry(id:${Number(e.id)}){deleted}}`, {}, true, token);
  return { removed: true };
}

/** Kept for the edit mirror: resolves 'ok', or 'skipped' when not connected. */
export async function mirrorToAnilist(malId, patch, { token = getToken() } = {}) {
  if (!token) return 'skipped';
  await aniWrite(malId, patch, { token });
  return 'ok';
}

// ---- many changes at once (keeping the two lists the same): one request per batch ----
export const aniSaveBatch = (entries, token) =>
  anilist(`mutation{${entries.map((e, k) => `s${k}:SaveMediaListEntry(${saveArgs(e.aniId, e)}){id}`).join(' ')}}`, {}, false, token);
export const aniDeleteBatch = (entryIds, token) =>
  anilist(`mutation{${entryIds.map((id, k) => `d${k}:DeleteMediaListEntry(id:${Number(id)}){deleted}`).join(' ')}}`, {}, false, token);
