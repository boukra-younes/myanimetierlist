import { useState } from 'react';
import Swipe from './Swipe.jsx';
import Tournament from './Tournament.jsx';
import Wrapped from './Wrapped.jsx';

const MODES = { tournament: 'Tournament', wrapped: 'Anime Wrapped', swipe: 'Swipe discovery' };

export default function Play({ ws, list, act, onAdd, onDetails, notify }) {
  const [mode, setMode] = useState('tournament');
  return (
    <>
      <h1>Play</h1>
      <span className="segmented" role="group" aria-label="Mode">
        {Object.entries(MODES).map(([k, v]) => <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>{v}</button>)}
      </span>
      <p className="muted">Optional. Your board only changes when you apply or add something.</p>
      {mode === 'tournament' && <Tournament list={list} act={act} notify={notify} />}
      {mode === 'wrapped' && <Wrapped list={list} notify={notify} />}
      {mode === 'swipe' && <Swipe ws={ws} list={list} act={act} onAdd={onAdd} onDetails={onDetails} />}
    </>
  );
}
