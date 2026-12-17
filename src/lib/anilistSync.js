// Optional mirror of MyAnimeList edits to AniList. The login is AniList's browser (implicit) flow: only the public
// client id is needed, and the token stays on this device.
export const ANILIST_CLIENT_ID = '60445';
const KEY = 'atl:anilist-token';
const API = 'https://graphql.anilist.co';
export const STATUS_MAP = { watching: 'CURRENT', completed: 'COMPLETED', on_hold: 'PAUSED', dropped: 'DROPPED', plan_to_watch: 'PLANNING' };

export const anilistLoginUrl = () => `https://anilist.co/api/v2/oauth/authorize?client_id=${ANILIST_CLIENT_ID}&response_type=token`;
export const getToken = (store = localStorage) => { try { return store.getItem(KEY) || ''; } catch { return ''; } };
export const setToken = (t, store = localStorage) => { try { t ? store.setItem(KEY, t) : store.removeItem(KEY); } catch { /* storage blocked */ } };

/** Takes the token from the address after AniList sends the person back, then clears it from the address bar. */
export function captureToken(loc = location, hist = history, store = localStorage) {
  const m = /[#&]access_token=([A-Za-z0-9._-]+)/.exec(loc.hash);
  if (!m) return false;
  setToken(m[1], store);
  hist.replaceState(null, '', loc.pathname + loc.search);
  return true;
}

/** What to send for one MAL edit: status, score (0-10 -> 0-100) and episodes watched. */
export function mediaVariables(aniId, patch) {
  const v = { mediaId: aniId };
  if (patch.status && STATUS_MAP[patch.status]) v.status = STATUS_MAP[patch.status];
  if (Number.isFinite(patch.score)) v.scoreRaw = Math.max(0, Math.min(100, Math.round(patch.score * 10)));
  if (Number.isFinite(patch.progress)) v.progress = Math.max(0, Math.floor(patch.progress));
  return v;
}

const SAVE = 'mutation($mediaId:Int,$status:MediaListStatus,$scoreRaw:Int,$progress:Int){SaveMediaListEntry(mediaId:$mediaId,status:$status,scoreRaw:$scoreRaw,progress:$progress){id}}';
const LOOKUP = 'query($id:Int){Media(idMal:$id,type:ANIME){id}}';
const ids = new Map();

async function gql(query, variables, token, fetcher) {
  const res = await fetcher(API, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify({ query, variables }) });
  if (res.status === 401 || res.status === 400 && token) { const e = new Error('expired'); e.expired = true; throw e; }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.errors) throw new Error(json.errors?.[0]?.message ?? `AniList ${res.status}`);
  return json.data;
}

/** Copies one edit to AniList. Resolves 'ok', 'skipped' (not connected or nothing to send) or throws. */
export async function mirrorToAnilist(malId, patch, { token = getToken(), fetcher = fetch.bind(globalThis) } = {}) {
  if (!token) return 'skipped';
  let aniId = ids.get(malId);
  if (!aniId) {
    aniId = (await gql(LOOKUP, { id: malId }, '', fetcher)).Media?.id;
    if (!aniId) return 'skipped';
    ids.set(malId, aniId);
  }
  const vars = mediaVariables(aniId, patch);
  if (Object.keys(vars).length < 2) return 'skipped';
  await gql(SAVE, vars, token, fetcher);
  return 'ok';
}
