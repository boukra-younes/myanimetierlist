import { useState } from 'react';
import { Text, View } from 'react-native';
import Picture from '../ui/Picture';
import { SafeAreaView } from 'react-native-safe-area-context';
import TierBoard from '../ui/TierBoard';
import { Button, Muted } from '../ui/kit';
import { useApp } from '../state/app';
import { useTheme } from '../theme';

export default function TierList() {
  const t = useTheme();
  const { list, act, canUndo, canRedo, undo, redo } = useApp();
  const total = Object.keys(list.items).length;
  const [picture, setPicture] = useState(false);
  const ranked = list.tiers.reduce((n, tier) => n + tier.items.length, 0);
  const header = (
    <View style={{ gap: 8, marginBottom: 12 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 26, fontWeight: '800' }} numberOfLines={1}>{list.title}</Text>
      <Muted>{total} anime · {ranked} ranked · {total - ranked} unranked · long-press a cover to drag it</Muted>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button small icon="undo" title="Undo" onPress={undo} disabled={!canUndo} />
        <Button small title="Redo" onPress={redo} disabled={!canRedo} />
        <Button small icon="image" title="Save as image" onPress={() => setPicture(true)} />
      </View>
    </View>
  );
  return <SafeAreaView edges={['top']} style={{ flex: 1 }}><TierBoard list={list} act={act} header={header} /><Picture visible={picture} onClose={() => setPicture(false)} /></SafeAreaView>;
}
