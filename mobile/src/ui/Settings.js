// Settings, as the website's (src/components/Settings.jsx, BoardTools.jsx, Importer.jsx, Alternatives.jsx):
// account, episode alerts, what loads from MyAnimeList, importing, display, arranging, tier templates,
// a random pick, recent activity and alternative versions.
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DENSITIES, LIMITS, STATUSES, STATUS_LABELS } from '../../../shared/schema.js';
import { DEFAULT_STATUSES, isSynced } from '../../../src/lib/malSync.js';
import { EXAMPLE, fetchMalList, parseMalXml } from '../../../src/lib/mal.js';
import { getSeriesRecords } from '../../../src/lib/anilist.js';
import { twinsOf } from '../../../src/lib/same.js';
import { locationOf } from '../../../src/lib/tierState.js';
import { pref } from '../../../src/lib/storage.js';
import { alertsAvailable, scheduleEpisodeAlerts } from '../lib/alerts';
import { pickMalExport } from '../lib/files';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Check, H1, H2, Muted, Panel, Picker } from './kit';
import { Segmented } from './charts';
import { Logins } from './Profile';
import { words } from './Details';
import { BACKDROPS } from './TierBoard';
import { useTheme } from '../theme';
import { useApp } from '../state/app';

const BACKGROUNDS = { '': 'Theme default', midnight: 'Midnight', forest: 'Forest', dusk: 'Dusk', paper: 'Paper' };
const CUSTOM = ['#20233a', '#3a1f2e', '#1f3a2c', '#2e2a1f', '#1f2e3a', '#3a3a3a'];
const GROUPS = [['Completed', ['completed']], ['Watching', ['watching']], ['On-Hold / Dropped', ['on_hold', 'dropped']]];

function T({ children, style, ...rest }) { const t = useTheme(); return <Text style={[{ color: t.text }, style]} {...rest}>{children}</Text>; }
function Section({ title, children }) { return <Panel style={{ gap: 10 }}><H2>{title}</H2>{children}</Panel>; }
function Row({ children }) { return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>{children}</View>; }
const confirm = (title, message, action, onConfirm) => Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: onConfirm }]);

function AlertsSetting() {
  const { alerts, setAlerts, notify } = useApp();
  const [can, setCan] = useState(null);
  useEffect(() => { alertsAvailable().then(setCan); }, []);
  const turn = async (want) => {
    if (want) {
      const result = await scheduleEpisodeAlerts([], { ask: true }).catch(() => 'unavailable');
      if (result !== 'ok') return notify(result === 'denied' ? 'Notifications are off for this app. Turn them on in your phone’s settings first.' : 'Alerts are not available here', true);
    } else await scheduleEpisodeAlerts([]).catch(() => {});
    setAlerts(want);
  };
  if (can === null) return null;
  if (!can) return <Muted>Alerts are sent by the phone app. Here, new episodes show on the Currently watching shelf.</Muted>;
  return (
    <>
      <Check label="Tell me when a new episode of a show I am watching comes out" value={alerts} onChange={turn} />
      <Muted>Planned two weeks ahead and refreshed each time you open the app. Only shows with the status Watching count.</Muted>
    </>
  );
}

export function Importer({ open = false }) {
  const t = useTheme();
  const { user, importItems, notify } = useApp();
  const [shown, setShown] = useState(open);
  const [username, setUsername] = useState(pref.get('username') ?? '');
  const [chosen, setChosen] = useState(['Completed']);
  const [progress, setProgress] = useState('');
  const statuses = GROUPS.filter(([g]) => chosen.includes(g)).flatMap(([, s]) => s);
  async function run(load) {
    setProgress('Loading…');
    try {
      if (!statuses.length) throw new Error('Tick at least one status');
      const loaded = await load();
      if (!loaded) return setProgress('');
      const items = loaded.filter((i) => statuses.includes(i.status));
      if (!items.length) throw new Error('Nothing matches the chosen statuses');
      importItems(items);
    } catch (error) { notify(error.message, true); }
    setProgress('');
  }
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => setShown((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: shown }} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
        <T style={{ fontWeight: '700' }}>{user ? 'Import from a file' : 'Import anime'}</T><Icon name={shown ? 'up' : 'down'} size={16} color={t.text} />
      </Pressable>
      {shown && <>
        {!user && (
          <Row>
            <TextInput value={username} onChangeText={(v) => setUsername(v.trim())} placeholder="MyAnimeList username" placeholderTextColor={t.muted} accessibilityLabel="MyAnimeList username" autoCapitalize="none" autoCorrect={false}
              style={{ flex: 1, minWidth: 160, color: t.text, backgroundColor: t.raised, borderRadius: 12, paddingHorizontal: 12, height: 42 }} />
            <Button kind="primary" title="Load list" disabled={!!progress} onPress={() => {
              if (!/^[A-Za-z0-9_-]{2,16}$/.test(username)) return notify('A username is 2–16 letters, digits, - or _', true);
              pref.set('username', username);
              run(() => fetchMalList(username, setProgress));
            }} />
          </Row>
        )}
        <T>Statuses to import</T>
        <Row>{GROUPS.map(([g]) => <Check key={g} label={g} value={chosen.includes(g)} onChange={() => setChosen((c) => (c.includes(g) ? c.filter((x) => x !== g) : [...c, g]))} />)}</Row>
        <Row>
          <Button title="Choose MAL export file" disabled={!!progress} onPress={() => run(async () => {
            const text = await pickMalExport();
            if (text === null) return null;
            const r = parseMalXml(text);
            if (r.username) pref.set('username', r.username);
            return r.items;
          })} />
          <Button title="Try an example list" onPress={() => importItems(EXAMPLE)} />
        </Row>
        {!!progress && <Muted>{progress}</Muted>}
      </>}
    </View>
  );
}

function Templates() {
  const t = useTheme();
  const { ws, list, dispatch, act } = useApp();
  const [name, setName] = useState('');
  const all = Object.values(ws.templates);
  return (
    <Section title="Tier templates">
      <Row>
        <TextInput value={name} onChangeText={setName} maxLength={LIMITS.tierName} placeholder="Template name" placeholderTextColor={t.muted} accessibilityLabel="Template name"
          style={{ flex: 1, minWidth: 140, color: t.text, backgroundColor: t.raised, borderRadius: 12, paddingHorizontal: 12, height: 42 }} />
        <Button title="Save current tiers" disabled={!name.trim() || all.length >= LIMITS.templates} onPress={() => { dispatch({ type: 'saveTemplate', listId: list.id, name }); setName(''); }} />
      </Row>
      {all.map((x) => (
        <View key={x.id} style={{ gap: 6, paddingVertical: 4 }}>
          <T>{x.name} <Text style={{ color: t.muted }}>({x.tiers.map((y) => y.name).join(', ')})</Text></T>
          <Row>
            <Button small title="Replace" onPress={() => act({ type: 'applyTemplate', tiers: x.tiers, mode: 'replace' })} />
            <Button small title="Append" onPress={() => act({ type: 'applyTemplate', tiers: x.tiers, mode: 'append' })} />
            <Button small kind="danger" title="Delete" onPress={() => confirm(`Delete template “${x.name}”?`, 'Your lists are not changed. This cannot be undone.', 'Delete template', () => dispatch({ type: 'deleteTemplate', listId: list.id, id: x.id }))} />
          </Row>
        </View>
      ))}
      <Muted>Replace keeps shows in tiers with the same name; others go to Unranked. Locked tiers stay. Undo reverses it.</Muted>
    </Section>
  );
}

function RandomPick({ onOpen }) {
  const { list } = useApp();
  const [scope, setScope] = useState('pool');
  const [picked, setPicked] = useState(null);
  const ids = scope === 'pool' ? list.pool : Object.keys(list.items);
  const roll = () => {
    const others = ids.length > 1 ? ids.filter((id) => id !== picked) : ids;
    setPicked(others[Math.floor(Math.random() * others.length)] ?? null);
  };
  const item = list.items[picked];
  return (
    <Section title="Random anime">
      <Row>
        <Picker label="Pick from" value={scope} any={null} onChange={(v) => { setScope(v); setPicked(null); }} options={[['pool', 'From Unranked'], ['all', 'From the whole list']]} />
        <Button title={item ? 'Pick another' : 'Pick one'} disabled={!ids.length} onPress={roll} />
      </Row>
      {item && (
        <Row>
          <Cover item={item} style={{ width: 40, height: 56 }} radius={6} />
          <T style={{ flex: 1 }}>{item.title}</T>
          <Button small title="Open it" onPress={() => onOpen(item.id)} />
        </Row>
      )}
    </Section>
  );
}

function Recent({ onOpen }) {
  const t = useTheme();
  const { list } = useApp();
  const latest = (key) => Object.values(list.items).filter((i) => i[key]).sort((a, b) => b[key] - a[key]).slice(0, 6);
  return (
    <Section title="Recent activity">
      {[['Recently added', 'addedAt'], ['Recently ranked', 'rankedAt']].map(([label, key]) => (
        <View key={key} style={{ gap: 4 }}>
          <T style={{ fontWeight: '700' }}>{label}</T>
          {latest(key).map((i) => (
            <Pressable key={i.id} onPress={() => onOpen(i.id)} accessibilityRole="link">
              <Text style={{ color: t.accent }}>{i.title} <Text style={{ color: t.muted }}>{new Date(i[key]).toLocaleDateString()}</Text></Text>
            </Pressable>
          ))}
          {!latest(key).length && <Muted>Nothing yet.</Muted>}
        </View>
      ))}
    </Section>
  );
}

/* ---------------- Alternative versions ---------------- */

const aboutShow = (s) => [words(s.format), s.year, s.episodes > 0 && `${s.episodes} ep`].filter(Boolean).join(' · ');
function candidates(records, list) {
  const pairs = new Map();
  for (const [id, r] of records) {
    if (!list.items[id]) continue;
    for (const [type, other] of r.e) {
      if (type !== 'ALTERNATIVE' || !list.items[other] || other === id) continue;
      const pair = Number(id) < Number(other) ? [id, other] : [other, id];
      pairs.set(pair.join('-'), pair);
    }
  }
  return [...pairs.values()];
}

/** Count two versions as one item, or separate them, as the website's SameToggle. */
export function SameToggle({ list, a, b, act }) {
  if (twinsOf(list, a).includes(b)) return <Button small title="Separate them" onPress={() => act({ type: 'unlink', id: b })} />;
  const taken = [a, b].find((id) => twinsOf(list, id).length > 1);
  if (taken) return <Button small disabled title={`${list.items[taken].title} already counts as one with another show`} />;
  const where = [a, b].map((id) => locationOf(list, id));
  const tier = (id) => list.tiers.find((x) => x.id === id);
  if (where.some((w) => tier(w)?.locked)) return <Button small disabled title="Count as one item (unlock its tier first)" />;
  if (where[0] !== 'pool' && where[1] !== 'pool' && where[0] !== where[1]) {
    return <Row>{[a, b].map((keep, i) => <Button small key={keep} title={`Count as one in ${tier(where[i]).name}`} onPress={() => act({ type: 'link', ids: [a, b], keep })} />)}</Row>;
  }
  return <Button small title="Count as one item" onPress={() => act({ type: 'link', ids: [a, b] })} />;
}

function Alternatives({ onClose }) {
  const t = useTheme();
  const { list, act } = useApp();
  const [state, setState] = useState({ status: 'loading', note: '' });
  useEffect(() => {
    let live = true;
    getSeriesRecords(Object.keys(list.items), (done, total) => live && setState({ status: 'loading', note: `Looking through your list: ${done} of ${total}…` }))
      .then((records) => live && setState({ status: 'ok', records }), () => live && setState({ status: 'error' }));
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pairs = state.records ? candidates(state.records, list) : [];
  const Side = ({ item }) => (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Cover item={item} style={{ width: 36, height: 50 }} radius={6} />
      <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{item.title}</T><Muted style={{ fontSize: 12 }}>{aboutShow(item)}</Muted></View>
    </View>
  );
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
          <Row><View style={{ flex: 1 }}><H1>Alternative versions</H1></View><Button title="Close" onPress={onClose} /></Row>
          <T>AniList lists some shows as an alternative version of another: a remake, a retelling or a different cut of the same story. If that is one show to you, count them as one item: they share a tier and stay side by side.</T>
          <Muted>AniList also uses the label for separate adaptations, so nothing is joined unless you choose it.</Muted>
          {state.status === 'loading' && <Muted>{state.note || 'Looking through your list…'}</Muted>}
          {state.status === 'error' && <T style={{ color: t.danger }}>Could not reach AniList right now. Try again in a moment.</T>}
          {state.status === 'ok' && !pairs.length && <Muted>No alternative versions found among the shows on your list.</Muted>}
          {pairs.map(([a, b]) => {
            const linked = twinsOf(list, a).includes(b);
            return (
              <Panel key={`${a}-${b}`} style={{ gap: 8, borderColor: linked ? t.accent : t.line }}>
                <Side item={list.items[a]} />
                <Icon name="link" size={16} color={t.muted} />
                <Side item={list.items[b]} />
                {linked && <Text style={{ color: t.accent, fontWeight: '700' }}>Counts as one</Text>}
                <SameToggle list={list} a={a} b={b} act={act} />
              </Panel>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export default function Settings({ visible, onClose }) {
  const t = useTheme();
  const { ws, list, user, session, dispatch, act, notify, loadMal, mal, openDetails } = useApp();
  const [alternatives, setAlternatives] = useState(false);
  const { settings } = list;
  const bg = settings.background ?? '';
  const statuses = settings.statuses ?? DEFAULT_STATUSES;
  const total = Object.keys(list.items).length;
  const removed = list.excluded?.length ?? 0;
  const setting = (patch) => dispatch({ type: 'settings', listId: list.id, patch });
  const open = (id) => { onClose(); openDetails(id); };
  const canReload = user || pref.get('username');
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Row><View style={{ flex: 1 }}><H1>Settings</H1></View><Button title="Close" onPress={onClose} /></Row>
          <Section title="Account">
            <Row>
              <T style={{ flex: 1 }}>{user ? `Logged in as ${user.name}` : 'Not logged in'}</T>
              {user
                ? <Button title="Log out" onPress={() => confirm('Log out?', 'Your tier list stays on your account.', 'Log out', () => { onClose(); session.logout(); })} />
                : <Button kind="primary" title="Log in" onPress={() => { onClose(); session.signIn(); }} />}
            </Row>
            {user && <Logins user={user} session={session} notify={notify} />}
          </Section>
          <Section title="Episode alerts"><AlertsSetting /></Section>
          <Section title={user && !user.mal && user.ani ? 'Your list' : 'MyAnimeList'}>
            <Check label={`Load my anime into “${list.title}” when the app opens`} value={isSynced(ws, list)} onChange={(v) => setting({ sync: v })} />
            <T>Statuses to load</T>
            <Row>
              {STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => (
                <Check key={s} label={STATUS_LABELS[s]} value={statuses.includes(s)} onChange={(v) => setting({ statuses: v ? [...statuses, s] : statuses.filter((x) => x !== s) })} />
              ))}
            </Row>
            <Row>
              {canReload && <Button title={mal.busy || 'Load now'} disabled={!!mal.busy} onPress={loadMal} />}
              {removed > 0 && <Button title={`Bring back ${removed} removed`} onPress={() => dispatch({ type: 'restoreRemoved', listId: list.id })} />}
            </Row>
            {!!mal.syncing && <Muted>{mal.syncing}</Muted>}
            {!!mal.error && <T style={{ color: t.danger }}>{mal.error}</T>}
            <Muted>Ranked shows never move. Shows you remove stay removed. Plan to Watch goes to “Saved for later”, never onto a board.</Muted>
            <Importer />
          </Section>
          <Section title="Display">
            <Row>
              <Check label="Show titles" value={!!settings.titles} onChange={(v) => setting({ titles: v })} />
              <Check label="Show my MAL score" value={settings.scores !== false} onChange={(v) => setting({ scores: v })} />
            </Row>
            <Segmented label="Card size" value={settings.density} onChange={(d) => setting({ density: d })} options={DENSITIES.map((d) => [d, d[0].toUpperCase() + d.slice(1)])} />
            <T style={{ fontWeight: '700' }}>Board background</T>
            <Row>
              {Object.entries(BACKGROUNDS).map(([value, label]) => (
                <Pressable key={value} onPress={() => setting({ background: value })} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: bg === value }}
                  style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 2, borderColor: bg === value ? t.accent : t.line, backgroundColor: BACKDROPS[value]?.[0] ?? t.raised }}>
                  <Text style={{ color: value === 'paper' ? '#1d1b16' : value ? '#fff' : t.text, fontWeight: '600' }}>{label}</Text>
                </Pressable>
              ))}
            </Row>
            <T>Custom</T>
            <Row>
              {CUSTOM.map((c) => (
                <Pressable key={c} onPress={() => setting({ background: c })} accessibilityRole="button" accessibilityLabel={`Colour ${c}`} accessibilityState={{ selected: bg === c }}
                  style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: 3, borderColor: bg === c ? t.accent : t.line }} />
              ))}
            </Row>
          </Section>
          <Section title="Arrange">
            <Row>
              <Button title="Auto-fill from my scores" disabled={!total} onPress={() => { act({ type: 'autoFill' }); onClose(); }} />
              <Button title="Unrank all" disabled={!total} onPress={() => { act({ type: 'unrankAll' }); onClose(); }} />
              <Button kind="danger" title="Clear list" disabled={!total} onPress={() => confirm('Clear list?', 'Removes every anime that is not in a locked tier. You can undo this.', 'Clear list', () => act({ type: 'clear' }))} />
              <Button icon="link" title="Alternative versions" disabled={!total} onPress={() => setAlternatives(true)} />
            </Row>
            <Muted>Each of these can be undone. Alternative versions are remakes of the same show that you can count as one item.</Muted>
          </Section>
          <Templates />
          <RandomPick key={list.id} onOpen={open} />
          <Recent onOpen={open} />
        </ScrollView>
        {alternatives && <Alternatives onClose={() => setAlternatives(false)} />}
      </SafeAreaView>
    </Modal>
  );
}
