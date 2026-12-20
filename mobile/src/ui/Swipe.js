// The swipe deck, as the website's (src/components/Swipe.jsx): right for Watch later, left to skip, up for
// "Seen it" (then a tier). Decks: For you, Popular, This season, Top rated, Movies; filters, skipped, undo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { STATUS_LABELS } from '../../../shared/schema.js';
import { getDetails, getDiscover, getFollows, getMalFacts, getSeason, getSeedLinks, toItem } from '../../../src/lib/anilist.js';
import { loadMal } from '../../../src/lib/ranking.js';
import { pickSeeds, recommend } from '../../../src/lib/recommend.js';
import { currentSeason, genreTaste, tasteMatch } from '../../../src/lib/season.js';
import { KINDS, taste as likes } from '../../../src/lib/shelves.js';
import { pref } from '../../../src/lib/storage.js';
import { buildDeck, direction } from '../../../src/lib/swipeDeck.js';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Check, Chip, Muted, Panel, Picker } from './kit';
import { words } from './Details';
import { GENRES } from './Discover';
import { trailer as openTrailer } from './shows';
import { readable, useTheme } from '../theme';
import { useApp } from '../state/app';

const DECKS = { foryou: ['foryou', 'For you'], popular: ['fire', 'Popular'], season: ['seasonal', 'This season'], top: ['trophy', 'Top rated'], movies: ['film', 'Movies'] };
const FORMATS = ['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA'];
const SEEN = ['completed', 'watching', 'on_hold', 'dropped'];
const PAGES = 8;
const readSkipped = () => { try { return JSON.parse(pref.get('skipped')) ?? {}; } catch { return {}; } };
let session = { list: '', history: [] };

async function loadDeck(deck, { genre, year, format }, cursor, { list, seeds }) {
  if (deck === 'foryou') {
    const links = await getSeedLinks(seeds.map((s) => s.id), true);
    const extra = [];
    for (const { name } of cursor ? likes(links, seeds, 'genres', 2) : []) {
      const found = await getDiscover({ genre: name, year: '', format: '' }, 1, true).catch(() => null);
      if (found) extra.push(...found.shows);
    }
    const shows = recommend(seeds, links, new Set(Object.keys(list.items)), 300, extra).map((p) => ({ ...p.show, why: p.why[0] }));
    return { shows, more: !cursor, cursor: cursor + 1 };
  }
  if (deck === 'top') {
    const page = await loadMal({ ranking: 'all' }, cursor);
    const follows = await getFollows(page.shows.map((s) => s.id)).catch(() => ({}));
    return { shows: page.shows.map((s) => ({ ...s, follows: follows[s.id] })), more: page.next != null, cursor: page.next };
  }
  const page = cursor + 1;
  const data = deck === 'season'
    ? await getSeason(currentSeason().season, currentSeason().year, page, false, true)
    : await getDiscover({ genre, year, format: deck === 'movies' ? 'MOVIE' : format }, page, true);
  return { shows: data.shows, more: data.more, cursor: page };
}

export default function Swipe() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { ws, list, act, editMal, addShow, watchLater, notify, openDetails } = useApp();
  const [seeds] = useState(() => pickSeeds(list));
  const [source, setSource] = useState(() => {
    const saved = pref.get('swipe-deck');
    if (DECKS[saved] && (saved !== 'foryou' || seeds.length)) return saved;
    return seeds.length ? 'foryou' : 'popular';
  });
  const [filters, setFilters] = useState({ genre: '', year: '', format: '', min: '' });
  const [include, setInclude] = useState(false);
  const [ask, setAsk] = useState(() => pref.get('swipe-ask') !== 'no');
  const [later, setLater] = useState(false);
  const [panel, setPanel] = useState(false);
  const [view, setView] = useState('deck');
  const [stored, setStored] = useState({ key: '' });
  const [skipped, setSkipped] = useState(readSkipped);
  const [history, setHistory] = useState(() => (session.list === list.id ? session.history : []));
  const [facts, setFacts] = useState({});
  const [rating, setRating] = useState(false);
  const [status, setStatus] = useState('completed');
  const [extra, setExtra] = useState({});
  const [lean, setLean] = useState(null);
  const pos = useRef(new Animated.ValueXY()).current;
  session = { list: list.id, history };

  const { genre, year, format } = filters;
  const min = Number(filters.min) || 0;
  const key = `${source}|${source === 'popular' || source === 'movies' ? `${genre}|${year}|${format}` : ''}`;
  const feed = stored.key === key ? stored : { key, shows: [], cursor: 0, pages: 0, limit: PAGES, more: true, status: 'idle' };
  const listed = new Set(Object.values(ws.lists).flatMap((l) => Object.keys(l.items)));
  const watched = new Set([...listed].filter((id) => !ws.watchlist[id]));
  const collection = new Set([...listed, ...Object.keys(ws.watchlist)]);
  const gone = new Set([...history.map((h) => h.show.id), ...Object.keys(skipped), ...Object.keys(ws.dismissed)]);
  const means = Object.fromEntries([...feed.shows.filter((s) => s.mean).map((s) => [s.id, s.mean]), ...Object.entries(facts).filter(([, f]) => !f.error).map(([id, f]) => [id, f.mean])]);
  const deck = buildDeck(feed.shows, { gone, collection, watched, include, later, genre, year, format: source === 'movies' ? '' : format, min, means });
  const top = deck[0];
  const current = !min || means[top?.id] >= min ? top : null;
  const factsError = min > 0 && top && facts[top.id]?.error;

  const wantMore = deck.length < 4 && feed.more && feed.status === 'idle' && feed.pages < feed.limit;
  useEffect(() => {
    if (!wantMore) return;
    setStored({ ...feed, status: 'loading' });
    loadDeck(source, filters, feed.cursor, { list, seeds }).then(
      (data) => setStored((f) => (f.key !== key ? f : { ...f, shows: [...f.shows, ...data.shows.filter((s) => !f.shows.some((o) => o.id === s.id))], cursor: data.cursor, pages: f.pages + 1, more: data.more, status: 'idle' })),
      (error) => setStored((f) => (f.key !== key ? f : { ...f, status: 'error', error: error.message })),
    );
  }, [wantMore, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!top || top.mean || facts[top.id]) return;
    getMalFacts(top.id).then((f) => setFacts((all) => ({ ...all, [top.id]: { mean: f.mean ?? 0 } })), (error) => setFacts((all) => ({ ...all, [top.id]: { error: error.message } })));
  }, [top?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!current || current.synopsis || extra[current.id]) return undefined;
    const timer = setTimeout(() => getDetails(current.id).then((d) => setExtra((e) => ({ ...e, [d.id]: d })), () => setExtra((e) => ({ ...e, [current.id]: {} }))), 700);
    return () => clearTimeout(timer);
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSkipped = (next) => { setSkipped(next); pref.set('skipped', JSON.stringify(next)); };
  const reset = () => { pos.setValue({ x: 0, y: 0 }); setLean(null); setRating(false); };
  const change = (name, value) => { setFilters((f) => ({ ...f, [name]: value })); reset(); };
  const choose = (next) => { setSource(next); pref.set('swipe-deck', next); setView('deck'); reset(); };
  const tiers = list.tiers.filter((x) => !x.locked);

  const live = useRef();
  live.current = { current, rating };
  function swipe(kindOf, tier) {
    const show = live.current.current;
    if (!show) return;
    let added = false;
    if (kindOf === 'add' && !ws.watchlist[show.id] && !list.items[show.id]) { watchLater(show, ask && 'quiet'); added = true; }
    if (kindOf === 'skip') saveSkipped({ ...skipped, [show.id]: { id: show.id, title: show.title, img: show.img } });
    if (kindOf === 'seen') {
      added = !list.items[show.id];
      if (added) addShow(toItem(show), status);
      if (tier) { act({ type: 'move', ids: [show.id], to: tier.id }); notify(`Ranked “${show.title}” in ${tier.name}`); }
    }
    setHistory((h) => [...h, { show, kind: kindOf, added, tier: tier?.name, color: tier?.color }]);
    pref.set('swiped', '1');
    reset();
  }
  const swipeRef = useRef(swipe);
  swipeRef.current = swipe;
  // The card flies off the way it was thrown, then the next one is shown.
  const fling = (kindOf) => {
    const to = { add: { x: width * 1.3, y: 0 }, skip: { x: -width * 1.3, y: 0 } }[kindOf];
    if (!to) return swipeRef.current(kindOf);
    Animated.timing(pos, { toValue: to, duration: 220, useNativeDriver: false }).start(() => swipeRef.current(kindOf));
  };

  function undo() {
    const last = history.at(-1);
    if (!last) return;
    const { id, title } = last.show;
    if (last.kind === 'add' && last.added && ws.watchlist[id]) watchLater(last.show, false);
    if (last.kind === 'skip') { const next = { ...skipped }; delete next[id]; saveSkipped(next); }
    if (last.kind === 'seen' && last.added && list.items[id]) {
      act({ type: 'remove', ids: [id] });
      notify(editMal ? `Removed “${title}” from your tier list. MyAnimeList keeps its entry.` : `Removed “${title}” from your tier list`);
    }
    setHistory((h) => h.slice(0, -1));
    reset();
  }

  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !live.current.rating && (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8),
    onPanResponderMove: (_, g) => { pos.setValue({ x: g.dx, y: g.dy }); setLean(direction(g.dx * 2.5, g.dy * 2.5)); },
    onPanResponderRelease: (_, g) => {
      const to = direction(g.dx, g.dy);
      if (to === 'seen') { Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start(); setLean(null); setRating(true); }
      else if (to) fling(to);
      else { Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start(); setLean(null); }
    },
    onPanResponderTerminationRequest: () => false,
    onPanResponderTerminate: () => { Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start(); setLean(null); },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const myTaste = useMemo(() => genreTaste(Object.values(list.items)), [list]);
  const story = current && (current.synopsis ?? extra[current.id]?.synopsis);
  const trailer = current && (current.trailer ?? extra[current.id]?.trailer);
  const match = current && tasteMatch(myTaste, current.genres);
  const mean = current && means[current.id];
  const why = current && (current.follows?.some((id) => watched.has(id)) ? 'Continues something you watched'
    : current.why ?? (source === 'top' && current.position ? `#${current.position} on MyAnimeList` : source === 'season' ? 'Out this season' : null));
  const count = (k) => history.filter((h) => h.kind === k).length;
  const picks = history.filter((h) => h.kind !== 'skip').reverse();
  const tally = new Map();
  for (const p of picks) for (const g of p.show.genres ?? []) tally.set(g, (tally.get(g) ?? 0) + 1);
  const mood = [...tally].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  const skippedList = Object.values(skipped);
  const active = Object.values(filters).filter(Boolean).length + include + later;
  const cardW = Math.min(width - 24, 420);
  const rotate = pos.x.interpolate({ inputRange: [-300, 0, 300], outputRange: ['-8deg', '0deg', '8deg'] });
  const stamp = (k, text, icon, color) => lean === k && (
    <View style={{ position: 'absolute', top: 18, alignSelf: 'center', flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 3, borderColor: color, backgroundColor: 'rgba(0,0,0,0.6)' }}>
      <Icon name={icon} size={20} color={color} /><Text style={{ color, fontWeight: '900', fontSize: 20 }}>{text}</Text>
    </View>
  );

  return (
    <View accessibilityLabel="Swipe" style={{ gap: 10 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {Object.entries(DECKS).filter(([k]) => k !== 'foryou' || seeds.length).map(([k, [, label]]) => <Chip key={k} title={label} on={source === k && view === 'deck'} onPress={() => choose(k)} />)}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Button small title={`Filters${active ? ` (${active})` : ''}`} onPress={() => setPanel((p) => !p)} />
        <Button small title={`Skipped (${skippedList.length})`} onPress={() => setView((v) => (v === 'skipped' ? 'deck' : 'skipped'))} />
      </View>
      {panel && (
        <Panel style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Picker label="Genre" value={filters.genre} options={GENRES.map((g) => [g, g])} onChange={(v) => change('genre', v)} />
            <Picker label="Year" value={filters.year} options={Array.from({ length: 60 }, (_, i) => new Date().getFullYear() + 1 - i).map((y) => [String(y), String(y)])} onChange={(v) => change('year', v)} />
            {source !== 'movies' && <Picker label="Format" value={filters.format} options={FORMATS.map((f) => [f, words(f)])} onChange={(v) => change('format', v)} />}
            <Picker label="Min MAL score" value={filters.min} options={[6, 7, 8].map((n) => [String(n), `${n}+`])} onChange={(v) => change('min', v)} />
          </View>
          <Check label="Show later seasons" value={later} onChange={(v) => { setLater(v); reset(); }} />
          <Check label="Include my collection" value={include} onChange={(v) => { setInclude(v); reset(); }} />
          <Check label="Ask about sequels when saving" value={ask} onChange={(v) => { setAsk(v); pref.set('swipe-ask', v ? 'yes' : 'no'); }} />
        </Panel>
      )}

      {view === 'skipped' ? (
        <View style={{ gap: 8 }}>
          {!skippedList.length && <Muted>Nothing skipped.</Muted>}
          {skippedList.map((s) => (
            <Panel key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
              <Cover item={s} style={{ width: 40, height: 57 }} radius={6} badge={false} />
              <Text style={{ color: t.text, flex: 1 }}>{s.title}</Text>
              <Button small title="Bring back" onPress={() => { const next = { ...skipped }; delete next[s.id]; saveSkipped(next); setHistory((h) => h.filter((x) => x.show.id !== s.id)); }} />
            </Panel>
          ))}
        </View>
      ) : (
        <>
          <View style={{ alignItems: 'center', minHeight: 420 }}>
            {current ? (
              <Animated.View key={current.id} {...responder.panHandlers}
                style={{ width: cardW, borderRadius: 22, overflow: 'hidden', backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, transform: [{ translateX: pos.x }, { translateY: pos.y }, { rotate }] }}>
                <View>
                  <Cover item={current} style={{ width: cardW, height: cardW * 1.1 }} radius={0} />
                  {stamp('add', 'Later', 'heart', '#5fd39b')}
                  {stamp('skip', 'Skip', 'x', '#ff6b7d')}
                  {stamp('seen', 'Seen it', 'check', '#7ec8ff')}
                </View>
                <View style={{ padding: 14, gap: 6 }}>
                  {rating ? (
                    <View accessibilityLabel="Where does it rank?" style={{ gap: 8 }}>
                      <Text style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>{current.title}</Text>
                      <Muted>Seen it? Where does it rank?</Muted>
                      {!list.items[current.id] && <Picker label="Status" any={null} value={status} options={SEEN.map((s) => [s, STATUS_LABELS[s]])} onChange={setStatus} />}
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {tiers.map((tier) => (
                          <Pressable key={tier.id} onPress={() => swipe('seen', tier)} accessibilityRole="button" accessibilityLabel={`Rank in ${tier.name}`} style={{ minWidth: 46, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: tier.color, paddingHorizontal: 10 }}>
                            <Text style={{ color: readable(tier.color), fontWeight: '800', fontSize: 16 }}>{tier.name}</Text>
                          </Pressable>
                        ))}
                      </View>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button small title="Add without ranking" onPress={() => swipe('seen')} />
                        <Button small title="Cancel" onPress={() => setRating(false)} />
                      </View>
                    </View>
                  ) : (
                    <>
                      {!!why && <Text style={{ color: t.accent, fontWeight: '600', fontSize: 13 }}>{why}</Text>}
                      <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>{current.title}</Text>
                      <Text style={{ color: t.text, fontWeight: '700' }}>
                        {(mean > 0 || current.anilistScore) ? `★ ${mean > 0 ? mean.toFixed(2) : `${current.anilistScore}%`}` : ''}{match >= 50 ? `   ${match}% your taste` : ''}
                      </Text>
                      <Muted style={{ fontSize: 13 }}>{[current.year, words(current.format), current.episodes && `${current.episodes} eps`, current.studio, current.airing === 'RELEASING' && 'Airing', current.story && KINDS[current.story]].filter(Boolean).join(' · ')}</Muted>
                      {current.genres?.length > 0 && <Muted style={{ fontSize: 13 }}>{current.genres.slice(0, 4).join(' · ')}</Muted>}
                      <Text style={{ color: t.text, fontSize: 14, lineHeight: 20 }} numberOfLines={5}>{story ?? (extra[current.id] ? 'No description available.' : 'Loading the story…')}</Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button small title="All details" onPress={() => openDetails(current.id)} />
                        {trailer && <Button small icon="play" title="Trailer" onPress={() => openTrailer(trailer)} />}
                      </View>
                    </>
                  )}
                </View>
              </Animated.View>
            ) : (
              <Panel style={{ width: cardW, minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                {feed.status === 'error' ? <><Text style={{ color: t.danger }}>{feed.error}</Text><Button small title="Try again" onPress={() => setStored({ ...feed, status: 'idle' })} /></>
                  : factsError ? <><Muted>The minimum score filter needs MyAnimeList data: {factsError}</Muted><Button small title="Remove filter" onPress={() => change('min', '')} /></>
                    : top || feed.status === 'loading' || wantMore ? <Muted>Shuffling the deck…</Muted>
                      : feed.more ? <><Muted>Nothing new so far.</Muted><Button small title="Keep looking" onPress={() => setStored({ ...feed, limit: feed.limit + PAGES })} /></>
                        : <Muted>You reached the end of this deck. Pick another one above.</Muted>}
              </Panel>
            )}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 22 }}>
            <Round icon="x" label="Skip" color={t.danger} disabled={!current} onPress={() => fling('skip')} />
            <Round icon="check" label="Seen it" color="#7ec8ff" disabled={!current} onPress={() => setRating((r) => !r)} />
            <Round icon="heart" label="Watch later" color={t.ok} disabled={!current} onPress={() => fling('add')} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Button small kind="outline" icon="undo" title="Undo" disabled={!history.length} onPress={undo} label="Undo last swipe" />
            <Muted style={{ fontSize: 12 }}>{count('add')} saved · {count('seen')} seen · {count('skip')} skipped</Muted>
          </View>
          <Muted style={{ fontSize: 12, textAlign: 'center' }}>Swipe right for later, left to skip, up if you have seen it.</Muted>
          {picks.length > 0 && (
            <Panel style={{ gap: 8 }}>
              <Text style={{ color: t.text, fontWeight: '700' }}>This session’s picks</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {picks.slice(0, 12).map((p) => (
                  <Pressable key={p.show.id} onPress={() => openDetails(p.show.id)} accessibilityLabel={`Details of ${p.show.title}`}>
                    <Cover item={p.show} style={{ width: 56, height: 80 }} radius={6} badge={false} />
                    <View style={{ position: 'absolute', right: 2, bottom: 2, minWidth: 20, height: 20, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: p.color ?? 'rgba(0,0,0,0.75)' }}>
                      {p.kind === 'add' ? <Icon name="heart" size={12} color="#fff" /> : p.tier ? <Text style={{ color: readable(p.color), fontWeight: '800', fontSize: 11 }}>{p.tier}</Text> : <Icon name="check" size={12} color="#fff" />}
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
              {mood.length > 0 && <Muted>You’re leaning towards {mood.join(', ')}.</Muted>}
            </Panel>
          )}
        </>
      )}
    </View>
  );
}

function Round({ icon, label, color, onPress, disabled }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={{ alignItems: 'center', gap: 4, opacity: disabled ? 0.4 : 1 }}>
      <View style={{ width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface, borderWidth: 2, borderColor: color }}><Icon name={icon} size={26} color={color} /></View>
      <Text style={{ color: t.muted, fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}
