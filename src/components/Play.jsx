import { lazy, Suspense, useEffect } from 'react';
import { PAGE_TITLE } from '../lib/ui.js';
import { currentStreak } from '../lib/games.js';
import { gameRecords } from '../lib/profile.js';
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

/** The best results of the games so far. */
function Records() {
  const r = gameRecords((k) => pref.get(k));
  let streak = 0;
  try { streak = currentStreak(JSON.parse(pref.get('daily'))); } catch { /* never played */ }
  const rows = [
    ['Tournaments won', r.champions], ['Daily pick streak', streak, 'going now'], ['Best daily streak', r.daily, r.daily === 1 ? 'day' : 'days'], ['Blind ranking', r.blind && `${r.blind}%`, 'match with your tiers'],
    ['Higher or lower', r.higherLower, 'best streak'], ['Episode duel', r.episodes, 'best score'], ['Guess the anime', r.guess, 'best points'],
  ].filter(([, value]) => value);
  if (!rows.length) return null;
  return (
    <section aria-label="Your records">
      <h2>Your records</h2>
      <ul className="tiles max-[600px]:grid-cols-2">
        {rows.map(([label, value, note]) => <li key={label} className="panel"><span className="muted">{label}</span><strong>{value}</strong>{note && <small className="muted">{note}</small>}</li>)}
      </ul>
    </section>
  );
}

const known = (key) => GAMES.some((g) => g.key === key);

/** `game`: the game in the address (/play/daily). `onGame(key, replace)` goes to one, or back to all of them. */
export default function Play({ game: address, onGame, list, act, notify }) {
  const game = GAMES.find((g) => g.key === address);
  const open = (key) => { pref.set('play-game', key ?? ''); onGame(key); };
  useEffect(() => { // coming to Play goes back into the game that was open
    const last = pref.get('play-game');
    if (address) { if (known(address)) pref.set('play-game', address); } else if (known(last)) onGame(last, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!game) {
    return (
      <>
        <h1 className={PAGE_TITLE}>Play</h1>
        <p className="muted">Optional. Your board only changes when you apply or place something.</p>
        <ul className="plain game-grid grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-3 my-4">
          {GAMES.map((g) => (
            <li key={g.key}>
              <button className="size-full grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 content-start text-left p-4 rounded-card bg-surface enabled:hover:border-accent [&_strong]:text-[1.05rem] [&_.muted]:text-[.85rem] [&_.muted]:leading-[1.4]" onClick={() => open(g.key)}>
                <span className="row-span-2 grid place-items-center size-11 rounded-[14px] bg-accent/16 text-accent [&_svg]:size-[22px]"><Icon name={g.icon} /></span>
                <strong>{g.name}</strong>
                <span className="muted">{g.about}</span>
              </button>
            </li>
          ))}
        </ul>
        <Records />
      </>
    );
  }
  const { Game } = game;
  return (
    <>
      <div className="[&_h1]:flex [&_h1]:items-center [&_h1]:gap-2.5 [&_h1]:mt-2 [&_h1]:mb-0.5 [&_h1_svg]:size-[26px] [&_h1_svg]:text-accent [&_.link]:inline-flex [&_.link]:items-center [&_.link]:gap-1.5 [&_.link]:pl-0">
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
