import { useEffect, useState } from 'react';
import { MINI, VERSUS } from '../lib/ui.js';
import { getSeriesRecords } from '../lib/anilist.js';
import { replay } from '../lib/bracket.js';
import { buildSeries, byItem, collect } from '../lib/series.js';
import { distribute, nextPair, ranked, targetFor } from '../lib/tournament.js';
import { seedOrder, tierRank } from '../lib/games.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { Confirm } from './Dialog.jsx';
import Icon from './Icon.jsx';

const FORMATS = {
  knockout: ['Knockout', 'Two shows meet, one goes out. Last one standing wins.'],
  double: ['Double elimination', 'Losing once drops you to a second chance bracket. Lose twice and you are out.'],
  duels: ['Ranking duels', 'No eliminations. Shows are compared until the whole order is clear.'],
};

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const OPTION = 'grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 content-start p-3 border-2 rounded-card cursor-pointer [&>span]:col-start-2 [&>span]:text-[.82rem]';
const OPTION_ON = 'border-accent bg-accent/8';
const OPTION_OFF = 'border-line';
const COVER = 'block overflow-hidden aspect-[225/320] [&_img]:size-full [&_img]:object-cover [&_img]:block';

function load(list) {
  try {
    const saved = JSON.parse(pref.get(`tournament:${list.id}`));
    // Tournaments saved by the earlier version only had ids, and were ranking duels.
    if (saved?.ids) return { format: 'duels', log: saved.log, entrants: saved.ids.filter((id) => list.items[id]).map((id) => entrant([list.items[id]])) };
    return saved;
  } catch { return null; }
}

/** One competitor: a show, or a whole series carried by its first entry. */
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

/** Past champions, newest first. */
export function champions() {
  try { const all = JSON.parse(pref.get('champions')); return Array.isArray(all) ? all : []; } catch { return []; }
}
function crown(entry) {
  pref.set('champions', JSON.stringify([entry, ...champions()].slice(0, 30)));
}

function Hall() {
  const all = champions();
  if (!all.length) return null;
  return (
    <section className="panel [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-[1.15rem] [&_h2]:mt-0 [&_h2_svg]:size-5 [&_h2_svg]:text-accent" aria-labelledby="hall-title">
      <h2 id="hall-title"><Icon name="trophy" /> Hall of champions</h2>
      <ol className="plain [&_li]:flex [&_li]:items-center [&_li]:gap-3 [&_li]:py-1.5 [&_li]:border-b [&_li]:border-line [&_li>span:last-child]:grid [&_li>span:last-child]:min-w-0 [&_.muted]:text-[.8rem]">
        {all.map((c) => (
          <li key={c.at}>
            <span className={MINI}><Cover item={c} /></span>
            <span><strong>{c.title}</strong><span className="muted">{[FORMATS[c.format]?.[0], `${c.size} titles`, c.theme, new Date(c.at).toLocaleDateString()].filter(Boolean).join(' · ')}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Setup({ list, onStart }) {
  const [format, setFormat] = useState(() => (FORMATS[pref.get('cup-format')] ? pref.get('cup-format') : 'knockout'));
  const [grouped, setGrouped] = useState(() => pref.get('cup-series') !== 'no');
  const [scope, setScope] = useState('all');
  const [kind, setKind] = useState(() => (pref.get('cup-kind') === 'movies' ? 'movies' : 'shows'));
  const [max, setMax] = useState(16);
  const [seeding, setSeeding] = useState(() => (pref.get('cup-seeding') === 'tiers' ? 'tiers' : 'random'));
  const [filter, setFilter] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const locked = new Set(list.tiers.filter((t) => t.locked).flatMap((t) => t.items));
  const inScope = (scope === 'pool' ? list.pool : scope === 'all' ? Object.keys(list.items) : list.tiers.find((t) => t.id === scope)?.items ?? [])
    .filter((id) => !locked.has(id) && list.items[id] && (list.items[id].format === 'MOVIE') === (kind === 'movies'));
  const facets = Object.fromEntries(Object.entries(FILTERS).map(([key, [, values]]) => {
    const count = new Map();
    for (const id of inScope) for (const v of values(list.items[id])) if (v) count.set(v, (count.get(v) ?? 0) + 1);
    return [key, [...count].filter(([, n]) => n >= 2).sort((a, b) => (key === 'decade' ? b[0].localeCompare(a[0]) : b[1] - a[1] || a[0].localeCompare(b[0])))];
  }));
  const ids = inScope.filter((id) => Object.entries(filter).every(([key, v]) => !v || FILTERS[key][1](list.items[id]).includes(v)));
  const theme = Object.entries(filter).filter(([, v]) => v).map(([key, v]) => (key === 'format' ? FORMAT_NAMES[v] ?? v : v)).join(', ');

  async function start(e) {
    e.preventDefault();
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
    pref.set('cup-format', format);
    pref.set('cup-series', grouped ? 'yes' : 'no');
    pref.set('cup-kind', kind);
    pref.set('cup-seeding', seeding);
    let picked = shuffle(groups).slice(0, Math.max(2, max || groups.length));
    if (seeding === 'tiers' && format !== 'duels') {
      // Best tier first, then your score: the strongest get the byes and meet the weakest.
      const rank = tierRank(list);
      const strength = (g) => [Math.min(...g.map(rank)), -Math.max(...g.map((id) => list.items[id].score || 0))];
      const keyed = picked.map((g) => [strength(g), g]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1]);
      picked = seedOrder(keyed.map(([, g]) => g));
    }
    onStart({ format, log: [], startedAt: Date.now(), theme: [kind === 'movies' ? 'Movies' : '', theme].filter(Boolean).join(', '), seeding, entrants: picked.map((g) => entrant(g.map((id) => list.items[id]))) });
  }

  return (
    <>
    <form className="panel cup-setup" onSubmit={start}>
      <h2>New tournament</h2>
      <fieldset className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-2.5 mb-3">
        <legend>Format</legend>
        {Object.entries(FORMATS).map(([key, [name, about]]) => (
          <label key={key} className={`${OPTION} ${format === key ? OPTION_ON : OPTION_OFF}`}>
            <input type="radio" name="format" checked={format === key} onChange={() => setFormat(key)} />
            <strong>{name}</strong><span className="muted">{about}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-2.5 mb-3">
        <legend>What competes</legend>
        {[['shows', 'Shows', 'TV series, OVAs, ONAs and specials. Movies sit out.'], ['movies', 'Movies', 'Only movies compete, in their own knockout.']].map(([v, name, about]) => (
          <label key={v} className={`${OPTION} ${kind === v ? OPTION_ON : OPTION_OFF}`}>
            <input type="radio" name="kind" checked={kind === v} onChange={() => { setKind(v); setFilter({}); }} />
            <strong>{name}</strong><span className="muted">{about}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-2.5 mb-3">
        <legend>Sequels and prequels</legend>
        {[[true, 'One title per series', 'All the seasons of a story compete as one.'], [false, 'Every show on its own', 'Each season competes separately.']].map(([v, name, about]) => (
          <label key={name} className={`${OPTION} ${grouped === v ? OPTION_ON : OPTION_OFF}`}>
            <input type="radio" name="series" checked={grouped === v} onChange={() => setGrouped(v)} />
            <strong>{name}</strong><span className="muted">{about}</span>
          </label>
        ))}
      </fieldset>
      <div className="row">
        <label>Who plays{' '}
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="all">Everything</option>
            <option value="pool">Unranked only</option>
            {list.tiers.filter((t) => !t.locked).map((t) => <option key={t.id} value={t.id}>Tier {t.name}</option>)}
          </select>
        </label>
        <label>Size{' '}
          <select value={max} onChange={(e) => setMax(Number(e.target.value))} aria-label="Size">
            {[4, 8, 16, 32, 64, 128].map((n) => <option key={n} value={n}>{n} titles</option>)}
            <option value={0}>Everyone</option>
          </select>
        </label>
        {format !== 'duels' && (
          <label>Seeding{' '}
            <select value={seeding} onChange={(e) => setSeeding(e.target.value)}>
              <option value="random">Random draw</option>
              <option value="tiers">By your tiers</option>
            </select>
          </label>
        )}
      </div>
      <fieldset className="my-3 [&_p]:mt-1.5 [&_p]:mb-0 [&_p]:text-[.85rem]">
        <legend>Theme (optional)</legend>
        <div className="row">
          {Object.entries(FILTERS).map(([key, [name]]) => (
            <label key={key}>{name}{' '}
              <select value={filter[key] ?? ''} onChange={(e) => setFilter((f) => ({ ...f, [key]: e.target.value }))} aria-label={`${name} theme`}>
                <option value="">Any</option>
                {facets[key].map(([v, n]) => <option key={v} value={v}>{key === 'format' ? FORMAT_NAMES[v] ?? v : v} ({n})</option>)}
              </select>
            </label>
          ))}
          {theme && <button type="button" className="link" onClick={() => setFilter({})}>Clear theme</button>}
        </div>
        <p className="muted">{ids.length} {ids.length === 1 ? 'show matches' : 'shows match'}.</p>
      </fieldset>
      {ids.length < 2 && <p className="muted">This needs at least 2 shows outside locked tiers.</p>}
      {error && <p className="warning" role="alert">{error}</p>}
      <button className="primary" disabled={ids.length < 2 || !!busy}>{busy || 'Start'}</button>
    </form>
    <Hall />
    </>
  );
}

function Duel({ pair, byId, onPick }) {
  return (
    <div className="relative grid grid-cols-2 gap-7 max-w-[520px] mx-auto">
      {pair.map((id, i) => {
        const e = byId.get(id);
        return (
          <button key={id} className="flex flex-col items-center gap-2 p-2.5 min-w-0 rounded-card [&_strong]:[overflow-wrap:anywhere]" onClick={() => onPick(i)} aria-label={`Pick ${e.title}`}>
            <span className={`${COVER} w-full rounded-lg`}><Cover item={e} /></span>
            <strong>{e.title}</strong>
            {e.members.length > 1 && <span className="tag">{e.members.length} in this series</span>}
          </button>
        );
      })}
      <span className={`${VERSUS} top-[38%]`} aria-hidden="true">VS</span>
    </div>
  );
}

function Bracket({ rounds, byId }) {
  return (
    <details className="panel bracket">
      <summary>Bracket</summary>
      <div className="flex flex-wrap gap-3.5 pt-2.5 [&>div]:flex-[1_1_190px] [&>div]:min-w-0">
        {rounds.filter((r) => r.matches.length).map((r, i) => (
          <div key={i}>
            <h3>{r.name}</h3>
            <ul className="list-none m-0 p-0 grid gap-2">
              {r.matches.map((m) => (
                <li key={`${m.a}-${m.b}`} className="grid m-0 border border-line rounded-[10px] overflow-hidden text-[.78rem] [&>span]:px-2 [&>span]:py-1 [&>span]:truncate [&>span+span]:border-t [&>span+span]:border-line">
                  {[m.a, m.b].map((id) => <span key={id} className={m.winner ? (m.winner === id ? 'font-extrabold bg-accent/14' : 'text-muted line-through') : ''}>{byId.get(id).title}</span>)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

function Review({ list, order, byId, onApply }) {
  const open = list.tiers.filter((t) => !t.locked);
  const [shape, setShape] = useState('pyramid');
  const [chosen, setChosen] = useState(() => new Set(open.map((t) => t.id)));
  const tierIds = open.filter((t) => chosen.has(t.id)).map((t) => t.id);
  const plan = tierIds.length ? distribute(order.map((o) => o.id), tierIds, shape) : {};
  const low = new Set(order.filter((o) => o.low).map((o) => o.id));
  // A series moves as a whole.
  const members = (id) => byId.get(id).members.filter((m) => list.items[m]);
  return (
    <div className="panel">
      <h2>Review before applying</h2>
      {low.size > 0 && <p className="warning">{low.size} show(s) were compared fewer than 3 times (marked “low confidence”). Keep choosing for a better result.</p>}
      <div className="row">
        <label>Spread{' '}<select value={shape} onChange={(e) => setShape(e.target.value)}><option value="pyramid">Pyramid (few at the top)</option><option value="even">Evenly</option></select></label>
        {open.map((t) => (
          <label key={t.id}><input type="checkbox" checked={chosen.has(t.id)} onChange={() => setChosen((c) => { const next = new Set(c); if (!next.delete(t.id)) next.add(t.id); return next; })} /> {t.name}</label>
        ))}
      </div>
      {tierIds.map((id) => (
        <div key={id}>
          <h3>{list.tiers.find((t) => t.id === id).name}</h3>
          <ul className="plain">
            {plan[id].map((showId) => <li key={showId}>{byId.get(showId).title} {members(showId).length > 1 && <span className="tag">{members(showId).length} in this series</span>} {low.has(showId) && <span className="tag">low confidence</span>}</li>)}
          </ul>
        </div>
      ))}
      <button className="primary" disabled={!tierIds.length} onClick={() => onApply(Object.fromEntries(tierIds.map((t) => [t, plan[t].flatMap(members)])))}>Apply to my board</button>
      <p className="muted">Applying is one step you can undo. Locked tiers are not touched.</p>
    </div>
  );
}

function Champion({ order, byId, onReview, onAgain }) {
  const winner = byId.get(order[0]);
  return (
    <div className="panel flex flex-wrap gap-5 items-center justify-center [&_h2]:text-[1.8rem]">
      <span className={`${COVER} w-[200px] h-[284px] rounded-card shadow-card`}><Cover item={winner} /></span>
      <div>
        <p className="match">Champion</p>
        <h2>{winner.title}</h2>
        <ol className="podium-list" start="2">{order.slice(1, 4).map((id) => <li key={id}>{byId.get(id).title}</li>)}</ol>
        <div className="row">
          <button className="primary" onClick={onReview}>Turn this into tiers</button>
          <button onClick={onAgain}>New tournament</button>
        </div>
      </div>
    </div>
  );
}

export default function Tournament({ list, act, notify }) {
  const [game, setGame] = useState(() => load(list));
  const [view, setView] = useState(game ? 'stopped' : 'setup');
  const [discard, setDiscard] = useState(false);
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
  // Each finished tournament goes into the hall of champions once.
  const record = (winnerId) => {
    if (game.crowned || !game.startedAt) return;
    const w = byId.get(winnerId);
    crown({ id: w.id, title: w.title, img: w.img, format: game.format, size: ids.length, theme: game.theme || '', at: Date.now() });
    save({ ...game, crowned: true });
  };
  useEffect(() => { if (cup?.champion) record(cup.champion); }, [cup?.champion]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (view !== 'duel') return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.dlg') || e.target.closest?.('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      const r = { arrowleft: 'a', arrowright: 'b', arrowdown: 'tie', s: 'skip' }[k];
      if (r) { e.preventDefault(); choose(r); } else if (k === 'z') undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (view === 'setup' || !game) return <Setup list={list} onStart={(next) => { save(next); setView('duel'); }} />;

  const order = duels ? ranked(ids, game.log).map((o) => ({ id: o.id, low: o.compared < 3 })) : cup.order.map((id) => ({ id }));
  const champion = !duels && cup.champion;
  const skipped = duels ? game.log.length - done : 0;
  return (
    <>
      <p className="cup-status mb-1" role="status">
        <strong>{FORMATS[game.format][0]}</strong>
        {game.theme && ` · ${game.theme}`}
        {game.seeding === 'tiers' && ' · seeded by tiers'}
        {duels ? ` · ${done} of about ${target} choices` : champion ? ' · Finished' : ` · ${cup.match.round}, match ${cup.match.number} of ${cup.match.of}`}
        {skipped > 0 && ` · ${skipped} skipped`}
      </p>
      <progress value={Math.min(done, target)} max={target || 1} aria-label="Tournament progress" />
      <div className="row">
        {view === 'stopped' && !champion && <button className="primary" onClick={() => setView('duel')}>Resume</button>}
        {view === 'duel' && !champion && <button onClick={() => setView('stopped')}>Stop</button>}
        <button disabled={!game.log.length} onClick={undo}><Icon name="undo" /> Undo last choice</button>
        {duels && view !== 'review' && <button disabled={!done} onClick={() => setView('review')}>Review results</button>}
        {view === 'review' && !champion && <button onClick={() => setView('duel')}>Keep choosing</button>}
        <button className="danger" onClick={() => setDiscard(true)}>Discard tournament</button>
      </div>
      {view === 'stopped' && !champion && <p className="muted">Saved on this device.</p>}
      {view === 'duel' && duels && !pair && <p className="panel">That’s enough choices. <button className="primary" onClick={() => setView('review')}>Review results</button></p>}
      {champion && view !== 'review' && <Champion order={cup.order} byId={byId} onReview={() => setView('review')} onAgain={() => { save(null); setView('setup'); }} />}
      {pair && (
        <>
          <Duel pair={pair} byId={byId} onPick={(i) => choose(i ? 'b' : 'a')} />
          {duels && <div className="row center"><button onClick={() => choose('tie')}>Tie (down arrow)</button><button onClick={() => choose('skip')}>Skip (S)</button></div>}
          <p className="muted center">Left and right arrow keys pick a side. {!duels && 'The other one is eliminated.'}</p>
        </>
      )}
      {cup && <Bracket rounds={cup.rounds} byId={byId} />}
      {view === 'review' && (
        <Review list={list} order={order} byId={byId} onApply={(placements) => { if (duels) record(order[0].id); act({ type: 'applyRanking', placements }); notify('Ranking applied. Undo in the Editor reverses it.'); setView('stopped'); }} />
      )}
      {discard && <Confirm title="Discard tournament?" message="Your choices are lost. Your board is not changed." action="Discard" onClose={() => setDiscard(false)} onConfirm={() => { save(null); setView('setup'); }} />}
    </>
  );
}
