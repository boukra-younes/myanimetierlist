import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';

export default function MalControls({ item, onEdit }) {
  return (
    <>
      <select aria-label={`MAL status of ${item.title}`} value={item.status} onChange={(e) => onEdit(item.id, { status: e.target.value })}>
        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
      </select>
      <select aria-label={`MAL score of ${item.title}`} value={item.score} onChange={(e) => onEdit(item.id, { score: Number(e.target.value) })}>
        <option value={0}>No score</option>
        {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}/10</option>)}
      </select>
    </>
  );
}
