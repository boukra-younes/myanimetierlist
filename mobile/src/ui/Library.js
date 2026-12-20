// The Library, as the website's (src/components/Library.jsx): every show on the list and in Plan to Watch,
// by status, searched, filtered, sorted and grouped, as posters or rows, one per series if wanted; Up next on top;
// select shows to move, list, queue, change on MyAnimeList or remove; export as CSV.
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { STATUSES, STATUS_LABELS } from '../../../shared/schema.js';
import { NO_FILTERS, SORTS, facets, filterItems, filterLabel, tierOfMap, toCSV } from '../../../src/lib/filters.js';
import { fetchDetails } from '../../../src/lib/mal.js';
import { pref } from '../../../src/lib/storage.js';
import { collect, seriesScore } from '../../../src/lib/series.js';
import { shareText } from '../lib/files';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Chip, H1, Muted, Panel, Picker, Search } from './kit';
import { Segmented } from './charts';
import { words } from './Details';
import { SeenIt } from './shows';
import { AddToList, ManageLists, Queue } from './Extras';
import { readable, useTheme } from '../theme';
import { useApp } from '../state/app';

const GROUPS = { '': 'No grouping', tier: 'Tier', status: 'Status', year: 'Year' };
const fetching = new Set();
const SCORES = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

function Badge({ children, style }) { return <View style={[styles.badge, style]}>{children}</View>; }

function Tick({ on, onPress, label }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: '#fff', backgroundColor: on ? t.accent : 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
      {on && <Icon name="check" size={15} color="#fff" />}
    </Pressable>
  );
}

const Entry = memo(function Entry({ item, rows, width, checked, tier, tiers, onToggle, onOpen, onMove, onEdit, onAdd, onRemove }) {
  const t = useTheme();
  const locked = tier?.locked;
  const label = item.planned ? 'Plan to Watch' : tier?.name ?? 'Unranked';
  const controls = item.planned ? (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      <SeenIt onPick={(status) => onAdd({ id: item.id, title: item.title, img: item.img, format: item.format, year: item.year, en: true }, status)} />
      <Button small icon="x" label={`Remove ${item.title} from your list`} onPress={() => onRemove(item)} />
    </View>
  ) : (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      <Picker label="Tier" value={tier?.id ?? 'pool'} any={null} onChange={(v) => onMove(item.id, v)} options={tiers.filter((x) => !x.locked || x.id === tier?.id).map((x) => [x.id, x.name])} />
      {onEdit ? <>
        <Picker label="Status" value={item.status} any={null} onChange={(v) => onEdit(item.id, { status: v })} options={STATUSES.map((s) => [s, STATUS_LABELS[s]])} />
        <Picker label="Score" value={String(item.score || 0)} any={null} onChange={(v) => onEdit(item.id, { score: Number(v) })} options={[['0', 'No score'], ...SCORES.map((n) => [String(n), `${n}/10`])]} />
      </> : <Muted style={{ fontSize: 12, alignSelf: 'center' }}>{STATUS_LABELS[item.status]}</Muted>}
    </View>
  );
  const meta = [item.year, words(item.format), item.studio].filter(Boolean).join(' · ') || STATUS_LABELS[item.status];
  if (rows) {
    return (
      <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.line, backgroundColor: checked ? t.raised : 'transparent', opacity: locked ? 0.85 : 1 }}>
        <Pressable onPress={() => onOpen(item.id)} onLongPress={() => onToggle(item.id)} accessibilityLabel={`Details of ${item.title}`}>
          <Cover item={item} style={{ width: 56, height: 80 }} radius={8} />
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Badge style={{ backgroundColor: tier?.color ?? t.raised }}><Text style={{ color: tier?.color ? readable(tier.color) : t.text, fontWeight: '800', fontSize: 11 }}>{label}</Text></Badge>
            {item.score > 0 && <Text style={{ color: t.text, fontWeight: '700' }}>★ {item.score}</Text>}
          </View>
          <Text style={{ color: t.text, fontWeight: '700' }} numberOfLines={2}>{item.title}</Text>
          <Muted style={{ fontSize: 12 }}>{meta}</Muted>
          {controls}
        </View>
        <Pressable onPress={() => onToggle(item.id)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={`Select ${item.title}`}
          style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: checked ? t.accent : t.muted, backgroundColor: checked ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {checked && <Icon name="check" size={15} color="#fff" />}
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ width, marginBottom: 14, gap: 4 }}>
      <Pressable onPress={() => onOpen(item.id)} onLongPress={() => onToggle(item.id)} accessibilityRole="button" accessibilityLabel={`Details of ${item.title}`}>
        <Cover item={item} style={[{ width, height: width * 1.42 }, checked && { borderWidth: 3, borderColor: t.accent }]} radius={12}>
          <Badge style={{ position: 'absolute', left: 6, bottom: 6, backgroundColor: tier ? tier.color : 'rgba(0,0,0,0.7)' }}>
            <Text style={{ color: tier ? readable(tier.color) : '#fff', fontWeight: '800', fontSize: 11 }}>{label}</Text>
          </Badge>
          {item.score > 0 && <View style={styles.score}><Icon name="star" size={9} color="#fff" /><Text style={styles.scoreText}>{item.score}</Text></View>}
          <Tick on={checked} onPress={() => onToggle(item.id)} label={`Select ${item.title}`} />
        </Cover>
      </Pressable>
      <Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }} numberOfLines={2}>{item.title}</Text>
      <Muted style={{ fontSize: 11 }} numberOfLines={1}>{meta}</Muted>
      {controls}
    </View>
  );
});

function SeriesEntry({ members, items, same, series, tierOf, width, rows, onOpen }) {
  const t = useTheme();
  const lead = items[members[0]];
  const watched = members.filter((id) => !items[id].planned);
  const score = seriesScore(watched, series, (id) => items[id].score, same);
  const tier = tierOf.get(lead.id);
  const note = [watched.length && `${watched.length} watched`, members.length - watched.length && `${members.length - watched.length} planned`].filter(Boolean).join(' · ');
  const cover = (
    <Cover item={lead} style={{ width: rows ? 56 : width, height: (rows ? 56 : width) * 1.42 }} radius={rows ? 8 : 12}>
      <View style={[styles.score, { left: 6, right: undefined, top: 6, bottom: undefined }]}><Icon name="cards" size={9} color="#fff" /><Text style={styles.scoreText}>{members.length}</Text></View>
      {score > 0 && <View style={styles.score}><Icon name="star" size={9} color="#fff" /><Text style={styles.scoreText}>{score}</Text></View>}
      {tier && !rows && <Badge style={{ position: 'absolute', left: 6, bottom: 6, backgroundColor: tier.color }}><Text style={{ color: readable(tier.color), fontWeight: '800', fontSize: 11 }}>{tier.name}</Text></Badge>}
    </Cover>
  );
  return (
    <Pressable onPress={() => onOpen(lead.id)} accessibilityRole="button" accessibilityLabel={`All parts of ${lead.title}`}
      style={rows ? { flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.line } : { width, marginBottom: 14, gap: 4 }}>
      {cover}
      <View style={{ flex: rows ? 1 : undefined, gap: 2 }}>
        <Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }} numberOfLines={2}>{lead.title}</Text>
        <Muted style={{ fontSize: 11 }}>{note}</Muted>
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: 12 }}>See all parts</Text>
      </View>
    </Pressable>
  );
}

export default function Library() {
  const t = useTheme();
  const { list: board, ws, act, dispatch, preset, openDetails, editMal, addShow, watchLater, unsave, notify, user, queue, collections,
    libSeries: bySeries, setLibSeries, series, seriesBusy, setSeriesOpen, offerRemoval, writerRemove } = useApp();
  const watchlist = ws.watchlist;
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  useEffect(() => {
    if (!preset) return;
    const { at, ...rest } = preset;
    setQuery('');
    setFilters({ ...NO_FILTERS, ...Object.fromEntries(Object.entries(rest).filter(([k, v]) => k in NO_FILTERS && v !== undefined).map(([k, v]) => [k, String(v)])) });
  }, [preset]);
  const [sort, setSort] = useState(() => (SORTS[pref.get('lib-sort')] ? pref.get('lib-sort') : 'title'));
  const [reverse, setReverse] = useState(false);
  const [view, setView] = useState(() => (pref.get('lib-view') === 'rows' ? 'rows' : 'grid'));
  const [group, setGroup] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [checked, setChecked] = useState(() => new Set());
  const [listing, setListing] = useState(false);
  const [managing, setManaging] = useState(false);
  const [progress, setProgress] = useState('');

  // Plan to Watch lives outside the boards; the Library shows it alongside, with details fetched for sorting.
  const [extra, setExtra] = useState({});
  const bare = Object.keys(watchlist).filter((id) => !board.items[id] && !extra[id]);
  useEffect(() => {
    if (!bare.length) return;
    fetchDetails(bare, (found) => setExtra((e) => ({ ...e, ...found }))).catch(() => {});
  }, [bare.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    const planned = Object.values(watchlist).filter((w) => !board.items[w.id])
      .map((w) => ({ ...extra[w.id], ...w, addedAt: w.at, status: 'plan_to_watch', score: 0, planned: true }));
    return { ...board, items: { ...board.items, ...Object.fromEntries(planned.map((p) => [p.id, p])) }, pool: [...board.pool, ...planned.map((p) => p.id)] };
  }, [board, watchlist, extra]);
  const all = useMemo(() => Object.values(list.items), [list]);
  const q = useDeferredValue(query);
  const members = useMemo(() => new Set(collections.find((c) => c.id === filters.collection)?.ids ?? []), [collections, filters.collection]);
  const shown = useMemo(() => filterItems(list, q, filters, sort, reverse, members), [list, q, filters, sort, reverse, members]);
  const tierOf = useMemo(() => tierOfMap(list), [list]);
  const { genres, years, formats, studios } = useMemo(() => facets(list), [list]);
  const selected = [...checked].filter((id) => list.items[id]);
  const onBoard = selected.filter((id) => board.items[id]);
  const plannedSelected = selected.filter((id) => !board.items[id]);
  const hidden = selected.length - shown.filter((i) => checked.has(i.id)).length;
  const missing = all.filter((i) => !i.genres && !i.planned).map((i) => i.id);
  const lockedSelected = selected.filter((id) => tierOf.get(id)?.locked).length;
  const scored = shown.filter((i) => i.score);
  const active = Object.entries(filters).filter(([, v]) => v);
  const tiers = useMemo(() => [...list.tiers.map((x) => ({ id: x.id, name: x.name, locked: x.locked })), { id: 'pool', name: 'Unranked' }], [list.tiers]);
  const cols = width >= 700 ? 4 : 2;
  const cw = (width - 24 - (cols - 1) * 10) / cols;

  const groupOf = { tier: (i) => tierOf.get(i.id)?.name ?? 'Unranked', status: (i) => STATUS_LABELS[i.status], year: (i) => (i.year ? String(i.year) : 'Year unknown') }[group];
  const order = { tier: [...list.tiers.map((x) => x.name), 'Unranked'], status: STATUSES.map((s) => STATUS_LABELS[s]), year: [...years.map(String), 'Year unknown'] }[group];
  const arranged = groupOf ? [...shown].sort((a, b) => order.indexOf(groupOf(a)) - order.indexOf(groupOf(b))) : shown;
  // Rows of the list: a group heading, then its entries (in rows of posters for the poster view).
  const data = useMemo(() => {
    const sections = [];
    for (const item of arranged) {
      const name = groupOf ? groupOf(item) : '';
      if (sections.at(-1)?.name !== name) sections.push({ name, items: [] });
      sections.at(-1).items.push(item);
    }
    const out = [];
    for (const s of sections) {
      if (s.name) out.push({ key: `h:${s.name}`, head: s.name, n: s.items.length });
      const entries = bySeries
        ? collect(s.items.map((i) => i.id), series, (id) => list.items[id], list.same).filter((m) => list.items[m[0]]).map((m) => (m.length > 1 ? { members: m, item: list.items[m[0]] } : { item: list.items[m[0]] }))
        : s.items.map((item) => ({ item }));
      if (view === 'rows') entries.forEach((e) => out.push({ key: `${e.members ? 's' : 'e'}${e.item.id}`, cells: [e] }));
      else for (let i = 0; i < entries.length; i += cols) out.push({ key: `r:${s.name}:${entries[i].item.id}`, cells: entries.slice(i, i + cols) });
    }
    return out;
  }, [arranged, groupOf, bySeries, series, list, view, cols]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setChecked((c) => ([...c].every((id) => list.items[id]) ? c : new Set([...c].filter((id) => list.items[id])))); }, [list.items]);
  async function loadDetails() {
    if (fetching.has(list.id) || !missing.length) return;
    fetching.add(list.id);
    setProgress(`Loading details 0 of ${missing.length}…`);
    try {
      await fetchDetails(missing, (metaById, done) => { dispatch({ type: 'meta', listId: list.id, metaById }); setProgress(`Loading details ${done} of ${missing.length}…`); });
      setProgress('');
    } catch (error) { setProgress(''); notify(error.message, true); }
    fetching.delete(list.id);
  }
  useEffect(() => { loadDetails(); }, [missing.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const latest = useRef({});
  latest.current = { act, openDetails, addShow };
  const [handlers] = useState(() => ({
    toggle: (id) => setChecked((c) => { const next = new Set(c); if (!next.delete(id)) next.add(id); return next; }),
    open: (id) => latest.current.openDetails(id),
    move: (id, to) => latest.current.act({ type: 'move', ids: [id], to }),
    add: (item, status) => latest.current.addShow(item, status),
  }));
  const removeOne = (item) => Alert.alert(`Remove “${item.title}”?`,
    item.planned ? 'It is removed from Plan to Watch and from your MyAnimeList, and that cannot be undone.' : 'It comes off your tier list but stays on your MyAnimeList. You can undo this on the Tier list tab.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove from list', style: 'destructive', onPress: () => {
      if (item.planned) unsave(item.id); else act({ type: 'remove', ids: [item.id] });
      offerRemoval([item]);
      setChecked((c) => { const n = new Set(c); n.delete(item.id); return n; });
    } }]);
  const removeSelected = () => {
    const gone = selected.filter((id) => !tierOf.get(id)?.locked).map((id) => list.items[id]);
    Alert.alert(`Remove ${gone.length} anime?`,
      `${gone.slice(0, 12).map((i) => i.title).join(', ')}${gone.length > 12 ? '…' : ''}\n\n${user
        ? 'They are also deleted from your MyAnimeList, with their status and score. That cannot be undone: Undo only brings them back here.'
        : plannedSelected.length > 0 ? 'Plan to Watch shows are also removed from your MyAnimeList, and that cannot be undone.' : 'You are not logged in with MyAnimeList, so their entries there stay. You can undo this.'}`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove from list', style: 'destructive', onPress: () => {
        act({ type: 'remove', ids: onBoard });
        if (user) onBoard.filter((id) => !tierOf.get(id)?.locked).forEach((id) => writerRemove(id));
        plannedSelected.forEach((id) => unsave(id));
        if (gone.length) offerRemoval(gone);
      } }]);
  };
  const bulkMal = (patch) => Alert.alert(`Change ${onBoard.length} anime on MyAnimeList?`,
    `${patch.status ? `Status becomes “${STATUS_LABELS[patch.status]}”.` : `Score becomes ${patch.score || 'empty'}.`} This edits your real list and Undo does not reverse it.`,
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Change them', onPress: () => onBoard.forEach((id) => editMal(id, patch)) }]);
  const setF = (key) => (v) => setFilters((f) => ({ ...f, [key]: v }));
  const statusCount = (s) => all.filter((i) => i.status === s).length;

  const head = (
    <View style={{ gap: 10, marginBottom: 12 }}>
      <H1>Library</H1>
      <Queue />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {[['', 'All', all.length], ...STATUSES.map((s) => [s, STATUS_LABELS[s], statusCount(s)])].filter(([s, , n]) => !s || n).map(([s, label, n]) => (
          <Chip key={s || 'all'} title={label} count={n} on={filters.status === s} onPress={() => setFilters((f) => ({ ...f, status: s }))} />
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Search value={query} onChange={setQuery} placeholder="Title or #MAL id" label="Search library" /></View>
        <Button title={`Filters${active.length ? ` (${active.length})` : ''}`} onPress={() => setShowFilters((v) => !v)} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <Picker label="Sort" value={sort} any={null} onChange={(v) => { setSort(v); pref.set('lib-sort', v); }} options={Object.entries(SORTS)} />
        <Button small icon="sort" label={reverse ? 'Normal order' : 'Reverse order'} onPress={() => setReverse((r) => !r)} style={reverse && { borderWidth: 2, borderColor: t.accent }} />
        <Picker label="Group" value={group} any={null} onChange={setGroup} options={Object.entries(GROUPS)} />
        <Button small icon="cards" title="One per series" onPress={() => setLibSeries(!bySeries)} style={bySeries && { borderWidth: 2, borderColor: t.accent }} />
        <Segmented label="Layout" value={view} onChange={(v) => { setView(v); pref.set('lib-view', v); }} options={[['grid', 'Posters'], ['rows', 'Rows']]} />
      </View>
      {showFilters && (
        <Panel style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Picker label="Score" value={filters.score} onChange={setF('score')} options={[...[10, 9, 8, 7, 6, 5].map((n) => [String(n), `${n}+`]), ['none', 'Unscored'], ...(filters.score.startsWith('=') ? [[filters.score, `Exactly ${filters.score.slice(1)}`]] : [])]} />
          <Picker label="Genre" value={filters.genre} onChange={setF('genre')} options={genres.map((g) => [g, g])} />
          <Picker label="Year" value={filters.year} onChange={setF('year')} options={years.map((y) => [String(y), String(y)])} />
          <Picker label="Format" value={filters.format} onChange={setF('format')} options={formats.map((f) => [f, words(f)])} />
          <Picker label="Studio" value={filters.studio} onChange={setF('studio')} options={studios.map((s) => [s, s])} />
          <Picker label="Tier" value={filters.tier} onChange={setF('tier')} options={tiers.map((x) => [x.id, x.name])} />
          <Picker label="Ranked" value={filters.ranked} onChange={setF('ranked')} options={[['yes', 'Ranked'], ['no', 'Not ranked']]} />
          <Picker label="List" value={filters.collection} onChange={setF('collection')} options={collections.map((c) => [c.id, `${c.name} (${c.ids.length})`])} />
          <Button small icon="lists" title="Manage lists" onPress={() => setManaging(true)} />
        </Panel>
      )}
      {active.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {active.map(([k, v]) => <Chip key={k} on title={`${filterLabel(k, v, list, collections)}  ×`} onPress={() => setFilters((f) => ({ ...f, [k]: '' }))} />)}
          <Button small kind="outline" title="Clear all filters" onPress={() => setFilters(NO_FILTERS)} />
        </View>
      )}
      <Muted>{shown.length} of {all.length} anime match{scored.length > 0 && ` · mean score ${(scored.reduce((n, i) => n + i.score, 0) / scored.length).toFixed(1)}`}</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {progress ? <Muted>{progress}</Muted> : missing.length > 0 && <Button small title={`Fetch missing details (${missing.length})`} onPress={loadDetails} />}
        <Button small title="Select all" disabled={!shown.length} onPress={() => setChecked((c) => new Set([...c, ...shown.map((i) => i.id)]))} />
        <Button small title="Surprise me" disabled={!shown.length} onPress={() => openDetails(shown[Math.floor(Math.random() * shown.length)].id)} />
        <Button small icon="download" title="Export CSV" disabled={!shown.length} onPress={() => shareText(`${list.title.replace(/[^\w-]+/g, '_')}.csv`, toCSV(list, shown), 'text/csv').catch((e) => notify(e.message, true))} />
      </View>
      {bySeries && !!seriesBusy && <Muted>{seriesBusy}</Muted>}
      {!shown.length && <Panel><Muted>{all.length ? 'Nothing matches. Try clearing filters.' : 'This list is empty. Import anime from Settings on the Tier list tab.'}</Muted></Panel>}
    </View>
  );

  const cell = ({ item, members: m }) => {
    if (m) return <SeriesEntry key={`s${item.id}`} members={m} items={list.items} same={list.same} series={series} tierOf={tierOf} width={cw} rows={view === 'rows'} onOpen={setSeriesOpen} />;
    return <Entry key={item.id} item={item} rows={view === 'rows'} width={cw} checked={checked.has(item.id)} tier={tierOf.get(item.id)} tiers={tiers}
      onToggle={handlers.toggle} onOpen={handlers.open} onMove={handlers.move} onEdit={editMal} onAdd={handlers.add} onRemove={removeOne} />;
  };
  const open = list.tiers.filter((x) => !x.locked);
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={data} keyExtractor={(r) => r.key} ListHeaderComponent={head} contentContainerStyle={{ padding: 12, paddingBottom: selected.length ? 220 : 40 }}
        initialNumToRender={10} windowSize={7}
        renderItem={({ item: r }) => (r.head
          ? <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '800', marginVertical: 8 }}>{r.head} <Text style={{ color: t.muted }}>{r.n}</Text></Text>
          : <View style={{ flexDirection: 'row', gap: 10 }}>{r.cells.map(cell)}</View>)} />
      {selected.length > 0 && (
        <View accessibilityLabel="Selected anime" style={[styles.bulk, { backgroundColor: t.glass, borderColor: t.line }]}>
          <Text style={{ color: t.text, fontWeight: '800' }}>{selected.length} selected{hidden > 0 ? ` (${hidden} hidden by filters)` : ''}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {onBoard.length > 0 && <Picker label="Move to tier" value="" any={null} onChange={(v) => act({ type: 'move', ids: onBoard, to: v })} options={[...open.map((x) => [x.id, x.name]), ['pool', 'Unranked']]} />}
            <Button small icon="lists" title="Add to list" onPress={() => setListing(true)} />
            {plannedSelected.some((id) => watchlist[id]) && <Button small title="Add to Up next" onPress={() => { queue.add(plannedSelected.filter((id) => watchlist[id])); setChecked(new Set()); }} />}
            {editMal && onBoard.length > 0 && <>
              <Picker label="Set status" value="" any={null} onChange={(v) => bulkMal({ status: v })} options={STATUSES.map((s) => [s, STATUS_LABELS[s]])} />
              <Picker label="Set score" value="" any={null} onChange={(v) => bulkMal({ score: Number(v) })} options={[...SCORES.map((n) => [String(n), String(n)]), ['0', 'No score']]} />
            </>}
            <Button small kind="danger" title="Remove" disabled={selected.length === lockedSelected} onPress={removeSelected} />
            <Button small title="Deselect all" onPress={() => setChecked(new Set())} />
          </View>
          {lockedSelected > 0 && <Muted style={{ fontSize: 12 }}>{lockedSelected} in locked tiers will not move or be removed</Muted>}
        </View>
      )}
      {listing && <AddToList ids={selected} onClose={() => { setListing(false); setChecked(new Set()); }} />}
      {managing && <ManageLists onShow={(id) => setFilters((f) => ({ ...f, collection: id }))} onClose={() => setManaging(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, minWidth: 24, alignItems: 'center' },
  score: { position: 'absolute', bottom: 6, right: 6, flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 },
  scoreText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  bulk: { position: 'absolute', left: 8, right: 8, bottom: 8, borderRadius: 18, borderWidth: 1, padding: 12, gap: 8 },
});
