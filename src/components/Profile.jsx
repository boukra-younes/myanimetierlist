import { useEffect, useMemo, useState } from 'react';
import { MATCH } from '../lib/ui.js';
import { animeType, favourites as favouritesOf } from '../lib/animeType.js';
import { readCollections, totalIn } from '../lib/collections.js';
import { pref } from '../lib/storage.js';
import { accountFetch } from '../lib/session.js';
import { useCards } from '../lib/useCards.js';
import { GOALS, achievements, gameRecords, goalProgress, level, nextUp, parseGoals, staleWatching } from '../lib/profile.js';
import { activity as activityOf, duration, enrich, overview, scoreStats } from '../lib/watchStats.js';
import AnimeType from './AnimeType.jsx';
import { Face } from './Avatar.jsx';
import Compare from './Compare.jsx';
import Favourites from './Favourites.jsx';
import Icon from './Icon.jsx';
import { linkSite, useAniLogin } from './Logins.jsx';
import { anilist } from '../lib/anilist.js';

const BADGES = 'list-none m-0 p-0 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3 [&_li]:flex [&_li]:flex-col [&_li]:gap-1 [&_li]:m-0 [&_progress]:w-full [&_progress]:transition-none';

function Section({ id, title, note, children }) {
  return (
    <section id={id} className="p-section [&_h3]:text-[1rem] [&_h3]:mt-4 [&_h3]:mb-2" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title} {note && <span className="muted font-normal text-[.85rem] max-tab:hidden">{note}</span>}</h2>
      {children}
    </section>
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
      <details className="panel [&_summary]:cursor-pointer [&_summary]:font-semibold [&_form]:flex [&_form]:flex-wrap [&_form]:gap-3 [&_form]:items-end [&_form]:mt-2.5 [&_label]:flex [&_label]:flex-col [&_label]:gap-1 [&_label]:text-[.85rem] [&_input]:w-[150px] max-[600px]:[&_input]:w-full max-[600px]:[&_label]:flex-[1_1_100%]">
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

/** Achievements: the next ones within reach and what is earned; the rest on request. */
function Achievements({ all }) {
  const [open, setOpen] = useState(false);
  const earned = all.filter((a) => a.earned);
  const groups = [...new Set(all.map((a) => a.group))];
  const card = (a) => (
    <li key={a.name} className={`panel ${a.earned ? 'border-accent' : ''}`}>
      <strong><Icon name={a.earned ? 'star' : 'starOutline'} /> {a.name}</strong><span className="muted">{a.how}</span>
      <progress value={Math.min(a.have, a.need)} max={a.need} aria-label={`${a.name} progress`} /><small>{Math.min(a.have, a.need)} / {a.need}</small>
    </li>
  );
  return (
    <>
      {!open && earned.length > 0 && (
        <ul className="list-none m-0 p-0 flex flex-wrap gap-2 [&_li]:m-0" aria-label="Earned">
          {earned.map((a) => <li key={a.name} title={a.how} className="inline-flex items-center gap-1.5 rounded-full border border-accent px-3 py-1 text-[.85rem] font-semibold [&_svg]:text-accent"><Icon name="star" /> {a.name}</li>)}
        </ul>
      )}
      {!open && nextUp(all).length > 0 && <><h3>Closest to earning</h3><ul className={BADGES}>{nextUp(all).map(card)}</ul></>}
      {open && groups.map((g) => (
        <div key={g}>
          <h3>{g} <span className="muted font-normal text-[.82rem]">{all.filter((a) => a.group === g && a.earned).length} of {all.filter((a) => a.group === g).length}</span></h3>
          <ul className={BADGES}>{all.filter((a) => a.group === g).map(card)}</ul>
        </div>
      ))}
      <p className="mb-0"><button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${all.length}`}</button></p>
    </>
  );
}

const LINKS = 'inline-flex items-center gap-1.5 text-[.85rem]';

/** Who you are here: your level, your anime type, your top five, goals, achievements and a friend to compare with. */
export default function Profile({ ws, list, user, badge, notify, onDetails, onLogout, onSignIn, onGo, onDrill, onSync }) {
  const [mal, setMal] = useState(null);
  useEffect(() => {
    if (!user?.mal) return undefined;
    let live = true;
    accountFetch('/api/me?profile=1').then(async (res) => {
      const body = await res.json().catch(() => null);
      if (live && res.ok && body?.name) setMal(body);
    }, () => {});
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
  const since = mal?.joined ? new Date(mal.joined).getFullYear() : null;

  const loaded = useCards(useMemo(() => Object.keys(list.items), [list.items]));
  const items = useMemo(() => enrich(Object.values(list.items), loaded.cards), [list.items, loaded.cards]);
  const loading = loaded.total > 0 && loaded.done < loaded.total;
  const o = useMemo(() => overview(items), [items]);
  const stats = useMemo(() => scoreStats(items), [items]);
  const active = useMemo(() => activityOf(list), [list]);
  const type = useMemo(() => animeType(items), [items]);
  const [picked, setPicked] = useState(() => pref.get('favourites'));
  const top = useMemo(() => favouritesOf(list, picked), [list, picked]);
  const pickTop = (ids) => { const v = ids.length ? JSON.stringify(ids) : ''; pref.set('favourites', v); setPicked(v); notify(ids.length ? 'Your top five is saved' : 'Your top five follows your tiers again'); };

  const lvl = level(items.length);
  const inTier = useMemo(() => new Set(list.tiers.flatMap((t) => t.items)), [list]);
  const later = Object.keys(ws.watchlist).length;
  const listed = useMemo(() => totalIn(readCollections(pref.get('collections'))), []);
  const all = useMemo(() => achievements({ items, ranked: inTier.size, later, records: gameRecords((k) => pref.get(k)), active, listed }), [items, inTier, later, active, listed]);
  const year = new Date().getFullYear();

  // Loose ends, each one tap from where it is dealt with.
  const stale = useMemo(() => staleWatching(items, list), [items, list]);
  const unranked = items.filter((i) => !inTier.has(i.id)).length;
  const unscored = items.filter((i) => i.status === 'completed' && !i.score).length;
  const todo = [
    unranked > 0 && [`${unranked} unranked`, () => onDrill({ ranked: 'no' })],
    unscored > 0 && [`${unscored} finished without a score`, () => onDrill({ score: 'none', status: 'completed' })],
    stale.length > 0 && [`${stale.length} not moved in 60 days`, () => onDrill({ status: 'watching' })],
  ].filter(Boolean);
  const number = (label, value, run) => (
    <li key={label}><button onClick={run}><strong>{value}</strong><span>{label}</span></button></li>
  );

  return (
    <div className="profile flex flex-col gap-[26px]">
      <header className="panel profile-head relative isolate overflow-hidden p-6 max-tab:p-4 max-tab:mt-0">
        {/* The covers of the top five, out of focus, are the banner. */}
        <div className="absolute inset-x-0 top-0 h-[190px] max-tab:h-[130px] -z-2 flex overflow-hidden [&_img]:flex-1 [&_img]:min-w-0 [&_img]:object-cover [&_img]:h-full [&_img]:scale-125 [&_img]:blur-[14px] [&_img]:saturate-150 opacity-70" aria-hidden="true">
          {top.shows.filter((s) => s.img).map((s) => <img key={s.id} src={s.img} alt="" decoding="async" />)}
        </div>
        <span className="absolute inset-x-0 top-0 h-[190px] max-tab:h-[130px] -z-1 bg-[linear-gradient(to_bottom,color-mix(in_srgb,var(--surface)_20%,transparent),var(--surface))]" />
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end max-[370px]:items-center gap-x-5 max-tab:gap-x-3.5 pt-14 max-tab:pt-8 [&_.face]:size-28 [&_.face]:text-[2.6rem] [&_.face]:outline-4 [&_.face]:outline-surface max-tab:[&_.face]:size-19 max-tab:[&_.face]:text-[1.8rem]">
          <Face user={user} />
          <div className="min-w-0">
            <h1 className="m-0 truncate max-tab:text-[1.45rem]">{user?.name ?? 'Guest'}</h1>
            <p className="my-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">{!type.need && <strong className="text-accent">{type.name}</strong>}<span className={MATCH}>{lvl.title}</span> <span className="muted text-[.85rem]">{badge}</span></p>
          </div>
        </div>
        {items.length > 0 && (
          <ul className="list-none mt-4 mb-0 p-0 grid grid-cols-4 gap-2 [&_li]:m-0 [&_button]:grid [&_button]:w-full [&_button]:gap-0.5 [&_button]:px-2 [&_button]:py-2.5 [&_button]:rounded-2xl [&_button]:border-0 [&_button]:bg-raised [&_button]:text-center [&_strong]:font-display [&_strong]:text-[1.3rem] [&_strong]:leading-tight max-tab:[&_button]:px-0.5 max-tab:[&_strong]:text-[1rem] [&_span]:text-muted [&_span]:text-[.78rem] max-tab:[&_span]:text-[.68rem] [&_:is(strong,span)]:whitespace-nowrap" aria-label="In numbers">
            {number('Shows', items.length, () => onDrill({}))}
            {number('Watched', o.minutes ? duration(o.minutes) : '–', () => onGo('stats'))}
            {number('Mean score', stats.average ? stats.average.toFixed(1) : '–', () => onGo('stats'))}
            {number('Day streak', active.current, () => onGo('stats'))}
          </ul>
        )}
        {lvl.next && items.length > 0 && (
          <p className="mt-3.5 mb-0 flex items-center gap-3 [&_progress]:flex-1 [&_progress]:min-w-0 [&_progress]:h-2 [&_progress]:transition-none">
            <progress value={Math.round(lvl.progress * 100)} max="100" aria-label={`Progress to ${lvl.next}`} />
            <small className="muted">{lvl.remaining} more {lvl.remaining === 1 ? 'show' : 'shows'} to {lvl.next}</small>
          </p>
        )}
        <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2.5">
          {user?.mal && <a className={LINKS} href={`https://myanimelist.net/profile/${encodeURIComponent(user.mal.name)}`} target="_blank" rel="noreferrer">MyAnimeList{since ? ` · since ${since}` : ''} <Icon name="external" /></a>}
          {user?.ani && (
            <span className={LINKS}>
              {ani?.avatar?.large && <img className="size-6 rounded-full object-cover flex-none" src={ani.avatar.large} alt="" referrerPolicy="no-referrer" />}
              <span>
                <a href={`https://anilist.co/user/${encodeURIComponent(user.ani.name)}`} target="_blank" rel="noreferrer">AniList: {user.ani.name}</a>
                <span className="muted">{aniSince ? ` · since ${aniSince}` : ''}{aniStats && ` · ${aniStats.count} anime · ${(aniStats.minutesWatched / 1440).toFixed(1)} days · mean score ${aniStats.meanScore ? (aniStats.meanScore / 10).toFixed(1) : '–'}`}</span>
              </span>
            </span>
          )}
          <span className="flex flex-wrap gap-2 ml-auto max-tab:ml-0">
            {user && !user.mal && <button className="primary" onClick={() => linkSite('mal')}>Link MyAnimeList</button>}
            {user && !user.ani && aniOk && <button className="primary bg-[#02a9ff] text-white border-transparent" onClick={() => linkSite('ani')}>Link AniList</button>}
            {onSync && <button onClick={onSync}><Icon name="refresh" /> Sync now</button>}
            {user ? <button onClick={onLogout}>Log out</button> : <button className="primary" onClick={onSignIn}>Log in</button>}
          </span>
        </div>
      </header>

      {!items.length ? (
        <section className="panel grid gap-2 justify-items-start [&_p]:m-0">
          <strong>Your list is empty</strong>
          <p className="muted">Bring in the shows you have watched, and your anime type, top five and achievements appear here.</p>
          <button className="primary" onClick={() => onGo('editor')}>Open the editor</button>
        </section>
      ) : (
        <>
          <Section id="p-type" title="Your anime type" note="from what you watch, against what is usual">
            {loading && type.need ? <p className="panel muted" role="status">Reading your shows: {loaded.done} of {loaded.total}…</p>
              : <AnimeType type={type} name={user?.name} favourites={top.shows} notify={notify} onDetails={onDetails} />}
          </Section>

          {todo.length > 0 && (
            <section aria-label="Loose ends" className="flex flex-wrap items-center gap-2 -my-1">
              <span className="muted text-[.85rem]">Loose ends</span>
              {todo.map(([text, run]) => <button key={text} className="rounded-full text-[.85rem] inline-flex items-center gap-1.5" onClick={run}>{text} <Icon name="right" /></button>)}
            </section>
          )}
        </>
      )}

      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] max-tab:grid-cols-1 gap-x-8 gap-y-[26px] items-start">
        {items.length > 0 && (
          <Section id="p-top" title="Top five">
            <Favourites list={list} value={top} onChange={pickTop} onDetails={onDetails} />
          </Section>
        )}
        <Section id="p-goals" title={`Goals for ${year}`}>
          <Goals list={list} notify={notify} />
        </Section>
      </div>

      <Section id="p-achievements" title={`Achievements (${all.filter((a) => a.earned).length} of ${all.length})`}>
        <Achievements all={all} />
      </Section>

      <Section id="p-compare" title="Compare with a friend">
        <Compare items={items} saved={new Set(Object.keys(ws.watchlist))} onDetails={onDetails} />
      </Section>
    </div>
  );
}
