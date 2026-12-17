// Small cards (length of an episode, genres, year, studio, AniList score) for many shows at once, from this app's own
// database. Kept in the browser for a few days too. Never throws: a show without a card is simply left out.
import { readMany, writeMany } from './cache.js';
import { noteAiring } from './ongoing.js';

const TTL = 3 * 24 * 3600 * 1000;
const MAL_ID = /^\d{1,8}$/;
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : undefined);

/** Only the fields that are used, and only well-formed values. */
export function cleanCard(c, id) {
  if (!c || typeof c !== 'object' || String(c.id) !== id || typeof c.title !== 'string') return null;
  const out = { id, title: c.title.slice(0, 200) };
  if (Array.isArray(c.genres)) out.genres = c.genres.filter((g) => typeof g === 'string').slice(0, 6).map((g) => g.slice(0, 40));
  for (const k of ['episodes', 'duration', 'year', 'anilistScore', 'alPopularity']) if (num(c[k])) out[k] = c[k];
  for (const k of ['studio', 'format', 'airing']) if (typeof c[k] === 'string') out[k] = c[k].slice(0, 80);
  return out;
}

/** Map of id -> card. `onProgress(done, total, cardsSoFar)` is told as the chunks come in. */
export async function loadCards(ids, onProgress = () => {}, fetchImpl = fetch) {
  const wanted = [...new Set(ids.map(String).filter((id) => MAL_ID.test(id)))];
  const out = new Map();
  const stored = await readMany(wanted.map((id) => `card1:${id}`), TTL);
  for (const [key, card] of Object.entries(stored)) out.set(key.slice(6), card);
  noteAiring(out);
  const need = wanted.filter((id) => !out.has(id));
  let done = wanted.length - need.length;
  onProgress(done, wanted.length, new Map(out));
  let failed = 0;
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const fresh = [];
    try {
      const res = await fetchImpl(`/api/anime?cards=${chunk.join(',')}`);
      if (res.ok) {
        for (const [id, raw] of Object.entries((await res.json()).c ?? {})) {
          const card = chunk.includes(id) ? cleanCard(raw, id) : null;
          if (card) { out.set(id, card); fresh.push([`card1:${id}`, card]); }
        }
      } else failed += chunk.length;
    } catch { failed += chunk.length; }
    await writeMany(fresh);
    done += chunk.length;
    onProgress(done, wanted.length, new Map(out));
  }
  noteAiring(out); // the green "Ongoing" badges
  return { cards: out, failed };
}
