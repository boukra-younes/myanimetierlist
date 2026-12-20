// The website's smaller panels and sheets: Currently watching (Watching.jsx), Up next (Queue.jsx), your own lists
// (Lists.jsx), every part of one series (Series.jsx), sequels not on the list (SequelReview.jsx) and the share link
// (ShareLink.jsx).
import { useEffect, useMemo, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { STATUS_LABELS } from '../../../shared/schema.js';
import { getAiring, getRelations } from '../../../src/lib/anilist.js';
import { franchise } from '../../../src/lib/franchise.js';
import { milestones, nextMilestone } from '../../../src/lib/milestones.js';
import { MAX_QUEUE } from '../../../src/lib/queue.js';
import { MAX_IN_LIST, MAX_LISTS, NAME_MAX, addToList, createList, deleteList, listsOf, removeFromList, renameList } from '../../../src/lib/collections.js';
import { keepTogether, seriesScore } from '../../../src/lib/series.js';
import { linkFor, mine, publish, unpublish } from '../../../src/lib/shareApi.js';
import { standing } from '../lib/watching';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Check, H1, H2, Muted, Panel, Search } from './kit';
import { words } from './Details';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const about = (s) => [words(s.format), s.year ?? (s.airing === 'NOT_YET_RELEASED' && 'Not aired yet')].filter(Boolean).join(' · ');
function T({ children, style, ...rest }) { const t = useTheme(); return <Text style={[{ color: t.text }, style]} {...rest}>{children}</Text>; }
function Row({ children, style }) { return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }, style]}>{children}</View>; }

/** A full-screen sheet with a title and Close, like the website's dialogs. */
export function Sheet({ title, onClose, children, footer }) {
  const t = useTheme();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, paddingBottom: 4 }}>
          <View style={{ flex: 1 }}><H1>{title}</H1></View>
          <Button title="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        {footer && <View style={{ padding: 12, borderTopWidth: 1, borderColor: t.line, flexDirection: 'row', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>{footer}</View>}
      </SafeAreaView>
    </Modal>
  );
}

function Box({ on, onPress, label, children }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: on ? t.accent : t.muted, backgroundColor: on ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on && <Icon name="check" size={14} color="#fff" />}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', gap: 10, alignItems: 'center' }}>{children}</View>
    </Pressable>
  );
}

/* ---------------- Currently watching ---------------- */

const inDays = (at) => {
  const hours = Math.max(0, Math.round((at - Date.now()) / 3600000));
  return hours < 24 ? (hours <= 1 ? 'within the hour' : `in ${hours} hours`) : `in ${Math.round(hours / 24)} days`;
};
function Pill({ children, tone }) {
  const t = useTheme();
  return <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: tone === 'fresh' ? '#ff7a3d33' : t.raised }}>{children}</View>;
}

function WatchCard({ item, airing, parts }) {
  const t = useTheme();
  const { editMal, openDetails, setFinished } = useApp();
  const { episodes, progress, next, caughtUp, done, fresh } = standing(item, airing);
  const marks = milestones(episodes, progress).filter((m) => m.at !== episodes);
  const reached = marks.filter((m) => m.at <= progress).slice(-2);
  const ahead = nextMilestone(episodes, progress);
  const share = episodes ? Math.min(100, (progress / episodes) * 100) : 0;
  return (
    <View accessibilityLabel={item.title} style={{ width: 290, flexDirection: 'row', gap: 10, padding: 10, borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line }}>
      <Pressable onPress={() => openDetails(item.id)} accessibilityLabel={`Details of ${item.title}`}>
        <Cover item={item} style={{ width: 70, height: 100 }} radius={10}>
          {parts > 1 && <View style={{ position: 'absolute', right: 4, bottom: 4, flexDirection: 'row', gap: 2, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 8, paddingHorizontal: 5 }}><Icon name="cards" size={9} color="#fff" /><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{parts}</Text></View>}
        </Cover>
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <T style={{ fontWeight: '700' }} numberOfLines={1}>{item.title}</T>
        <Muted style={{ fontSize: 12 }}>Episode {progress}{episodes ? ` of ${episodes}` : ''}{next ? (caughtUp ? ' · caught up' : ' · airing') : ''}</Muted>
        {episodes > 0 && (
          <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: episodes, now: progress }} style={{ height: 6, borderRadius: 3, backgroundColor: t.raised }}>
            <View style={{ width: `${share}%`, height: 6, borderRadius: 3, backgroundColor: t.accent }} />
          </View>
        )}
        <Row style={{ gap: 4 }}>
          {fresh > 0 && <Pill tone="fresh"><Icon name="fire" size={11} color="#ff7a3d" /><T style={{ fontSize: 11 }}>{fresh} new {fresh === 1 ? 'episode' : 'episodes'} out</T></Pill>}
          {reached.map((m) => <Pill key={m.at}><Icon name="check" size={11} color={t.ok} /><T style={{ fontSize: 11 }}>{m.label}</T></Pill>)}
          {ahead && !done && <Pill><T style={{ fontSize: 11 }}>{ahead.label} in {ahead.at - progress}</T></Pill>}
          {caughtUp && next && <Pill><Icon name="seasonal" size={11} color={t.text} /><T style={{ fontSize: 11 }}>Episode {next.episode} {inDays(next.at)}</T></Pill>}
        </Row>
        <Row style={{ gap: 6 }}>
          {editMal && <Button small kind="primary" title="+1 episode" disabled={caughtUp || done}
            onPress={() => { editMal(item.id, { progress: progress + 1 }); if (episodes && progress + 1 >= episodes) setFinished(item); }} />}
          <Button small title="Details" onPress={() => openDetails(item.id)} />
        </Row>
      </View>
    </View>
  );
}

export function Watching() {
  const t = useTheme();
  const { list, partsOf, keyOf, editMal } = useApp();
  const shows = Object.values(list.items).filter((i) => i.status === 'watching')
    .sort((a, b) => (b.progress ?? 0) / (b.episodes || 1e4) - (a.progress ?? 0) / (a.episodes || 1e4) || a.title.localeCompare(b.title));
  const ids = shows.map((s) => s.id);
  const [airing, setAiring] = useState({});
  const [open, setOpen] = useState({});
  useEffect(() => {
    if (!ids.length) return undefined;
    let live = true;
    getAiring(ids).then((a) => live && setAiring(a), () => {});
    return () => { live = false; };
  }, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shows.length) return null;
  const stacks = [];
  const at = new Map();
  for (const item of shows) {
    const key = keyOf[item.id];
    if (key && at.has(key)) { at.get(key).rest.push(item); continue; }
    const stack = { key, item, rest: [] };
    stacks.push(stack);
    if (key) at.set(key, stack);
  }
  const newCount = shows.filter((s) => standing(s, airing[s.id]).fresh > 0).length;
  return (
    <View accessibilityLabel="Currently watching" style={{ gap: 8, marginBottom: 12 }}>
      <Row>
        <H2>Currently watching <Text style={{ color: t.muted }}>{shows.length}</Text></H2>
        {newCount > 0 && <Pill tone="fresh"><Icon name="fire" size={12} color="#ff7a3d" /><T style={{ fontSize: 12 }}>{newCount} with new episodes</T></Pill>}
      </Row>
      {!editMal && <Muted>Log in with MyAnimeList to count episodes from here.</Muted>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {stacks.flatMap(({ key, item, rest }) => [
          <WatchCard key={item.id} item={item} airing={airing[item.id]} parts={partsOf[item.id]} />,
          ...(open[key] ? rest.map((s) => <WatchCard key={s.id} item={s} airing={airing[s.id]} parts={partsOf[s.id]} />) : []),
          ...(rest.length ? [<Button key={`${item.id}-more`} small title={open[key] ? 'Hide' : `Also watching ${rest.length} more season${rest.length > 1 ? 's' : ''}`} onPress={() => setOpen((o) => ({ ...o, [key]: !o[key] }))} />] : []),
        ])}
      </ScrollView>
    </View>
  );
}

/* ---------------- Up next ---------------- */

const meta = (s) => [s.format, s.year].filter(Boolean).join(' · ');

function QueuePicker({ candidates, room, onAdd, onClose }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState([]);
  const q = text.trim().toLowerCase();
  const shown = candidates.filter((s) => !q || s.title.toLowerCase().includes(q));
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < room ? [...p, id] : p));
  return (
    <Sheet title="Add to Up next" onClose={onClose}
      footer={<><Button title="Cancel" onPress={onClose} /><Button kind="primary" disabled={!picked.length} title={`Add ${picked.length || ''}`} onPress={() => { onAdd(picked); onClose(); }} /></>}>
      <Search value={text} onChange={setText} placeholder="Search Plan to Watch" label="Search Plan to Watch" />
      {shown.map((s) => <Box key={s.id} on={picked.includes(s.id)} onPress={() => toggle(s.id)} label={s.title}><T style={{ flex: 1 }}>{s.title} <Text style={{ color: '#888' }}>{meta(s)}</Text></T></Box>)}
      {!shown.length && <Muted>Nothing matches.</Muted>}
    </Sheet>
  );
}

export function Queue() {
  const t = useTheme();
  const { ws, queue, openDetails } = useApp();
  const [adding, setAdding] = useState(false);
  const watchlist = ws.watchlist;
  const shows = queue.ids.map((id) => watchlist[id]).filter(Boolean);
  const candidates = Object.values(watchlist).filter((s) => !queue.ids.includes(s.id)).sort((a, b) => a.title.localeCompare(b.title));
  if (!shows.length && !candidates.length) return null;
  return (
    <Panel style={{ gap: 8 }}>
      <Row>
        <View style={{ flex: 1 }}><H2>Up next{shows.length > 0 && <Text style={{ color: t.muted }}> ({shows.length})</Text>}</H2></View>
        <Button small title="+ Add from Plan to Watch" disabled={!candidates.length || shows.length >= MAX_QUEUE} onPress={() => setAdding(true)} />
      </Row>
      {!shows.length ? <Muted>Line up the shows you want to start next, in the order you want to watch them.</Muted> : shows.map((s, i) => (
        <View key={s.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <T style={{ width: 18, fontWeight: '800', textAlign: 'center' }}>{i + 1}</T>
          <Pressable onPress={() => openDetails(s.id)} accessibilityLabel={`Details of ${s.title}`}><Cover item={s} style={{ width: 34, height: 48 }} radius={6} /></Pressable>
          <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }} numberOfLines={1}>{s.title}</T><Muted style={{ fontSize: 12 }}>{meta(s)}</Muted></View>
          <Button small kind="primary" icon="play" label={`Start watching ${s.title}`} onPress={() => queue.start(s)} />
          <Button small icon="up" label={`Move ${s.title} up`} disabled={!i} onPress={() => queue.shift(s.id, -1)} />
          <Button small icon="down" label={`Move ${s.title} down`} disabled={i === shows.length - 1} onPress={() => queue.shift(s.id, 1)} />
          <Button small icon="x" label={`Take ${s.title} off Up next`} onPress={() => queue.remove(s.id)} />
        </View>
      ))}
      {adding && <QueuePicker candidates={candidates} room={MAX_QUEUE - shows.length} onAdd={queue.add} onClose={() => setAdding(false)} />}
    </Panel>
  );
}

/* ---------------- Your lists ---------------- */

function NewList({ lists, onChange, onCreated }) {
  const t = useTheme();
  const [name, setName] = useState('');
  const taken = lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase());
  const submit = () => {
    const next = createList(lists, name);
    if (next === lists) return;
    onChange(next);
    onCreated?.(next, next.at(-1).id);
    setName('');
  };
  return (
    <View style={{ gap: 4 }}>
      <Row>
        <TextInput value={name} maxLength={NAME_MAX} onChangeText={setName} onSubmitEditing={submit} placeholder="New list, such as Comfort anime" placeholderTextColor={t.muted} accessibilityLabel="New list name"
          style={{ flex: 1, minWidth: 160, color: t.text, backgroundColor: t.raised, borderRadius: 12, paddingHorizontal: 12, height: 42 }} />
        <Button icon="check" title="Create" disabled={!name.trim() || taken || lists.length >= MAX_LISTS} onPress={submit} />
      </Row>
      {taken && <Muted>You already have a list with that name.</Muted>}
      {lists.length >= MAX_LISTS && <Muted>You can have {MAX_LISTS} lists.</Muted>}
    </View>
  );
}

export function AddToList({ ids, onClose }) {
  const t = useTheme();
  const { collections: lists, saveCollections: onChange, notify } = useApp();
  const put = (listId, next = lists) => {
    const after = addToList(next, listId, ids);
    onChange(after);
    const target = after.find((l) => l.id === listId);
    const added = target.ids.length - (next.find((l) => l.id === listId)?.ids.length ?? 0);
    notify(added ? `Added ${added} to “${target.name}”` : `Already in “${target.name}”`);
    onClose();
  };
  return (
    <Sheet title={`Add ${ids.length} to a list`} onClose={onClose}>
      {lists.map((l) => (
        <Pressable key={l.id} onPress={() => put(l.id)} accessibilityRole="button" style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 14, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line }}>
          <T style={{ fontWeight: '700' }}>{l.name}</T><Muted>{l.ids.length} {l.ids.length === 1 ? 'show' : 'shows'}</Muted>
        </Pressable>
      ))}
      <NewList lists={lists} onChange={onChange} onCreated={(next, id) => put(id, next)} />
    </Sheet>
  );
}

export function ManageLists({ onShow, onClose }) {
  const t = useTheme();
  const { collections: lists, saveCollections: onChange } = useApp();
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  return (
    <Sheet title="Your lists" onClose={onClose}>
      {lists.map((l) => (
        <View key={l.id} style={{ gap: 6, paddingVertical: 6, borderBottomWidth: 1, borderColor: t.line }}>
          {editing === l.id ? (
            <Row>
              <TextInput value={draft} maxLength={NAME_MAX} autoFocus onChangeText={setDraft} accessibilityLabel={`New name for ${l.name}`}
                style={{ flex: 1, minWidth: 140, color: t.text, backgroundColor: t.raised, borderRadius: 12, paddingHorizontal: 12, height: 42 }} />
              <Button kind="primary" title="Save" disabled={!draft.trim()} onPress={() => { onChange(renameList(lists, editing, draft)); setEditing(null); }} />
              <Button title="Cancel" onPress={() => setEditing(null)} />
            </Row>
          ) : (
            <Row>
              <Pressable style={{ flex: 1 }} onPress={() => { onShow(l.id); onClose(); }} accessibilityRole="link"><Text style={{ color: t.accent, fontWeight: '600' }}>{l.name} <Text style={{ color: t.muted }}>· {l.ids.length}</Text></Text></Pressable>
              <Button small label={`Rename ${l.name}`} title="Rename" onPress={() => { setEditing(l.id); setDraft(l.name); }} />
              <Button small kind="danger" icon="x" label={`Delete ${l.name}`} title="Delete" onPress={() => onChange(deleteList(lists, l.id))} />
            </Row>
          )}
        </View>
      ))}
      {!lists.length && <Muted>No lists yet. Make one below, or from a show’s details.</Muted>}
      <NewList lists={lists} onChange={onChange} />
      <Muted>Deleting a list never deletes the shows in it.</Muted>
    </Sheet>
  );
}

/** In a show's details: which of your lists it is in. */
export function ListsCard({ id }) {
  const t = useTheme();
  const { collections: lists, saveCollections: onChange } = useApp();
  const here = new Set(listsOf(lists, id).map((l) => l.id));
  const toggle = (l) => onChange(here.has(l.id) ? removeFromList(lists, l.id, [id]) : addToList(lists, l.id, [id]));
  return (
    <View accessibilityLabel="Your lists" style={{ gap: 8 }}>
      <Text style={{ color: t.muted, fontWeight: '700', fontSize: 12, textTransform: 'uppercase' }}>Your lists</Text>
      {lists.length > 0 && (
        <Row style={{ gap: 6 }}>
          {lists.map((l) => (
            <Pressable key={l.id} onPress={() => toggle(l)} disabled={!here.has(l.id) && l.ids.length >= MAX_IN_LIST} accessibilityRole="button" accessibilityState={{ selected: here.has(l.id) }}
              style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: here.has(l.id) ? t.brand : t.raised }}>
              {here.has(l.id) && <Icon name="check" size={12} color={t.onBrand} />}
              <Text style={{ color: here.has(l.id) ? t.onBrand : t.text, fontWeight: '600', fontSize: 13 }}>{l.name}</Text>
            </Pressable>
          ))}
        </Row>
      )}
      <NewList lists={lists} onChange={onChange} onCreated={(next, newId) => onChange(addToList(next, newId, [id]))} />
    </View>
  );
}

/* ---------------- One series ---------------- */

function Part({ item, note, twin, onOpen, children }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6, borderLeftWidth: twin ? 3 : 0, borderColor: t.accent, paddingLeft: twin ? 6 : 0 }}>
      <Pressable onPress={onOpen} disabled={!onOpen} accessibilityLabel={`Details of ${item.title}`}><Cover item={item} style={{ width: 44, height: 62 }} radius={7} /></Pressable>
      <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{item.title}</T><Muted style={{ fontSize: 12 }}>{[about(item), note].filter(Boolean).join(' · ')}</Muted></View>
      {children}
    </View>
  );
}

function Series({ members, same, series, infoOf, tierOf, watchlist, onDetails, onLater, onClose }) {
  const t = useTheme();
  const lead = infoOf(members[0]);
  const isCanon = (id) => !series || series.canon.has(id) || !series.groupOf.has(id);
  const [missing, setMissing] = useState(null);
  useEffect(() => {
    let live = true;
    franchise(lead.id, getRelations).then((found) => {
      if (!live) return;
      const have = new Set(members);
      const fresh = (s) => !have.has(s.id) && !watchlist[s.id];
      setMissing({ main: [...found.main, ...found.upcoming].filter(fresh), extras: found.extras.filter((c) => fresh(c.show)) });
    }, () => live && setMissing({ failed: true }));
    return () => { live = false; };
  }, [lead.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const main = members.filter(isCanon);
  const extras = members.filter((id) => !isCanon(id));
  const watched = (id) => !infoOf(id).planned && infoOf(id).status !== 'plan_to_watch';
  const score = seriesScore(members.filter(watched), series, (id) => infoOf(id).score, same);
  const mateOf = (id) => (same?.find((g) => g.includes(id)) ?? []).find((m) => m !== id && members.includes(m));
  const mainTotal = main.length + (missing?.main?.length ?? 0);
  const note = (id) => {
    const item = infoOf(id);
    if (!watched(id)) return 'Plan to Watch';
    return [STATUS_LABELS[item.status], tierOf(id) && `Tier ${tierOf(id)}`, mateOf(id) && `Same item as ${infoOf(mateOf(id)).title}`].filter(Boolean).join(' · ');
  };
  const row = (id) => {
    const item = infoOf(id);
    return (
      <Part key={id} item={item} note={note(id)} twin={!!mateOf(id)} onOpen={() => onDetails(id)}>
        {item.score > 0 && <Row style={{ gap: 2 }}><Icon name="star" size={12} color={t.text} /><T style={{ fontWeight: '700' }}>{item.score}</T></Row>}
      </Part>
    );
  };
  return (
    <Sheet title={lead.title} onClose={onClose}>
      <Muted>{main.filter(watched).length} of {missing ? mainTotal : `${main.length}+`} main story parts watched{score > 0 ? ` · ★ ${score} average of the main story` : ''}</Muted>
      <H2>Main story</H2>
      {main.map(row)}
      {extras.length > 0 && <><H2>Movies and extras</H2><Muted>Not counted in the score</Muted>{extras.map(row)}</>}
      {!missing && <Muted>Looking for the parts not on your list…</Muted>}
      {missing?.failed && <Muted>Could not look up the parts not on your list.</Muted>}
      {missing && !missing.failed && missing.main.length + missing.extras.length > 0 && (
        <>
          <H2>Not on your list</H2>
          {[...missing.main.map((show) => ({ show, kind: 'Main story' })), ...missing.extras].map(({ show, kind }) => (
            <Part key={show.id} item={show} note={kind}>
              {watchlist[show.id] ? <Muted>Saved</Muted> : <Button small icon="lists" title="Plan to Watch" onPress={() => onLater(show)} />}
            </Part>
          ))}
        </>
      )}
    </Sheet>
  );
}

/** The parts of the series that was tapped, over any tab. */
export function SeriesHost() {
  const { list, ws, series, seriesOpen, setSeriesOpen, openDetails, saveLater, notify } = useApp();
  if (!seriesOpen) return null;
  const seriesIds = [...Object.keys(list.items), ...Object.keys(ws.watchlist)];
  const group = series?.groupOf.get(seriesOpen) ?? seriesOpen;
  const infoOf = (id) => list.items[id] ?? { ...ws.watchlist[id], status: 'plan_to_watch', score: 0, planned: true };
  const members = series ? seriesIds.filter((id) => (series.groupOf.get(id) ?? id) === group) : [seriesOpen];
  if (!members.length) return null;
  const year = (id) => infoOf(id).year || 9999;
  const isCanon = (id) => !series || series.canon.has(id);
  members.sort((a, b) => Number(isCanon(b)) - Number(isCanon(a)) || year(a) - year(b) || Number(a) - Number(b));
  return (
    <Series key={group} members={keepTogether(members, list.same)} same={list.same} series={series} infoOf={infoOf} watchlist={ws.watchlist}
      tierOf={(id) => list.tiers.find((x) => x.items.includes(id))?.name}
      onDetails={(id) => { setSeriesOpen(null); openDetails(id); }}
      onLater={(show) => { saveLater(show); notify(`Saved “${show.title}” to Plan to Watch`); }}
      onClose={() => setSeriesOpen(null)} />
  );
}

/* ---------------- Sequels not on the list ---------------- */

export function SequelReview({ onClose }) {
  const { list, sequels, watchLater, notify } = useApp();
  const found = sequels.found;
  const [state, setState] = useState({ status: 'loading', shows: new Map() });
  const [off, setOff] = useState(() => new Set());
  const key = found.map((f) => `${f.from}>${f.to}`).join();
  useEffect(() => {
    let live = true;
    (async () => {
      const wanted = new Set(found.map((f) => f.to));
      const shows = new Map();
      try {
        const froms = [...new Set(found.map((f) => f.from))];
        for (let i = 0; i < froms.length; i += 25) {
          for (const media of await getRelations(froms.slice(i, i + 25))) {
            for (const { type, show } of media.relations) if (type === 'SEQUEL' && wanted.has(show.id)) shows.set(show.id, show);
          }
        }
        if (live) setState({ status: 'ok', shows });
      } catch { if (live) setState({ status: 'error', shows }); }
    })();
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => {
    const by = new Map();
    for (const { from, to } of found) {
      const show = state.shows.get(to);
      if (!show) continue;
      if (!by.has(from)) by.set(from, []);
      by.get(from).push(show);
    }
    return [...by];
  }, [found, state.shows]);
  const all = groups.flatMap(([, shows]) => shows);
  const chosen = all.filter((s) => !off.has(s.id));
  const flip = (ids, on) => setOff((o) => { const next = new Set(o); for (const id of ids) (on ? next.delete(id) : next.add(id)); return next; });
  const finish = () => {
    sequels.skip(all.filter((s) => off.has(s.id)).map((s) => s.id));
    chosen.forEach((s) => watchLater(s, false));
    if (chosen.length) notify(`Saved ${chosen.length} ${chosen.length === 1 ? 'sequel' : 'sequels'} to Plan to Watch`);
    onClose();
  };
  return (
    <Sheet title="Sequels not on your list" onClose={onClose}
      footer={<><Button title="Decide later" onPress={onClose} /><Button kind="primary" icon="lists" disabled={state.status === 'loading'} title={chosen.length ? `Add ${chosen.length} to Plan to Watch` : 'Done'} onPress={finish} /></>}>
      <T>Pick the sequels to save to Plan to Watch. Untick the ones you do not want; those will not be mentioned again.</T>
      {state.status === 'loading' && <Muted>Looking up the sequels…</Muted>}
      {state.status === 'error' && !all.length && <Muted>Could not reach AniList right now. Try again in a moment.</Muted>}
      {all.length > 0 && <Row><Button small title="Select all" onPress={() => flip(all.map((s) => s.id), true)} /><Button small title="Select none" onPress={() => flip(all.map((s) => s.id), false)} /></Row>}
      {groups.map(([from, shows]) => {
        const ticked = shows.filter((s) => !off.has(s.id)).length;
        return (
          <Panel key={from} style={{ gap: 4 }}>
            <Box on={ticked > 0} onPress={() => flip(shows.map((s) => s.id), ticked === 0)} label={`Add the sequels of ${list.items[from]?.title ?? from}`}>
              <T>After <Text style={{ fontWeight: '800' }}>{list.items[from]?.title ?? from}</Text></T>
            </Box>
            {shows.map((show) => (
              <Box key={show.id} on={!off.has(show.id)} onPress={() => flip([show.id], off.has(show.id))} label={`Add ${show.title}`}>
                <Cover item={show} style={{ width: 34, height: 48 }} radius={6} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{show.title}</T><Muted style={{ fontSize: 12 }}>{about(show)}</Muted></View>
              </Box>
            ))}
          </Panel>
        );
      })}
    </Sheet>
  );
}

/* ---------------- Share a link ---------------- */

export function ShareLink({ onClose }) {
  const t = useTheme();
  const { list, user, session, notify } = useApp();
  const [id, setId] = useState(null);
  const [loading, setLoading] = useState(!!user);
  const [busy, setBusy] = useState(false);
  const [scores, setScores] = useState(false);
  const [showName, setShowName] = useState(false);
  const [error, setError] = useState('');
  const ranked = list.tiers.reduce((n, x) => n + x.items.length, 0);
  useEffect(() => {
    if (!user) return;
    mine().then(({ status, body }) => { if (status === 200) setId(body.shares?.[list.id] ?? null); }).finally(() => setLoading(false));
  }, [user, list.id]);
  const send = async () => {
    setBusy(true); setError('');
    const { status, body } = await publish(list, { scores, showName }).catch(() => ({ status: 0, body: null }));
    setBusy(false);
    if (status === 200) { setId(body.id); notify(id ? 'The shared list is updated' : 'Your link is ready'); } else setError(body?.error ?? 'Could not publish right now. Try again.');
  };
  const remove = async () => {
    setBusy(true);
    const { status } = await unpublish(list.id).catch(() => ({ status: 0 }));
    setBusy(false);
    if (status === 200) { setId(null); notify('The link no longer works'); } else setError('Could not remove it right now. Try again.');
  };
  return (
    <Sheet title="Share a link" onClose={onClose}>
      {!user ? (
        <>
          <T>A link needs your MyAnimeList login, so it stays yours to update or remove.</T>
          <Button kind="primary" title="Log in" onPress={() => { onClose(); session.signIn(); }} />
        </>
      ) : loading ? <Muted>Checking…</Muted> : (
        <>
          <T>Anyone with the link can see <Text style={{ fontWeight: '800' }}>{list.title}</Text>: your tiers, and the titles and covers in them ({ranked} ranked). They do not need an account, and can re-rank it for themselves.</T>
          <Check label="Show my scores" value={scores} onChange={setScores} />
          <Check label={`Show my MyAnimeList name (${user.name})`} value={showName} onChange={setShowName} />
          <Muted>It is a snapshot. Press Update after you change your list. Shows not placed in a tier are not shared.</Muted>
          {id && (
            <Panel style={{ gap: 8 }}>
              <Text selectable style={{ color: t.text }} accessibilityLabel="Your link">{linkFor(id)}</Text>
              <Row>
                <Button icon="copy" title="Share" onPress={() => Share.share({ message: linkFor(id), url: linkFor(id) }).catch(() => {})} />
                <Button icon="external" title="Open" onPress={() => Linking.openURL(linkFor(id))} />
              </Row>
            </Panel>
          )}
          {!!error && <T style={{ color: t.danger }}>{error}</T>}
          <Row>
            {id && <Button kind="danger" title="Stop sharing" disabled={busy} onPress={remove} />}
            <Button kind="primary" icon="link" title={busy ? 'Working…' : id ? 'Update link' : 'Create link'} disabled={busy || !ranked} onPress={send} />
          </Row>
          {!ranked && <Muted>Rank some shows first.</Muted>}
        </>
      )}
    </Sheet>
  );
}
