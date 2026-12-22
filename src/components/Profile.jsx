import { useEffect, useMemo, useState } from 'react';
import { BAR_ROWS, HALL, MATCH, MINI, STRIP } from '../lib/ui.js';
import { STATUS_LABELS } from '../../shared/schema.js';
import { readCollections, totalIn } from '../lib/collections.js';
import { currentStreak } from '../lib/games.js';
import { pref } from '../lib/storage.js';
import { accountFetch } from '../lib/session.js';
import { useCards } from '../lib/useCards.js';
import {
  GOALS, achievements, continueWatching, gameRecords, goalProgress, level, nextUp, parseGoals, recentActivity, staleWatching, tasteFacts,
} from '../lib/profile.js';
import { breakdown, community, duration, enrich, heatmap, overview, activity as activityOf, scoreStats, summaryText } from '../lib/watchStats.js';
import { Cover } from './AnimeCard.jsx';
import { Face } from './Avatar.jsx';
import { Bars, Heatmap, percent } from './charts.jsx';
import Icon from './Icon.jsx';
import TabRow from './TabRow.jsx';
import { usePhone } from '../lib/usePhone.js';
import Compare from './Compare.jsx';
import YourData from './YourData.jsx';
import Logins, { linkSite, useAniLogin } from './Logins.jsx';
import { anilist } from '../lib/anilist.js';
import AniRecs from './AniRecs.jsx';

const SECTIONS = [['p-overview', 'Overview'], ['p-watching', 'Watching'], ['p-recs', 'Recommended'], ['p-taste', 'Taste'], ['p-goals', 'Goals'], ['p-achievements', 'Achievements'], ['p-records', 'Records'], ['p-activity', 'Activity'], ['p-compare', 'Compare'], ['p-account', 'Your data']];
const fixed = (v, digits = 1) => (v === null || v === undefined ? '–' : v.toFixed(digits));
const ago = (t, now = Date.now()) => {
  const days = Math.floor((now - t) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 31) return `${days} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: days > 330 ? 'numeric' : undefined });
};

const BADGES = 'list-none m-0 p-0 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3 [&_li]:flex [&_li]:flex-col [&_li]:gap-1 [&_li]:m-0 [&_progress]:w-full [&_progress]:transition-none';

function Section({ id, title, note, children }) {
  return (
    <section id={id} className="p-section scroll-mt-[134px] max-tab:scroll-mt-[84px] max-tab:pointer-coarse:scroll-mt-[calc(env(safe-area-inset-top)+122px)] [&_h3]:text-[1rem] [&_h3]:mt-4 [&_h3]:mb-2 [&_h3_.muted]:font-normal [&_h3_.muted]:text-[.82rem]" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title} {note && <span className="muted">{note}</span>}</h2>
      {children}
    </section>
  );
}

function Posters({ items, onDetails }) {
  return (
    <ul className="list-none m-0 p-0 grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2.5 [&_li]:m-0 [&_button]:block [&_button]:w-full [&_button]:aspect-[225/320] [&_button]:p-0 [&_button]:rounded-xl [&_button]:overflow-hidden [&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover">
      {items.map((item) => (
        <li key={item.id}>
          <button onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`} title={item.title}><Cover item={item} /></button>
        </li>
      ))}
    </ul>
  );
}

function Goals({ list, notify }) {
  const year = new Date().getFullYear();
  const [saved, setSaved] = useState(() => parseGoals(pref.get('goals'), year));
  const [draft, setDraft] = useState(() => Object.fromEntries(GOALS.map(([k]) => [k, String(saved?.[k] ?? '')])));
  const rows = useMemo(() => goalProgress(list, saved), [list, saved]);
  const save = (event) => {
    event.preventDefault();
    const next = { year };
    for (const [k] of GOALS) {
      const n = Number(draft[k]);
      if (draft[k] !== '' && (!Number.isInteger(n) || n < 1 || n > 99999)) return notify('Goals are whole numbers from 1 to 99999', true);
      if (draft[k] !== '') next[k] = n;
    }
    const has = GOALS.some(([k]) => next[k]);
    pref.set('goals', has ? JSON.stringify(next) : '');
    setSaved(has ? next : null);
    notify(has ? `Goals for ${year} saved` : 'Goals cleared');
  };
  const wording = { done: 'Reached', ahead: 'Ahead of pace', 'on pace': 'On pace', behind: 'Behind pace' };
  return (
    <>
      {rows.length > 0 && (
        <ul className="goal-list list-none mt-0 mb-2.5 p-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-3">
          {rows.map((g) => (
            <li key={g.key} className={`panel goal flex flex-col gap-1.5 m-0 [&_progress]:w-full [&_progress]:h-2.5 [&_progress]:transition-none ${g.state.replace(' ', '-')} ${g.state === 'done' ? 'border-ok' : g.state === 'behind' ? '[&_small]:text-danger' : ''}`}>
              <div className="flex justify-between gap-2"><strong>{g.label}</strong><span>{g.value} of {g.target}</span></div>
              <progress value={g.value} max={g.target} aria-label={g.label} />
              <small className="muted">
                {wording[g.state]}{g.state !== 'done' && g.perWeek > 0 && ` · about ${g.perWeek} a week from now to make it`}
                {g.state !== 'done' && g.projected !== null && ` · at this rate ${g.projected} by the end of the year`}
              </small>
            </li>
          ))}
        </ul>
      )}
      <details className="panel [&_summary]:cursor-pointer [&_summary]:font-semibold [&_form]:flex [&_form]:flex-wrap [&_form]:gap-3 [&_form]:items-end [&_form]:mt-2.5 [&_label]:flex [&_label]:flex-col [&_label]:gap-1 [&_label]:text-[.85rem] [&_input]:w-[150px] max-[600px]:[&_input]:w-full max-[600px]:[&_label]:flex-[1_1_100%]" open={!rows.length}>
        <summary>{rows.length ? 'Change my goals' : `Set goals for ${year}`}</summary>
        <form onSubmit={save}>
          {GOALS.map(([k, label]) => (
            <label key={k}>{label}<input type="number" inputMode="numeric" min="1" max="99999" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} placeholder="No goal" /></label>
          ))}
          <button className="primary" type="submit">Save goals</button>
        </form>
        <p className="muted">Counted from what you track here this year: the last episode of a show, episodes counted, and shows you rank. Goals follow your account.</p>
      </details>
    </>
  );
}

export default function Profile({ ws, list, user, badge, notify, onDetails, dispatch, onShortcuts, onLogout, onSignIn, onGo, onDrill, onSync }) {
  const [mal, setMal] = useState(null);
  useEffect(() => {
    if (!user?.mal) return undefined;
    let live = true;
    accountFetch('/api/me?profile=1').then(async (res) => {
      const body = await res.json().catch(() => null);
      if (live) setMal(res.ok && body?.name ? body : { error: body?.error ?? 'MyAnimeList details are unavailable' });
    }, () => live && setMal({ error: 'You are offline' }));
    return () => { live = false; };
  }, [user]);

  // The AniList profile: public, so no login is needed to read it.
  const [ani, setAni] = useState(null);
  const aniOk = useAniLogin();
  useEffect(() => {
    if (!user?.ani) return undefined;
    let live = true;
    anilist('query($id:Int){User(id:$id){name createdAt avatar{large} statistics{anime{count episodesWatched minutesWatched meanScore}}}}', { id: user.ani.id }, true)
      .then((d) => live && setAni(d.User ?? null), () => {});
    return () => { live = false; };
  }, [user]);
  const aniSince = ani?.createdAt ? new Date(ani.createdAt * 1000).getFullYear() : null;
  const aniStats = ani?.statistics?.anime;

  const later = useMemo(() => Object.values(ws.watchlist).sort((a, b) => b.at - a.at), [ws.watchlist]);
  const saved = useMemo(() => later.filter((w) => !list.items[w.id]), [later, list.items]);
  const loaded = useCards(useMemo(() => [...Object.keys(list.items), ...saved.map((w) => w.id)], [list.items, saved]));
  const items = useMemo(() => enrich(Object.values(list.items), loaded.cards), [list.items, loaded.cards]);
  const savedItems = useMemo(() => enrich(saved.map((w) => ({ id: w.id, title: w.title, status: 'plan_to_watch', score: 0 })), loaded.cards), [saved, loaded.cards]);

  const o = useMemo(() => overview(items, savedItems), [items, savedItems]);
  const stats = useMemo(() => scoreStats(items), [items]);
  const crowd = useMemo(() => community(items), [items]);
  const active = useMemo(() => activityOf(list), [list]);
  const lvl = level(items.length);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const inTier = useMemo(() => new Set(list.tiers.flatMap((t) => t.items)), [list]);
  const best = (list.tiers[0]?.items ?? []).map((id) => byId.get(id)).filter(Boolean);
  const recent = useMemo(() => list.tiers.flatMap((t) => t.items.map((id) => byId.get(id))).filter((i) => i?.rankedAt).sort((a, b) => b.rankedAt - a.rankedAt).slice(0, 12), [list, byId]);
  const watching = useMemo(() => continueWatching(items), [items]);
  const stale = useMemo(() => staleWatching(items, list), [items, list]);
  const facts = useMemo(() => tasteFacts(items, crowd), [items, crowd]);
  const records = gameRecords((k) => pref.get(k));
  const dailyNow = useMemo(() => { try { return currentStreak(JSON.parse(pref.get('daily'))); } catch { return 0; } }, []);
  const champs = useMemo(() => { try { const c = JSON.parse(pref.get('champions')); return Array.isArray(c) ? c : []; } catch { return []; } }, []);
  const listed = useMemo(() => totalIn(readCollections(pref.get('collections'))), []);
  const all = useMemo(() => achievements({ items, ranked: inTier.size, later: later.length, records, active, listed }), [items, inTier, later.length, active, listed]);
  const earned = all.filter((a) => a.earned);
  const groups = [...new Set(all.map((a) => a.group))];
  const feed = useMemo(() => recentActivity(list), [list]);
  const weeks = useMemo(() => heatmap(active.days, Date.now(), 26), [active.days]);

  const unranked = items.filter((i) => !inTier.has(i.id)).length;
  const unscored = items.filter((i) => i.status === 'completed' && !i.score).length;
  const year = new Date().getFullYear();
  const goalsSet = !!parseGoals(pref.get('goals'), year);
  const phone = usePhone();
  const [reading, setReading] = useState(SECTIONS[0][0]);
  useEffect(() => {
    // The last section whose heading has reached the line of names is the one being read.
    let frame = 0;
    const look = () => {
      frame = 0;
      const at = SECTIONS.findLast(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 180);
      setReading((at ?? SECTIONS[0])[0]);
    };
    const onScroll = () => { frame ||= requestAnimationFrame(look); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  const todo = [
    !items.length && ['Your list is empty', 'Bring in the shows you have watched.', 'Open the editor', () => onGo('editor')],
    stale.length > 0 && [`${stale.length} not moved in 60 days`, `${stale[0].title}${stale.length > 1 ? ` and ${stale.length - 1} more` : ''} still say Watching.`, 'Review them', () => onDrill({ status: 'watching' })],
    unranked > 0 && [`${unranked} unranked`, 'A tournament sorts them quickly.', 'Play a tournament', () => onGo('play')],
    unscored > 0 && [`${unscored} finished without a score`, 'Scores make your recommendations better.', 'Score them', () => onDrill({ score: 'none', status: 'completed' })],
    later.length > 0 && [`${later.length} waiting to be watched`, `Next up: ${later[0].title}`, 'See the queue', () => onDrill({ status: 'plan_to_watch' })],
    !goalsSet && items.length > 0 && [`No goals for ${year}`, 'A target makes the year easier to track.', 'Set goals', () => go('p-goals')],
    ['Find something new', 'Swipe through picks made for you.', 'Start swiping', () => onGo('discover')],
  ].filter(Boolean).slice(0, 5);

  const share = () => navigator.clipboard.writeText(summaryText(user?.name ?? 'My anime', o, stats, 'Everything'))
    .then(() => notify('Summary copied. Paste it anywhere.'), () => notify('This browser would not let the site copy', true));
  const s = mal?.statistics;
  const since = mal?.joined ? new Date(mal.joined).getFullYear() : null;
  const tile = (label, value, note, open) => {
    const inner = <><span className="muted">{label}</span><strong>{value}</strong>{note && <small className="muted">{note}</small>}</>;
    return <li key={label} className="panel">{open ? <button onClick={open}>{inner}</button> : inner}</li>;
  };
  const rows = (dimension, take = 8) => breakdown(items, dimension, 'count').sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key))).slice(0, take)
    .map((r) => ({ key: String(r.key), label: dimension === 'decade' ? `${r.key}s` : String(r.key), value: r.count, text: `${r.count}${r.average ? ` · ${r.average.toFixed(1)}` : ''}`}));

  return (
    <div className={`profile flex flex-col gap-[22px] ${BAR_ROWS} [&_section_h2_.muted]:font-normal [&_section_h2_.muted]:text-[.85rem] [&_.tool-grid]:items-start [&_.tool-grid]:mt-0 [&_.tiles_li>button]:flex [&_.tiles_li>button]:flex-col [&_.tiles_li>button]:items-[inherit] [&_.tiles_li>button]:w-full [&_.tiles_li>button]:p-0 [&_.tiles_li>button]:border-0 [&_.tiles_li>button]:bg-transparent [&_.tiles_li>button]:[text-align:inherit] [&_.tiles_li>button]:gap-0.5`}>
      <header className="panel profile-head flex flex-wrap gap-[18px] items-center [&_.face]:size-24 [&_.face]:text-[2.4rem] [&>div:nth-of-type(1)]:mr-auto [&_p]:my-0.5 max-tab:grid max-tab:grid-cols-[64px_minmax(0,1fr)] max-tab:gap-3 max-tab:p-3.5 max-tab:mt-0 max-tab:[&_.face]:size-16 max-tab:[&_.face]:text-[1.6rem] max-tab:[&_h1]:text-[1.3rem] max-tab:[&_h1]:m-0 max-tab:[&_h1]:truncate max-tab:[&>.row]:col-span-full max-tab:[&>.row]:m-0 max-tab:[&>.row>*]:flex-auto max-tab:[&>.row>*]:text-center max-tab:[&>.row>*]:text-[.85rem]">
        <Face user={user} />
        <div>
          <h1>{user?.name ?? 'Guest'}</h1>
          <p><span className={MATCH}>{lvl.title}</span> <span className="muted">{badge}</span></p>
          {lvl.next && (
            <p className="flex flex-col gap-0.5 max-w-[280px] [&_progress]:w-full [&_progress]:h-2 [&_progress]:transition-none">
              <progress value={Math.round(lvl.progress * 100)} max="100" aria-label={`Progress to ${lvl.next}`} />
              <small className="muted">{lvl.remaining} more {lvl.remaining === 1 ? 'show' : 'shows'} to {lvl.next}</small>
            </p>
          )}
          {since && <p className="muted">On MyAnimeList since {since} ({Math.max(0, new Date().getFullYear() - since)} years){mal.location && ` · ${mal.location}`}</p>}
          {user?.ani && (
            <p className="muted flex items-center gap-2 [&_img]:size-6 [&_img]:rounded-full [&_img]:object-cover [&_img]:flex-none">
              {ani?.avatar?.large && <img src={ani.avatar.large} alt="" referrerPolicy="no-referrer" />}
              <span>
                AniList: {user.ani.name}{aniSince ? ` · since ${aniSince}` : ''}
                {aniStats && ` · ${aniStats.count} anime · ${(aniStats.minutesWatched / 1440).toFixed(1)} days · mean score ${aniStats.meanScore ? (aniStats.meanScore / 10).toFixed(1) : '–'}`}
              </span>
            </p>
          )}
        </div>
        <div className="row">
          {user?.mal && <a href={`https://myanimelist.net/profile/${encodeURIComponent(user.mal.name)}`} target="_blank" rel="noreferrer">MyAnimeList profile <Icon name="external" /></a>}
          {user?.ani && <a href={`https://anilist.co/user/${encodeURIComponent(user.ani.name)}`} target="_blank" rel="noreferrer">AniList profile <Icon name="external" /></a>}
          {user && !user.mal && <button className="primary" onClick={() => linkSite('mal')}>Link MyAnimeList</button>}
          {user && !user.ani && aniOk && <button className="primary bg-[#02a9ff] text-white border-transparent" onClick={() => linkSite('ani')}>Link AniList</button>}
          {onSync && <button onClick={onSync}><Icon name="refresh" /> Sync now</button>}
          <button disabled={!items.length} onClick={share}><Icon name="copy" /> Copy my summary</button>
          {!phone && <button onClick={onShortcuts}>Keyboard shortcuts</button>}
          {user ? <button onClick={onLogout}>Log out</button> : <button className="primary" onClick={onSignIn}>Log in</button>}
        </div>
      </header>

      {/* This line stays under the menu while scrolling and follows the section being read. */}
      <div className="-my-1 tab:sticky tab:top-[76px] tab:z-2 tab:justify-self-start tab:w-fit tab:max-w-full tab:-ml-2 tab:p-1.5 tab:rounded-3xl tab:bg-glass tab:backdrop-blur-[18px] max-tab:pointer-coarse:sticky max-tab:pointer-coarse:top-[calc(env(safe-area-inset-top)+50px)] max-tab:pointer-coarse:z-2 max-tab:pointer-coarse:-mx-(--edge) max-tab:pointer-coarse:px-(--edge) max-tab:pointer-coarse:-my-3 max-tab:pointer-coarse:py-2 max-tab:pointer-coarse:bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] max-tab:pointer-coarse:backdrop-blur-[18px]">
        <TabRow label="Jump to a section" value={reading} className="flex flex-wrap gap-2 tab:gap-1 max-tab:pb-1 max-tab:pointer-coarse:pb-0">
          {SECTIONS.map(([id, label]) => <button key={id} aria-current={reading === id ? 'true' : undefined} className="chip whitespace-nowrap flex-none rounded-full px-3.5 py-[5px] text-[.85rem] tab:aria-[current=true]:bg-brand tab:aria-[current=true]:text-on-brand max-tab:pointer-coarse:aria-[current=true]:bg-brand max-tab:pointer-coarse:aria-[current=true]:text-on-brand" onClick={() => go(id)}>{label}</button>)}
        </TabRow>
      </div>

      <Section id="p-overview" title="At a glance">
        <ul className="tiles p-tiles [&_li]:px-4 [&_li]:py-3.5 [&_li]:gap-0.5 [&_small]:text-[.78rem] [&_small]:leading-[1.3] max-[600px]:grid-cols-2">
          {tile('Watch time', o.minutes ? duration(o.minutes) : '–', `${o.episodes} episodes${o.timeOf > o.timeKnown ? ` · ${o.timeKnown} of ${o.timeOf} shows with a known length` : ''}`, () => onGo('stats'))}
          {tile('Shows', o.shows, `${o.completed} completed · ${o.watching} watching${o.planned ? ` · ${o.planned} planned` : ''}`, () => onDrill({}))}
          {tile('Ranked', `${inTier.size} (${percent(inTier.size, items.length)})`, `${unranked} unranked`, () => onDrill({ ranked: 'yes' }))}
          {tile('Mean score', fixed(stats.average), stats.count ? `${stats.count} scored · median ${fixed(stats.median, stats.median % 1 ? 1 : 0)}` : 'no scores yet')}
          {tile('Day streak', active.current, `longest ${active.longest} · ${active.activeDays} active days`, () => go('p-activity'))}
          {tile('Still to watch', o.backlog.minutes ? duration(o.backlog.minutes) : '–', `${o.backlog.shows} shows`, () => onDrill({ status: 'plan_to_watch' }))}
        </ul>
        {loaded.total > 0 && loaded.done < loaded.total && <p className="muted" role="status">Loading details: {loaded.done} of {loaded.total}. Watch time and taste fill in as they arrive.</p>}
        <h3>What next</h3>
        <ul className="list-none m-0 p-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3 [&_li]:flex [&_li]:flex-col [&_li]:gap-1.5 [&_li]:m-0 [&_button]:mt-auto [&_button]:self-start" aria-label="What next">
          {todo.map(([head, about, action, run]) => (
            <li key={head} className="panel"><strong>{head}</strong><span className="muted">{about}</span><button onClick={run}>{action}</button></li>
          ))}
        </ul>
      </Section>

      <Section id="p-watching" title="Watching now" note={watching.length ? `${watching.length} in progress` : undefined}>
        {watching.length ? (
          <ul className={`${STRIP} grid-flow-row grid-cols-[repeat(auto-fill,minmax(100px,1fr))] overflow-visible pointer-coarse:grid-flow-col pointer-coarse:auto-cols-[112px] pointer-coarse:grid-cols-none pointer-coarse:overflow-x-auto`}>
            {watching.map(({ item, progress, episodes, share: part }) => (
              <li key={item.id}>
                <button onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`} title={item.title}><Cover item={item} /></button>
                {part !== null && <progress value={progress} max={episodes} aria-label={`${item.title}: episode ${progress} of ${episodes}`} />}
                <small>{episodes ? `Ep ${progress} of ${episodes}` : `Ep ${progress}`}</small>
              </li>
            ))}
          </ul>
        ) : <p className="panel muted">Nothing is marked as Watching.</p>}
        {later.length > 0 && <><h3>Up next <span className="muted">from Plan to Watch</span></h3><Posters items={later.slice(0, 12)} onDetails={onDetails} /></>}
      </Section>

      <Section id="p-recs" title="Recommended by AniList users" note="From the shows you scored highest">
        <AniRecs items={items} have={new Set([...Object.keys(list.items), ...Object.keys(ws.watchlist)])} onDetails={onDetails} />
      </Section>

      <Section id="p-taste" title="Your taste" note="from your list and what is known about each show">
        {facts.length > 0 ? (
          <ul className="facts list-none mt-0 mb-3 p-0 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3 [&_li]:m-0 [&_li]:px-3.5 [&_li]:py-3 [&_li]:flex [&_li]:flex-col [&_li]:gap-0.5 [&_li>button]:flex [&_li>button]:flex-col [&_li>button]:gap-0.5 [&_li>button]:w-full [&_li>button]:p-0 [&_li>button]:border-0 [&_li>button]:bg-transparent [&_li>button]:text-left [&_strong]:text-[1.15rem] [&_strong]:font-['Bricolage_Grotesque',sans-serif] [&_small]:text-[.78rem]">
            {facts.map((f) => (
              <li key={f.key} className="panel">
                {f.filter ? <button onClick={() => onDrill(f.filter)}><span className="muted">{f.label}</span><strong>{f.value}</strong><small className="muted">{f.detail}</small></button>
                  : <><span className="muted">{f.label}</span><strong>{f.value}</strong><small className="muted">{f.detail}</small></>}
              </li>
            ))}
          </ul>
        ) : <p className="panel muted">Taste appears once your shows have genres, years and scores. They load in the background.</p>}
        <div className="tool-grid">
          {rows('genre').length > 0 && <section className="panel"><h3>Favourite genres</h3><Bars label="Favourite genres" rows={rows('genre')} onPick={(genre) => onDrill({ genre })} /></section>}
          {rows('studio').length > 0 && <section className="panel"><h3>Favourite studios</h3><Bars label="Favourite studios" rows={rows('studio')} onPick={(studio) => onDrill({ studio })} /></section>}
          {rows('decade').length > 0 && <section className="panel"><h3>Eras</h3><Bars label="Eras" rows={rows('decade', 6)} onPick={(decade) => onDrill({ decade })} /></section>}
          {stats.count > 0 && <section className="panel"><h3>How you score</h3><Bars label="Scores" rows={[...Array(10)].map((_, i) => 10 - i).map((n) => ({ key: String(n), label: String(n), value: items.filter((i) => i.score === n).length, text: items.filter((i) => i.score === n).length }))} onPick={(n) => onDrill({ score: `=${n}` })} /></section>}
        </div>
        {best.length > 0 && <><h3>Hall of fame <span className="muted">your top tier</span></h3><Posters items={best.slice(0, 24)} onDetails={onDetails} /></>}
        {recent.length > 0 && <><h3>Recently ranked</h3><Posters items={recent} onDetails={onDetails} /></>}
        <p><button className="link" onClick={() => onGo('stats')}>All the numbers are in Statistics <Icon name="right" /></button></p>
      </Section>

      <Section id="p-goals" title={`Goals for ${year}`}>
        <Goals list={list} notify={notify} />
      </Section>

      {user && (
        <Section id="p-mal" title="On MyAnimeList">
          {!mal && <p role="status" className="muted">Loading your MyAnimeList details…</p>}
          {mal?.error && <p className="warning">{mal.error}</p>}
          {s && (
            <>
              <ul className="tiles p-tiles [&_li]:px-4 [&_li]:py-3.5 [&_li]:gap-0.5 [&_small]:text-[.78rem] [&_small]:leading-[1.3] max-[600px]:grid-cols-2">
                {tile('Days watched', s.days)}{tile('Episodes', s.episodes, s.episodes !== o.episodes ? `${o.episodes} counted here` : undefined)}
                {tile('Mean score', s.meanScore || '–', stats.average ? `${fixed(stats.average)} here` : undefined)}
                {tile('Shows', s.items, `${items.length} here`)}{tile('Rewatched', s.rewatched)}
              </ul>
              <div className="panel">
                <Bars label="Status on MyAnimeList" rows={Object.entries(STATUS_LABELS).map(([key, label]) => ({ key, label, value: s.statuses[key] ?? 0, text: s.statuses[key] ?? 0, color: `var(--st-${key})` }))} max={Math.max(1, ...Object.values(s.statuses).map((n) => n ?? 0))} />
              </div>
              {s.items !== items.length && <p className="muted">MyAnimeList has {s.items} shows and this list has {items.length}. “Sync now” brings them level.</p>}
            </>
          )}
        </Section>
      )}

      <Section id="p-achievements" title="Achievements" note={`${earned.length} of ${all.length}`}>
        {nextUp(all).length > 0 && (
          <>
            <h3>Closest to earning</h3>
            <ul className={BADGES}>
              {nextUp(all).map((a) => (
                <li key={a.name} className="panel">
                  <strong><Icon name="starOutline" /> {a.name}</strong><span className="muted">{a.how}</span>
                  <progress value={Math.min(a.have, a.need)} max={a.need} aria-label={a.name} /><small>{Math.min(a.have, a.need)} / {a.need}</small>
                </li>
              ))}
            </ul>
          </>
        )}
        {groups.map((g) => (
          <div key={g}>
            <h3>{g} <span className="muted">{all.filter((a) => a.group === g && a.earned).length} of {all.filter((a) => a.group === g).length}</span></h3>
            <ul className={BADGES}>
              {all.filter((a) => a.group === g).map((a) => (
                <li key={a.name} className={`panel ${a.earned ? 'border-accent' : 'opacity-70'}`}>
                  <strong><Icon name={a.earned ? 'star' : 'starOutline'} /> {a.name}</strong>
                  <span className="muted">{a.how}</span>
                  <progress value={Math.min(a.have, a.need)} max={a.need} aria-label={`${a.name} progress`} />
                  <small>{Math.min(a.have, a.need)} / {a.need}</small>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <Section id="p-records" title="Play records">
        {records.daily + records.champions + records.blind + records.higherLower + records.episodes + records.guess > 0 ? (
          <ul className="tiles p-tiles [&_li]:px-4 [&_li]:py-3.5 [&_li]:gap-0.5 [&_small]:text-[.78rem] [&_small]:leading-[1.3] max-[600px]:grid-cols-2">
            {records.champions > 0 && tile('Tournaments won', records.champions)}
            {dailyNow > 0 && tile('Daily pick streak', `${dailyNow} ${dailyNow === 1 ? 'day' : 'days'}`, 'going now')}
            {records.daily > 0 && tile('Best daily streak', `${records.daily} days`)}
            {records.blind > 0 && tile('Best blind match', `${records.blind}%`, 'with your tiers')}
            {records.higherLower > 0 && tile('Higher or lower', records.higherLower, 'best streak')}
            {records.episodes > 0 && tile('Episode quiz', records.episodes, 'best score')}
            {records.guess > 0 && tile('Guess the show', records.guess, 'best points')}
          </ul>
        ) : <p className="panel muted">Play a game and your records will be kept here. <button className="link" onClick={() => onGo('play')}>Open Play</button></p>}
        {champs.length > 0 && (
          <>
            <h3>Hall of champions</h3>
            <ol className={`plain panel ${HALL}`}>
              {champs.slice(0, 6).map((c) => (
                <li key={c.at}>
                  <span className={MINI}><Cover item={c} /></span>
                  <span><strong>{c.title}</strong><span className="muted">{[`${c.size} titles`, c.theme, new Date(c.at).toLocaleDateString()].filter(Boolean).join(' · ')}</span></span>
                </li>
              ))}
            </ol>
          </>
        )}
      </Section>

      <Section id="p-activity" title="Recent activity">
        {active.dated > 0 && <div className="panel"><Heatmap weeks={weeks} /></div>}
        {feed.length > 0 ? (
          <ul className="feed panel list-none px-4 py-1.5 [&_li]:grid [&_li]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] [&_li]:gap-3 [&_li]:items-baseline [&_li]:py-[7px] [&_li]:border-b [&_li]:border-line [&_li]:m-0 [&_li]:text-[.9rem] [&_li:last-child]:border-b-0 [&_li>:first-child]:text-left [&_li>:first-child]:truncate [&_time]:text-[.8rem] [&_time]:whitespace-nowrap max-[600px]:[&_li]:grid-cols-[minmax(0,1fr)_auto] max-[600px]:[&_li>:nth-child(2)]:row-start-2 max-[600px]:[&_li>:nth-child(2)]:col-span-full max-[600px]:[&_li>:nth-child(2)]:text-[.8rem]">
            {feed.map((e, n) => (
              <li key={`${e.id}${e.t}${n}`}>
                <button className="link" onClick={() => onDetails(e.id)}>{e.title}</button>
                <span className="muted">{e.text}</span>
                <time className="muted" dateTime={new Date(e.t).toISOString()}>{ago(e.t)}</time>
              </li>
            ))}
          </ul>
        ) : <p className="panel muted">Nothing recorded yet. Ranking shows, counting episodes and adding anime all show up here.</p>}
      </Section>

      <Section id="p-compare" title="Compare with a friend">
        <Compare items={items} saved={new Set(Object.keys(ws.watchlist))} onDetails={onDetails} />
      </Section>

      <Section id="p-account" title="Account and data">
        {user && <div className="panel"><h3>Logins</h3><Logins user={user} notify={notify} /></div>}
        <YourData ws={ws} user={user} dispatch={dispatch} notify={notify} />
      </Section>
    </div>
  );
}
