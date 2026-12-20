// Profile, as the website's (src/components/Profile.jsx): who you are, a glance at your numbers, what to do next,
// watching now, AniList recommendations, taste, goals, MyAnimeList figures, achievements, play records, activity,
// comparing with a friend, and the account (logins, sync, export, import, backups, log out).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIMITS, STATUS_LABELS, exportJSON, migrateAny, parseImport } from '../../../shared/schema.js';
import * as api from '../../../src/lib/account.js';
import { anilist } from '../../../src/lib/anilist.js';
import { getSeedLinks } from '../../../src/lib/anilist.js';
import { readCollections, totalIn } from '../../../src/lib/collections.js';
import { compareLists, matchWords, MIN_PAIRS } from '../../../src/lib/compare.js';
import { currentStreak } from '../../../src/lib/games.js';
import { fetchMalList } from '../../../src/lib/mal.js';
import { readSnapshots } from '../../../src/lib/snapshots.js';
import { keyFor, pref } from '../../../src/lib/storage.js';
import { useCards } from '../../../src/lib/useCards.js';
import {
  GOALS, achievements, continueWatching, gameRecords, goalProgress, level, nextUp, parseGoals, recentActivity, staleWatching, tasteFacts,
} from '../../../src/lib/profile.js';
import { breakdown, community, duration, enrich, heatmap, overview, activity as activityOf, scoreStats, summaryText } from '../../../src/lib/watchStats.js';
import { SITE } from '../shims/browser';
import { anilistLogin, malLogin } from '../lib/login';
import { pickText, shareText } from '../lib/files';
import { AniListSheet } from './Login';
import Cover from './Cover';
import Icon from './Icon';
import { Button, H1, Muted, Panel } from './kit';
import { Bars, Heatmap, percent } from './charts';
import { Posters, StatPanel, Tiles, fixed } from './Stats';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const SECTIONS = [['overview', 'Overview'], ['watching', 'Watching'], ['recs', 'Recommended'], ['taste', 'Taste'], ['goals', 'Goals'], ['achievements', 'Achievements'], ['records', 'Records'], ['activity', 'Activity'], ['compare', 'Compare'], ['account', 'Your data']];
const SYNC = { loading: 'Loading your account…', loaded: 'Saved to your account', saved: 'Saved to your account', saving: 'Saving…', dirty: 'Saving soon…', offline: 'Offline: saved on this phone, sent when back online', error: 'Could not save to your account', loggedout: 'Logged out on another device', mergefail: 'Could not combine with the account copy', local: 'Saved on this phone only' };
const ago = (tm, now = Date.now()) => {
  const days = Math.floor((now - tm) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 31) return `${days} days ago`;
  return new Date(tm).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: days > 330 ? 'numeric' : undefined });
};

function Progress({ value, max, label }) {
  const t = useTheme();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max, now: value }} style={{ height: 8, borderRadius: 4, backgroundColor: t.raised, overflow: 'hidden' }}>
      <View style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, height: '100%', backgroundColor: t.accent }} />
    </View>
  );
}

function Head({ children, note }) {
  const t = useTheme();
  return <Text accessibilityRole="header" style={{ color: t.text, fontSize: 21, fontWeight: '800', marginTop: 10 }}>{children} {!!note && <Text style={{ color: t.muted, fontSize: 13, fontWeight: '400' }}>{note}</Text>}</Text>;
}
const Sub = ({ children }) => { const t = useTheme(); return <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, marginTop: 6 }}>{children}</Text>; };

export default function Profile() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { ws, list, user, session, sync, dispatch, notify, drill, openDetails } = useApp();
  const scroller = useRef(null);
  const spots = useRef({});
  const go = (id) => scroller.current?.scrollTo({ y: Math.max(0, (spots.current[id] ?? 0) - 8), animated: true });
  const at = (id) => ({ onLayout: (e) => { spots.current[id] = e.nativeEvent.layout.y; } });

  const [mal, setMal] = useState(null);
  useEffect(() => {
    if (!user?.mal) return undefined;
    let live = true;
    fetch('/api/me?profile=1').then(async (res) => {
      const body = await res.json().catch(() => null);
      if (live) setMal(res.ok && body?.name ? body : { error: body?.error ?? 'MyAnimeList details are unavailable' });
    }, () => live && setMal({ error: 'You are offline' }));
    return () => { live = false; };
  }, [user]);
  const [ani, setAni] = useState(null);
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
  const inTier = useMemo(() => new Set(list.tiers.flatMap((x) => x.items)), [list]);
  const best = (list.tiers[0]?.items ?? []).map((id) => byId.get(id)).filter(Boolean);
  const recent = useMemo(() => list.tiers.flatMap((x) => x.items.map((id) => byId.get(id))).filter((i) => i?.rankedAt).sort((a, b) => b.rankedAt - a.rankedAt).slice(0, 12), [list, byId]);
  const watching = useMemo(() => continueWatching(items), [items]);
  const stale = useMemo(() => staleWatching(items, list), [items, list]);
  const facts = useMemo(() => tasteFacts(items, crowd), [items, crowd]);
  const records = gameRecords((k) => pref.get(k));
  const dailyNow = useMemo(() => { try { return currentStreak(JSON.parse(pref.get('daily'))); } catch { return 0; } }, []);
  const champs = useMemo(() => { try { const c = JSON.parse(pref.get('champions')); return Array.isArray(c) ? c : []; } catch { return []; } }, []);
  const listed = useMemo(() => totalIn(readCollections(pref.get('collections'))), []);
  const all = useMemo(() => achievements({ items, ranked: inTier.size, later: later.length, records, active, listed }), [items, inTier, later.length, active, listed]); // eslint-disable-line react-hooks/exhaustive-deps
  const earned = all.filter((a) => a.earned);
  const groups = [...new Set(all.map((a) => a.group))];
  const feed = useMemo(() => recentActivity(list), [list]);
  const weeks = useMemo(() => heatmap(active.days, Date.now(), 26), [active.days]);

  const unranked = items.filter((i) => !inTier.has(i.id)).length;
  const unscored = items.filter((i) => i.status === 'completed' && !i.score).length;
  const year = new Date().getFullYear();
  const goalsSet = !!parseGoals(pref.get('goals'), year);
  const todo = [
    !items.length && ['Your list is empty', 'Log in with MyAnimeList or AniList to bring in what you have watched.', 'Open the tier list', () => router.navigate('/')],
    stale.length > 0 && [`${stale.length} not moved in 60 days`, `${stale[0].title}${stale.length > 1 ? ` and ${stale.length - 1} more` : ''} still say Watching.`, 'Review them', () => drill({ status: 'watching' })],
    unranked > 0 && [`${unranked} unranked`, 'Drag them into tiers, or tap one and then a tier.', 'Rank them', () => router.navigate('/')],
    unscored > 0 && [`${unscored} finished without a score`, 'Scores make your recommendations better.', 'Score them', () => drill({ score: 'none', status: 'completed' })],
    later.length > 0 && [`${later.length} waiting to be watched`, `Next up: ${later[0].title}`, 'See the queue', () => drill({ status: 'plan_to_watch' })],
    !goalsSet && items.length > 0 && [`No goals for ${year}`, 'A target makes the year easier to track.', 'Set goals', () => go('goals')],
  ].filter(Boolean).slice(0, 5);

  const share = () => Share.share({ message: summaryText(user?.name ?? 'My anime', o, stats, 'Everything') });
  const s = mal?.statistics;
  const since = mal?.joined ? new Date(mal.joined).getFullYear() : null;
  const rows = (dimension, take = 8) => breakdown(items, dimension, 'count').sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key))).slice(0, take)
    .map((r) => ({ key: String(r.key), label: dimension === 'decade' ? `${r.key}s` : String(r.key), value: r.count, text: `${r.count}${r.average ? ` · ${r.average.toFixed(1)}` : ''}` }));
  const picture = user?.picture ?? ani?.avatar?.large;

  return (
    <ScrollView ref={scroller} contentContainerStyle={{ padding: 12, paddingTop: insets.top + 12, gap: 12, paddingBottom: 48 }}>
      <Panel style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          {picture ? <Image source={{ uri: picture }} style={{ width: 64, height: 64, borderRadius: 32 }} accessibilityIgnoresInvertColors /> : <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}><Icon name="user" size={30} color="#fff" /></View>}
          <View style={{ flex: 1 }}>
            <H1>{user?.name ?? 'Guest'}</H1>
            <Text style={{ color: t.accent, fontWeight: '700', marginTop: -8 }}>{lvl.title}</Text>
          </View>
        </View>
        {lvl.next && <><Progress value={Math.round(lvl.progress * 100)} max={100} label={`Progress to ${lvl.next}`} /><Muted style={{ fontSize: 12 }}>{lvl.remaining} more {lvl.remaining === 1 ? 'show' : 'shows'} to {lvl.next}</Muted></>}
        {since && <Muted>On MyAnimeList since {since} ({Math.max(0, year - since)} years){mal.location ? ` · ${mal.location}` : ''}</Muted>}
        {user?.ani && <Muted>AniList: {user.ani.name}{aniSince ? ` · since ${aniSince}` : ''}{aniStats ? ` · ${aniStats.count} anime · ${(aniStats.minutesWatched / 1440).toFixed(1)} days · mean score ${aniStats.meanScore ? (aniStats.meanScore / 10).toFixed(1) : '–'}` : ''}</Muted>}
        <Muted>{SYNC[sync.status] ?? sync.status}{sync.detail ? ` (${sync.detail})` : ''}</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {user?.mal && <Button small icon="external" title="MyAnimeList profile" onPress={() => Linking.openURL(`https://myanimelist.net/profile/${encodeURIComponent(user.mal.name)}`)} />}
          {user?.ani && <Button small icon="external" title="AniList profile" onPress={() => Linking.openURL(`https://anilist.co/user/${encodeURIComponent(user.ani.name)}`)} />}
          <Button small icon="copy" title="Share my summary" disabled={!items.length} onPress={share} />
          {!user && <Button small kind="primary" title="Log in" onPress={session.signIn} />}
        </View>
      </Panel>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {SECTIONS.map(([id, label]) => (
          <Pressable key={id} onPress={() => go(id)} accessibilityRole="button" style={{ paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, backgroundColor: t.raised }}>
            <Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View {...at('overview')} style={{ gap: 10 }}>
        <Head>At a glance</Head>
        <Tiles tiles={[
          ['Watch time', o.minutes ? duration(o.minutes) : '–', `${o.episodes} episodes${o.timeOf > o.timeKnown ? ` · ${o.timeKnown} of ${o.timeOf} shows with a known length` : ''}`, () => router.navigate('/stats')],
          ['Shows', o.shows, `${o.completed} completed · ${o.watching} watching${o.planned ? ` · ${o.planned} planned` : ''}`, () => drill({})],
          ['Ranked', `${inTier.size} (${percent(inTier.size, items.length)})`, `${unranked} unranked`, () => drill({ ranked: 'yes' })],
          ['Mean score', fixed(stats.average), stats.count ? `${stats.count} scored · median ${fixed(stats.median, stats.median % 1 ? 1 : 0)}` : 'no scores yet'],
          ['Day streak', active.current, `longest ${active.longest} · ${active.activeDays} active days`, () => go('activity')],
          ['Still to watch', o.backlog.minutes ? duration(o.backlog.minutes) : '–', `${o.backlog.shows} shows`, () => drill({ status: 'plan_to_watch' })],
        ]} />
        {loaded.total > 0 && loaded.done < loaded.total && <Muted>Loading details: {loaded.done} of {loaded.total}. Watch time and taste fill in as they arrive.</Muted>}
        <Sub>What next</Sub>
        {todo.map(([head, about, action, run]) => (
          <Panel key={head} style={{ gap: 6 }}>
            <Text style={{ color: t.text, fontWeight: '700' }}>{head}</Text><Muted>{about}</Muted>
            <Button small title={action} onPress={run} style={{ alignSelf: 'flex-start' }} />
          </Panel>
        ))}
      </View>

      <View {...at('watching')} style={{ gap: 10 }}>
        <Head note={watching.length ? `${watching.length} in progress` : undefined}>Watching now</Head>
        {watching.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {watching.map(({ item, progress, episodes, share: part }) => (
              <Pressable key={item.id} onPress={() => openDetails(item.id)} accessibilityLabel={`Details of ${item.title}`} style={{ width: 96, gap: 4 }}>
                <Cover item={item} style={{ width: 96, height: 136 }} radius={10} />
                {part !== null && <Progress value={progress} max={episodes} label={`${item.title}: episode ${progress} of ${episodes}`} />}
                <Muted style={{ fontSize: 12 }}>{episodes ? `Ep ${progress} of ${episodes}` : `Ep ${progress}`}</Muted>
              </Pressable>
            ))}
          </ScrollView>
        ) : <Panel><Muted>Nothing is marked as Watching.</Muted></Panel>}
        {later.length > 0 && <><Sub>Up next <Text style={{ color: t.muted, fontWeight: '400' }}>from Plan to Watch</Text></Sub><Posters items={later.slice(0, 12)} /></>}
      </View>

      <View {...at('recs')} style={{ gap: 10 }}>
        <Head note="From the shows you scored highest">Recommended by AniList users</Head>
        <AniRecs items={items} have={new Set([...Object.keys(list.items), ...Object.keys(ws.watchlist)])} />
      </View>

      <View {...at('taste')} style={{ gap: 10 }}>
        <Head note="from your list and what is known about each show">Your taste</Head>
        {facts.length > 0 ? (
          <Tiles tiles={facts.map((f) => [f.label, f.value, f.detail, f.filter ? () => drill(f.filter) : undefined])} />
        ) : <Panel><Muted>Taste appears once your shows have genres, years and scores. They load in the background.</Muted></Panel>}
        {rows('genre').length > 0 && <StatPanel title="Favourite genres"><Bars label="Favourite genres" rows={rows('genre')} onPick={(genre) => drill({ genre })} /></StatPanel>}
        {rows('studio').length > 0 && <StatPanel title="Favourite studios"><Bars label="Favourite studios" rows={rows('studio')} onPick={(studio) => drill({ studio })} /></StatPanel>}
        {rows('decade').length > 0 && <StatPanel title="Eras"><Bars label="Eras" rows={rows('decade', 6)} onPick={(decade) => drill({ decade })} /></StatPanel>}
        {stats.count > 0 && <StatPanel title="How you score"><Bars label="Scores" rows={[...Array(10)].map((_, i) => 10 - i).map((n) => { const c = items.filter((i) => i.score === n).length; return { key: String(n), label: String(n), value: c, text: String(c) }; })} onPick={(n) => drill({ score: `=${n}` })} /></StatPanel>}
        {best.length > 0 && <><Sub>Hall of fame <Text style={{ color: t.muted, fontWeight: '400' }}>your top tier</Text></Sub><Posters items={best.slice(0, 24)} /></>}
        {recent.length > 0 && <><Sub>Recently ranked</Sub><Posters items={recent} /></>}
        <Button kind="outline" icon="right" title="All the numbers are in Statistics" onPress={() => router.navigate('/stats')} />
      </View>

      <View {...at('goals')} style={{ gap: 10 }}>
        <Head>Goals for {year}</Head>
        <Goals list={list} notify={notify} />
      </View>

      {user?.mal && (
        <View style={{ gap: 10 }}>
          <Head>On MyAnimeList</Head>
          {!mal && <Muted>Loading your MyAnimeList details…</Muted>}
          {mal?.error && <Text style={{ color: t.danger }}>{mal.error}</Text>}
          {s && (
            <>
              <Tiles tiles={[
                ['Days watched', s.days], ['Episodes', s.episodes, s.episodes !== o.episodes ? `${o.episodes} counted here` : undefined],
                ['Mean score', s.meanScore || '–', stats.average ? `${fixed(stats.average)} here` : undefined],
                ['Shows', s.items, `${items.length} here`], ['Rewatched', s.rewatched],
              ]} />
              <Panel><Bars label="Status on MyAnimeList" rows={Object.entries(STATUS_LABELS).map(([key, label]) => ({ key, label, value: s.statuses[key] ?? 0, text: String(s.statuses[key] ?? 0), color: t.status[key] }))} max={Math.max(1, ...Object.values(s.statuses).map((n) => n ?? 0))} /></Panel>
              {s.items !== items.length && <Muted>MyAnimeList has {s.items} shows and this list has {items.length}. Your list follows MyAnimeList on its own; open the app again to bring them level.</Muted>}
            </>
          )}
        </View>
      )}

      <View {...at('achievements')} style={{ gap: 10 }}>
        <Head note={`${earned.length} of ${all.length}`}>Achievements</Head>
        {nextUp(all).length > 0 && (
          <>
            <Sub>Closest to earning</Sub>
            {nextUp(all).map((a) => <Badge key={a.name} a={a} />)}
          </>
        )}
        {groups.map((g) => (
          <View key={g} style={{ gap: 8 }}>
            <Sub>{g} <Text style={{ color: t.muted, fontWeight: '400' }}>{all.filter((a) => a.group === g && a.earned).length} of {all.filter((a) => a.group === g).length}</Text></Sub>
            {all.filter((a) => a.group === g).map((a) => <Badge key={a.name} a={a} />)}
          </View>
        ))}
      </View>

      <View {...at('records')} style={{ gap: 10 }}>
        <Head>Play records</Head>
        {records.daily + records.champions + records.blind + records.higherLower + records.episodes + records.guess > 0 ? (
          <Tiles tiles={[
            records.champions > 0 && ['Tournaments won', records.champions],
            dailyNow > 0 && ['Daily pick streak', `${dailyNow} ${dailyNow === 1 ? 'day' : 'days'}`, 'going now'],
            records.daily > 0 && ['Best daily streak', `${records.daily} days`],
            records.blind > 0 && ['Best blind match', `${records.blind}%`, 'with your tiers'],
            records.higherLower > 0 && ['Higher or lower', records.higherLower, 'best streak'],
            records.episodes > 0 && ['Episode quiz', records.episodes, 'best score'],
            records.guess > 0 && ['Guess the show', records.guess, 'best points'],
          ]} />
        ) : <Panel><Muted>Play a game and your records will be kept here.</Muted></Panel>}
        {champs.length > 0 && (
          <Panel style={{ gap: 8 }}>
            <Sub>Hall of champions</Sub>
            {champs.slice(0, 6).map((c) => (
              <View key={c.at} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <Cover item={c} style={{ width: 40, height: 57 }} radius={6} badge={false} />
                <View style={{ flex: 1 }}><Text style={{ color: t.text, fontWeight: '700' }}>{c.title}</Text><Muted style={{ fontSize: 12 }}>{[`${c.size} titles`, c.theme, new Date(c.at).toLocaleDateString()].filter(Boolean).join(' · ')}</Muted></View>
              </View>
            ))}
          </Panel>
        )}
      </View>

      <View {...at('activity')} style={{ gap: 10 }}>
        <Head>Recent activity</Head>
        {active.dated > 0 && <Panel><Heatmap weeks={weeks} /></Panel>}
        {feed.length > 0 ? (
          <Panel style={{ gap: 2 }}>
            {feed.map((e, n) => (
              <Pressable key={`${e.id}${e.t}${n}`} onPress={() => openDetails(e.id)} accessibilityRole="button" style={{ paddingVertical: 6 }}>
                <Text style={{ color: t.accent, fontWeight: '600' }}>{e.title}</Text>
                <Muted style={{ fontSize: 13 }}>{e.text} · {ago(e.t)}</Muted>
              </Pressable>
            ))}
          </Panel>
        ) : <Panel><Muted>Nothing recorded yet. Ranking shows, counting episodes and adding anime all show up here.</Muted></Panel>}
      </View>

      <View {...at('compare')} style={{ gap: 10 }}>
        <Head>Compare with a friend</Head>
        <Compare items={items} saved={new Set(Object.keys(ws.watchlist))} />
      </View>

      <View {...at('account')} style={{ gap: 10 }}>
        <Head>Account and data</Head>
        {user && <Logins user={user} session={session} notify={notify} />}
        <YourData ws={ws} user={user} dispatch={dispatch} notify={notify} />
        <Button icon="external" title="Open the website" onPress={() => Linking.openURL(SITE)} />
        {user ? <Button kind="danger" title="Log out" onPress={() => Alert.alert('Log out?', 'Your list stays in your account and on the website.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: () => session.logout() }])} />
          : <Button kind="primary" title="Log in" onPress={session.signIn} />}
      </View>
    </ScrollView>
  );
}

function Badge({ a }) {
  const t = useTheme();
  return (
    <Panel style={{ gap: 6, opacity: a.earned ? 1 : 0.85, borderColor: a.earned ? t.accent : t.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name={a.earned ? 'star' : 'starOutline'} size={16} color={a.earned ? t.accent : t.muted} /><Text style={{ color: t.text, fontWeight: '700' }}>{a.name}</Text></View>
      <Muted style={{ fontSize: 13 }}>{a.how}</Muted>
      <Progress value={Math.min(a.have, a.need)} max={a.need} label={`${a.name} progress`} />
      <Muted style={{ fontSize: 12 }}>{Math.min(a.have, a.need)} / {a.need}</Muted>
    </Panel>
  );
}

function Goals({ list, notify }) {
  const t = useTheme();
  const year = new Date().getFullYear();
  const [saved, setSaved] = useState(() => parseGoals(pref.get('goals'), year));
  const [draft, setDraft] = useState(() => Object.fromEntries(GOALS.map(([k]) => [k, String(saved?.[k] ?? '')])));
  const [editing, setEditing] = useState(false);
  const rows = useMemo(() => goalProgress(list, saved), [list, saved]);
  const save = () => {
    const next = { year };
    for (const [k] of GOALS) {
      const n = Number(draft[k]);
      if (draft[k] !== '' && (!Number.isInteger(n) || n < 1 || n > 99999)) return notify('Goals are whole numbers from 1 to 99999', true);
      if (draft[k] !== '') next[k] = n;
    }
    const has = GOALS.some(([k]) => next[k]);
    pref.set('goals', has ? JSON.stringify(next) : '');
    setSaved(has ? next : null);
    setEditing(false);
    notify(has ? `Goals for ${year} saved` : 'Goals cleared');
  };
  const wording = { done: 'Reached', ahead: 'Ahead of pace', 'on pace': 'On pace', behind: 'Behind pace' };
  return (
    <>
      {rows.map((g) => (
        <Panel key={g.key} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: t.text, fontWeight: '700' }}>{g.label}</Text><Text style={{ color: t.text }}>{g.value} of {g.target}</Text></View>
          <Progress value={g.value} max={g.target} label={g.label} />
          <Muted style={{ fontSize: 12 }}>{wording[g.state]}{g.state !== 'done' && g.perWeek > 0 ? ` · about ${g.perWeek} a week from now to make it` : ''}{g.state !== 'done' && g.projected !== null ? ` · at this rate ${g.projected} by the end of the year` : ''}</Muted>
        </Panel>
      ))}
      {editing || !rows.length ? (
        <Panel style={{ gap: 8 }}>
          <Text style={{ color: t.text, fontWeight: '700' }}>{rows.length ? 'Change my goals' : `Set goals for ${year}`}</Text>
          {GOALS.map(([k, label]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <Text style={{ color: t.text, flex: 1 }}>{label}</Text>
              <TextInput value={draft[k]} onChangeText={(v) => setDraft({ ...draft, [k]: v })} keyboardType="number-pad" placeholder="No goal" placeholderTextColor={t.muted} accessibilityLabel={label}
                style={{ width: 110, height: 40, borderRadius: 10, paddingHorizontal: 10, backgroundColor: t.raised, color: t.text }} />
            </View>
          ))}
          <Button kind="primary" title="Save goals" onPress={save} />
          <Muted style={{ fontSize: 12 }}>Counted from what you track here this year: the last episode of a show, episodes counted, and shows you rank. Goals follow your account.</Muted>
        </Panel>
      ) : <Button kind="outline" title="Change my goals" onPress={() => setEditing(true)} />}
    </>
  );
}

/** What AniList users recommend most across your favourite shows, leaving out what you already have. */
function pickRecommendations(links, have, take = 12) {
  const map = new Map();
  links.forEach(({ seed, liked }) => {
    liked.forEach((show, rank) => {
      if (!show || have.has(show.id)) return;
      const r = map.get(show.id) ?? { show, from: [], weight: 0 };
      if (!r.from.includes(seed.title)) r.from.push(seed.title);
      r.weight += 6 - Math.min(rank, 5);
      map.set(show.id, r);
    });
  });
  return [...map.values()].sort((a, b) => b.from.length - a.from.length || b.weight - a.weight).slice(0, take);
}

function AniRecs({ items, have }) {
  const t = useTheme();
  const { openDetails } = useApp();
  const seeds = useMemo(() => items.filter((i) => i.status === 'completed' && i.score >= 8).sort((a, b) => b.score - a.score).slice(0, 15).map((i) => i.id), [items]);
  const [state, setState] = useState({ status: 'loading', rows: [] });
  const key = seeds.join(',');
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    getSeedLinks(key.split(',')).then((links) => live && setState({ status: 'ok', rows: pickRecommendations(links, have) }), () => live && setState({ status: 'error', rows: [] }));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!key) return <Panel><Muted>Score some finished shows 8 or more to get recommendations.</Muted></Panel>;
  if (state.status === 'loading') return <Muted>Asking AniList…</Muted>;
  if (state.status === 'error') return <Panel><Muted>AniList did not answer. Try again later.</Muted></Panel>;
  if (!state.rows.length) return <Panel><Muted>You already have everything AniList users recommend for your favourites.</Muted></Panel>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {state.rows.map(({ show, from }) => (
        <Pressable key={show.id} onPress={() => openDetails(show.id)} accessibilityLabel={`Details of ${show.title}`} style={{ width: 110, gap: 3 }}>
          <Cover item={show} style={{ width: 110, height: 156 }} radius={10} />
          <Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }} numberOfLines={2}>{show.title}</Text>
          <Muted style={{ fontSize: 11, lineHeight: 15 }} numberOfLines={3}>Because you liked {from.slice(0, 2).join(' and ')}{from.length > 2 ? ` and ${from.length - 2} more` : ''}</Muted>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const USERNAME = /^[A-Za-z0-9_-]{2,16}$/;
function Compare({ items, saved }) {
  const t = useTheme();
  const { openDetails } = useApp();
  const [name, setName] = useState('');
  const [state, setState] = useState({ status: 'idle' });
  const run = async () => {
    const who = name.trim();
    if (!USERNAME.test(who)) return setState({ status: 'error', message: 'A MyAnimeList username has 2 to 16 letters, numbers, dashes or underscores.' });
    setState({ status: 'loading', message: 'Loading their list…' });
    try {
      const theirs = await fetchMalList(who, (message) => setState({ status: 'loading', message }));
      setState({ status: 'ready', who, result: compareLists(items, theirs, saved) });
    } catch (error) { setState({ status: 'error', message: error.message }); }
  };
  const { result, who } = state;
  const shows = (title, rows, pair, note) => (rows.length > 0 && (
    <Panel key={title} style={{ gap: 6 }}>
      <Text style={{ color: t.text, fontWeight: '700' }}>{title}</Text>
      {!!note && <Muted style={{ fontSize: 12 }}>{note}</Muted>}
      {rows.map((r) => {
        const item = pair ? r.item : r;
        return (
          <Pressable key={item.id} onPress={() => openDetails(item.id)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 3 }}>
            <Cover item={item} style={{ width: 34, height: 48 }} radius={5} badge={false} />
            <Text style={{ color: t.text, flex: 1 }} numberOfLines={2}>{item.title}</Text>
            <Muted style={{ fontSize: 12 }}>{pair ? `You ${r.mine} · them ${r.theirs}` : `Scored ${item.score}`}</Muted>
          </Pressable>
        );
      })}
    </Panel>
  ));
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={name} maxLength={16} onChangeText={setName} onSubmitEditing={run} autoCapitalize="none" autoCorrect={false} placeholder="Their MyAnimeList username" placeholderTextColor={t.muted} accessibilityLabel="Friend's MyAnimeList username"
          style={{ flex: 1, height: 44, borderRadius: 999, paddingHorizontal: 16, backgroundColor: t.raised, color: t.text }} />
        <Button kind="primary" title={state.status === 'loading' ? 'Comparing…' : 'Compare'} disabled={!name.trim() || state.status === 'loading'} onPress={run} />
      </View>
      <Muted style={{ fontSize: 12 }}>Works with any public MyAnimeList list. Nothing about them is saved.</Muted>
      {state.status === 'loading' && <Muted>{state.message}</Muted>}
      {state.status === 'error' && <Text style={{ color: t.danger }}>{state.message}</Text>}
      {result && (
        <>
          <Panel style={{ gap: 4 }}>
            {result.match === null
              ? <><Text style={{ color: t.text, fontSize: 30, fontWeight: '900' }}>–</Text><Muted>{result.pairs < MIN_PAIRS ? `Only ${result.pairs} shared and scored shows. ${MIN_PAIRS} are needed for a taste match.` : ''}</Muted></>
              : <><Text style={{ color: t.text, fontSize: 30, fontWeight: '900' }}>{result.match}%</Text><Text style={{ color: t.text, fontWeight: '700' }}>{matchWords(result.match)}</Text><Muted>from {result.pairs} shows you both scored</Muted></>}
            <Muted style={{ fontSize: 12 }}>You both watched {result.shared} · you {result.mineCount} · {who} {result.theirCount}</Muted>
          </Panel>
          {shows('You both love', result.bothLove, true)}
          {shows('Furthest apart', result.apart, true, 'Scores at least 3 points apart.')}
          {shows(`${who} loved, you have not seen`, result.forMe, false)}
          {shows(`You loved, ${who} has not seen`, result.forThem, false)}
          {!result.bothLove.length && !result.apart.length && !result.forMe.length && !result.forThem.length && <Muted>Nothing stands out yet.</Muted>}
        </>
      )}
    </>
  );
}

const SITES = [['mal', 'MyAnimeList'], ['ani', 'AniList']];
export function Logins({ user, session, notify }) {
  const t = useTheme();
  const [aniOpen, setAniOpen] = useState(false);
  const link = async (kind) => {
    if (kind === 'ani') return setAniOpen(true);
    const r = await malLogin(true).catch(() => 'failed');
    if (r === 'ok') session.refresh(); else if (r === 'failed') notify('Could not link MyAnimeList.', true);
  };
  const linkAni = async (token) => { setAniOpen(false); const r = await anilistLogin(token, true); if (r === 'ok') session.refresh(); else notify(r, true); };
  const unlink = (kind) => Alert.alert(`Unlink ${kind === 'mal' ? 'MyAnimeList' : 'AniList'}?`, 'The two lists stop being kept the same, and that login no longer opens this account. Nothing is deleted on either site.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Unlink', style: 'destructive', onPress: async () => { const res = await api.unlinkLogin(kind).catch(() => null); if (res?.status === 200) session.refresh(); else notify(res?.body?.error ?? 'Could not unlink. Try again.', true); } },
  ]);
  return (
    <Panel style={{ gap: 8 }}>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>Logins</Text>
      {SITES.map(([kind, label]) => {
        const who = user[kind];
        return (
          <View key={kind} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, gap: 8 }}>
            <Text style={{ color: t.text, fontWeight: '600', flex: 1 }}>{label} <Text style={{ color: t.muted, fontWeight: '400' }}>{who ? `· ${who.name}` : '· not linked'}</Text></Text>
            {who && user.main === kind && <Muted style={{ fontSize: 12 }}>Main login</Muted>}
            {who && user.main !== kind && <Button small title="Unlink" onPress={() => unlink(kind)} />}
            {!who && <Button small kind="primary" title={`Link ${label}`} onPress={() => link(kind)} />}
          </View>
        );
      })}
      <Muted style={{ fontSize: 12 }}>{user.mal && user.ani ? 'Your MyAnimeList and AniList lists are kept the same: a change on either site, or here, reaches the other. Either login opens this account.' : 'Link the other site to log in with either one and keep both lists the same.'}</Muted>
      <AniListSheet open={aniOpen} onToken={linkAni} onClose={() => setAniOpen(false)} />
    </Panel>
  );
}

function YourData({ ws, user, dispatch, notify }) {
  const t = useTheme();
  const [remote, setRemote] = useState(null);
  const listId = Object.keys(ws.lists)[0];
  const add = (lists) => dispatch({ type: 'addShows', listId, lists });
  const local = readSnapshots(keyFor(user?.id));
  const restore = (w) => {
    const lists = w ? Object.values(w.lists).filter((l) => Object.keys(l.items).length) : [];
    if (!lists.length) return notify('That backup holds no anime', true);
    add(lists);
    notify('Added back everything missing from that backup');
  };
  const doImport = async () => {
    try {
      const text = await pickText(LIMITS.importBytes);
      if (text === null) return;
      const lists = parseImport(text);
      const count = lists.reduce((n, l) => n + Object.keys(l.items).length, 0);
      Alert.alert('Import into your tier list', `${count} anime. Shows you already have keep their place.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Import', onPress: () => { add(lists); notify('Imported'); } }]);
    } catch (error) { notify(`Import failed: ${error.message}`, true); }
  };
  const refresh = async () => {
    const { status, body } = await api.listBackups().catch(() => ({ status: 0 }));
    if (status === 200) setRemote(body.backups); else notify(body?.error ?? 'Could not load account backups', true);
  };
  const row = (at, count, load) => (
    <View key={at} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 4 }}>
      <Text style={{ color: t.text, flex: 1, fontSize: 13 }}>{new Date(at).toLocaleString()} · {count} anime</Text>
      <Button small title="Add back missing" onPress={async () => restore(migrateAny(await load()))} />
    </View>
  );
  return (
    <Panel style={{ gap: 8 }}>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>Your data</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button icon="download" title="Export" onPress={() => shareText('anime-tier-list.json', exportJSON(ws)).catch((e) => notify(e.message, true))} />
        <Button title="Import JSON" onPress={doImport} />
      </View>
      <Text style={{ color: t.text, fontWeight: '700', marginTop: 6 }}>Backups on this phone</Text>
      {local.length ? local.map((s) => row(s.at, s.items, () => s.workspace)) : <Muted>No snapshots yet.</Muted>}
      <Text style={{ color: t.text, fontWeight: '700', marginTop: 6 }}>Backups in your account</Text>
      {!user ? <Muted>Log in to use account backups.</Muted> : (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small title="Show backups" onPress={refresh} />
            <Button small title="Back up now" onPress={async () => {
              const { status, body } = await api.backupNow().catch(() => ({ status: 0 }));
              if (status !== 200) return notify(body?.error ?? 'Backup failed', true);
              notify('Backed up what your account holds');
              refresh();
            }} />
          </View>
          {remote && (remote.length ? remote.map((b) => row(b.at, b.items, async () => (await api.getBackup(b.id)).body?.workspace)) : <Muted>No account backups yet.</Muted>)}
        </>
      )}
    </Panel>
  );
}
