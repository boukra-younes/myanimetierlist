import { useEffect, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getAiring, getDetails, getMalFacts, getRelations, toItem } from '../lib/anilist.js';
import { bingeOf, formatBinge, optionalContent } from '../lib/binge.js';
import { locationOf } from '../lib/tierState.js';
import { twinsOf } from '../lib/same.js';
import { Cover } from './AnimeCard.jsx';
import Dialog, { Confirm } from './Dialog.jsx';
import MalControls from './MalControls.jsx';
import SeenIt from './SeenIt.jsx';
import Icon from './Icon.jsx';
import EpisodeRatings from './EpisodeRatings.jsx';
import { Timeline, Tracker } from './Watching.jsx';
import { SameToggle } from './Alternatives.jsx';
import { ListsCard } from './Lists.jsx';
import WatchOrder from './WatchOrder.jsx';
import { Cast, Staff, useShowCredits } from './Credits.jsx';

export const words = (s) => (['TV', 'OVA', 'ONA'].includes(s) ? s : s?.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^Tv\b/, 'TV'));

const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
const LONG = 520; // characters of synopsis shown before "Read more"

function Stat({ label, value, icon, note }) {
  return (
    <div className="d-stat">
      <span className="d-stat-value">{icon && <Icon name={icon} />}{value}</span>
      <span className="d-stat-label">{label}{note && <span className="muted"> · {note}</span>}</span>
    </div>
  );
}

function Synopsis({ text }) {
  const [open, setOpen] = useState(false);
  if (!text) return <p className="muted">No synopsis available.</p>;
  const long = text.length > LONG;
  return (
    <>
      <p className={`d-synopsis${long && !open ? ' clamped' : ''}`}>{text}</p>
      {long && <button className="link d-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : 'Read more'}</button>}
    </>
  );
}

export default function Details({ list, id: startId, watchlist, collections = [], onCollections, queue = [], onQueue, onMove, onSame, onRemove, onPick, onAdd, onLater, onRelatives, onEdit, onFinished, onClose }) {
  const [trail, setTrail] = useState([{ id: startId }]);
  const { id, title: trailTitle } = trail[trail.length - 1];
  const [info, setInfo] = useState({ status: 'loading' });
  const [mal, setMal] = useState(null);
  const credits = useShowCredits(id);
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState(false);
  const [removingSaved, setRemovingSaved] = useState(false);

  useEffect(() => {
    let live = true;
    setInfo({ status: 'loading' });
    setMal(null);
    getDetails(id).then((data) => live && setInfo({ status: 'ok', data }), (e) => live && setInfo({ status: 'error', error: e.message }));
    getMalFacts(id).then((facts) => live && setMal(facts), () => live && setMal({ unavailable: true }));
    return () => { live = false; };
  }, [id, attempt]);

  // Side material next to this show (from our own database of relations) and, for a show still airing, how many episodes are out.
  const [near, setNear] = useState(null);
  const [aired, setAired] = useState(null);
  useEffect(() => {
    let live = true;
    setNear(null);
    getRelations([id]).then((found) => live && setNear(found.find((r) => r.id === id)?.relations ?? []), () => live && setNear([]));
    return () => { live = false; };
  }, [id]);
  const airing = info.data?.id === id ? info.data.airing : null;
  useEffect(() => {
    let live = true;
    setAired(null);
    if (airing && airing !== 'FINISHED') getAiring([id]).then((a) => live && setAired(a[id]?.next ? a[id].next.episode - 1 : null), () => {});
    return () => { live = false; };
  }, [id, airing]);

  const item = list.items[id];
  const data = info.data?.id === id ? info.data : null;
  const show = { ...data, ...item, img: item?.img ?? data?.img };
  const title = item?.title ?? data?.title ?? watchlist[id]?.title ?? trailTitle ?? `#${id}`;
  const here = item && locationOf(list, id);
  const malValue = (v) => (mal?.unavailable ? '–' : mal ? v ?? '–' : '…');
  const kicker = [words(show.format), [words(data?.season), show.year].filter(Boolean).join(' '), data?.episodes && `${data.episodes} episodes`, show.studio].filter(Boolean);
  const facts = [
    ['Format', words(show.format)], ['Episodes', data?.episodes], ['Status', words(data?.airing)],
    ['Season', [words(data?.season), show.year].filter(Boolean).join(' ')], ['Studio', show.studio],
    ['Source', words(data?.source)], ['Length', data?.duration && `${data.duration} min per episode`],
  ].filter(([, v]) => v);
  const tags = data ? [...data.genres, ...data.themes.filter((t) => !data.genres.includes(t))] : show.genres ?? [];
  const backdrop = data?.banner ?? show.img;
  const onList = item || watchlist[id];
  const alternatives = data?.relations.filter((r) => r.type === 'ALTERNATIVE') ?? [];

  // Binge time: the episodes of this show, and with the side material saved in Plan to Watch. MyAnimeList's length stands in
  // when AniList has none.
  const bingeEpisodes = data?.episodes ?? item?.episodes ?? mal?.episodes;
  const bingeLength = data?.duration ?? mal?.duration;
  const binge = bingeOf({ episodes: bingeEpisodes, duration: bingeLength, aired });
  const onPlan = (sid) => list.items[sid]?.status === 'plan_to_watch' || !!watchlist[sid];
  const optional = binge && near ? optionalContent(near, onPlan) : null;
  const progress = item?.status === 'watching' ? item.progress ?? 0 : 0;
  const left = binge && !binge.partial && progress > 0 && progress < binge.episodes ? (binge.episodes - progress) * binge.perEpisode : 0;
  const bingeNote = `${binge?.episodes} ${binge?.episodes === 1 ? 'episode' : 'episodes'} × ${binge?.perEpisode} min${binge?.partial ? ', the episodes aired so far' : ''}`;

  const lockedHere = !!here && !!list.tiers.find((t) => t.id === here)?.locked;
  return (
    <>
    <Dialog title={title} onClose={onClose} className="full details-dialog">
      <div className={`d-hero${data?.banner ? ' has-banner' : ''}`}>
        {backdrop && <img className="d-backdrop" src={backdrop} alt="" aria-hidden="true" decoding="async" />}
        {trail.length > 1 && <button className="d-back" onClick={() => setTrail((t) => t.slice(0, -1))}><Icon name="left" /> Back</button>}
        <div className="d-head">
          <div className="d-poster"><Cover item={{ ...show, title }} /></div>
          <div className="d-ident">
            {kicker.length > 0 && <p className="d-kicker">{kicker.join(' · ')}</p>}
            <p className="d-title" aria-hidden="true">{title}</p>
            {binge && (
              <div className="d-binge" role="group" aria-label="Binge time">
                <span className="binge" title={bingeNote} aria-label={`Binge time ${formatBinge(binge.minutes)}${binge.partial ? ' so far' : ''}`}>
                  <Icon name="sofa" /> {formatBinge(binge.minutes)}{binge.partial && <small> so far</small>}
                </span>
                {optional?.items.length > 0 && (
                  <span className="binge plus" aria-label={`Binge time with ${optional.items.length} optional: ${formatBinge(binge.minutes + optional.minutes)}`}
                    title={`With what you saved in Plan to Watch: ${optional.items.map(({ show, binge: b }) => `${show.title} (${words(show.format)}, ${b.episodes} ${b.episodes === 1 ? 'episode' : 'episodes'} × ${b.perEpisode} min)`).join('; ')}${optional.unknown.length ? `. Length unknown, not counted: ${optional.unknown.map((s) => s.title).join(', ')}` : ''}`}>
                    <Icon name="sofa" /> {formatBinge(binge.minutes + optional.minutes)} <small>with {optional.items.length} optional</small>
                  </span>
                )}
                {left > 0 && <span className="binge left" title={`Episode ${progress} of ${binge.episodes} watched`}>{formatBinge(left)} left</span>}
              </div>
            )}
            {data?.altTitles?.length > 0 && <p className="d-alt">{data.altTitles.slice(0, 3).join(' · ')}</p>}
            <div className="d-stats">
              <Stat label="MAL score" icon="star" value={malValue(mal?.mean)} />
              <Stat label="MAL rank" value={malValue(mal?.rank && `#${mal.rank}`)} />
              <Stat label="Members" value={malValue(mal?.members && compact(mal.members))} />
              {data?.anilistScore && <Stat label="AniList" value={`${data.anilistScore}%`} />}
              {item?.score > 0 && <Stat label="Your score" icon="star" value={item.score} />}
            </div>
            <p className="d-links">
              {data?.trailer && <a className="d-link" href={`https://www.youtube.com/watch?v=${data.trailer}`} target="_blank" rel="noreferrer"><Icon name="play" /> Trailer</a>}
              <a className="d-link" href={`https://myanimelist.net/anime/${id}`} target="_blank" rel="noreferrer"><Icon name="external" /> MyAnimeList</a>
              <a className="d-link" href={`https://anilist.co/search/anime?search=${encodeURIComponent(title)}`} target="_blank" rel="noreferrer"><Icon name="discover" /> Search AniList</a>
            </p>
          </div>
        </div>
      </div>

      <div className="d-body">
        <section className="d-mine d-card" aria-label="On your list">
          <h3 className="d-label">{item ? 'On your list' : watchlist[id] ? 'Saved for later' : 'Not on your list'}</h3>
          {item && <p className="d-status">{STATUS_LABELS[item.status]} · {item.score ? `Your score ${item.score}/10` : 'Not scored'}</p>}
          {item && (onEdit
            ? <div className="row"><MalControls item={item} onEdit={onEdit} /></div>
            : <p className="muted">Log in with MyAnimeList to change status or score.</p>)}
          {item ? (
            <>
              <h4 className="d-sub">Place in</h4>
              <div className="d-tiers">
                {[...list.tiers, { id: 'pool', name: 'Unranked' }].map((t) => (
                  <button key={t.id} disabled={t.locked} aria-current={here === t.id} className={here === t.id ? 'primary' : ''}
                    style={t.color && here !== t.id ? { '--tier': t.color } : undefined} onClick={() => { onMove([id], t.id); onClose(); }}>{t.name}</button>
                ))}
              </div>
              <button onClick={() => { onPick(id); onClose(); }}>Choose a spot</button>
            </>
          ) : <div className="row"><SeenIt disabled={!data} onPick={(status) => onAdd(toItem(data), status)} /></div>}
          {!item && (
            <div className="row">
              <button className="primary" disabled={!data && !watchlist[id]} onClick={() => onLater({ ...show, id, title })}>
                {watchlist[id] ? <><Icon name="check" /> Saved for later</> : 'Watch later'}
              </button>
            </div>
          )}
          {onList && (
            <button onClick={() => onRelatives({ ...show, id, title }, item && item.status !== 'plan_to_watch' ? item.status : null)}>Find sequels and prequels</button>
          )}
          {!item && watchlist[id] && onQueue && (
            <button aria-pressed={queue.includes(id)} onClick={() => onQueue(id, !queue.includes(id))}>
              <Icon name={queue.includes(id) ? 'check' : 'play'} /> {queue.includes(id) ? 'In Up next' : 'Add to Up next'}
            </button>
          )}
          {!item && watchlist[id] && (
            <button className="danger" onClick={() => setRemovingSaved(true)}><Icon name="x" /> Remove from Plan to Watch</button>
          )}
          {item && onRemove && (
            <button className="danger" disabled={lockedHere} title={lockedHere ? 'Unlock its tier first' : undefined} onClick={() => setRemoving(true)}><Icon name="x" /> Remove from list</button>
          )}
        </section>

        <div className="d-main">
          <section className="d-section" aria-label="Synopsis">
            <h3 className="d-label">Story</h3>
            {info.status === 'loading' && <p className="muted" role="status">Loading details…</p>}
            {info.status === 'error' && <p role="alert">{info.error} <button onClick={() => setAttempt((a) => a + 1)}>Retry</button></p>}
            {data && <Synopsis key={id} text={data.synopsis} />}
          </section>
          {item?.status === 'watching' && <div className="d-section"><Tracker item={item} onEdit={onEdit} onFinished={onFinished} /></div>}
          {item && item.status !== 'plan_to_watch' && <div className="d-section"><Timeline item={item} /></div>}
          {!['MOVIE', 'MUSIC'].includes(show.format) && <div className="d-section"><EpisodeRatings key={id} id={id} item={item} /></div>}
          <Cast credits={credits} />
        </div>

        <aside className="d-info">
          {facts.length > 0 && (
            <section className="d-card" aria-label="Facts">
              <h3 className="d-label">Details</h3>
              <dl className="d-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            </section>
          )}
          {data && show.format !== 'MUSIC' && (
            <WatchOrder key={id} root={{ id, title, format: show.format, year: show.year }} list={list} watchlist={watchlist} onOpen={(s) => setTrail((t) => [...t, { id: s.id, title: s.title }])} />
          )}
          {onCollections && onList && <ListsCard lists={collections} id={id} onChange={onCollections} />}
          {data && (
            <section className="d-card" aria-label="Where to watch">
              <h3 className="d-label">Where to watch</h3>
              {data.watch?.length > 0
                ? <ul className="plain d-where">{data.watch.map((w) => <li key={w.site}><a className="d-link" href={w.url} target="_blank" rel="noreferrer"><Icon name="play" /> {w.site} <Icon name="external" /></a></li>)}</ul>
                : <p className="muted">No streaming service is listed for this show.</p>}
              {data.watch?.length > 0 && <p className="muted">From AniList. What is offered depends on your country.</p>}
            </section>
          )}
          <Staff credits={credits} />
          {tags.length > 0 && (
            <section className="d-card" aria-label="Genres and themes">
              <h3 className="d-label">Genres and themes</h3>
              <div className="d-tags">{tags.map((g, i) => <span key={g} className={`tag${data && i >= data.genres.length ? ' theme' : ''}`}>{g}</span>)}</div>
            </section>
          )}
          {item && onSame && alternatives.length > 0 && (
            <section className="d-card" aria-label="Alternative versions">
              <h3 className="d-label">Alternative versions</h3>
              <ul className="plain d-alt-list">
                {alternatives.map((r) => (
                  <li key={r.id}>
                    <span className="d-rel-title">{r.title}</span>
                    {list.items[r.id]
                      ? (
                        <>
                          <span className="muted">{twinsOf(list, id).includes(r.id) ? 'Counts as one item with this show.' : [id, r.id].some((x) => twinsOf(list, x).length > 1) ? 'On your list.' : 'On your list. Same show to you?'}</span>
                          <SameToggle list={list} a={id} b={r.id} act={onSame} />
                        </>
                      )
                      : <span className="muted">Not on your list.</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data?.relations.length > 0 && (
            <section className="d-card" aria-label="Related">
              <h3 className="d-label">Related</h3>
              <ul className="plain d-related">
                {data.relations.map((r) => (
                  <li key={r.id}>
                    <button className="d-rel" onClick={() => setTrail((t) => [...t, { id: r.id, title: r.title }])}>
                      <span className="d-rel-type">{words(r.type)}</span>
                      <span className="d-rel-title">{r.title}</span>
                      <Icon name="right" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data && <p className="muted d-credit">Details from AniList; MAL figures from MyAnimeList.</p>}
        </aside>
      </div>
    </Dialog>
    {removingSaved && (
      <Confirm title={`Remove “${title}” from Plan to Watch${onEdit ? ' and MyAnimeList' : ''}?`} action="Remove" onClose={() => setRemovingSaved(false)} onConfirm={() => { onLater({ ...show, id, title }); onClose(); }}
        message={onEdit
          ? 'It is taken off your Plan to Watch shelf and deleted from your MyAnimeList list. That cannot be undone.'
          : 'It is taken off your Plan to Watch shelf. You are not logged in with MyAnimeList, so its entry there stays.'} />
    )}
    {removing && (
      <Confirm title={`Remove “${title}” from your list${onEdit ? ' and MyAnimeList' : ''}?`} action="Remove from list" onClose={() => setRemoving(false)} onConfirm={() => onRemove({ ...item, title })}
        message={onEdit
          ? 'It comes off your tier list and is deleted from your MyAnimeList, with its status, score and episode count. That cannot be undone: Undo in the Editor only brings it back here.'
          : 'It comes off your tier list. You are not logged in with MyAnimeList, so its entry there stays. You can undo this in the Editor.'} />
    )}
    </>
  );
}
