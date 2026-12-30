import { Fragment, useEffect, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getFamily } from '../lib/family.js';
import { seriesScore } from '../lib/series.js';
import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import DetailPage from './DetailPage.jsx';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const about = (s) => [words(s.format), s.year ?? (s.airing === 'NOT_YET_RELEASED' && 'Not aired yet')].filter(Boolean).join(' · ');

function Part({ item, note, twin, onOpen, children }) {
  return (
    <li className={`grid grid-cols-[44px_minmax(0,1fr)_auto] gap-2.5 items-center [&>div]:grid [&>div]:min-w-0 [&_strong]:overflow-hidden [&_strong]:text-ellipsis [&_strong]:whitespace-nowrap${twin ? ' border-l-3 border-accent pl-2' : ''}`}>
      <button className="part-cover w-11 [&_img]:size-full [&_img]:object-cover [&_.nocover]:size-full [&_.nocover]:text-[.5rem]" onClick={onOpen} aria-label={`Details of ${item.title}`} disabled={!onOpen}><Cover item={item} /></button>
      <div>
        <strong>{item.title}</strong>
        <span className="muted">{[about(item), note].filter(Boolean).join(' · ')}</span>
      </div>
      {children}
    </li>
  );
}

const WIDTH = 'mx-auto w-full max-w-[640px]';

/**
 * Every part of one series: what was watched, what is saved for later, and what is not on the list yet.
 * `infoOf(id)` gives the saved entry (watched or planned), `tierOf(id)` its tier name on the season board.
 * `page`: on a page of its own, where `members` is null while the series are still being grouped, and empty for a show
 * that is on no list; `onClose` goes back.
 */
export default function Series({ page = false, members, onDetails, onClose, id, ...props }) {
  if (page && !members?.length) {
    return (
      <DetailPage title="Series" onBack={onClose} className={WIDTH}>
        {members
          ? <><p>This show is not on your list.</p><p><button onClick={() => onDetails(id)}>See the show</button></p></>
          : <p className="muted" role="status">Grouping series…</p>}
      </DetailPage>
    );
  }
  return <Parts key={members[0]} page={page} members={members} onDetails={onDetails} onClose={onClose} {...props} />;
}

function Parts({ page, members, same, series, infoOf, tierOf, watchlist, onDetails, onLater, onClose }) {
  const lead = infoOf(members[0]);
  const isCanon = (id) => !series || series.canon.has(id) || !series.groupOf.has(id);
  const [missing, setMissing] = useState(null);
  useEffect(() => {
    let live = true;
    getFamily(lead.id).then((found) => {
      if (!live) return;
      const have = new Set(members);
      const fresh = (s) => !have.has(s.id) && !watchlist[s.id];
      setMissing({
        main: [...found.main, ...found.upcoming].filter(fresh),
        extras: found.extras.filter((c) => fresh(c.show)),
      });
    }, () => live && setMissing({ failed: true }));
    return () => { live = false; };
  }, [lead.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const main = members.filter(isCanon);
  const extras = members.filter((id) => !isCanon(id));
  const watched = (id) => !infoOf(id).planned && infoOf(id).status !== 'plan_to_watch';
  const score = seriesScore(members.filter(watched), series, (id) => infoOf(id).score, same);
  const mateOf = (id) => (same?.find((g) => g.includes(id)) ?? []).find((m) => m !== id && members.includes(m));
  const mainTotal = main.length + (missing?.main?.length ?? 0);
  const note = (id) => {
    const item = infoOf(id);
    if (!watched(id)) return 'Plan to Watch';
    return [STATUS_LABELS[item.status], tierOf(id) && `Tier ${tierOf(id)}`, mateOf(id) && `Same item as ${infoOf(mateOf(id)).title}`].filter(Boolean).join(' · ');
  };
  const row = (id) => {
    const item = infoOf(id);
    return (
      <Part key={id} item={item} note={note(id)} twin={!!mateOf(id)} onOpen={() => onDetails(id)}>
        {item.score > 0 && <span className="inline-flex items-center gap-[3px] font-semibold [&_svg]:size-[.9em]"><Icon name="star" /> {item.score}</span>}
      </Part>
    );
  };

  const Frame = page ? DetailPage : Dialog;
  return (
    <Frame title={lead.title} {...(page ? { onBack: onClose, className: WIDTH } : { onClose, className: 'w-[min(640px,calc(100vw-24px))]' })}>
      <p className="muted flex flex-wrap items-center gap-1 [&_svg]:size-[.9em]" role="status">
        {main.filter(watched).length} of {missing ? mainTotal : `${main.length}+`} main story parts watched
        {score > 0 && <> · <Icon name="star" /> {score} {main.some(watched) ? 'average of the main story' : 'average'}</>}
      </p>
      {main.length > 0 && (
        <>
          <h3>Main story</h3>
          <ul className="plain part-list grid gap-2 mb-3">{main.map(row)}</ul>
        </>
      )}
      {extras.length > 0 && (
        <>
          <h3>Movies and extras <span className="muted">not counted in the score</span></h3>
          <ul className="plain part-list grid gap-2 mb-3">{extras.map(row)}</ul>
        </>
      )}
      {!missing && <p className="muted" role="status">Looking for the parts not on your list…</p>}
      {missing?.failed && <p className="muted">Could not look up the parts not on your list.</p>}
      {missing && !missing.failed && [['Not on your list: main story', missing.main.map((show) => ({ show }))], ['Not on your list: optional', missing.extras]].map(([title, rows]) => rows.length > 0 && (
        <Fragment key={title}>
          <h3>{title}</h3>
          <ul className="plain part-list grid gap-2 mb-3">
            {rows.map(({ show, kind }) => (
              <Part key={show.id} item={show} note={kind}>
                {watchlist[show.id]
                  ? <span className="tag">Saved</span>
                  : <button onClick={() => onLater(show)}><Icon name="lists" /> Plan to Watch</button>}
              </Part>
            ))}
          </ul>
        </Fragment>
      ))}
    </Frame>
  );
}
