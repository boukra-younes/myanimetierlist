// Tournament, as the website's (src/components/Tournament.jsx): knockout, double elimination or ranking duels,
// themes, seeding, series grouping, the bracket, the hall of champions and "Turn this into tiers".
import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { getSeriesRecords } from '../../../src/lib/anilist.js';
import { replay } from '../../../src/lib/bracket.js';
import { buildSeries, byItem, collect } from '../../../src/lib/series.js';
import { distribute, nextPair, ranked, targetFor } from '../../../src/lib/tournament.js';
import { seedOrder, tierRank } from '../../../src/lib/games.js';
import { pref } from '../../../src/lib/storage.js';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Check, Muted, Panel, Picker } from './kit';
import { useTheme } from '../theme';

const FORMATS = {
  knockout: ['Knockout', 'Two shows meet, one goes out. Last one standing wins.'],
  double: ['Double elimination', 'Losing once drops you to a second chance bracket. Lose twice and you are out.'],
  duels: ['Ranking duels', 'No eliminations. Shows are compared until the whole order is clear.'],
};
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function load(list) {
  try {
    const saved = JSON.parse(pref.get(`tournament:${list.id}`));
    if (saved?.ids) return { format: 'duels', log: saved.log, entrants: saved.ids.filter((id) => list.items[id]).map((id) => entrant([list.items[id]])) };
    return saved;
  } catch { return null; }
}
function entrant(items) {
  const [first] = [...items].sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.title.length - b.title.length || a.id - b.id);
  return { id: first.id, title: first.title, img: first.img, members: items.map((i) => i.id) };
}
const FORMAT_NAMES = { TV: 'TV', TV_SHORT: 'TV short', MOVIE: 'Movie', ONA: 'ONA', OVA: 'OVA', SPECIAL: 'Special' };
const decadeOf = (item) => (item.year ? `${Math.floor(item.year / 10) * 10}s` : '');
const FILTERS = {
  genre: ['Genre', (i) => i.genres ?? []],
  decade: ['Decade', (i) => [decadeOf(i)]],
  studio: ['Studio', (i) => [i.studio]],
  format: ['Format', (i) => [i.format]],
};
export function champions() {
  try { const all = JSON.parse(pref.get('champions')); return Array.isArray(all) ? all : []; } catch { return []; }
}
const crown = (entry) => pref.set('champions', JSON.stringify([entry, ...champions()].slice(0, 30)));

function T({ children, style, ...rest }) { const t = useTheme(); return <Text style={[{ color: t.text }, style]} {...rest}>{children}</Text>; }
function Heading({ children }) { return <T accessibilityRole="header" style={{ fontSize: 19, fontWeight: '800' }}>{children}</T>; }

function Options({ legend, value, onChange, options }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={legend}>
      <T style={{ fontWeight: '700' }}>{legend}</T>
      {options.map(([v, name, about]) => (
        <Pressable key={String(v)} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ checked: value === v }} accessibilityLabel={name}
          style={{ padding: 10, borderRadius: 12, borderWidth: 2, borderColor: value === v ? t.accent : t.line, gap: 2 }}>
          <T style={{ fontWeight: '700' }}>{name}</T><Muted style={{ fontSize: 13 }}>{about}</Muted>
        </Pressable>
      ))}
    </View>
  );
}

function Hall() {
  const all = champions();
  if (!all.length) return null;
  return (
    <Panel style={{ gap: 8 }}>
      <Heading>Hall of champions</Heading>
      {all.map((c) => (
        <View key={c.at} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Cover item={c} style={{ width: 34, height: 48 }} radius={6} badge={false} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '700' }}>{c.title}</T>
            <Muted style={{ fontSize: 12 }}>{[FORMATS[c.format]?.[0], `${c.size} titles`, c.theme, new Date(c.at).toLocaleDateString()].filter(Boolean).join(' · ')}</Muted>
          </View>
        </View>
      ))}
    </Panel>
  );
}

function Setup({ list, onStart }) {
  const [format, setFormat] = useState(() => (FORMATS[pref.get('cup-format')] ? pref.get('cup-format') : 'knockout'));
  const [grouped, setGrouped] = useState(() => pref.get('cup-series') !== 'no');
  const [scope, setScope] = useState('all');
  const [kind, setKind] = useState(() => (pref.get('cup-kind') === 'movies' ? 'movies' : 'shows'));
  const [max, setMax] = useState('16');
  const [seeding, setSeeding] = useState(() => (pref.get('cup-seeding') === 'tiers' ? 'tiers' : 'random'));
  const [filter, setFilter] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const t = useTheme();
  const locked = new Set(list.tiers.filter((x) => x.locked).flatMap((x) => x.items));
  const inScope = (scope === 'pool' ? list.pool : scope === 'all' ? Object.keys(list.items) : list.tiers.find((x) => x.id === scope)?.items ?? [])
    .filter((id) => !locked.has(id) && list.items[id] && (list.items[id].format === 'MOVIE') === (kind === 'movies'));
  const facets = Object.fromEntries(Object.entries(FILTERS).map(([key, [, values]]) => {
    const count = new Map();
    for (const id of inScope) for (const v of values(list.items[id])) if (v) count.set(v, (count.get(v) ?? 0) + 1);
    return [key, [...count].filter(([, n]) => n >= 2).sort((a, b) => (key === 'decade' ? b[0].localeCompare(a[0]) : b[1] - a[1] || a[0].localeCompare(b[0])))];
  }));
  const ids = inScope.filter((id) => Object.entries(filter).every(([key, v]) => !v || FILTERS[key][1](list.items[id]).includes(v)));
  const theme = Object.entries(filter).filter(([, v]) => v).map(([key, v]) => (key === 'format' ? FORMAT_NAMES[v] ?? v : v)).join(', ');

  async function start() {
    let groups = byItem(ids, list.same);
    if (grouped) {
      setError('');
      try {
        const records = await getSeriesRecords(ids, (done, total) => setBusy(`Gathering series ${done} of ${total}…`));
        groups = collect(ids, buildSeries(records, ids, list.same), (id) => list.items[id], list.same);
      } catch { setBusy(''); return setError('Could not gather the series right now. Try again, or treat every show separately.'); }
      setBusy('');
    }
    if (groups.length < 2) return setError('These shows all belong to one series. Treat every show separately to compare them.');
    pref.set('cup-format', format); pref.set('cup-series', grouped ? 'yes' : 'no'); pref.set('cup-kind', kind); pref.set('cup-seeding', seeding);
    const size = Number(max);
    let picked = shuffle(groups).slice(0, Math.max(2, size || groups.length));
    if (seeding === 'tiers' && format !== 'duels') {
      const rank = tierRank(list);
      const strength = (g) => [Math.min(...g.map(rank)), -Math.max(...g.map((id) => list.items[id].score || 0))];
      const keyed = picked.map((g) => [strength(g), g]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1]);
      picked = seedOrder(keyed.map(([, g]) => g));
    }
    onStart({ format, log: [], startedAt: Date.now(), theme: [kind === 'movies' ? 'Movies' : '', theme].filter(Boolean).join(', '), seeding, entrants: picked.map((g) => entrant(g.map((id) => list.items[id]))) });
  }

  return (
    <View style={{ gap: 12 }}>
      <Panel style={{ gap: 12 }}>
        <Heading>New tournament</Heading>
        <Options legend="Format" value={format} onChange={setFormat} options={Object.entries(FORMATS).map(([k, [n, a]]) => [k, n, a])} />
        <Options legend="What competes" value={kind} onChange={(v) => { setKind(v); setFilter({}); }}
          options={[['shows', 'Shows', 'TV series, OVAs, ONAs and specials. Movies sit out.'], ['movies', 'Movies', 'Only movies compete, in their own knockout.']]} />
        <Options legend="Sequels and prequels" value={grouped} onChange={setGrouped}
          options={[[true, 'One title per series', 'All the seasons of a story compete as one.'], [false, 'Every show on its own', 'Each season competes separately.']]} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Picker label="Who plays" value={scope} any={null} onChange={setScope}
            options={[['all', 'Everything'], ['pool', 'Unranked only'], ...list.tiers.filter((x) => !x.locked).map((x) => [x.id, `Tier ${x.name}`])]} />
          <Picker label="Size" value={max} any={null} onChange={setMax} options={[...[4, 8, 16, 32, 64, 128].map((n) => [String(n), `${n} titles`]), ['0', 'Everyone']]} />
          {format !== 'duels' && <Picker label="Seeding" value={seeding} any={null} onChange={setSeeding} options={[['random', 'Random draw'], ['tiers', 'By your tiers']]} />}
        </View>
        <T style={{ fontWeight: '700' }}>Theme (optional)</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {Object.entries(FILTERS).map(([key, [name]]) => (
            <Picker key={key} label={name} value={filter[key] ?? ''} onChange={(v) => setFilter((f) => ({ ...f, [key]: v }))}
              options={facets[key].map(([v, n]) => [v, `${key === 'format' ? FORMAT_NAMES[v] ?? v : v} (${n})`])} />
          ))}
          {!!theme && <Button small kind="outline" title="Clear theme" onPress={() => setFilter({})} />}
        </View>
        <Muted>{ids.length} {ids.length === 1 ? 'show matches' : 'shows match'}.</Muted>
        {ids.length < 2 && <Muted>This needs at least 2 shows outside locked tiers.</Muted>}
        {!!error && <T style={{ color: t.danger }}>{error}</T>}
        <Button kind="primary" title={busy || 'Start'} disabled={ids.length < 2 || !!busy} onPress={start} />
      </Panel>
      <Hall />
    </View>
  );
}

function Duel({ pair, byId, onPick }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {pair.map((id) => {
        const e = byId.get(id);
        return (
          <Pressable key={id} onPress={() => onPick(id === pair[1])} accessibilityRole="button" accessibilityLabel={`Pick ${e.title}`}
            style={({ pressed }) => ({ flex: 1, gap: 6, padding: 8, borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, opacity: pressed ? 0.7 : 1 })}>
            <Cover item={e} style={{ width: '100%', aspectRatio: 225 / 320 }} radius={12} />
            <T style={{ fontWeight: '800', textAlign: 'center' }} numberOfLines={3}>{e.title}</T>
            {e.members.length > 1 && <Muted style={{ fontSize: 12, textAlign: 'center' }}>{e.members.length} in this series</Muted>}
          </Pressable>
        );
      })}
    </View>
  );
}

function Bracket({ rounds, byId }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Panel style={{ gap: 8 }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T style={{ fontWeight: '800' }}>Bracket</T><Icon name={open ? 'up' : 'down'} size={16} color={t.text} />
      </Pressable>
      {open && rounds.filter((r) => r.matches.length).map((r, i) => (
        <View key={i} style={{ gap: 4 }}>
          <T style={{ fontWeight: '700' }}>{r.name}</T>
          {r.matches.map((m) => (
            <View key={`${m.a}-${m.b}`} style={{ borderLeftWidth: 2, borderColor: t.line, paddingLeft: 8 }}>
              {[m.a, m.b].map((id) => <Text key={id} style={{ color: m.winner ? (m.winner === id ? t.text : t.muted) : t.text, fontWeight: m.winner === id ? '700' : '400', textDecorationLine: m.winner && m.winner !== id ? 'line-through' : 'none' }}>{byId.get(id).title}</Text>)}
            </View>
          ))}
        </View>
      ))}
    </Panel>
  );
}

function Review({ list, order, byId, onApply }) {
  const open = list.tiers.filter((x) => !x.locked);
  const [shape, setShape] = useState('pyramid');
  const [chosen, setChosen] = useState(() => new Set(open.map((x) => x.id)));
  const tierIds = open.filter((x) => chosen.has(x.id)).map((x) => x.id);
  const plan = tierIds.length ? distribute(order.map((o) => o.id), tierIds, shape) : {};
  const low = new Set(order.filter((o) => o.low).map((o) => o.id));
  const members = (id) => byId.get(id).members.filter((m) => list.items[m]);
  return (
    <Panel style={{ gap: 10 }}>
      <Heading>Review before applying</Heading>
      {low.size > 0 && <Muted>{low.size} show(s) were compared fewer than 3 times (marked “low confidence”). Keep choosing for a better result.</Muted>}
      <Picker label="Spread" value={shape} any={null} onChange={setShape} options={[['pyramid', 'Pyramid (few at the top)'], ['even', 'Evenly']]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {open.map((x) => <Check key={x.id} label={x.name} value={chosen.has(x.id)} onChange={() => setChosen((c) => { const next = new Set(c); if (!next.delete(x.id)) next.add(x.id); return next; })} />)}
      </View>
      {tierIds.map((id) => (
        <View key={id} style={{ gap: 2 }}>
          <T style={{ fontWeight: '800' }}>{list.tiers.find((x) => x.id === id).name}</T>
          {plan[id].map((showId) => (
            <T key={showId}>{byId.get(showId).title}{members(showId).length > 1 ? `  ·  ${members(showId).length} in this series` : ''}{low.has(showId) ? '  ·  low confidence' : ''}</T>
          ))}
        </View>
      ))}
      <Button kind="primary" title="Apply to my board" disabled={!tierIds.length} onPress={() => onApply(Object.fromEntries(tierIds.map((x) => [x, plan[x].flatMap(members)])))} />
      <Muted>Applying is one step you can undo. Locked tiers are not touched.</Muted>
    </Panel>
  );
}

function Champion({ order, byId, onReview, onAgain }) {
  const t = useTheme();
  const winner = byId.get(order[0]);
  return (
    <Panel style={{ gap: 10, alignItems: 'center' }}>
      <Cover item={winner} style={{ width: 160, height: 228 }} radius={14} />
      <Text style={{ color: t.accent, fontWeight: '800' }}>Champion</Text>
      <T style={{ fontSize: 22, fontWeight: '800', textAlign: 'center' }}>{winner.title}</T>
      {order.slice(1, 4).map((id, i) => <Muted key={id}>{i + 2}. {byId.get(id).title}</Muted>)}
      <Button kind="primary" title="Turn this into tiers" onPress={onReview} />
      <Button title="New tournament" onPress={onAgain} />
    </Panel>
  );
}

export default function Tournament({ list, act, notify }) {
  const t = useTheme();
  const [game, setGame] = useState(() => load(list));
  const [view, setView] = useState(game ? 'stopped' : 'setup');
  const save = (next) => { setGame(next); pref.set(`tournament:${list.id}`, JSON.stringify(next)); };

  const byId = new Map(game?.entrants.map((e) => [e.id, e]) ?? []);
  const ids = [...byId.keys()];
  const duels = game?.format === 'duels';
  const cup = game && !duels ? replay(game.format, ids, game.log) : null;
  const done = duels ? game.log.filter((c) => c.r !== 'skip').length : cup?.played ?? 0;
  const target = duels ? targetFor(ids.length) : cup?.total ?? 0;
  const pair = view !== 'duel' ? null : duels ? (done < target ? nextPair(ids, game.log) : null) : cup.match && [cup.match.a, cup.match.b];
  const choose = (r) => {
    if (!pair) return;
    if (duels) save({ ...game, log: [...game.log, { a: pair[0], b: pair[1], r }] });
    else if (r === 'a' || r === 'b') save({ ...game, log: [...game.log, pair[r === 'a' ? 0 : 1]] });
  };
  const undo = () => game.log.length && save({ ...game, log: game.log.slice(0, -1) });
  const record = (winnerId) => {
    if (game.crowned || !game.startedAt) return;
    const w = byId.get(winnerId);
    crown({ id: w.id, title: w.title, img: w.img, format: game.format, size: ids.length, theme: game.theme || '', at: Date.now() });
    save({ ...game, crowned: true });
  };
  useEffect(() => { if (cup?.champion) record(cup.champion); }, [cup?.champion]); // eslint-disable-line react-hooks/exhaustive-deps

  if (view === 'setup' || !game) return <Setup list={list} onStart={(next) => { save(next); setView('duel'); }} />;

  const order = duels ? ranked(ids, game.log).map((o) => ({ id: o.id, low: o.compared < 3 })) : cup.order.map((id) => ({ id }));
  const champion = !duels && cup.champion;
  const skipped = duels ? game.log.length - done : 0;
  const discard = () => Alert.alert('Discard tournament?', 'Your choices are lost. Your board is not changed.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: () => { save(null); setView('setup'); } },
  ]);
  return (
    <View style={{ gap: 12 }}>
      <T>
        <Text style={{ fontWeight: '800' }}>{FORMATS[game.format][0]}</Text>
        {game.theme ? ` · ${game.theme}` : ''}
        {game.seeding === 'tiers' ? ' · seeded by tiers' : ''}
        {duels ? ` · ${done} of about ${target} choices` : champion ? ' · Finished' : ` · ${cup.match.round}, match ${cup.match.number} of ${cup.match.of}`}
        {skipped > 0 ? ` · ${skipped} skipped` : ''}
      </T>
      <View accessibilityLabel="Tournament progress" style={{ height: 6, borderRadius: 3, backgroundColor: t.raised }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: t.accent, width: `${(Math.min(done, target) / (target || 1)) * 100}%` }} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {view === 'stopped' && !champion && <Button small kind="primary" title="Resume" onPress={() => setView('duel')} />}
        {view === 'duel' && !champion && <Button small title="Stop" onPress={() => setView('stopped')} />}
        <Button small icon="undo" title="Undo last choice" disabled={!game.log.length} onPress={undo} />
        {duels && view !== 'review' && <Button small title="Review results" disabled={!done} onPress={() => setView('review')} />}
        {view === 'review' && !champion && <Button small title="Keep choosing" onPress={() => setView('duel')} />}
        <Button small kind="danger" title="Discard tournament" onPress={discard} />
      </View>
      {view === 'stopped' && !champion && <Muted>Saved on this device.</Muted>}
      {view === 'duel' && duels && !pair && <Panel style={{ gap: 8 }}><T>That’s enough choices.</T><Button kind="primary" title="Review results" onPress={() => setView('review')} /></Panel>}
      {champion && view !== 'review' && <Champion order={cup.order} byId={byId} onReview={() => setView('review')} onAgain={() => { save(null); setView('setup'); }} />}
      {pair && (
        <>
          <Duel pair={pair} byId={byId} onPick={(second) => choose(second ? 'b' : 'a')} />
          {duels && <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}><Button title="Tie" onPress={() => choose('tie')} /><Button title="Skip" onPress={() => choose('skip')} /></View>}
          {!duels && <Muted style={{ textAlign: 'center' }}>Tap the one you prefer. The other one is eliminated.</Muted>}
        </>
      )}
      {cup && <Bracket rounds={cup.rounds} byId={byId} />}
      {view === 'review' && (
        <Review list={list} order={order} byId={byId} onApply={(placements) => { if (duels) record(order[0].id); act({ type: 'applyRanking', placements }); notify('Ranking applied. Undo on the Tier list reverses it.'); setView('stopped'); }} />
      )}
    </View>
  );
}
