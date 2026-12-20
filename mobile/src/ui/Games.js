// The website's mini games (src/components/Games.jsx): Daily pick, Blind ranking, Higher or lower,
// You vs the crowd, Guess the anime and Episode duel. Bests are kept like the website's.
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { getDetails, getEpisodeRatings, getMalFacts } from '../../../src/lib/anilist.js';
import { bySeason, seenTest } from '../../../src/lib/episodes.js';
import { advanceStreak, agreement, choicesFor, compare, currentStreak, dailyPick, maskSynopsis, shuffle, tierRank, watched } from '../../../src/lib/games.js';
import { pref } from '../../../src/lib/storage.js';
import Cover from './Cover';
import Icon from './Icon';
import { Button, Muted, Panel, Picker } from './kit';
import { Segmented } from './charts';
import { useTheme } from '../theme';

const tierOf = (list, id) => list.tiers.find((t) => t.items.includes(id));
const best = (key) => Number(pref.get(key)) || 0;
const keepBest = (key, value) => { if (value > best(key)) pref.set(key, String(value)); };
const malMean = async (item) => {
  const facts = await getMalFacts(item.id).catch(() => null);
  return Number.isFinite(facts?.mean) ? facts.mean : null;
};

function Txt({ children, style, ...rest }) { const t = useTheme(); return <Text style={[{ color: t.text }, style]} {...rest}>{children}</Text>; }
function Strong({ children, style }) { return <Txt style={[{ fontWeight: '800', fontSize: 16 }, style]}>{children}</Txt>; }
function Status({ children }) { return <Txt accessibilityRole="text" style={{ textAlign: 'center', fontWeight: '600' }}>{children}</Txt>; }

function Score({ items }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 16, justifyContent: 'center' }}>
      {items.filter(Boolean).map(([k, v]) => <Text key={k} style={{ color: t.muted }}><Text style={{ color: t.text, fontWeight: '800', fontSize: 17 }}>{v}</Text> {k}</Text>)}
    </View>
  );
}

function Poster({ item, children, big, mark }) {
  const t = useTheme();
  const w = big ? 180 : 140;
  return (
    <View style={{ alignItems: 'center', gap: 6, flex: big ? undefined : 1 }}>
      <Cover item={item} style={[{ width: w, height: w * 1.42 }, mark && { borderWidth: 3, borderColor: mark === 'good' ? t.ok : t.danger }]} radius={12} />
      <View style={{ alignItems: 'center', gap: 2 }}>{children}</View>
    </View>
  );
}

function Empty({ children }) { return <Panel><Muted>{children}</Muted></Panel>; }
function Intro({ children }) { return <Panel style={{ gap: 10 }}>{children}</Panel>; }
function Result({ title, children }) { return <Panel style={{ gap: 10, alignItems: 'center' }}><Strong style={{ fontSize: 20 }}>{title}</Strong>{children}</Panel>; }
const Loading = ({ children }) => <Muted>{children}</Muted>;

/* ---------------- Blind ranking ---------------- */

export function Blind({ list }) {
  const t = useTheme();
  const [size, setSize] = useState('10');
  const [run, setRun] = useState(null);
  const pool = watched(list);
  const start = () => setRun({ order: shuffle(pool.map((i) => i.id)).slice(0, Number(size)), slots: Array(Math.min(Number(size), pool.length)).fill(null) });
  if (pool.length < 5) return <Empty>Blind ranking needs at least 5 watched shows.</Empty>;
  if (!run) {
    return (
      <Intro>
        <Txt>Shows from your list appear one at a time. Give each a place the moment you see it: you cannot move it later.</Txt>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Picker label="Shows" value={size} any={null} options={[['5', '5'], ['10', '10'], ['15', '15']]} onChange={setSize} />
          <Button kind="primary" title="Start" onPress={start} />
        </View>
        {best('blind-best') > 0 && <Muted>Best match with your tiers: {best('blind-best')}%</Muted>}
      </Intro>
    );
  }
  const placed = run.slots.filter(Boolean).length;
  const current = run.order[placed];
  const done = placed === run.slots.length;
  const score = done ? agreement(run.slots, tierRank(list)) : null;
  if (done && score !== null) keepBest('blind-best', score);
  return (
    <View style={{ gap: 12 }}>
      {!done && (
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Poster item={list.items[current]} big><Strong>{list.items[current].title}</Strong><Muted>Show {placed + 1} of {run.slots.length}</Muted></Poster>
          <Muted>Pick its place. Number 1 is your favourite.</Muted>
        </View>
      )}
      {done && (
        <Result title={score === null ? 'All placed' : `${score}% match with your tiers`}>
          <Muted>{score === null ? 'These shows all share a tier, so there is nothing to compare.' : 'Of the pairs in different tiers, this share got the same order here.'}</Muted>
          <Button kind="primary" title="Play again" onPress={start} />
        </Result>
      )}
      {run.slots.map((id, i) => (
        <Pressable key={i} disabled={!!id || done} accessibilityRole="button" accessibilityLabel={id ? `${i + 1}: ${list.items[id].title}` : `Place at ${i + 1}`}
          onPress={() => setRun((r) => ({ ...r, slots: r.slots.map((s, j) => (j === i ? current : s)) }))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: id ? t.surface : 'transparent', minHeight: 48 }}>
          <Strong style={{ width: 26, textAlign: 'center' }}>{i + 1}</Strong>
          {id ? <>
            <Cover item={list.items[id]} style={{ width: 30, height: 42 }} radius={5} badge={false} />
            <Txt style={{ flex: 1 }} numberOfLines={1}>{list.items[id].title}</Txt>
            {done && <Muted style={{ fontSize: 12 }}>{tierOf(list, id)?.name ?? 'Unranked'}</Muted>}
          </> : <Muted>Empty</Muted>}
        </Pressable>
      ))}
    </View>
  );
}

/* ---------------- Higher or lower ---------------- */

export function HigherLower({ list }) {
  const pool = useRef([]);
  const [left, setLeft] = useState(null);
  const [right, setRight] = useState(null);
  const [state, setState] = useState('idle');
  const [streak, setStreak] = useState(0);
  const next = useRef(null);

  async function draw(not) {
    while (pool.current.length) {
      const item = pool.current.pop();
      if (item.id === not) continue;
      const mean = await malMean(item);
      if (mean !== null) return { item, mean };
    }
    return null;
  }
  async function start() {
    setState('loading'); setStreak(0);
    pool.current = shuffle(Object.values(list.items));
    const a = await draw();
    const b = a && await draw(a.item.id);
    if (!b) return setState('none');
    setLeft(a); setRight(b); setState('guess');
    next.current = draw(b.item.id);
  }
  async function guess(g) {
    const verdict = compare(left.mean, right.mean, 0.005);
    const ok = verdict === 'same' || verdict === g;
    setState(ok ? 'right' : 'wrong');
    if (!ok) { keepBest('hl-best', streak); return; }
    const s = streak + 1;
    setStreak(s); keepBest('hl-best', s);
    const upcoming = await next.current;
    setTimeout(() => {
      if (!upcoming) return setState('over');
      setLeft(right); setRight(upcoming); setState('guess');
      next.current = draw(upcoming.item.id);
    }, 900);
  }

  if (Object.keys(list.items).length < 2) return <Empty>This needs at least 2 shows on your list.</Empty>;
  if (state === 'idle' || state === 'none') {
    return (
      <Intro>
        <Txt>Is the second show rated higher or lower than the first on MyAnimeList? Keep going until you miss.</Txt>
        {state === 'none' && <Muted>Could not load MyAnimeList scores right now.</Muted>}
        <Button kind="primary" title="Start" onPress={start} />
        {best('hl-best') > 0 && <Muted>Best streak: {best('hl-best')}</Muted>}
      </Intro>
    );
  }
  if (state === 'loading' || !left) return <Loading>Loading scores…</Loading>;
  const shown = state !== 'guess';
  return (
    <View style={{ gap: 12 }}>
      <Score items={[['streak', streak], ['best', Math.max(best('hl-best'), streak)]]} />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Poster item={left.item}><Strong style={{ textAlign: 'center' }}>{left.item.title}</Strong><Txt>★ {left.mean.toFixed(2)}</Txt></Poster>
        <Poster item={right.item} mark={state === 'right' ? 'good' : state === 'wrong' ? 'bad' : null}>
          <Strong style={{ textAlign: 'center' }}>{right.item.title}</Strong>
          {shown ? <Txt>★ {right.mean.toFixed(2)}</Txt> : (
            <View style={{ gap: 6 }}>
              <Button kind="primary" icon="up" title="Higher" onPress={() => guess('higher')} />
              <Button kind="primary" icon="down" title="Lower" onPress={() => guess('lower')} />
            </View>
          )}
        </Poster>
      </View>
      {state === 'wrong' && <Result title={`Streak over at ${streak}`}><Button kind="primary" title="Play again" onPress={start} /></Result>}
      {state === 'over' && <Result title={`You ran out of shows at ${streak}`}><Button kind="primary" title="Play again" onPress={start} /></Result>}
    </View>
  );
}

/* ---------------- You vs the crowd ---------------- */

const CROWD = [['higher', 'MAL rates it higher'], ['same', 'About the same'], ['lower', 'MAL rates it lower']];

export function Crowd({ list }) {
  const scored = Object.values(list.items).filter((i) => i.score > 0);
  const [queue, setQueue] = useState(null);
  const [round, setRound] = useState(null);
  const [played, setPlayed] = useState([]);
  const ROUNDS = 10;

  async function nextRound(q = queue, done = played.length) {
    if (done >= ROUNDS || !q.length) return setRound(null);
    setRound({ loading: true });
    let rest = q;
    while (rest.length) {
      const [item, ...more] = rest;
      rest = more;
      const mean = await malMean(item);
      if (mean !== null) { setQueue(rest); return setRound({ item, mean }); }
    }
    setQueue([]); setRound(null);
  }
  const start = () => { const q = shuffle(scored); setPlayed([]); setQueue(q); nextRound(q, 0); };
  const answer = (a) => {
    const truth = compare(round.item.score, round.mean, 0.5);
    setRound({ ...round, answer: a, truth });
    setPlayed((p) => [...p, { item: round.item, mean: round.mean, ok: a === truth }]);
  };

  if (scored.length < 3) return <Empty>Score at least 3 shows to play this.</Empty>;
  if (!queue) {
    return (
      <Intro>
        <Txt>You see a show you scored. Did MyAnimeList users rate it higher or lower than you? Ten rounds, then your biggest disagreements.</Txt>
        <Button kind="primary" title="Start" onPress={start} />
      </Intro>
    );
  }
  if (round?.loading) return <Loading>Loading scores…</Loading>;
  if (!round?.item) {
    const right = played.filter((p) => p.ok).length;
    const gap = played.length ? played.reduce((n, p) => n + (p.item.score - p.mean), 0) / played.length : 0;
    return (
      <Result title={`${right} of ${played.length} right`}>
        <Txt>{Math.abs(gap) < 0.25 ? 'You score almost exactly like MyAnimeList users.' : `On average you score ${Math.abs(gap).toFixed(1)} ${gap > 0 ? 'higher' : 'lower'} than MyAnimeList users.`}</Txt>
        <Strong>Biggest disagreements</Strong>
        {[...played].sort((a, b) => Math.abs(b.item.score - b.mean) - Math.abs(a.item.score - a.mean)).slice(0, 5).map((p) => (
          <View key={p.item.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', alignSelf: 'stretch' }}>
            <Cover item={p.item} style={{ width: 30, height: 42 }} radius={5} badge={false} />
            <Txt style={{ flex: 1 }} numberOfLines={1}>{p.item.title}</Txt>
            <Muted style={{ fontSize: 12 }}>You {p.item.score} · MAL {p.mean.toFixed(2)}</Muted>
          </View>
        ))}
        <Button kind="primary" title="Play again" onPress={start} />
      </Result>
    );
  }
  return (
    <View style={{ gap: 12, alignItems: 'center' }}>
      <Score items={[['round', `${Math.min(played.length + (round.answer ? 0 : 1), ROUNDS)}/${ROUNDS}`], ['right', played.filter((p) => p.ok).length]]} />
      <Poster item={round.item} big mark={round.answer ? (round.answer === round.truth ? 'good' : 'bad') : null}>
        <Strong style={{ textAlign: 'center' }}>{round.item.title}</Strong>
        <Txt>You gave it ★ {round.item.score}</Txt>
        {round.answer && <Txt>MAL users: ★ {round.mean.toFixed(2)}</Txt>}
      </Poster>
      {!round.answer
        ? <View style={{ gap: 6, alignSelf: 'stretch' }}>{CROWD.map(([k, label]) => <Button key={k} kind="primary" title={label} onPress={() => answer(k)} />)}</View>
        : <Button kind="primary" title={played.length >= ROUNDS ? 'See results' : 'Next'} onPress={() => (played.length >= ROUNDS ? setRound(null) : nextRound())} />}
    </View>
  );
}

/* ---------------- Guess the anime ---------------- */

const SECONDS = 10;

export function Guess({ list }) {
  const t = useTheme();
  const all = watched(list);
  const covers = all.filter((i) => i.img);
  const [mode, setMode] = useState(covers.length >= 4 ? 'cover' : 'synopsis');
  const [game, setGame] = useState(null);
  const [left, setLeft] = useState(SECONDS);
  const pool = mode === 'cover' ? covers : all;
  const ROUNDS = Math.min(10, pool.length);

  async function makeRound(queue) {
    const [item, ...rest] = queue;
    if (!item) return { queue: rest, round: null };
    let clue = null;
    if (mode === 'synopsis') {
      const data = await getDetails(item.id).catch(() => null);
      clue = maskSynopsis(data?.synopsis, [item.title, data?.title, ...(data?.altTitles ?? []), ...(item.altTitles ?? [])]);
      if (!clue) return makeRound(rest);
    }
    return { queue: rest, round: { item, clue, choices: choicesFor(item, pool) } };
  }
  async function start() {
    setGame({ loading: true });
    const first = await makeRound(shuffle(pool));
    setGame({ ...first, points: 0, results: [] });
    setLeft(SECONDS);
  }
  const picked = game?.round?.picked;
  useEffect(() => {
    if (!game?.round || picked !== undefined) return undefined;
    const end = Date.now() + left * 1000;
    const timer = setInterval(() => {
      const remain = Math.max(0, (end - Date.now()) / 1000);
      setLeft(remain);
      if (!remain) { clearInterval(timer); setGame((g) => ({ ...g, round: { ...g.round, picked: null }, results: [...g.results, 0] })); }
    }, 100);
    return () => clearInterval(timer);
  }, [game?.round?.item.id, picked]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (title) => {
    const points = title === game.round.item.title ? Math.max(1, Math.ceil(left)) : 0;
    setGame((g) => ({ ...g, points: g.points + points, round: { ...g.round, picked: title }, results: [...g.results, points] }));
  };
  async function next() {
    if (game.results.length >= ROUNDS) return setGame((g) => ({ ...g, round: null }));
    setGame((g) => ({ ...g, loading: true }));
    const made = await makeRound(game.queue);
    setGame((g) => ({ ...g, ...made, loading: false }));
    setLeft(SECONDS);
  }

  if (all.length < 4) return <Empty>This needs at least 4 watched shows.</Empty>;
  if (!game) {
    return (
      <Intro>
        <Txt>Name the show before the clue gets clear. The faster you answer, the more points: up to {SECONDS} a round.</Txt>
        <Segmented label="Clue" value={mode} onChange={(k) => (k === 'cover' && covers.length < 4 ? null : setMode(k))} options={[['cover', 'Blurred cover'], ['synopsis', 'Synopsis']]} />
        <Button kind="primary" title="Start" onPress={start} />
        {best(`guess-best-${mode}`) > 0 && <Muted>Best: {best(`guess-best-${mode}`)} points</Muted>}
      </Intro>
    );
  }
  if (game.loading && !game.round) return <Loading>Getting the next clue…</Loading>;
  if (!game.round) {
    keepBest(`guess-best-${mode}`, game.points);
    return (
      <Result title={`${game.points} points`}>
        <Muted>{game.results.filter(Boolean).length} of {game.results.length} named.</Muted>
        <Button kind="primary" title="Play again" onPress={start} />
      </Result>
    );
  }
  const { item, clue, choices } = game.round;
  const answered = picked !== undefined;
  const share = answered ? 0 : left / SECONDS;
  return (
    <View style={{ gap: 12 }}>
      <Score items={[['round', `${game.results.length + (answered ? 0 : 1)}/${ROUNDS}`], ['points', game.points]]} />
      {mode === 'cover' ? (
        <View style={{ alignSelf: 'center', width: 180, height: 256, borderRadius: 12, overflow: 'hidden' }}>
          <View style={{ transform: [{ scale: 1 + share * 1.6 }] }}>
            <Cover item={{ ...item, title: '' }} badge={false} blur={Math.round(share * 26)} style={{ width: 180, height: 256 }} radius={0} />
          </View>
        </View>
      ) : <Panel><Txt style={{ fontStyle: 'italic', lineHeight: 21 }}>{clue}</Txt></Panel>}
      <View style={{ height: 6, borderRadius: 3, backgroundColor: t.raised }}><View style={{ height: 6, borderRadius: 3, width: `${share * 100}%`, backgroundColor: t.accent }} /></View>
      {choices.map((c) => {
        const mark = answered ? (c === item.title ? t.ok : c === picked ? t.danger : null) : null;
        return <Button key={c} title={c} disabled={answered && !mark} onPress={() => !answered && pick(c)} style={mark && { borderWidth: 2, borderColor: mark }} />;
      })}
      {answered && <Status>{picked === item.title ? `Right: +${game.results.at(-1)}` : picked === null ? `Time is up. It was ${item.title}.` : `It was ${item.title}.`}</Status>}
      {answered && <Button kind="primary" disabled={game.loading} title={game.results.length >= ROUNDS ? 'See results' : 'Next'} onPress={next} />}
    </View>
  );
}

/* ---------------- Episode duel ---------------- */

export function EpisodeDuel({ list }) {
  const t = useTheme();
  const [round, setRound] = useState(null);
  const [tally, setTally] = useState(null);
  const shows = useRef([]);
  const shelf = useRef(new Map());
  const candidates = watched(list).filter((i) => i.format !== 'MOVIE');
  const ROUNDS = 10;

  async function episodesOf(item) {
    if (shelf.current.has(item.id)) return shelf.current.get(item.id);
    const data = await getEpisodeRatings(item.id).catch(() => null);
    let eps = [];
    if (data?.found) {
      const seasons = bySeason(data.episodes);
      const seen = seenTest(seasons, item, data.season);
      eps = seasons.flatMap((s) => s.episodes).filter((e) => e.rating && seen(e.season, e.n));
    }
    shelf.current.set(item.id, eps);
    return eps;
  }
  async function nextRound() {
    setRound({ loading: true });
    for (let tries = 0; tries < 12; tries++) {
      if (!shows.current.length) shows.current = shuffle(candidates);
      const item = shows.current.pop();
      const eps = await episodesOf(item);
      if (new Set(eps.map((e) => e.rating)).size < 2) continue;
      const [a] = shuffle(eps);
      const b = shuffle(eps.filter((e) => e.rating !== a.rating))[0];
      return setRound({ item, pair: [a, b] });
    }
    setRound({ none: true });
  }
  const start = () => { setTally({ right: 0, played: 0 }); nextRound(); };
  const pick = (i) => {
    const ok = round.pair[i].rating >= round.pair[1 - i].rating;
    setRound({ ...round, picked: i, ok });
    setTally((x) => ({ right: x.right + (ok ? 1 : 0), played: x.played + 1 }));
  };

  if (!candidates.length) return <Empty>Watch a series first: this uses IMDb ratings of episodes you have seen.</Empty>;
  if (!tally) {
    return (
      <Intro>
        <Txt>Two episodes of a series you watched: which one did IMDb rate higher? Only episodes you have seen are used.</Txt>
        <Button kind="primary" title="Start" onPress={start} />
        {best('ep-best') > 0 && <Muted>Best: {best('ep-best')} of {ROUNDS}</Muted>}
      </Intro>
    );
  }
  if (round?.loading) return <Loading>Finding two episodes…</Loading>;
  if (round?.none) return <Empty>No IMDb ratings found for the series you have watched. Try again later, or watch more of a series.</Empty>;
  if (tally.played >= ROUNDS && round?.picked === undefined) {
    keepBest('ep-best', tally.right);
    return <Result title={`${tally.right} of ${ROUNDS}`}><Button kind="primary" title="Play again" onPress={start} /></Result>;
  }
  const label = (e) => `Season ${e.season}, episode ${e.n}`;
  return (
    <View style={{ gap: 12 }}>
      <Score items={[['round', `${Math.min(tally.played + (round.picked === undefined ? 1 : 0), ROUNDS)}/${ROUNDS}`], ['right', tally.right]]} />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Cover item={round.item} style={{ width: 36, height: 50 }} radius={6} badge={false} />
        <Strong style={{ flex: 1 }}>{round.item.title}</Strong>
      </View>
      {round.pair.map((e, i) => {
        const mark = round.picked === undefined ? t.line : e.rating >= round.pair[1 - i].rating ? t.ok : t.danger;
        return (
          <Pressable key={`${e.season}:${e.n}`} disabled={round.picked !== undefined} onPress={() => pick(i)} accessibilityRole="button" accessibilityLabel={`Pick ${label(e)}`}
            style={{ padding: 14, borderRadius: 14, borderWidth: 2, borderColor: mark, backgroundColor: t.surface, gap: 4 }}>
            <Muted style={{ fontSize: 12 }}>S{e.season} · E{e.n}</Muted>
            <Strong>{e.title && !/^Episode #?\d/.test(e.title) ? e.title : label(e)}</Strong>
            <Txt>{round.picked === undefined ? 'Rating hidden' : `★ ${e.rating.toFixed(1)} on IMDb`}</Txt>
          </Pressable>
        );
      })}
      {round.picked !== undefined && (
        <View style={{ gap: 8 }}>
          <Status>{round.ok ? 'Right.' : 'Not this time.'}</Status>
          <Button kind="primary" title={tally.played >= ROUNDS ? 'See results' : 'Next'} onPress={() => (tally.played >= ROUNDS ? setRound({ ...round, picked: undefined }) : nextRound())} />
        </View>
      )}
      <Muted style={{ fontSize: 12 }}>Ratings from IMDb. Information courtesy of IMDb (www.imdb.com). Used with permission.</Muted>
    </View>
  );
}

/* ---------------- Daily pick ---------------- */

export function Daily({ list, act, notify }) {
  const t = useTheme();
  const [skip, setSkip] = useState(0);
  const [state, setState] = useState(() => { try { return JSON.parse(pref.get('daily')) ?? null; } catch { return null; } });
  const pool = list.pool.filter((id) => list.items[id] && list.items[id].status !== 'plan_to_watch');
  const id = dailyPick(pool, new Date(), skip);
  const streak = currentStreak(state);
  const doneToday = state?.last === new Date().toLocaleDateString('en-CA');
  const place = (tier) => {
    act({ type: 'move', ids: [id], to: tier.id });
    const next = advanceStreak(state);
    setState(next);
    pref.set('daily', JSON.stringify(next));
    setSkip(0);
    notify(`“${list.items[id].title}” went to ${tier.name}`);
  };
  const item = id && list.items[id];
  return (
    <View style={{ gap: 12 }}>
      <Score items={[['day streak', streak], ['best', Math.max(state?.best ?? 0, streak)], ['left unranked', pool.length]]} />
      {!item ? <Empty>Everything is ranked. Nothing to pick today.</Empty> : (
        <View style={{ alignItems: 'center', gap: 10 }}>
          {doneToday && <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="check" size={16} color={t.ok} /><Txt>Done for today. You can keep going if you like.</Txt></View>}
          <Poster item={item} big>
            <Strong style={{ textAlign: 'center' }}>{item.title}</Strong>
            <Muted>{[item.year, item.format, item.score && `your score ${item.score}`].filter(Boolean).join(' · ')}</Muted>
          </Poster>
          <View accessibilityLabel="Place it in" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {list.tiers.filter((x) => !x.locked).map((x) => (
              <Pressable key={x.id} onPress={() => place(x)} accessibilityRole="button" accessibilityLabel={x.name}
                style={{ minWidth: 52, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: x.color, alignItems: 'center' }}>
                <Text style={{ color: '#111', fontWeight: '800', fontSize: 16 }}>{x.name}</Text>
              </Pressable>
            ))}
          </View>
          <Button kind="outline" title="Show another" onPress={() => setSkip((s) => s + 1)} />
        </View>
      )}
    </View>
  );
}
