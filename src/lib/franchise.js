// What else belongs to a show. AniList has no "canon" flag: the direct sequel and prequel chain of
// series and movies counts as the main story; everything else is offered as a choice.
const MAIN_FORMATS = ['TV', 'TV_SHORT', 'ONA', 'MOVIE'];
const EXTRA = { SIDE_STORY: 'Side story', SPIN_OFF: 'Spin-off', ALTERNATIVE: 'Alternative version', SUMMARY: 'Recap' };
const MAX = 40;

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
      for (const { type, show } of media.relations) {
        if (show.id === rootId) continue;
        const chain = type === 'SEQUEL' || type === 'PREQUEL';
        if (!chain && !EXTRA[type]) continue;
        if (show.airing === 'NOT_YET_RELEASED') upcoming.set(show.id, show);
        else if (chain && MAIN_FORMATS.includes(show.format)) main.set(show.id, show);
        else extras.set(show.id, { show, kind: chain ? (type === 'SEQUEL' ? 'Sequel' : 'Prequel') : EXTRA[type] });
        if (chain && !seen.has(show.id)) { seen.add(show.id); next.push(show.id); }
      }
    }
    level = next;
  }
  for (const id of main.keys()) extras.delete(id);
  return { main: [...main.values()], extras: [...extras.values()], upcoming: [...upcoming.values()] };
}
