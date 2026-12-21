import { useState } from 'react';
import { LIMITS } from '../../shared/schema.js';
import Dialog from './Dialog.jsx';
import Zone from './Zone.jsx';
import Icon from './Icon.jsx';

const NAME = "tier-name bg-transparent border-0 hover:border-0 text-inherit font-['Bricolage_Grotesque',sans-serif] font-bold text-[1.4rem] leading-[normal] w-full p-0 [overflow-wrap:anywhere] disabled:opacity-100 max-tab:text-[1.15rem] max-tab:min-h-0 max-tab:min-w-0";
const TOOLS = 'flex flex-wrap gap-1 content-center justify-center absolute right-0 top-full z-3 w-max max-w-[260px] bg-surface border border-line rounded-card shadow-card p-2 [&_button]:py-[3px] [&_button]:px-2.5 [&_button]:text-[.8rem] [&_input[type=color]]:w-[34px] [&_input[type=color]]:h-[26px] [&_input[type=color]]:p-0.5 max-tab:left-0 max-tab:right-auto max-tab:top-auto max-tab:bottom-full max-tab:gap-1.5 max-tab:max-w-[calc(100vw-32px)] max-tab:[&_input[type=color]]:size-11';

function TierName({ tier, onRename }) {
  const [editing, setEditing] = useState(false);
  if (!editing) return <button className={NAME} disabled={tier.locked} onClick={() => setEditing(true)} title="Rename">{tier.name}</button>;
  const done = (value) => { setEditing(false); if (value.trim()) onRename(value.trim()); };
  return (
    <input
      autoFocus className={NAME} defaultValue={tier.name} maxLength={LIMITS.tierName} aria-label="Tier name"
      onBlur={(e) => done(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); } }}
    />
  );
}

export default function TierBoard({ list, selected, act, onMove, onSelect }) {
  const [deleting, setDeleting] = useState(null);
  const [copying, setCopying] = useState(null);
  return (
    <div className="board">
      {list.tiers.map((tier, i) => (
        <section className="tier grid grid-cols-[88px_minmax(0,1fr)_48px] bg-surface border border-line rounded-card mb-2 shadow-[0_3px_10px_rgb(0_0_0/.2)] max-tab:grid-cols-[52px_minmax(0,1fr)] max-tab:relative max-tab:mb-2.5" key={tier.id} aria-label={`Tier ${tier.name}`}>
          <div className="[background:linear-gradient(rgb(255_255_255/.35),transparent_55%),var(--tier)] text-[#14152a] flex flex-col items-center justify-center p-1.5 text-center rounded-l-card max-tab:pt-2 max-tab:px-0.5 max-tab:pb-[46px]" style={{ '--tier': tier.color }}>
            <TierName tier={tier} onRename={(name) => act({ type: 'renameTier', id: tier.id, name })} />
            <span className="text-[.75rem]">{tier.items.length}{tier.locked ? ' · locked' : ''}</span>
          </div>
          <Zone
            id={tier.id} ids={tier.items} items={list.items} same={list.same} settings={list.settings} locked={tier.locked}
            selected={selected} label={`Tier ${tier.name}`} empty="Drop shows here" onMove={onMove} onSelect={onSelect}
          />
          <details className="relative self-center justify-self-center max-tab:absolute max-tab:left-1 max-tab:bottom-0.5 max-tab:z-2" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
            <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer text-[1.3rem] leading-none py-2 px-2.5 rounded-full text-muted max-tab:grid max-tab:place-items-center max-tab:size-11 max-tab:p-0 max-tab:text-[#14152a] max-tab:text-[1.4rem]" aria-label={`Options for tier ${tier.name}`} title="Tier options"><Icon name="more" /></summary>
            <div className={TOOLS}>
            {!tier.locked && (
              <>
                <button onClick={() => act({ type: 'moveTier', id: tier.id, by: -1 })} disabled={!i} aria-label="Move tier up"><Icon name="up" /></button>
                <button onClick={() => act({ type: 'moveTier', id: tier.id, by: 1 })} disabled={i === list.tiers.length - 1} aria-label="Move tier down"><Icon name="down" /></button>
                <input type="color" value={tier.color} aria-label={`Colour of tier ${tier.name}`} onChange={(e) => act({ type: 'colorTier', id: tier.id, color: e.target.value })} />
                <button onClick={() => (tier.items.length ? setCopying(tier) : act({ type: 'duplicateTier', id: tier.id }))} aria-label="Duplicate tier" title="Duplicate"><Icon name="copy" /></button>
                <button onClick={() => setDeleting(tier)} disabled={list.tiers.length < 2} aria-label="Delete tier" title="Delete"><Icon name="x" /></button>
              </>
            )}
            <button onClick={() => act({ type: 'toggleLock', id: tier.id })} aria-pressed={!!tier.locked}>{tier.locked ? 'Unlock' : 'Lock'}</button>
            </div>
          </details>
        </section>
      ))}
      <button className="block mx-auto mt-0 mb-2.5" onClick={() => act({ type: 'addTier' })}>+ Add tier</button>
      {copying && (
        <Dialog title={`Duplicate tier ${copying.name}`} onClose={() => setCopying(null)}>
          <p>A show can only be in one place, so copying the contents moves them into the new tier.</p>
          <div className="row end">
            {[['Empty copy', false], ['Copy with its shows', true]].map(([label, withContents]) => (
              <button key={label} onClick={() => { act({ type: 'duplicateTier', id: copying.id, withContents }); setCopying(null); }}>{label}</button>
            ))}
          </div>
        </Dialog>
      )}
      {deleting && (
        <Dialog title={`Delete tier ${deleting.name}?`} onClose={() => setDeleting(null)}>
          <form onSubmit={(e) => { e.preventDefault(); act({ type: 'deleteTier', id: deleting.id, to: e.target.to.value }); setDeleting(null); }}>
            <label>Move its {deleting.items.length} shows to{' '}
              <select name="to">
                <option value="pool">Unranked</option>
                {list.tiers.filter((t) => t.id !== deleting.id && !t.locked).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <div className="row end"><button type="button" onClick={() => setDeleting(null)}>Cancel</button><button className="danger">Delete tier</button></div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
