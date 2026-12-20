// The tier list: rows of covers. Long-press a cover and drag it to any tier, between two covers, or to Unranked.
// A tap picks a show up instead; then a tap on a tier (or on a cover) places it there, as on the website's phone layout.
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import { STATUS_LABELS } from '../../../shared/schema.js';
import { LinearGradient } from 'expo-linear-gradient';
import Cover from './Cover';
import { useOngoing } from '../../../src/lib/ongoing.js';
import Icon from './Icon';
import { readable, useTheme } from '../theme';
import { useApp } from '../state/app';

const PAD = 12, LABEL = 58, GAP = 4, MIN_CARD = 64, BORDER = 1.5, INSET = 6;

const MIN = { compact: 48, normal: MIN_CARD, comfy: 86 };
export const BACKDROPS = { midnight: ['#10123a', '#05060f'], forest: ['#143d2b', '#07170f'], dusk: ['#4a2350', '#1b1030'], paper: ['#e9e2cf', '#e9e2cf'] };
const TITLE_H = 30;

export function useBoardSize(density = 'normal', titles = false) {
  const { width } = useWindowDimensions();
  const area = width - PAD * 2 - BORDER * 2 - LABEL - INSET * 2 - 2;
  const cols = Math.max(3, Math.floor((area + GAP) / ((MIN[density] ?? MIN_CARD) + GAP)));
  const w = (area - GAP * (cols - 1)) / cols;
  const h = w * 320 / 225;
  return { area, cols, w, h, line: h + (titles ? TITLE_H : 0) };
}

const Card = memo(function Card({ item, size, picked, dragging, showScore, showTitle, onTap, onDragStart, onDragMove, onDragEnd }) {
  const t = useTheme();
  const pan = usePanGesture({
    activateAfterLongPress: 280, runOnJS: true,
    onActivate: (e) => onDragStart(item.id, e.absoluteX, e.absoluteY),
    onUpdate: (e) => onDragMove(e.absoluteX, e.absoluteY),
    onDeactivate: (e) => onDragEnd(e.absoluteX, e.absoluteY),
  });
  const tap = useTapGesture({ runOnJS: true, maxDuration: 260, onActivate: () => onTap(item.id) });
  const gesture = useSimultaneousGestures(pan, tap); // a quick tap picks up; a long press drags
  const status = item.status !== 'completed' ? item.status : null;
  const ongoing = useOngoing(item);
  return (
    <GestureDetector gesture={gesture}>
      <View accessible accessibilityRole="button" accessibilityLabel={`${item.title}${item.parts > 1 ? `, ${item.parts} parts` : ''}, ${STATUS_LABELS[item.status]}${item.score ? `, score ${item.score}` : ''}`}
        accessibilityState={{ selected: picked }} style={{ opacity: dragging ? 0.25 : 1 }}>
        <Cover item={item} style={[{ width: size.w, height: size.h }, picked && { borderWidth: 3, borderColor: t.accent }]}>
          {status && <View style={[styles.status, { left: ongoing ? 24 : 6, backgroundColor: t.status[status] }]} />}
          {item.parts > 1 && <View style={[styles.score, { left: 6, right: undefined, top: 6, bottom: undefined }]}><Icon name="cards" size={9} color="#fff" /><Text style={styles.scoreText}>{item.parts}</Text></View>}
          {showScore && item.score > 0 && <View style={styles.score}><Icon name="star" size={9} color="#fff" /><Text style={styles.scoreText}>{item.score}</Text></View>}
        </Cover>
        {showTitle && <Text style={{ color: t.text, fontSize: 10, width: size.w, height: TITLE_H, paddingTop: 2 }} numberOfLines={2}>{item.title}</Text>}
      </View>
    </GestureDetector>
  );
});

export default function TierBoard({ list, act, header, footer, poolIds, poolTools, onMove = (ids, to, before) => act({ type: 'move', ids, to, before }) }) {
  const { openDetails, setSeriesOpen, pick, setPick } = useApp();
  const grouped = !!list.settings?.series && Object.values(list.items).some((i) => i.members);
  const t = useTheme();
  const size = useBoardSize(list.settings?.density, !!list.settings?.titles);
  const [picked, setPicked] = useState(null);
  useEffect(() => { if (pick) { setPicked(list.items[pick] ? pick : Object.values(list.items).find((g) => g.members?.includes(pick))?.id ?? null); setPick(null); } }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [drag, setDrag] = useState(null); // { id }
  const [target, setTarget] = useState(null); // { zone, index }
  const pos = useRef(new Animated.ValueXY()).current;
  const scroll = useRef(null);
  const geo = useRef({ rows: {}, scrollY: 0, top: 0, viewH: 0, auto: null, finger: null });
  const boardRef = useRef(null);
  const showScore = list.settings?.scores !== false;
  const bg = list.settings?.background || '';

  const zones = useMemo(() => [...list.tiers.map((tier) => ({ id: tier.id, tier, ids: tier.items })), { id: 'pool', tier: null, ids: poolIds ?? list.pool }], [list, poolIds]);

  // Where a finger at (x, y) on the screen would drop: a zone and the index in it.
  const hit = useCallback((x, y) => {
    const g = geo.current;
    const cy = y - g.top + g.scrollY;
    for (const z of zones) {
      const r = g.rows[z.id];
      if (!r || cy < r.y || cy > r.y + r.h) continue;
      const lx = x - (PAD + BORDER + LABEL + INSET), ly = cy - r.y - r.cardsY;
      const line = Math.max(0, Math.floor(ly / (size.line + GAP)));
      const col = Math.min(size.cols, Math.max(0, Math.round(lx / (size.w + GAP))));
      return { zone: z.id, index: Math.min(z.ids.length, line * size.cols + col) };
    }
    return null;
  }, [zones, size]);

  const stopAuto = () => { clearInterval(geo.current.auto); geo.current.auto = null; };
  const onDragStart = useCallback((id, x, y) => {
    boardRef.current?.measureInWindow((bx, by, bw, bh) => { geo.current.top = by; geo.current.viewH = bh; });
    setPicked(null);
    setDrag({ id });
    pos.setValue({ x: x - size.w / 2, y: y - geo.current.top - size.h / 2 });
    geo.current.finger = { x, y };
  }, [pos, size]);
  const onDragMove = useCallback((x, y) => {
    const g = geo.current;
    pos.setValue({ x: x - size.w / 2, y: y - g.top - size.h / 2 });
    g.finger = { x, y };
    setTarget(hit(x, y));
    // Near the top or bottom edge the list scrolls by itself.
    const edge = y - g.top < 80 ? -1 : g.top + g.viewH - y < 80 ? 1 : 0;
    if (edge && !g.auto) {
      g.auto = setInterval(() => {
        const dir = g.finger.y - g.top < 80 ? -1 : g.top + g.viewH - g.finger.y < 80 ? 1 : 0;
        if (!dir) return stopAuto();
        g.scrollY = Math.max(0, g.scrollY + dir * 14);
        scroll.current?.scrollTo({ y: g.scrollY, animated: false });
        setTarget(hit(g.finger.x, g.finger.y));
      }, 16);
    } else if (!edge) stopAuto();
  }, [pos, size, hit]);
  const onDragEnd = useCallback((x, y) => {
    stopAuto();
    setDrag((d) => {
      const spot = hit(x, y);
      if (d && spot) {
        const zone = zones.find((z) => z.id === spot.zone);
        const ids = zone.ids.filter((i) => i !== d.id);
        const at = Math.min(spot.index - (zone.ids.indexOf(d.id) > -1 && zone.ids.indexOf(d.id) < spot.index ? 1 : 0), ids.length);
        onMove([d.id], spot.zone, ids[at] ?? null);
      }
      return null;
    });
    setTarget(null);
  }, [hit, zones, onMove]);

  const pickedRef = useRef(null);
  pickedRef.current = picked;
  const onTap = useCallback((id) => {
    const p = pickedRef.current;
    if (!p) return setPicked(id);
    setPicked(null);
    if (p === id) return;
    const zone = zones.find((z) => z.ids.includes(id));
    onMove([p], zone.id, id);
  }, [zones, onMove]);
  const placeIn = (zoneId) => { if (picked) { onMove([picked], zoneId, null); setPicked(null); } };

  const dragged = drag ? list.items[drag.id] : null;
  const pickedItem = picked ? list.items[picked] : null;
  return (
    <View ref={boardRef} style={{ flex: 1, backgroundColor: bg?.startsWith('#') ? bg : undefined }} collapsable={false}
      onLayout={() => boardRef.current?.measureInWindow((bx, by, bw, bh) => { geo.current.top = by; geo.current.viewH = bh; })}>
      {BACKDROPS[bg] && <LinearGradient colors={BACKDROPS[bg]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={StyleSheet.absoluteFill} />}
      <ScrollView ref={scroll} scrollEnabled={!drag} contentContainerStyle={{ padding: PAD, paddingBottom: 120 }}
        onScroll={(e) => { geo.current.scrollY = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16}>

        {header}
        {zones.map((z) => {
          const tier = z.tier;
          const over = target?.zone === z.id;
          return (
            <Fragment key={z.id}>
            {!tier && poolTools}
            <View onLayout={(e) => { const { y, height } = e.nativeEvent.layout; geo.current.rows[z.id] = { ...geo.current.rows[z.id], y, h: height, cardsY: geo.current.rows[z.id]?.cardsY ?? 6 }; }}
              style={[styles.row, { backgroundColor: t.surface, borderColor: over ? t.accent : t.line, marginTop: tier ? 0 : 14 }]}
              accessibilityRole="list" accessibilityLabel={tier ? `Tier ${tier.name}` : 'Unranked'}>
              <Pressable onPress={() => placeIn(z.id)} disabled={!picked} style={[styles.label, { backgroundColor: tier ? tier.color : t.raised }]}
                accessibilityLabel={picked ? `Place in ${tier ? tier.name : 'Unranked'}` : undefined}>
                <Text style={[styles.labelText, { color: tier ? readable(tier.color) : t.text }, !tier && { fontSize: 11 }]} numberOfLines={2}>{tier ? tier.name : 'Unranked'}</Text>
                <Text style={[styles.count, { color: tier ? readable(tier.color) : t.muted }]}>{z.ids.length}</Text>
                {tier?.locked && <Icon name="keys" size={11} color={readable(tier.color)} />}
              </Pressable>
              <View style={styles.cards} onLayout={(e) => { geo.current.rows[z.id] = { ...geo.current.rows[z.id], cardsY: e.nativeEvent.layout.y }; }}>
                {/* Behind the covers (not around them), so a tap on a cover never reaches it. */}
                {picked && <Pressable onPress={() => placeIn(z.id)} style={StyleSheet.absoluteFill} accessibilityLabel={`Place at the end of ${tier ? tier.name : 'Unranked'}`} />}
                {z.ids.map((id, i) => {
                  const item = list.items[id];
                  if (!item) return null;
                  return (
                    <View key={id} style={styles.slot}>
                      {over && target.index === i && <View style={[styles.caret, { backgroundColor: t.accent, height: size.h }]} />}
                      <Card item={item} size={size} picked={picked === id} dragging={drag?.id === id} showScore={showScore} showTitle={!!list.settings?.titles}
                        onTap={onTap} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} />
                    </View>
                  );
                })}
                {over && target.index >= z.ids.length && <View style={{ width: 0, height: size.h }}><View style={[styles.caret, { backgroundColor: t.accent, height: size.h, left: z.ids.length ? -GAP / 2 - 1.5 : 0 }]} /></View>}
                {!z.ids.length && !over && <Text pointerEvents="none" style={[styles.empty, { color: t.muted, height: size.h * 0.5 }]}>{tier ? 'Drop shows here' : 'Nothing unranked'}</Text>}
              </View>
            </View>
            </Fragment>
          );
        })}
        {footer}
      </ScrollView>
      {pickedItem && (
        <View style={[styles.bar, { backgroundColor: t.glass, borderColor: t.line }]}>
          <Text style={[styles.barText, { color: t.text }]} numberOfLines={2}>{pickedItem.title}: tap a tier or a cover to place it</Text>
          <Pressable onPress={() => { if (pickedItem.members) setSeriesOpen(pickedItem.id); else openDetails(pickedItem.id); setPicked(null); }} style={[styles.barBtn, { backgroundColor: t.raised }]} accessibilityRole="button"><Text style={{ color: t.text, fontWeight: '600' }}>Details</Text></Pressable>
          <Pressable onPress={() => setPicked(null)} style={[styles.barBtn, { backgroundColor: t.raised }]} accessibilityRole="button"><Text style={{ color: t.text, fontWeight: '600' }}>Cancel</Text></Pressable>
        </View>
      )}
      {dragged && (
        <Animated.View pointerEvents="none" style={[styles.floating, { transform: [...pos.getTranslateTransform(), { scale: 1.08 }] }]}>
          <Cover item={dragged} style={{ width: size.w, height: size.h }} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderWidth: BORDER, borderRadius: 14, marginBottom: 6, overflow: 'hidden', minHeight: 70 },
  label: { width: LABEL, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, gap: 2 },
  labelText: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  count: { fontSize: 11, fontWeight: '600', opacity: 0.8 },
  cards: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: GAP, padding: INSET, alignContent: 'flex-start' },
  slot: { flexDirection: 'row' },
  caret: { position: 'absolute', top: 0, left: -GAP / 2 - 1.5, width: 3, borderRadius: 2, zIndex: 5 },
  empty: { fontSize: 12, textAlignVertical: 'center', paddingTop: 8 },
  status: { position: 'absolute', top: 6, width: 10, height: 10, borderRadius: 6, borderWidth: 1.5, borderColor: 'rgba(0,0,0,0.6)' },
  score: { position: 'absolute', bottom: 3, right: 3, flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 8, paddingHorizontal: 4, paddingVertical: 1 },
  scoreText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  floating: { position: 'absolute', left: 0, top: 0, elevation: 12, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12 },
  bar: { position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 18, borderWidth: 1 },
  barText: { flex: 1, fontSize: 13 },
  barBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999 },
});
