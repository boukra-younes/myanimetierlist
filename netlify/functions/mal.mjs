// Netlify Function: fetches a MyAnimeList anime list for the tier list page.
// Set MAL_CLIENT_ID in Netlify (Site configuration -> Environment variables) to use MAL's official API.

const V2_STATUS = { 1: "watching", 2: "completed", 3: "on_hold", 4: "dropped", 6: "plan_to_watch" };
const V2_CODE = { watching: 1, completed: 2, on_hold: 3, dropped: 4, plan_to_watch: 6 };

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": status === 200 ? "public, max-age=300" : "no-store",
    },
  });
const fail = (status, message) => json({ errors: [{ message }] }, status);

async function viaOfficialApi(user, status, offset, clientId) {
  const st = V2_STATUS[status];
  const url = `https://api.myanimelist.net/v2/users/${user}/animelist?fields=list_status,alternative_titles,genres,start_season,start_date,num_list_users&nsfw=true&limit=300&offset=${offset}` + (st ? `&status=${st}` : "");
  const r = await fetch(url, { headers: { "X-MAL-CLIENT-ID": clientId } });
  if (r.status === 404) return fail(404, "User not found");
  if (r.status === 403) return fail(403, "This list is private (access denied)");
  if (r.status === 401) return fail(502, "MAL_CLIENT_ID is wrong (check Netlify environment variables)");
  if (!r.ok) return null;
  const data = await r.json();
  return json((data.data || []).map(({ node, list_status }) => ({
    anime_id: node.id,
    anime_title: node.title,
    anime_title_eng: node.alternative_titles?.en || "",
    anime_image_path: node.main_picture?.large || node.main_picture?.medium || "",
    status: V2_CODE[list_status?.status] || status,
    score: list_status?.score || 0,
    genres: (node.genres || []).map((g) => g.name),
    year: node.start_season?.year || +String(node.start_date || "").slice(0, 4) || null,
    members: node.num_list_users || null,
  })));
}

async function viaPublicPage(user, status, offset) {
  const r = await fetch(`https://myanimelist.net/animelist/${user}/load.json?status=${status}&offset=${offset}`, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
      "Accept": "application/json, text/plain, */*",
    },
  });
  const text = await r.text();
  try { return json(JSON.parse(text), r.status); }
  catch { return fail(502, `MyAnimeList refused the request (HTTP ${r.status}). Add MAL_CLIENT_ID in Netlify's environment variables.`); }
}

export default async (req) => {
  const url = new URL(req.url);
  const user = url.searchParams.get("user") || "";
  const status = url.searchParams.get("status") || "7";
  const offset = url.searchParams.get("offset") || "0";
  if (!/^[A-Za-z0-9_-]{2,16}$/.test(user) || !/^[1-7]$/.test(status) || !/^\d{1,6}$/.test(offset)) {
    return fail(400, "invalid request");
  }
  try {
    const clientId = (globalThis.Netlify?.env?.get?.("MAL_CLIENT_ID")) || process.env.MAL_CLIENT_ID || "";
    if (clientId) {
      const res = await viaOfficialApi(user, +status, +offset, clientId);
      if (res) return res;
    }
    return await viaPublicPage(user, status, offset);
  } catch (e) {
    return fail(502, "Couldn't reach MyAnimeList: " + e.message);
  }
};

export const config = { path: "/api/mal" };
