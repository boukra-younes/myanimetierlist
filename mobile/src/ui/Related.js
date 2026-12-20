// The questions after adding, saving or removing a show, as the website's (src/components/Related.jsx).
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { STATUSES, STATUS_LABELS } from '../../../shared/schema.js';
import { words } from './Details';
import Icon from './Icon';
import { Button, H2, Muted, Picker } from './kit';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const about = (s) => [words(s.format), s.year ?? (s.airing === 'NOT_YET_RELEASED' && 'Not aired yet')].filter(Boolean).join(' · ');

function Picks({ rows, picked, onChange }) {
  const t = useTheme();
  const all = picked.size === rows.length;
  const toggle = (id) => { const next = new Set(picked); if (!next.delete(id)) next.add(id); onChange(next); };
  return (
    <View style={{ gap: 4 }}>
      <Pressable onPress={() => onChange(new Set(all ? [] : rows.map((r) => r.show.id)))} accessibilityRole="button"><Text style={{ color: t.accent, fontWeight: '600' }}>{all ? 'Select none' : 'Select all'}</Text></Pressable>
      {rows.map(({ show, kind }) => (
        <Pressable key={show.id} onPress={() => toggle(show.id)} accessibilityRole="checkbox" accessibilityState={{ checked: picked.has(show.id) }} accessibilityLabel={show.title}
          style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8 }}>
          <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: picked.has(show.id) ? t.accent : t.muted, backgroundColor: picked.has(show.id) ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {picked.has(show.id) && <Icon name="check" size={14} color="#fff" />}
          </View>
          <Text style={{ color: t.text, flex: 1 }}>{show.title} <Text style={{ color: t.muted }}>{[kind, about(show)].filter(Boolean).join(' · ')}</Text></Text>
        </Pressable>
      ))}
    </View>
  );
}

function Sheet({ title, children, onClose }) {
  const t = useTheme();
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 16 }}>
        <View style={{ backgroundColor: t.surface, borderRadius: 18, padding: 16, maxHeight: '85%', gap: 10 }}>
          <H2>{title}</H2>
          <ScrollView contentContainerStyle={{ gap: 10 }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Add({ found, onConfirm, onClose }) {
  const { root, status, chain = [], choices = [], loading } = found;
  const [later, setLater] = useState(() => new Set(chain.map((s) => s.id)));
  const [seen, setSeen] = useState(() => new Set());
  const [as, setAs] = useState(status ?? 'completed');
  const count = later.size + seen.size;
  return (
    <Sheet title={`More from “${root.title}”`} onClose={onClose}>
      {loading && <Muted>Looking for sequels and prequels…</Muted>}
      {chain.length > 0 && <><Text style={{ color: useTheme().text, fontWeight: '700' }}>Add the sequels and prequels to Plan to Watch?</Text><Picks rows={chain.map((show) => ({ show }))} picked={later} onChange={setLater} /></>}
      {choices.length > 0 && <>
        <Text style={{ color: useTheme().text, fontWeight: '700' }}>Did you also watch these?</Text>
        <Picks rows={choices} picked={seen} onChange={setSeen} />
        <Picker label="Add those as" value={as} any={null} onChange={setAs} options={STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => [s, STATUS_LABELS[s]])} />
      </>}
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
        <Button title={loading ? 'Skip' : 'No thanks'} onPress={onClose} />
        <Button kind="primary" disabled={!count} title={`Add ${count || ''} selected`} onPress={() => {
          onConfirm(chain.filter((s) => later.has(s.id)), choices.filter((c) => seen.has(c.show.id)).map((c) => c.show), as);
          onClose();
        }} />
      </View>
    </Sheet>
  );
}

function Remove({ found, onConfirm, onClose }) {
  const { root, rows } = found;
  const [picked, setPicked] = useState(() => new Set(rows.map((r) => r.show.id)));
  return (
    <Sheet title={`Also remove from “${root.title}”?`} onClose={onClose}>
      <Text style={{ color: useTheme().text }}>Remove these sequels and prequels from Plan to Watch too?</Text>
      <Picks rows={rows} picked={picked} onChange={setPicked} />
      <Muted>They are also removed from your MyAnimeList.</Muted>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
        <Button title="Keep them" onPress={onClose} />
        <Button kind="danger" disabled={!picked.size} title={`Remove ${picked.size || ''} selected`} onPress={() => { onConfirm(rows.filter((r) => picked.has(r.show.id))); onClose(); }} />
      </View>
    </Sheet>
  );
}

/** The first waiting question, and a note while sequels are looked up in the background. */
export default function RelatedHost() {
  const t = useTheme();
  const { related, closeRelated, takeRelated, dropRelated, looking } = useApp();
  const top = related[0];
  return (
    <>
      {top?.mode === 'remove' && <Remove key={top.root.id} found={top} onConfirm={dropRelated} onClose={closeRelated} />}
      {top && !top.mode && <Add key={`${top.root.id}-${!!top.loading}`} found={top} onConfirm={takeRelated} onClose={closeRelated} />}
      {looking.length > 0 && !top && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 50, left: 16, right: 16, alignItems: 'center' }}>
          <Text accessibilityRole="text" style={{ backgroundColor: t.glass, color: t.text, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, overflow: 'hidden' }}>Looking for sequels and prequels of “{looking[looking.length - 1]}”…</Text>
        </View>
      )}
    </>
  );
}
