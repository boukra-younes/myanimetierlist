import { Cover } from './AnimeCard.jsx';
import { words } from '../lib/words.js';
import SeenIt from './SeenIt.jsx';
import Icon from './Icon.jsx';

const AIRING = { RELEASING: 'Airing', NOT_YET_RELEASED: 'Upcoming', FINISHED: 'Finished', CANCELLED: 'Cancelled', HIATUS: 'On hiatus' };

export default function ShowCard({ show, inList, watched, onDetails, onAdd, onLater, children, extra }) {
  return (
    <li className="show panel">
      <div className="poster small"><Cover item={show} /></div>
      <div className="show-body">
        <h3>{show.title}</h3>
        <p className="badges">
          {[words(show.format), show.year, show.episodes && `${show.episodes} eps`, show.anilistScore && `AniList ${show.anilistScore}%`].filter(Boolean).map((b) => <span key={b} className="tag">{b}</span>)}
          {AIRING[show.airing] && <span className="tag">{AIRING[show.airing]}</span>}
          {inList && <span className="pill"><Icon name="check" /> In your list</span>}
        </p>
        {show.studio && <p className="muted">{show.studio}</p>}
        {show.synopsis && <p className="clamp">{show.synopsis}</p>}
        {children}
        <div className="row">
          {!inList && <button className={watched ? '' : 'primary'} aria-pressed={watched} onClick={() => onLater(show)}>{watched ? <><Icon name="check" /> Saved for later</> : 'Watch later'}</button>}
          {!inList && <SeenIt onPick={(status) => onAdd(show, status)} />}
          <button onClick={() => onDetails(show.id)}>Details</button>
          {extra}
        </div>
      </div>
    </li>
  );
}
