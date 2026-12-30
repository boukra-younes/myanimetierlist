import { useEffect, useState } from 'react';
import { CARD, LABEL, LINK, SECTION, SUB, TAGS } from '../lib/ui.js';
import { STATUS_LABELS } from '../../shared/schema.js';
import { prepareFamily } from '../lib/family.js';
import { getAiring, getDetails, getMalFacts, getRelations, toItem } from '../lib/anilist.js';
import { bingeOf, formatBinge, optionalContent } from '../lib/binge.js';
import { allOf, partsNote } from '../lib/seasons.js';
import { useStories } from '../lib/useStories.js';
import { locationOf } from '../lib/tierState.js';
import { twinsOf } from '../lib/same.js';
import { Cover } from './AnimeCard.jsx';
import DetailPage from './DetailPage.jsx';
import Dialog, { Confirm } from './Dialog.jsx';
import MalControls from './MalControls.jsx';
import SeenIt from './SeenIt.jsx';
import Icon from './Icon.jsx';
import { words } from '../lib/words.js';
import { lazyPage } from '../lib/lazyPage.jsx';
import { NOT_LOGGED_IN, useSites } from '../lib/sites.js';
import { Timeline, Tracker } from './Watching.jsx';
import { SameToggle } from './Alternatives.jsx';
import { ListsCard } from './Lists.jsx';
import WatchOrder from './WatchOrder.jsx';
import { Cast, Staff, useShowCredits } from './Credits.jsx';

const Poster = lazyPage(() => import('./Poster.jsx'));
const EpisodeRatings = lazyPage(() => import('./EpisodeRatings.jsx')); // brings the chart library along


const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
const LONG = 520; // characters of synopsis shown before "Read more"
const DIALOG = 'full w-[min(1140px,calc(100vw-40px))] max-w-none max-h-[calc(100dvh-40px)] p-0 overflow-auto bg-surface [backdrop-filter:none] [&_.dialog-body]:p-0 [&_.dialog-body]:relative [&_.dialog-body>header]:absolute [&_.dialog-body>header]:top-3.5 [&_.dialog-body>header]:right-3.5 [&_.dialog-body>header]:z-4 [&_.dialog-body>header_h2]:sr-only [&_.dialog-body>header_button]:bg-black/45 [&_.dialog-body>header_button]:text-white [&_.dialog-body>header_button]:border-transparent [&_.dialog-body>header_button]:backdrop-blur-[8px] max-tab:w-full max-tab:max-w-full max-tab:h-dvh max-tab:max-h-dvh max-tab:m-0 max-tab:border-0 max-tab:rounded-none max-tab:[&_.dialog-body]:pt-[calc(16px+env(safe-area-inset-top))]';
// As a page it is a card as wide as the page; on phones it reaches the screen's edges.
const PAGE = 'mx-auto w-full max-w-[1140px] overflow-clip rounded-3xl border border-line bg-surface max-tab:-mt-2.5 max-tab:-mx-(--edge) max-tab:w-[calc(100%+var(--edge)*2)] max-tab:max-w-none max-tab:rounded-none max-tab:border-0';

function Stat({ label, value, icon, note }) {
  return (
    <div className="grid gap-0.5 min-w-[92px] px-3.5 py-2.5 rounded-[14px] bg-[color-mix(in_srgb,var(--raised)_75%,transparent)] border border-line max-tab:min-w-[68px] max-tab:px-2 max-tab:py-2 max-tab:[&>span]:whitespace-nowrap">
      <span className="inline-flex items-center gap-[5px] text-[1.15rem] max-tab:text-[1rem] font-bold tabular-nums [&_svg]:size-[.85em] [&_svg]:text-[#e8a400]">{icon && <Icon name={icon} />}{value}</span>
      <span className="text-[.74rem] text-muted">{label}{note && <span className="muted"> · {note}</span>}</span>
    </div>
  );
}

function Synopsis({ text }) {
  const [open, setOpen] = useState(false);
  if (!text) return <p className="muted">No synopsis available.</p>;
  const long = text.length > LONG;
  return (
    <>
      <p className={`mt-2.5 mb-0 whitespace-pre-line text-[1.02rem] leading-[1.75] max-w-[70ch] ${long && !open ? 'line-clamp-7' : ''}`}>{text}</p>
      {long && <button className="link mt-1.5 font-semibold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : 'Read more'}</button>}
    </>
  );
}

// `page`: shown as a page of its own, where `onShow` opens another show and `onClose` goes back. Otherwise a dialog
// over what opened it, which keeps its own way back between the shows looked at.
export default function Details({ page = false, titleHint, onShow, list, id: startId, watchlist, collections = [], onCollections, queue = [], onQueue, onMove, onSame, onRemove, onPick, onAdd, onLater, onRelatives, onEdit, onFinished, onClose }) {
  const [trail, setTrail] = useState([{ id: startId, title: titleHint }]);
  const { id, title: trailTitle } = trail[trail.length - 1];
  const openOther = (s) => (page ? onShow(s.id, s.title) : setTrail((t) => [...t, { id: s.id, title: s.title }]));
  const [info, setInfo] = useState({ status: 'loading' });
  const [mal, setMal] = useState(null);
  const credits = useShowCredits(id);
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState(false);
  const [removingSaved, setRemovingSaved] = useState(false);
  const [savingPoster, setSavingPoster] = useState(false);
  const sites = useSites();

  useEffect(() => {
    let live = true;
    setInfo({ status: 'loading' });
    setMal(null);
    prepareFamily(id); // for the watch order, and the question after adding it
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
  const title = item?.title ?? data?.title ?? watchlist[id]?.title ?? trailTitle ?? (info.status === 'loading' ? 'Loading…' : `#${id}`);
  const here = item && locationOf(list, id);
  const malValue = (v) => (mal?.unavailable ? '–' : mal ? v ?? '–' : '…');
  const episodes = item?.episodes || mal?.episodes || data?.episodes; // MyAnimeList's count first: it is what is counted on the list
  const kicker = [words(show.format), [words(data?.season), show.year].filter(Boolean).join(' '), episodes && `${episodes} ${episodes === 1 ? 'episode' : 'episodes'}`, show.studio].filter(Boolean);
  const facts = [
    ['Format', words(show.format)], ['Episodes', episodes], ['Status', words(data?.airing)],
    ['Season', [words(data?.season), show.year].filter(Boolean).join(' ')], ['Studio', show.studio],
    ['Source', words(data?.source)], ['Length', data?.duration && `${data.duration} min per episode`],
  ].filter(([, v]) => v);
  const tags = data ? [...data.genres, ...data.themes.filter((t) => !data.genres.includes(t))] : show.genres ?? [];
  const backdrop = data?.banner ?? show.img;
  const onList = item || watchlist[id];
  const alternatives = data?.relations.filter((r) => r.type === 'ALTERNATIVE') ?? [];

  // Binge time: the episodes of this show, and with the side material saved in Plan to Watch. MyAnimeList's length stands in
  // when AniList has none.
  const bingeLength = data?.duration ?? mal?.duration;
  const binge = bingeOf({ episodes, duration: bingeLength, aired });
  const onPlan = (sid) => list.items[sid]?.status === 'plan_to_watch' || !!watchlist[sid];
  const optional = binge && near ? optionalContent(near, onPlan) : null;
  const whole = useStories([id]).get(id);
  const progress = item?.status === 'watching' ? item.progress ?? 0 : 0;
  const left = binge && !binge.partial && progress > 0 && progress < binge.episodes ? (binge.episodes - progress) * binge.perEpisode : 0;
  const bingeNote = `${binge?.episodes} ${binge?.episodes === 1 ? 'episode' : 'episodes'} × ${binge?.perEpisode} min${binge?.partial ? ', the episodes aired so far' : ''}`;

  const figures = 3 + Number(!!data?.anilistScore) + Number(item?.score > 0); // number tiles under the title
  const lockedHere = !!here && !!list.tiers.find((t) => t.id === here)?.locked;
  const Frame = page ? DetailPage : Dialog;
  const frame = page
    ? { onBack: onClose, overlay: true, className: PAGE }
    : { onClose, className: DIALOG };
  return (
    <>
    <Frame title={title} {...frame}>
      <div className="relative overflow-hidden isolate pt-[72px] px-9 pb-7 max-tab:pt-16 max-tab:px-5 max-tab:pb-5 after:content-[''] after:absolute after:inset-0 after:-z-1 after:bg-[linear-gradient(180deg,transparent_0,color-mix(in_srgb,var(--surface)_55%,transparent)_90px,var(--surface)_220px)]">
        {backdrop && <img className={`absolute inset-0 w-full object-cover -z-2 ${data?.banner ? 'h-[220px]' : 'h-full blur-[28px] saturate-[1.2] scale-[1.2] opacity-55'}`} src={backdrop} alt="" aria-hidden="true" decoding="async" />}
        {trail.length > 1 && <button className="absolute top-3.5 left-3.5 z-3 bg-black/45 text-white border-transparent backdrop-blur-[8px]" onClick={() => setTrail((t) => t.slice(0, -1))}><Icon name="left" /> Back</button>}
        <div className="grid grid-cols-[200px_minmax(0,1fr)] gap-8 items-end max-tab:grid-cols-[112px_minmax(0,1fr)] max-tab:gap-4 max-[520px]:grid-cols-[112px_minmax(0,1fr)] max-[520px]:grid-rows-[auto_auto_1fr] max-[520px]:items-start max-[520px]:gap-y-2.5">
          <div className="w-[200px] max-tab:w-[112px] max-[520px]:row-span-3 aspect-[225/320] rounded-2xl max-tab:rounded-xl overflow-hidden shadow-[0_18px_40px_rgb(0_0_0/.35)] bg-raised [&_img]:size-full [&_img]:object-cover [&_.nocover]:size-full"><Cover item={{ ...show, title }} /></div>
          {/* Narrow phones: what it is, its name and the binge time beside the cover; the rest across the full width. */}
          <div className="grid gap-2.5 min-w-0 pb-1 max-[520px]:contents max-[520px]:[&>*]:col-span-full max-[520px]:[&>.beside]:col-[2/3]">
            {kicker.length > 0 && <p className="beside m-0 text-[.78rem] max-[520px]:text-[.7rem] font-bold tracking-[.06em] uppercase text-muted">{kicker.join(' · ')}</p>}
            <p className="beside m-0 font-display text-[clamp(1.35rem,3.2vw,2.5rem)] font-bold leading-[1.1] tracking-[-.01em]" aria-hidden="true">{title}</p>
            {(binge || whole) && (
              <div className="beside flex flex-wrap gap-2 mt-1 max-[520px]:mt-0 mb-0.5" role="group" aria-label="Binge time">
                {binge && <span className="binge inline-flex items-center gap-1.5 text-[.9rem] rounded-full py-1 pr-3 cursor-help [&_small]:font-medium [&_small]:opacity-75 font-bold pl-[9px] bg-raised" title={bingeNote} aria-label={`Binge time ${formatBinge(binge.minutes)}${binge.partial ? ' so far' : ''}`}>
                  <Icon name="sofa" /> {formatBinge(binge.minutes)}{binge.partial && <small> so far</small>}
                </span>}
                {whole && (
                  <span className="binge whole inline-flex items-center gap-1.5 text-[.9rem] rounded-full py-1 pr-3 cursor-help [&_small]:font-medium [&_small]:opacity-75 font-bold pl-[9px] bg-raised" title={partsNote(whole)} aria-label={`Binge time of ${allOf(whole)}: ${formatBinge(whole.minutes)}${whole.unknown ? ', without the parts whose length is unknown' : ''}`}>
                    <Icon name="cards" /> {formatBinge(whole.minutes)}{whole.unknown > 0 && '+'} <small>{allOf(whole)}</small>
                  </span>
                )}
                {optional?.items.length > 0 && (
                  <span className="binge plus inline-flex items-center gap-1.5 text-[.9rem] rounded-full py-1 pr-3 cursor-help [&_small]:font-medium [&_small]:opacity-75 font-bold pl-[9px] bg-[color-mix(in_srgb,var(--brand)_12%,var(--raised))]" aria-label={`Binge time with ${optional.items.length} optional: ${formatBinge(binge.minutes + optional.minutes)}`}
                    title={`With what you saved in Plan to Watch: ${optional.items.map(({ show, binge: b }) => `${show.title} (${words(show.format)}, ${b.episodes} ${b.episodes === 1 ? 'episode' : 'episodes'} × ${b.perEpisode} min)`).join('; ')}${optional.unknown.length ? `. Length unknown, not counted: ${optional.unknown.map((s) => s.title).join(', ')}` : ''}`}>
                    <Icon name="sofa" /> {formatBinge(binge.minutes + optional.minutes)} <small>with {optional.items.length} optional</small>
                  </span>
                )}
                {left > 0 && <span className="binge left inline-flex items-center gap-1.5 text-[.9rem] rounded-full py-1 pr-3 cursor-help [&_small]:font-medium [&_small]:opacity-75 font-semibold pl-3 bg-transparent border border-line" title={`Episode ${progress} of ${binge.episodes} watched`}>{formatBinge(left)} left</span>}
              </div>
            )}
            {data?.altTitles?.length > 0 && <p className="m-0 text-muted text-[.92rem]">{data.altTitles.slice(0, 3).join(' · ')}</p>}
            <div className={`flex flex-wrap gap-2.5 mt-1.5 max-tab:gap-2 max-[520px]:gap-1.5 max-[520px]:mt-0 ${figures === 4 ? 'max-[520px]:[&>*]:flex-[1_1_22%]' : 'max-[520px]:[&>*]:flex-[1_1_30%]'}`}>
              <Stat label="MAL score" icon="star" value={malValue(mal?.mean)} />
              <Stat label="MAL rank" value={malValue(mal?.rank && `#${mal.rank}`)} />
              <Stat label="Members" value={malValue(mal?.members && compact(mal.members))} />
              {data?.anilistScore && <Stat label="AniList" value={`${data.anilistScore}%`} />}
              {item?.score > 0 && <Stat label="Your score" icon="star" value={item.score} />}
            </div>
            <p className="flex flex-wrap gap-2 mt-1 mb-0">
              {data?.trailer && <a className={LINK} href={`https://www.youtube.com/watch?v=${data.trailer}`} target="_blank" rel="noreferrer"><Icon name="play" /> Trailer</a>}
              <a className={LINK} href={`https://myanimelist.net/anime/${id}`} target="_blank" rel="noreferrer"><Icon name="external" /> MyAnimeList</a>
              <a className={LINK} href={`https://anilist.co/search/anime?search=${encodeURIComponent(title)}`} target="_blank" rel="noreferrer"><Icon name="discover" /> Search AniList</a>
              <button className={`${LINK} min-h-0! bg-transparent`} onClick={() => setSavingPoster(true)}><Icon name="download" /> Save poster</button>
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_340px] [grid-template-areas:'main_mine'_'main_info'] grid-rows-[auto_1fr] gap-x-9 gap-y-6 pt-2 px-9 pb-9 items-start max-tab:grid-cols-1 max-tab:[grid-template-areas:'mine'_'main'_'info'] max-tab:pt-1 max-tab:px-5 max-tab:pb-7 max-tab:gap-5">
        <section className={`${CARD} [grid-area:mine]`} aria-label="On your list">
          <h3 className={LABEL}>{item ? 'On your list' : watchlist[id] ? 'Saved for later' : 'Not on your list'}</h3>
          {item && <p className="m-0 font-semibold">{STATUS_LABELS[item.status]} · {item.score ? `Your score ${item.score}/10` : 'Not scored'}</p>}
          {item && (onEdit
            ? <div className="row"><MalControls item={item} onEdit={onEdit} /></div>
            : <p className="muted">Log in to change status or score.</p>)}
          {item ? (
            <>
              <h4 className={SUB}>Place in</h4>
              <div className="flex flex-wrap gap-1.5 [&_button]:min-w-10 [&_button[style]]:shadow-[inset_0_-3px_0_var(--tier)]">
                {[...list.tiers, { id: 'pool', name: 'Unranked' }].map((t) => (
                  <button key={t.id} disabled={t.locked} aria-current={here === t.id} className={here === t.id ? 'primary' : ''}
                    style={t.color && here !== t.id ? { '--tier': t.color } : undefined} onClick={() => { onMove([id], t.id); onClose(); }}>{t.name}</button>
                ))}
              </div>
              <button onClick={() => { onPick(id); if (!page) onClose(); }}>Choose a spot</button>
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

        <div className="[grid-area:main] grid gap-7 min-w-0 [&>*+*]:border-t [&>*+*]:border-line [&>*+*]:pt-[26px]">
          <section className={SECTION} aria-label="Synopsis">
            <h3 className={LABEL}>Story</h3>
            {info.status === 'loading' && <p className="muted" role="status">Loading details…</p>}
            {info.status === 'error' && <p role="alert">{info.error} <button onClick={() => setAttempt((a) => a + 1)}>Retry</button></p>}
            {data && <Synopsis key={id} text={data.synopsis} />}
          </section>
          {item?.status === 'watching' && <div className={SECTION}><Tracker item={item} onEdit={onEdit} onFinished={onFinished} /></div>}
          {item && item.status !== 'plan_to_watch' && <div className={SECTION}><Timeline item={item} /></div>}
          {!['MOVIE', 'MUSIC'].includes(show.format) && <div className={SECTION}><EpisodeRatings key={id} id={id} item={item} items={list.items} /></div>}
          <Cast credits={credits} />
        </div>

        <aside className="[grid-area:info] grid gap-4">
          {facts.length > 0 && (
            <section className={CARD} aria-label="Facts">
              <h3 className={LABEL}>Details</h3>
              <dl className="grid gap-0 m-0 [&_div]:flex [&_div]:justify-between [&_div]:gap-4 [&_div]:py-[9px] [&_div]:border-b [&_div]:border-line [&_div:last-child]:border-b-0 [&_div:last-child]:pb-0 [&_div:first-child]:pt-0 [&_dt]:text-muted [&_dt]:text-[.88rem] [&_dd]:m-0 [&_dd]:font-semibold [&_dd]:text-[.92rem] [&_dd]:text-right">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            </section>
          )}
          {data && show.format !== 'MUSIC' && (
            <WatchOrder key={id} root={{ id, title, format: show.format, year: show.year }} list={list} watchlist={watchlist} onOpen={openOther} />
          )}
          {onCollections && onList && <ListsCard lists={collections} id={id} onChange={onCollections} />}
          {data && (
            <section className={CARD} aria-label="Where to watch">
              <h3 className={LABEL}>Where to watch</h3>
              {data.watch?.length > 0
                ? <ul className="plain flex flex-wrap gap-2 mt-0 mb-1.5">{data.watch.map((w) => <li key={w.site}><a className={LINK} href={w.url} target="_blank" rel="noreferrer"><Icon name="play" /> {w.site} <Icon name="external" /></a></li>)}</ul>
                : <p className="muted">No streaming service is listed for this show.</p>}
              {data.watch?.length > 0 && <p className="muted">From AniList. What is offered depends on your country.</p>}
            </section>
          )}
          <Staff credits={credits} />
          {tags.length > 0 && (
            <section className={CARD} aria-label="Genres and themes">
              <h3 className={LABEL}>Genres and themes</h3>
              <div className={TAGS}>{tags.map((g, i) => <span key={g} className={`tag${data && i >= data.genres.length ? ' theme' : ''}`}>{g}</span>)}</div>
            </section>
          )}
          {item && onSame && alternatives.length > 0 && (
            <section className={CARD} aria-label="Alternative versions">
              <h3 className={LABEL}>Alternative versions</h3>
              <ul className="plain grid gap-3 [&>li]:grid [&>li]:gap-1.5 [&>li]:justify-items-start">
                {alternatives.map((r) => (
                  <li key={r.id}>
                    <span className="col-start-1 font-semibold truncate">{r.title}</span>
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
            <section className={CARD} aria-label="Related">
              <h3 className={LABEL}>Related</h3>
              <ul className="plain grid gap-1.5">
                {data.relations.map((r) => (
                  <li key={r.id}>
                    <button className="w-full grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] gap-x-2 text-left px-3 py-2.5 rounded-xl bg-surface border border-line hover:border-accent [&_svg]:col-start-2 [&_svg]:row-[1/3] [&_svg]:self-center [&_svg]:size-[1em] [&_svg]:text-muted" onClick={() => openOther(r)}>
                      <span className="text-[.72rem] font-bold tracking-[.04em] uppercase text-muted">{words(r.type)}</span>
                      <span className="col-start-1 font-semibold truncate">{r.title}</span>
                      <Icon name="right" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data && <p className="muted text-[.78rem] m-0">Details from AniList; MAL figures from MyAnimeList.</p>}
        </aside>
      </div>
    </Frame>
    {savingPoster && <Poster id={id} title={title} covers={[item?.img, data?.img, watchlist[id]?.img]} onClose={() => setSavingPoster(false)} />}
    {removingSaved && (
      <Confirm title={`Remove “${title}” from Plan to Watch${onEdit ? ` and ${sites}` : ''}?`} action="Remove" onClose={() => setRemovingSaved(false)} onConfirm={() => { onLater({ ...show, id, title }); onClose(); }}
        message={onEdit
          ? `It is taken off your Plan to Watch shelf and deleted from your ${sites} list. That cannot be undone.`
          : `It is taken off your Plan to Watch shelf. ${NOT_LOGGED_IN}`} />
    )}
    {removing && (
      <Confirm title={`Remove “${title}” from your list${onEdit ? ` and ${sites}` : ''}?`} action="Remove from list" onClose={() => setRemoving(false)} onConfirm={() => onRemove({ ...item, title })}
        message={onEdit
          ? `It comes off your tier list and is deleted from your ${sites}, with its status, score and episode count. That cannot be undone: Undo in the Editor only brings it back here.`
          : `It comes off your tier list. ${NOT_LOGGED_IN} You can undo this in the Editor.`} />
    )}
    </>
  );
}
