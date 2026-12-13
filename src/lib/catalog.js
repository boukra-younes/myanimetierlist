// Every metadata request the app makes goes through here: cached, de-duplicated, and tolerant of missing sources.
import { anilist, ApiError } from "./anilist.js";
import { createCache, idbBackend } from "./cache.js";
import { fromAniList, seasonOf } from "./media.js";
import { BROWSE_QUERY, DETAILS_QUERY, DISCOVER_QUERY, SEASON_QUERY, SEEDS_QUERY } from "./queries.js";

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const SEED_BATCH = 20;

const validId = (v) => /^[1-9]\d{0,8}$/.test(String(v ?? ""));
const stillChanging = (status) => status === "RELEASING" || status === "NOT_YET_RELEASED";
const mediaTtl = (m) => (!m ? DAY : stillChanging(m.status) ? 12 * HOUR : 7 * DAY);

export function createCatalog({
  client = anilist,
  cache = createCache({ backend: idbBackend() }),
  fetchImpl = (...a) => fetch(...a),
  now = () => Date.now(),
} = {}) {
  let malOff = null; // why the MAL details service can't be used, once we know it can't

  /** MAL details through the site's own function. Resolves { value: details | null, unavailable?: reason }. */
  async function mal(malId) {
    if (!validId(malId)) return { value: null };
    const key = `mal:${malId}`;
    if (malOff) {
      const old = await cache.peek(key);
      return old ? { value: old.value, stale: !cache.isFresh(old) } : { value: null, unavailable: malOff };
    }
    const switchOff = (reason) => { malOff = reason; return Object.assign(new ApiError(reason, { retryable: false }), { off: true }); };
    try {
      return await cache.load(key, (v) => (v ? DAY : HOUR), async () => {
        let r;
        try { r = await fetchImpl(`/api/anime?id=${malId}`); }
        catch { throw new ApiError("Couldn't reach the MyAnimeList details service."); }
        if (!(r.headers.get("content-type") || "").includes("json")) throw switchOff("MyAnimeList details aren't available on this deployment.");
        const body = await r.json().catch(() => null);
        if (r.status === 501) throw switchOff("MyAnimeList details need MAL_CLIENT_ID in the site's settings.");
        if (r.status === 404) return null;
        if (!r.ok || !body) throw new ApiError(body?.errors?.[0]?.message || `MyAnimeList error (HTTP ${r.status})`, { status: r.status });
        return body;
      });
    } catch (e) {
      if (e.off) return { value: null, unavailable: e.message };
      throw e;
    }
  }

  /** AniList details for one show, by MAL id or AniList id. value is null when AniList doesn't have it. */
  async function details({ malId, alId }, opts = {}) {
    if (!validId(malId) && !validId(alId)) return { value: null }; // an id that can't exist never costs a request
    const key = validId(malId) ? `al:mal:${malId}` : `al:id:${alId}`;
    return cache.load(key, mediaTtl, async () => {
      const data = await client.query(DETAILS_QUERY, validId(malId) ? { idMal: +malId } : { id: +alId }, opts);
      return fromAniList(data.Page?.media?.[0]) || null;
    });
  }

  /** Both sources for the information panel. One failing doesn't hide the other. */
  async function anime(ref, opts = {}) {
    const settle = async (p) => { try { return await p; } catch (error) { return { value: null, error }; } };
    const malFirst = ref.malId ? settle(mal(ref.malId)) : null;
    const al = await settle(details(ref, opts));
    const m = await (malFirst || settle(mal(al.value?.malId)));
    return {
      al: al.value,
      mal: m.value,
      stale: !!(al.stale || m.stale),
      errors: [al.error, m.error].filter(Boolean).map((e) => e.message),
      note: m.unavailable || null,
    };
  }

  /**
   * Metadata for many shows at once, cached one show at a time so only unknown ones are requested.
   * Resolves { byId: Map(malId -> media), failed: number, error }.
   */
  let seeding = Promise.resolve(); // one at a time, so an overlapping call finds the first one's results cached
  function seeds(malIds, opts) {
    const job = seeding.then(() => loadSeeds(malIds, opts));
    seeding = job.catch(() => {});
    return job;
  }

  async function loadSeeds(malIds, opts = {}) {
    const byId = new Map();
    const missing = [];
    const stale = new Map();
    for (const id of [...new Set(malIds.map(Number).filter((n) => n > 0))]) {
      const hit = await cache.peek(`seed:${id}`);
      if (cache.isFresh(hit)) { if (hit.value) byId.set(id, hit.value); }
      else { missing.push(id); if (hit?.value) stale.set(id, hit.value); }
    }
    let failed = 0;
    let error = null;
    let size = SEED_BATCH;
    for (let i = 0; i < missing.length; ) {
      const chunk = missing.slice(i, i + size);
      try {
        const data = await client.query(SEEDS_QUERY, { ids: chunk, perPage: chunk.length }, opts);
        const found = new Map((data.Page?.media || []).map((m) => [m.idMal, fromAniList(m)]));
        for (const id of chunk) {
          const value = found.get(id) || null;
          if (value) byId.set(id, value);
          await cache.set(`seed:${id}`, value, mediaTtl);
        }
        i += chunk.length;
      } catch (e) {
        if (/complexity/i.test(e.message) && size > 1) { size = Math.ceil(size / 2); continue; } // ask for less at once
        error = e;
        for (const id of missing.slice(i)) {
          if (stale.has(id)) byId.set(id, stale.get(id)); else failed++;
        }
        break;
      }
    }
    return { byId, failed, error };
  }

  /** Well-rated shows in any of these genres. */
  async function discover(genres, opts = {}) {
    if (!genres.length) return { value: [] };
    const sorted = [...genres].sort();
    return cache.load(`discover:${sorted.join("|")}`, DAY, async () => {
      const data = await client.query(DISCOVER_QUERY, { genres: sorted }, opts);
      return (data.Page?.media || []).map(fromAniList);
    });
  }

  /** One page of popular shows matching the swipe filters: { media, hasNext }. Cached per filter and page. */
  async function browse(vars, opts = {}) {
    const key = `browse:${vars.genre || ""}:${vars.year || ""}:${vars.format || ""}:${vars.page}`;
    return cache.load(key, 6 * HOUR, async () => {
      const data = await client.query(BROWSE_QUERY, vars, opts);
      return { media: (data.Page?.media || []).map(fromAniList), hasNext: !!data.Page?.pageInfo?.hasNextPage };
    });
  }

  /** One page of a season: { media, hasNext }. */
  async function season({ season, year }, page = 1, { force = false, ...opts } = {}) {
    const current = seasonOf(new Date(now()));
    const past = year < current.year || (year === current.year && ["WINTER", "SPRING", "SUMMER", "FALL"].indexOf(season) < ["WINTER", "SPRING", "SUMMER", "FALL"].indexOf(current.season));
    return cache.load(`season:${year}:${season}:${page}`, past ? 7 * DAY : 6 * HOUR, async () => {
      const data = await client.query(SEASON_QUERY, { season, year, page }, opts);
      return { media: (data.Page?.media || []).map(fromAniList), hasNext: !!data.Page?.pageInfo?.hasNextPage };
    }, { force });
  }

  return { mal, details, anime, seeds, discover, season, browse };
}

export const catalog = createCatalog();
