// Pure grouping and filtering of recommendation picks.
export const MOODS = {
  funny: ['Light & funny', ['Comedy', 'Slice of Life']],
  intense: ['Intense', ['Action', 'Thriller']],
  emotional: ['Emotional', ['Drama', 'Romance']],
  mind: ['Mind-bending', ['Mystery', 'Psychological', 'Sci-Fi']],
  adventure: ['Adventure', ['Adventure', 'Fantasy']],
  spooky: ['Spooky', ['Horror', 'Supernatural']],
};
export const LENGTHS = { movie: 'Movie', short: 'Short (13 or fewer)', season: 'Medium (14–26)', long: 'Long (27+)' };
export const KINDS = { series: 'Series', story: 'Story movie', film: 'Standalone film', side: 'Side story' };
export const kind = (show) => show.story ?? 'series';
export const NO_PICK_FILTERS = { kind: '', mood: '', length: '', genre: '', score: '', era: '', fresh: false };

const lengthOf = (s) => (s.format === 'MOVIE' ? 'movie' : !s.episodes ? '' : s.episodes <= 13 ? 'short' : s.episodes <= 26 ? 'season' : 'long');

export function filterPicks(picks, f) {
  return picks.filter(({ show, related }) =>
    (!f.mood || MOODS[f.mood][1].some((g) => show.genres.includes(g)))
    && (!f.kind || kind(show) === f.kind)
    && (!f.length || lengthOf(show) === f.length)
    && (!f.genre || show.genres.includes(f.genre))
    && (!f.score || (show.anilistScore ?? 0) >= Number(f.score))
    && (!f.era || (show.year && (f.era === 'older' ? show.year < 2000 : show.year >= Number(f.era) && show.year < Number(f.era) + 10)))
    && (!f.fresh || !related));
}

export const matchLabel = (score, best) => (best > 0 && score >= best * 0.75 ? 'Top match' : best > 0 && score >= best * 0.5 ? 'Great match' : 'Good match');

/** Themed rows. A show appears in only one of them; rows with fewer than three shows are left out. */
export function shelves(all, seeds, genres) {
  // Side movies, OVAs and specials get their own row instead of crowding the others.
  const picks = all.filter((p) => kind(p.show) !== 'side');
  const used = new Set();
  const rows = [];
  const add = (key, title, about, found, size = 14) => {
    const items = found.filter((p) => !used.has(p.show.id)).slice(0, size);
    if (items.length < 3) return;
    for (const p of items) used.add(p.show.id);
    rows.push({ key, title, about, items });
  };
  add('top', 'Top picks for you', 'The strongest matches from everything below.', picks, 12);
  add('story', 'Continue the story', 'Sequels, prequels and side stories of shows you liked.', picks.filter((p) => p.related));
  for (const seed of seeds.slice(0, 3)) add(`because-${seed.id}`, `Because you loved ${seed.title}`, 'AniList users who liked it also liked these.', picks.filter((p) => p.likedBy.includes(seed.title)));
  const popular = picks.map((p) => p.show.alPopularity ?? 0).sort((a, b) => a - b);
  const median = popular[Math.floor(popular.length / 2)] ?? 0;
  add('gems', 'Hidden gems', 'Highly rated, but fewer people have found them.', picks.filter((p) => p.show.anilistScore >= 75 && (p.show.alPopularity ?? 0) < median));
  add('films', 'Movies that stand on their own', 'No series needed first.', picks.filter((p) => kind(p.show) === 'film'));
  add('airing', 'Airing and upcoming', 'Jump in while it is current.', picks.filter((p) => ['RELEASING', 'NOT_YET_RELEASED'].includes(p.show.airing)));
  add('short', 'Short and sweet', 'Movies and shows of 13 episodes or fewer.', picks.filter((p) => ['movie', 'short'].includes(lengthOf(p.show))));
  for (const genre of genres.slice(0, 3)) add(`genre-${genre}`, `More ${genre}`, 'One of your favourite genres.', picks.filter((p) => p.show.genres.includes(genre)));
  add('side', 'Side stories, OVAs and specials', 'Extras outside the main story. Good after the series, safe to skip.', all.filter((p) => kind(p.show) === 'side'), 20);
  return rows;
}

/** What the liked shows have in common, strongest first. */
export function taste(links, seeds, key, size = 6) {
  const weight = new Map(seeds.map((s) => [s.id, s.weight]));
  const total = new Map();
  for (const { seed } of links) {
    for (const name of [seed[key]].flat().filter(Boolean)) total.set(name, (total.get(name) ?? 0) + (weight.get(seed.id) ?? 0));
  }
  const top = Math.max(0, ...total.values());
  return [...total].sort((a, b) => b[1] - a[1]).slice(0, size).map(([name, v]) => ({ name, share: top ? v / top : 0 }));
}
