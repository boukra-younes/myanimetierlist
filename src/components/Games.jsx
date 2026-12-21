import { useEffect, useRef, useState } from 'react';
import { MINI, RIGHT, VERSUS, WRONG } from '../lib/ui.js';
import { getDetails, getMalFacts } from '../lib/anilist.js';
import { getEpisodeRatings } from '../lib/malEpisodes.js';
import { bySeason, seenTest } from '../lib/episodes.js';
import { advanceStreak, agreement, choicesFor, compare, currentStreak, dailyPick, maskSynopsis, shuffle, tierRank, watched } from '../lib/games.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import Icon from './Icon.jsx';

const tierOf = (list, id) => list.tiers.find((t) => t.items.includes(id));
const best = (key) => Number(pref.get(key)) || 0;
const keepBest = (key, value) => { if (value > best(key)) pref.set(key, String(value)); };
const malMean = async (item) => {
  const facts = await getMalFacts(item.id).catch(() => null);
  return Number.isFinite(facts?.mean) ? facts.mean : null;
};

const COVER = 'block aspect-[225/320] rounded-card overflow-hidden bg-raised shadow-card [&_img]:size-full [&_img]:object-cover [&_img]:block max-[560px]:w-[160px]';
const RESULT = 'text-center [&_h3]:text-[1.5rem] [&_h3]:mt-1 [&_h3]:mb-2';
const CHOICES = 'g-choices flex flex-wrap gap-2 justify-center [&_button]:justify-center';
const COLUMN = 'flex-col items-stretch w-[min(100%,360px)]';
const NOW = 'grid justify-items-center gap-3.5 my-3';
const VALUE = 'inline-flex items-center gap-1 font-bold tabular-nums [&_svg]:size-4 [&_svg]:text-accent';
const INTRO = '[&_p]:mt-0 [&_p]:max-w-[60ch]';
const mark = (state) => (state === 'good' ? RIGHT : state === 'bad' ? WRONG : '');

function Score({ items }) {
  return <div className="g-score flex flex-wrap gap-x-[18px] gap-y-2 my-3 text-muted [&_strong]:text-fg [&_strong]:text-[1.3rem] [&_strong]:tabular-nums" role="status">{items.filter(Boolean).map(([k, v]) => <span key={k}><strong>{v}</strong> {k}</span>)}</div>;
}

function Poster({ item, children, className = '' }) {
  const big = className.includes('big');
  const state = className.includes('good') ? 'outline-3 outline-ok' : className.includes('bad') ? 'outline-3 outline-danger' : '';
  return (
    <figure className="m-0 grid justify-items-center content-start gap-2 text-center min-w-0">
      <span className={`${COVER} ${big ? 'w-[220px]' : 'w-[180px]'} ${state}`}><Cover item={item} /></span>
      <figcaption className="grid gap-1.5 justify-items-center content-start">{children}</figcaption>
    </figure>
  );
}

function Empty({ children }) { return <p className="panel text-muted">{children}</p>; }

/* ---------------- Blind ranking ---------------- */

export function Blind({ list }) {
  const [size, setSize] = useState(10);
  const [run, setRun] = useState(null); // { order: [ids], slots: [id|null] }
  const pool = watched(list);
  const start = () => setRun({ order: shuffle(pool.map((i) => i.id)).slice(0, size), slots: Array(Math.min(size, pool.length)).fill(null) });
  if (pool.length < 5) return <Empty>Blind ranking needs at least 5 watched shows.</Empty>;
  if (!run) {
    return (
      <div className={`panel ${INTRO}`}>
        <p>Shows from your list appear one at a time. Give each a place the moment you see it: you cannot move it later.</p>
        <div className="row">
          <label>Shows{' '}<select value={size} onChange={(e) => setSize(Number(e.target.value))}>{[5, 10, 15].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          <button className="primary" onClick={start}>Start</button>
          {best('blind-best') > 0 && <span className="muted">Best match with your tiers: {best('blind-best')}%</span>}
        </div>
      </div>
    );
  }
  const placed = run.slots.filter(Boolean).length;
  const current = run.order[placed];
  const done = placed === run.slots.length;
  const rankOf = tierRank(list);
  const score = done ? agreement(run.slots, rankOf) : null;
  if (done && score !== null) keepBest('blind-best', score);
  return (
    <div className="g-blind">
      {!done && (
        <div className={NOW}>
          <Poster item={list.items[current]} className="big"><strong>{list.items[current].title}</strong><span className="muted">Show {placed + 1} of {run.slots.length}</span></Poster>
          <p className="muted">Pick its place. Number 1 is your favourite.</p>
        </div>
      )}
      {done && (
        <div className={`panel ${RESULT}`}>
          <h3>{score === null ? 'All placed' : `${score}% match with your tiers`}</h3>
          <p className="muted">{score === null ? 'These shows all share a tier, so there is nothing to compare.' : 'Of the pairs in different tiers, this share got the same order here.'}</p>
          <button className="primary" onClick={start}>Play again</button>
        </div>
      )}
      <ol className="list-none p-0 my-3 mx-auto grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2">
        {run.slots.map((id, i) => (
          <li key={i}>
            <button className={`w-full flex items-center gap-2.5 text-left min-h-16 px-3 py-2 disabled:opacity-100 disabled:cursor-default ${id ? 'border-solid bg-surface' : 'border-dashed'}`} disabled={!!id || done} aria-label={id ? `${i + 1}: ${list.items[id].title}` : `Place at ${i + 1}`}
              onClick={() => setRun((r) => ({ ...r, slots: r.slots.map((s, j) => (j === i ? current : s)) }))}>
              <span className="flex-none w-7 font-extrabold text-[1.2rem] text-accent tabular-nums">{i + 1}</span>
              {id ? <><span className={MINI}><Cover item={list.items[id]} /></span><span className="flex-1 min-w-0 [overflow-wrap:anywhere]">{list.items[id].title}</span>{done && <span className="tag">{tierOf(list, id)?.name ?? 'Unranked'}</span>}</> : <span className="muted">Empty</span>}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------- Higher or lower (MAL score) ---------------- */

export function HigherLower({ list }) {
  const pool = useRef([]);
  const [left, setLeft] = useState(null);
  const [right, setRight] = useState(null);
  const [state, setState] = useState('idle'); // idle | loading | guess | right | wrong | over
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
    setState('loading');
    setStreak(0);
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
    setStreak(s);
    keepBest('hl-best', s);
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
      <div className={`panel ${INTRO}`}>
        <p>Is the second show rated higher or lower than the first on MyAnimeList? Keep going until you miss.</p>
        {state === 'none' && <p className="warning">Could not load MyAnimeList scores right now.</p>}
        <div className="row"><button className="primary" onClick={start}>Start</button>{best('hl-best') > 0 && <span className="muted">Best streak: {best('hl-best')}</span>}</div>
      </div>
    );
  }
  if (state === 'loading' || !left) return <p className="muted" role="status">Loading scores…</p>;
  const shown = state !== 'guess';
  return (
    <>
      <Score items={[['streak', streak], ['best', Math.max(best('hl-best'), streak)]]} />
      <div className="g-versus relative grid grid-cols-2 gap-4 max-w-[560px] mx-auto [&_figure>span]:w-[min(100%,200px)]">
        <Poster item={left.item}><strong>{left.item.title}</strong><span className={VALUE}><Icon name="star" /> {left.mean.toFixed(2)}</span></Poster>
        <span className={`${VERSUS} top-[40%]`} aria-hidden="true">VS</span>
        <Poster item={right.item} className={state === 'right' ? 'good' : state === 'wrong' ? 'bad' : ''}>
          <strong>{right.item.title}</strong>
          {shown ? <span className={VALUE}><Icon name="star" /> {right.mean.toFixed(2)}</span> : (
            <span className={`row center ${CHOICES}`}>
              <button className="primary" onClick={() => guess('higher')}><Icon name="up" /> Higher</button>
              <button className="primary" onClick={() => guess('lower')}><Icon name="down" /> Lower</button>
            </span>
          )}
        </Poster>
      </div>
      {state === 'wrong' && <div className={`panel ${RESULT}`}><h3>Streak over at {streak}</h3><button className="primary" onClick={start}>Play again</button></div>}
      {state === 'over' && <div className={`panel ${RESULT}`}><h3>You ran out of shows at {streak}</h3><button className="primary" onClick={start}>Play again</button></div>}
    </>
  );
}

/* ---------------- You vs the crowd ---------------- */

const CROWD = [['higher', 'MAL rates it higher'], ['same', 'About the same'], ['lower', 'MAL rates it lower']];

export function Crowd({ list }) {
  const scored = Object.values(list.items).filter((i) => i.score > 0);
  const [queue, setQueue] = useState(null);
  const [round, setRound] = useState(null); // { item, mean, answer? }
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
    setQueue([]);
    setRound(null);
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
      <div className={`panel ${INTRO}`}>
        <p>You see a show you scored. Did MyAnimeList users rate it higher or lower than you? Ten rounds, then your biggest disagreements.</p>
        <button className="primary" onClick={start}>Start</button>
      </div>
    );
  }
  const finished = !round || (played.length >= ROUNDS && round.answer);
  if (round?.loading) return <p className="muted" role="status">Loading scores…</p>;
  if (finished && !round?.item) {
    const right = played.filter((p) => p.ok).length;
    const gap = played.length ? played.reduce((n, p) => n + (p.item.score - p.mean), 0) / played.length : 0;
    return (
      <div className={`panel ${RESULT}`}>
        <h3>{right} of {played.length} right</h3>
        <p>{Math.abs(gap) < 0.25 ? 'You score almost exactly like MyAnimeList users.' : `On average you score ${Math.abs(gap).toFixed(1)} ${gap > 0 ? 'higher' : 'lower'} than MyAnimeList users.`}</p>
        <h4>Biggest disagreements</h4>
        <ul className="plain text-left max-w-[520px] mx-auto mb-3.5 [&_li]:flex [&_li]:items-center [&_li]:gap-2.5 [&_li]:py-1.5 [&_li]:border-b [&_li]:border-line [&_li>span:nth-child(2)]:flex-1 [&_li>span:nth-child(2)]:min-w-0">
          {[...played].sort((a, b) => Math.abs(b.item.score - b.mean) - Math.abs(a.item.score - a.mean)).slice(0, 5).map((p) => (
            <li key={p.item.id}><span className={MINI}><Cover item={p.item} /></span><span>{p.item.title}</span><span className="muted">You {p.item.score} · MAL {p.mean.toFixed(2)}</span></li>
          ))}
        </ul>
        <button className="primary" onClick={start}>Play again</button>
      </div>
    );
  }
  return (
    <>
      <Score items={[['round', `${Math.min(played.length + (round.answer ? 0 : 1), ROUNDS)}/${ROUNDS}`], ['right', played.filter((p) => p.ok).length]]} />
      <div className={NOW}>
        <Poster item={round.item} className={round.answer ? (round.answer === round.truth ? 'good' : 'bad') : ''}>
          <strong>{round.item.title}</strong>
          <span className={VALUE}>You gave it <Icon name="star" /> {round.item.score}</span>
          {round.answer && <span className={VALUE}>MAL users: <Icon name="star" /> {round.mean.toFixed(2)}</span>}
        </Poster>
        {!round.answer
          ? <div className={`${CHOICES} ${COLUMN}`}>{CROWD.map(([k, t]) => <button key={k} className="primary" onClick={() => answer(k)}>{t}</button>)}</div>
          : <button className="primary" onClick={() => nextRound()}>{played.length >= ROUNDS ? 'See results' : 'Next'}</button>}
      </div>
    </>
  );
}

/* ---------------- Guess the anime ---------------- */

const SECONDS = 10;

export function Guess({ list }) {
  const all = watched(list);
  const covers = all.filter((i) => i.img);
  const [mode, setMode] = useState(covers.length >= 4 ? 'cover' : 'synopsis');
  const [game, setGame] = useState(null); // { queue, round, points, results }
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
      <div className={`panel ${INTRO}`}>
        <p>Name the show before the clue gets clear. The faster you answer, the more points: up to {SECONDS} a round.</p>
        <div className="row">
          <span className="segmented" role="group" aria-label="Clue">
            {[['cover', 'Blurred cover'], ['synopsis', 'Synopsis']].map(([k, t]) => <button key={k} aria-pressed={mode === k} disabled={k === 'cover' && covers.length < 4} onClick={() => setMode(k)}>{t}</button>)}
          </span>
          <button className="primary" onClick={start}>Start</button>
          {best(`guess-best-${mode}`) > 0 && <span className="muted">Best: {best(`guess-best-${mode}`)} points</span>}
        </div>
      </div>
    );
  }
  if (game.loading && !game.round) return <p className="muted" role="status">Getting the next clue…</p>;
  if (!game.round) {
    keepBest(`guess-best-${mode}`, game.points);
    return (
      <div className={`panel ${RESULT}`}>
        <h3>{game.points} points</h3>
        <p className="muted">{game.results.filter(Boolean).length} of {game.results.length} named.</p>
        <button className="primary" onClick={start}>Play again</button>
      </div>
    );
  }
  const { item, clue, choices } = game.round;
  const answered = picked !== undefined;
  const share = answered ? 0 : left / SECONDS;
  return (
    <>
      <Score items={[['round', `${game.results.length + (answered ? 0 : 1)}/${ROUNDS}`], ['points', game.points]]} />
      <div className="flex flex-wrap gap-6 justify-center items-start my-3">
        {mode === 'cover'
          ? <span className={`${COVER} w-[220px] relative [&_img]:[filter:blur(var(--blur))] [&_img]:[scale:var(--zoom)] [&_img]:transition-[filter,scale] [&_img]:duration-100 [&_img]:ease-linear`} style={{ '--blur': `${Math.round(share * 26)}px`, '--zoom': 1 + share * 1.6 }}><Cover item={{ ...item, title: '' }} badge={false} /></span>
          : <blockquote className="m-0 max-w-[46ch] px-5 py-[18px] border-l-4 border-accent bg-surface rounded-r-card leading-[1.6] text-[1.05rem]">{clue}</blockquote>}
        <div className="grid gap-3 w-[min(100%,360px)]">
          <div className="h-1.5 rounded-full bg-raised overflow-hidden" aria-hidden="true"><i className="block h-full bg-accent transition-[width] duration-100 ease-linear" style={{ width: `${share * 100}%` }} /></div>
          <div className={`${CHOICES} ${COLUMN}`}>
            {choices.map((t) => (
              <button key={t} disabled={answered} onClick={() => pick(t)}
                className={answered ? mark(t === item.title ? 'good' : t === picked ? 'bad' : '') : ''}>{t}</button>
            ))}
          </div>
          {answered && <p role="status">{picked === item.title ? `Right: +${game.results.at(-1)}` : picked === null ? `Time is up. It was ${item.title}.` : `It was ${item.title}.`}</p>}
          {answered && <button className="primary" disabled={game.loading} onClick={next}>{game.results.length >= ROUNDS ? 'See results' : 'Next'}</button>}
        </div>
      </div>
    </>
  );
}

/* ---------------- Episode duel (MyAnimeList) ---------------- */

export function EpisodeDuel({ list }) {
  const [round, setRound] = useState(null);
  const [tally, setTally] = useState(null); // { right, played }
  const shows = useRef([]);
  const shelf = useRef(new Map()); // show id -> its seen, rated episodes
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
      const distinct = new Set(eps.map((e) => e.rating));
      if (distinct.size < 2) continue;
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
    setTally((t) => ({ right: t.right + (ok ? 1 : 0), played: t.played + 1 }));
  };

  if (!candidates.length) return <Empty>Watch a series first: this uses MyAnimeList scores of episodes you have seen.</Empty>;
  if (!tally) {
    return (
      <div className={`panel ${INTRO}`}>
        <p>Two episodes of a series you watched: which one did MyAnimeList rate higher? Only episodes you have seen are used.</p>
        <div className="row"><button className="primary" onClick={start}>Start</button>{best('ep-best') > 0 && <span className="muted">Best: {best('ep-best')} of {ROUNDS}</span>}</div>
      </div>
    );
  }
  if (round?.loading) return <p className="muted" role="status">Finding two episodes…</p>;
  if (round?.none) return <Empty>No MyAnimeList episode scores found for the series you have watched. Try again later, or watch more of a series.</Empty>;
  if (tally.played >= ROUNDS && round?.picked === undefined) {
    keepBest('ep-best', tally.right);
    return <div className={`panel ${RESULT}`}><h3>{tally.right} of {ROUNDS}</h3><button className="primary" onClick={start}>Play again</button></div>;
  }
  const label = (e) => `Season ${e.season}, episode ${e.n}`;
  return (
    <>
      <Score items={[['round', `${Math.min(tally.played + (round.picked === undefined ? 1 : 0), ROUNDS)}/${ROUNDS}`], ['right', tally.right]]} />
      <div className="max-w-[640px] mx-auto grid gap-3.5">
        <div className="flex items-center gap-2.5 text-[1.1rem]"><span className={MINI}><Cover item={round.item} /></span><strong>{round.item.title}</strong></div>
        <div className="grid grid-cols-2 max-[560px]:grid-cols-1 gap-3">
          {round.pair.map((e, i) => (
            <button key={`${e.season}:${e.n}`} disabled={round.picked !== undefined} onClick={() => pick(i)} aria-label={`Pick ${label(e)}`}
              className={`grid gap-2 justify-items-start content-start text-left p-4 min-h-[140px] max-[560px]:min-h-0 rounded-card bg-surface disabled:opacity-100 [&_strong]:[overflow-wrap:anywhere] ${round.picked === undefined ? '' : mark(e.rating >= round.pair[1 - i].rating ? 'good' : 'bad')}`}>
              <span className="text-muted text-[.85rem] tabular-nums">S{e.season} · E{e.n}</span>
              <strong>{e.title && !/^Episode #?\d/.test(e.title) ? e.title : label(e)}</strong>
              <span className={VALUE}>{round.picked === undefined ? 'Rating hidden' : <><Icon name="star" /> {e.rating.toFixed(1)}/10 on MyAnimeList</>}</span>
            </button>
          ))}
        </div>
        {round.picked !== undefined && (
          <div className="row center">
            <span role="status">{round.ok ? 'Right.' : 'Not this time.'}</span>
            <button className="primary" onClick={() => (tally.played >= ROUNDS ? setRound({ ...round, picked: undefined }) : nextRound())}>{tally.played >= ROUNDS ? 'See results' : 'Next'}</button>
          </div>
        )}
      </div>
      <p className="muted text-[.8rem] text-center">Episode scores from MyAnimeList episode polls, shown out of 10.</p>
    </>
  );
}

/* ---------------- Daily pick ---------------- */

export function Daily({ list, act, notify }) {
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
  return (
    <>
      <Score items={[['day streak', streak], ['best', Math.max(state?.best ?? 0, streak)], ['left unranked', pool.length]]} />
      {!id ? <Empty>Everything is ranked. Nothing to pick today.</Empty> : (
        <div className={NOW}>
          {doneToday && <p className="inline-flex items-center gap-1.5 text-ok m-0 [&_svg]:size-[18px]"><Icon name="check" /> Done for today. You can keep going if you like.</p>}
          <Poster item={list.items[id]} className="big">
            <strong>{list.items[id].title}</strong>
            <span className="muted">{[list.items[id].year, list.items[id].format, list.items[id].score && `your score ${list.items[id].score}`].filter(Boolean).join(' · ')}</span>
          </Poster>
          <div className="flex flex-wrap gap-2 justify-center [&_button]:min-w-14 [&_button]:min-h-11 [&_button]:justify-center [&_button]:font-extrabold [&_button]:border-transparent [&_button]:bg-[color-mix(in_srgb,var(--tier)_70%,var(--surface))] [&_button]:text-[#17171a]" role="group" aria-label="Place it in">
            {list.tiers.filter((t) => !t.locked).map((t) => <button key={t.id} style={{ '--tier': t.color }} onClick={() => place(t)}>{t.name}</button>)}
          </div>
          <button className="link" onClick={() => setSkip((s) => s + 1)}>Show another</button>
        </div>
      )}
    </>
  );
}
