// Loading lists: username, MAL export file, example, AniList covers.
import { STATUSES } from '../../shared/schema.js';
import { anilist, englishName } from './anilist.js';
import { accountFetch } from './session.js';

const XML_STATUS = { Watching: 'watching', Completed: 'completed', 'On-Hold': 'on_hold', Dropped: 'dropped', 'Plan to Watch': 'plan_to_watch' };
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))\\s*</${name}>`));
  if (!m) return '';
  if (m[1] !== undefined) return m[1].trim();
  return m[2].trim().replace(/&(#\d+|amp|lt|gt|quot|apos);/g, (_, e) => (e[0] === '#' ? String.fromCodePoint(Number(e.slice(1))) : ENTITIES[e]));
};

export function parseMalXml(text) {
  if (!text.includes('<myanimelist')) throw new Error('This is not a MyAnimeList export file');
  const items = [];
  for (const [, block] of text.matchAll(/<anime>([\s\S]*?)<\/anime>/g)) {
    const id = tag(block, 'series_animedb_id');
    const status = XML_STATUS[tag(block, 'my_status')];
    if (/^\d{1,8}$/.test(id) && STATUSES.includes(status)) {
      items.push({ id, title: tag(block, 'series_title'), status, score: Number(tag(block, 'my_score')) || 0, format: tag(block, 'series_type') });
    }
  }
  if (!items.length) throw new Error('No anime found in this file');
  return { username: tag(text, 'user_name'), items };
}

export async function readExportFile(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error('File is larger than 8 MB');
  const stream = file.name.toLowerCase().endsWith('.gz') ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream();
  return parseMalXml(await new Response(stream).text());
}

/** username, or null for the logged-in person's own list. */
export async function fetchMalList(username, onProgress) {
  const items = [];
  let offset = 0;
  while (offset !== null) {
    const res = await accountFetch(`/api/mal?${new URLSearchParams(username ? { username, offset } : { me: 1, offset })}`);
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.items) throw new Error(body?.error ?? 'Username import needs the deployed site (the server function is not available here)');
    items.push(...body.items);
    offset = body.next;
    onProgress(`Loaded ${items.length} anime…`);
  }
  return items;
}

async function aniList(ids, fields, onPage) {
  const query = `query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){${fields}}}}`;
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const data = await anilist(query, { ids: batch.map(Number) });
    onPage(data.Page.media, batch, Math.min(i + 50, ids.length));
  }
}

export const fetchCovers = (ids, onBatch) => aniList(ids, 'idMal coverImage{large}', (media) =>
  onBatch(Object.fromEntries(media.filter((m) => m.coverImage?.large).map((m) => [String(m.idMal), { img: m.coverImage.large }]))));

export function toDetails(m) {
  const meta = { genres: (m.genres ?? []).slice(0, 20), altTitles: [m.title?.english, m.title?.romaji, ...(m.synonyms ?? [])].filter(Boolean).slice(0, 10).map((t) => t.slice(0, 300)) };
  const year = m.seasonYear ?? m.startDate?.year;
  if (year) meta.year = year;
  if (m.format) meta.format = m.format;
  if (m.studios?.nodes?.[0]) meta.studio = m.studios.nodes[0].name.slice(0, 80);
  if (m.popularity) meta.alPopularity = m.popularity;
  if (m.coverImage?.large) meta.img = m.coverImage.large;
  return meta;
}

const DETAIL_FIELDS = 'idMal title{english romaji} synonyms genres seasonYear startDate{year} format popularity studios(isMain:true){nodes{name}} coverImage{large}';

/** Shows AniList doesn't know get empty genres, so they aren't asked for again. */
export const fetchDetails = (ids, onBatch) => aniList(ids, DETAIL_FIELDS, (media, batch, done) => {
  const found = new Map(media.map((m) => [String(m.idMal), toDetails(m)]));
  onBatch(Object.fromEntries(batch.map((id) => [id, found.get(id) ?? { genres: [] }])), done);
});
export const EXAMPLE = [
  [5114, 'Fullmetal Alchemist: Brotherhood', 10], [9253, 'Steins;Gate', 10], [1, 'Cowboy Bebop', 9], [52991, 'Frieren: Beyond Journey\'s End', 10],
  [11061, 'Hunter x Hunter (2011)', 9], [1535, 'Death Note', 8], [16498, 'Attack on Titan', 9], [30276, 'One-Punch Man', 8],
  [32281, 'Your Name.', 8], [199, 'Spirited Away', 9], [20, 'Naruto', 7], [21, 'One Piece', 9],
  [38000, 'Demon Slayer: Kimetsu no Yaiba', 8], [40748, 'JUJUTSU KAISEN', 8], [50265, 'SPY x FAMILY', 8], [47917, 'Bocchi the Rock!', 9],
  [6547, 'Angel Beats!', 7], [4181, 'Clannad: After Story', 9], [11757, 'Sword Art Online', 6], [22319, 'Tokyo Ghoul', 7],
  [33352, 'Violet Evergarden', 9], [37521, 'Vinland Saga', 9], [42310, 'Cyberpunk: Edgerunners', 8], [30, 'Neon Genesis Evangelion', 0],
].map(([id, title, score]) => ({ id: String(id), title, score, status: 'completed', en: true }));

/** English names for one batch (up to 50) of saved shows; '' where AniList has none. */
export async function fetchTitles(ids) {
  const found = {};
  await aniList(ids, 'idMal title{english} synonyms', (media) => { for (const m of media) found[String(m.idMal)] = englishName(m)?.slice(0, 300) ?? ''; });
  return Object.fromEntries(ids.map((id) => [id, found[id] ?? '']));
}
