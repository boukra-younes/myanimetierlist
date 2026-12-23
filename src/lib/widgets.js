// The home-screen widgets of the Android app. The page gives them a copy of what they show; what is changed on a
// widget (an episode, a status, a show to start or save) is sent to the lists by the app's own code right away, and
// brought into the page when the app opens. See android/app/src/main/java/com/myanimetierlist/app/widgets.
import { getDiscover, getSeedLinks, toItem } from './anilist.js';
import { isNativeApp } from './native.js';
import { pickSeeds, recommend } from './recommend.js';
import { laterSeason } from './swipeDeck.js';
import { duration, watchedEpisodes, watchedMinutes } from './watchStats.js';

export const WIDGETS = [
  ['watching', 'Watching', 'Your shows with a +1 button and their status'],
  ['one', 'Watching, one show', 'A small one: the cover and a +1 button'],
  ['next', 'Up next', 'Your queue, with a button to start a show'],
  ['both', 'Watching and Up next', 'The two together in one list'],
  ['episodes', 'New episodes', 'What is out now and what airs next'],
  ['tiers', 'Tier list', 'Your tiers with their covers'],
  ['discover', 'Discover', 'Suggestions you can save to Plan to Watch'],
  ['stats', 'Statistics', 'Shows, episodes, hours and average score'],
];

const LIMIT = { watching: 40, upnext: 25, tier: 12, discover: 20 };
const card = (s) => ({ id: s.id, title: s.title, ...(s.img && { img: s.img }) });

/** The shows being watched, nearest to their end first, as on the Currently watching shelf. */
const watchingOf = (list) => Object.values(list.items).filter((i) => i.status === 'watching')
  .sort((a, b) => (b.progress ?? 0) / (b.episodes || 1e4) - (a.progress ?? 0) / (a.episodes || 1e4) || a.title.localeCompare(b.title));

/** Everything the widgets show. `airing`: { id: { episodes, next } }; `suggestions`: shows with a `why`. */
export function snapshotOf({ list, watchlist, queue, user, airing = {}, suggestions = [], now = Date.now() }) {
  const items = Object.values(list.items);
  const seen = items.filter((i) => i.status !== 'plan_to_watch');
  const scored = items.filter((i) => i.score > 0);
  const queued = queue.filter((id) => watchlist[id]);
  // Without a queue, what was saved last.
  const saved = Object.values(watchlist).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).map((s) => s.id);
  const upnext = (queued.length ? queued : saved).slice(0, LIMIT.upnext);
  const known = (id) => list.items[id] || watchlist[id];
  return {
    v: 1, at: now,
    account: user ? { id: String(user.id), mal: !!user.mal, ani: !!user.ani } : { id: '', mal: false, ani: false },
    watching: watchingOf(list).slice(0, LIMIT.watching).map((i) => {
      const next = airing[i.id]?.next;
      return { ...card(i), progress: i.progress ?? 0, episodes: i.episodes || airing[i.id]?.episodes || 0, ...(next && { next: { episode: next.episode, at: next.at } }) };
    }),
    queued: queued.length > 0,
    upnext: upnext.map((id) => card(watchlist[id])),
    tiers: { title: list.title, rows: list.tiers.map((t) => ({ name: t.name, color: t.color, count: t.items.length, items: t.items.slice(0, LIMIT.tier).map((id) => card(list.items[id])) })) },
    discover: suggestions.filter((s) => !known(s.id)).slice(0, LIMIT.discover).map((s) => ({ ...card(s), why: s.why ?? '', about: [s.year, ...(s.genres ?? []).slice(0, 2)].filter(Boolean).join(' · ') })),
    stats: [
      ['Completed', String(items.filter((i) => i.status === 'completed').length)],
      ['Episodes', seen.reduce((n, i) => n + watchedEpisodes(i), 0).toLocaleString('en')],
      ['Watch time', duration(seen.reduce((n, i) => n + watchedMinutes(i), 0))],
      ['Average score', scored.length ? (scored.reduce((n, i) => n + i.score, 0) / scored.length).toFixed(1) : '–'],
    ].map(([label, value]) => ({ label, value })),
  };
}

/** Suggestions for the Discover widget: like the "For you" swipe deck, or what is popular while nothing is ranked. */
export async function suggest({ list, watchlist, dismissed, malIds, skipped }) {
  const seeds = pickSeeds(list);
  const gone = new Set([...Object.keys(list.items), ...Object.keys(watchlist), ...Object.keys(dismissed), ...malIds, ...skipped]);
  const watched = new Set([...Object.keys(list.items), ...malIds].filter((id) => !watchlist[id]));
  const shows = seeds.length
    ? recommend(seeds, await getSeedLinks(seeds.map((s) => s.id)), gone, 60).map((p) => ({ ...p.show, why: p.why[0] }))
    : (await getDiscover({ genre: '', year: '', format: '' }, 1)).shows.map((s) => ({ ...s, why: 'Popular right now' }));
  return shows.filter((s) => !gone.has(s.id) && !laterSeason(s, watched)).slice(0, LIMIT.discover).map((s) => ({ ...toItem(s), genres: s.genres, year: s.year, why: s.why }));
}

/**
 * Brings changes made on widgets into the page. `edits`: [{ id, status?, progress?, later?, start?, show?, sent }], in
 * the order they were made. One already sent only has to show here; the others go through the page's own writer.
 */
export function applyEdits(edits, { items, watchlist, show, write, start, saveLater }) {
  for (const e of edits) {
    if (!/^\d{1,8}$/.test(e?.id ?? '')) continue;
    const patch = { ...(e.status && { status: e.status }), ...(Number.isInteger(e.progress) && { progress: e.progress }) };
    if (e.later) { if (!items()[e.id] && !watchlist()[e.id] && e.show?.title) saveLater({ ...e.show, id: e.id }); continue; }
    if (!items()[e.id]) {
      if (!e.start) continue; // taken off the list meanwhile
      const saved = watchlist()[e.id] ?? e.show;
      if (!saved?.title) continue;
      start({ ...saved, id: e.id });
      if (patch.status === 'watching') delete patch.status;
      if (!patch.progress) delete patch.progress;
    }
    if (!Object.keys(patch).length) continue;
    if (e.sent) show(e.id, patch, e.at ?? 0); else write(e.id, patch);
  }
}

let plugin; // the app's own plugin, or null on the website, an iPhone and older versions of the app
export async function widgetPlugin(win = window) {
  if (plugin !== undefined) return plugin;
  if (!isNativeApp(win)) return (plugin = null);
  const { Capacitor, registerPlugin } = await import('@capacitor/core');
  const found = Capacitor.isPluginAvailable('Widgets') ? registerPlugin('Widgets') : null;
  plugin = found && { set: (data) => found.set({ data }), take: () => found.take(), done: (upTo) => found.done({ upTo }), pin: (kind) => found.pin({ kind }), listen: (run) => found.addListener('edited', run) };
  return plugin;
}

/** What a tap on a widget opens: { show } or { view }, from the app link it sends, or null. */
export function widgetLink(url) {
  let link;
  try { link = new URL(url); } catch { return null; }
  if (link.hostname !== 'open') return null;
  const show = link.searchParams.get('show');
  const view = link.searchParams.get('view');
  if (/^\d{1,8}$/.test(show ?? '')) return { show };
  return /^[a-z]{2,12}$/.test(view ?? '') ? { view } : null;
}

/** After logging out: the widgets forget the account's shows, and changes that were not sent yet. */
export async function clearWidgets() {
  const widgets = await widgetPlugin().catch(() => null);
  await widgets?.set({ v: 1, at: Date.now(), account: { id: '', mal: false, ani: false }, watching: [], upnext: [], queued: false, tiers: { title: '', rows: [] }, discover: [], stats: [] });
}
