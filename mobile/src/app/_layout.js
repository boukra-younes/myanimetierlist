// The app's frame: loads what was saved, asks the account who is logged in, then shows login or the tabs.
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { installBrowser } from '../shims/browser';
import { useTheme } from '../theme';
import Icon from '../ui/Icon';

export default function Root() {
  const [ready, setReady] = useState(false);
  useEffect(() => { installBrowser().then(() => setReady(true)); }, []);
  const t = useTheme();
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaProvider>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        {ready ? <Gate /> : <Loading />}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Loading() {
  const t = useTheme();
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}><ActivityIndicator color={t.accent} accessibilityLabel="Loading" /></View>;
}

// Imported after the browser stand-ins are in place: the shared files read localStorage when they load.
function Gate() {
  const { useAuth, AppProvider } = require('../state/app');
  const Login = require('../ui/Login').default;
  const auth = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  if (!auth.auth) return <Loading />;
  const user = auth.auth.user ?? null;
  if ((!user && !auth.guest) || signingIn) {
    return <Login offline={!!auth.auth.offline} onSignedIn={() => { setSigningIn(false); auth.signedIn(); }} onGuest={() => { setSigningIn(false); auth.continueAsGuest(); }} />;
  }
  const session = { refresh: auth.refresh, logout: auth.logout, signIn: () => setSigningIn(true) };
  return (
    <AppProvider key={user?.id ?? 'guest'} user={user} session={session}>
      <AppTabs />
      <Overlays />
    </AppProvider>
  );
}

function AppTabs() {
  const t = useTheme();
  const tab = (name, title, icon) => (
    <Tabs.Screen name={name} options={{ title, tabBarIcon: ({ color }) => <Icon name={icon} size={22} color={color} />, tabBarAccessibilityLabel: title }} />
  );
  return (
    <Tabs screenOptions={{
      headerShown: false, sceneStyle: { backgroundColor: t.bg },
      tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.line }, tabBarActiveTintColor: t.text, tabBarInactiveTintColor: t.muted,
      tabBarLabelStyle: { fontWeight: '600' },
    }}>
      {tab('index', 'Tier list', 'editor')}
      {tab('library', 'Library', 'library')}
      {tab('explore', 'Explore', 'discover')}
      {tab('play', 'Play', 'play')}
      {tab('stats', 'Statistics', 'stats')}
      {tab('profile', 'Profile', 'user')}
    </Tabs>
  );
}

// Over every tab: a show's details, the short messages at the bottom, and the question after the last episode.
function Overlays() {
  const { useApp } = require('../state/app');
  const DetailsHost = require('../ui/Details').default;
  const Toast = require('../ui/Toast').default;
  const Finished = require('../ui/Toast').Finished;
  useApp();
  const RelatedHost = require('../ui/Related').default;
  const SeriesHost = require('../ui/Extras').SeriesHost;
  return <><DetailsHost /><RelatedHost /><SeriesHost /><Toast /><Finished /></>;
}
