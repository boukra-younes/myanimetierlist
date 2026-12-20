// Discover, as the website's (src/components/Discover.jsx): search MyAnimeList and AniList together, MyAnimeList
// rankings, AniList by genre and year, and the swipe deck. Filters, sorting, rows or posters, "Surprise me".
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, View } from 'react-native';
import { getDiscover, searchAniList, toItem } from '../../../src/lib/anilist.js';
import { loadMal } from '../../../src/lib/ranking.js';
import { mergeResults } from '../../../src/lib/searchRank.js';
import { KINDS, kind } from '../../../src/lib/shelves.js';
import { pref } from '../../../src/lib/storage.js';
import Swipe from './Swipe';
import { Grid, Poster, Row } from './shows';
import { Button, Check, Chip, Muted, Picker, Search } from './kit';
import { Segmented } from './charts';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const RANKINGS = {
  all: 'Top rated', airing: 'Top airing', bypopularity: 'Most popular', favorite: 'Most favourited', upcoming: 'Most anticipated',
  tv: 'TV series', movie: 'Movies', ova: 'OVAs', special: 'Specials',
};
export const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
const FORMATS = { TV: 'TV', MOVIE: 'Movie', OVA: 'OVA', ONA: 'ONA', SPECIAL: 'Special' };
const SORTS = { default: 'Default order', score: 'Score', popular: 'Popularity', newest: 'Newest', title: 'Title A–Z' };
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 1959 }, (_, i) => THIS_YEAR + 1 - i);
const NO_FILTERS = { type: '', score: '', airing: '' };
let kept = { tab: 'swipe', ranking: 'all', text: '', genre: '', year: '', format: '', from: 0 };

const recentSearches = () => { try { return JSON.parse(pref.get('searches')) ?? []; } catch { return []; } };
const scoreOf = (s) => s.mean ?? (s.anilistScore ? s.anilistScore / 10 : 0);
const popularity = (s) => s.members ?? (s.alPopularity ?? 0) * 5;
const ORDER = {
  score: (a, b) => scoreOf(b) - scoreOf(a),
  popular: (a, b) => popularity(b) - popularity(a),
  newest: (a, b) => (b.year ?? 0) - (a.year ?? 0),
  title: (a, b) => a.title.localeCompare(b.title),
};

export default function Discover({ header }) {
  const t = useTheme();
  const { ws, list, openDetails } = useApp();
  const [state, setState] = useState(kept);
  const [query, setQuery] = useState(kept.text.trim());
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sort, setSort] = useState('default');
  const [hideMine, setHideMine] = useState(false);
  const [view, setView] = useState(() => pref.get('discover-view') ?? 'rows');
  const [recent, setRecent] = useState(recentSearches);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ shows: [], next: null, loading: true });
  const current = useRef(0);
  const { tab, ranking, text, genre, year, format, from } = state;
  const set = (patch) => setState((s) => (kept = { ...s, ...patch }));
  const searching = query.length >= 1;
  const mode = searching ? 'search' : tab;
  const swiping = mode === 'swipe';
  const source = mode === 'search' ? query : mode === 'rankings' ? `${ranking}|${from}` : `${genre}|${year}|${format}`;

  useEffect(() => { const tm = setTimeout(() => setQuery(text.trim()), 400); return () => clearTimeout(tm); }, [text]);
  useEffect(() => {
    if (query.length < 3) return undefined;
    const tm = setTimeout(() => setRecent((r) => {
      const next = [query, ...r.filter((q) => q.toLowerCase() !== query.toLowerCase() && !query.toLowerCase().startsWith(q.toLowerCase()))].slice(0, 6);
      pref.set('searches', JSON.stringify(next));
      return next;
    }), 2000);
    return () => clearTimeout(tm);
  }, [query]);

  async function fetchPage(offset) {
    if (mode === 'swipe') return;
    const turn = offset ? current.current : ++current.current;
    const wanted = () => turn === current.current;
    const show = (change) => { if (wanted()) setResult(change); };
    show((r) => ({ shows: offset ? r.shows : [], next: null, loading: true }));
    if (mode !== 'search') {
      try {
        const page = mode === 'rankings'
          ? await loadMal({ ranking }, offset || from)
          : await getDiscover({ genre, year, format }, offset || 1, true).then((p) => ({ shows: p.shows, next: p.more ? (offset || 1) + 1 : null }));
        show((r) => {
          const had = new Set(r.shows.map((s) => s.id));
          return { shows: [...r.shows, ...page.shows.filter((s) => !had.has(s.id) && had.add(s.id))], next: page.next, loading: false };
        });
      } catch (error) { show((r) => ({ ...r, loading: false, error: error.message })); }
      return;
    }
    const add = (shows) => show((r) => ({ ...r, shows: mergeResults(query, r.shows, shows) }));
    const fromMal = async () => {
      for (let at = 0; query.length >= 3 && at !== null && at <= 5000 && wanted();) {
        const page = await loadMal({ q: query.slice(0, 64) }, at);
        add(page.shows);
        at = page.next;
      }
    };
    const done = await Promise.allSettled([fromMal(), searchAniList(query, add, wanted)]);
    show((r) => ({ ...r, loading: false, error: r.shows.length ? undefined : done.find((d) => d.status === 'rejected')?.reason.message }));
  }
  useEffect(() => { fetchPage(0); }, [mode, source, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const lists = Object.values(ws.lists);
  const have = (id) => lists.some((l) => l.items[id]);
  const filtered = result.shows.filter((s) => (!filters.type || kind(s) === filters.type || s.format === filters.type)
    && (!filters.score || scoreOf(s) >= Number(filters.score))
    && (!filters.airing || s.airing === filters.airing)
    && (!hideMine || (!have(s.id) && !ws.watchlist[s.id])));
  const shown = sort === 'default' ? filtered : [...filtered].sort(ORDER[sort]);
  const seenCount = result.shows.filter((s) => have(s.id)).length;
  const active = Object.values(filters).some(Boolean) || hideMine;
  const auto = mode !== 'search' && !active && result.next != null;
  const surprise = () => { const pool = shown.filter((s) => !have(s.id)); if (pool.length) openDetails(pool[Math.floor(Math.random() * pool.length)].id); };

  const top = (
    <View style={{ gap: 10, marginBottom: 12 }}>
      {header}
      <Search value={text} onChange={(v) => set({ text: v })} placeholder="Search any anime…" label="Search anime" />
      {!swiping && !text && recent.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          <Muted>Recent</Muted>
          {recent.map((q) => <Chip key={q} title={q} onPress={() => { set({ text: q }); setQuery(q); }} />)}
          <Button small kind="outline" title="Clear" onPress={() => { setRecent([]); pref.set('searches', '[]'); }} />
        </ScrollView>
      )}
      {!searching && (
        <>
          <Segmented label="Discover by" options={[['swipe', 'Swipe'], ['rankings', 'Rankings'], ['browse', 'Genre & year']]} value={tab} onChange={(v) => set({ tab: v })} />
          {tab === 'rankings' && (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {Object.entries(RANKINGS).map(([key, label]) => <Chip key={key} title={label} on={ranking === key} onPress={() => set({ ranking: key, from: 0 })} />)}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Picker label="Start at" any={null} value={from} options={[1, 100, 250, 500, 1000, 2000, 5000, 10000].map((n) => [n === 1 ? 0 : n - 1, `#${n}`])} onChange={(v) => set({ from: Number(v) })} />
                <Muted style={{ flex: 1, fontSize: 12 }}>Keep scrolling to see every ranked show.</Muted>
              </View>
            </>
          )}
          {tab === 'browse' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <Picker label="Genre" value={genre} options={GENRES.map((g) => [g, g])} onChange={(v) => set({ genre: v })} />
              <Picker label="Year" value={year} options={YEARS.map((y) => [String(y), String(y)])} onChange={(v) => set({ year: v })} />
              <Picker label="Format" value={format} options={Object.entries(FORMATS)} onChange={(v) => set({ format: v })} />
              <Muted style={{ fontSize: 12 }}>Most popular first</Muted>
            </View>
          )}
        </>
      )}
      {!swiping && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Picker label="Type" value={filters.type} options={[['TV', 'TV series'], ['MOVIE', 'Movies'], ['OVA', 'OVAs'], ['story', KINDS.story], ['side', KINDS.side]]} onChange={(type) => setFilters((f) => ({ ...f, type }))} />
            <Picker label="Score" value={filters.score} options={[7, 7.5, 8, 8.5, 9].map((n) => [String(n), `${n}+`])} onChange={(score) => setFilters((f) => ({ ...f, score }))} />
            <Picker label="Airing" value={filters.airing} options={[['FINISHED', 'Finished'], ['RELEASING', 'Airing now'], ['NOT_YET_RELEASED', 'Upcoming']]} onChange={(airing) => setFilters((f) => ({ ...f, airing }))} />
            <Picker label="Sort" any={null} value={sort} options={Object.entries(SORTS)} onChange={setSort} />
          </View>
          <Check label="Hide ones I have or saved" value={hideMine} onChange={setHideMine} />
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Segmented label="Layout" options={[['rows', 'Rows'], ['grid', 'Posters']]} value={view} onChange={(v) => { setView(v); pref.set('discover-view', v); }} />
            {active && <Button small kind="outline" title="Clear filters" onPress={() => { setFilters(NO_FILTERS); setHideMine(false); }} />}
            <Button small icon="foryou" title="Surprise me" disabled={!shown.length} onPress={surprise} />
          </View>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 19, fontWeight: '800' }}>
            {searching ? `Results for “${query}”` : tab === 'rankings' ? RANKINGS[ranking] : [genre || 'All genres', year, FORMATS[format]].filter(Boolean).join(' · ')} <Text style={{ color: t.muted, fontWeight: '400' }}>({shown.length})</Text>
          </Text>
          {result.shows.length > 0 && <Muted style={{ fontSize: 12 }}>You have {seenCount} of these {result.shows.length}</Muted>}
        </>
      )}
    </View>
  );

  if (swiping) return <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }}>{top}<Swipe /></ScrollView>;
  const foot = (
    <View style={{ gap: 10, paddingVertical: 12 }}>
      {result.loading && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator color={t.accent} /><Muted>{searching && shown.length ? `${shown.length} found, still looking…` : 'Loading…'}</Muted></View>}
      {!!result.error && <><Text style={{ color: t.danger }}>{result.error}</Text><Button small title="Try again" onPress={() => setAttempt((a) => a + 1)} /></>}
      {!result.loading && !result.error && !shown.length && <Muted>{result.shows.length ? 'Nothing matches these filters.' : 'Nothing found.'}</Muted>}
      {result.next != null && !result.loading && <Button kind="outline" title="Show more" onPress={() => fetchPage(result.next)} />}
    </View>
  );
  const numbers = (s) => [scoreOf(s) ? `★ ${scoreOf(s).toFixed(2)}` : null, s.rank && `Ranked #${s.rank}`, s.members && `${s.members.toLocaleString()} members`].filter(Boolean).join(' · ');
  if (view === 'grid') {
    return (
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }} onScroll={(e) => { const n = e.nativeEvent; if (auto && !result.loading && n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 900) fetchPage(result.next); }} scrollEventThrottle={250}>
        {top}
        <Grid shows={shown} render={(s, w) => <Poster key={s.id} show={s} width={w} toItem={toItem} tags={[s.position && `#${s.position}`, s.story && KINDS[s.story]]} />} />
        {foot}
      </ScrollView>
    );
  }
  return (
    <FlatList data={shown} keyExtractor={(s) => String(s.id)} ListHeaderComponent={top} ListFooterComponent={foot} contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
      onEndReached={() => auto && !result.loading && fetchPage(result.next)} onEndReachedThreshold={1.5} initialNumToRender={8} windowSize={9}
      renderItem={({ item: s }) => <Row show={s} place={s.position} toItem={toItem} numbers={numbers(s)} />} />
  );
}
