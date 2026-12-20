// A show's details, as the website's Details dialog (src/components/Details.jsx): the banner and cover, binge time,
// MyAnimeList and AniList figures, your status, score and tier, episode counting, milestones, IMDb episode ratings,
// characters, facts, watch order, where to watch, staff, genres and related shows (which open in place, with Back).
import { useEffect, useMemo, useState } from 'react';
import { Alert, Image as RNImage, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STATUSES, STATUS_LABELS } from '../../../shared/schema.js';
import { getAiring, getDetails, getEpisodeRatings, getMalFacts, getRelations, toItem } from '../../../src/lib/anilist.js';
import { bingeOf, formatBinge, optionalContent } from '../../../src/lib/binge.js';
import { locationOf } from '../../../src/lib/tierState.js';
import { loadCredits } from '../../../src/lib/credits.js';
import { franchise } from '../../../src/lib/franchise.js';
import { milestones, nextMilestone } from '../../../src/lib/milestones.js';
import { bySeason, hereOf, seenTest } from '../../../src/lib/episodes.js';
import { pref } from '../../../src/lib/storage.js';
import { standing } from '../lib/watching';
import { useRouter } from 'expo-router';
import { twinsOf } from '../../../src/lib/same.js';
import { ListsCard } from './Extras';
import { SameToggle } from './Settings';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Chip, Muted, Panel } from './kit';
import { Segmented } from './charts';
import { readable, useTheme } from '../theme';
import { useApp } from '../state/app';

export const words = (s) => (['TV', 'OVA', 'ONA'].includes(s) ? s : s?.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^Tv\b/, 'TV'));
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
const LONG = 520;
const FORMATS = { TV: 'TV series', TV_SHORT: 'Short', MOVIE: 'Movie', ONA: 'ONA', OVA: 'OVA', SPECIAL: 'Special' };

/** The Details screen, opened from anywhere through useApp().openDetails(id). */
export default function DetailsHost() {
  const { details, openDetails } = useApp();
  return (
    <Modal visible={!!details} animationType="slide" onRequestClose={() => openDetails(null)} presentationStyle="fullScreen">
      {details && <Details key={details} startId={details} onClose={() => openDetails(null)} />}
    </Modal>
  );
}

function Label({ children }) { const t = useTheme(); return <Text accessibilityRole="header" style={{ color: t.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>{children}</Text>; }
function Section({ title, children }) { return <Panel style={{ gap: 6 }}><Label>{title}</Label>{children}</Panel>; }

function Details({ startId, onClose }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { list, ws, act, move, editMal, addShow, watchLater, removeShow, setFinished, queue, setPick, offerRelatives } = useApp();
  const router = useRouter();
  const [trail, setTrail] = useState([{ id: startId }]);
  const { id, title: trailTitle } = trail[trail.length - 1];
  const open = (s) => setTrail((tr) => [...tr, { id: s.id, title: s.title }]);
  const [info, setInfo] = useState({ status: 'loading' });
  const [mal, setMal] = useState(null);
  const [credits, setCredits] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [near, setNear] = useState(null);
  const [aired, setAired] = useState(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    let live = true;
    setInfo({ status: 'loading' }); setMal(null); setCredits(null); setMore(false);
    getDetails(id).then((data) => live && setInfo({ status: 'ok', data }), (e) => live && setInfo({ status: 'error', error: e.message }));
    getMalFacts(id).then((f) => live && setMal(f), () => live && setMal({ unavailable: true }));
    loadCredits([String(id)]).then(({ credits: all }) => live && setCredits(all.get(String(id)) ?? null), () => {});
    setNear(null);
    getRelations([id]).then((found) => live && setNear(found.find((r) => r.id === id)?.relations ?? []), () => live && setNear([]));
    return () => { live = false; };
  }, [id, attempt]);
  const airing = info.data?.id === id ? info.data.airing : null;
  useEffect(() => {
    let live = true;
    setAired(null);
    if (airing && airing !== 'FINISHED') getAiring([id]).then((a) => live && setAired(a[id]?.next ? a[id].next.episode - 1 : null), () => {});
    return () => { live = false; };
  }, [id, airing]);

  const watchlist = ws.watchlist;
  const item = list.items[id];
  const data = info.data?.id === id ? info.data : null;
  const show = { ...data, ...item, img: item?.img ?? data?.img };
  const title = item?.title ?? data?.title ?? watchlist[id]?.title ?? trailTitle ?? `#${id}`;
  const here = item && locationOf(list, id);
  const malValue = (v) => (mal?.unavailable ? '–' : mal ? v ?? '–' : '…');
  const kicker = [words(show.format), [words(data?.season), show.year].filter(Boolean).join(' '), data?.episodes && `${data.episodes} episodes`, show.studio].filter(Boolean);
  const facts = [
    ['Format', words(show.format)], ['Episodes', data?.episodes], ['Status', words(data?.airing)],
    ['Season', [words(data?.season), show.year].filter(Boolean).join(' ')], ['Studio', show.studio],
    ['Source', words(data?.source)], ['Length', data?.duration && `${data.duration} min per episode`],
  ].filter(([, v]) => v);
  const tags = data ? [...data.genres, ...data.themes.filter((g) => !data.genres.includes(g))] : show.genres ?? [];
  const backdrop = data?.banner ?? show.img;
  const binge = bingeOf({ episodes: data?.episodes ?? item?.episodes ?? mal?.episodes, duration: data?.duration ?? mal?.duration, aired });
  const onPlan = (sid) => list.items[sid]?.status === 'plan_to_watch' || !!watchlist[sid];
  const optional = binge && near ? optionalContent(near, onPlan) : null;
  const progress = item?.status === 'watching' ? item.progress ?? 0 : 0;
  const left = binge && !binge.partial && progress > 0 && progress < binge.episodes ? (binge.episodes - progress) * binge.perEpisode : 0;
  const lockedHere = !!here && !!list.tiers.find((x) => x.id === here)?.locked;
  const synopsis = data?.synopsis;

  const confirmRemove = () => Alert.alert(`Remove “${title}” from your list${editMal ? ' and MyAnimeList' : ''}?`,
    editMal ? 'It comes off your tier list and is deleted from your MyAnimeList, with its status, score and episode count. That cannot be undone: Undo only brings it back here.'
      : 'It comes off your tier list. You can undo this on the Tier list tab.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove from list', style: 'destructive', onPress: () => { removeShow({ ...item, title }); onClose(); } }]);
  const confirmUnsave = () => Alert.alert(`Remove “${title}” from Plan to Watch${editMal ? ' and MyAnimeList' : ''}?`,
    editMal ? 'It is taken off your Plan to Watch shelf and deleted from your MyAnimeList list. That cannot be undone.' : 'It is taken off your Plan to Watch shelf.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { watchLater({ ...show, id, title }); onClose(); } }]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}>
        <View style={{ minHeight: 220 }}>
          {backdrop && <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={data?.banner ? 0 : 18} accessibilityIgnoresInvertColors />}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: t.dark ? 'rgba(17,17,19,0.62)' : 'rgba(244,244,246,0.55)' }]} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: insets.top + 8, paddingHorizontal: 12 }}>
            {trail.length > 1 ? <Button small icon="left" title="Back" onPress={() => setTrail((tr) => tr.slice(0, -1))} /> : <View />}
            <Button small icon="x" label="Close" onPress={onClose} />
          </View>
          <View style={{ flexDirection: 'row', gap: 14, padding: 16, alignItems: 'flex-end' }}>
            <Cover item={{ ...show, id, title }} style={{ width: 110, height: 156 }} radius={12} />
            <View style={{ flex: 1, gap: 4 }}>
              {kicker.length > 0 && <Text style={{ color: t.muted, fontSize: 12, fontWeight: '600' }}>{kicker.join(' · ')}</Text>}
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 22, fontWeight: '800' }}>{title}</Text>
              {data?.altTitles?.length > 0 && <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={2}>{data.altTitles.slice(0, 3).join(' · ')}</Text>}
            </View>
          </View>
        </View>

        <View style={{ padding: 12, gap: 12 }}>
          {binge && (
            <View accessibilityLabel="Binge time" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Pill icon="sofa" text={`${formatBinge(binge.minutes)}${binge.partial ? ' so far' : ''}`} />
              {optional?.items.length > 0 && <Pill icon="sofa" text={`${formatBinge(binge.minutes + optional.minutes)} with ${optional.items.length} optional`} />}
              {left > 0 && <Pill text={`${formatBinge(left)} left`} />}
            </View>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Stat label="MAL score" icon="star" value={malValue(mal?.mean)} />
            <Stat label="MAL rank" value={malValue(mal?.rank && `#${mal.rank}`)} />
            <Stat label="Members" value={malValue(mal?.members && compact(mal.members))} />
            {data?.anilistScore && <Stat label="AniList" value={`${data.anilistScore}%`} />}
            {item?.score > 0 && <Stat label="Your score" icon="star" value={item.score} />}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data?.trailer && <Button small icon="play" title="Trailer" onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${data.trailer}`)} />}
            <Button small icon="external" title="MyAnimeList" onPress={() => Linking.openURL(`https://myanimelist.net/anime/${id}`)} />
            <Button small icon="discover" title="Search AniList" onPress={() => Linking.openURL(`https://anilist.co/search/anime?search=${encodeURIComponent(title)}`)} />
          </View>

          <Section title={item ? 'On your list' : watchlist[id] ? 'Saved for later' : 'Not on your list'}>
            {item && <Text style={{ color: t.text, fontWeight: '600' }}>{STATUS_LABELS[item.status]} · {item.score ? `Your score ${item.score}/10` : 'Not scored'}</Text>}
            {item && (editMal ? (
              <>
                <Muted>Status</Muted>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {STATUSES.map((s) => <Chip key={s} title={STATUS_LABELS[s]} on={item.status === s} onPress={() => editMal(id, { status: s })} />)}
                </ScrollView>
                <Muted>Score</Muted>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {[0, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => <Chip key={n} title={n ? String(n) : 'No score'} on={item.score === n} onPress={() => editMal(id, { score: n })} />)}
                </ScrollView>
              </>
            ) : <Muted>Log in with MyAnimeList or AniList to change status or score.</Muted>)}
            {item ? (
              <>
                <Muted>Place in</Muted>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {[...list.tiers, { id: 'pool', name: 'Unranked' }].map((tier) => (
                    <Pressable key={tier.id} disabled={tier.locked} onPress={() => { move([id], tier.id); onClose(); }} accessibilityRole="button" accessibilityState={{ selected: here === tier.id, disabled: !!tier.locked }}
                      style={{ minWidth: 48, minHeight: 40, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center', opacity: tier.locked ? 0.4 : 1, backgroundColor: tier.color ?? t.raised, borderWidth: here === tier.id ? 3 : 0, borderColor: t.text }}>
                      <Text style={{ color: tier.color ? readable(tier.color) : t.text, fontWeight: '800' }}>{tier.name}</Text>
                    </Pressable>
                  ))}
                </View>
                <Button title="Choose a spot" onPress={() => { setPick(id); onClose(); router.navigate('/'); }} />
              </>
            ) : (
              <>
                <Muted>Seen it? Add it to your tier list as:</Muted>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => <Chip key={s} title={STATUS_LABELS[s]} onPress={() => data && addShow(toItem(data), s, true)} />)}
                </View>
                <Button kind={watchlist[id] ? 'plain' : 'primary'} icon={watchlist[id] ? 'check' : undefined} disabled={!data && !watchlist[id]} title={watchlist[id] ? 'Saved for later' : 'Watch later'}
                  onPress={() => (watchlist[id] ? confirmUnsave() : watchLater({ ...show, id, title }))} />
              </>
            )}
            {(item || watchlist[id]) && <Button title="Find sequels and prequels" onPress={() => offerRelatives({ ...show, id, title }, item && item.status !== 'plan_to_watch' ? item.status : null, false, true)} />}
            {!item && watchlist[id] && <Button icon={queue.ids.includes(id) ? 'check' : 'play'} title={queue.ids.includes(id) ? 'In Up next' : 'Add to Up next'}
              onPress={() => (queue.ids.includes(id) ? queue.remove(id) : queue.add([id]))} />}
            {item && <Button kind="danger" icon="x" title="Remove from list" disabled={lockedHere} onPress={confirmRemove} />}
            {lockedHere && <Muted>Unlock its tier first to remove it.</Muted>}
          </Section>

          <Section title="Story">
            {info.status === 'loading' && <Muted>Loading details…</Muted>}
            {info.status === 'error' && <><Text style={{ color: t.danger }}>{info.error}</Text><Button small title="Retry" onPress={() => setAttempt((a) => a + 1)} /></>}
            {data && (synopsis ? (
              <>
                <Text style={{ color: t.text, fontSize: 15, lineHeight: 22 }} numberOfLines={synopsis.length > LONG && !more ? 8 : undefined}>{synopsis}</Text>
                {synopsis.length > LONG && <Pressable onPress={() => setMore((m) => !m)} accessibilityRole="button"><Text style={{ color: t.accent, fontWeight: '600' }}>{more ? 'Show less' : 'Read more'}</Text></Pressable>}
              </>
            ) : <Muted>No synopsis available.</Muted>)}
          </Section>

          {item?.status === 'watching' && <Tracker item={item} onEdit={editMal} onFinished={setFinished} />}
          {item && item.status !== 'plan_to_watch' && <Timeline item={item} />}
          {!['MOVIE', 'MUSIC'].includes(show.format) && <EpisodeRatings key={id} id={id} item={item} />}

          {credits?.characters?.length > 0 && (
            <Section title="Characters">
              {credits.characters.map((c) => (
                <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
                  <Face src={c.img} />
                  <View style={{ flex: 1 }}><Text style={{ color: t.text, fontWeight: '600' }} numberOfLines={1}>{c.name}</Text><Muted style={{ fontSize: 12 }}>{c.main ? 'Main' : 'Supporting'}</Muted></View>
                  {c.voice && <View style={{ flex: 1, alignItems: 'flex-end' }}><Text style={{ color: t.text, fontWeight: '600' }} numberOfLines={1}>{c.voice.name}</Text><Muted style={{ fontSize: 12 }}>Japanese</Muted></View>}
                  {c.voice && <Face src={c.voice.img} />}
                </View>
              ))}
            </Section>
          )}

          {facts.length > 0 && (
            <Section title="Details">
              {facts.map(([k, v]) => (
                <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 3 }}>
                  <Muted>{k}</Muted><Text style={{ color: t.text, flexShrink: 1, textAlign: 'right' }}>{v}</Text>
                </View>
              ))}
            </Section>
          )}
          {data && show.format !== 'MUSIC' && <WatchOrder key={id} root={{ id, title, format: show.format, year: show.year }} list={list} watchlist={watchlist} onOpen={open} />}
          {(item || watchlist[id]) && <Section title="Your lists"><ListsCard id={id} /></Section>}
          {item && (data?.relations ?? []).some((r) => r.type === 'ALTERNATIVE') && (
            <Section title="Alternative versions">
              {data.relations.filter((r) => r.type === 'ALTERNATIVE').map((r) => (
                <View key={r.id} style={{ gap: 4, paddingVertical: 4 }}>
                  <Text style={{ color: t.text, fontWeight: '600' }}>{r.title}</Text>
                  {list.items[r.id] ? <>
                    <Muted>{twinsOf(list, id).includes(r.id) ? 'Counts as one item with this show.' : [id, r.id].some((x) => twinsOf(list, x).length > 1) ? 'On your list.' : 'On your list. Same show to you?'}</Muted>
                    <SameToggle list={list} a={id} b={r.id} act={act} />
                  </> : <Muted>Not on your list.</Muted>}
                </View>
              ))}
            </Section>
          )}
          {data && (
            <Section title="Where to watch">
              {data.watch?.length > 0
                ? data.watch.map((w) => <Button key={w.site} kind="outline" icon="play" title={w.site} onPress={() => Linking.openURL(w.url)} />)
                : <Muted>No streaming service is listed for this show.</Muted>}
              {data.watch?.length > 0 && <Muted>From AniList. What is offered depends on your country.</Muted>}
            </Section>
          )}
          {credits?.staff?.length > 0 && (
            <Section title="Staff">
              {credits.staff.map((s) => (
                <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
                  <Face src={s.img} />
                  <View style={{ flex: 1 }}><Text style={{ color: t.text, fontWeight: '600' }}>{s.name}</Text><Muted style={{ fontSize: 12 }}>{s.roles.join(', ')}</Muted></View>
                </View>
              ))}
            </Section>
          )}
          {tags.length > 0 && (
            <Section title="Genres and themes">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {tags.map((g, i) => {
                  const theme = data && i >= data.genres.length;
                  return <View key={g} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme ? 'transparent' : t.raised, borderWidth: theme ? 1 : 0, borderColor: t.line }}><Text style={{ color: t.text, fontSize: 13 }}>{g}</Text></View>;
                })}
              </View>
            </Section>
          )}
          {data?.relations.length > 0 && (
            <Section title="Related">
              {data.relations.map((r) => (
                <Pressable key={r.id} onPress={() => open(r)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 }}>
                  <Text style={{ color: t.muted, fontSize: 12, width: 86 }}>{words(r.type)}</Text>
                  <Text style={{ color: t.text, flex: 1, fontWeight: '600' }}>{r.title}</Text>
                  <Icon name="right" size={16} color={t.muted} />
                </Pressable>
              ))}
            </Section>
          )}
          {data && <Muted style={{ fontSize: 12 }}>Details from AniList; MAL figures from MyAnimeList.</Muted>}
        </View>
      </ScrollView>
    </View>
  );
}

function Face({ src }) {
  const t = useTheme();
  return src ? <RNImage source={{ uri: src }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.raised }} /> : <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.raised }} />;
}

function Pill({ icon, text }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: t.raised }}>
      {icon && <Icon name={icon} size={14} color={t.text} />}<Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }}>{text}</Text>
    </View>
  );
}

function Stat({ label, value, icon }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ minWidth: 76, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{icon && <Icon name={icon} size={14} color={t.text} />}<Text style={{ color: t.text, fontSize: 17, fontWeight: '800' }}>{value}</Text></View>
      <Text style={{ color: t.muted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

const inDays = (at) => {
  const hours = Math.max(0, Math.round((at - Date.now()) / 3600000));
  return hours < 24 ? (hours <= 1 ? 'within the hour' : `in ${hours} hours`) : `in ${Math.round(hours / 24)} days`;
};

/** Counting episodes of one show. */
export function Tracker({ item, onEdit, onFinished }) {
  const t = useTheme();
  const [airingInfo, setAiring] = useState(null);
  const [jump, setJump] = useState('');
  useEffect(() => {
    let live = true;
    getAiring([item.id]).then((a) => live && setAiring(a[item.id]), () => {});
    return () => { live = false; };
  }, [item.id]);
  const { episodes, progress, next, caughtUp, done } = standing(item, airingInfo);
  const ahead = nextMilestone(episodes, progress);
  const share = episodes ? Math.min(100, (progress / episodes) * 100) : 0;
  const set = (value) => {
    const n = Math.max(0, Math.min(episodes || 9999, Math.round(value)));
    if (!Number.isFinite(n) || n === progress) return;
    onEdit(item.id, { progress: n });
    if (episodes && n >= episodes) onFinished?.(item);
  };
  return (
    <Section title="Episode tracking">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>Episode {progress}{episodes ? <Text style={{ color: t.muted, fontWeight: '400' }}> of {episodes}</Text> : ''}</Text>
        <Muted>{done ? 'Finished' : caughtUp ? 'Caught up' : ahead ? `${ahead.label} in ${ahead.at - progress}` : ''}</Muted>
      </View>
      {episodes > 0 && <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: episodes, now: progress }} style={{ height: 8, borderRadius: 4, backgroundColor: t.raised, overflow: 'hidden' }}><View style={{ width: `${share}%`, height: '100%', backgroundColor: t.status.watching }} /></View>}
      {caughtUp && next && <Muted>Episode {next.episode} {inDays(next.at)}</Muted>}
      {onEdit ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button small title="−1" label="Back one episode" disabled={progress <= 0} onPress={() => set(progress - 1)} />
          <Button small kind="primary" title="+1 episode" disabled={caughtUp || done} onPress={() => set(progress + 1)} />
          <TextInput value={jump} onChangeText={setJump} keyboardType="number-pad" placeholder="Episode" placeholderTextColor={t.muted} accessibilityLabel="Jump to episode"
            style={{ width: 84, height: 36, borderRadius: 10, paddingHorizontal: 10, backgroundColor: t.raised, color: t.text }} />
          <Button small title="Set" disabled={jump === ''} onPress={() => { set(Number(jump)); setJump(''); }} />
        </View>
      ) : <Muted>Log in with MyAnimeList or AniList to count episodes.</Muted>}
    </Section>
  );
}

const day = (tm) => new Date(tm).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function Timeline({ item }) {
  const t = useTheme();
  const episodes = item.episodes || 0;
  const progress = item.progress ?? 0;
  if (!Number.isInteger(item.progress) || (!episodes && !progress)) return null;
  let marks = milestones(episodes, progress);
  if (marks.length > 6) {
    const i = marks.findIndex((m) => m.at > progress);
    const from = Math.max(0, (i < 0 ? marks.length : i) - 2);
    marks = [...marks.slice(from, from + 4), ...(episodes && marks.at(-1).at === episodes && from + 4 < marks.length ? [marks.at(-1)] : [])];
  }
  const stops = [{ at: 0, label: 'Started', date: item.addedAt }, ...marks.map((m) => ({ ...m, date: item.marks?.[m.at] }))];
  return (
    <Section title={`Milestones · ${progress}${episodes ? ` of ${episodes}` : ''} episodes`}>
      {stops.map((s) => {
        const reached = s.at <= progress;
        return (
          <View key={s.at} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: reached ? t.ok : t.raised }}>{reached && <Icon name="check" size={13} color="#111" />}</View>
            <Text style={{ color: t.text, flex: 1 }}>{s.label}{s.at && s.label !== `${s.at} episodes` ? ` · ep ${s.at}` : ''}</Text>
            {reached && <Muted style={{ fontSize: 12 }}>{s.date ? day(s.date) : 'Reached'}</Muted>}
          </View>
        );
      })}
    </Section>
  );
}

// The website's IMDb colour scale: red through amber and yellow to green.
const STOPS = [[6.5, [214, 69, 80]], [7.5, [239, 138, 67]], [8.3, [242, 208, 75]], [8.9, [134, 196, 104]], [9.5, [31, 157, 107]]];
const rgb = (r) => {
  if (r <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) {
    if (r <= STOPS[i][0]) { const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i]; const k = (r - a) / (b - a); return ca.map((c, j) => Math.round(c + (cb[j] - c) * k)); }
  }
  return STOPS.at(-1)[1];
};
const lum = (c) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ink = (r) => { const l = lum(rgb(r)); return (l + 0.05) / 0.058 >= 1.05 / (l + 0.05) ? '#17171a' : '#fff'; };

function EpisodeRatings({ id, item }) {
  const t = useTheme();
  const [state, setState] = useState({ status: 'loading' });
  const [hide, setHide] = useState(() => pref.get('ep-spoilers') !== 'show');
  const [tip, setTip] = useState('');
  useEffect(() => {
    let live = true;
    let timer;
    const load = (tries, force) => getEpisodeRatings(id, force).then((data) => {
      if (!live) return;
      setState({ status: 'ok', data });
      if (data.partial && tries < 12) timer = setTimeout(() => load(tries + 1, true), 1200);
    }, (e) => live && setState((s) => (s.status === 'ok' ? s : { status: 'error', error: e.message })));
    load(0, false);
    return () => { live = false; clearTimeout(timer); };
  }, [id]);
  if (state.status === 'loading') return <Section title="Episode ratings"><Muted>Loading IMDb ratings…</Muted></Section>;
  if (state.status === 'error') return <Section title="Episode ratings"><Muted>{state.error}</Muted></Section>;
  const { data } = state;
  if (!data.found || !data.episodes?.length) return <Section title="Episode ratings"><Muted>IMDb has no episode ratings linked to this show.</Muted></Section>;
  const seasons = bySeason(data.episodes);
  const seen = seenTest(seasons, item, data.season);
  const here = hereOf(seasons, item, seen);
  const hidden = hide ? seasons.reduce((n, s) => n + s.episodes.filter((e) => !seen(e.season, e.n)).length, 0) : 0;
  return (
    <Section title="Episode ratings">
      {data.title && <Muted>{data.title} on IMDb</Muted>}
      <Segmented label="Spoilers" options={[['hide', 'Hide unwatched'], ['show', 'Show all']]} value={hide ? 'hide' : 'show'} onChange={(v) => { setHide(v === 'hide'); pref.set('ep-spoilers', v); }} />
      {hidden > 0 && <Muted>{hidden} episodes you have not watched are hidden.</Muted>}
      {seasons.map((s) => (
        <View key={s.season} style={{ gap: 4 }}>
          <Text style={{ color: t.text, fontWeight: '700', marginTop: 6 }}>Season {s.season}{s.season === data.season ? ' · this show' : ''}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {s.episodes.map((e) => {
              const masked = hide && !seen(e.season, e.n);
              const isHere = here && here.season === e.season && here.n === e.n;
              const text = `S${e.season} E${e.n}${e.title && !/^Episode #?\d/.test(e.title) ? ` · ${e.title}` : ''}: ${masked ? 'hidden until you watch it' : e.rating ? `${e.rating.toFixed(1)} from ${e.votes.toLocaleString()} votes` : 'Not rated on IMDb yet'}`;
              const c = e.rating && !masked ? `rgb(${rgb(e.rating).join(',')})` : t.raised;
              return (
                <Pressable key={e.n} onPress={() => setTip(text)} accessibilityLabel={text}
                  style={{ width: 38, height: 30, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: c, borderWidth: isHere ? 2 : 0, borderColor: t.text }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: e.rating && !masked ? ink(e.rating) : t.muted }}>{masked ? '?' : e.rating ? e.rating.toFixed(1) : '–'}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {!!tip && <Text style={{ color: t.text, marginTop: 6 }}>{tip}</Text>}
      <Muted style={{ fontSize: 12 }}>Ratings from IMDb, updated daily{data.updatedAt ? ` (last ${new Date(data.updatedAt).toLocaleDateString()})` : ''}. Information courtesy of IMDb (www.imdb.com). Used with permission.</Muted>
    </Section>
  );
}

function WatchOrder({ root, list, watchlist, onOpen }) {
  const t = useTheme();
  const [state, setState] = useState({ status: 'idle' });
  const load = () => { setState({ status: 'loading' }); franchise(root.id, getRelations).then((found) => setState({ status: 'ready', found }), () => setState({ status: 'error' })); };
  const stand = (sid) => { const it = list.items[sid]; if (it) return STATUS_LABELS[it.status]; return watchlist[sid] ? 'Plan to Watch' : null; };
  if (state.status !== 'ready') {
    return (
      <Section title="Watch order">
        <Muted>Every season and movie of this story, in the order to watch it.</Muted>
        {state.status === 'error' && <Text style={{ color: t.danger }}>Could not look up the series right now.</Text>}
        <Button icon="lists" disabled={state.status === 'loading'} title={state.status === 'loading' ? 'Looking it up…' : state.status === 'error' ? 'Try again' : 'Show the watch order'} onPress={load} />
      </Section>
    );
  }
  const { main, extras, upcoming } = state.found;
  const story = [root, ...main].sort((a, b) => (a.year || 9999) - (b.year || 9999));
  const row = (s, mark, extra) => (
    <Pressable key={s.id} disabled={s.id === root.id} onPress={() => onOpen(s)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 }}>
      <Text style={{ color: t.muted, width: 20, textAlign: 'right', fontWeight: '700' }}>{mark}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: s.id === root.id ? t.text : t.accent, fontWeight: '600' }}>{s.title}{s.id === root.id ? ' (this show)' : ''}</Text>
        <Muted style={{ fontSize: 12 }}>{[extra, FORMATS[s.format] ?? words(s.format), s.year].filter(Boolean).join(' · ')}</Muted>
      </View>
      {stand(s.id) && <Text style={{ color: t.muted, fontSize: 11, fontWeight: '700' }}>{stand(s.id)}</Text>}
    </Pressable>
  );
  const watched = story.filter((s) => list.items[s.id] && list.items[s.id].status !== 'plan_to_watch').length;
  return (
    <Section title="Watch order">
      <Muted>{story.length === 1 ? 'This story has no other seasons or movies.' : `${story.length} parts in story order · ${watched} on your list as started or finished.`}</Muted>
      {story.map((s, i) => row(s, i + 1))}
      {upcoming.length > 0 && <><Text style={{ color: t.text, fontWeight: '700', marginTop: 6 }}>Coming next</Text>{upcoming.map((s) => row(s, '·'))}</>}
      {extras.length > 0 && <><Text style={{ color: t.text, fontWeight: '700', marginTop: 6 }}>Optional extras</Text>{extras.map(({ show, kind }) => row(show, '·', kind))}</>}
    </Section>
  );
}
