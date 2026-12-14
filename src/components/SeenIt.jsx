import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';

// Adding to the board means the show was started, so the status is asked for.
export default function SeenIt({ onPick, disabled }) {
  return (
    <select className="seen" value="" disabled={disabled} aria-label="Add to my tier list as" onChange={(e) => onPick(e.target.value)}>
      <option value="" disabled>+ Seen it…</option>
      {STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
    </select>
  );
}
