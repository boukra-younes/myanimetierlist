// Neither MyAnimeList nor AniList orders title searches well, so results are merged and ranked here.
const norm = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function matchScore(show, query) {
  const q = norm(query);
  const words = q.split(' ');
  let best = 0;
  for (const title of [show.title, ...(show.altTitles ?? [])]) {
    const t = norm(title);
    if (!t || !q) continue;
    const found = words.filter((w) => t.includes(w)).length / words.length;
    const score = t === q || t.replaceAll(' ', '') === q.replaceAll(' ', '') ? 100
      : t.startsWith(`${q} `) ? 80 : t.startsWith(q) ? 75 : t.includes(q) ? 65 : found === 1 ? 55 : found * 40;
    if (score > best) best = score;
  }
  return best;
}

/** One entry per show (the first source wins), best title match first, then the better known. */
export function mergeResults(query, ...sources) {
  const found = new Map();
  for (const show of sources.flat()) {
    const had = found.get(show.id);
    if (!had) found.set(show.id, show);
    else found.set(show.id, { ...had, altTitles: [...new Set([...(had.altTitles ?? []), show.title, ...(show.altTitles ?? [])])] });
  }
  // AniList counts roughly a fifth of MyAnimeList's members.
  const known = (s) => s.members ?? (s.alPopularity ?? 0) * 5;
  return [...found.values()].map((s) => [s, matchScore(s, query)]).sort((a, b) => b[1] - a[1] || known(b[0]) - known(a[0])).map(([s]) => s);
}
