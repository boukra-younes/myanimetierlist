import { memo, useState } from 'react';
import { STATUS_LABELS } from '../../shared/schema.js';
import Icon from './Icon.jsx';
import { useOngoing } from '../lib/ongoing.js';

/** Small green mark in the top left corner of a cover; says "Ongoing" when pointed at. */
export function OngoingBadge() {
  return <span className="ongoing" role="img" aria-label="Ongoing"><span className="ongoing-text" aria-hidden="true">Ongoing</span></span>;
}

export function Cover({ item, badge = true }) {
  const [failed, setFailed] = useState(null);
  const ongoing = useOngoing(item) && badge;
  const cover = item.img && failed !== item.img
    ? <img src={item.img} alt="" loading="lazy" decoding="async" draggable="false" onError={() => setFailed(item.img)} />
    : <span className="nocover">{item.title}</span>;
  return ongoing ? <>{cover}<OngoingBadge /></> : cover;
}

// The board card.
const CARD = "card group/card relative block w-full aspect-[225/320] p-0 overflow-hidden rounded-[10px] border-[color-mix(in_srgb,var(--line)_70%,transparent)] enabled:hover:border-fg hover:[transform:translateY(-3px)] hover:shadow-card hover:enabled:active:[transform:scale(.97)] [&>img]:size-full [&>img]:object-cover [&>img]:block [&>.ongoing]:top-1.5 [&>.ongoing]:left-1.5 max-[600px]:[&>.ongoing]:top-1 max-[600px]:[&>.ongoing]:left-1 max-[600px]:[&>.ongoing]:min-w-[11px] max-[600px]:[&>.ongoing]:h-[11px] max-[600px]:[&>.ongoing]:shadow-[0_0_0_2px_#fff,0_0_8px_1px_rgb(46_230_111/.75),0_1px_4px_rgb(0_0_0/.55)]";
const PICKED = "outline-3 outline-brand after:content-['Picked'] after:absolute after:top-[40%] after:left-1/2 after:[transform:translate(-50%,-50%)] after:bg-brand after:text-on-brand after:text-[.65rem] after:font-bold after:rounded-full after:py-0.5 after:px-2 after:whitespace-nowrap";
const TWIN = "before:content-[''] before:absolute before:inset-0 before:border-2 before:border-accent before:rounded-[inherit] before:pointer-events-none before:z-1";
const PILL = 'absolute text-[.65rem] bg-[rgb(0_0_0/.75)] text-white rounded-full px-1.5 font-semibold';
// A status that is not Completed is a dot in its colour; pointing at the card spells it out.
const STATUS = 'absolute z-1 size-3 max-[600px]:size-[9px] rounded-full border-2 border-[rgb(0_0_0/.6)] box-content bg-(--st) tab:pointer-fine:group-hover/card:size-auto tab:pointer-fine:group-hover/card:border-0 tab:pointer-fine:group-hover/card:bg-[rgb(0_0_0/.8)] tab:pointer-fine:group-hover/card:py-px tab:pointer-fine:group-hover/card:px-1.5 text-white text-[.65rem] font-semibold whitespace-nowrap';
const BADGE = 'absolute inline-flex items-center bg-brand text-on-brand rounded-full';

function AnimeCard({ item, selected, twin, showTitle, showScore }) {
  const ongoing = useOngoing(item);
  const parts = item.parts > 1;
  const hasStatus = item.status !== 'completed';
  // The link and parts badges sit after the green dot and the status dot when the show is ongoing.
  const badgeAt = !ongoing ? 'top-[3px] left-[3px]' : hasStatus ? 'top-[3px] left-[45px] max-[600px]:left-[3px] max-[600px]:top-5' : 'top-[3px] left-[25px] max-[600px]:left-5';
  const statusAt = ongoing ? 'top-[5px] left-[25px] max-[600px]:top-1 max-[600px]:left-5' : `left-1 ${parts || twin ? 'top-[23px]' : 'top-1'}`;
  return (
    <button
      className={`${CARD}${selected ? ` selected ${PICKED}` : ''}${twin ? ` twin ${TWIN}` : ''}`} data-id={item.id} aria-pressed={selected}
      aria-label={`${item.title}${item.parts > 1 ? `, ${item.parts} parts` : ''}${twin ? ', counts as one item with its neighbour' : ''}, ${STATUS_LABELS[item.status]}${ongoing ? ', ongoing' : ''}${item.score ? `, score ${item.score}` : ''}`}
    >
      <Cover item={item} />
      {hasStatus && <span className={`status ${STATUS} ${statusAt}`} style={{ '--st': `var(--st-${item.status})` }} title={STATUS_LABELS[item.status]}><span className="sr-only tab:pointer-fine:group-hover/card:not-sr-only tab:pointer-fine:group-hover/card:whitespace-nowrap!">{STATUS_LABELS[item.status]}</span></span>}
      {showScore && item.score > 0 && <span className={`score ${PILL} top-[3px] right-[3px]${ongoing ? ' max-[600px]:px-[5px] max-[600px]:[&_svg]:hidden' : ''}`}><Icon name="star" /> {item.score}</span>}
      {twin && <span className={`${BADGE} ${badgeAt} py-px px-[5px] [&_svg]:size-[1.1em]`} title="Counts as one item with the show beside it"><Icon name="link" /></span>}
      {parts && <span className={`parts ${BADGE} ${badgeAt} gap-[3px] text-[.65rem] font-semibold px-1.5 [&_svg]:size-[.8em]`} title={`${item.parts} parts`}><Icon name="cards" /> {item.parts}</span>}
      {showTitle && item.img && <span className="absolute inset-x-0 bottom-0 pt-2.5 px-[3px] pb-[3px] text-[.65rem] leading-[1.2] text-white bg-[linear-gradient(transparent,rgb(0_0_0/.85)_35%)] [display:-webkit-box] [-webkit-line-clamp:3] [-webkit-box-orient:vertical] overflow-hidden">{item.title}</span>}
      {item.status === 'watching' && item.episodes > 0 && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[rgb(0_0_0/.45)]" aria-hidden="true"><i className="block h-full bg-accent [transition:width_300ms_var(--ease)]" style={{ width: `${Math.min(100, ((item.progress ?? 0) / item.episodes) * 100)}%` }} /></span>}
      {selected && <span className="absolute bottom-[3px] right-[3px] text-[.65rem] bg-brand text-on-brand rounded px-1 animate-[pop_160ms_var(--ease)]" aria-hidden="true"><Icon name="check" /></span>}
    </button>
  );
}
export default memo(AnimeCard);
