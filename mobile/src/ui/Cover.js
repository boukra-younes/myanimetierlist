// A show's cover, with the green "Ongoing" dot for shows still airing (as on the website).
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useOngoing } from '../../../src/lib/ongoing.js';
import { ONGOING, useTheme } from '../theme';

export function OngoingDot({ size = 13 }) {
  const [open, setOpen] = useState(false);
  const ping = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(ping, { toValue: 1, duration: 1800, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [ping]);
  return (
    <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8} accessibilityRole="image" accessibilityLabel="Ongoing" style={styles.dotWrap}>
      {!open && <Animated.View style={[styles.ring, { width: size, height: size, borderRadius: size, opacity: ping.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0.8, 0, 0] }), transform: [{ scale: ping.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 2.4, 2.4] }) }] }]} />}
      <View style={[styles.dot, open ? styles.pill : { width: size, height: size, borderRadius: size }]}>
        {open && <Text style={styles.pillText}>Ongoing</Text>}
      </View>
    </Pressable>
  );
}

export default function Cover({ item, style, badge = true, children, radius = 8, blur = 0 }) {
  const t = useTheme();
  const [failed, setFailed] = useState(null);
  const ongoing = useOngoing(item) && badge;
  return (
    <View style={[{ overflow: 'hidden', borderRadius: radius, backgroundColor: t.raised }, style]}>
      {item.img && failed !== item.img
        ? <Image source={item.img} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={blur} transition={150} recyclingKey={String(item.id)} onError={() => setFailed(item.img)} accessible={false} />
        : <View style={[StyleSheet.absoluteFill, styles.nocover]}><Text style={styles.nocoverText} numberOfLines={5}>{item.title}</Text></View>}
      {children}
      {ongoing && <View style={styles.corner}><OngoingDot /></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  nocover: { alignItems: 'center', justifyContent: 'center', padding: 4, backgroundColor: '#4b2f6e' },
  nocoverText: { color: '#fff', fontSize: 10, textAlign: 'center' },
  corner: { position: 'absolute', top: 5, left: 5 },
  dotWrap: { alignItems: 'flex-start', justifyContent: 'center' },
  ring: { position: 'absolute', backgroundColor: ONGOING },
  dot: { backgroundColor: ONGOING, borderWidth: 2, borderColor: '#fff', shadowColor: ONGOING, shadowOpacity: 0.8, shadowRadius: 6, elevation: 3 },
  pill: { height: 20, borderRadius: 10, paddingHorizontal: 7, justifyContent: 'center' },
  pillText: { color: '#04230f', fontSize: 11, fontWeight: '800' },
});
