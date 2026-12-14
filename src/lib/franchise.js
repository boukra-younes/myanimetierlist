// What else belongs to a show. AniList has no "canon" flag: the direct sequel chain of
// series and movies counts as the main story; everything else is offered as a choice.
const MAIN_FORMATS = ['TV', 'TV_SHORT', 'ONA', 'MOVIE'];
const EXTRA = { SIDE_STORY: 'Side story', SPIN_OFF: 'Spin-off', ALTERNATIVE: 'Alternative version', SUMMARY: 'Recap', PREQUEL: 'Prequel' };
const MAX = 40;

/** `fetchLevel(ids)` -> [{ id, relations: [{ type, show }] }] */
export async function franchise(rootId, fetchLevel) {
  const main = new Map();
  const extras = new Map();
  const upcoming = new Map();
  const seen = new Set([rootId]);
  let level = [rootId];
  while (level.length && seen.size <= MAX) {
    const next = [];
    for (const media of await fetchLevel(level)) {
      for (const { type, show } of media.relations) {
        if (show.id === rootId) continue;
        const sequel = type === 'SEQUEL';
        if (!sequel && !EXTRA[type]) continue;
        // Prequels are only offered for the show that was added.
        if (type === 'PREQUEL' && media.id !== rootId) continue;
        if (show.airing === 'NOT_YET_RELEASED') upcoming.set(show.id, show);
        else if (sequel && MAIN_FORMATS.includes(show.format)) main.set(show.id, show);
        else extras.set(show.id, { show, kind: sequel ? 'Sequel' : EXTRA[type] });
        if (sequel && !seen.has(show.id)) { seen.add(show.id); next.push(show.id); }
      }
    }
    level = next;
  }
  for (const id of main.keys()) extras.delete(id);
  return { main: [...main.values()], extras: [...extras.values()], upcoming: [...upcoming.values()] };
}
