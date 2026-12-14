import { useState } from 'react';
import { LIMITS } from '../../shared/schema.js';
import { Cover } from './AnimeCard.jsx';
import { Confirm } from './Dialog.jsx';

export const BACKGROUNDS = { '': 'Theme default', midnight: 'Midnight', forest: 'Forest', dusk: 'Dusk', paper: 'Paper' };

function Templates({ list, templates, dispatch, act }) {
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState(null);
  const all = Object.values(templates);
  return (
    <section>
      <h3>Tier templates</h3>
      <form className="row" onSubmit={(e) => { e.preventDefault(); dispatch({ type: 'saveTemplate', listId: list.id, name }); setName(''); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.tierName} placeholder="Template name" aria-label="Template name" />
        <button disabled={!name.trim() || all.length >= LIMITS.templates}>Save current tiers</button>
      </form>
      <ul className="plain">
        {all.map((t) => (
          <li key={t.id} className="row">
            <span>{t.name} <span className="muted">({t.tiers.map((x) => x.name).join(', ')})</span></span>
            <button onClick={() => act({ type: 'applyTemplate', tiers: t.tiers, mode: 'replace' })}>Replace</button>
            <button onClick={() => act({ type: 'applyTemplate', tiers: t.tiers, mode: 'append' })}>Append</button>
            <button className="danger" onClick={() => setDeleting(t)}>Delete</button>
          </li>
        ))}
      </ul>
      <p className="muted">Replace keeps shows in tiers with the same name; others go to Unranked. Locked tiers stay. Undo reverses it.</p>
      {deleting && (
        <Confirm title={`Delete template “${deleting.name}”?`} message="Your lists are not changed. This cannot be undone." action="Delete template"
          onClose={() => setDeleting(null)} onConfirm={() => dispatch({ type: 'deleteTemplate', listId: list.id, id: deleting.id })} />
      )}
    </section>
  );
}

function RandomPick({ list, onJump }) {
  const [scope, setScope] = useState('pool');
  const [picked, setPicked] = useState(null);
  const ids = scope === 'pool' ? list.pool : Object.keys(list.items);
  const roll = () => {
    const others = ids.length > 1 ? ids.filter((id) => id !== picked) : ids;
    setPicked(others[Math.floor(Math.random() * others.length)] ?? null);
  };
  const item = list.items[picked];
  return (
    <section>
      <h3>Random anime</h3>
      <div className="row">
        <select value={scope} onChange={(e) => { setScope(e.target.value); setPicked(null); }} aria-label="Pick from">
          <option value="pool">From Unranked</option>
          <option value="all">From the whole list</option>
        </select>
        <button onClick={roll} disabled={!ids.length}>{item ? 'Pick another' : 'Pick one'}</button>
      </div>
      {item && (
        <div className="row">
          <span className="thumb"><Cover item={item} /></span>
          <span role="status">{item.title}</span>
          <button onClick={() => onJump(item.id)}>Jump to it</button>
        </div>
      )}
    </section>
  );
}

function Recent({ list, onOpen }) {
  const latest = (key) => Object.values(list.items).filter((i) => i[key]).sort((a, b) => b[key] - a[key]).slice(0, 6);
  return (
    <section>
      <h3>Recent activity</h3>
      {[['Recently added', 'addedAt'], ['Recently ranked', 'rankedAt']].map(([label, key]) => (
        <div key={key}>
          <h4>{label}</h4>
          <ul className="plain">
            {latest(key).map((i) => <li key={i.id}><button className="link" onClick={() => onOpen(i.id)}>{i.title}</button> <span className="muted">{new Date(i[key]).toLocaleDateString()}</span></li>)}
            {!latest(key).length && <li className="muted">Nothing yet.</li>}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default function BoardTools({ list, templates, dispatch, act, setting, onJump, onOpen }) {
  const bg = list.settings.background ?? '';
  const [open, setOpen] = useState(false);
  return (
    <details className="panel" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Board tools</summary>
      {open && (
        <div className="tool-grid">
          <Templates list={list} templates={templates} dispatch={dispatch} act={act} />
          <section>
            <h3>Background</h3>
            <div className="row">
              {Object.entries(BACKGROUNDS).map(([value, label]) => (
                <button key={value} className={bg === value ? 'primary' : ''} aria-pressed={bg === value} onClick={() => setting({ background: value })}>{label}</button>
              ))}
              <label>Custom <input type="color" value={bg.startsWith('#') ? bg : '#20233a'} onChange={(e) => setting({ background: e.target.value })} /></label>
            </div>
          </section>
          <RandomPick key={list.id} list={list} onJump={onJump} />
          <Recent list={list} onOpen={onOpen} />
        </div>
      )}
    </details>
  );
}
