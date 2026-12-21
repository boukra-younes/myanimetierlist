// Pieces shared by Discover, Seasonal and For you: a poster card, a row card, "Watch later", "Seen it" and a shelf.
import { Linking, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { STATUSES, STATUS_LABELS } from '../../../shared/schema.js';
import { KINDS } from '../../../src/lib/shelves.js';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Muted, Picker } from './kit';
import { words } from './Details';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

/** Adding to the board means the show was started, so the status is asked for. */
export function SeenIt({ onPick }) {
  return <Picker label="Seen it" any="add as…" options={STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => [s, STATUS_LABELS[s]])} value="" onChange={(s) => s && onPick(s)} />;
}

/** Watch later and Seen it for a show not on the list; its status and tier when it is. */
export function ShowActions({ show, toItem }) {
  const t = useTheme();
  const { list, ws, watchLater, addShow, act, editMal } = useApp();
  const item = list.items[show.id];
  if (item) {
    const tier = list.tiers.find((x) => x.items.includes(show.id));
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <Picker label="Tier" any={null} value={tier?.id ?? 'pool'} options={[...list.tiers.filter((x) => !x.locked || x === tier).map((x) => [x.id, x.name]), ['pool', 'Unranked']]}
          onChange={(to) => !tier?.locked && act({ type: 'move', ids: [show.id], to, before: null })} />
        {editMal ? <Picker label="Status" any={null} value={item.status} options={STATUSES.map((st) => [st, STATUS_LABELS[st]])} onChange={(st) => editMal(show.id, { status: st })} />
          : <Text style={{ color: t.muted, fontSize: 12, fontWeight: '700' }}>{STATUS_LABELS[item.status]}</Text>}
        {editMal && <Picker label="Score" any={null} value={String(item.score || 0)} options={[['0', 'No score'], ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => [String(n), `${n}/10`])]} onChange={(v) => editMal(show.id, { score: Number(v) })} />}
      </View>
    );
  }
  const saved = !!ws.watchlist[show.id];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      <Button small kind={saved ? 'plain' : 'primary'} icon={saved ? 'check' : undefined} title={saved ? 'Saved' : 'Watch later'} onPress={() => watchLater(show)} />
      <SeenIt onPick={(status) => addShow(toItem ? toItem(show) : show, status)} />
    </View>
  );
}

/** Columns of posters that fit the screen. */
export function useColumns(min = 112) {
  const { width } = useWindowDimensions();
  const cols = Math.max(2, Math.floor((width - 24) / min));
  return { cols, w: (width - 24 - (cols - 1) * 10) / cols };
}

/** A poster with its title, facts and actions. `tags`: little labels on the cover. */
export function Poster({ show, width, tags = [], why, toItem, extra }) {
  const t = useTheme();
  const { openDetails } = useApp();
  return (
    <View style={{ width, marginBottom: 16, gap: 4 }}>
      <Pressable onPress={() => openDetails(show.id)} accessibilityRole="button" accessibilityLabel={`Details of ${show.title}`}>
        <Cover item={show} style={{ width, height: width * 1.42 }} radius={12}>
          <View style={{ position: 'absolute', left: 6, right: 6, bottom: 6, gap: 3, alignItems: 'flex-start' }}>
            {tags.filter(Boolean).map((tag) => <Text key={tag} style={{ backgroundColor: 'rgba(0,0,0,0.78)', color: '#fff', fontSize: 11, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' }}>{tag}</Text>)}
          </View>
        </Cover>
      </Pressable>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 14 }} numberOfLines={2}>{show.title}</Text>
      <Muted style={{ fontSize: 12, lineHeight: 16 }} numberOfLines={1}>{[show.year, words(show.format), show.episodes && `${show.episodes} eps`, show.anilistScore && `${show.anilistScore}% score`].filter(Boolean).join(' · ')}</Muted>
      {!!why && <Text style={{ color: t.accent, fontSize: 12 }} numberOfLines={2}>{why}</Text>}
      <ShowActions show={show} toItem={toItem} />
      {extra}
    </View>
  );
}

/** A grid of posters. */
export function Grid({ shows, render }) {
  const { cols, w } = useColumns();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{shows.map((s) => render(s, w))}{shows.length % cols ? Array.from({ length: cols - (shows.length % cols) }, (_, i) => <View key={`gap${i}`} style={{ width: w }} />) : null}</View>;
}

/** One show as a row: cover, title, facts, synopsis and actions. */
export function Row({ show, place, toItem, numbers }) {
  const t = useTheme();
  const { openDetails } = useApp();
  return (
    <View style={{ flexDirection: 'row', gap: 12, padding: 12, borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, marginBottom: 10 }}>
      <Pressable onPress={() => openDetails(show.id)} accessibilityRole="button" accessibilityLabel={`Details of ${show.title}`}>
        <Cover item={show} style={{ width: 78, height: 111 }} radius={8} />
        {place && <Text style={{ position: 'absolute', top: -6, left: -6, minWidth: 26, textAlign: 'center', backgroundColor: place <= 3 ? '#f2d04b' : t.raised, color: place <= 3 ? '#111' : t.text, fontWeight: '800', fontSize: 12, borderRadius: 13, paddingHorizontal: 5, paddingVertical: 3, overflow: 'hidden' }}>{place}</Text>}
      </Pressable>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }} numberOfLines={2}>{show.title}{show.story ? <Text style={{ color: t.muted, fontSize: 11 }}>  {KINDS[show.story]}</Text> : null}</Text>
        <Muted style={{ fontSize: 12, lineHeight: 16 }} numberOfLines={2}>{[show.year, words(show.format), show.episodes && `${show.episodes} eps`, show.studio, show.airing === 'RELEASING' && 'Airing', show.airing === 'NOT_YET_RELEASED' && 'Upcoming'].filter(Boolean).join(' · ')}</Muted>
        {show.genres?.length > 0 && <Muted style={{ fontSize: 12 }} numberOfLines={1}>{show.genres.slice(0, 4).join(', ')}</Muted>}
        {!!numbers && <Text style={{ color: t.text, fontSize: 12, fontWeight: '600' }}>{numbers}</Text>}
        {!!show.synopsis && <Text style={{ color: t.text, fontSize: 13, lineHeight: 18 }} numberOfLines={3}>{show.synopsis}</Text>}
        <ShowActions show={show} toItem={toItem} />
      </View>
    </View>
  );
}

/** A row of cards that scrolls sideways, with a title. */
export function Shelf({ title, about, children }) {
  const t = useTheme();
  return (
    <View accessibilityLabel={title} style={{ gap: 8, marginBottom: 8 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 19, fontWeight: '800' }}>{title}</Text>
      {!!about && <Muted style={{ fontSize: 13 }}>{about}</Muted>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>{children}</ScrollView>
    </View>
  );
}

export const trailer = (id) => Linking.openURL(`https://www.youtube.com/watch?v=${id}`);
