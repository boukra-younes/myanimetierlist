// Statistics, as the website's (src/components/Stats.jsx): the same tabs, figures and wording, worked out by the
// website's own files. Tapping a bar, tier, genre or status opens those shows in the Library.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STATUS_LABELS } from '../../../shared/schema.js';
import { useCards } from '../../../src/lib/useCards.js';
import { MIN_RANKED, MIN_TIERS, collection, insights } from '../../../src/lib/stats.js';
import {
  COMMUNITY_MIN, METRICS, SCOPES, activity, breakdown, community, dropRates, duration, enrich, genrePairs, heatmap, inScope, overview,
  queue, rankings, scoreStats, summaryText, tierStats, timeByStatus, yearSeries,
} from '../../../src/lib/watchStats.js';
import { KEYS, SORTS, dated, episodeCounts, headline, rankRows } from '../../../src/lib/aniStats.js';
import { loadCredits } from '../../../src/lib/credits.js';
import { reviewYears, yearReview } from '../../../src/lib/yearReview.js';
import { THEMES } from '../../../src/lib/tierImage.js';
import { pref } from '../../../src/lib/storage.js';
import { Bars, Columns, Donut, FoldedBars, Heatmap, Histogram, Scatter, Segmented, Stacked, percent } from './charts';
import { savePicture } from '../lib/picture';
import Cover from './Cover';
import { Button, H1, Muted, Panel } from './kit';
import { readable, useTheme } from '../theme';
import { useApp } from '../state/app';
import { useLocalSearchParams } from 'expo-router';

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
export const fixed = (v, digits = 1) => (v === null || v === undefined ? '—' : v.toFixed(digits));

export function StatPanel({ title, about, children }) {
  const t = useTheme();
  return (
    <Panel style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 17, fontWeight: '700' }}>{title}</Text>
      {!!about && <Muted style={{ fontSize: 13 }}>{about}</Muted>}
      {children}
    </Panel>
  );
}
const Sub = ({ children }) => { const t = useTheme(); return <Text style={{ color: t.text, fontWeight: '700', marginTop: 6 }}>{children}</Text>; };

export function Tiles({ tiles }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {tiles.filter(Boolean).map(([label, value, note, onPress]) => (
        <Pressable key={label} disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${label}: ${value}${note ? `, ${note}` : ''}`}
          style={{ flexGrow: 1, flexBasis: '46%', padding: 12, borderRadius: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, gap: 2 }}>
          <Text style={{ color: t.muted, fontSize: 12 }}>{label}</Text>
          <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>{value}</Text>
          {!!note && <Text style={{ color: t.muted, fontSize: 11 }}>{note}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

/** Rows of shows that open their details. */
export function ShowList({ rows, note, empty }) {
  const t = useTheme();
  const { openDetails } = useApp();
  if (!rows.length) return <Muted>{empty}</Muted>;
  return rows.map((r, n) => (
    <Pressable key={r.item.id} onPress={() => openDetails(r.item.id)} accessibilityRole="button" accessibilityLabel={`Details of ${r.item.title}`} style={{ flexDirection: 'row', gap: 8, paddingVertical: 6 }}>
      <Text style={{ color: t.muted, width: 18 }}>{n + 1}.</Text>
      <Text style={{ color: t.accent, flex: 1, fontWeight: '600' }}>{r.item.title}</Text>
      <Text style={{ color: t.muted }}>{note(r)}</Text>
    </Pressable>
  ));
}

export function Posters({ items }) {
  const { openDetails } = useApp();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {items.map((item) => (
        <Pressable key={item.id} onPress={() => openDetails(item.id)} accessibilityRole="button" accessibilityLabel={`Details of ${item.title}`}>
          <Cover item={item} style={{ width: 74, height: 105 }} radius={9} />
        </Pressable>
      ))}
    </ScrollView>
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
    <StatPanel title="Breakdown" about={hint}>
      <Segmented label="Group by" options={DIMENSIONS.map(([k, x]) => [k, x])} value={dimension} onChange={setDimension} />
      <Segmented label="Measure" options={METRICS} value={metric} onChange={setMetric} />
      {rows.length ? (
        <FoldedBars key={`${dimension}${metric}`} shown={12} rows={rows.map((r) => ({ key: String(r.key), label: label(r), value: r.value, text: String(text(r)) }))}
          max={metric === 'score' ? 10 : undefined} onPick={(key) => drill({ [filter]: key })} />
      ) : <Muted>{metric === 'time' ? 'Needs the episode length of your shows, which is still loading or unknown.' : 'Nothing to show yet. Details fill in as shows are looked up.'}</Muted>}
    </StatPanel>
  );
}

function Overview({ items, data, list, drill, tiers }) {
  const ranks = rankings(items);
  const ranked = tiers.reduce((n, x) => n + x.count, 0);
  const years = useMemo(() => yearSeries(items), [items]);
  const watchYears = useMemo(() => dated(items).years, [items]);
  const most = ranked ? tiers.filter((x) => x.count === Math.max(...tiers.map((y) => y.count))).map((x) => x.name) : [];
  return (
    <>
      <StatPanel title="Watching status" about="Your MyAnimeList status for each show."><Donut statuses={data.statuses} total={data.statuses.reduce((n, s) => n + s.count, 0) || 1} drill={drill} /></StatPanel>
      <StatPanel title="Anime per tier" about="Count and share of ranked shows in each tier.">
        <Bars label="Anime per tier" rows={tiers.map((x) => ({ key: x.id, label: x.name, value: x.count, color: x.color, text: `${x.count} (${percent(x.count, ranked)})` }))} onPick={(id) => drill({ tier: id })} />
        {ranked > 0 && <Muted>Most shows: {most.join(', ')}{most.length > 1 && ' (tie)'}.</Muted>}
      </StatPanel>
      <Explorer items={items} drill={drill} />
      {years.length > 1 && (
        <StatPanel title="Release years" about="When the shows you have came out. Tap a year to see them.">
          <Columns label="Shows per release year" data={years.map((y) => ({ key: String(y.year), label: String(y.year), value: y.count, tip: `${y.year}: ${y.count} ${y.count === 1 ? 'show' : 'shows'}${y.average ? `, mean score ${fixed(y.average)}` : ''}` }))} onPick={(year) => drill({ year })} labels={6} />
        </StatPanel>
      )}
      <StatPanel title="Episode count" about="How long the shows you pick are, by number of episodes.">
        <Bars label="Shows by episode count" rows={episodeCounts(items).map((r) => ({ key: r.key, label: r.label, value: r.count, text: `${r.count}${r.mean ? ` · ${fixed(r.mean)}` : ''}` }))} />
      </StatPanel>
      {watchYears.length > 0 && (
        <StatPanel title="Watch year" about="The year you finished each completed show, from the dates on your MyAnimeList or AniList.">
          <Columns label="Shows finished per year" data={watchYears.map((y) => ({ ...y, tip: `${y.label}: ${y.value} finished` }))} labels={8} />
        </StatPanel>
      )}
      <StatPanel title="Your best" about="Highest scores first; the AniList score breaks ties.">
        <ShowList rows={ranks.best.map((item) => ({ item }))} note={(r) => `${r.item.score}/10`} empty="Score some shows to see them here." />
      </StatPanel>
      <StatPanel title="Hidden gems" about="Scored 8 or more, and among the least popular third of your list.">
        <ShowList rows={ranks.gems.map((item) => ({ item }))} note={(r) => `${r.item.score}/10`} empty="Needs 12 shows with a known popularity." />
      </StatPanel>
      <StatPanel title="Oldest and newest" about="By release year.">
        <Sub>Oldest</Sub>
        <ShowList rows={ranks.oldest.map((item) => ({ item }))} note={(r) => r.item.year} empty="No release years known yet." />
        <Sub>Newest</Sub>
        <ShowList rows={ranks.newest.map((item) => ({ item }))} note={(r) => r.item.year} empty="No release years known yet." />
      </StatPanel>
      <StatPanel title="Lowest scores" about="The shows you liked least.">
        <ShowList rows={ranks.worst.map((item) => ({ item }))} note={(r) => `${r.item.score}/10`} empty="Nothing scored yet." />
      </StatPanel>
      <Insights list={list} />
    </>
  );
}

function Insights({ list }) {
  const t = useTheme();
  const found = insights(list);
  if (!found) return <StatPanel title="Insights" about={`Observations appear once at least ${MIN_RANKED} shows are ranked and there are at least ${MIN_TIERS} tiers.`} />;
  const gaps = (title, rows) => (
    <View key={title}>
      <Sub>{title}</Sub>
      {rows.length ? rows.map((g) => <Text key={g.item.id} style={{ color: t.text, paddingVertical: 2 }}>{g.item.title} — tier {g.tier}, score {g.item.score}</Text>)
        : <Muted>{found.scored < MIN_RANKED ? `Needs ${MIN_RANKED} ranked shows with a score.` : 'No clear cases.'}</Muted>}
    </View>
  );
  const sides = [[`Top ${found.third} tier(s)`, found.top], [`Bottom ${found.third} tier(s)`, found.bottom]];
  return (
    <StatPanel title="Insights" about="Descriptions of this ranking, not judgements. Higher or lower compares a show’s place among your tiers with its place among your scores.">
      {gaps('Ranked higher than its score suggests', found.higher)}
      {gaps('Ranked lower than its score suggests', found.lower)}
      {sides.map(([title, s]) => (
        <View key={title}>
          <Sub>{title}</Sub>
          <Text style={{ color: t.text }}>{s.count ? `${s.count} shows, mean score ${fixed(s.average)}` : 'No shows there.'}</Text>
          {s.genres.length > 0 && <Muted>Common genres: {s.genres.map((g) => `${g.key} (${g.count})`).join(', ')}</Muted>}
        </View>
      ))}
      <Sub>Decades by average tier</Sub>
      {found.decades.length ? found.decades.map((d) => <Text key={d.key} style={{ color: t.text }}>{d.key}s: tier {fixed(d.tier)} on average ({d.count} shows; 1 is the top)</Text>)
        : <Muted>Needs 3 ranked shows with a known year in one decade.</Muted>}
    </StatPanel>
  );
}

function Taste({ items, tiers, data, drill, stats, crowd }) {
  const t = useTheme();
  const { openDetails } = useApp();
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
      <StatPanel title="How you score" about="Only shows you gave a score.">
        {stats.count ? <Tiles tiles={[
          ['Average', fixed(stats.average)], ['Median', fixed(stats.median, stats.median % 1 ? 1 : 0)],
          ['Most often', stats.modes.slice(0, 2).join(' / '), stats.modes.length > 2 ? `and ${stats.modes.length - 2} more` : undefined],
          ['Spread', fixed(stats.deviation), stats.deviation < 1.2 ? 'You rarely use the whole scale' : stats.deviation > 2 ? 'You use the whole scale' : undefined],
        ]} /> : <Muted>No scores yet.</Muted>}
      </StatPanel>
      <StatPanel title="Score distribution" about="How often you gave each score."><Histogram data={data.histogram} drill={drill} /></StatPanel>
      <StatPanel title="Average score per tier" about="Mean of your scores in each tier; unscored shows are ignored. A tier that scores lower than the one below it deserves a second look.">
        <Bars label="Average score per tier" max={10} rows={tiers.map((x) => ({ key: x.id, label: x.name, value: x.average ?? 0, color: x.color, text: x.average === null ? 'no scores' : `${fixed(x.average)} (${x.scored})` }))} onPick={(id) => drill({ tier: id })} />
      </StatPanel>
      <StatPanel title="You and AniList" about={`Your score against the AniList average, over shows with both. ${crowd.ready ? where : ''}`}>
        {crowd.ready ? (
          <>
            <Scatter pairs={crowd.pairs} onPick={openDetails} />
            <Text style={{ color: t.text }}><Text style={{ fontWeight: '800' }}>{crowd.agreement === null ? '—' : fixed(crowd.agreement, 2)}</Text> <Text style={{ color: t.muted }}>agreement (1 means you rank shows exactly like the crowd, 0 means no link)</Text></Text>
            <Sub>You loved more than the crowd</Sub>
            <ShowList rows={crowd.lovedMore} note={(r) => `you ${r.item.score}, AniList ${fixed(r.crowd)}`} empty="No show you rate 2 points above the crowd." />
            <Sub>You liked less than the crowd</Sub>
            <ShowList rows={crowd.lovedLess} note={(r) => `you ${r.item.score}, AniList ${fixed(r.crowd)}`} empty="No show you rate 2 points below the crowd." />
          </>
        ) : <Muted>Needs {COMMUNITY_MIN} shows with your score and an AniList score; {crowd.count} so far. They load in the background.</Muted>}
      </StatPanel>
      <StatPanel title="Genres that go together" about="Pairs of genres that share the most shows.">
        {pairs.length ? <Bars label="Genre pairs" rows={pairs.map((p) => ({ key: p.pair.join('|'), label: p.pair.join(' + '), value: p.count, text: String(p.count) }))} onPick={(key) => drill({ genre: key.split('|')[0] })} /> : <Muted>Needs three shows sharing the same two genres.</Muted>}
      </StatPanel>
      {[['genre', 'Genres you drop most'], ['studio', 'Studios you drop most'], ['format', 'Formats you drop most']].map(([key, title]) => (
        <StatPanel key={key} title={title} about="Of the shows you finished or dropped (at least 4, at least one dropped).">
          {dropped[key].length ? <Bars label={title} max={1} rows={dropped[key].map((r) => ({ key: String(r.key), label: String(r.key), value: r.rate, text: rate(r) }))} onPick={(k) => drill({ [key]: k, status: 'dropped' })} /> : <Muted>Nothing stands out.</Muted>}
        </StatPanel>
      ))}
    </>
  );
}

function Time({ items, o, queued, drill, stats }) {
  const t = useTheme();
  const byStatus = timeByStatus(items);
  const total = byStatus.reduce((n, s) => n + s.minutes, 0);
  const ranks = rankings(items);
  return (
    <>
      <StatPanel title="Where the time went" about={`${duration(total)} watched, split by status.`}>
        {total ? <Stacked parts={byStatus.map((s) => ({ key: s.key, label: STATUS_LABELS[s.key], value: s.minutes, text: `${duration(s.minutes)} (${percent(s.minutes, total)})`, color: t.status[s.key] }))} />
          : <Muted>Needs the episode length of your shows, which is still loading or unknown.</Muted>}
      </StatPanel>
      <StatPanel title="Still to watch" about={o.backlog.unknown ? `${o.backlog.unknown} of ${o.backlog.shows} have no known length and are not counted.` : 'Everything you have not finished and not dropped.'}>
        <Bars label="Time still to watch" rows={queued.byStatus.map((s) => ({ key: s.key, label: STATUS_LABELS[s.key], value: s.minutes, color: t.status[s.key], text: `${duration(s.minutes)} · ${s.count} ${s.count === 1 ? 'show' : 'shows'}` }))} onPick={(status) => drill({ status })} />
        <Text style={{ color: t.text }}>At one hour a day that is about <Text style={{ fontWeight: '800' }}>{Math.ceil(o.backlog.minutes / 60)} days</Text>.</Text>
      </StatPanel>
      <StatPanel title="Quick starts" about="The shortest shows on Plan to Watch."><ShowList rows={queued.quick} note={(r) => duration(r.minutes)} empty="Nothing on Plan to Watch with a known length." /></StatPanel>
      <StatPanel title="Nearly there" about="Shows you are watching, closest to the end first."><ShowList rows={queued.nearlyDone} note={(r) => `${duration(r.minutes)} left`} empty="Nothing in progress with a known length." /></StatPanel>
      <StatPanel title="Big commitments" about="The longest shows on Plan to Watch."><ShowList rows={queued.long} note={(r) => duration(r.minutes)} empty="Nothing on Plan to Watch with a known length." /></StatPanel>
      <StatPanel title="Longest watched" about="Time you spent on one show."><ShowList rows={ranks.longest} note={(r) => duration(r.minutes)} empty="No show with a known length yet." /></StatPanel>
      <StatPanel title="Quickest finishes" about="Completed shows that took the least time."><ShowList rows={ranks.shortest} note={(r) => duration(r.minutes)} empty="No completed show with a known length yet." /></StatPanel>
      {stats.count > 0 && total > 0 && (
        <StatPanel title="In perspective" about="Only what the numbers support.">
          <Text style={{ color: t.text }}><Text style={{ fontWeight: '800' }}>{Math.round(total / 60)}</Text> hours is {(total / 1440).toFixed(1)} days without sleeping or stopping.</Text>
          <Text style={{ color: t.text }}>An average of <Text style={{ fontWeight: '800' }}>{duration(total / Math.max(1, o.timeKnown))}</Text> per show you started.</Text>
          {o.episodes > 0 && o.minutes > 0 && <Text style={{ color: t.text }}>An average episode of <Text style={{ fontWeight: '800' }}>{fixed(o.minutes / o.episodes, 0)} minutes</Text>.</Text>}
        </StatPanel>
      )}
    </>
  );
}

const when = (text) => new Date(`${text.length === 4 ? `${text}-07-01` : text.length === 7 ? `${text}-15` : text}T12:00:00`)
  .toLocaleDateString(undefined, text.length === 10 ? { day: 'numeric', month: 'short', year: 'numeric' } : text.length === 7 ? { month: 'short', year: 'numeric' } : { year: 'numeric' });
const days = (n) => `${Math.round(n)} ${Math.round(n) === 1 ? 'day' : 'days'}`;

function Dates({ d }) {
  return (
    <>
      <H2b>From your watch dates</H2b>
      <Tiles tiles={[
        ['Finished this year', d.finishedThisYear, `${d.finished} finished shows have a date`],
        ['Days to finish', d.averageDays === null ? '—' : fixed(d.averageDays, 0), d.medianDays === null ? 'needs a start and a finish date' : `on average · median ${days(d.medianDays)}`],
        ['Shows with dates', d.withDates, 'Started or finished, as MyAnimeList or AniList has it'],
      ]} />
      {d.months.some((m) => m.value) && <StatPanel title="Finished per month" about="Completed shows by the month you finished them, over the last two years."><Columns label="Shows finished per month" data={d.months.map((m) => ({ ...m, tip: `${m.key}: ${m.value} finished` }))} labels={8} /></StatPanel>}
      {d.startedMonths.some((m) => m.value) && <StatPanel title="Started per month" about="Shows by the month you started them, over the last two years."><Columns label="Shows started per month" data={d.startedMonths.map((m) => ({ ...m, tip: `${m.key}: ${m.value} started` }))} labels={8} /></StatPanel>}
      <StatPanel title="Recently finished" about="The last completed shows, newest first."><ShowList rows={d.recent.map((item) => ({ item }))} note={(r) => when(r.item.finished)} empty="No finish dates yet." /></StatPanel>
      <StatPanel title="Finished fastest" about="Fewest days from the first to the last episode (shows with more than one episode)."><ShowList rows={d.fastest} note={(r) => days(r.days)} empty="Needs a start and a finish date." /></StatPanel>
      <StatPanel title="Took the longest" about="Most days from start to finish."><ShowList rows={d.slowest} note={(r) => days(r.days)} empty="Needs a start and a finish date." /></StatPanel>
    </>
  );
}
const H2b = ({ children }) => { const t = useTheme(); return <Text accessibilityRole="header" style={{ color: t.text, fontSize: 19, fontWeight: '800', marginTop: 8 }}>{children}</Text>; };

function Activity({ list, items }) {
  const a = useMemo(() => activity(list), [list]);
  const weeks = useMemo(() => heatmap(a.days), [a.days]);
  const d = useMemo(() => dated(items), [items]);
  const watched = d.withDates > 0 && <Dates d={d} />;
  if (!a.dated) return <>{watched}<Panel><Muted>No dated activity yet. It builds up as you rank shows, count episodes and add anime{a.bulkShows ? `; ${a.bulkShows} shows came in with an import and are not counted` : ''}.</Muted></Panel></>;
  const latest = a.months.slice(-24);
  return (
    <>
      {watched}
      <H2b>In this app</H2b>
      <Tiles tiles={[
        ['Active days', a.activeDays], ['Current streak', `${a.current} ${a.current === 1 ? 'day' : 'days'}`, 'Days in a row with something done'],
        ['Longest streak', `${a.longest} ${a.longest === 1 ? 'day' : 'days'}`],
        ['Busiest day', a.busiest ? a.busiest.count : '—', a.busiest && new Date(`${a.busiest.day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })],
      ]} />
      <StatPanel title="The last year" about="Each square is a day; darker means more shows ranked, added or episodes counted."><Heatmap weeks={weeks} /></StatPanel>
      <StatPanel title="Shows added per month" about="The last two years."><Columns label="Shows added per month" data={latest.map((m) => ({ key: m.key, label: m.key.slice(2), value: m.added, tip: `${m.key}: ${m.added} added` }))} labels={8} /></StatPanel>
      <StatPanel title="Episodes counted per month" about="From the episode counter, since it was kept."><Columns label="Episodes counted per month" data={latest.map((m) => ({ key: m.key, label: m.key.slice(2), value: m.episodes, tip: `${m.key}: ${m.episodes} episodes` }))} labels={8} /></StatPanel>
      <StatPanel title="Days of the week" about="When you tend to do things."><Columns label="Activity by weekday" data={a.weekdays.map((n, i) => ({ key: WEEKDAYS[i], label: WEEKDAYS[i], value: n }))} labels={7} /></StatPanel>
      <StatPanel title="Time of day" about="By the hour, in your time."><Columns label="Activity by hour" data={a.hours.map((n, i) => ({ key: String(i), label: String(i), value: n, tip: `${i}:00 to ${i}:59: ${n}` }))} labels={8} /></StatPanel>
      <Muted>{a.bulkShows > 0 && `${a.bulkShows} shows added in bulk (an import) are left out. `}{a.undated > 0 && `${a.undated} shows have no date. `}Activity counts the shows you rank, add and count episodes for.</Muted>
    </>
  );
}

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
function Ranking({ rows: items, spec, credits, drill }) {
  const t = useTheme();
  const { openDetails } = useApp();
  const [sort, setSort] = useState('count');
  const [shown, setShown] = useState(SHOWN);
  const keysOf = KEYS[spec.key];
  const rows = useMemo(() => rankRows(items, (i) => keysOf(i, credits.credits.get(i.id)), sort), [items, keysOf, credits.credits, sort]);
  const loading = spec.credits && credits.total > 0 && credits.done < credits.total;
  return (
    <>
      <Muted>{spec.about}</Muted>
      <Segmented label="Sort by" options={SORTS} value={sort} onChange={(v) => { setSort(v); setShown(SHOWN); }} />
      {loading && <Muted>Loading from AniList: {credits.done} of {credits.total} shows. The rankings fill in as they arrive.</Muted>}
      {spec.credits && credits.failed > 0 && !loading && <Muted>AniList did not answer for {credits.failed} shows; open this tab again later to fill them in.</Muted>}
      {!rows.length ? <Panel><Muted>{loading ? 'Loading…' : sort === 'score' ? `No ${spec.one} has 2 scored shows yet.` : 'Nothing to rank yet.'}</Muted></Panel>
        : rows.slice(0, shown).map((r, n) => (
          <Panel key={r.key} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ color: t.muted, fontWeight: '800', fontSize: 16 }}>#{n + 1}</Text>
              {r.img && <Image source={{ uri: r.img }} style={{ width: 40, height: 40, borderRadius: 20 }} />}
              <View style={{ flex: 1 }}>
                {spec.filter ? <Pressable onPress={() => drill({ [spec.filter]: r.key })} accessibilityRole="button" accessibilityLabel={`Show ${r.name} in the Library`}><Text style={{ color: t.accent, fontWeight: '700', fontSize: 16 }}>{r.name}</Text></Pressable>
                  : <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>{r.name}</Text>}
                {!!r.note && <Muted style={{ fontSize: 12 }}>{r.note}</Muted>}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[['Count', r.count], ['Mean score', r.scored ? fixed(r.mean) : '—'], ['Time watched', r.minutes ? duration(r.minutes) : '—']].map(([k, v]) => (
                <View key={k} style={{ flex: 1 }}><Muted style={{ fontSize: 11 }}>{k}</Muted><Text style={{ color: t.text, fontWeight: '700' }}>{v}</Text></View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              {r.items.slice(0, 5).map((item) => (
                <Pressable key={item.id} onPress={() => openDetails(item.id)} accessibilityLabel={`Details of ${item.title}`}><Cover item={item} style={{ width: 48, height: 68 }} radius={6} badge={false} /></Pressable>
              ))}
              {r.count > 5 && <Muted>+{r.count - 5}</Muted>}
            </View>
          </Panel>
        ))}
      {rows.length > shown && <Button kind="outline" title={`Show more (${rows.length - shown} left)`} onPress={() => setShown((v) => v + SHOWN * 2)} />}
    </>
  );
}

function YearReview({ items, list, user, notify }) {
  const t = useTheme();
  const { openDetails } = useApp();
  const years = useMemo(() => reviewYears(items, list), [items, list]);
  const [year, setYear] = useState(years[0]);
  const r = useMemo(() => yearReview(items, list, year), [items, list, year]);
  const [theme, setTheme] = useState(() => (THEMES[pref.get('image-theme')] ? pref.get('image-theme') : 'midnight'));
  const [busy, setBusy] = useState(false);
  const shot = useRef(null);
  const hours = Math.round(r.minutes / 60);
  const th0 = THEMES[theme];
  const th = { text: th0.ink, muted: th0.soft, panel: th0.card };
  const save = () => {
    setBusy(true);
    savePicture(shot, `anime-${r.year}`).then((how) => notify(how === 'shared' ? `Your ${r.year} picture is ready to share.` : `Your ${r.year} picture is saved.`), (e) => notify(e.message, true)).finally(() => setBusy(false));
  };
  return (
    <>
      {years.length > 1 && <Segmented label="Year" options={years.map((y) => [y, String(y)])} value={year} onChange={setYear} />}
      <Segmented label="Picture colours" options={Object.entries(THEMES).map(([k, x]) => [k, x.name])} value={theme} onChange={(k) => { setTheme(k); pref.set('image-theme', k); }} />
      <Button kind="primary" icon="image" title={busy ? 'Drawing…' : 'Save as picture'} disabled={busy} onPress={save} />
      {/* What "Save as picture" captures: the year in the chosen colours. */}
      <View ref={shot} collapsable={false} style={{ padding: 18, borderRadius: 18, overflow: 'hidden', gap: 10 }}>
        <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100"><Defs><LinearGradient id="yr" x1="0" y1="0" x2="1" y2="1">{th0.bg.map((c, i) => <Stop key={c} offset={i / (th0.bg.length - 1)} stopColor={c} />)}</LinearGradient></Defs><Rect width="100" height="100" fill="url(#yr)" /></Svg>
        <Text style={{ color: th.muted, fontWeight: '600' }}>{user?.name ? `${user.name}'s year in anime` : 'Your year in anime'}</Text>
        <Text style={{ color: th.text, fontSize: 48, fontWeight: '900' }}>{r.year}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[['Shows finished', r.finished, r.started ? `${r.started} started` : ''], ['Episodes', r.episodes, ''], ['Watch time', hours ? `${hours}h` : '—', hours ? `${fixed(r.minutes / 1440)} days` : 'needs episode lengths'], ['Mean score', fixed(r.mean), r.scored ? `${r.scored} scored` : 'nothing scored']].map(([k, v, note]) => (
            <View key={k} style={{ flexBasis: '46%', flexGrow: 1, padding: 10, borderRadius: 12, backgroundColor: th.panel }}>
              <Text style={{ color: th.muted, fontSize: 12 }}>{k}</Text><Text style={{ color: th.text, fontSize: 22, fontWeight: '800' }}>{v}</Text>{!!note && <Text style={{ color: th.muted, fontSize: 11 }}>{note}</Text>}
            </View>
          ))}
        </View>
        {r.best.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {r.best.slice(0, 8).map(({ item, tier }) => (
              <Pressable key={item.id} onPress={() => openDetails(item.id)} accessibilityLabel={`Details of ${item.title}`}>
                <Cover item={item} style={{ width: 66, height: 94 }} radius={7} badge={false} />
                {tier && <View style={{ position: 'absolute', left: 3, bottom: 3, paddingHorizontal: 5, borderRadius: 5, backgroundColor: tier.color }}><Text style={{ color: readable(tier.color), fontWeight: '800', fontSize: 11 }}>{tier.name}</Text></View>}
              </Pressable>
            ))}
          </View>
        )}
        <Text style={{ color: th.muted, fontSize: 11 }}>MyAnimeTierList</Text>
      </View>
      {!r.finished && !r.episodes ? (
        <Panel><Muted>Nothing finished in {r.year} yet. Finish dates come from MyAnimeList or AniList, and episodes you count here are added too.</Muted></Panel>
      ) : (
        <>
          <StatPanel title="Favourites">
            {r.genre && <Fav k="Top genre" v={r.genre[0]} note={`${r.genre[1]} shows`} />}
            {r.studio && <Fav k="Top studio" v={r.studio[0]} note={`${r.studio[1]} shows`} />}
            {r.busiest && <Fav k="Busiest month" v={r.busiest.label} note={`${r.busiest.value} finished`} />}
            {r.moved && <Fav k="Most moved" v={r.moved.item.title} note={`${r.moved.times} times between tiers`} onPress={() => openDetails(r.moved.item.id)} />}
            {r.first && <Fav k="First finished" v={r.first.title} onPress={() => openDetails(r.first.id)} />}
            {r.last && r.last !== r.first && <Fav k="Latest finished" v={r.last.title} onPress={() => openDetails(r.last.id)} />}
          </StatPanel>
          <StatPanel title="Finished per month">
            <Columns label={`Shows finished per month in ${r.year}`} data={r.months.map((m) => ({ ...m, key: m.label, tip: `${m.label}: ${m.value} finished` }))} labels={12} />
          </StatPanel>
        </>
      )}
    </>
  );
}
function Fav({ k, v, note, onPress }) {
  const t = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={{ paddingVertical: 4 }}>
      <Muted style={{ fontSize: 12 }}>{k}</Muted>
      <Text style={{ color: onPress ? t.accent : t.text, fontWeight: '700' }}>{v} {!!note && <Text style={{ color: t.muted, fontWeight: '400' }}>{note}</Text>}</Text>
    </Pressable>
  );
}

export default function Stats() {
  const insets = useSafeAreaInsets();
  const { list, ws, user, notify, drill: open } = useApp();
  const [tab, setTab] = useState('overview');
  const asked = useLocalSearchParams().tab;
  useEffect(() => { if (asked && TABS.some(([k]) => k === asked)) setTab(asked); }, [asked]);
  const [scope, setScope] = useState('all');
  const saved = useMemo(() => Object.values(ws.watchlist).filter((w) => !list.items[w.id]), [ws.watchlist, list.items]);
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
  const drill = (filters) => open(statusScope && !filters.status ? { ...filters, status: scope } : filters);
  const scopeLabel = SCOPES.find(([k]) => k === scope)[1];
  const ranked = tiers.reduce((n, x) => n + x.count, 0);
  const loading = loaded.total > 0 && loaded.done < loaded.total;
  const share = () => Share.share({ message: summaryText(user?.name ?? 'My anime', o, stats, scopeLabel) });
  const timeNote = o.timeOf > o.timeKnown ? `${o.episodes} episodes · ${o.timeKnown} of ${o.timeOf} shows have a known length` : `${o.episodes} episodes`;

  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingTop: insets.top + 12, gap: 12, paddingBottom: 40 }}>
      <H1>Statistics</H1>
      <Muted>Tap a bar, tier, genre or status to see those shows in the Library.</Muted>
      <Button icon="copy" title="Share my numbers" disabled={!items.length} onPress={share} />
      {!all.length ? <Panel><Muted>Nothing to count yet. Import anime on the website, or log in with MyAnimeList.</Muted></Panel> : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}><Segmented label="Section" options={TABS} value={tab} onChange={setTab} /></ScrollView>
          {tab !== 'activity' && tab !== 'year' && <Segmented label="Which shows" options={SCOPES} value={scope} onChange={setScope} />}
          {loading && <Muted>Loading details for your shows: {loaded.done} of {loaded.total}. Time and genres fill in as they arrive.</Muted>}
          {!loading && loaded.failed > 0 && <Muted>Details for {loaded.failed} shows could not be loaded, so they are missing from time and genre figures.</Muted>}
          {tab !== 'activity' && tab !== 'year' && (
            <Tiles tiles={[
              ['Watch time', o.minutes ? duration(o.minutes) : '—', `${fixed(head.days)} days · ${timeNote}`],
              ['Shows', o.shows, `${o.completed} completed · ${o.watching} watching${o.planned ? ` · ${o.planned} planned` : ''}`],
              ['Mean score', fixed(stats.average), stats.count ? `standard deviation ${fixed(stats.deviation)} · ${stats.count} of ${o.total} scored` : 'no scores yet'],
              ['Finish rate', o.finishRate === null ? '—' : `${Math.round(o.finishRate * 100)}%`, o.finishRate === null ? 'nothing finished or dropped' : `${o.completed} finished, ${o.dropped} dropped`],
              ['Still to watch', o.backlog.minutes ? duration(o.backlog.minutes) : '—', `${fixed(head.daysPlanned)} days planned · ${o.backlog.shows} shows${o.backlog.unknown ? ` · ${o.backlog.unknown} without a length` : ''}`],
              ['Ranked', `${ranked} (${percent(ranked, o.total)})`, `${o.total - ranked} unranked`],
            ]} />
          )}
          {tab === 'year' ? <YearReview items={all} list={list} user={user} notify={notify} />
            : !items.length && tab !== 'activity' ? <Panel><Muted>No shows with this status.</Muted></Panel>
              : tab === 'overview' ? <Overview items={items} data={data} list={list} drill={drill} tiers={tiers} />
                : ranking ? <Ranking key={tab} rows={items} spec={ranking} credits={credits} drill={drill} />
                  : tab === 'taste' ? <Taste items={items} tiers={tiers} data={data} drill={drill} stats={stats} crowd={crowd} />
                    : tab === 'time' ? <Time items={items} o={o} queued={queued} drill={drill} stats={stats} />
                      : <Activity list={list} items={all} />}
        </>
      )}
    </ScrollView>
  );
}
