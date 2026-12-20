// The first screen: log in with MyAnimeList or AniList (the same accounts as the website), or continue without one.
import { useState } from 'react';
import { ActivityIndicator, Image, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { anilistLogin, anilistLoginUrl, anilistTokenFrom, malLogin } from '../lib/login';
import { Button, Muted } from './kit';
import { useTheme } from '../theme';

/** AniList's login page inside the app; resolves with the token, or null when closed. */
export function AniListSheet({ open, onToken, onClose }) {
  const t = useTheme();
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 10 }}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, marginLeft: 6 }}>Log in with AniList</Text>
          <Button small title="Cancel" onPress={onClose} />
        </View>
        {open && <WebView source={{ uri: anilistLoginUrl() }} startInLoadingState sharedCookiesEnabled
          renderLoading={() => <ActivityIndicator style={StyleSheet.absoluteFill} color={t.accent} />}
          onShouldStartLoadWithRequest={(req) => {
            const token = anilistTokenFrom(req.url);
            if (token) { onToken(token); return false; }
            return true;
          }} />}
      </SafeAreaView>
    </Modal>
  );
}

export default function Login({ onSignedIn, onGuest, offline }) {
  const t = useTheme();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [ani, setAni] = useState(false);
  const mal = async () => {
    setBusy('mal'); setError('');
    const r = await malLogin().catch(() => 'failed');
    setBusy('');
    if (r === 'ok') onSignedIn(); else if (r === 'failed') setError('MyAnimeList login failed. Please try again.');
  };
  const gotToken = async (token) => {
    setAni(false); setBusy('ani'); setError('');
    const r = await anilistLogin(token);
    setBusy('');
    if (r === 'ok') onSignedIn(); else setError(r);
  };
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: t.bg }]}>
      <View style={styles.center}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
        <Text accessibilityRole="header" style={[styles.title, { color: t.text }]}>Rank every anime you’ve watched</Text>
        <Muted style={{ textAlign: 'center' }}>Log in to bring in your list and keep it in sync with the website and your other devices.</Muted>
        {offline && <Text style={{ color: t.danger, textAlign: 'center' }}>No connection. You can still continue without an account.</Text>}
        {!!error && <Text style={{ color: t.danger, textAlign: "center" }} accessibilityLiveRegion="polite">{error}</Text>}
      </View>
      <View style={{ gap: 10 }}>
        <Button kind="primary" title={busy === 'mal' ? 'Logging in…' : 'Log in with MyAnimeList'} onPress={mal} disabled={!!busy} />
        <Button title={busy === 'ani' ? 'Logging in with AniList…' : 'Log in with AniList'} onPress={() => setAni(true)} disabled={!!busy} />
        <Button kind="outline" title="Continue without an account" onPress={onGuest} disabled={!!busy} />
      </View>
      <AniListSheet open={ani} onToken={gotToken} onClose={() => setAni(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 24, justifyContent: 'space-between' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14 },
  logo: { width: 88, height: 88, borderRadius: 22 },
  title: { fontSize: 28, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5 },
});
