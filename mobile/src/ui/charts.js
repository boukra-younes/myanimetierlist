// The website's charts (src/components/charts.jsx) for the phone: bars, columns, a donut, a histogram, a heatmap,
// a scatter plot and a stacked bar. Rows that can open the Library are buttons.
import { useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { STATUS_LABELS } from '../../../shared/schema.js';
import { useTheme } from '../theme';

export const percent = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '0%');

/** Horizontal bars with every value written out. `rows`: { key, label, value, text, color? } */
export function Bars({ rows, onPick, max: fixedMax, label }) {
  const t = useTheme();
  const max = fixedMax ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <View accessibilityLabel={label} style={{ gap: 6 }}>
      {rows.map((r) => {
        const inner = (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
            <Text style={{ color: t.text, width: '34%', fontSize: 13 }} numberOfLines={1}>{r.label}</Text>
            <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: t.raised, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(1, Math.min(100, (r.value / max) * 100))}%`, height: '100%', borderRadius: 5, backgroundColor: r.color ?? t.accent }} />
            </View>
            <Text style={{ color: t.muted, fontSize: 12, minWidth: 54, textAlign: 'right' }} numberOfLines={1}>{r.text}</Text>
          </View>
        );
        return onPick
          ? <Pressable key={r.key} onPress={() => onPick(r.key)} accessibilityRole="button" accessibilityLabel={`${r.label}: ${r.text}. Show in the Library`}>{inner}</Pressable>
          : <View key={r.key} accessible accessibilityLabel={`${r.label}: ${r.text}`}>{inner}</View>;
      })}
    </View>
  );
}

export function FoldedBars({ rows, shown = 10, ...rest }) {
  const t = useTheme();
  const [all, setAll] = useState(false);
  return (
    <>
      <Bars rows={all ? rows : rows.slice(0, shown)} {...rest} />
      {rows.length > shown && <Pressable onPress={() => setAll((a) => !a)} accessibilityRole="button" style={{ paddingVertical: 8 }}><Text style={{ color: t.accent, fontWeight: '600' }}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Text></Pressable>}
    </>
  );
}

export function Donut({ statuses, total, drill }) {
  const t = useTheme();
  const R = 40, C = 2 * Math.PI * R;
  const present = statuses.filter((s) => s.count);
  let offset = 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Svg width={120} height={120} viewBox="0 0 100 100" accessibilityLabel={present.map((s) => `${STATUS_LABELS[s.key]} ${s.count}`).join(', ')}>
        {present.map((s) => {
          const length = (s.count / total) * C;
          const gap = present.length > 1 ? 1.2 : 0;
          const arc = <Circle key={s.key} r={R} cx="50" cy="50" fill="none" strokeWidth="14" stroke={t.status[s.key]}
            strokeDasharray={`${Math.max(0.5, length - gap)} ${C}`} strokeDashoffset={-offset} transform="rotate(-90 50 50)" />;
          offset += length;
          return arc;
        })}
      </Svg>
      <View style={{ flex: 1, gap: 4 }}>
        {statuses.map((s) => (
          <Pressable key={s.key} disabled={!drill || !s.count} onPress={() => drill({ status: s.key })} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 26 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.status[s.key] }} />
            <Text style={{ color: t.text, fontSize: 13 }}>{STATUS_LABELS[s.key]}: {s.count} <Text style={{ color: t.muted }}>({percent(s.count, total)})</Text></Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Histogram({ data, drill }) {
  const t = useTheme();
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 140 }}>
      {data.map((d) => (
        <Pressable key={d.key} disabled={!drill || !d.count} onPress={() => drill({ score: `=${d.key}` })} accessibilityLabel={`Score ${d.key}: ${d.count} anime`}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
          <Text style={{ color: t.muted, fontSize: 10 }}>{d.count}</Text>
          <View style={{ width: '80%', height: (d.count / max) * 96, minHeight: d.count ? 2 : 0, backgroundColor: t.accent, borderRadius: 4 }} />
          <Text style={{ color: t.text, fontSize: 12, fontWeight: '600', marginTop: 3 }}>{d.key}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Vertical columns for a short series. `data`: { key, label, value, tip }. Labels are thinned so they never collide. */
export function Columns({ data, labels = 12, height = 110, onPick, label }) {
  const t = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  const every = Math.max(1, Math.ceil(data.length / Math.min(labels, 8)));
  return (
    <View accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
      {data.map((d, i) => (
        <Pressable key={d.key} disabled={!onPick || !d.value} onPress={() => onPick(d.key)} accessibilityLabel={d.tip ?? `${d.label}: ${d.value}`} style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ height, justifyContent: 'flex-end', width: '100%', alignItems: 'center' }}>
            <View style={{ width: '78%', height: d.value ? Math.max(3, (d.value / max) * height) : 0, backgroundColor: t.accent, borderRadius: 3 }} />
          </View>
          <Text style={{ color: t.muted, fontSize: 9, marginTop: 3 }} numberOfLines={1}>{i % every === 0 ? d.label : ' '}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Weeks as columns, Monday first; cut into runs that fit the width, stacked under each other. */
export function Heatmap({ weeks }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const LEFT = 26, TOP = 14, GAP = 3;
  const room = width - 64;
  const per = Math.min(weeks.length, Math.max(8, Math.floor((room - LEFT) / 14)));
  const step = (room - LEFT) / per;
  const cell = step - GAP;
  const runs = Math.ceil(weeks.length / per);
  const levels = t.dark ? ['#26262a', '#3d2f6b', '#5b45a3', '#7f63db', '#a98bff'] : ['#ebebef', '#d6cbf6', '#b19cf0', '#8566e3', '#5a32d6'];
  const names = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
  return (
    <View accessibilityLabel="Activity per day" style={{ gap: 8 }}>
      {Array.from({ length: runs }, (_, r) => {
        const part = weeks.slice(r * per, (r + 1) * per);
        let lastMonth = '';
        return (
          <Svg key={r} width={room} height={TOP + 7 * step}>
            {names.map((n, d) => n ? <SvgText key={d} x={0} y={TOP + d * step + cell - 1} fontSize={9} fill={t.muted}>{n}</SvgText> : null)}
            {part.map((week, w) => {
              const month = week[0].day.slice(0, 7);
              const first = month !== lastMonth && (week[0].day.slice(8) <= '07' || w === 0);
              if (first) lastMonth = month;
              return (
                <G key={week[0].day}>
                  {first && w < part.length - 2 && <SvgText x={LEFT + w * step} y={10} fontSize={9} fill={t.muted}>{new Date(`${week[0].day}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })}</SvgText>}
                  {week.map((d, i) => (!d.future ? <Rect key={d.day} x={LEFT + w * step} y={TOP + i * step} width={cell} height={cell} rx={2.5} fill={levels[d.level] ?? levels[0]} /> : null))}
                </G>
              );
            })}
          </Svg>
        );
      })}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text style={{ color: t.muted, fontSize: 11 }}>Less</Text>
        {levels.map((c) => <View key={c} style={{ width: 11, height: 11, borderRadius: 2.5, backgroundColor: c }} />)}
        <Text style={{ color: t.muted, fontSize: 11 }}>More</Text>
      </View>
    </View>
  );
}

export function Scatter({ pairs, onPick }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const S = Math.min(320, width - 64), P = 26;
  const at = (v) => P + (v / 10) * (S - P - 8);
  const y = (v) => S - P - (v / 10) * (S - P - 22);
  return (
    <Svg width={S} height={S} accessibilityLabel="Your score against the AniList score, one dot per show">
      {[0, 2, 4, 6, 8, 10].map((v) => (
        <G key={v}>
          <Line x1={at(0)} x2={at(10)} y1={y(v)} y2={y(v)} stroke={t.line} strokeWidth={1} />
          <SvgText x={P - 6} y={y(v) + 3} textAnchor="end" fontSize={9} fill={t.muted}>{v}</SvgText>
          <SvgText x={at(v)} y={S - P + 12} textAnchor="middle" fontSize={9} fill={t.muted}>{v}</SvgText>
        </G>
      ))}
      <Line x1={at(0)} y1={y(0)} x2={at(10)} y2={y(10)} stroke={t.muted} strokeDasharray="4 4" />
      <SvgText x={at(10)} y={S - 2} textAnchor="end" fontSize={9} fill={t.muted}>AniList score</SvgText>
      <SvgText x={2} y={9} fontSize={9} fill={t.muted}>Your score</SvgText>
      {pairs.map((p) => <Circle key={p.item.id} cx={at(p.crowd)} cy={y(p.item.score)} r={4} fill={t.accent} fillOpacity={0.75} onPress={onPick ? () => onPick(p.item.id) : undefined} />)}
    </Svg>
  );
}

/** One bar made of parts. `parts`: { key, label, value, text, color }. */
export function Stacked({ parts }) {
  const t = useTheme();
  const total = parts.reduce((n, p) => n + p.value, 0);
  if (!total) return null;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', height: 18, borderRadius: 9, overflow: 'hidden', gap: 2 }}>
        {parts.filter((p) => p.value).map((p) => <View key={p.key} style={{ flexGrow: p.value, backgroundColor: p.color }} />)}
      </View>
      {parts.map((p) => (
        <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
          <Text style={{ color: t.text, fontSize: 13 }}>{p.label}: <Text style={{ fontWeight: '700' }}>{p.text}</Text></Text>
        </View>
      ))}
    </View>
  );
}

/** A row of choices, one pressed: the website's segmented control. */
export function Segmented({ options, value, onChange, label }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
      {options.map(([key, text]) => (
        <Pressable key={key} onPress={() => onChange(key)} accessibilityRole="button" accessibilityState={{ selected: value === key }}
          style={{ paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, backgroundColor: value === key ? t.brand : t.raised }}>
          <Text style={{ color: value === key ? t.onBrand : t.text, fontWeight: '600', fontSize: 13 }}>{text}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
