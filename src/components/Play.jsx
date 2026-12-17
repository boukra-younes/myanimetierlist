import { lazy, Suspense, useState } from 'react';
import { pref } from '../lib/storage.js';
import Icon from './Icon.jsx';
import Tournament from './Tournament.jsx';
import Wrapped from './Wrapped.jsx';

const load = (name) => lazy(() => import('./Games.jsx').then((m) => ({ default: m[name] })));

const GAMES = [
  { key: 'tournament', name: 'Tournament', icon: 'trophy', about: 'Knockout or ranking duels, with themes and a hall of champions.', Game: Tournament },
  { key: 'daily', name: 'Daily pick', icon: 'seasonal', about: 'One unranked show a day. Place it and keep your streak.', Game: load('Daily') },
  { key: 'blind', name: 'Blind ranking', icon: 'sort', about: 'Rank shows as they appear, without seeing what comes next.', Game: load('Blind') },
  { key: 'higher', name: 'Higher or lower', icon: 'stats', about: 'Guess which show MyAnimeList users rate higher.', Game: load('HigherLower') },
  { key: 'crowd', name: 'You vs the crowd', icon: 'user', about: 'Did MyAnimeList users score it higher or lower than you?', Game: load('Crowd') },
  { key: 'guess', name: 'Guess the anime', icon: 'discover', about: 'Name the show from a blurred cover or its synopsis.', Game: load('Guess') },
  { key: 'episodes', name: 'Episode duel', icon: 'film', about: 'Which of two episodes you watched did IMDb rate higher?', Game: load('EpisodeDuel') },
  { key: 'wrapped', name: 'Anime Wrapped', icon: 'star', about: 'Your year so far, or any month, ready to share.', Game: Wrapped },
];

export default function Play({ list, act, notify }) {
  const [mode, setMode] = useState(() => (GAMES.some((g) => g.key === pref.get('play-game')) ? pref.get('play-game') : null));
  const open = (key) => { setMode(key); pref.set('play-game', key ?? ''); };
  const game = GAMES.find((g) => g.key === mode);
  if (!game) {
    return (
      <>
        <h1>Play</h1>
        <p className="muted">Optional. Your board only changes when you apply or place something.</p>
        <ul className="plain game-grid">
          {GAMES.map((g) => (
            <li key={g.key}>
              <button className="game-tile" onClick={() => open(g.key)}>
                <span className="game-icon"><Icon name={g.icon} /></span>
                <strong>{g.name}</strong>
                <span className="muted">{g.about}</span>
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  }
  const { Game } = game;
  return (
    <>
      <div className="game-head">
        <button className="link" onClick={() => open(null)}><Icon name="left" /> All games</button>
        <h1><Icon name={game.icon} /> {game.name}</h1>
        <p className="muted">{game.about}</p>
      </div>
      <Suspense fallback={<p className="muted" role="status">Loading…</p>}>
        <Game key={game.key} list={list} act={act} notify={notify} />
      </Suspense>
    </>
  );
}
