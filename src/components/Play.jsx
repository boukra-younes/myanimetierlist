import { useState } from 'react';
import Tournament from './Tournament.jsx';
import Wrapped from './Wrapped.jsx';

const MODES = { tournament: 'Tournament', wrapped: 'Anime Wrapped' };

export default function Play({ list, act, notify }) {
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
    </>
  );
}
