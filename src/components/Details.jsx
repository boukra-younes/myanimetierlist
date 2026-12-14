import { useEffect, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getDetails, getMalFacts, toItem } from '../lib/anilist.js';
import { locationOf } from '../lib/tierState.js';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import MalControls from './MalControls.jsx';
import SeenIt from './SeenIt.jsx';
import Icon from './Icon.jsx';
import EpisodeRatings from './EpisodeRatings.jsx';
import { Timeline } from './Watching.jsx';

export const words = (s) => (['TV', 'OVA', 'ONA'].includes(s) ? s : s?.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^Tv\b/, 'TV'));

export default function Details({ list, id: startId, watchlist, onMove, onPick, onAdd, onLater, onRelatives, onEdit, onClose }) {
  const [trail, setTrail] = useState([{ id: startId }]);
  const { id, title: trailTitle } = trail[trail.length - 1];
  const [info, setInfo] = useState({ status: 'loading' });
  const [mal, setMal] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setInfo({ status: 'loading' });
    setMal(null);
    getDetails(id).then((data) => live && setInfo({ status: 'ok', data }), (e) => live && setInfo({ status: 'error', error: e.message }));
    getMalFacts(id).then((facts) => live && setMal(facts), () => live && setMal({ unavailable: true }));
    return () => { live = false; };
  }, [id, attempt]);

  const item = list.items[id];
  const data = info.data?.id === id ? info.data : null;
  const show = { ...data, ...item, img: item?.img ?? data?.img };
  const title = item?.title ?? data?.title ?? watchlist[id]?.title ?? trailTitle ?? `#${id}`;
  const here = item && locationOf(list, id);
  const malValue = (v) => (mal?.unavailable ? 'unavailable' : mal ? v ?? 'unknown' : '…');
  const facts = [
    ['Format', words(show.format)], ['Episodes', data?.episodes], ['Airing', words(data?.airing)],
    ['Season', [words(data?.season), show.year].filter(Boolean).join(' ')], ['Studio', show.studio],
    ['Source', words(data?.source)], ['Duration', data?.duration && `${data.duration} min per episode`],
    ['MAL score', malValue(mal?.mean)], ['MAL rank', malValue(mal?.rank && `#${mal.rank}`)], ['MAL members', malValue(mal?.members?.toLocaleString())],
    ['AniList score', data?.anilistScore && `${data.anilistScore}%`],
  ].filter(([, v]) => v);

  return (
    <Dialog title={title} onClose={onClose} className="full">
      {trail.length > 1 && <button onClick={() => setTrail((t) => t.slice(0, -1))}><Icon name="left" /> Back</button>}
      <div className="details">
        <div className="poster"><Cover item={{ ...show, title }} /></div>
        <div>
          {data?.altTitles?.length > 0 && <p className="muted">{data.altTitles.slice(0, 3).join(' · ')}</p>}
          <p>{item ? `${STATUS_LABELS[item.status]} · ${item.score ? `Your score ${item.score}/10` : 'Not scored'}` : 'Not in this list'}</p>
          {item && (onEdit
            ? <div className="row"><MalControls item={item} onEdit={onEdit} /></div>
            : <p className="muted">Log in with MyAnimeList to change status or score.</p>)}
          {item ? (
            <>
              <h3>Place in</h3>
              <div className="row">
                {[...list.tiers, { id: 'pool', name: 'Unranked' }].map((t) => (
                  <button key={t.id} disabled={t.locked} aria-current={here === t.id} className={here === t.id ? 'primary' : ''} onClick={() => { onMove([id], t.id); onClose(); }}>{t.name}</button>
                ))}
                <button onClick={() => { onPick(id); onClose(); }}>Choose a spot</button>
              </div>
            </>
          ) : <div className="row"><SeenIt disabled={!data} onPick={(status) => onAdd(toItem(data), status)} /></div>}
          {!item && (
            <div className="row">
              <button className="primary" disabled={!data && !watchlist[id]} onClick={() => onLater({ ...show, id, title })}>
                {watchlist[id] ? <><Icon name="check" /> Saved for later</> : 'Watch later'}
              </button>
            </div>
          )}
          {(item || watchlist[id]) && (
            <div className="row">
              <button onClick={() => onRelatives({ ...show, id, title }, item && item.status !== 'plan_to_watch' ? item.status : null)}>Find sequels and prequels</button>
            </div>
          )}
          <p>
            <a href={`https://myanimelist.net/anime/${id}`} target="_blank" rel="noreferrer">MyAnimeList</a>{' · '}
            <a href={`https://anilist.co/search/anime?search=${encodeURIComponent(title)}`} target="_blank" rel="noreferrer">Search AniList</a>
          </p>
        </div>
      </div>
      {item && item.status !== 'plan_to_watch' && <Timeline item={item} />}
      {!['MOVIE', 'MUSIC'].includes(show.format) && <EpisodeRatings key={id} id={id} item={item} />}
      <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {info.status === 'loading' && <p role="status">Loading details…</p>}
      {info.status === 'error' && <p role="alert">{info.error} <button onClick={() => setAttempt((a) => a + 1)}>Retry</button></p>}
      {data && (
        <>
          <div className="row">{[...data.genres, ...data.themes].map((g) => <span key={g} className="tag">{g}</span>)}</div>
          <h3>Synopsis</h3>
          <p className="synopsis">{data.synopsis ?? 'No synopsis available.'}</p>
          {data.relations.length > 0 && (
            <>
              <h3>Related</h3>
              <ul className="plain">
                {data.relations.map((r) => <li key={r.id}>{words(r.type)}: <button className="link" onClick={() => setTrail((t) => [...t, { id: r.id, title: r.title }])}>{r.title}</button></li>)}
              </ul>
            </>
          )}
          <p className="muted">Details from AniList; MAL figures from MyAnimeList.</p>
        </>
      )}
    </Dialog>
  );
}
