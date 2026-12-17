import { useState } from 'react';
import { compareLists, matchWords, MIN_PAIRS } from '../lib/compare.js';
import { fetchMalList } from '../lib/mal.js';
import { Cover } from './AnimeCard.jsx';

const USERNAME = /^[A-Za-z0-9_-]{2,16}$/;

function Shows({ title, note, rows, onDetails, pair }) {
  if (!rows.length) return null;
  return (
    <div className="cmp-col">
      <h3>{title}</h3>
      {note && <p className="muted">{note}</p>}
      <ul className="plain cmp-list">
        {rows.map((r) => {
          const item = pair ? r.item : r;
          return (
            <li key={item.id}>
              <button className="cmp-row" onClick={() => onDetails(item.id)}>
                <span className="thumb"><Cover item={item} /></span>
                <span className="cmp-title">{item.title}</span>
                <span className="muted">{pair ? `You ${r.mine} · them ${r.theirs}` : `Scored ${item.score}`}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Another person's public MyAnimeList list against this one: shared favourites, disagreements, what to swap. */
export default function Compare({ items, saved, onDetails }) {
  const [name, setName] = useState('');
  const [state, setState] = useState({ status: 'idle' });
  const run = async (e) => {
    e.preventDefault();
    const who = name.trim();
    if (!USERNAME.test(who)) return setState({ status: 'error', message: 'A MyAnimeList username has 2 to 16 letters, numbers, dashes or underscores.' });
    setState({ status: 'loading', message: 'Loading their list…' });
    try {
      const theirs = await fetchMalList(who, (message) => setState({ status: 'loading', message }));
      setState({ status: 'ready', who, result: compareLists(items, theirs, saved) });
    } catch (error) { setState({ status: 'error', message: error.message }); }
  };
  const { result, who } = state;
  return (
    <>
      <form className="row" onSubmit={run}>
        <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Their MyAnimeList username" aria-label="Friend's MyAnimeList username" />
        <button className="primary" disabled={!name.trim() || state.status === 'loading'}>{state.status === 'loading' ? 'Comparing…' : 'Compare'}</button>
      </form>
      <p className="muted">Works with any public MyAnimeList list. Nothing about them is saved.</p>
      {state.status === 'loading' && <p className="muted" role="status">{state.message}</p>}
      {state.status === 'error' && <p className="warn-text" role="alert">{state.message}</p>}
      {result && (
        <div className="cmp" aria-label={`You and ${who}`}>
          <div className="panel cmp-head">
            {result.match === null
              ? <><strong className="cmp-num">–</strong><span>{result.pairs < MIN_PAIRS ? `Only ${result.pairs} shared and scored shows. ${MIN_PAIRS} are needed for a taste match.` : ''}</span></>
              : <><strong className="cmp-num">{result.match}%</strong><span><strong>{matchWords(result.match)}</strong><br /><span className="muted">from {result.pairs} shows you both scored</span></span></>}
            <span className="muted">You both watched {result.shared} · you {result.mineCount} · {who} {result.theirCount}</span>
          </div>
          <div className="cmp-grid">
            <Shows title="You both love" rows={result.bothLove} pair onDetails={onDetails} />
            <Shows title="Furthest apart" note="Scores at least 3 points apart." rows={result.apart} pair onDetails={onDetails} />
            <Shows title={`${who} loved, you have not seen`} rows={result.forMe} onDetails={onDetails} />
            <Shows title={`You loved, ${who} has not seen`} rows={result.forThem} onDetails={onDetails} />
          </div>
          {!result.bothLove.length && !result.apart.length && !result.forMe.length && !result.forThem.length && <p className="muted">Nothing stands out yet.</p>}
        </div>
      )}
    </>
  );
}
