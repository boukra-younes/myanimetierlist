import { useEffect, useState } from 'react';
import { distribute, nextPair, ranked, targetFor } from '../lib/tournament.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { Confirm } from './Dialog.jsx';

const load = (listId) => { try { return JSON.parse(pref.get(`tournament:${listId}`)); } catch { return null; } };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function Setup({ list, onStart }) {
  const [scope, setScope] = useState('pool');
  const [max, setMax] = useState(32);
  const locked = new Set(list.tiers.filter((t) => t.locked).flatMap((t) => t.items));
  const ids = (scope === 'pool' ? list.pool : scope === 'all' ? Object.keys(list.items) : list.tiers.find((t) => t.id === scope)?.items ?? [])
    .filter((id) => !locked.has(id));
  const n = Math.min(ids.length, Math.max(2, max || 2));
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); onStart(shuffle([...ids]).slice(0, n)); }}>
      <h2>New tournament</h2>
      <div className="row">
        <label>Rank{' '}
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="pool">Unranked only</option>
            <option value="all">Everything</option>
            {list.tiers.filter((t) => !t.locked).map((t) => <option key={t.id} value={t.id}>Tier {t.name}</option>)}
          </select>
        </label>
        <label>At most{' '}<input type="number" min="2" max="500" value={max} onChange={(e) => setMax(Math.min(500, Number(e.target.value)))} /> shows</label>
      </div>
      <p className="muted">{ids.length < 2 ? 'This needs at least 2 shows outside locked tiers.' : `${n} shows, about ${targetFor(n)} choices.`}</p>
      <button className="primary" disabled={ids.length < 2}>Start</button>
    </form>
  );
}

function Review({ list, game, onApply }) {
  const open = list.tiers.filter((t) => !t.locked);
  const [shape, setShape] = useState('even');
  const [chosen, setChosen] = useState(() => new Set(open.map((t) => t.id)));
  const order = ranked(game.ids, game.log);
  const tierIds = open.filter((t) => chosen.has(t.id)).map((t) => t.id);
  const plan = tierIds.length ? distribute(order.map((o) => o.id), tierIds, shape) : {};
  const unsure = order.filter((o) => o.compared < 3).length;
  return (
    <div className="panel">
      <h2>Review before applying</h2>
      {unsure > 0 && <p className="warning">{unsure} show(s) were compared fewer than 3 times (marked “low confidence”). Keep choosing for a better result.</p>}
      <div className="row">
        <label>Spread{' '}<select value={shape} onChange={(e) => setShape(e.target.value)}><option value="even">Evenly</option><option value="pyramid">Pyramid (few at the top)</option></select></label>
        {open.map((t) => (
          <label key={t.id}><input type="checkbox" checked={chosen.has(t.id)} onChange={() => setChosen((c) => { const next = new Set(c); if (!next.delete(t.id)) next.add(t.id); return next; })} /> {t.name}</label>
        ))}
      </div>
      {tierIds.map((id) => (
        <div key={id}>
          <h3>{list.tiers.find((t) => t.id === id).name}</h3>
          <ol className="plain">
            {plan[id].map((showId) => <li key={showId}>{list.items[showId]?.title} {order.find((o) => o.id === showId).compared < 3 && <span className="tag">low confidence</span>}</li>)}
          </ol>
        </div>
      ))}
      <button className="primary" disabled={!tierIds.length} onClick={() => onApply(plan)}>Apply to my board</button>
      <p className="muted">Applying is one step you can undo. Locked tiers are not touched.</p>
    </div>
  );
}

export default function Tournament({ list, act, notify }) {
  const [game, setGame] = useState(() => load(list.id));
  const [view, setView] = useState(game ? 'stopped' : 'setup');
  const [discard, setDiscard] = useState(false);
  const save = (next) => { setGame(next); pref.set(`tournament:${list.id}`, JSON.stringify(next)); };

  const ids = game?.ids.filter((id) => list.items[id]) ?? [];
  const pair = view === 'duel' ? nextPair(ids, game.log) : null;
  const choose = (r) => pair && save({ ...game, log: [...game.log, { a: pair[0], b: pair[1], r }] });
  const undo = () => game.log.length && save({ ...game, log: game.log.slice(0, -1) });

  useEffect(() => {
    if (view !== 'duel') return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea')) return;
      const r = { arrowleft: 'a', arrowright: 'b', arrowdown: 'tie', s: 'skip' }[e.key.toLowerCase()];
      if (r) { e.preventDefault(); choose(r); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (view === 'setup') return <Setup list={list} onStart={(picked) => { save({ ids: picked, log: [] }); setView('duel'); }} />;

  const done = game.log.filter((c) => c.r !== 'skip').length;
  const skipped = game.log.length - done;
  const target = targetFor(ids.length);
  const finished = view === 'duel' && (!pair || done >= target);
  return (
    <>
      <p role="status">{done} of about {target} choices{skipped > 0 && ` · ${skipped} skipped`}</p>
      <progress value={Math.min(done, target)} max={target || 1} aria-label="Tournament progress" />
      <div className="row">
        {view === 'stopped' && <button className="primary" onClick={() => setView('duel')}>Resume</button>}
        {view === 'duel' && <button onClick={() => setView('stopped')}>Stop</button>}
        <button disabled={!game.log.length} onClick={undo}>Undo last choice</button>
        {view !== 'review' && <button disabled={!done} onClick={() => setView('review')}>Review results</button>}
        {view === 'review' && <button onClick={() => setView('duel')}>Keep choosing</button>}
        <button className="danger" onClick={() => setDiscard(true)}>Discard tournament</button>
      </div>
      {view === 'stopped' && <p className="muted">Saved on this device.</p>}
      {view === 'duel' && finished && <p className="panel">That’s enough choices. <button className="primary" onClick={() => setView('review')}>Review results</button></p>}
      {view === 'duel' && pair && !finished && (
        <>
          <div className="duel">
            {pair.map((id, i) => (
              <button key={id} onClick={() => choose(i ? 'b' : 'a')} aria-label={`Pick ${list.items[id].title}`}>
                <span className="poster"><Cover item={list.items[id]} /></span>
                <strong>{list.items[id].title}</strong>
              </button>
            ))}
          </div>
          <div className="row center"><button onClick={() => choose('tie')}>Tie (down arrow)</button><button onClick={() => choose('skip')}>Skip (S)</button></div>
          <p className="muted center">The left and right arrow keys pick a side.</p>
        </>
      )}
      {view === 'review' && (
        <Review list={list} game={{ ...game, ids }} onApply={(placements) => { act({ type: 'applyRanking', placements }); notify('Ranking applied. Undo in the Editor reverses it.'); setView('stopped'); }} />
      )}
      {discard && <Confirm title="Discard tournament?" message="Your choices are lost. Your board is not changed." action="Discard" onClose={() => setDiscard(false)} onConfirm={() => { save(null); setView('setup'); }} />}
    </>
  );
}
