// The Tier list tab, as the website's Editor: counts and tools, the new-sequel notice, Currently watching,
// the board (every season, or one card per series) and the Unranked row with its search and sort.
import { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import TierBoard from '../ui/TierBoard';
import Picture from '../ui/Picture';
import Settings, { Importer } from '../ui/Settings';
import { SequelReview, ShareLink, Watching } from '../ui/Extras';
import { Segmented } from '../ui/charts';
import { Button, Muted, Panel, Picker } from '../ui/kit';
import { pref } from '../../../src/lib/storage.js';
import { useApp } from '../state/app';
import { useTheme } from '../theme';

export default function TierList() {
  const t = useTheme();
  const { list, board, act, move, dispatch, canUndo, canRedo, undo, redo, user, mal, loadMal, sequels, seriesBusy, series, openDetails } = useApp();
  const [picture, setPicture] = useState(false);
  const [settings, setSettings] = useState(false);
  const [linking, setLinking] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [search, setSearch] = useState('');
  const [poolSort, setPoolSort] = useState('added');
  const total = Object.keys(list.items).length;
  const ranked = list.tiers.reduce((n, tier) => n + tier.items.length, 0);
  const grouped = !!list.settings.series;
  const q = search.trim().toLowerCase();
  const poolIds = useMemo(() => {
    let ids = board.pool.filter((id) => !q || board.items[id]?.title.toLowerCase().includes(q));
    if (poolSort === 'title') ids = [...ids].sort((a, b) => board.items[a].title.localeCompare(board.items[b].title));
    if (poolSort === 'score') ids = [...ids].sort((a, b) => (board.items[b].score || 0) - (board.items[a].score || 0));
    return ids;
  }, [board, q, poolSort]);
  const header = (
    <View style={{ gap: 8, marginBottom: 12 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 26, fontWeight: '800' }} numberOfLines={1}>{list.title}</Text>
      <Muted>{total} anime · {ranked} ranked · {total - ranked} unranked · long-press a cover to drag it</Muted>
      <View accessibilityRole="progressbar" accessibilityLabel="Share of anime ranked" accessibilityValue={{ min: 0, max: total || 1, now: ranked }} style={{ height: 5, borderRadius: 3, backgroundColor: t.raised }}>
        <View style={{ height: 5, borderRadius: 3, backgroundColor: t.accent, width: `${(ranked / (total || 1)) * 100}%` }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Button small icon="undo" title="Undo" onPress={undo} disabled={!canUndo} />
        <Button small title="Redo" onPress={redo} disabled={!canRedo} />
        {(user || pref.get('username')) && <Button small icon="refresh" title="Refresh" disabled={!!mal.busy} onPress={loadMal} />}
        <Button small icon="image" title="Save image" disabled={!total} onPress={() => setPicture(true)} />
        <Button small icon="link" title="Share link" disabled={!total} onPress={() => setLinking(true)} />
        <Button small icon="gear" title="Settings" onPress={() => setSettings(true)} />
      </ScrollView>
      <Segmented label="Seasons" value={grouped ? 'series' : 'every'} onChange={(v) => dispatch({ type: 'settings', listId: list.id, patch: { series: v === 'series' } })}
        options={[['every', 'Every season'], ['series', 'One per series']]} />
      {grouped && (seriesBusy || !series) && <Muted>{seriesBusy || 'Grouping series…'}</Muted>}
      {!!(mal.busy || mal.syncing) && <Muted>{mal.busy || mal.syncing}</Muted>}
      {!!mal.error && <Text style={{ color: t.danger }}>{mal.error}</Text>}
      {!total && !user && <Importer open />}
      {sequels.show && (
        <Panel style={{ gap: 8 }} >
          <Text style={{ color: t.text }} accessibilityLabel="New sequels">{sequels.found.length === 1 ? 'A sequel of a show you watched is' : `${sequels.found.length} sequels of shows you watched are`} not on your list.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small kind="primary" title="Choose which to add" onPress={() => setReviewing(true)} />
            <Button small title="Not now" onPress={sequels.later} />
          </View>
        </Panel>
      )}
      <Watching />
    </View>
  );
  const poolTools = (
    <View style={{ marginTop: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search unranked" placeholderTextColor={t.muted} accessibilityLabel="Search unranked"
          style={{ flex: 1, color: t.text, backgroundColor: t.raised, borderRadius: 12, paddingHorizontal: 12, height: 40 }} />
        <Picker label="Sort" value={poolSort} any={null} onChange={setPoolSort} options={[['added', 'List order'], ['title', 'Title'], ['score', 'My score']]} />
        <Button small title="Random pick" disabled={!list.pool.length} onPress={() => openDetails(list.pool[Math.floor(Math.random() * list.pool.length)])} />
      </View>
      {q && !poolIds.length && <Muted>No matches</Muted>}
    </View>
  );
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <TierBoard list={board} act={act} onMove={move} header={header} poolIds={poolIds} poolTools={poolTools} />
      <Picture visible={picture} onClose={() => setPicture(false)} />
      <Settings visible={settings} onClose={() => setSettings(false)} />
      {linking && <ShareLink onClose={() => setLinking(false)} />}
      {reviewing && <SequelReview onClose={() => setReviewing(false)} />}
    </SafeAreaView>
  );
}
