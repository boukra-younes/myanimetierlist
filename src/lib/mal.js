// Getting anime lists: by username (through the site's /api/mal function) or from a MAL export file.

export const STATUS_NAMES = { 1: "Watching", 2: "Completed", 3: "On-Hold", 4: "Dropped", 6: "Plan to Watch" };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function bigImage(path) {
  if (!path) return "";
  return path.replace(/\/r\/\d+x\d+\//, "/").replace(/\?.*$/, "").replace(/^http:/, "https:");
}

/** Genres / year / popularity, only when the source actually provided them. */
export function metadata(a) {
  const out = {};
  const genres = (a.genres || []).map((g) => (typeof g === "string" ? g : g?.name)).filter(Boolean);
  if (genres.length) out.genres = genres;
  // the public list page gives "MM-DD-YY"
  const yy = /^\d\d-\d\d-(\d\d)$/.exec(a.anime_start_date_string || "");
  const year = a.year || (yy ? (+yy[1] > 40 ? 1900 : 2000) + +yy[1] : 0);
  if (year) out.year = year;
  if (a.members) out.members = a.members;
  return out;
}

export const isValidUsername = (u) => /^[A-Za-z0-9_-]{2,16}$/.test(u);

async function fetchPage(user, status, offset) {
  const q = new URLSearchParams({ user, status, offset });
  let r;
  try {
    r = await fetch(`/api/mal?${q}`);
  } catch {
    throw new Error("Couldn't reach the site's list server. Check your connection and try again.");
  }
  let data;
  try {
    data = await r.json();
  } catch {
    throw new Error(r.status === 404
      ? "The list server isn't deployed on this site (the /api/mal function is missing)."
      : `The list server sent an unexpected reply (HTTP ${r.status}).`);
  }
  if (Array.isArray(data)) return data;
  const msg = data?.errors?.[0]?.message || `MyAnimeList error (HTTP ${r.status})`;
  if (/private|access|not.*found/i.test(msg)) {
    throw new Error(`MyAnimeList says: "${msg}". Check the spelling, and make sure the list is public (MAL → Settings → Privacy).`);
  }
  throw new Error(msg);
}

/** statuses: array of MAL status codes (1 watching, 2 completed, 3 on hold, 4 dropped) */
export async function fetchListByUsername(user, statuses, onProgress = () => {}) {
  const all = [];
  for (const st of statuses) {
    for (let offset = 0; ; offset += 300) {
      onProgress(`Fetching ${user}'s ${STATUS_NAMES[st].toLowerCase()} list, ${all.length} shows so far…`);
      const page = await fetchPage(user, st, offset);
      for (const a of page) {
        all.push({
          id: String(a.anime_id),
          title: a.anime_title_eng && a.anime_title_eng !== a.anime_title ? a.anime_title_eng : a.anime_title,
          status: STATUS_NAMES[a.status] || STATUS_NAMES[st],
          score: +a.score || 0,
          img: bigImage(a.anime_image_path),
          ...metadata(a),
        });
      }
      if (page.length < 300) break;
      await wait(400);
    }
  }
  return all;
}

/* ---------- MAL export file (.xml or .xml.gz) ---------- */

export async function readExportFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (!("DecompressionStream" in window)) throw new Error("This browser can't unzip .gz files. Unzip the export first, then choose the .xml file.");
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }
  return new TextDecoder().decode(buf);
}

export function parseExport(xmlText, statusNames) {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("That file isn't a valid MAL export (the XML couldn't be read).");
  const animes = [...doc.getElementsByTagName("anime")];
  if (!animes.length) throw new Error("No anime found in that file. Make sure you exported the Anime List, not the Manga List.");
  const g = (el, tag) => el.getElementsByTagName(tag)[0]?.textContent.trim() || "";
  const user = doc.getElementsByTagName("user_name")[0]?.textContent.trim() || "";
  const wanted = new Set(statusNames);
  const list = animes
    .map((a) => ({ id: g(a, "series_animedb_id"), title: g(a, "series_title"), status: g(a, "my_status"), score: +g(a, "my_score") || 0 }))
    .filter((a) => a.id && wanted.has(a.status));
  return { user, list };
}

/** Cover art from AniList for shows that came without an image (export files have none). */
export async function fetchCovers(ids, onProgress = () => {}) {
  const out = {};
  const query = `query($ids:[Int]){Page(page:1,perPage:50){media(idMal_in:$ids,type:ANIME){idMal title{english romaji} coverImage{large} genres seasonYear startDate{year} popularity}}}`;
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50).map(Number);
    onProgress(`Fetching cover art… ${Math.min(i + 50, ids.length)} of ${ids.length}`);
    for (let tries = 0; ; tries++) {
      const r = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables: { ids: chunk } }),
      });
      if (r.status === 429 && tries < 3) {
        const secs = +r.headers.get("Retry-After") || 60;
        onProgress(`AniList asked us to slow down, waiting ${secs}s…`);
        await wait(secs * 1000);
        continue;
      }
      if (!r.ok) throw new Error(`AniList returned HTTP ${r.status}`);
      const j = await r.json();
      for (const m of j.data?.Page?.media || []) {
        out[m.idMal] = {
          img: m.coverImage?.large, title: m.title?.english || m.title?.romaji,
          ...(m.genres?.length ? { genres: m.genres } : {}),
          ...(m.seasonYear || m.startDate?.year ? { year: m.seasonYear || m.startDate.year } : {}),
          ...(m.popularity ? { alPopularity: m.popularity } : {}),
        };
      }
      break;
    }
    await wait(700);
  }
  return out;
}
