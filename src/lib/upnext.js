// What to put in Up next: how well each Plan to Watch show fits the person, why, and whether something comes before it.
import { bingeOf, formatBinge } from './binge.js';
import { EXTRA_FORMATS, SERIES_FORMATS, leadsOn } from './chapter.js';
import { affinity } from './recommend.js';

const HOUR = 60;
const DAY = 86400000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Ranges of watch time in minutes: more than the first, up to the second.
export const TIMES = {
  evening: ['An evening', 'Up to 4 hours', 0, 4 * HOUR],
  weekend: ['A weekend', '4 to 15 hours', 4 * HOUR, 15 * HOUR],
  long: ['Longer', 'More than 15 hours', 15 * HOUR, Infinity],
};
export const SORTS = {
  best: 'Best for you', score: 'Highest rated', short: 'Shortest first', long: 'Longest first', newest: 'Saved recently', oldest: 'Saved long ago', title: 'Title A–Z',
};

/** Which genres the person likes more than their average show: Map of genre -> about -0.5..0.5. */
export function genreTaste(list) {
  const tier = new Map(list.tiers.flatMap((t, i) => t.items.map((id) => [id, i])));
  const rated = Object.values(list.items)
    .map((i) => ({ genres: i.genres ?? [], like: affinity(i, tier.get(i.id) ?? -1, list.tiers.length) }))
    .filter((i) => i.like !== null && i.genres.length);
  const mean = rated.reduce((n, i) => n + i.like, 0) / (rated.length || 1);
  const sums = new Map();
  for (const { genres, like } of rated) for (const g of genres) {
    const s = sums.get(g) ?? { sum: 0, n: 0 };
    s.sum += like - mean; s.n += 1;
    sums.set(g, s);
  }
  // A genre seen only a few times says little, so it is pulled towards the average.
  return new Map([...sums].map(([g, { sum, n }]) => [g, sum / (n + 4)]));
}

/** The links with every sequel also written as a prequel on the other side; now and then a source has only one of the two. */
export function mutual(records) {
  const out = new Map(records);
  for (const [id, rec] of records) for (const [type, other] of rec.e) {
    const to = type === 'SEQUEL' && out.get(other);
    if (to && !to.e.some(([t, x]) => t === 'PREQUEL' && x === id)) out.set(other, { ...to, e: [...to.e, ['PREQUEL', id, rec.f]] });
  }
  return out;
}

/**
 * Where a planned show stands in its story, from `records` (Map of id -> { f, e: [[relation, id, format]], long, recap, year }):
 * { continues: item } everything right before it is finished; { unfinished: item } a part before it is on the list but
 * not finished; { before: [ids] } earlier parts that are in Plan to Watch themselves, first one first; { unseen: true }
 * an earlier part, or the series an extra belongs to, is nowhere; { recap: true } it only tells a season again.
 * null: a beginning.
 */
export function storyOf(id, records, items, watchlist) {
  if (records?.get(id)?.recap) return { recap: true };
  // Made after `x`: it told later what came before, so nobody has to wait for it (JJK 0, Fate/Zero). Without a year the
  // MyAnimeList number tells: shows get them in the order they are added there.
  const madeLater = (y, x) => {
    const [a, b] = [records.get(y)?.year, records.get(x)?.year];
    return a && b ? a > b : Number(y) > Number(x);
  };
  const parentsOf = (x) => (records.get(x)?.e ?? []).filter(([type, , f]) => type === 'PARENT' && (!f || SERIES_FORMATS.has(f))).map(([, other]) => other);
  // Whether it has to be seen first. A recap or a short extra does not; one that is not known counts as a chapter.
  const needed = (x, format) => {
    const rec = records.get(x);
    return !rec?.f || (leadsOn(records, x, format) && !(EXTRA_FORMATS.has(rec.f) && rec.long === false));
  };
  // The chapters right before a show; what is not needed is skipped, on to what comes before it or what it belongs to.
  const before = (x, root, skipped) => (records?.get(x)?.e ?? [])
    .filter(([type, other]) => type === 'PREQUEL' && !skipped.has(other) && !madeLater(other, root))
    .flatMap(([, other, format]) => {
      if (needed(other, format)) return [other];
      const on = before(other, root, skipped.add(other));
      return on.length ? on : parentsOf(other).filter((p) => !skipped.has(p) && !madeLater(p, root));
    });
  const earlier = (x) => before(x, x, new Set([x]));
  const finished = (x) => (items[x]?.status === 'completed' ? items[x] : null);
  // Mugen Train the film or the season made from it: either one will do.
  const seenAs = (x) => finished(x) ?? (records?.get(x)?.e ?? []).filter(([type]) => type === 'ALTERNATIVE').map(([, other]) => finished(other)).find(Boolean) ?? null;
  const comesAfter = (x, y) => { // y is somewhere before x
    const seen = new Set([x]);
    for (let level = [x]; level.length;) {
      level = [...new Set(level.flatMap((z) => earlier(z)))].filter((z) => !seen.has(z) && seen.add(z));
      if (level.includes(y)) return true;
    }
    return false;
  };
  const inPlan = (ids) => {
    const first = [];
    const seen = new Set([id]);
    for (let level = ids.filter((x) => watchlist[x]); level.length;) {
      const next = [];
      for (const x of level) if (!seen.has(x)) { seen.add(x); first.unshift(x); next.push(...earlier(x).filter((y) => watchlist[y])); }
      level = next;
    }
    return first.length ? { before: first } : { unseen: true };
  };
  const direct = [...new Set(earlier(id))];
  if (!direct.length) {
    // A film, special or OVA of a series: that series comes first, though it need not be finished.
    const rec = records?.get(id);
    const parents = rec && !SERIES_FORMATS.has(rec.f) ? parentsOf(id) : [];
    return !parents.length || parents.some((x) => finished(x) || items[x]?.status === 'watching') ? null : inPlan(parents);
  }
  const missing = direct.filter((x) => !seenAs(x) && !direct.some((y) => y !== x && seenAs(y) && comesAfter(y, x)));
  if (!missing.length) return { continues: direct.map(seenAs).find(Boolean) };
  const own = missing.find((x) => items[x]);
  return own ? { unfinished: items[own] } : inPlan(missing);
}

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** A planned show with everything the picker needs: length, score, how well it fits and the strongest reason. */
export function planned(show, { card, taste, story, sure = true, watchlist, tierOf }) {
  const s = { ...card, ...show, genres: card?.genres ?? [], community: card?.anilistScore || null };
  s.format = show.format ?? card?.format;
  s.year = show.year ?? card?.year;
  s.binge = bingeOf(card ?? {});
  s.story = story;
  s.unreleased = card?.airing === 'NOT_YET_RELEASED';
  const likes = s.genres.map((g) => [g, taste.get(g) ?? 0]);
  const fit = likes.length ? likes.reduce((n, [, v]) => n + v, 0) / likes.length : 0;
  const favourites = likes.filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([g]) => g);
  const rating = s.community ? clamp((s.community - 70) / 20, -1, 1) : -0.2;
  const loved = story?.continues ? affinity(story.continues, ...tierOf(story.continues.id)) ?? 0 : 0;
  s.fit = clamp(fit * 5, -1.2, 1.2) + rating + (story?.continues ? 0.5 + loved : story ? -5 : 0) - (s.unreleased ? 10 : 0);
  // Something to know before starting comes first, then the best reason to start.
  s.warn = s.unreleased || (!!story && !story.continues);
  // Only a show that is certain to need nothing before it is suggested; `sure`: its links are known.
  s.suggest = sure && !s.warn;
  s.why = s.unreleased ? 'Not out yet'
    : story?.before ? `Comes after ${watchlist[story.before.at(-1)].title}`
      : story?.unfinished ? `You have not finished ${story.unfinished.title}`
        : story?.unseen ? 'You have not seen what comes before'
          : story?.recap ? 'Retells an earlier season'
          : story?.continues && loved > -0.1 ? `Continues ${story.continues.title}${story.continues.score ? `, which you gave ${story.continues.score}` : ''}`
            : favourites.length && fit > 0 ? `You like ${listed(favourites)}`
              : s.community >= 80 ? 'Loved on AniList'
                : s.binge && s.binge.minutes <= 4 * HOUR ? `Done in ${formatBinge(s.binge.minutes)}` : '';
  return s;
}

const byTitle = (a, b) => a.title.localeCompare(b.title);
const known = (v, last) => (v ?? last);
const ORDER = {
  best: (a, b) => b.fit - a.fit,
  score: (a, b) => known(b.community, 0) - known(a.community, 0),
  short: (a, b) => known(a.binge?.minutes, Infinity) - known(b.binge?.minutes, Infinity) || 0,
  long: (a, b) => known(b.binge?.minutes, 0) - known(a.binge?.minutes, 0),
  newest: (a, b) => (b.at ?? 0) - (a.at ?? 0),
  oldest: (a, b) => (a.at ?? 0) - (b.at ?? 0),
  title: byTitle,
};
export const sortPlanned = (shows, by) => [...shows].sort((a, b) => ORDER[by](a, b) || byTitle(a, b));

export function filterPlanned(shows, { text = '', time = '', genre = '', kind = '' }) {
  const q = text.trim().toLowerCase();
  const range = TIMES[time];
  return shows.filter((s) => (!q || [s.title, ...(s.altTitles ?? [])].some((t) => t.toLowerCase().includes(q)))
    && (!range || (s.binge && s.binge.minutes > range[2] && s.binge.minutes <= range[3]))
    && (!genre || s.genres.includes(genre))
    && (!kind || (kind === 'movie' ? s.format === 'MOVIE' : kind === 'series' ? s.format !== 'MOVIE' : !!s.story?.continues)));
}

/** Watch time of several shows: { minutes, episodes, unknown } (unknown: shows whose length is not known). */
export function lengthOf(shows) {
  const known = shows.map((s) => bingeOf(s)).filter(Boolean);
  return { minutes: known.reduce((n, b) => n + b.minutes, 0), episodes: known.reduce((n, b) => n + b.episodes, 0), unknown: shows.length - known.length };
}

const PER_DAY = 24; // more episodes than this on one day is a list being caught up, not watching
/** Episodes a day over the last eight weeks, or null when too little was counted to say. */
export function paceOf(activity, now = Date.now()) {
  const days = new Map();
  for (const e of activity ?? []) {
    if (e.k !== 'e' || !(e.n > 0) || e.t > now || e.t < now - 56 * DAY) continue;
    const d = Math.floor((now - e.t) / DAY);
    days.set(d, (days.get(d) ?? 0) + e.n);
  }
  if (days.size < 5) return null;
  const spread = Math.max(14, Math.max(...days.keys()) + 1);
  return [...days.values()].reduce((n, v) => n + Math.min(PER_DAY, v), 0) / spread;
}

/** "9 days", "5 weeks", "4 months": how long `episodes` take at `pace` episodes a day. */
export function lasting(episodes, pace) {
  if (!episodes || !pace) return '';
  const days = Math.max(1, Math.ceil(episodes / pace));
  const say = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  return days < 14 ? say(days, 'day') : days < 70 ? say(Math.round(days / 7), 'week') : say(Math.round(days / 30.4), 'month');
}
