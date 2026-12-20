// Play, as the website's (src/components/Play.jsx): the games, and the last one played opens again.
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { pref } from '../../../src/lib/storage.js';
import Icon from './Icon';
import { H1, Muted } from './kit';
import { Blind, Crowd, Daily, EpisodeDuel, Guess, HigherLower } from './Games';
import Tournament from './Tournament';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const GAMES = [
  { key: 'tournament', name: 'Tournament', icon: 'trophy', about: 'Knockout or ranking duels, with themes and a hall of champions.', Game: Tournament },
  { key: 'daily', name: 'Daily pick', icon: 'seasonal', about: 'One unranked show a day. Place it and keep your streak.', Game: Daily },
  { key: 'blind', name: 'Blind ranking', icon: 'sort', about: 'Rank shows as they appear, without seeing what comes next.', Game: Blind },
  { key: 'higher', name: 'Higher or lower', icon: 'stats', about: 'Guess which show MyAnimeList users rate higher.', Game: HigherLower },
  { key: 'crowd', name: 'You vs the crowd', icon: 'user', about: 'Did MyAnimeList users score it higher or lower than you?', Game: Crowd },
  { key: 'guess', name: 'Guess the anime', icon: 'discover', about: 'Name the show from a blurred cover or its synopsis.', Game: Guess },
  { key: 'episodes', name: 'Episode duel', icon: 'film', about: 'Which of two episodes you watched did IMDb rate higher?', Game: EpisodeDuel },
  { key: 'wrapped', name: 'Anime Wrapped', icon: 'star', about: 'Your year so far, ready to share. Opens Year in review in Statistics.' },
];

export default function Play() {
  const t = useTheme();
  const router = useRouter();
  const { list, act, notify } = useApp();
  const [mode, setMode] = useState(() => (GAMES.some((g) => g.key === pref.get('play-game') && g.Game) ? pref.get('play-game') : null));
  const open = (key) => {
    if (key === 'wrapped') return router.navigate({ pathname: '/stats', params: { tab: 'year' } });
    setMode(key); pref.set('play-game', key ?? '');
  };
  const game = GAMES.find((g) => g.key === mode);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {!game ? (
          <>
            <H1>Play</H1>
            <Muted>Optional. Your board only changes when you apply or place something.</Muted>
            {GAMES.map((g) => (
              <Pressable key={g.key} onPress={() => open(g.key)} accessibilityRole="button" accessibilityLabel={g.name}
                style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, opacity: pressed ? 0.75 : 1 })}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={g.icon} size={22} color={t.accent} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: t.text, fontWeight: '800', fontSize: 16 }}>{g.name}</Text>
                  <Muted style={{ fontSize: 13 }}>{g.about}</Muted>
                </View>
              </Pressable>
            ))}
          </>
        ) : (
          <>
            <Pressable onPress={() => open(null)} accessibilityRole="button" accessibilityLabel="All games" style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingVertical: 6 }}>
              <Icon name="left" size={16} color={t.accent} /><Text style={{ color: t.accent, fontWeight: '600' }}>All games</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Icon name={game.icon} size={24} color={t.text} /><H1>{game.name}</H1></View>
            <Muted>{game.about}</Muted>
            <game.Game key={game.key} list={list} act={act} notify={notify} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
