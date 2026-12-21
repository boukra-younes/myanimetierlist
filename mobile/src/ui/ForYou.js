// For you, as the website's (src/components/ForYou.jsx): a spotlight with why it was picked, moods and filters,
// shelves, "More like this", "Not interested", the Watch later shelf and your taste.
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { getDiscover, getSeedLinks, toItem } from '../../../src/lib/anilist.js';
import { pickSeeds, recommend } from '../../../src/lib/recommend.js';
import { KINDS, LENGTHS, MOODS, NO_PICK_FILTERS, filterPicks, kind, matchLabel, shelves, taste } from '../../../src/lib/shelves.js';
import Cover from './Cover';
import { Button, Check, Chip, Muted, Panel, Picker, Strip } from './kit';
import { words } from './Details';
import { Grid, Poster, SeenIt, Shelf, ShowActions } from './shows';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const facts = (s) => [s.year, words(s.format), s.episodes && `${s.episodes} eps`, s.anilistScore && `${s.anilistScore}% score`].filter(Boolean);

export default function ForYou({ header }) {
  const t = useTheme();
  const { ws, list, dispatch, addShow, watchLater, openDetails } = useApp();
  const seeds = useMemo(() => pickSeeds(list), [list]);
  const [frozen, setFrozen] = useState(() => seeds);
  const [result, setResult] = useState({ status: 'loading', links: [], extra: [] });
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(() => new Set());
  const [filters, setFilters] = useState(NO_PICK_FILTERS);
  const [spot, setSpot] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [similar, setSimilar] = useState(null);

  useEffect(() => {
    if (!frozen.length) return undefined;
    let live = true;
    setResult((r) => ({ ...r, status: 'loading' }));
    getSeedLinks(frozen.map((s) => s.id)).then(async (links) => {
      if (!live) return;
      setResult({ status: 'ok', links, extra: [] });
      for (const { name } of taste(links, frozen, 'genres', 2)) {
        const found = await getDiscover({ genre: name, year: '', format: '' }, 1).catch(() => null);
        if (!live || !found) return;
        setResult((r) => ({ ...r, extra: [...r.extra, ...found.shows] }));
      }
    }, (e) => live && setResult({ status: 'error', error: e.message, links: [], extra: [] }));
    return () => { live = false; };
  }, [frozen, attempt]);

  const inLists = Object.values(ws.lists).flatMap((l) => Object.keys(l.items));
  const excluded = new Set([...inLists, ...Object.keys(ws.watchlist), ...Object.keys(ws.dismissed), ...hidden]);
  const watched = new Set(inLists);
  const seenOtherVersion = (show) => show.versionOf?.some((id) => watched.has(id));
  const picks = result.status === 'ok' || result.links.length ? recommend(frozen, result.links, excluded, 200, result.extra).filter((p) => !seenOtherVersion(p.show)) : [];
  const best = picks[0]?.score ?? 0;
  const filtering = Object.values(filters).some(Boolean);
  const narrowed = Object.entries(filters).some(([k, v]) => k !== 'mood' && v);
  const shown = (filtering ? filterPicks(picks, filters) : picks).toSorted((a, b) => (kind(a.show) === 'side') - (kind(b.show) === 'side'));
  const spotlight = filters.kind ? shown : shown.filter((p) => kind(p.show) !== 'side');
  const genres = taste(result.links, frozen, 'genres');
  const themes = taste(result.links, frozen, 'themes');
  const studios = taste(result.links, frozen, 'studio', 4);
  const hero = spotlight.length ? spotlight[spot % spotlight.length] : null;
  const rows = filtering ? [] : shelves(picks.filter((p) => p !== hero), frozen, genres.map((g) => g.name));
  const saved = Object.values(ws.watchlist).sort((a, b) => b.at - a.at);
  const dismissed = Object.keys(ws.dismissed);
  const allGenres = [...new Set(picks.flatMap((p) => p.show.genres))].sort();
  const setFilter = (k, v) => { setFilters((f) => ({ ...f, [k]: v })); setSpot(0); };

  async function moreLike(show) {
    setSimilar({ show, status: 'loading', found: [] });
    try {
      const [link] = await getSeedLinks([show.id]);
      const found = [...(link?.relations.map((r) => r.show) ?? []), ...(link?.liked ?? [])];
      setSimilar({ show, status: 'ok', found: [...new Map(found.map((s) => [s.id, s])).values()] });
    } catch (e) { setSimilar({ show, status: 'error', error: e.message, found: [] }); }
  }
  const hide = (show) => dispatch({ type: 'dismiss', id: show.id, show });
  const card = (pick, w = 140) => (
    <Poster key={pick.show.id} show={pick.show} width={w} toItem={toItem} why={pick.why[0]}
      tags={[best > 0 && pick.score ? matchLabel(pick.score, best) : null, pick.show.story && KINDS[pick.show.story]]}
      extra={(
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Button small icon="similar" label={`More like ${pick.show.title}`} onPress={() => moreLike(pick.show)} />
          <Button small icon="x" label={`Not interested in ${pick.show.title}`} onPress={() => hide(pick.show)} />
        </View>
      )} />
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
      {header}
      <Muted>Built from your tiers, scores and finished shows in “{list.title}”. Every pick says why.</Muted>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button small icon="foryou" title="Surprise me" disabled={!shown.length} onPress={() => setSpot(Math.floor(Math.random() * Math.min(spotlight.length, 40)))} />
        <Button small icon="refresh" title="Refresh" disabled={result.status === 'loading'} onPress={() => { setFrozen(seeds); setHidden(new Set()); setSpot(0); setSimilar(null); setAttempt((a) => a + 1); }} />
      </View>
      {!frozen.length && <Panel><Muted>Rank or score some shows you like, then press Refresh.</Muted></Panel>}
      {frozen.length > 0 && result.status === 'loading' && !picks.length && <Panel><Muted>Finding recommendations…</Muted></Panel>}
      {result.status === 'error' && <><Text style={{ color: t.danger }}>{result.error}</Text><Button small title="Try again" onPress={() => setAttempt((a) => a + 1)} /></>}

      {hero && (
        <View accessibilityLabel="Spotlight" style={{ borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: t.line, backgroundColor: t.surface }}>
          {hero.show.banner && <Image source={{ uri: hero.show.banner }} style={{ height: 120 }} contentFit="cover" />}
          <View style={{ padding: 14, gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable onPress={() => openDetails(hero.show.id)} accessibilityLabel={`Details of ${hero.show.title}`}><Cover item={hero.show} style={{ width: 100, height: 142 }} radius={10} /></Pressable>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: t.accent, fontWeight: '700', fontSize: 13 }}>{matchLabel(hero.score, best)}{hero.show.story ? ` · ${KINDS[hero.show.story]}` : ''}</Text>
                <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>{hero.show.title}</Text>
                <Muted style={{ fontSize: 12 }}>{[...facts(hero.show), ...hero.show.genres.slice(0, 3)].join(' · ')}</Muted>
              </View>
            </View>
            {!!hero.show.synopsis && <Text style={{ color: t.text, lineHeight: 20 }} numberOfLines={4}>{hero.show.synopsis}</Text>}
            {hero.why.map((w) => <Text key={w} style={{ color: t.text, fontSize: 13 }}>•  {w}</Text>)}
            <ShowActions show={hero.show} toItem={toItem} />
            <Strip>
              <Button small title="Details" onPress={() => openDetails(hero.show.id)} />
              <Button small title="More like this" onPress={() => moreLike(hero.show)} />
              <Button small icon="right" title="Show another" onPress={() => setSpot((n) => n + 1)} />
              <Button small title="Hide for now" onPress={() => setHidden((h) => new Set([...h, hero.show.id]))} />
              <Button small icon="x" title="Not interested" onPress={() => hide(hero.show)} />
              {hero.show.trailer && <Button small icon="play" title="Trailer" onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${hero.show.trailer}`)} />}
            </Strip>
          </View>
        </View>
      )}

      {picks.length > 0 && (
        <>
          <Muted>I’m in the mood for</Muted>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {Object.entries(MOODS).map(([k, [label]]) => <Chip key={k} title={label} on={filters.mood === k} onPress={() => setFilter('mood', filters.mood === k ? '' : k)} />)}
          </ScrollView>
          <Button small style={{ alignSelf: 'flex-start' }} title={`Filters${narrowed ? ' (on)' : ''}`} onPress={() => setShowFilters((v) => !v)} />
          {(showFilters || narrowed) && (<Panel style={{ gap: 6 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Picker label="Type" value={filters.kind} options={Object.entries(KINDS)} onChange={(v) => setFilter('kind', v)} />
            <Picker label="Length" value={filters.length} options={Object.entries(LENGTHS)} onChange={(v) => setFilter('length', v)} />
            <Picker label="Genre" value={filters.genre} options={allGenres.map((g) => [g, g])} onChange={(v) => setFilter('genre', v)} />
            <Picker label="AniList score" value={filters.score} options={[70, 75, 80, 85].map((n) => [String(n), `${n}%+`])} onChange={(v) => setFilter('score', v)} />
            <Picker label="Era" value={filters.era} options={[['2020', '2020s'], ['2010', '2010s'], ['2000', '2000s'], ['older', 'Before 2000']]} onChange={(v) => setFilter('era', v)} />
          </View>
          <Check label="Only new stories (no sequels)" value={filters.fresh} onChange={(v) => setFilter('fresh', v)} />
          </Panel>)}
          {filtering && <Button small kind="outline" title="Clear filters" onPress={() => { setFilters(NO_PICK_FILTERS); setSpot(0); }} />}
        </>
      )}

      {similar && (
        <Shelf title={`More like ${similar.show.title}`} about={similar.status === 'loading' ? 'Looking…' : similar.error ?? `${similar.found.length} related or also liked.`}>
          {similar.found.filter((s) => !excluded.has(s.id) && !seenOtherVersion(s)).map((show) => card({ show, why: [], score: 0 }))}
          <Button title="Close" onPress={() => setSimilar(null)} />
        </Shelf>
      )}
      {filtering && (
        <>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 19, fontWeight: '800' }}>{shown.length} match your mood</Text>
          {!shown.length && <Panel><Muted>Nothing fits all of these. Try clearing one.</Muted></Panel>}
          <Grid shows={shown.slice(0, 60)} render={(p, w) => card(p, w)} />
        </>
      )}
      {rows.map((r) => <Shelf key={r.key} title={r.title} about={r.about}>{r.items.map((p) => card(p))}</Shelf>)}
      {result.status === 'ok' && frozen.length > 0 && !picks.length && <Panel><Muted>Nothing new to suggest right now.</Muted></Panel>}

      {saved.length > 0 && (
        <Shelf title={`Saved for later (${saved.length})`} about="Your watch-later shelf. It never touches your tier list until you say you’ve seen it.">
          {saved.map((w) => (
            <View key={w.id} style={{ width: 140, gap: 4 }}>
              <Pressable onPress={() => openDetails(w.id)} accessibilityLabel={`Details of ${w.title}`}><Cover item={w} style={{ width: 140, height: 199 }} radius={12} /></Pressable>
              <Text style={{ color: t.text, fontWeight: '700' }} numberOfLines={2}>{w.title}</Text>
              <Muted style={{ fontSize: 12 }}>{[w.year, words(w.format)].filter(Boolean).join(' · ')}</Muted>
              <SeenIt onPick={(status) => addShow({ id: w.id, title: w.title, img: w.img, format: w.format, year: w.year }, status)} />
              <Button small title="Remove" onPress={() => watchLater(w)} />
            </View>
          ))}
        </Shelf>
      )}

      {genres.length > 0 && (
        <Panel style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 19, fontWeight: '800' }}>Your taste</Text>
          {[['Genres', genres], ['Themes', themes], ['Studios', studios]].filter(([, r]) => r.length).map(([title, entries]) => (
            <View key={title} style={{ gap: 4 }}>
              <Text style={{ color: t.text, fontWeight: '700' }}>{title}</Text>
              {entries.map((e) => (
                <View key={e.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: t.text, width: 120, fontSize: 13 }} numberOfLines={1}>{e.name}</Text>
                  <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: t.raised }}><View style={{ width: `${Math.max(8, e.share * 100)}%`, height: '100%', borderRadius: 4, backgroundColor: t.accent }} /></View>
                </View>
              ))}
            </View>
          ))}
          <Muted style={{ fontSize: 12 }}>Based on: {frozen.slice(0, 6).map((s) => s.title).join(', ')}{frozen.length > 6 && ` and ${frozen.length - 6} more`}.</Muted>
        </Panel>
      )}
      {dismissed.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Muted style={{ flex: 1 }}>{dismissed.length} marked “Not interested”.</Muted>
          <Button small title="Restore all" onPress={() => dismissed.forEach((id) => dispatch({ type: 'dismiss', id, remove: true }))} />
        </View>
      )}
    </ScrollView>
  );
}
