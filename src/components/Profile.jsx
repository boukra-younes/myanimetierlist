import { useEffect, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { download } from '../lib/download.js';
import { collection, uniqueItems } from '../lib/stats.js';
import { Cover } from './AnimeCard.jsx';
import { Face } from './Avatar.jsx';
import Icon from './Icon.jsx';

const TITLES = [[500, 'Living legend'], [250, 'Connoisseur'], [100, 'Veteran'], [50, 'Regular'], [10, 'Explorer'], [0, 'Newcomer']];

/** With `onPick`, each row opens those shows in the Library. */
function Bars({ rows, onPick }) {
  const top = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="plain bars">
      {rows.map((r) => {
        const inner = <><span>{r.label ?? r.key}</span><i style={{ width: `${(r.count / top) * 100}%` }} /><b>{r.count}</b></>;
        return <li key={r.key}>{onPick && r.count > 0 ? <button onClick={() => onPick(r.key)} aria-label={`Show ${r.label ?? r.key} in the Library, ${r.count}`}>{inner}</button> : inner}</li>;
      })}
    </ul>
  );
}

/** A short text of one's taste, to paste anywhere. */
function summary(name, items, best, stats) {
  return [
    `${name}: ${items.length} anime${stats.average ? `, average score ${stats.average.toFixed(1)}` : ''}`,
    best.length > 0 && `Top tier: ${best.slice(0, 5).map((i) => i.title).join(', ')}`,
    stats.genres.length > 0 && `Favourite genres: ${stats.genres.slice(0, 3).map((g) => g.key).join(', ')}`,
  ].filter(Boolean).join('\n');
}

function Posters({ items, onDetails }) {
  return (
    <ul className="posters">
      {items.map((item) => (
        <li key={item.id}>
          <button onClick={() => onDetails(item.id)} aria-label={`Details of ${item.title}`} title={item.title}><Cover item={item} /></button>
        </li>
      ))}
    </ul>
  );
}

export default function Profile({ ws, list, user, badge, notify, onDetails, onOpenList, onShortcuts, onLogout, onSignIn, onGo, onDrill, onSync }) {
  const [mal, setMal] = useState(null);
  useEffect(() => {
    if (!user) return undefined;
    let live = true;
    fetch('/api/me?profile=1').then(async (res) => {
      const body = await res.json().catch(() => null);
      if (live) setMal(res.ok && body?.name ? body : { error: body?.error ?? 'MyAnimeList details are unavailable' });
    }, () => live && setMal({ error: 'You are offline' }));
    return () => { live = false; };
  }, [user]);

  const lists = Object.values(ws.lists);
  const items = uniqueItems(lists);
  const stats = collection(items);
  const byId = new Map(items.map((i) => [i.id, i]));
  const ranked = new Set(lists.flatMap((l) => l.tiers.flatMap((t) => t.items)));
  const best = [...new Set(lists.flatMap((l) => l.tiers[0]?.items ?? []))].map((id) => byId.get(id)).filter(Boolean);
  const recent = lists.flatMap((l) => l.tiers.flatMap((t) => t.items.map((id) => l.items[id]))).filter((i) => i.rankedAt)
    .sort((a, b) => b.rankedAt - a.rankedAt).filter((i, n, all) => all.findIndex((x) => x.id === i.id) === n).slice(0, 12);
  const later = Object.values(ws.watchlist).sort((a, b) => b.at - a.at);
  const title = TITLES.find(([n]) => items.length >= n)[1];
  const badges = [
    ['First steps', 'Rank your first show', ranked.size, 1],
    ['Tier master', 'Rank 100 shows', ranked.size, 100],
    ['Collector', 'Have 250 shows', items.length, 250],
    ['Critic', 'Score 50 shows', stats.scored, 50],
    ['All-rounder', 'Watch 12 genres', stats.genres.length, 12],
    ['Time traveller', 'Watch 4 decades', stats.decades.length, 4],
    ['Planner', 'Save 10 for later', later.length, 10],
    ['Curator', 'Make 3 tier lists', lists.length, 3],
  ];
  const s = mal?.statistics;
  // A third value makes the tile a way in.
  const tiles = (entries) => (
    <ul className="tiles">
      {entries.map(([label, value, open]) => {
        const inner = <><strong>{value}</strong><span className="muted">{label}</span></>;
        return <li key={label} className="panel">{open ? <button onClick={open}>{inner}</button> : inner}</li>;
      })}
    </ul>
  );
  const here = Object.values(list.items);
  const inTier = new Set(list.tiers.flatMap((t) => t.items));
  const unranked = here.filter((i) => !inTier.has(i.id)).length;
  const unscored = here.filter((i) => i.status === 'completed' && !i.score).length;
  const todo = [
    !here.length && ['Your list is empty', 'Bring in the shows you have watched.', 'Open the editor', () => onGo('editor')],
    unranked > 0 && [`${unranked} unranked`, 'A tournament sorts them quickly.', 'Play a tournament', () => onGo('play')],
    unscored > 0 && [`${unscored} finished without a score`, 'Scores make your recommendations better.', 'Score them', () => onDrill({ score: 'none', status: 'completed' })],
    later.length > 0 && [`${later.length} waiting to be watched`, `Next up: ${later[0].title}`, 'See the queue', () => onDrill({ status: 'plan_to_watch' })],
    ['Find something new', 'Swipe through picks made for you.', 'Start swiping', () => onGo('discover')],
  ].filter(Boolean).slice(0, 4);
  const share = () => navigator.clipboard.writeText(summary(user?.name ?? 'My anime', items, best, stats))
    .then(() => notify('Summary copied. Paste it anywhere.'), () => notify('This browser would not let the site copy', true));

  return (
    <div className="profile">
      <header className="panel profile-head">
        <Face user={user} />
        <div>
          <h1>{user?.name ?? 'Guest'}</h1>
          <p><span className="match">{title}</span> <span className="muted">{badge}</span></p>
          {mal?.joined && <p className="muted">On MyAnimeList since {new Date(mal.joined).getFullYear()}{mal.location && ` · ${mal.location}`}</p>}
        </div>
        <div className="row">
          {user && <a href={`https://myanimelist.net/profile/${encodeURIComponent(user.name)}`} target="_blank" rel="noreferrer">MyAnimeList profile <Icon name="external" /></a>}
          {onSync && <button onClick={onSync}><Icon name="refresh" /> Sync now</button>}
          <button disabled={!items.length} onClick={share}><Icon name="copy" /> Copy my summary</button>
          <button onClick={() => download('anime-tier-list-backup.json', JSON.stringify(ws))}>Download my data</button>
          <button onClick={onShortcuts}>Keyboard shortcuts</button>
          {user ? <button onClick={onLogout}>Log out</button> : <button className="primary" onClick={onSignIn}>Log in</button>}
        </div>
      </header>

      <section aria-label="What next">
        <h2>What next</h2>
        <ul className="todo">
          {todo.map(([head, about, action, run]) => (
            <li key={head} className="panel"><strong>{head}</strong><span className="muted">{about}</span><button onClick={run}>{action}</button></li>
          ))}
        </ul>
      </section>

      {user && !mal && <p role="status" className="muted">Loading your MyAnimeList details…</p>}
      {mal?.error && <p className="warning">{mal.error}</p>}
      {s && (
        <section aria-label="MyAnimeList">
          <h2>On MyAnimeList</h2>
          {tiles([['Days watched', s.days], ['Episodes', s.episodes], ['Mean score', s.meanScore || '–'], ['Shows', s.items], ['Rewatched', s.rewatched]])}
          <div className="panel"><Bars rows={Object.entries(STATUS_LABELS).map(([key, label]) => ({ key, label, count: s.statuses[key] ?? 0 }))} /></div>
        </section>
      )}

      <section aria-label="Your collection">
        <h2>Your collection here</h2>
        {tiles([
          ['Anime', items.length, () => onDrill({})], ['Ranked', ranked.size, () => onDrill({ ranked: 'yes' })],
          ['Average score', stats.average?.toFixed(1) ?? '–'], ['Tier lists', lists.length, () => onGo('lists')],
          ['Saved for later', later.length, () => onDrill({ status: 'plan_to_watch' })],
        ])}
        <p className="muted">Choose a number or a bar to see those shows in “{list.title}”.</p>
      </section>

      {best.length > 0 && <section aria-label="Hall of fame"><h2>Hall of fame <span className="muted">your top tier</span></h2><Posters items={best.slice(0, 24)} onDetails={onDetails} /></section>}
      {recent.length > 0 && <section aria-label="Recently ranked"><h2>Recently ranked</h2><Posters items={recent} onDetails={onDetails} /></section>}
      {later.length > 0 && <section aria-label="Up next"><h2>Up next</h2><Posters items={later.slice(0, 12)} onDetails={onDetails} /></section>}

      <div className="tool-grid">
        {stats.genres.length > 0 && <section className="panel"><h2>Favourite genres</h2><Bars rows={stats.genres.slice(0, 8)} onPick={(genre) => onDrill({ genre })} /></section>}
        {stats.studios.length > 0 && <section className="panel"><h2>Favourite studios</h2><Bars rows={stats.studios.slice(0, 8)} onPick={(studio) => onDrill({ studio })} /></section>}
        {stats.scored > 0 && <section className="panel"><h2>How you score</h2><Bars rows={[...stats.histogram].reverse()} onPick={(n) => onDrill({ score: `=${n}` })} /></section>}
        {stats.decades.length > 0 && <section className="panel"><h2>Eras</h2><Bars rows={stats.decades.map((d) => ({ ...d, label: `${d.key}s` }))} onPick={(decade) => onDrill({ decade: String(decade) })} /></section>}
      </div>

      <section aria-label="Achievements">
        <h2>Achievements <span className="muted">{badges.filter(([, , have, need]) => have >= need).length} of {badges.length}</span></h2>
        <ul className="badges-grid">
          {badges.map(([name, how, have, need]) => (
            <li key={name} className={`panel${have >= need ? ' earned' : ''}`}>
              <strong><Icon name={have >= need ? 'star' : 'starOutline'} /> {name}</strong>
              <span className="muted">{how}</span>
              <progress value={Math.min(have, need)} max={need} aria-label={name} />
              <small>{Math.min(have, need)} / {need}</small>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Your lists">
        <h2>Your lists</h2>
        <ul className="plain">
          {lists.map((l) => <li key={l.id} className="row"><strong>{l.title}</strong> <span className="muted">{Object.keys(l.items).length} anime</span> <button onClick={() => onOpenList(l.id)}>Open</button></li>)}
        </ul>
      </section>
    </div>
  );
}
