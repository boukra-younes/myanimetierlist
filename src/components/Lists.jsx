import { useState } from 'react';
import { CARD, LABEL, TAGS } from '../lib/ui.js';
import { MAX_IN_LIST, MAX_LISTS, NAME_MAX, addToList, createList, deleteList, listsOf, removeFromList, renameList } from '../lib/collections.js';
import Dialog, { Confirm } from './Dialog.jsx';
import Icon from './Icon.jsx';

/** A box for a new list's name. onCreated(lists, newId) follows onChange(lists). */
function NewList({ lists, onChange, onCreated }) {
  const [name, setName] = useState('');
  const taken = lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase());
  const submit = (e) => {
    e.preventDefault();
    const next = createList(lists, name);
    if (next === lists) return;
    onChange(next);
    onCreated?.(next, next.at(-1).id);
    setName('');
  };
  return (
    <form className="row" onSubmit={submit}>
      <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="New list, such as Comfort anime" aria-label="New list name" />
      <button disabled={!name.trim() || taken || lists.length >= MAX_LISTS}><Icon name="check" /> Create</button>
      {taken && <span className="muted">You already have a list with that name.</span>}
      {lists.length >= MAX_LISTS && <span className="muted">You can have {MAX_LISTS} lists.</span>}
    </form>
  );
}

/** Put the chosen shows in one of the lists (or a new one). */
export function AddToList({ lists, ids, onChange, onClose, notify }) {
  const put = (listId, next = lists) => {
    const after = addToList(next, listId, ids);
    onChange(after);
    const added = after.find((l) => l.id === listId).ids.length - (next.find((l) => l.id === listId)?.ids.length ?? 0);
    notify?.(added ? `Added ${added} to “${after.find((l) => l.id === listId).name}”` : `Already in “${after.find((l) => l.id === listId).name}”`);
    onClose();
  };
  return (
    <Dialog title={`Add ${ids.length} to a list`} onClose={onClose}>
      {lists.length > 0 && (
        <ul className="plain grid gap-1.5 mt-0 mb-3 [&_button]:flex [&_button]:justify-between [&_button]:items-center [&_button]:gap-3 [&_button]:w-full [&_button]:text-left" aria-label="Your lists">
          {lists.map((l) => <li key={l.id}><button onClick={() => put(l.id)}><span>{l.name}</span><span className="muted">{l.ids.length} {l.ids.length === 1 ? 'show' : 'shows'}</span></button></li>)}
        </ul>
      )}
      <NewList lists={lists} onChange={onChange} onCreated={(next, id) => put(id, next)} />
    </Dialog>
  );
}

/** Rename and delete lists, and see what is in them. Shows themselves are never deleted from here. */
export function ManageLists({ lists, onChange, onShow, onClose }) {
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [deleting, setDeleting] = useState(null);
  const save = () => { onChange(renameList(lists, editing, draft)); setEditing(null); };
  return (
    <Dialog title="Your lists" onClose={onClose}>
      <ul className="plain grid gap-1.5 mt-0 mb-3">
        {lists.map((l) => (
          <li key={l.id} className="row">
            {editing === l.id
              ? (
                <form className="row flex-auto justify-start text-left" onSubmit={(e) => { e.preventDefault(); save(); }}>
                  <input value={draft} maxLength={NAME_MAX} autoFocus onChange={(e) => setDraft(e.target.value)} aria-label={`New name for ${l.name}`} />
                  <button className="primary" disabled={!draft.trim()}>Save</button>
                  <button type="button" onClick={() => setEditing(null)}>Cancel</button>
                </form>
              )
              : (
                <>
                  <button className="link flex-auto justify-start text-left" onClick={() => { onShow(l.id); onClose(); }}>{l.name} <span className="muted">· {l.ids.length}</span></button>
                  <button onClick={() => { setEditing(l.id); setDraft(l.name); }} aria-label={`Rename ${l.name}`}>Rename</button>
                  <button className="danger" onClick={() => setDeleting(l)} aria-label={`Delete ${l.name}`}><Icon name="x" /> Delete</button>
                </>
              )}
          </li>
        ))}
        {!lists.length && <li className="muted">No lists yet. Make one below, or from a show&rsquo;s details.</li>}
      </ul>
      <NewList lists={lists} onChange={onChange} />
      <p className="muted">Deleting a list never deletes the shows in it.</p>
      {deleting && <Confirm title={`Delete the list “${deleting.name}”?`} message="The shows in it stay where they are." action="Delete list"
        onConfirm={() => onChange(deleteList(lists, deleting.id))} onClose={() => setDeleting(null)} />}
    </Dialog>
  );
}

/** In a show's details: which lists it is in. */
export function ListsCard({ lists, id, onChange }) {
  const here = new Set(listsOf(lists, id).map((l) => l.id));
  const toggle = (l) => onChange(here.has(l.id) ? removeFromList(lists, l.id, [id]) : addToList(lists, l.id, [id]));
  return (
    <section className={CARD} aria-label="Your lists">
      <h3 className={LABEL}>Your lists</h3>
      {lists.length > 0 && (
        <div className={TAGS}>
          {lists.map((l) => (
            <button key={l.id} className="tag inline-flex items-center gap-1.5 cursor-pointer aria-pressed:bg-accent aria-pressed:border-accent aria-pressed:text-white" aria-pressed={here.has(l.id)} disabled={!here.has(l.id) && l.ids.length >= MAX_IN_LIST} onClick={() => toggle(l)}>
              {here.has(l.id) && <Icon name="check" />} {l.name}
            </button>
          ))}
        </div>
      )}
      <NewList lists={lists} onChange={onChange} onCreated={(next, newId) => onChange(addToList(next, newId, [id]))} />
    </section>
  );
}
