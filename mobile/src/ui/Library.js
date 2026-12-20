// The Library: every show on the list, searchable, by status, sorted; each with its tier and score.
// A tap opens the show's details; filters set from Statistics or Profile show as chips.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { STATUSES, STATUS_LABELS } from '../../../shared/schema.js';
import { NO_FILTERS, SORTS, filterItems, filterLabel, tierOfMap } from '../../../src/lib/filters.js';
import { pref } from '../../../src/lib/storage.js';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Chip, H1, Muted, Search } from './kit';
import { readable, useTheme } from '../theme';
import { useApp } from '../state/app';

export default function Library() {
  const t = useTheme();
  const { list, preset, openDetails } = useApp();
  // Filters set from Statistics or Profile (a genre, tier, score…), shown as chips that can be cleared.
  const [extra, setExtra] = useState({});
  useEffect(() => {
    if (!preset) return;
    const { at, status: st = '', ...rest } = preset;
    setStatus(st); setQuery('');
    setExtra(Object.fromEntries(Object.entries(rest).filter(([k, v]) => k in NO_FILTERS && v !== '' && v !== undefined).map(([k, v]) => [k, String(v)])));
  }, [preset]);
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState(() => (SORTS[pref.get('lib-sort')] ? pref.get('lib-sort') : 'title'));
  const [reverse, setReverse] = useState(false);
  const q = useDeferredValue(query);
  const all = useMemo(() => Object.values(list.items), [list.items]);
  const shown = useMemo(() => filterItems(list, q, { ...NO_FILTERS, ...extra, status }, sort, reverse), [list, q, status, extra, sort, reverse]);
  const tierOf = useMemo(() => tierOfMap(list), [list]);
  const cols = width >= 700 ? 4 : 3;
  const cw = (width - 24 - (cols - 1) * 10) / cols;
  const scored = shown.filter((i) => i.score > 0);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, all.filter((i) => i.status === s).length])), [all]);

  const head = (
    <View style={{ gap: 10, marginBottom: 12 }}>
      <H1>Library</H1>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip title="All" count={all.length} on={!status} onPress={() => setStatus('')} />
        {STATUSES.filter((s) => counts[s]).map((s) => <Chip key={s} title={STATUS_LABELS[s]} count={counts[s]} on={status === s} onPress={() => setStatus(s)} />)}
      </ScrollView>
      {Object.keys(extra).length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {Object.entries(extra).map(([k, v]) => (
            <Chip key={k} on title={`${filterLabel(k, v, list)}  ×`} onPress={() => setExtra(({ [k]: _, ...rest }) => rest)} />
          ))}
        </View>
      )}
      <Search value={query} onChange={setQuery} placeholder="Title or #MAL id" label="Search library" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
        {Object.entries(SORTS).map(([k, label]) => <Chip key={k} title={label} on={sort === k} onPress={() => { setSort(k); pref.set('lib-sort', k); }} />)}
        <Button small icon="sort" label={reverse ? 'Normal order' : 'Reverse order'} onPress={() => setReverse((r) => !r)} />
      </ScrollView>
      <Muted>{shown.length} of {all.length} anime match{scored.length > 0 && ` · mean score ${(scored.reduce((n, i) => n + i.score, 0) / scored.length).toFixed(1)}`}</Muted>
    </View>
  );

  return (
    <>
      <FlatList data={shown} key={cols} numColumns={cols} keyExtractor={(i) => i.id} ListHeaderComponent={head}
        contentContainerStyle={{ padding: 12, paddingBottom: 40 }} columnWrapperStyle={{ gap: 10 }} initialNumToRender={18} windowSize={7}
        ListEmptyComponent={<Muted>{all.length ? 'Nothing matches. Try clearing the search.' : 'This list is empty.'}</Muted>}
        renderItem={({ item: it }) => {
          const tier = tierOf.get(it.id);
          return (
            <Pressable onPress={() => openDetails(it.id)} accessibilityRole="button" accessibilityLabel={`Details of ${it.title}`} style={{ width: cw, marginBottom: 14 }}>
              <Cover item={it} style={{ width: cw, height: cw * 1.42 }} radius={12}>
                <View style={[styles.tier, { backgroundColor: tier ? tier.color : 'rgba(0,0,0,0.7)' }]}>
                  <Text style={{ color: tier ? readable(tier.color) : '#fff', fontWeight: '800', fontSize: 11 }}>{it.planned ? 'Plan to Watch' : tier ? tier.name : 'Unranked'}</Text>
                </View>
                {it.score > 0 && <View style={styles.score}><Icon name="star" size={9} color="#fff" /><Text style={styles.scoreText}>{it.score}</Text></View>}
              </Cover>
              <Text style={{ color: t.text, fontWeight: '600', fontSize: 13, marginTop: 6 }} numberOfLines={2}>{it.title}</Text>
              <Text style={{ color: t.muted, fontSize: 11 }} numberOfLines={1}>{[it.year, it.format, STATUS_LABELS[it.status]].filter(Boolean).join(' · ')}</Text>
            </Pressable>
          );
        }} />
    </>
  );
}

const styles = StyleSheet.create({
  tier: { position: 'absolute', left: 6, bottom: 6, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, minWidth: 24, alignItems: 'center' },
  score: { position: 'absolute', bottom: 6, right: 6, flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 },
  scoreText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { padding: 18, paddingBottom: 34, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  tierBtn: { minWidth: 46, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3 },
});
