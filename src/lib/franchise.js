// What else belongs to a show. AniList has no "canon" flag: the direct sequel and prequel chain of
// series and movies counts as the main story; everything else is offered as a choice.
const MAIN_FORMATS = ['TV', 'TV_SHORT', 'ONA', 'MOVIE'];
const EXTRA = { SIDE_STORY: 'Side story', SPIN_OFF: 'Spin-off', ALTERNATIVE: 'Alternative version', SUMMARY: 'Recap' };
const MAX = 40;
const isChain = (type) => type === 'SEQUEL' || type === 'PREQUEL';
const hasStory = (media) => !!media?.relations.some((r) => isChain(r.type));

/** `fetchLevel(ids)` -> [{ id, relations: [{ type, show }] }]; it may answer for more ids than asked. */
export async function franchise(rootId, fetchLevel) {
  const main = new Map();
  const extras = new Map();
  const upcoming = new Map();
  const seen = new Set([rootId]);
  const known = new Map();
  let level = [rootId];
  while (level.length && seen.size <= MAX) {
    const next = [];
    const missing = level.filter((id) => !known.has(id));
    if (missing.length) for (const media of await fetchLevel(missing)) known.set(media.id, media);
    for (const media of level.map((id) => known.get(id)).filter(Boolean)) {
      // To tell whether an alternative version carries the story on, its own links must be known.
      const probe = hasStory(media) ? media.relations.filter((r) => r.type === 'ALTERNATIVE' && !known.has(r.show.id)).map((r) => r.show.id) : [];
      if (probe.length) for (const m of await fetchLevel([...new Set(probe)])) known.set(m.id, m);
      for (const { type, show } of media.relations) {
        if (show.id === rootId) continue;
        // An alternative version that is part of a story of its own, reached from a show that is too, carries the
        // story on: Steins;Gate 0 follows Steins;Gate only through an OVA listed as its alternative version.
        const bridge = type === 'ALTERNATIVE' && hasStory(media) && hasStory(known.get(show.id));
        const chain = isChain(type) || bridge;
        if (!chain && !EXTRA[type]) continue;
        if (show.airing === 'NOT_YET_RELEASED') upcoming.set(show.id, show);
        else if (chain && MAIN_FORMATS.includes(show.format)) main.set(show.id, show);
        else extras.set(show.id, { show, kind: bridge ? EXTRA.ALTERNATIVE : chain ? (type === 'SEQUEL' ? 'Sequel' : 'Prequel') : EXTRA[type] });
        if (chain && !seen.has(show.id)) { seen.add(show.id); next.push(show.id); }
      }
    }
    level = next;
  }
  // A special or OVA with story on both sides of it is a chapter of the story, not an extra.
  for (const [id, extra] of extras) {
    if (extra.kind !== 'Sequel' && extra.kind !== 'Prequel') continue;
    const types = new Set(known.get(id)?.relations.map((r) => r.type));
    if (types.has('SEQUEL') && types.has('PREQUEL')) main.set(id, extra.show);
  }
  for (const id of main.keys()) extras.delete(id);
  // In story order: by year, then the order the chain reaches them.
  const step = [...seen];
  const story = [...main.values()].sort((a, b) => (a.year || 9999) - (b.year || 9999) || step.indexOf(a.id) - step.indexOf(b.id));
  return { main: story, extras: [...extras.values()], upcoming: [...upcoming.values()] };
}
