// Relations between shows from a second source, as a cross-check on AniList's.
// AniList sometimes lacks a link: Steins;Gate 0 is only reachable through an OVA, and Cyberpunk: Edgerunners 2
// is not linked to the first at all. Kitsu has both. Answers are kept in the database, so each show is asked once.
// GET /api/anime?links=ID,ID,... (MyAnimeList ids, at most 20)
//   -> { links: { id: [[type, otherId, format], ...] }, missing: [ids not answered yet] }
import { json } from './http.js';

const KITSU = 'https://kitsu.io/api/edge';
const HEAD = { accept: 'application/vnd.api+json' };
const ROLES = {
  sequel: 'SEQUEL', prequel: 'PREQUEL', side_story: 'SIDE_STORY', parent_story: 'PARENT', full_story: 'PARENT',
  spin_off: 'SPIN_OFF', summary: 'SUMMARY', alternative_version: 'ALTERNATIVE',
};
const FORMATS = { TV: 'TV', movie: 'MOVIE', OVA: 'OVA', ONA: 'ONA', special: 'SPECIAL', music: 'MUSIC' };
const FRESH = 14 * 24 * 3600 * 1000;
export const MAX_IDS = 20;
const NUMBER = /^\d{1,9}$/;
const enc = encodeURIComponent;

async function kitsu(path, fetchImpl, until) {
  const res = await fetchImpl(`${KITSU}${path}`, { headers: HEAD, signal: AbortSignal.timeout(Math.max(500, Math.min(4000, until - Date.now()))) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

// Every page of a list: the first tells how many there are, the rest are read together.
async function pages(path, fetchImpl, until) {
  const at = (offset) => kitsu(`${path}&page%5Blimit%5D=20&page%5Boffset%5D=${offset}`, fetchImpl, until);
  const first = await at(0);
  const total = Number.isInteger(first.meta?.count) ? first.meta.count : (first.data ?? []).length;
  const more = Math.ceil(total / 20) - 1;
  if (more > 14) throw new Error('too many'); // a partial list is worse than none
  return [first, ...(await Promise.all(Array.from({ length: Math.max(0, more) }, (_, i) => at((i + 1) * 20))))];
}

/**
 * Links of MyAnimeList shows from Kitsu: Map of MAL id -> [[type, other MAL id, format]], for the ids it could answer.
 * Types are AniList's names. Throws only when nothing could be read.
 */
export async function kitsuLinks(malIds, fetchImpl, until) {
  const out = new Map();
  const mapped = await kitsu(`/mappings?filter%5BexternalSite%5D=myanimelist%2Fanime&filter%5BexternalId%5D=${malIds.join(',')}&include=item&fields%5Banime%5D=subtype&page%5Blimit%5D=20`, fetchImpl, until);
  const kitsuOf = new Map(); // MAL id -> Kitsu id
  for (const m of mapped.data ?? []) {
    const item = m.relationships?.item?.data;
    const mal = String(m.attributes?.externalId ?? '');
    if (item?.type === 'anime' && NUMBER.test(String(item.id)) && malIds.includes(mal)) kitsuOf.set(mal, String(item.id));
  }
  for (const id of malIds) if (!kitsuOf.has(id)) out.set(id, []); // not on Kitsu: nothing to add
  if (!kitsuOf.size) return out;
  const malOf = new Map([...kitsuOf].map(([mal, k]) => [k, mal])); // Kitsu id -> MAL id

  const subtype = new Map();
  const rels = []; // [source kitsu id, destination kitsu id, type]
  for (const body of await pages(`/media-relationships?filter%5BsourceType%5D=Anime&filter%5BsourceId%5D=${[...kitsuOf.values()].join(',')}&include=source,destination&fields%5Banime%5D=subtype`, fetchImpl, until)) {
    for (const i of body.included ?? []) if (i.type === 'anime') subtype.set(String(i.id), i.attributes?.subtype);
    for (const r of body.data ?? []) {
      const type = ROLES[r.attributes?.role];
      const from = r.relationships?.source?.data;
      const to = r.relationships?.destination?.data;
      if (type && from?.type === 'anime' && to?.type === 'anime') rels.push([String(from.id), String(to.id), type]);
    }
  }
  // Where the other shows are on MyAnimeList.
  const unknown = [...new Set(rels.map(([, to]) => to).filter((k) => !malOf.has(k)))];
  const lookups = [];
  for (let i = 0; i < unknown.length; i += 20) {
    lookups.push(kitsu(`/anime?filter%5Bid%5D=${unknown.slice(i, i + 20).join(',')}&include=mappings&fields%5Banime%5D=subtype,mappings&fields%5Bmappings%5D=externalSite,externalId&page%5Blimit%5D=20`, fetchImpl, until));
  }
  for (const body of await Promise.all(lookups)) {
    const maps = new Map((body.included ?? []).filter((x) => x.type === 'mappings').map((x) => [String(x.id), x.attributes]));
    for (const a of body.data ?? []) {
      const found = (a.relationships?.mappings?.data ?? []).map((x) => maps.get(String(x.id))).find((x) => x?.externalSite === 'myanimelist/anime');
      if (found && NUMBER.test(String(found.externalId))) malOf.set(String(a.id), String(found.externalId));
      subtype.set(String(a.id), a.attributes?.subtype);
    }
  }
  const byShow = new Map([...kitsuOf.keys()].map((mal) => [mal, new Map()]));
  for (const [from, to, type] of rels) {
    const a = malOf.get(from);
    const b = malOf.get(to);
    if (!a || !b || a === b || !byShow.has(a)) continue;
    byShow.get(a).set(`${type}:${b}`, [type, b, FORMATS[subtype.get(to)] ?? null]);
  }
  for (const [mal, edges] of byShow) out.set(mal, [...edges.values()]);
  return out;
}

// Best effort, per server instance: how many answers that need Kitsu one visitor may ask for in a minute, and all
// visitors together. Over the limit, Kitsu is simply not asked; answers already saved still come back.
const PER_VISITOR = 40;
const ALL = 400;
const asked = new Map(); // visitor -> times of their lookups in the last minute
export function allowKitsu(who, now = Date.now()) {
  for (const [key, times] of asked) {
    const recent = times.filter((t) => now - t < 60000);
    if (recent.length) asked.set(key, recent); else asked.delete(key);
  }
  const mine = asked.get(who) ?? [];
  const everyone = [...asked.values()].reduce((n, times) => n + times.length, 0);
  if (mine.length >= PER_VISITOR || everyone >= ALL) return false;
  asked.set(who, [...mine, now]);
  return true;
}
export const forgetAsked = () => asked.clear();

export async function links(params, env, fetchImpl = fetch, request) {
  const ids = [...new Set((params.get('links') ?? '').split(',').filter(Boolean))];
  if (!ids.length || ids.length > MAX_IDS || ids.some((id) => !/^\d{1,8}$/.test(id))) return json({ error: 'bad ids' }, 400);
  const db = env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? { base: `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1`, key: env.SUPABASE_SERVICE_ROLE_KEY } : null;
  const headers = db && { apikey: db.key, authorization: `Bearer ${db.key}` };
  const found = {};
  if (db) {
    try {
      const res = await fetchImpl(`${db.base}/kitsu_links?mal_id=in.(${ids.join(',')})&select=mal_id,edges,fetched_at`, { headers, signal: AbortSignal.timeout(5000) });
      if (res.ok) for (const row of await res.json()) if (Array.isArray(row.edges) && Date.now() - Date.parse(row.fetched_at) < FRESH) found[String(row.mal_id)] = row.edges;
    } catch { /* asked again below */ }
  }
  const need = ids.filter((id) => !(id in found));
  const who = (request?.headers.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 64) || 'unknown';
  if (need.length && allowKitsu(who)) {
    try {
      const got = await kitsuLinks(need, fetchImpl, Date.now() + 7000);
      for (const [id, edges] of got) found[id] = edges;
      if (db && got.size) {
        await fetchImpl(`${db.base}/kitsu_links?on_conflict=mal_id`, {
          method: 'POST', headers: { ...headers, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify([...got].map(([id, edges]) => ({ mal_id: Number(id), edges, fetched_at: new Date().toISOString() }))), signal: AbortSignal.timeout(4000),
        }).catch(() => {}); // it will be read again next time
      }
    } catch { /* Kitsu could not be reached: AniList alone is still good */ }
  }
  return json({ links: found, missing: ids.filter((id) => !(id in found)) });
}
