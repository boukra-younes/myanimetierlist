// Who made a show and who voices its main characters, plus its tags: from AniList, a batch of shows per request,
// kept in the browser for two weeks. Used by Statistics (rankings of tags, staff and voice actors) and Details.
import { anilist } from './anilist.js';
import { readMany, writeMany } from './cache.js';

const TTL = 14 * 24 * 3600 * 1000;
const MAL_ID = /^\d{1,8}$/;
export const CREDIT_FIELDS = 'idMal tags{name rank isMediaSpoiler} studios{edges{isMain node{id name isAnimationStudio}}} '
  + 'staff(sort:RELEVANCE,perPage:6){edges{role node{id name{full} image{medium}}}} '
  + 'characters(sort:[ROLE,RELEVANCE],perPage:4){edges{role node{id name{full} image{medium}} voiceActors(language:JAPANESE,sort:RELEVANCE){id name{full} image{medium}}}}';

const img = (i) => (typeof i?.medium === 'string' && i.medium.startsWith('https://') ? i.medium : undefined);
const name = (n) => String(n?.full ?? '').slice(0, 80);
/** A role without its episode notes: "Episode Director (eps 1, 5)" is "Episode Director". */
export const baseRole = (role) => String(role ?? '').replace(/\s*\(.*\)\s*$/, '').slice(0, 60);

/** Only what is used, and only well-formed values. */
export function cleanCredits(m) {
  const tags = (m.tags ?? []).filter((t) => !t.isMediaSpoiler && t.rank >= 40 && typeof t.name === 'string').slice(0, 15).map((t) => [t.name.slice(0, 60), t.rank]);
  const studios = (m.studios?.edges ?? []).filter((e) => e.node?.isAnimationStudio && Number.isInteger(e.node.id)).slice(0, 4).map((e) => ({ id: e.node.id, name: String(e.node.name).slice(0, 80), main: !!e.isMain }));
  const staff = [];
  for (const e of m.staff?.edges ?? []) {
    if (!Number.isInteger(e.node?.id)) continue;
    const known = staff.find((s) => s.id === e.node.id);
    if (known) { if (!known.roles.includes(baseRole(e.role))) known.roles.push(baseRole(e.role)); continue; }
    staff.push({ id: e.node.id, name: name(e.node.name), img: img(e.node.image), roles: [baseRole(e.role)] });
  }
  const characters = [];
  for (const e of m.characters?.edges ?? []) {
    if (!Number.isInteger(e.node?.id)) continue;
    const va = (e.voiceActors ?? [])[0];
    characters.push({
      id: e.node.id, name: name(e.node.name), img: img(e.node.image), main: e.role === 'MAIN',
      ...(Number.isInteger(va?.id) && { voice: { id: va.id, name: name(va.name), img: img(va.image) } }),
    });
  }
  return { tags, studios, staff, characters };
}

/** Map of MAL id -> credits; `onProgress(done, total, sofar)`. A batch that AniList finds too big is cut in half. */
export async function loadCredits(ids, onProgress = () => {}) {
  const wanted = [...new Set(ids.map(String).filter((id) => MAL_ID.test(id)))];
  const out = new Map();
  const stored = await readMany(wanted.map((id) => `credits1:${id}`), TTL);
  for (const [key, value] of Object.entries(stored)) out.set(key.slice(9), value);
  const need = wanted.filter((id) => !out.has(id));
  let done = wanted.length - need.length;
  onProgress(done, wanted.length, new Map(out));
  let size = 10;
  let failed = 0;
  for (let i = 0; i < need.length;) {
    const chunk = need.slice(i, i + size);
    let media;
    try {
      media = (await anilist(`query($ids:[Int]){Page(perPage:${chunk.length}){media(idMal_in:$ids,type:ANIME){${CREDIT_FIELDS}}}}`, { ids: chunk.map(Number) }, true)).Page?.media ?? [];
    } catch (error) {
      if (/complex/i.test(error.message) && size > 2) { size = Math.ceil(size / 2); continue; }
      failed = need.length - i;
      break;
    }
    const found = new Map(media.map((m) => [String(m.idMal), cleanCredits(m)]));
    const fresh = chunk.map((id) => [id, found.get(id) ?? { tags: [], studios: [], staff: [], characters: [] }]);
    for (const [id, c] of fresh) out.set(id, c);
    await writeMany(fresh.map(([id, c]) => [`credits1:${id}`, c]));
    i += chunk.length;
    done += chunk.length;
    onProgress(done, wanted.length, new Map(out));
  }
  return { credits: out, failed };
}
