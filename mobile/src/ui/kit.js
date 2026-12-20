// Small building blocks in the website's look: buttons, chips, panels, headings.
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Icon from './Icon';
import { useTheme } from '../theme';

export function Button({ title, onPress, icon, kind = 'plain', disabled, small, style, label }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.brand : kind === 'danger' || kind === 'outline' ? 'transparent' : t.raised;
  const fg = kind === 'primary' ? t.onBrand : kind === 'danger' ? t.danger : t.text;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.btn, small && styles.small, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, (kind === 'danger' || kind === 'outline') && { borderWidth: 1, borderColor: t.line }, style]}>
      {icon && <Icon name={icon} size={small ? 14 : 16} color={fg} />}
      {!!title && <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Chip({ title, on, onPress, count }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }}
      style={[styles.chip, { backgroundColor: on ? t.brand : t.raised }]}>
      <Text style={{ color: on ? t.onBrand : t.text, fontWeight: '600', fontSize: 13 }}>{title}{count !== undefined && <Text style={{ opacity: 0.65, fontWeight: '500' }}> {count}</Text>}</Text>
    </Pressable>
  );
}

export function Panel({ children, style }) {
  const t = useTheme();
  return <View style={[styles.panel, { backgroundColor: t.surface, borderColor: t.line }, style]}>{children}</View>;
}

export function H1({ children }) { const t = useTheme(); return <Text accessibilityRole="header" style={[styles.h1, { color: t.text }]}>{children}</Text>; }
export function H2({ children, style }) { const t = useTheme(); return <Text accessibilityRole="header" style={[styles.h2, { color: t.text }, style]}>{children}</Text>; }
export function Muted({ children, style }) { const t = useTheme(); return <Text style={[{ color: t.muted, fontSize: 14, lineHeight: 20 }, style]}>{children}</Text>; }

export function Search({ value, onChange, placeholder, label }) {
  const t = useTheme();
  return <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={t.muted} accessibilityLabel={label ?? placeholder}
    returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
    style={[styles.search, { backgroundColor: t.raised, color: t.text }]} />;
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, paddingHorizontal: 18, borderRadius: 999 },
  small: { minHeight: 36, paddingHorizontal: 13 },
  btnText: { fontSize: 15, fontWeight: '600' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  panel: { borderWidth: 1, borderRadius: 18, padding: 16 },
  h1: { fontSize: 28, fontWeight: '800', letterSpacing: -0.4, marginBottom: 10 },
  h2: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  search: { borderRadius: 999, paddingHorizontal: 16, height: 44, fontSize: 16 },
});
