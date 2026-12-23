// A show's whole family (franchise.js), fast: this app's server knows how anime relate and sends everything one story
// leads to in one answer. What it does not know is asked step by step, as before.
import { getRelations, showOk } from './anilist.js';
import { cached } from './cache.js';
import { franchise } from './franchise.js';

const DAY = 24 * 3600 * 1000;
const ID = /^\d{1,8}$/;
const TYPE = /^[A-Z_]{3,24}$/;

/** The server's answer -> { levels: [{ id, relations: [{ type, show }] }], partial }. Throws when it is not an answer. */
export function readStory(id, body) {
  if (!body?.g?.[id] || typeof body.c !== 'object') throw new Error('no answer');
  const levels = Object.entries(body.g).filter(([x, rec]) => ID.test(x) && Array.isArray(rec?.e)).map(([x, rec]) => ({
    id: x,
    relations: rec.e.filter((e) => Array.isArray(e) && TYPE.test(e[0]) && showOk(body.c[e[1]]) && String(body.c[e[1]].id) === String(e[1])).map(([type, other]) => ({ type, show: body.c[other] })),
  }));
  return { levels, partial: !!body.missing?.length };
}

const loadStory = (id) => cached(`story1:${id}`, (v) => (v.partial ? 0 : DAY), async () => {
  const res = await fetch(`/api/anime?story=${id}`);
  if (!res.ok) throw new Error('no answer');
  return readStory(id, await res.json());
});

const loading = new Map(); // id -> promise of its story, for this visit
function storyOnce(id) {
  if (!loading.has(id)) {
    const job = loadStory(id);
    loading.set(id, job);
    job.then((s) => s.partial && loading.delete(id), () => loading.delete(id));
  }
  return loading.get(id);
}

/** Fetches a family ahead of time, so the question about it opens at once. Asks this app's server only. */
export const prepareFamily = (id) => { storyOnce(String(id)).catch(() => {}); };

/** { main, upcoming, extras, twins, before, aside } of a show: see franchise(). */
export async function getFamily(id) {
  const root = String(id);
  const story = await storyOnce(root).catch(() => null);
  let first = story?.levels;
  return franchise(root, async (ids) => {
    const have = first ?? [];
    first = null;
    const known = new Set(have.map((m) => m.id));
    const rest = ids.filter((x) => !known.has(x));
    return rest.length ? [...have, ...(await getRelations(rest))] : have;
  });
}

/**
 * What to show and offer about the family of `root`: { story, optional }, rows { show, kind, group, state, tick, note }.
 * `standing(id)`: where a show stands ('On your list', 'Plan to Watch'), or '' when the person does not have it.
 * The main story has every part, so its order can be followed; what is optional only what is not there yet.
 */
export function familyRows(root, found, standing) {
  const titles = new Map([...found.main, ...found.upcoming, ...found.extras.map((x) => x.show), root].map((s) => [s.id, s.title]));
  const row = (show) => {
    const twin = found.twins.get(show.id);
    const same = twin && (twin === root.id || standing(twin)) ? twin : null;
    const state = show.id === root.id ? 'this' : standing(show.id);
    return { show, state, tick: !state && !same, ...(same && { note: `Same story as ${titles.get(same)}` }) };
  };
  const parts = [...found.main];
  if (!found.aside) parts.splice(found.before, 0, root);
  return {
    story: [...parts, ...found.upcoming].map(row),
    optional: found.extras.map(({ show, kind, group }) => ({ ...row(show), tick: false, kind, group })).filter((r) => !r.state),
  };
}
