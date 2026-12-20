// More: who is logged in, the logins on the account, saving status, and logging in or out.
import { useState } from 'react';
import { Alert, Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SITE } from '../shims/browser';
import { anilistLogin, malLogin } from '../lib/login';
import { AniListSheet } from './Login';
import { Button, H1, H2, Muted, Panel } from './kit';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const SYNC = { loading: 'Loading your account…', loaded: 'Saved to your account', saved: 'Saved to your account', saving: 'Saving…', dirty: 'Saving soon…', offline: 'Offline: saved on this phone, sent when back online', error: 'Could not save to your account', loggedout: 'Logged out on another device', mergefail: 'Could not combine with the account copy', local: 'Saved on this phone only' };

export default function Account() {
  const t = useTheme();
  const { user, session, sync, list } = useApp();
  const [ani, setAni] = useState(false);
  const [msg, setMsg] = useState('');
  const linkMal = async () => { const r = await malLogin(true).catch(() => 'failed'); if (r === 'ok') session.refresh(); else if (r === 'failed') setMsg('Could not link MyAnimeList.'); };
  const linkAni = async (token) => { setAni(false); const r = await anilistLogin(token, true); if (r === 'ok') session.refresh(); else setMsg(r); };
  const logout = () => Alert.alert('Log out?', 'Your list stays in your account and on the website.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: () => session.logout() }]);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <H1>Account</H1>
      <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {user?.picture ? <Image source={{ uri: user.picture }} style={styles.face} /> : <View style={[styles.face, { backgroundColor: t.accent }]} />}
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 20, fontWeight: '700' }}>{user?.name ?? 'Guest'}</Text>
          <Muted>{SYNC[sync.status] ?? sync.status}{sync.detail ? ` (${sync.detail})` : ''}</Muted>
          <Muted>{Object.keys(list.items).length} anime on “{list.title}”</Muted>
        </View>
      </Panel>
      {user ? (
        <Panel style={{ gap: 10 }}>
          <H2>Logins</H2>
          <Row label="MyAnimeList" value={user.mal?.name} action={!user.mal && <Button small title="Link" onPress={linkMal} />} />
          <Row label="AniList" value={user.ani?.name} action={!user.ani && <Button small title="Link" onPress={() => setAni(true)} />} />
          {!!msg && <Text style={{ color: t.danger }}>{msg}</Text>}
          <Button kind="danger" title="Log out" onPress={logout} />
        </Panel>
      ) : (
        <Panel style={{ gap: 10 }}>
          <H2>Not logged in</H2>
          <Muted>Your list is saved on this phone only. Log in to keep it in your account and on the website.</Muted>
          <Button kind="primary" title="Log in" onPress={session.signIn} />
        </Panel>
      )}
      <Button title="Open the website" icon="external" onPress={() => Linking.openURL(SITE)} />
      <AniListSheet open={ani} onToken={linkAni} onClose={() => setAni(false)} />
    </ScrollView>
  );
}

function Row({ label, value, action }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
      <Text style={{ color: t.text, fontWeight: '600' }}>{label}{value ? <Text style={{ color: t.muted, fontWeight: '400' }}> · {value}</Text> : <Text style={{ color: t.muted, fontWeight: '400' }}> · not linked</Text>}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({ face: { width: 64, height: 64, borderRadius: 32 } });
