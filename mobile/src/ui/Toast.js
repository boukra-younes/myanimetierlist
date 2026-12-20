// The website's toast (a short message at the bottom), and its question after the last episode is counted.
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Muted } from './kit';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

export default function Toast() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { toast } = useApp();
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 64 }]}>
      <View accessibilityLiveRegion="polite" accessibilityRole={toast.error ? 'alert' : 'text'} style={[styles.toast, { backgroundColor: t.dark ? '#ededef' : '#17171a', borderColor: toast.error ? t.danger : 'transparent' }]}>
        <Text style={{ color: t.dark ? '#111113' : '#fff', fontWeight: '600' }}>{toast.text}</Text>
      </View>
    </View>
  );
}

export function Finished() {
  const t = useTheme();
  const { finished, setFinished, editMal, openDetails, user } = useApp();
  return (
    <Modal visible={!!finished} transparent animationType="fade" onRequestClose={() => setFinished(null)}>
      <Pressable style={styles.backdrop} onPress={() => setFinished(null)} accessibilityLabel="Close" />
      {finished && (
        <View style={[styles.dialog, { backgroundColor: t.surface, borderColor: t.line }]}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>You finished “{finished.title}”</Text>
          <Muted>Mark it Completed{user ? ` on ${user.mal ? 'MyAnimeList' : 'AniList'}` : ''}? You can score it next.</Muted>
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Not yet" onPress={() => setFinished(null)} />
            <Button kind="primary" title="Mark Completed" onPress={() => { editMal?.(finished.id, { status: 'completed' }); openDetails(finished.id); setFinished(null); }} />
          </View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, borderWidth: 2, maxWidth: 520 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  dialog: { position: 'absolute', left: 20, right: 20, top: '32%', padding: 18, borderRadius: 18, borderWidth: 1, gap: 12 },
});
