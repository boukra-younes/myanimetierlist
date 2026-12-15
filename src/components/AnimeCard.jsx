import { memo, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import Icon from './Icon.jsx';

export function Cover({ item }) {
  const [failed, setFailed] = useState(null);
  return item.img && failed !== item.img
    ? <img src={item.img} alt="" loading="lazy" decoding="async" draggable="false" onError={() => setFailed(item.img)} />
    : <span className="nocover">{item.title}</span>;
}

function AnimeCard({ item, selected, twin, showTitle, showScore }) {
  return (
    <button
      className={`card${selected ? ' selected' : ''}${twin ? ' twin' : ''}`} data-id={item.id} draggable="true" aria-pressed={selected}
      aria-label={`${item.title}${item.parts > 1 ? `, ${item.parts} parts` : ''}${twin ? ', counts as one item with its neighbour' : ''}, ${STATUS_LABELS[item.status]}${item.score ? `, score ${item.score}` : ''}`}
    >
      <Cover item={item} />
      {item.status !== 'completed' && <span className={`status s-${item.status}`} title={STATUS_LABELS[item.status]}><span className="status-text">{STATUS_LABELS[item.status]}</span></span>}
      {showScore && item.score > 0 && <span className="score"><Icon name="star" /> {item.score}</span>}
      {twin && <span className="twin-badge" title="Counts as one item with the show beside it"><Icon name="link" /></span>}
      {item.parts > 1 && <span className="parts" title={`${item.parts} parts`}><Icon name="cards" /> {item.parts}</span>}
      {showTitle && item.img && <span className="title">{item.title}</span>}
      {item.status === 'watching' && item.episodes > 0 && <span className="card-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, ((item.progress ?? 0) / item.episodes) * 100)}%` }} /></span>}
      {selected && <span className="tick" aria-hidden="true"><Icon name="check" /></span>}
    </button>
  );
}
export default memo(AnimeCard);
