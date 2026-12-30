import { useEffect, useMemo, useState } from 'react';
import { BAR_ROWS, ICON_BUTTON, PAGE_TITLE } from '../lib/ui.js';
import { STATUS_LABELS } from '../../shared/schema.js';
import { useCards } from '../lib/useCards.js';
import { MIN_RANKED, MIN_TIERS, collection, insights } from '../lib/stats.js';
import {
  COMMUNITY_MIN, METRICS, SCOPES, activity, breakdown, community, dropRates, duration, enrich, genrePairs, heatmap, inScope, overview,
  queue, rankings, scoreStats, summaryText, tierStats, timeByStatus, yearSeries,
} from '../lib/watchStats.js';
import { Bars, Columns, Donut, FoldedBars, Heatmap, Histogram, Scatter, Stacked, percent } from './charts.jsx';
import Icon from './Icon.jsx';
import TabRow from './TabRow.jsx';
import { usePhone } from '../lib/usePhone.js';
import { Cover } from './AnimeCard.jsx';
import { KEYS, SORTS, dated, episodeCounts, headline, rankRows } from '../lib/aniStats.js';
import { loadCredits } from '../lib/credits.js';
import { recentActivity, tasteFacts } from '../lib/profile.js';
import { accountFetch } from '../lib/session.js';
import { reviewYears, yearReview } from '../lib/yearReview.js';
import { THEMES, makeYearImage } from '../lib/tierImage.js';
import { saveFile } from '../lib/saveFile.js';
import { pref } from '../lib/storage.js';
import { useKept } from '../lib/useKept.js';
const COVERS = 'rank-covers list-none p-0 m-0 grid gap-1 [&_li]:relative [&_li]:min-w-0 [&_li]:pt-[150%] [&_button]:absolute [&_button]:inset-0 [&_button]:block [&_button]:w-full [&_button]:h-full [&_button]:p-0 [&_button]:border-0 [&_button]:[background:none] [&_button]:overflow-hidden [&_button]:rounded-md [&_img]:w-full [&_img]:h-full [&_img]:object-cover [&_img]:block [&_.nocover]:w-full [&_.nocover]:h-full [&_.nocover]:block [&_.nocover]:text-[.55rem] [&_.nocover]:overflow-hidden [&_.nocover]:[background:var(--raised)] [&_.nocover]:p-0.5';

const TABS = [['overview', 'Overview'], ['genres', 'Genres'], ['tags', 'Tags'], ['studios', 'Studios'], ['people', 'Staff'], ['voices', 'Voice actors'], ['taste', 'Taste'], ['time', 'Time'], ['activity', 'Activity'], ['year', 'Year in review']];
const RANKINGS = {
  genres: { key: 'genre', one: 'genre', about: 'Every genre on your list, AniList style: how many shows, your mean score and the time you spent.', filter: 'genre' },
  tags: { key: 'tag', one: 'tag', about: 'AniList tags that describe a show well (rank 40% or more), spoilers left out.', credits: true },
  studios: { key: 'studio', one: 'studio', about: 'The main animation studio of each show.', credits: true, filter: 'studio' },
  people: { key: 'staff', one: 'person', about: 'Directors, writers, composers and designers: the main staff AniList lists for each show.', credits: true },
  voices: { key: 'voice', one: 'voice actor', about: 'Japanese voice actors of the main characters, with the character they voice most often on your list.', credits: true },
};
const DIMENSIONS = [['genre', 'Genres', 'genre'], ['studio', 'Studios', 'studio'], ['format', 'Formats', 'format'], ['decade', 'Decades', 'decade']];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fixed = (v, digits = 1) => (v === null || v === undefined ? '—' : v.toFixed(digits));

function Panel({ title, about, children, wide }) {
  return <section className={`panel stat${wide ? ' wide' : ''}`}><h2>{title}</h2>{about && <p className="muted">{about}</p>}{children}</section>;
}

function Tile({ label, value, note }) {
  return <li className="panel"><span className="muted">{label}</span><strong>{value}</strong>{note && <small className="muted">{note}</small>}</li>;
}

function Segmented({ label, options, value, onChange, className = '' }) {
  return (
    <span className={`segmented ${className}`} role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>)}
    </span>
  );
}

/** Rows of shows that open their details; `note` says what to show next to each. */
function ShowList({ rows, note, onDetails, empty }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <ol className="list-none p-0 mt-1.5 mb-0 [counter-reset:rank] [&_li]:flex [&_li]:justify-between [&_li]:gap-3 [&_li]:items-baseline [&_li]:py-[5px] [&_li]:border-b [&_li]:border-line [&_li]:text-[.9rem] [&_li]:[counter-increment:rank] [&_li:last-child]:border-b-0 [&_li>:first-child]:min-w-0 [&_li>:first-child]:truncate [&_li>:first-child]:before:content-[counter(rank)_'._'] [&_li>:first-child]:before:text-muted [&_li>:first-child]:before:tabular-nums [&_.muted]:whitespace-nowrap [&_.muted]:text-[.8rem]">
      {rows.map((r) => (
        <li key={r.item.id}>
          <button className="link" onClick={() => onDetails?.(r.item.id)} aria-label={`Details of ${r.item.title}`}>{r.item.title}</button>
          <span className="muted">{note(r)}</span>
        </li>
      ))}
    </ol>
  );
}

function Explorer({ items, drill }) {
  const [dimension, setDimension] = useState('genre');
  const [metric, setMetric] = useState('count');
  const rows = useMemo(() => breakdown(items, dimension, metric), [items, dimension, metric]);
  const filter = DIMENSIONS.find((d) => d[0] === dimension)[2];
  const text = (r) => (metric === 'score' ? `${fixed(r.average)} (${r.scored})` : metric === 'time' ? duration(r.minutes) : r.count);
  const label = (r) => (dimension === 'decade' ? `${r.key}s` : String(r.key));
  const hint = metric === 'score' ? 'Average of your scores; a value needs at least 3 scored shows (the number in brackets).'
    : metric === 'time' ? 'Time spent watching, from the episodes watched and the length of each.' : 'How many shows.';
  return (
    <Panel title="Breakdown" about={hint} wide>
      <div className="flex flex-wrap gap-2.5 mt-1.5 mb-2.5">
        <Segmented label="Group by" options={DIMENSIONS.map(([k, t]) => [k, t])} value={dimension} onChange={setDimension} />
        <Segmented label="Measure" options={METRICS} value={metric} onChange={setMetric} />
      </div>
      {rows.length ? (
        <FoldedBars key={`${dimension}${metric}`} shown={12} label={`${DIMENSIONS.find((d) => d[0] === dimension)[1]} by ${METRICS.find((m) => m[0] === metric)[1].toLowerCase()}`}
          rows={rows.map((r) => ({ key: String(r.key), label: label(r), value: r.value, text: text(r) }))}
          max={metric === 'score' ? 10 : undefined} onPick={(key) => drill({ [filter]: key })} />
      ) : <p className="muted">{metric === 'time' ? 'Needs the episode length of your shows, which is still loading or unknown.' : 'Nothing to show yet. Details fill in as shows are looked up.'}</p>}
    </Panel>
  );
}

/** Plain facts about taste, each opening the shows behind it. */
function TasteFacts({ items, crowd, drill }) {
  const facts = useMemo(() => tasteFacts(items, crowd), [items, crowd]);
  return facts.length > 0 ? (
          <ul className="facts list-none my-3 p-0 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3 [&_li]:m-0 [&_li]:px-3.5 [&_li]:py-3 [&_li]:flex [&_li]:flex-col [&_li]:gap-0.5 [&_li>button]:flex [&_li>button]:flex-col [&_li>button]:gap-0.5 [&_li>button]:w-full [&_li>button]:p-0 [&_li>button]:border-0 [&_li>button]:bg-transparent [&_li>button]:text-left [&_strong]:text-[1.15rem] [&_strong]:font-['Bricolage_Grotesque',sans-serif] [&_small]:text-[.78rem]">
            {facts.map((f) => (
              <li key={f.key} className="panel">
                {f.filter ? <button onClick={() => drill(f.filter)}><span className="muted">{f.label}</span><strong>{f.value}</strong><small className="muted">{f.detail}</small></button>
                  : <><span className="muted">{f.label}</span><strong>{f.value}</strong><small className="muted">{f.detail}</small></>}
              </li>
            ))}
          </ul>
        ) : null;
}

/** What MyAnimeList itself counts, next to the numbers of this list. */
function OnMal({ o, stats, shows }) {
  const [mal, setMal] = useState(null);
  useEffect(() => {
    let live = true;
    accountFetch('/api/me?profile=1').then(async (res) => {
      const body = await res.json().catch(() => null);
      if (live) setMal(res.ok && body?.name ? body : { error: body?.error ?? 'MyAnimeList details are unavailable' });
    }, () => live && setMal({ error: 'You are offline' }));
    return () => { live = false; };
  }, []);
  const s = mal?.statistics;
  return (
    <section className="panel stat wide" aria-label="On MyAnimeList">
      <h2>On MyAnimeList</h2>
      {!mal && <p role="status" className="muted">Loading your MyAnimeList details…</p>}
      {mal?.error && <p className="muted">{mal.error}</p>}
      {s && (
        <>
          <ul className="tiles max-[600px]:grid-cols-2">
            <Tile label="Days watched" value={s.days} />
            <Tile label="Episodes" value={s.episodes} note={s.episodes !== o.episodes ? `${o.episodes} counted here` : undefined} />
            <Tile label="Mean score" value={s.meanScore || '—'} note={stats.average ? `${fixed(stats.average)} here` : undefined} />
            <Tile label="Shows" value={s.items} note={`${shows} here`} />
            <Tile label="Rewatched" value={s.rewatched} />
          </ul>
          <Bars label="Status on MyAnimeList" rows={Object.entries(STATUS_LABELS).map(([key, label]) => ({ key, label, value: s.statuses[key] ?? 0, text: s.statuses[key] ?? 0, color: `var(--st-${key})` }))} max={Math.max(1, ...Object.values(s.statuses).map((n) => n ?? 0))} />
          {s.items !== shows && <p className="muted">MyAnimeList has {s.items} shows and this list has {shows}. Sync now on your profile brings them level.</p>}
        </>
      )}
    </section>
  );
}

const ago = (t, now = Date.now()) => {
  const days = Math.floor((now - t) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 31) return `${days} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: days > 330 ? 'numeric' : undefined });
};

/** The latest things done on this list. */
function Feed({ list, onDetails }) {
  const feed = useMemo(() => recentActivity(list), [list]);
  if (!feed.length) return null;
  return (
    <section aria-label="Recent activity">
      <h2 className="text-[1.05rem] mt-[18px] mb-2">Recent activity</h2>
          <ul className="feed panel list-none px-4 py-1.5 [&_li]:grid [&_li]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] [&_li]:gap-3 [&_li]:items-baseline [&_li]:py-[7px] [&_li]:border-b [&_li]:border-line [&_li]:m-0 [&_li]:text-[.9rem] [&_li:last-child]:border-b-0 [&_li>:first-child]:text-left [&_li>:first-child]:truncate [&_time]:text-[.8rem] [&_time]:whitespace-nowrap max-[600px]:[&_li]:grid-cols-[minmax(0,1fr)_auto] max-[600px]:[&_li>:nth-child(2)]:row-start-2 max-[600px]:[&_li>:nth-child(2)]:col-span-full max-[600px]:[&_li>:nth-child(2)]:text-[.8rem]">
            {feed.map((e, n) => (
              <li key={`${e.id}${e.t}${n}`}>
                <button className="link" onClick={() => onDetails(e.id)}>{e.title}</button>
                <span className="muted">{e.text}</span>
                <time className="muted" dateTime={new Date(e.t).toISOString()}>{ago(e.t)}</time>
              </li>
            ))}
          </ul>
    </section>
  );
}

function Overview({ items, all, data, list, drill, onDetails, tiers, mal }) {
  const ranks = rankings(items);
  const ranked = tiers.reduce((n, t) => n + t.count, 0);
  const years = useMemo(() => yearSeries(items), [items]);
  const watchYears = useMemo(() => dated(items).years, [items]);
  const most = ranked ? tiers.filter((t) => t.count === Math.max(...tiers.map((x) => x.count))).map((t) => t.name) : [];
  return (
    <div className="stat-grid">
      <Panel title="Watching status" about="The list status of each show."><Donut statuses={data.statuses} total={data.statuses.reduce((n, s) => n + s.count, 0) || 1} drill={drill} /></Panel>
      <Panel title="Anime per tier" about="Count and share of ranked shows in each tier.">
        <Bars label="Anime per tier" rows={tiers.map((t) => ({ key: t.id, label: t.name, value: t.count, color: t.color, text: `${t.count} (${percent(t.count, ranked)})` }))} onPick={(id) => drill({ tier: id })} />
        {ranked > 0 && <p>Most shows: {most.join(', ')}{most.length > 1 && ' (tie)'}.</p>}
      </Panel>
      <Explorer items={items} drill={drill} />
      {years.length > 1 && (
        <Panel title="Release years" about="When the shows you have came out. Click a year to see them." wide>
          <Columns label="Shows per release year" data={years.map((y) => ({ key: String(y.year), label: String(y.year), value: y.count, tip: `${y.year}: ${y.count} ${y.count === 1 ? 'show' : 'shows'}${y.average ? `, mean score ${fixed(y.average)}` : ''}` }))} onPick={(year) => drill({ year })} labels={10} />
        </Panel>
      )}
      <Panel title="Episode count" about="How long the shows you pick are, by number of episodes.">
        <Bars label="Shows by episode count" rows={episodeCounts(items).map((r) => ({ key: r.key, label: r.label, value: r.count, text: `${r.count}${r.mean ? ` · ${fixed(r.mean)}` : ''}` }))} />
      </Panel>
      {watchYears.length > 0 && (
        <Panel title="Watch year" about="The year you finished each completed show, from the dates on your MyAnimeList or AniList.">
          <Columns label="Shows finished per year" data={watchYears.map((y) => ({ ...y, tip: `${y.label}: ${y.value} finished` }))} labels={8} />
        </Panel>
      )}
      <Panel title="Your best" about="Highest scores first; the AniList score breaks ties.">
        <ShowList rows={ranks.best.map((item) => ({ item }))} note={(r) => `${r.item.score}/10`} onDetails={onDetails} empty="Score some shows to see them here." />
      </Panel>
      <Panel title="Hidden gems" about="Scored 8 or more, and among the least popular third of your list.">
        <ShowList rows={ranks.gems.map((item) => ({ item }))} note={(r) => `${r.item.score}/10`} onDetails={onDetails} empty="Needs 12 shows with a known popularity." />
      </Panel>
      <Panel title="Oldest and newest" about="By release year.">
        <h3>Oldest</h3>
        <ShowList rows={ranks.oldest.map((item) => ({ item }))} note={(r) => r.item.year} onDetails={onDetails} empty="No release years known yet." />
        <h3>Newest</h3>
        <ShowList rows={ranks.newest.map((item) => ({ item }))} note={(r) => r.item.year} onDetails={onDetails} empty="No release years known yet." />
      </Panel>
      <Panel title="Lowest scores" about="The shows you liked least.">
        <ShowList rows={ranks.worst.map((item) => ({ item }))} note={(r) => `${r.item.score}/10`} onDetails={onDetails} empty="Nothing scored yet." />
      </Panel>
      <Insights list={list} />
      {mal}
    </div>
  );
}

function Taste({ items, tiers, data, drill, onDetails, stats, crowd }) {
  const dropped = {
    genre: useMemo(() => dropRates(items, 'genre'), [items]),
    studio: useMemo(() => dropRates(items, 'studio'), [items]),
    format: useMemo(() => dropRates(items, 'format'), [items]),
  };
  const pairs = useMemo(() => genrePairs(items), [items]);
  const rate = (r) => `${Math.round(r.rate * 100)}% (${r.dropped} of ${r.started})`;
  const where = crowd.average === null || crowd.average === undefined ? '' : Math.abs(crowd.average) < 0.25 ? 'You score about like everyone else.' : crowd.average > 0 ? `You score ${fixed(crowd.average)} points higher than AniList on average.` : `You score ${fixed(-crowd.average)} points lower than AniList on average.`;
  return (
    <>
    <TasteFacts items={items} crowd={crowd} drill={drill} />
    <div className="stat-grid">
      <Panel title="How you score" about="Only shows you gave a score.">
        {stats.count ? (
          <ul className="tiles grid-cols-[repeat(auto-fit,minmax(110px,1fr))] [&_strong]:text-[1.4rem]">
            <Tile label="Average" value={fixed(stats.average)} />
            <Tile label="Median" value={fixed(stats.median, stats.median % 1 ? 1 : 0)} />
            <Tile label="Most often" value={stats.modes.slice(0, 2).join(' / ')} note={stats.modes.length > 2 ? `and ${stats.modes.length - 2} more` : undefined} />
            <Tile label="Spread" value={fixed(stats.deviation)} note={stats.deviation < 1.2 ? 'You rarely use the whole scale' : stats.deviation > 2 ? 'You use the whole scale' : undefined} />
          </ul>
        ) : <p className="muted">No scores yet.</p>}
      </Panel>
      <Panel title="Score distribution" about="How often you gave each score."><Histogram data={data.histogram} drill={drill} /></Panel>
      <Panel title="Average score per tier" about="Mean of your scores in each tier; unscored shows are ignored. A tier that scores lower than the one below it deserves a second look.">
        <Bars label="Average score per tier" max={10} rows={tiers.map((t) => ({ key: t.id, label: t.name, value: t.average ?? 0, color: t.color, text: t.average === null ? 'no scores' : `${fixed(t.average)} (${t.scored})` }))} onPick={(id) => drill({ tier: id })} />
      </Panel>
      <Panel title="You and AniList" about={`Your score against the AniList average, over shows with both. ${crowd.ready ? where : ''}`} wide>
        {crowd.ready ? (
          <div className="grid grid-cols-[minmax(220px,300px)_minmax(0,1fr)] max-[640px]:grid-cols-1 gap-[18px] items-start">
            <Scatter pairs={crowd.pairs} onPick={onDetails} />
            <div>
              <p><strong>{crowd.agreement === null ? '—' : fixed(crowd.agreement, 2)}</strong> <span className="muted">agreement (1 means you rank shows exactly like the crowd, 0 means no link)</span></p>
              <h3>You loved more than the crowd</h3>
              <ShowList rows={crowd.lovedMore} note={(r) => `you ${r.item.score}, AniList ${fixed(r.crowd)}`} onDetails={onDetails} empty="No show you rate 2 points above the crowd." />
              <h3>You liked less than the crowd</h3>
              <ShowList rows={crowd.lovedLess} note={(r) => `you ${r.item.score}, AniList ${fixed(r.crowd)}`} onDetails={onDetails} empty="No show you rate 2 points below the crowd." />
            </div>
          </div>
        ) : <p className="muted">Needs {COMMUNITY_MIN} shows with your score and an AniList score; {crowd.count} so far. They load in the background.</p>}
      </Panel>
      <Panel title="Genres that go together" about="Pairs of genres that share the most shows.">
        {pairs.length ? <Bars label="Genre pairs" rows={pairs.map((p) => ({ key: p.pair.join('|'), label: p.pair.join(' + '), value: p.count, text: p.count }))} onPick={(key) => drill({ genre: key.split('|')[0] })} /> : <p className="muted">Needs three shows sharing the same two genres.</p>}
      </Panel>
      {[['genre', 'Genres you drop most'], ['studio', 'Studios you drop most'], ['format', 'Formats you drop most']].map(([key, title]) => (
        <Panel key={key} title={title} about="Of the shows you finished or dropped (at least 4, at least one dropped).">
          {dropped[key].length ? <Bars label={title} max={1} rows={dropped[key].map((r) => ({ key: String(r.key), label: String(r.key), value: r.rate, text: rate(r) }))} onPick={(k) => drill({ [key]: k, status: 'dropped' })} /> : <p className="muted">Nothing stands out.</p>}
        </Panel>
      ))}
    </div>
    </>
  );
}

function Time({ items, overviewData, queued, drill, onDetails, stats }) {
  const byStatus = timeByStatus(items);
  const total = byStatus.reduce((n, s) => n + s.minutes, 0);
  const ranks = rankings(items);
  return (
    <div className="stat-grid">
      <Panel title="Where the time went" about={`${duration(total)} watched, split by status.`} wide>
        {total ? (
          <Stacked parts={byStatus.map((s) => ({ key: s.key, label: STATUS_LABELS[s.key], value: s.minutes, text: `${duration(s.minutes)} (${percent(s.minutes, total)})`, className: `st-${s.key}` }))} />
        ) : <p className="muted">Needs the episode length of your shows, which is still loading or unknown.</p>}
      </Panel>
      <Panel title="Still to watch" about={overviewData.backlog.unknown ? `${overviewData.backlog.unknown} of ${overviewData.backlog.shows} have no known length and are not counted.` : 'Everything you have not finished and not dropped.'}>
        <Bars label="Time still to watch" rows={queued.byStatus.map((s) => ({ key: s.key, label: STATUS_LABELS[s.key], value: s.minutes, color: `var(--st-${s.key})`, text: `${duration(s.minutes)} · ${s.count} ${s.count === 1 ? "show" : "shows"}` }))} onPick={(status) => drill({ status })} />
        <p>At one hour a day that is about <strong>{Math.ceil(overviewData.backlog.minutes / 60)} days</strong>.</p>
      </Panel>
      <Panel title="Quick starts" about="The shortest shows on Plan to Watch.">
        <ShowList rows={queued.quick} note={(r) => duration(r.minutes)} onDetails={onDetails} empty="Nothing on Plan to Watch with a known length." />
      </Panel>
      <Panel title="Nearly there" about="Shows you are watching, closest to the end first.">
        <ShowList rows={queued.nearlyDone} note={(r) => `${duration(r.minutes)} left`} onDetails={onDetails} empty="Nothing in progress with a known length." />
      </Panel>
      <Panel title="Big commitments" about="The longest shows on Plan to Watch.">
        <ShowList rows={queued.long} note={(r) => duration(r.minutes)} onDetails={onDetails} empty="Nothing on Plan to Watch with a known length." />
      </Panel>
      <Panel title="Longest watched" about="Time you spent on one show.">
        <ShowList rows={ranks.longest} note={(r) => duration(r.minutes)} onDetails={onDetails} empty="No show with a known length yet." />
      </Panel>
      <Panel title="Quickest finishes" about="Completed shows that took the least time.">
        <ShowList rows={ranks.shortest} note={(r) => duration(r.minutes)} onDetails={onDetails} empty="No completed show with a known length yet." />
      </Panel>
      {stats.count > 0 && total > 0 && (
        <Panel title="In perspective" about="Only what the numbers support.">
          <ul className="mt-1.5 mb-0 pl-[18px] [&_li]:my-1">
            <li><strong>{Math.round(total / 60)}</strong> hours is {(total / 1440).toFixed(1)} days without sleeping or stopping.</li>
            <li>An average of <strong>{duration(total / Math.max(1, overviewData.timeKnown))}</strong> per show you started.</li>
            {overviewData.episodes > 0 && overviewData.minutes > 0 && <li>An average episode of <strong>{fixed(overviewData.minutes / overviewData.episodes, 0)} minutes</strong>.</li>}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function Activity({ list, items, onDetails }) {
  const a = useMemo(() => activity(list), [list]);
  const weeks = useMemo(() => heatmap(a.days), [a.days]);
  const d = useMemo(() => dated(items), [items]);
  const watched = d.withDates > 0 && <Dates d={d} onDetails={onDetails} />;
  if (!a.dated) {
    return <>{watched}<Feed list={list} onDetails={onDetails} /><p className="panel">No dated activity yet. It builds up as you rank shows, count episodes and add anime{a.bulkShows ? `; ${a.bulkShows} shows came in with an import and are not counted` : ''}.</p></>;
  }
  const latest = a.months.slice(-24);
  return (
    <>
      {watched}
      <Feed list={list} onDetails={onDetails} />
      <h2 className="text-[1.05rem] mt-[18px] mb-2">In this app</h2>
      <ul className="tiles">
        <Tile label="Active days" value={a.activeDays} />
        <Tile label="Current streak" value={`${a.current} ${a.current === 1 ? 'day' : 'days'}`} note="Days in a row with something done" />
        <Tile label="Longest streak" value={`${a.longest} ${a.longest === 1 ? 'day' : 'days'}`} />
        <Tile label="Busiest day" value={a.busiest ? a.busiest.count : '—'} note={a.busiest && new Date(`${a.busiest.day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} />
      </ul>
      <div className="stat-grid">
        <Panel title="The last year" about="Each square is a day; darker means more shows ranked, added or episodes counted." wide><Heatmap weeks={weeks} /></Panel>
        <Panel title="Shows added per month" about="The last two years.">
          <Columns label="Shows added per month" data={latest.map((m) => ({ key: m.key, label: m.key.slice(2), value: m.added, tip: `${m.key}: ${m.added} added` }))} labels={8} />
        </Panel>
        <Panel title="Episodes counted per month" about="From the episode counter, since it was kept.">
          <Columns label="Episodes counted per month" data={latest.map((m) => ({ key: m.key, label: m.key.slice(2), value: m.episodes, tip: `${m.key}: ${m.episodes} episodes` }))} labels={8} />
        </Panel>
        <Panel title="Days of the week" about="When you tend to do things.">
          <Columns label="Activity by weekday" data={a.weekdays.map((n, i) => ({ key: WEEKDAYS[i], label: WEEKDAYS[i], value: n }))} labels={7} />
        </Panel>
        <Panel title="Time of day" about="By the hour, in your time.">
          <Columns label="Activity by hour" data={a.hours.map((n, i) => ({ key: String(i), label: String(i), value: n, tip: `${i}:00 to ${i}:59: ${n}` }))} labels={8} />
        </Panel>
      </div>
      <p className="muted">
        {a.bulkShows > 0 && `${a.bulkShows} shows added in bulk (an import) are left out. `}{a.undated > 0 && `${a.undated} shows have no date. `}
        Activity counts the shows you rank, add and count episodes for.
      </p>
    </>
  );
}

/** Credits (tags, staff, voice actors) for the shows, loaded from AniList only when a ranking needs them. */
function useCredits(ids, enabled) {
  const key = enabled ? [...new Set(ids)].sort().join(',') : '';
  const [state, setState] = useState({ credits: new Map(), done: 0, total: 0, failed: 0 });
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    loadCredits(key.split(','), (done, total, credits) => live && setState({ credits, done, total, failed: 0 }))
      .then(({ credits, failed }) => live && setState((s) => ({ ...s, credits, failed })), () => live && setState((s) => ({ ...s, failed: s.total - s.done })));
    return () => { live = false; };
  }, [key]);
  return state;
}

const SHOWN = 12;
/** AniList's ranking cards: rank, name, how many shows, mean score, time watched, and the shows themselves. */
function Ranking({ rows: items, spec, credits, drill, onDetails }) {
  const [sort, setSort] = useState('count');
  const [shown, setShown] = useState(SHOWN);
  const keysOf = KEYS[spec.key];
  const rows = useMemo(() => rankRows(items, (i) => keysOf(i, credits.credits.get(i.id)), sort), [items, keysOf, credits.credits, sort]);
  const loading = spec.credits && credits.total > 0 && credits.done < credits.total;
  return (
    <section>
      <div className="flex flex-wrap gap-2.5 items-center justify-between mt-1.5 mb-3 [&_p]:m-0 [&_p]:flex-[1_1_260px]">
        <p className="muted">{spec.about}</p>
        <Segmented label="Sort by" options={SORTS} value={sort} onChange={(v) => { setSort(v); setShown(SHOWN); }} />
      </div>
      {loading && <p className="muted" role="status">Loading from AniList: {credits.done} of {credits.total} shows. The rankings fill in as they arrive.</p>}
      {spec.credits && credits.failed > 0 && !loading && <p className="muted" role="status">AniList did not answer for {credits.failed} shows; open this tab again later to fill them in.</p>}
      {!rows.length ? <p className="panel muted">{loading ? 'Loading…' : sort === 'score' ? `No ${spec.one} has 2 scored shows yet.` : 'Nothing to rank yet.'}</p> : (
        <ol className="list-none p-0 m-0 grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))]" aria-label={`${spec.one[0].toUpperCase()}${spec.one.slice(1)} ranking`}>
          {rows.slice(0, shown).map((r, n) => (
            <li key={r.key} className="panel rank-card grid gap-2.5 p-3.5 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex-none font-display font-bold text-[.85rem] leading-[normal] py-[3px] px-2 rounded-full bg-accent text-white">#{n + 1}</span>
                {r.img && <img className="flex-none size-10 rounded-full object-cover bg-raised" src={r.img} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                <div className="grid min-w-0 [&>strong]:truncate [&>button]:truncate [&>button]:text-left [&>strong]:font-bold [&>button]:font-bold [&_small]:truncate">
                  {spec.filter ? <button className="link" onClick={() => drill({ [spec.filter]: r.key })} title={`Show ${r.name} in the Library`}>{r.name}</button> : <strong>{r.name}</strong>}
                  {r.note && <small className="muted">{r.note}</small>}
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-1.5 m-0 [&_div]:bg-raised [&_div]:rounded-lg [&_div]:py-1.5 [&_div]:px-2 [&_div]:min-w-0 [&_dt]:text-[.72rem] [&_dt]:text-muted [&_dd]:m-0 [&_dd]:font-bold [&_dd]:text-accent [&_dd]:[overflow-wrap:anywhere]">
                <div><dt>Count</dt><dd>{r.count}</dd></div>
                <div><dt>Mean score</dt><dd>{r.scored ? fixed(r.mean) : '—'}</dd></div>
                <div><dt>Time watched</dt><dd>{r.minutes ? duration(r.minutes) : '—'}</dd></div>
              </dl>
              <ul className={`${COVERS} grid-cols-7`} aria-label={`Shows: ${r.name}`}>
                {r.items.slice(0, 6).map((item) => (
                  <li key={item.id}><button onClick={() => onDetails?.(item.id)} aria-label={`Details of ${item.title}`} title={item.title}><Cover item={item} /></button></li>
                ))}
                {r.count > 6 && <li className="muted pt-0! grid place-items-center text-[.8rem]">+{r.count - 6}</li>}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {rows.length > shown && <button className="link" onClick={() => setShown((v) => v + SHOWN * 2)}>Show more ({rows.length - shown} left)</button>}
    </section>
  );
}

const when = (text) => new Date(`${text.length === 4 ? `${text}-07-01` : text.length === 7 ? `${text}-15` : text}T12:00:00`)
  .toLocaleDateString(undefined, text.length === 10 ? { day: 'numeric', month: 'short', year: 'numeric' } : text.length === 7 ? { month: 'short', year: 'numeric' } : { year: 'numeric' });
const days = (n) => `${Math.round(n)} ${Math.round(n) === 1 ? 'day' : 'days'}`;

/** What the start and finish dates on MyAnimeList or AniList say. */
function Dates({ d, onDetails }) {
  return (
    <>
      <h2 className="text-[1.05rem] mt-[18px] mb-2">From your watch dates</h2>
      <ul className="tiles">
        <Tile label="Finished this year" value={d.finishedThisYear} note={`${d.finished} finished shows have a date`} />
        <Tile label="Days to finish" value={d.averageDays === null ? '—' : fixed(d.averageDays, 0)} note={d.medianDays === null ? 'needs a start and a finish date' : `on average · median ${days(d.medianDays)}`} />
        <Tile label="Shows with dates" value={d.withDates} note="Started or finished, as MyAnimeList or AniList has it" />
      </ul>
      <div className="stat-grid">
        {d.months.some((m) => m.value) && (
          <Panel title="Finished per month" about="Completed shows by the month you finished them, over the last two years.">
            <Columns label="Shows finished per month" data={d.months.map((m) => ({ ...m, tip: `${m.key}: ${m.value} finished` }))} labels={8} />
          </Panel>
        )}
        {d.startedMonths.some((m) => m.value) && (
          <Panel title="Started per month" about="Shows by the month you started them, over the last two years.">
            <Columns label="Shows started per month" data={d.startedMonths.map((m) => ({ ...m, tip: `${m.key}: ${m.value} started` }))} labels={8} />
          </Panel>
        )}
        <Panel title="Recently finished" about="The last completed shows, newest first.">
          <ShowList rows={d.recent.map((item) => ({ item }))} note={(r) => when(r.item.finished)} onDetails={onDetails} empty="No finish dates yet." />
        </Panel>
        <Panel title="Finished fastest" about="Fewest days from the first to the last episode (shows with more than one episode).">
          <ShowList rows={d.fastest} note={(r) => days(r.days)} onDetails={onDetails} empty="Needs a start and a finish date." />
        </Panel>
        <Panel title="Took the longest" about="Most days from start to finish.">
          <ShowList rows={d.slowest} note={(r) => days(r.days)} onDetails={onDetails} empty="Needs a start and a finish date." />
        </Panel>
      </div>
    </>
  );
}

function Insights({ list }) {
  const found = insights(list);
  if (!found) return <Panel title="Insights" about={`Observations appear once at least ${MIN_RANKED} shows are ranked and there are at least ${MIN_TIERS} tiers.`} />;
  const gaps = (title, rows) => (
    <div>
      <h3>{title}</h3>
      {rows.length
        ? <ul>{rows.map((g) => <li key={g.item.id}>{g.item.title} — tier {g.tier}, score {g.item.score}</li>)}</ul>
        : <p className="muted">{found.scored < MIN_RANKED ? `Needs ${MIN_RANKED} ranked shows with a score.` : 'No clear cases.'}</p>}
    </div>
  );
  const sides = [[`Top ${found.third} tier(s)`, found.top], [`Bottom ${found.third} tier(s)`, found.bottom]];
  return (
    <Panel title="Insights" wide about="Descriptions of this ranking, not judgements. Higher or lower compares a show’s place among your tiers with its place among your scores.">
      <div className="tool-grid">
        {gaps('Ranked higher than its score suggests', found.higher)}
        {gaps('Ranked lower than its score suggests', found.lower)}
        {sides.map(([title, s]) => (
          <div key={title}>
            <h3>{title}</h3>
            <p>{s.count ? `${s.count} shows, mean score ${fixed(s.average)}` : 'No shows there.'}</p>
            {s.genres.length > 0 && <p className="muted">Common genres: {s.genres.map((g) => `${g.key} (${g.count})`).join(', ')}</p>}
          </div>
        ))}
        <div>
          <h3>Decades by average tier</h3>
          {found.decades.length
            ? <ul>{found.decades.map((d) => <li key={d.key}>{d.key}s: tier {fixed(d.tier)} on average ({d.count} shows; 1 is the top)</li>)}</ul>
            : <p className="muted">Needs 3 ranked shows with a known year in one decade.</p>}
        </div>
      </div>
    </Panel>
  );
}

/** One calendar year: what was finished and watched, the best of it, and a picture to share. */
function YearReview({ items, list, user, notify, onDetails }) {
  const years = useMemo(() => reviewYears(items, list), [items, list]);
  const [year, setYear] = useState(years[0]);
  const r = useMemo(() => yearReview(items, list, year), [items, list, year]);
  const [theme, setTheme] = useState(() => (THEMES[pref.get('image-theme')] ? pref.get('image-theme') : 'midnight'));
  const [busy, setBusy] = useState('');
  const save = () => {
    setBusy('Drawing…');
    makeYearImage(r, theme, user?.name, (done, total) => setBusy(`Loading cover ${done} of ${total}…`))
      .then((blob) => saveFile(blob, `anime-${r.year}.png`))
      .then((where) => where && notify(where), (e) => notify(e.message, true))
      .finally(() => setBusy(''));
  };
  const hours = Math.round(r.minutes / 60);
  return (
    <div className="yr">
      <div className="row items-center [&_label]:inline-flex [&_label]:items-center [&_label]:gap-2 [&_label]:font-semibold">
        {years.length > 1 && (
          <label>Year <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        )}
        <span className="grow" />
        <select value={theme} onChange={(e) => { setTheme(e.target.value); pref.set('image-theme', e.target.value); }} aria-label="Picture colours">
          {Object.entries(THEMES).map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}
        </select>
        <button className="primary" onClick={save} disabled={!!busy}><Icon name="image" /> {busy || 'Save as picture'}</button>
      </div>
      <header className="panel yr-hero grid gap-1 my-3 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--accent)_22%,var(--surface)),var(--surface)_60%)] [&_.tiles]:mt-2.5 [&_.tiles]:mb-0 [&_.tiles_strong]:text-accent">
        <span className="muted">{user?.name ? `${user.name}'s year in anime` : 'Your year in anime'}</span>
        <strong className="yr-year font-display font-extrabold text-[clamp(2.6rem,9vw,4.5rem)] leading-none tracking-[-.02em]">{r.year}</strong>
        <ul className="tiles">
          <Tile label="Shows finished" value={r.finished} note={r.started ? `${r.started} started` : undefined} />
          <Tile label="Episodes" value={r.episodes} />
          <Tile label="Watch time" value={hours ? `${hours}h` : '—'} note={hours ? `${fixed(r.minutes / 1440)} days` : 'needs episode lengths'} />
          <Tile label="Mean score" value={fixed(r.mean)} note={r.scored ? `${r.scored} scored` : 'nothing scored'} />
        </ul>
      </header>
      {!r.finished && !r.episodes ? (
        <p className="panel">Nothing finished in {r.year} yet. Finish dates come from MyAnimeList or AniList, and episodes you count here are added too.</p>
      ) : (
        <div className="stat-grid">
          <Panel title="Best of the year" about="Finished this year, highest tier first, then score." wide>
            <ul className={`${COVERS} grid-cols-5 gap-2.5 [&_li]:rounded-lg`} aria-label={`Best of ${r.year}`}>
              {r.best.map(({ item, tier }) => (
                <li key={item.id}>
                  <button onClick={() => onDetails?.(item.id)} aria-label={`Details of ${item.title}`} title={item.title}><Cover item={item} /></button>
                  {tier && <span className="absolute left-1.5 bottom-1.5 z-2 min-w-6 px-2 py-0.5 rounded-lg font-extrabold text-[.8rem] text-center text-[#14141a] shadow-[0_1px_4px_rgb(0_0_0/.4)]" style={{ background: tier.color }}>{tier.name}</span>}
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Favourites">
            <ul className="plain grid gap-2.5 [&_li]:flex [&_li]:flex-wrap [&_li]:items-baseline [&_li]:gap-x-2 [&_li]:gap-y-1 [&_li>.muted:first-child]:min-w-[110px]">
              {r.genre && <li><span className="muted">Top genre</span> <strong>{r.genre[0]}</strong> <small className="muted">{r.genre[1]} shows</small></li>}
              {r.studio && <li><span className="muted">Top studio</span> <strong>{r.studio[0]}</strong> <small className="muted">{r.studio[1]} shows</small></li>}
              {r.busiest && <li><span className="muted">Busiest month</span> <strong>{r.busiest.label}</strong> <small className="muted">{r.busiest.value} finished</small></li>}
              {r.moved && <li><span className="muted">Most moved</span> <button className="link" onClick={() => onDetails?.(r.moved.item.id)}>{r.moved.item.title}</button> <small className="muted">{r.moved.times} times between tiers</small></li>}
              {r.first && <li><span className="muted">First finished</span> <button className="link" onClick={() => onDetails?.(r.first.id)}>{r.first.title}</button></li>}
              {r.last && r.last !== r.first && <li><span className="muted">Latest finished</span> <button className="link" onClick={() => onDetails?.(r.last.id)}>{r.last.title}</button></li>}
            </ul>
          </Panel>
          <Panel title="Finished per month">
            <Columns label={`Shows finished per month in ${r.year}`} data={r.months.map((m) => ({ ...m, key: m.label, tip: `${m.label}: ${m.value} finished` }))} labels={12} />
          </Panel>
        </div>
      )}
    </div>
  );
}

export default function Stats({ tab: address, onTab, list, watchlist = [], planned = [], user, notify = () => {}, onDrill, onDetails }) {
  const phone = usePhone();
  const tab = TABS.some(([key]) => key === address) ? address : 'overview'; // /stats/genres
  const setTab = (next) => { if (next !== tab) onTab(next === 'overview' ? null : next); };
  const [scope, setScope] = useKept('stats-scope', 'all');
  // Plan to Watch from the Watch later list and from MyAnimeList, each show once.
  const saved = useMemo(() => {
    const seen = new Set(Object.keys(list.items));
    return [...watchlist, ...planned].filter((w) => !seen.has(w.id) && seen.add(w.id));
  }, [watchlist, planned, list.items]);
  const ids = useMemo(() => [...Object.keys(list.items), ...saved.map((w) => w.id)], [list.items, saved]);
  const loaded = useCards(ids);
  const all = useMemo(() => enrich(Object.values(list.items), loaded.cards), [list.items, loaded.cards]);
  const items = useMemo(() => all.filter((i) => inScope(i, scope)), [all, scope]);
  const savedItems = useMemo(() => (scope === 'all' || scope === 'plan_to_watch' ? enrich(saved.map((w) => ({ id: w.id, title: w.title, status: 'plan_to_watch', score: 0, episodes: undefined })), loaded.cards) : []), [saved, scope, loaded.cards]);

  const data = useMemo(() => {
    const d = collection(items);
    d.statuses = d.statuses.map((s) => (s.key === 'plan_to_watch' ? { ...s, count: s.count + savedItems.length } : s));
    return d;
  }, [items, savedItems]);
  const stats = useMemo(() => scoreStats(items), [items]);
  const crowd = useMemo(() => community(items), [items]);
  const o = useMemo(() => overview(items, savedItems), [items, savedItems]);
  const queued = useMemo(() => queue([...items, ...savedItems]), [items, savedItems]);
  const tiers = useMemo(() => tierStats(list, items), [list, items]);
  const head = useMemo(() => headline(items, savedItems), [items, savedItems]);
  const ranking = RANKINGS[tab];
  const credits = useCredits(ids, !!ranking?.credits);

  const statusScope = SCOPES.slice(2).some(([k]) => k === scope);
  const drill = (filters) => onDrill(statusScope && !filters.status ? { ...filters, status: scope } : filters);
  const scopeLabel = SCOPES.find(([k]) => k === scope)[1];
  const ranked = tiers.reduce((n, t) => n + t.count, 0);
  const loading = loaded.total > 0 && loaded.done < loaded.total;
  const share = () => navigator.clipboard.writeText(summaryText(user?.name ?? 'My anime', o, stats, scopeLabel))
    .then(() => notify('Summary copied. Paste it anywhere.'), () => notify('This browser would not let the site copy', true));
  const timeNote = o.timeOf > o.timeKnown ? `${o.episodes} episodes · ${o.timeKnown} of ${o.timeOf} shows have a known length` : `${o.episodes} episodes`;

  return (
    <div className={`ss ${BAR_ROWS} [&_.segmented]:max-w-full [&_.segmented_button]:px-3 [&_.segmented_button]:py-[5px] [&_.segmented_button]:text-[.85rem] max-[600px]:[&_.segmented_button]:px-[9px] max-[600px]:[&_.segmented_button]:text-[.8rem] [&_.tiles_li]:gap-0.5 [&_.tiles_li]:px-4 [&_.tiles_li]:py-3.5 [&_.tiles_small]:text-[.78rem] [&_.tiles_small]:leading-[1.3] [&_.stat.wide]:col-span-full [&_.stat_h3]:text-[.95rem] [&_.stat_h3]:mt-3 [&_.stat_h3]:mb-1 [&_.stat>.muted]:mt-0 [&_.stat>.muted]:text-[.85rem]`}>
      {!phone && <header className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap items-baseline gap-x-4 [&_h1]:mb-0">
          <h1>Statistics</h1>
          <p className="muted m-0">Click a bar, tier, genre or status to see those shows in the Library.</p>
        </div>
        <button disabled={!items.length} onClick={share}><Icon name="copy" /> Copy my numbers</button>
      </header>}

      {phone && <h1 className={PAGE_TITLE}>Statistics</h1>}
      {!all.length ? <p className="panel">Nothing to count yet. Import anime in the Editor.</p> : (
        <>
          <div className="flex flex-wrap gap-2.5 items-center justify-between my-3 max-tab:mt-0 max-tab:gap-2">
            <TabRow label="Section" value={tab} className="segmented">
              {TABS.map(([key, text]) => <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{text}</button>)}
            </TabRow>
            {phone && tab !== 'activity' && tab !== 'year' && (
              <div className="flex items-center gap-2 w-full">
                <select className="flex-1 min-w-0" aria-label="Which shows" value={scope} onChange={(e) => setScope(e.target.value)}>
                  {SCOPES.map(([key, text]) => <option key={key} value={key}>Shows: {text}</option>)}
                </select>
                <button className={ICON_BUTTON} disabled={!items.length} aria-label="Copy my numbers" onClick={share}><Icon name="copy" /></button>
              </div>
            )}
            {!phone && tab !== 'activity' && tab !== 'year' && <Segmented label="Which shows" options={SCOPES} value={scope} onChange={setScope} />}
          </div>
          {loading && <p className="muted" role="status">Loading details for your shows: {loaded.done} of {loaded.total}. Time and genres fill in as they arrive.</p>}
          {!loading && loaded.failed > 0 && <p className="muted" role="status">Details for {loaded.failed} shows could not be loaded, so they are missing from time and genre figures.</p>}

          {tab !== 'activity' && tab !== 'year' && (
            <ul className="tiles mb-1 max-[600px]:grid-cols-2 [&_strong]:text-accent">
              <Tile label="Watch time" value={o.minutes ? duration(o.minutes) : '—'} note={`${fixed(head.days)} days · ${timeNote}`} />
              <Tile label="Shows" value={o.shows} note={`${o.completed} completed · ${o.watching} watching${o.planned ? ` · ${o.planned} planned` : ''}`} />
              <Tile label="Mean score" value={fixed(stats.average)} note={stats.count ? `standard deviation ${fixed(stats.deviation)} · ${stats.count} of ${o.total} scored` : 'no scores yet'} />
              <Tile label="Finish rate" value={o.finishRate === null ? '—' : `${Math.round(o.finishRate * 100)}%`} note={o.finishRate === null ? 'nothing finished or dropped' : `${o.completed} finished, ${o.dropped} dropped`} />
              <Tile label="Still to watch" value={o.backlog.minutes ? duration(o.backlog.minutes) : '—'} note={`${fixed(head.daysPlanned)} days planned · ${o.backlog.shows} shows${o.backlog.unknown ? ` · ${o.backlog.unknown} without a length` : ''}`} />
              <Tile label="Ranked" value={`${ranked} (${percent(ranked, o.total)})`} note={`${o.total - ranked} unranked`} />
            </ul>
          )}

          {tab === 'year' ? <YearReview items={all} list={list} user={user} notify={notify} onDetails={onDetails} />
            : !items.length && tab !== 'activity' ? <p className="panel">No shows with this status.</p>
            : tab === 'overview' ? <Overview items={items} all={all} data={data} list={list} drill={drill} onDetails={onDetails} tiers={tiers} mal={user?.mal && scope === 'all' && <OnMal o={o} stats={stats} shows={all.length} />} />
              : ranking ? <Ranking key={tab} rows={items} spec={ranking} credits={credits} drill={drill} onDetails={onDetails} />
              : tab === 'taste' ? <Taste items={items} tiers={tiers} data={data} drill={drill} onDetails={onDetails} stats={stats} crowd={crowd} />
                : tab === 'time' ? <Time items={items} overviewData={o} queued={queued} drill={drill} onDetails={onDetails} stats={stats} />
                  : <Activity list={list} items={all} onDetails={onDetails} />}
        </>
      )}
    </div>
  );
}
