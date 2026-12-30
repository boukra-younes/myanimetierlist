import { useState } from 'react';
import { STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { words } from '../lib/words.js';
import { Cover } from './AnimeCard.jsx';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';
import { useSites } from '../lib/sites.js';

const LATER = 'plan_to_watch';
const about = (s) => [words(s.format), s.year, s.airing === 'NOT_YET_RELEASED' && 'Not aired yet'].filter(Boolean).join(' · ');
const WIDE = 'w-[min(620px,calc(100vw-24px))] max-tab:w-full';
const ROW = 'm-0! grid! grid-cols-[20px_36px_minmax(0,1fr)_auto] items-center gap-x-3 px-1 py-1.5 rounded-lg [&_input]:block [&_input]:w-[18px]! [&_input]:h-[18px]! [&_input]:m-0! [&_input]:p-0';

function Row({ row, number, ticked, onToggle }) {
  const { show, state, kind, note } = row;
  const inside = (
    <>
      {state ? <span className="text-accent justify-self-center"><Icon name={state === 'this' ? 'star' : 'check'} /></span> : <input type="checkbox" checked={ticked} onChange={onToggle} />}
      <span className="block w-9 aspect-[225/320] rounded-md overflow-hidden bg-raised [&_:is(img,.nocover)]:size-full [&_img]:object-cover [&_.nocover]:text-[.4rem]"><Cover item={show} badge={false} /></span>
      <span className="grid min-w-0">
        <span className="font-semibold leading-snug">{number && <span className="muted font-normal">{number}. </span>}{show.title}</span>
        <span className="muted text-[.82rem]">{[row.group !== 'version' && kind, about(show), note].filter(Boolean).join(' · ')}</span>
      </span>
      {state && <span className="tag whitespace-nowrap">{state === 'this' ? 'This one' : state}</span>}
    </>
  );
  return <li className="m-0">{state ? <div className={`${ROW} opacity-75`}>{inside}</div> : <label className={`${ROW} cursor-pointer hover:bg-raised`}>{inside}</label>}</li>;
}

function Section({ title, note, rows, numbered, picked, onChange, children }) {
  const open = rows.filter((r) => !r.state).map((r) => r.show.id);
  const all = open.every((id) => picked.has(id));
  const toggle = (id) => { const next = new Set(picked); if (!next.delete(id)) next.add(id); onChange(next); };
  const list = (part) => <ol className="plain m-0">{part.map((r) => <Row key={r.show.id} row={r} number={numbered && rows.indexOf(r) + 1} ticked={picked.has(r.show.id)} onToggle={() => toggle(r.show.id)} />)}</ol>;
  return (
    <section aria-label={title} className="mb-4 last:mb-0">
      <div className="sticky top-0 z-1 bg-surface flex items-baseline gap-3 py-1.5">
        <h3 className="m-0! whitespace-nowrap">{title}</h3>
        <span className="muted text-[.85rem] mr-auto truncate">{note}</span>
        {open.length > 1 && <button className="link whitespace-nowrap" onClick={() => { const next = new Set(picked); open.forEach((id) => (all ? next.delete(id) : next.add(id))); onChange(next); }}>{all ? 'Select none' : 'Select all'}</button>}
      </div>
      {children ? children(list) : list(rows)}
    </section>
  );
}

const SIDES = [['version', 'Other versions of the story'], ['side', 'Side stories, spin-offs and recaps']];

/** The main story in watch order, then what is optional, with one selection for both. */
function Family({ story, optional, picked, onChange }) {
  const open = story.some((r) => !r.state);
  return (
    <div className="family max-h-[min(56vh,620px)] max-tab:max-h-[max(180px,calc(88dvh-262px))] overflow-y-auto overscroll-contain mt-2 -mx-1 px-1 border-y border-line">
      {story.length > 0 && <Section title="Main story" note={open ? 'in watch order' : 'you have all of it'} rows={story} numbered={story.length > 1} picked={picked} onChange={onChange} />}
      {optional.length > 0 && (
        <Section title="Optional" note="not needed to follow the story" rows={optional} picked={picked} onChange={onChange}>
          {(list) => SIDES.map(([group, name]) => {
            const part = optional.filter((r) => r.group === group);
            return part.length > 0 && <div key={group} className="mt-1"><h4 className="muted m-0 mb-0.5 text-[.85rem] font-semibold">{name}</h4>{list(part)}</div>;
          })}
        </Section>
      )}
    </div>
  );
}

const ticked = (rows) => rows.filter((r) => r.tick && !r.state).map((r) => r.show.id);

/** What else belongs to a show that was just added. Everything goes to Plan to Watch unless another status is chosen. */
export default function Related({ found, onConfirm, onClose }) {
  const { root, story = [], optional = [], loading } = found;
  const [picked, setPicked] = useState(() => new Set(ticked(story)));
  const [as, setAs] = useState(LATER);
  const chosen = [...story, ...optional].filter((r) => picked.has(r.show.id)).map((r) => r.show);
  return (
    <Dialog title={`More from “${root.title}”`} className={WIDE} onClose={onClose}>
      {loading ? (
        <div role="status" className="grid gap-2 animate-pulse">
          <span className="muted">Looking for the rest of the story…</span>
          {[0, 1, 2].map((n) => <span key={n} className="h-[52px] rounded-lg bg-raised" />)}
        </div>
      ) : <Family story={story} optional={optional} picked={picked} onChange={setPicked} />}
      <div className="row end mt-3 max-tab:[&>button]:flex-1">
        {!loading && (
          <label className="flex! items-center gap-2 mr-auto! max-tab:basis-full whitespace-nowrap">Add as
            <select className="w-auto! max-tab:flex-1" value={as} onChange={(e) => setAs(e.target.value)} aria-label="Status for the selected">
              {[LATER, ...STATUSES.filter((s) => s !== LATER)].map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
          </label>
        )}
        <button onClick={onClose}>{loading ? 'Skip' : 'No thanks'}</button>
        <button className="primary" disabled={!chosen.length} onClick={() => { onConfirm(chosen, as); onClose(); }}>Add {chosen.length || ''} selected</button>
      </div>
    </Dialog>
  );
}

/** After a removal: the parts still on Plan to Watch. The main story starts ticked, what is optional does not. */
export function RemoveRelated({ found, onConfirm, onClose }) {
  const { root, story, optional } = found;
  const [picked, setPicked] = useState(() => new Set(ticked(story)));
  const sites = useSites();
  const rows = [...story, ...optional].filter((r) => picked.has(r.show.id));
  return (
    <Dialog title={`Also remove from “${root.title}”?`} className={WIDE} onClose={onClose}>
      <p>Remove these from Plan to Watch too?</p>
      <Family story={story} optional={optional} picked={picked} onChange={setPicked} />
      {sites && <p className="muted">They are also removed from your {sites}.</p>}
      <div className="row end">
        <button onClick={onClose}>Keep them</button>
        <button className="danger" disabled={!rows.length} onClick={() => { onConfirm(rows); onClose(); }}>Remove {rows.length || ''} selected</button>
      </div>
    </Dialog>
  );
}
