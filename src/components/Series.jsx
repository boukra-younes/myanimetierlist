import { useEffect, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import { getRelations } from '../lib/anilist.js';
import { franchise } from '../lib/franchise.js';
import { seriesScore } from '../lib/series.js';
import { Cover } from './AnimeCard.jsx';
import { words } from './Details.jsx';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const about = (s) => [words(s.format), s.year ?? (s.airing === 'NOT_YET_RELEASED' && 'Not aired yet')].filter(Boolean).join(' · ');

function Part({ item, note, twin, onOpen, children }) {
  return (
    <li className={`part${twin ? ' twin' : ''}`}>
      <button className="part-cover" onClick={onOpen} aria-label={`Details of ${item.title}`} disabled={!onOpen}><Cover item={item} /></button>
      <div>
        <strong>{item.title}</strong>
        <span className="muted">{[about(item), note].filter(Boolean).join(' · ')}</span>
      </div>
      {children}
    </li>
  );
}

/**
 * Every part of one series: what was watched, what is saved for later, and what is not on the list yet.
 * `infoOf(id)` gives the saved entry (watched or planned), `tierOf(id)` its tier name on the season board.
 */
export default function Series({ members, same, series, infoOf, tierOf, watchlist, onDetails, onLater, onClose }) {
  const lead = infoOf(members[0]);
  const isCanon = (id) => !series || series.canon.has(id) || !series.groupOf.has(id);
  const [missing, setMissing] = useState(null);
  useEffect(() => {
    let live = true;
    franchise(lead.id, getRelations).then((found) => {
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
        {item.score > 0 && <span className="score-chip"><Icon name="star" /> {item.score}</span>}
      </Part>
    );
  };

  return (
    <Dialog title={lead.title} className="series-dialog" onClose={onClose}>
      <p className="muted series-sum" role="status">
        {main.filter(watched).length} of {missing ? mainTotal : `${main.length}+`} main story parts watched
        {score > 0 && <> · <Icon name="star" /> {score} average of the main story</>}
      </p>
      <h3>Main story</h3>
      <ul className="plain part-list">{main.map(row)}</ul>
      {extras.length > 0 && (
        <>
          <h3>Movies and extras <span className="muted">not counted in the score</span></h3>
          <ul className="plain part-list">{extras.map(row)}</ul>
        </>
      )}
      {!missing && <p className="muted" role="status">Looking for the parts not on your list…</p>}
      {missing?.failed && <p className="muted">Could not look up the parts not on your list.</p>}
      {missing && !missing.failed && missing.main.length + missing.extras.length > 0 && (
        <>
          <h3>Not on your list</h3>
          <ul className="plain part-list">
            {[...missing.main.map((show) => ({ show, kind: 'Main story' })), ...missing.extras].map(({ show, kind }) => (
              <Part key={show.id} item={show} note={kind}>
                {watchlist[show.id]
                  ? <span className="tag">Saved</span>
                  : <button onClick={() => onLater(show)}><Icon name="lists" /> Plan to Watch</button>}
              </Part>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
