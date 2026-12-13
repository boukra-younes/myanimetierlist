// Netlify Function: GET /api/anime?id=<MAL id>
// Details for one anime from MAL's official API (the browser can't call it directly). Needs MAL_CLIENT_ID.
// Replies are cached by the CDN and the browser for a day, so a popular show costs MAL one request.

const FIELDS = "id,title,main_picture,alternative_titles,synopsis,mean,popularity,num_list_users,genres,num_episodes,start_season,start_date,studios,related_anime";
const DAY = 86400;

const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: status === 200
      ? { "Cache-Control": `public, max-age=${DAY}`, "Netlify-CDN-Cache-Control": `public, max-age=${DAY}, stale-while-revalidate=${DAY}`, "Netlify-Vary": "query=id" }
      : { "Cache-Control": "no-store" },
  });
const fail = (status, message) => json({ errors: [{ message }] }, status);

const picture = (p) => p?.large || p?.medium || null;

/** Only what MAL actually sent; 0 means "unknown" in MAL's data. */
export function shapeAnime(a) {
  const t = a.alternative_titles || {};
  return {
    malId: a.id,
    title: a.title || "",
    altTitles: [t.en, t.ja, ...(t.synonyms || [])].filter(Boolean),
    cover: picture(a.main_picture),
    synopsis: a.synopsis || "",
    score: a.mean || null,
    popularityRank: a.popularity || null,
    members: a.num_list_users || null,
    genres: (a.genres || []).map((g) => g.name).filter(Boolean), // MAL lists themes and demographics here too
    episodes: a.num_episodes || null,
    year: a.start_season?.year || +String(a.start_date || "").slice(0, 4) || null,
    season: a.start_season?.season ? a.start_season.season.toUpperCase() : null,
    studios: (a.studios || []).map((s) => s.name).filter(Boolean),
    relations: (a.related_anime || []).filter((r) => r?.node?.id).map((r) => ({
      malId: r.node.id, title: r.node.title || "", cover: picture(r.node.main_picture), relation: r.relation_type,
    })),
  };
}

export default async (req) => {
  if (req.method !== "GET") return fail(405, "method not allowed");
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^[1-9]\d{0,8}$/.test(id)) return fail(400, "invalid request");
  const clientId = globalThis.Netlify?.env?.get?.("MAL_CLIENT_ID") || process.env.MAL_CLIENT_ID || "";
  if (!clientId) return fail(501, "MAL_CLIENT_ID is not set");
  try {
    const r = await fetch(`https://api.myanimelist.net/v2/anime/${id}?fields=${FIELDS}`, {
      headers: { "X-MAL-CLIENT-ID": clientId },
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 404) return fail(404, "MyAnimeList has no anime with that id");
    if (r.status === 429) return fail(429, "MyAnimeList is busy, try again shortly");
    if (!r.ok) return fail(502, `MyAnimeList error (HTTP ${r.status})`);
    return json(shapeAnime(await r.json()));
  } catch {
    return fail(502, "Couldn't reach MyAnimeList");
  }
};

export const config = { path: "/api/anime" };
