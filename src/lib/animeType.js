// "Your anime type": what a list leans towards, compared with what is usual, and the habits behind it. All pure.
import { overview, scoreStats } from './watchStats.js';

export const MIN_SHOWS = 10; // watched shows with known genres, before a type says anything

// Roughly how many of the popular shows carry each AniList genre. Rounded from the 1,000 most popular shows on
// MyAnimeList, with Drama, Supernatural and Slice of Life raised: AniList gives those to more shows.
const USUAL = {
  Action: 0.52, Adventure: 0.32, Comedy: 0.42, Drama: 0.42, Fantasy: 0.37, Horror: 0.06, 'Mahou Shoujo': 0.02, Mecha: 0.04, Music: 0.03,
  Mystery: 0.15, Psychological: 0.14, Romance: 0.27, 'Sci-Fi': 0.17, 'Slice of Life': 0.18, Sports: 0.05, Supernatural: 0.3, Thriller: 0.08,
};
const USUAL_OLD = 0.17; // of the same 1,000 shows: out before 2010
const USUAL_LONG = 0.21; // 24 episodes or more
const KNOWN = 75000; // AniList users; a show fewer people have is off the beaten track

export const TYPES = {
  thrill: { name: 'Adrenaline Seeker', genres: ['Action', 'Sports'], about: 'You are here for the fights, the finals and the moments that make you stand up.' },
  world: { name: 'World Walker', genres: ['Fantasy', 'Adventure', 'Supernatural', 'Mahou Shoujo'], about: 'You want to be taken somewhere else, with its own maps, magic and rules.' },
  mind: { name: 'Mind Reader', genres: ['Psychological', 'Mystery', 'Thriller', 'Horror'], about: 'You like a story that plays games with you, and you try to stay a step ahead of it.' },
  heart: { name: 'Romantic', genres: ['Romance', 'Drama', 'Music'], about: 'You watch for the people: what they feel, what they say and what they cannot say.' },
  comfort: { name: 'Comfort Watcher', genres: ['Slice of Life', 'Comedy'], about: 'You come back for good company, small days and a laugh.' },
  future: { name: 'Futurist', genres: ['Sci-Fi', 'Mecha'], about: 'Machines, time and what people become with them: that is where you feel at home.' },
};

const clamp = (n) => Math.round(Math.max(0, Math.min(100, n)));
const pct = (x) => `${Math.round(x * 100)}%`;
const share = (list, test) => (list.length ? list.filter(test).length / list.length : null);

/** The six habits, 0 to 100. `usual` is about where most lists are; null when there is not enough to go on. */
function habits(items, seen) {
  const dated = seen.filter((i) => Number.isFinite(i.year));
  const counted = seen.filter((i) => i.episodes > 0);
  const known = seen.filter((i) => i.popularity > 0);
  const old = share(dated, (i) => i.year < 2010);
  const long = share(counted, (i) => i.episodes >= 24);
  const rare = share(known, (i) => i.popularity < KNOWN);
  const s = scoreStats(seen);
  const o = overview(items);
  // How many genres the list is really spread over: 18 used evenly is 18, all in one is 1.
  const counts = new Map();
  for (const g of seen.flatMap((i) => i.genres)) counts.set(g, (counts.get(g) ?? 0) + 1);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const spread = Math.exp(-[...counts.values()].reduce((n, c) => n + (c / total) * Math.log(c / total), 0));
  const row = (key, label, word, value, usual, detail) => ({ key, label, word, value, usual, detail });
  return [
    row('variety', 'Variety', 'Curious', clamp(((spread - 4) / 11) * 100), 62, `${counts.size} genres on your list`),
    row('old', 'Nostalgia', 'Nostalgic', old === null ? null : clamp((old / USUAL_OLD) * 50), 50, `${pct(old ?? 0)} of your shows are from before 2010`),
    row('long', 'Stamina', 'Tireless', long === null ? null : clamp((long / USUAL_LONG) * 50), 50, `${pct(long ?? 0)} of your shows have 24 episodes or more`),
    row('finish', 'Loyalty', 'Loyal', o.completed + o.dropped >= MIN_SHOWS ? clamp((o.finishRate - 0.5) * 200) : null, 88, `You finish ${pct(o.finishRate ?? 0)} of what you end`),
    row('critic', 'Strictness', 'Critical', s.count >= MIN_SHOWS ? clamp(((9.5 - s.average) / 4) * 100) : null, 45, `Your mean score is ${(s.average ?? 0).toFixed(1)}`),
    row('rare', 'Hidden gems', 'Offbeat', known.length >= MIN_SHOWS ? clamp(rare * 200) : null, 40, `${pct(rare ?? 0)} of your shows are little known`),
  ];
}

/**
 * The type of a list: { key, name, about, second, traits, facts, shows }, or { need } with the number of shows missing.
 * `items` carry genres, year, episodes and popularity (watchStats.enrich).
 */
export function animeType(items) {
  const seen = items.filter((i) => i.status !== 'plan_to_watch' && i.status !== 'dropped' && i.genres?.length);
  if (seen.length < MIN_SHOWS) return { need: MIN_SHOWS - seen.length };
  const have = (genre) => seen.filter((i) => i.genres.includes(genre)).length;
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const lean = Object.entries(TYPES).map(([key, t]) => {
    const usual = sum(t.genres.map((g) => USUAL[g]));
    // A short list is pulled towards the usual, as if ten ordinary shows were on it too.
    return { key, ...t, lift: (sum(t.genres.map(have)) + 10 * usual) / (seen.length + 10) / usual };
  }).sort((a, b) => b.lift - a.lift);
  const [top, second] = lean;
  const traits = habits(items, seen);
  const known = traits.filter((t) => t.value !== null);
  const habit = [...known].sort((a, b) => (b.value - b.usual) - (a.value - a.usual))[0];
  const strong = habit && habit.value - habit.usual >= 8 ? habit : null;
  const genres = top.genres.map((g) => ({ g, own: have(g) / seen.length, usual: USUAL[g] })).filter((x) => x.own > x.usual).sort((a, b) => b.own / b.usual - a.own / a.usual);
  const best = (a, b) => b.score - a.score || (b.community ?? 0) - (a.community ?? 0) || a.title.localeCompare(b.title);
  const fits = (i) => i.genres.filter((g) => top.genres.includes(g)).length;
  return {
    key: top.key, name: `The ${strong ? `${strong.word} ` : ''}${top.name}`, about: top.about, second: second.lift > 1 ? second.name : null, traits,
    facts: [
      ...genres.slice(0, 2).map((x) => `${x.g} is on ${pct(x.own)} of your shows; about ${pct(x.usual)} is usual`),
      ...(strong ? [strong.detail] : []),
    ],
    shows: seen.filter((i) => fits(i) && i.score >= 7).sort((a, b) => (b.score + fits(b)) - (a.score + fits(a)) || best(a, b)).slice(0, 5),
  };
}

export const MAX_FAVOURITES = 5;
/** The favourites shown on the profile: the ones picked (`saved`, a JSON list of ids), else the best of the top tiers, then by score. */
export function favourites(list, saved) {
  let ids = [];
  try { const v = JSON.parse(saved); if (Array.isArray(v)) ids = [...new Set(v.map(String))]; } catch { /* none picked */ }
  const picked = ids.map((id) => list.items[id]).filter(Boolean).slice(0, MAX_FAVOURITES);
  if (picked.length) return { picked: true, shows: picked };
  const byScore = (a, b) => (b.score || 0) - (a.score || 0);
  const ranked = list.tiers.slice(0, 2).flatMap((t) => t.items.map((id) => list.items[id]).filter(Boolean).sort(byScore));
  const scored = Object.values(list.items).filter((i) => i.score >= 8).sort(byScore);
  return { picked: false, shows: [...new Map([...ranked, ...scored].map((i) => [i.id, i])).values()].slice(0, MAX_FAVOURITES) };
}
