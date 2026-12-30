// English episode names of MyAnimeList entries. Kitsu's are kept in the database as they are read, so a long series fills in over
// a few visits; AniList's streaming listings fill gaps, and Jikan is only asked when Kitsu cannot be reached.
const JIKAN = 'https://api.jikan.moe/v4';

/**
 * English episode names of one MyAnimeList entry from Jikan: Map of episode number -> title.
 * MyAnimeList lists the romaji or Japanese name separately, so a title that is only that is not English.
 * Stops at `until` (a time), keeping what it has; any failure just means fewer names.
 */
export async function jikanTitles(malId, fetchImpl, until, maxPages = 12, health = { down: false }) {
  const out = new Map();
  for (let page = 1; page <= maxPages && Date.now() < until && !health.down; page++) {
    let body;
    try {
      const res = await fetchImpl(`${JIKAN}/anime/${malId}/episodes?page=${page}`, { signal: AbortSignal.timeout(Math.max(500, Math.min(1500, until - Date.now()))) });
      if (!res.ok) { health.down = true; break; }
      body = await res.json();
    } catch { health.down = true; break; } // once it fails, the other seasons do not wait for it too
    for (const e of Array.isArray(body?.data) ? body.data : []) {
      const title = typeof e?.title === 'string' ? e.title.trim().slice(0, 300) : '';
      if (!Number.isInteger(e?.mal_id) || !title || title === e.title_romanji || title === e.title_japanese) continue;
      out.set(e.mal_id, title);
    }
    if (!body?.pagination?.has_next_page) break;
    await new Promise((r) => setTimeout(r, 380)); // Jikan allows about 3 requests a second
  }
  return out;
}

/**
 * English episode names from AniList's streaming listings ("Episode 3 - City of Heresy"): Map of MAL id -> Map of number -> title.
 * Not every episode is listed; the rest keep their other names.
 */
export async function anilistTitles(malIds, fetchImpl, until) {
  const out = new Map();
  if (!malIds.length || Date.now() >= until) return out;
  try {
    const res = await fetchImpl('https://graphql.anilist.co', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query: 'query($ids:[Int]){Page(perPage:10){media(idMal_in:$ids,type:ANIME){idMal streamingEpisodes{title}}}}', variables: { ids: malIds.slice(0, 10) } }),
      signal: AbortSignal.timeout(Math.max(500, Math.min(4000, until - Date.now()))),
    });
    if (!res.ok) return out;
    for (const m of (await res.json())?.data?.Page?.media ?? []) {
      const names = new Map();
      for (const e of m.streamingEpisodes ?? []) {
        const hit = /^\s*(?:Episode|Ep\.?|E)\s*(\d+)\s*[-–—:.]\s*(\S.*)$/i.exec(e?.title ?? '');
        if (hit && !names.has(Number(hit[1]))) names.set(Number(hit[1]), hit[2].trim().slice(0, 300));
      }
      if (m.idMal && names.size) out.set(m.idMal, names);
    }
  } catch { /* fewer names, nothing more */ }
  return out;
}

const KITSU = 'https://kitsu.io/api/edge';
const KITSU_HEADERS = { accept: 'application/vnd.api+json' };
const PAGE = 20; // Kitsu gives at most 20 episodes a page

/**
 * One step of reading English episode names from Kitsu for a MyAnimeList entry. `state` is what was done so far:
 * { kitsu_id, total, next_offset, done }. Returns { titles: Map(number -> title), state }; never throws.
 * Several pages are read at once; only an unbroken run from the saved offset counts, so nothing is skipped.
 */
export async function kitsuStep(malId, state, fetchImpl, until, pages = 4) {
  const next = { kitsu_id: null, total: null, next_offset: 0, done: false, ...state };
  const titles = new Map();
  const timeout = () => AbortSignal.timeout(Math.max(500, Math.min(3000, until - Date.now())));
  try {
    if (next.kitsu_id == null) {
      const res = await fetchImpl(`${KITSU}/mappings?filter%5BexternalSite%5D=myanimelist%2Fanime&filter%5BexternalId%5D=${malId}&include=item&fields%5Banime%5D=canonicalTitle`, { headers: KITSU_HEADERS, signal: timeout() });
      if (!res.ok) return { titles, state: next, failed: true };
      const id = Number((await res.json())?.included?.[0]?.id);
      if (!Number.isInteger(id)) return { titles, state: { ...next, done: true } };
      next.kitsu_id = id;
    }
    const got = await Promise.all(Array.from({ length: pages }, async (_, i) => {
      try {
        const res = await fetchImpl(`${KITSU}/anime/${next.kitsu_id}/episodes?page%5Blimit%5D=${PAGE}&page%5Boffset%5D=${next.next_offset + i * PAGE}&fields%5Bepisodes%5D=number,titles`, { headers: KITSU_HEADERS, signal: timeout() });
        return res.ok ? res.json() : null;
      } catch { return null; }
    }));
    for (const body of got) {
      if (!body) return { titles, state: next, failed: titles.size === 0 && next.next_offset === (state?.next_offset ?? 0) };
      if (Number.isInteger(body.meta?.count)) next.total = body.meta.count;
      const rows = Array.isArray(body.data) ? body.data : [];
      for (const e of rows) {
        const t = e?.attributes?.titles ?? {};
        const title = typeof t.en_us === 'string' ? t.en_us.trim().slice(0, 300) : '';
        if (Number.isInteger(e?.attributes?.number) && title && title !== t.en_jp && title !== t.ja_jp) titles.set(e.attributes.number, title);
      }
      next.next_offset += PAGE;
      if (rows.length < PAGE || (next.total != null && next.next_offset >= next.total)) { next.done = true; break; }
    }
  } catch { return { titles, state: next, failed: true }; }
  return { titles, state: next };
}

/**
 * Names for the entries `ids`: { names: Map id -> Map of episode number -> name, totals: Map id -> how many episodes Kitsu counts,
 * partial: more are still to be read }. Never throws. `get` and `save` are the database (see episodes.js).
 */
export async function episodeNames(ids, { get, save, fetchImpl, until }) {
  const names = new Map(ids.map((id) => [id, new Map()]));
  const states = new Map();
  if (!ids.length) return { names, totals: new Map(), partial: false };
  const inList = `in.(${ids.join(',')})`;
  try {
    const stored = async () => {
      for (let at = 0; at < 10000; at += 1000) {
        const part = await get(`episode_titles?mal_id=${inList}&select=mal_id,episode,title&order=mal_id.asc,episode.asc&limit=1000&offset=${at}`);
        for (const r of part) names.get(r.mal_id)?.set(r.episode, r.title);
        if (part.length < 1000) break;
      }
    };
    const [rows] = await Promise.all([get(`episode_title_state?mal_id=${inList}&select=mal_id,kitsu_id,total,next_offset,done`), stored()]);
    for (const row of rows) states.set(row.mal_id, row);
  } catch { /* not stored yet: the steps below start from nothing */ }

  const kitsuUntil = until - 2000;
  let partial = false, kitsuDown = false;
  for (const id of ids) {
    let state = states.get(id) ?? {};
    for (let i = 0; i < 8 && !state.done && !kitsuDown && Date.now() < kitsuUntil; i++) {
      const step = await kitsuStep(id, state, fetchImpl, kitsuUntil);
      if (step.failed) { kitsuDown = true; break; }
      for (const [n, title] of step.titles) names.get(id).set(n, title);
      state = step.state;
      states.set(id, state);
      await Promise.all([
        step.titles.size ? save('episode_titles', [...step.titles].map(([episode, title]) => ({ mal_id: id, episode, title })), 'mal_id,episode') : null,
        save('episode_title_state', [{ mal_id: id, kitsu_id: state.kitsu_id, total: state.total, next_offset: state.next_offset, done: !!state.done, updated_at: new Date().toISOString() }], 'mal_id'),
      ]);
    }
    if (!state.done && !kitsuDown) partial = true;
  }

  // For sequels AniList's listings often repeat the first season's episodes: a list that starts like another one is left out.
  const firsts = new Set();
  const listed = await anilistTitles(ids.filter((id) => names.get(id).size < (states.get(id)?.total ?? Infinity)), fetchImpl, until);
  for (const id of ids) {
    const theirs = listed.get(id);
    if (!theirs) continue;
    const first = theirs.get(Math.min(...theirs.keys()));
    if (firsts.has(first)) continue;
    firsts.add(first);
    for (const [n, title] of theirs) if (!names.get(id).has(n)) names.get(id).set(n, title);
  }
  if (kitsuDown) {
    const health = { down: false };
    for (const id of ids) {
      if (health.down || Date.now() >= until) break;
      for (const [n, title] of await jikanTitles(id, fetchImpl, until, 12, health)) if (!names.get(id).has(n)) names.get(id).set(n, title);
    }
  }
  return { names, totals: new Map([...states].filter(([, s]) => s.total > 0).map(([id, s]) => [id, s.total])), partial };
}
