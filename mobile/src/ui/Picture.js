// "Save as image", as the website's (src/components/ShareImage.jsx): the tier list as a picture, or its best
// shows as a phone or desktop wallpaper, in one of the website's colour themes. The picture is drawn with views
// at the website's proportions and captured at the website's size.
import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { KINDS, THEMES } from '../../../src/lib/tierImage.js';
import { pref } from '../../../src/lib/storage.js';
import { savePicture } from '../lib/picture';
import Cover from './Cover';
import { Button, H2 } from './kit';
import { Segmented } from './charts';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const CAP = 30;
const readable = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#14141a' : '#ffffff'; };

function Background({ theme, id }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">{theme.bg.map((c, i) => <Stop key={c} offset={i / (theme.bg.length - 1)} stopColor={c} />)}</LinearGradient></Defs>
      <Rect width="100" height="100" fill={`url(#${id})`} />
    </Svg>
  );
}

/** The tiers as rows of covers, 1600 wide on the website; here drawn at width `w`. */
function TierPicture({ list, theme, w }) {
  const s = w / 1600;
  const LABEL = 200 * s, PAD = 40 * s, GAP = 10 * s, CW = 112 * s, CH = 160 * s;
  const cols = Math.floor((1600 - 80 - 200 - 20) / 122);
  const rows = list.tiers.map((t) => ({ tier: t, items: t.items.map((id) => list.items[id]).filter(Boolean) })).filter((t) => t.items.length || list.tiers.length <= 8);
  const ranked = rows.reduce((n, t) => n + t.items.length, 0);
  return (
    <View style={{ width: w, padding: PAD, paddingTop: 50 * s, gap: GAP * 2 }}>
      <Background theme={theme} id="tp" />
      <View style={{ marginBottom: 6 * s }}>
        <Text style={{ color: theme.ink, fontSize: 56 * s, fontWeight: '700' }} numberOfLines={1}>{list.title}</Text>
        <Text style={{ color: theme.soft, fontSize: 26 * s, fontWeight: '500' }}>{ranked} anime ranked</Text>
      </View>
      {rows.map(({ tier, items }) => {
        const shown = items.slice(0, CAP);
        return (
          <View key={tier.id} style={{ flexDirection: 'row', borderRadius: 18 * s, overflow: 'hidden', backgroundColor: theme.card, minHeight: CH + GAP * 2 }}>
            <View style={{ width: LABEL, backgroundColor: tier.color, alignItems: 'center', justifyContent: 'center', padding: 8 * s }}>
              <Text style={{ color: readable(tier.color), fontWeight: '800', fontSize: (tier.name.length > 6 ? 30 : 56) * s, textAlign: 'center' }} numberOfLines={2}>{tier.name}</Text>
            </View>
            <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: GAP, padding: GAP, paddingLeft: GAP * 2, maxWidth: GAP * 3 + cols * (CW + GAP) }}>
              {shown.map((item) => <Cover key={item.id} item={item} badge={false} style={{ width: CW, height: CH }} radius={8 * s} />)}
            </View>
            {items.length > shown.length && <Text style={{ position: 'absolute', right: 16 * s, bottom: 10 * s, color: theme.soft, fontSize: 22 * s, fontWeight: '600' }}>+{items.length - shown.length} more</Text>}
          </View>
        );
      })}
      <Text style={{ color: theme.soft, fontSize: 22 * s, fontWeight: '500' }}>MyAnimeTierList</Text>
    </View>
  );
}

/** Posters of the best-ranked shows, filling the screen, as the website's wallpapers. */
function Wallpaper({ list, theme, kind, w }) {
  const [W, H] = KINDS[kind].size;
  const s = w / W, h = H * s;
  const phone = kind === 'phone';
  const GAP = Math.round(W * 0.008) * s;
  const top = (phone ? Math.round(H * 0.2) : Math.round(H * 0.04)) * s, bottom = (phone ? Math.round(H * 0.07) : Math.round(H * 0.04)) * s;
  const items = list.tiers.flatMap((t) => t.items.map((id) => list.items[id]).filter((i) => i?.img).sort((a, b) => (b.score || 0) - (a.score || 0))).slice(0, 80);
  const area = [w - GAP * 2, h - top - bottom];
  const fit = (cols) => { const cw = (area[0] - GAP * (cols - 1)) / cols, ch = cw * 1.45; return { cols, w: cw, h: ch, rows: Math.max(1, Math.floor((area[1] + GAP) / (ch + GAP))) }; };
  let g = fit(12);
  for (let cols = 2; cols <= 12; cols++) { const f = fit(cols); if (f.cols * f.rows >= items.length) { g = f; break; } }
  const used = items.slice(0, g.cols * g.rows);
  const rows = Math.ceil(used.length / g.cols);
  const ch = Math.min(g.w * 1.75, (area[1] - GAP * (rows - 1)) / Math.max(1, rows));
  const lines = Array.from({ length: rows }, (_, r) => used.slice(r * g.cols, (r + 1) * g.cols));
  return (
    <View style={{ width: w, height: h, paddingTop: top, paddingBottom: bottom, paddingHorizontal: GAP, justifyContent: 'center', gap: GAP }}>
      <Background theme={theme} id="wp" />
      {lines.map((line, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: GAP, justifyContent: 'center' }}>
          {line.map((item) => <Cover key={item.id} item={item} badge={false} style={{ width: g.w, height: ch }} radius={Math.round(g.w * 0.06)} />)}
        </View>
      ))}
      {phone && <>
        <Svg style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top + 120 * s }} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1"><Defs><LinearGradient id="ft" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={theme.bg[1]} stopOpacity="0.93" /><Stop offset="1" stopColor={theme.bg[1]} stopOpacity="0" /></LinearGradient></Defs><Rect width="1" height="1" fill="url(#ft)" /></Svg>
        <Svg style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bottom + 200 * s }} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1"><Defs><LinearGradient id="fb" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={theme.bg[1]} stopOpacity="0" /><Stop offset="1" stopColor={theme.bg[1]} stopOpacity="0.93" /></LinearGradient></Defs><Rect width="1" height="1" fill="url(#fb)" /></Svg>
      </>}
    </View>
  );
}

export default function Picture({ visible, onClose }) {
  const t = useTheme();
  const { list, notify } = useApp();
  const { width } = useWindowDimensions();
  const [kind, setKind] = useState(() => (KINDS[pref.get('image-kind')] ? pref.get('image-kind') : 'tiers'));
  const [theme, setTheme] = useState(() => (THEMES[pref.get('image-theme')] ? pref.get('image-theme') : 'midnight'));
  const [busy, setBusy] = useState(false);
  const shot = useRef(null);
  const choose = (setter, key, value) => { setter(value); pref.set(key, value); };
  const w = Math.min(width - 24, 700);
  const save = () => {
    setBusy(true);
    savePicture(shot, kind === 'tiers' ? 'tier-list' : `wallpaper-${kind}`, KINDS[kind].size[0])
      .then((how) => notify(how === 'shared' ? 'Your picture is ready to share.' : 'Your picture is saved.'), (e) => notify(e.message, true))
      .finally(() => setBusy(false));
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
          <H2>Save as image</H2>
          <Segmented label="Picture" value={kind} onChange={(v) => choose(setKind, 'image-kind', v)} options={Object.entries(KINDS).map(([k, { name }]) => [k, name])} />
          <View accessibilityLabel="Theme" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Object.entries(THEMES).map(([key, th]) => (
              <Pressable key={key} onPress={() => choose(setTheme, 'image-theme', key)} accessibilityRole="button" accessibilityLabel={`${th.name} theme`} accessibilityState={{ selected: theme === key }}
                style={{ width: 92, height: 54, borderRadius: 12, overflow: 'hidden', justifyContent: 'flex-end', padding: 6, borderWidth: 3, borderColor: theme === key ? t.accent : 'transparent' }}>
                <Background theme={th} id={`sw-${key}`} />
                <Text style={{ color: th.ink, fontWeight: '700', fontSize: 12 }}>{th.name}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ alignItems: 'center' }}>
            <View ref={shot} collapsable={false} accessibilityLabel={`Preview of the ${KINDS[kind].name.toLowerCase()}`}
              style={{ width: kind === 'phone' ? Math.min(w, 300) : w, overflow: 'hidden', borderRadius: 4 }}>
              {kind === 'tiers'
                ? <TierPicture list={list} theme={THEMES[theme]} w={w} />
                : <Wallpaper list={list} theme={THEMES[theme]} kind={kind} w={kind === 'phone' ? Math.min(w, 300) : w} />}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Close" onPress={onClose} />
            <Button kind="primary" icon="download" title={busy ? 'Saving…' : 'Save image'} disabled={busy} onPress={save} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
