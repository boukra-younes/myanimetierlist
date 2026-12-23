// What else belongs to a show, in two parts: the main story (the sequel and prequel chain) and what is optional: other
// versions of the story, side stories, spin-offs and recaps. AniList has no "canon" flag; chapter.js decides it.
import { EXTRA_FORMATS, SERIES_FORMATS, isChapter, isLong, isRecap } from './chapter.js';

const KIND = { SEQUEL: 'Sequel', PREQUEL: 'Prequel', SIDE_STORY: 'Side story', SPIN_OFF: 'Spin-off', ALTERNATIVE: 'Alternative version', SUMMARY: 'Recap', PARENT: 'Main series' };
const MAX = 80;
const LAST = 9999;
const isChain = (type) => type === 'SEQUEL' || type === 'PREQUEL';
const hasStory = (media) => !!media?.relations.some((r) => isChain(r.type));
const wanted = (show) => show.format !== 'MUSIC' && show.airing !== 'CANCELLED';

/**
 * `fetchLevel(ids)` -> [{ id, relations: [{ type, show }] }]; it may answer for more ids than asked.
 * Returns { main, upcoming, extras: [{ show, kind, group: 'version' | 'side' }], twins, before, aside }, in watch order.
 * `before`: how many parts of `main` come before the show itself.
 * `twins`: Map id -> id of the part that tells the same (Mugen Train the film and the season made from it).
 * `aside`: the show itself is not part of the main story (a side story, a recap).
 */
export async function franchise(rootId, fetchLevel) {
  const known = new Map();
  const shows = new Map();
  const learn = async (ids) => {
    const missing = [...new Set(ids)].filter((id) => !known.has(id));
    if (!missing.length) return;
    for (const media of await fetchLevel(missing)) {
      known.set(media.id, media);
      for (const { show } of media.relations) if (!shows.has(show.id)) shows.set(show.id, show);
    }
  };
  const linksOf = (id) => known.get(id)?.relations ?? [];
  const yearOf = (id) => shows.get(id)?.year;
  // Now and then a source chains a show the wrong way round: a "prequel" that came out later, while that show itself
  // knows nothing of it (Ghost in the Shell and The New Movie, of another version, twenty years on).
  const believed = (from, type, to) => {
    const [a, b] = [yearOf(from), yearOf(to)];
    if (!known.has(to) || !a || !b || (type === 'PREQUEL' ? b <= a : b >= a)) return true;
    return linksOf(to).some((r) => r.show.id === from && isChain(r.type));
  };
  // An alternative version carries the story on only when one of the two is a special or OVA: Steins;Gate 0 follows
  // Steins;Gate through one. Two series, or a series and a film, that are each other's version are told apart.
  const extra = (id) => EXTRA_FORMATS.has(shows.get(id)?.format);
  const bridges = (from, to) => (extra(from) || extra(to)) && hasStory(known.get(from)) && hasStory(known.get(to));

  /** Follows the chain from `ids`: Map of id -> { at: place in the story, how: relation type }. */
  const follow = async (ids, chain) => {
    let level = ids;
    while (level.length && chain.size <= MAX) {
      await learn(level);
      const steps = level.flatMap((from) => linksOf(from).filter((r) => isChain(r.type) || (r.type === 'ALTERNATIVE' && hasStory(known.get(from)) && (extra(from) || EXTRA_FORMATS.has(r.show.format)))).map((r) => ({ from, type: r.type, to: r.show.id })));
      await learn(steps.map((s) => s.to));
      level = [];
      for (const { from, type, to } of steps) {
        if (chain.has(to) || !(isChain(type) ? believed(from, type, to) : bridges(from, to))) continue;
        chain.set(to, { at: chain.get(from).at + (type === 'SEQUEL' ? 1 : type === 'PREQUEL' ? -1 : 0), how: type });
        level.push(to);
      }
    }
    return chain;
  };

  const chain = await follow([rootId], new Map([[rootId, { at: 0 }]]));
  // A side story with no sequels of its own: the story is the one of the series it belongs to.
  const parents = chain.size === 1 ? linksOf(rootId).filter((r) => r.type === 'PARENT').map((r) => r.show.id) : [];
  if (parents.length) {
    parents.forEach((id) => chain.set(id, { at: 0, how: 'PREQUEL' }));
    await follow(parents, chain);
  }

  const pairs = (id) => (known.has(id) ? linksOf(id).map((r) => [r.type, r.show.id, r.show.format]) : undefined);
  const recap = (id) => isRecap(id, shows.get(id)?.format, pairs, yearOf);
  const film = (id) => shows.get(id)?.format === 'MOVIE';
  const series = (id) => SERIES_FORMATS.has(shows.get(id)?.format);
  // The same story as a film and as a series, both in the chain. The series is then the main story (Mugen Train became
  // a season; the Rebuild films tell Evangelion anew), but a later film that itself goes on from a series is a story of
  // its own (Heaven's Feel after Fate/Zero).
  const twins = new Map();
  for (const id of chain.keys()) for (const { type, show: { id: other } } of linksOf(id)) {
    if (!['ALTERNATIVE', 'SUMMARY', 'COMPILATION', 'CONTAINS'].includes(type) || !chain.has(other)) continue;
    const [f, s] = film(id) ? [id, other] : [other, id];
    if (!film(f) || !series(s) || recap(f)) continue;
    if (yearOf(s) < yearOf(f) && linksOf(f).some((r) => r.type === 'PREQUEL' && SERIES_FORMATS.has(r.show.format))) continue;
    twins.set(f, s);
    if (!twins.has(s)) twins.set(s, f);
  }
  const retold = (id) => film(id) && twins.has(id);
  const chapter = (id) => { const s = shows.get(id); return isChapter(s?.format, linksOf(id).map((r) => r.type), isLong(s)) && !recap(id); };
  const main = [];
  const upcoming = [];
  const extras = new Map();
  const optional = (id, kind, group) => {
    if (id !== rootId && !extras.has(id) && shows.has(id) && wanted(shows.get(id))) extras.set(id, { show: shows.get(id), kind, group });
  };
  for (const [id, { how }] of chain) {
    if (id === rootId || !shows.has(id) || !wanted(shows.get(id))) continue;
    if (chapter(id) && retold(id)) optional(id, KIND.ALTERNATIVE, 'version');
    else if (chapter(id)) (shows.get(id).airing === 'NOT_YET_RELEASED' ? upcoming : main).push(shows.get(id));
    else optional(id, recap(id) ? KIND.SUMMARY : KIND[how], how === 'ALTERNATIVE' && !recap(id) ? 'version' : 'side');
  }
  // What hangs off the main story. Another version, a spin-off or the series this came from is a story of its own: its
  // seasons and films come along, as far as they are known.
  const off = (type) => (type === 'PARENT' ? [rootId] : [...chain.keys()]).flatMap((id) => linksOf(id)).filter((r) => r.type === type && !chain.has(r.show.id)).map((r) => r.show.id);
  for (const [type, group, whole] of [['ALTERNATIVE', 'version', true], ['SUMMARY', 'side'], ['SIDE_STORY', 'side'], ['PARENT', 'side', true], ['SPIN_OFF', 'side', true]]) {
    for (const id of off(type)) {
      const again = recap(id) && !hasStory(known.get(id)); // one with sequels of its own is another version
      optional(id, again ? KIND.SUMMARY : KIND[type], again ? 'side' : group);
      if (!whole) continue;
      const line = [id];
      for (const from of line) {
        for (const { type: step, show } of linksOf(from)) {
          if (!isChain(step) || chain.has(show.id) || line.includes(show.id) || !believed(from, step, show.id) || line.length > MAX) continue;
          line.push(show.id);
          if (chapter(show.id)) optional(show.id, KIND[type], group);
        }
      }
    }
  }

  // In watch order: by year, then the place in the story.
  const place = (s) => chain.get(s.id)?.at ?? 0;
  const inOrder = (a, b) => (a.year || LAST) - (b.year || LAST) || place(a) - place(b);
  main.sort(inOrder);
  upcoming.sort(inOrder);
  // How many parts come before the show itself.
  const before = main.filter((s) => (yearOf(rootId) ? inOrder(s, { id: rootId, year: yearOf(rootId) }) : place(s)) < 0).length;
  return {
    main, upcoming, twins, before, aside: parents.length > 0 || (chain.size > 1 && shows.has(rootId) && !isChapter(shows.get(rootId).format, linksOf(rootId).map((r) => r.type), isLong(shows.get(rootId)))),
    extras: [...extras.values()].sort((a, b) => inOrder(a.show, b.show)),
  };
}
