// Seasonal, as the website's (src/components/Seasonal.jsx): any season, continuing your shows, posters, a weekly
// airing schedule or details; filters, search, sorting, and the Watch later shelf.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { getSeason, toItem } from '../../../src/lib/anilist.js';
import { SEASONS, airingDays, currentSeason, genreTaste, shiftSeason, tasteMatch, until } from '../../../src/lib/season.js';
import { KINDS } from '../../../src/lib/shelves.js';
import { pref } from '../../../src/lib/storage.js';
import Cover from './Cover';
import { Button, Check, Muted, Panel, Picker, Search, Strip } from './kit';
import { Segmented } from './charts';
import { words } from './Details';
import { Grid, Poster, Row, ShowActions, trailer } from './shows';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const SORTS = {
  popularity: ['Popularity', (a, b) => (b.alPopularity ?? 0) - (a.alPopularity ?? 0)],
  match: ['Best for you', (a, b) => (b.match ?? -1) - (a.match ?? -1) || (b.alPopularity ?? 0) - (a.alPopularity ?? 0)],
  score: ['Score', (a, b) => (b.anilistScore ?? 0) - (a.anilistScore ?? 0)],
  next: ['Next episode', (a, b) => (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity)],
  title: ['Title', (a, b) => a.title.localeCompare(b.title)],
};
const VIEWS = { posters: 'Posters', schedule: 'Schedule', details: 'Details' };
const AIRING = [['RELEASING', 'Airing'], ['NOT_YET_RELEASED', 'Upcoming'], ['FINISHED', 'Finished']];
const NONE = { airing: '', format: '', genre: '', studio: '' };
const clock = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const nextLine = (show) => show.next && until(show.next.at) !== 'aired' && `Ep ${show.next.episode} ${until(show.next.at)}`;

export default function Seasonal({ header }) {
  const t = useTheme();
  const { ws, list, openDetails } = useApp();
  const [tab, setTab] = useState('season');
  const [view, setView] = useState(() => (VIEWS[pref.get('season-view')] ? pref.get('season-view') : 'posters'));
  const [at, setAt] = useState(() => currentSeason());
  const [pages, setPages] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState({ status: 'loading', shows: [] });
  const [filters, setFilters] = useState(NONE);
  const [query, setQuery] = useState('');
  const [fresh, setFresh] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useState('popularity');
  const go = (next) => { setAt(next); setPages(1); setRefresh(0); setResult({ status: 'loading', shows: [] }); };

  useEffect(() => {
    let live = true;
    setResult((r) => ({ ...r, status: 'loading' }));
    (async () => {
      const shows = new Map();
      let more = false;
      for (let page = 1; page <= pages; page++) {
        const data = await getSeason(at.season, at.year, page, refresh > 0);
        for (const s of data.shows) shows.set(s.id, s);
        more = data.more;
        if (!more) break;
      }
      if (live) setResult({ status: 'ok', shows: [...shows.values()], more });
    })().catch((e) => live && setResult((r) => ({ ...r, status: 'error', error: e.message })));
    return () => { live = false; };
  }, [at, pages, refresh]);

  const taste = genreTaste(Object.values(list.items));
  const all = result.shows.map((s) => {
    const earlier = s.follows?.map((id) => list.items[id]).find((it) => it && it.status !== 'dropped' && it.status !== 'plan_to_watch');
    return { ...s, match: tasteMatch(taste, s.genres), sequelTo: earlier?.title };
  });
  const has = (s) => !!list.items[s.id] || !!ws.watchlist[s.id];
  const q = query.trim().toLowerCase();
  const shown = all
    .filter((s) => (!filters.airing || s.airing === filters.airing) && (!filters.format || s.format === filters.format)
      && (!filters.genre || s.genres.includes(filters.genre)) && (!filters.studio || s.studio === filters.studio)
      && (!q || [s.title, ...(s.altTitles ?? [])].some((x) => x.toLowerCase().includes(q)))
      && (!fresh || !has(s)) && (!onlyMine || has(s) || s.sequelTo))
    .sort(SORTS[sort][1]);
  const continuing = all.filter((s) => s.sequelTo && !list.items[s.id]).sort(SORTS.popularity[1]);
  const options = (values) => [...new Set(values)].filter(Boolean).sort();
  const watchlist = Object.values(ws.watchlist).sort((a, b) => b.at - a.at);
  const now = currentSeason();
  const narrowed = fresh || onlyMine || Object.values(filters).some(Boolean);
  const filtered = q || fresh || onlyMine || Object.values(filters).some(Boolean);
  const days = view === 'schedule' ? airingDays(shown) : [];
  const stats = [['shows', all.length], ['airing now', all.filter((s) => s.airing === 'RELEASING').length], ['continue yours', continuing.length], ['listed or saved', all.filter(has).length]];
  const poster = (s, w) => <Poster key={s.id} show={s} width={w} toItem={toItem} why={s.sequelTo ? `Continues ${s.sequelTo}` : [s.studio, ...s.genres.slice(0, 2)].filter(Boolean).join(' · ')}
    tags={[s.match >= 50 && `${s.match}% your taste`, s.story && KINDS[s.story], nextLine(s)]} />;
  const years = Array.from({ length: Math.max(now.year + 2, at.year) - Math.min(1960, at.year) + 1 }, (_, i) => Math.max(now.year + 2, at.year) - i);

  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 40 }}>
      {header}
      <Panel style={{ gap: 8 }}>
        <Text style={{ color: t.text, fontSize: 24, fontWeight: '900' }}>{words(at.season)} {at.year}{at.season === now.season && at.year === now.year ? <Text style={{ color: t.ok, fontSize: 13 }}>  On now</Text> : null}</Text>
        {result.status === 'ok' && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {stats.map(([label, n]) => <View key={label} style={{ alignItems: 'center' }}><Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>{n}{label === 'shows' && result.more ? '+' : ''}</Text><Muted style={{ fontSize: 11 }}>{label}</Muted></View>)}
          </View>
        )}
        <Strip>
          <Button small icon="left" title="Previous" onPress={() => go(shiftSeason(at, -1))} />
          <Picker label="Season" any={null} value={at.season} options={SEASONS.map((s) => [s, words(s)])} onChange={(season) => go({ ...at, season })} />
          <Picker label="Year" any={null} value={at.year} options={years.map((y) => [y, String(y)])} onChange={(y) => go({ ...at, year: Number(y) })} />
          <Button small title="Next" onPress={() => go(shiftSeason(at, 1))} />
          <Button small title="Current season" onPress={() => go(now)} />
          <Button small icon="refresh" title="Refresh" onPress={() => setRefresh((r) => r + 1)} />
        </Strip>
      </Panel>
      <Segmented label="View" options={[['season', 'Season'], ['watch', `Watch later (${watchlist.length})`]]} value={tab} onChange={setTab} />
      {tab === 'watch' ? (
        <>
          {!watchlist.length && <Panel><Muted>Nothing saved for later yet.</Muted></Panel>}
          {watchlist.map((w) => <Row key={w.id} show={{ ...w, genres: [] }} />)}
        </>
      ) : (
        <>
          <Segmented label="Layout" options={Object.entries(VIEWS)} value={view} onChange={(v) => { setView(v); pref.set('season-view', v); }} />
          <Search value={query} onChange={setQuery} placeholder="Find in this season" />
          <Strip>
            <Picker label="Sort" any={null} value={sort} options={Object.entries(SORTS).filter(([v]) => v !== 'match' || taste.size).map(([v, [x]]) => [v, x])} onChange={setSort} />
            <Button small title={`Filters${narrowed ? ' (on)' : ''}`} onPress={() => setShowFilters((v) => !v)} />
          </Strip>
          {(showFilters || narrowed) && (<Panel style={{ gap: 6 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Picker label="Status" value={filters.airing} options={AIRING} onChange={(airing) => setFilters((f) => ({ ...f, airing }))} />
            <Picker label="Format" value={filters.format} options={options(all.map((s) => s.format)).map((f) => [f, words(f)])} onChange={(format) => setFilters((f) => ({ ...f, format }))} />
            <Picker label="Genre" value={filters.genre} options={options(all.flatMap((s) => s.genres)).map((g) => [g, g])} onChange={(genre) => setFilters((f) => ({ ...f, genre }))} />
            <Picker label="Studio" value={filters.studio} options={options(all.map((s) => s.studio)).map((s) => [s, s])} onChange={(studio) => setFilters((f) => ({ ...f, studio }))} />
          </View>
          <Check label="New to me" value={fresh} onChange={(v) => { setFresh(v); setOnlyMine(false); }} />
          <Check label="Only my shows" value={onlyMine} onChange={(v) => { setOnlyMine(v); setFresh(false); }} />
          </Panel>)}
          {filtered && <Button small kind="outline" title="Clear filters" onPress={() => { setFilters(NONE); setQuery(''); setFresh(false); setOnlyMine(false); }} />}
          {result.status === 'loading' && <Muted>Loading the season…</Muted>}
          {result.status === 'error' && <><Text style={{ color: t.danger }}>{result.error}</Text><Button small title="Try again" onPress={() => setRefresh((r) => r + 1)} /></>}
          {result.status === 'ok' && !shown.length && <Panel><Muted>No shows match.</Muted></Panel>}
          {view !== 'schedule' && !filtered && continuing.length > 0 && (
            <>
              <Heading>Continuing your shows</Heading>
              <Grid shows={continuing} render={poster} />
              <Heading>Everything this season</Heading>
            </>
          )}
          {view === 'posters' && <Grid shows={shown} render={poster} />}
          {view === 'details' && shown.map((s) => (
            <View key={s.id}>
              <Row show={s} toItem={toItem} numbers={[s.sequelTo && `Continues ${s.sequelTo}`, nextLine(s)].filter(Boolean).join(' · ')} />
              {s.trailer && <Button small icon="play" title="Trailer" onPress={() => trailer(s.trailer)} style={{ alignSelf: 'flex-start', marginTop: -4, marginBottom: 10 }} />}
            </View>
          ))}
          {view === 'schedule' && result.status === 'ok' && shown.length > 0 && !days.length && <Panel><Muted>No upcoming episodes here. The schedule covers shows that are still airing or about to start.</Muted></Panel>}
          {days.map((day) => (
            <View key={day.key} style={{ gap: 8 }}>
              <Heading>{day.label} <Text style={{ color: t.muted, fontWeight: '400' }}>{day.shows.length}</Text></Heading>
              {day.shows.map((s) => (
                <Panel key={s.id} style={{ flexDirection: 'row', gap: 10, padding: 10, borderColor: has(s) || s.sequelTo ? t.accent : t.line }}>
                  <Pressable onPress={() => openDetails(s.id)} accessibilityLabel={`Details of ${s.title}`}><Cover item={s} style={{ width: 54, height: 77 }} radius={6} /></Pressable>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ color: t.accent, fontWeight: '800' }}>{day.key === 7 ? `${new Date(s.next.at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ` : ''}{clock(s.next.at)}</Text>
                    <Text style={{ color: t.text, fontWeight: '700' }} numberOfLines={2}>{s.title}</Text>
                    <Muted style={{ fontSize: 12 }}>Ep {s.next.episode} · {until(s.next.at)}</Muted>
                    <ShowActions show={s} toItem={toItem} />
                  </View>
                </Panel>
              ))}
            </View>
          ))}
          {result.more && <Button kind="outline" title="Load more" disabled={result.status === 'loading'} onPress={() => setPages((p) => p + 1)} />}
        </>
      )}
    </ScrollView>
  );
}

function Heading({ children }) { const t = useTheme(); return <Text accessibilityRole="header" style={{ color: t.text, fontSize: 19, fontWeight: '800', marginTop: 6 }}>{children}</Text>; }
