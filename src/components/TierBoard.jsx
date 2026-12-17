import { useState } from 'react';
import { LIMITS } from '../../shared/schema.js';
import Dialog from './Dialog.jsx';
import Zone from './Zone.jsx';
import Icon from './Icon.jsx';

function TierName({ tier, onRename }) {
  const [editing, setEditing] = useState(false);
  if (!editing) return <button className="tier-name" disabled={tier.locked} onClick={() => setEditing(true)} title="Rename">{tier.name}</button>;
  const done = (value) => { setEditing(false); if (value.trim()) onRename(value.trim()); };
  return (
    <input
      autoFocus className="tier-name" defaultValue={tier.name} maxLength={LIMITS.tierName} aria-label="Tier name"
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
        <section className="tier" key={tier.id} aria-label={`Tier ${tier.name}`}>
          <div className="label" style={{ '--tier': tier.color }}>
            <TierName tier={tier} onRename={(name) => act({ type: 'renameTier', id: tier.id, name })} />
            <span className="count">{tier.items.length}{tier.locked ? ' · locked' : ''}</span>
          </div>
          <Zone
            id={tier.id} ids={tier.items} items={list.items} same={list.same} settings={list.settings} locked={tier.locked}
            selected={selected} label={`Tier ${tier.name}`} empty="Drop shows here" onMove={onMove} onSelect={onSelect}
          />
          <details className="more" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
            <summary aria-label={`Options for tier ${tier.name}`} title="Tier options"><Icon name="more" /></summary>
            <div className="tools">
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
      <button className="add-tier" onClick={() => act({ type: 'addTier' })}>+ Add tier</button>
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
