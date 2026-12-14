import { useState } from 'react';
import { LIMITS, exportJSON, migrateAny, newId, newList, parseImport, rankedCount } from '../../shared/schema.js';
import * as api from '../lib/account.js';
import { duplicateList } from '../lib/store.js';
import { readSnapshots } from '../lib/snapshots.js';
import { keyFor } from '../lib/storage.js';
import { download } from '../lib/download.js';
import { Cover } from './AnimeCard.jsx';
import Dialog, { Confirm } from './Dialog.jsx';

const asNew = (ws) => Object.values(ws.lists).filter((l) => Object.keys(l.items).length)
  .map((l) => ({ ...l, id: newId(), title: `${l.title} (restored)`.slice(0, LIMITS.title) }));

function Backups({ user, onAdd, notify }) {
  const [remote, setRemote] = useState(null);
  const local = readSnapshots(keyFor(user?.id));
  const restore = (ws) => {
    const lists = ws ? asNew(ws) : [];
    if (!lists.length) return notify('That backup holds no anime', true);
    onAdd(lists);
    notify(`Restored ${lists.length} list(s) as new lists`);
  };
  const refresh = async () => {
    const { status, body } = await api.listBackups().catch(() => ({ status: 0 }));
    if (status === 200) setRemote(body.backups);
    else notify(body?.error ?? 'Could not load account backups', true);
  };
  const row = (at, lists, items, load) => (
    <li key={at} className="row">
      <span>{new Date(at).toLocaleString()} · {lists} list(s), {items} anime</span>
      <button onClick={async () => restore(migrateAny(await load()))}>Restore as new lists…</button>
    </li>
  );
  return (
    <details className="panel">
      <summary>Backups</summary>
      <h3>On this device</h3>
      {local.length ? <ul>{local.map((s) => row(s.at, s.lists, s.items, () => s.workspace))}</ul> : <p className="muted">No snapshots yet.</p>}
      <h3>In your account</h3>
      {!user ? <p className="muted">Log in to use account backups.</p> : (
        <>
          <div className="row">
            <button onClick={refresh}>Show backups</button>
            <button onClick={async () => {
              const { status, body } = await api.backupNow().catch(() => ({ status: 0 }));
              if (status !== 200) return notify(body?.error ?? 'Backup failed', true);
              notify('Backed up what your account holds');
              refresh();
            }}>Back up now</button>
          </div>
          {remote && (remote.length
            ? <ul>{remote.map((b) => row(b.at, b.lists, b.items, async () => (await api.getBackup(b.id)).body?.workspace))}</ul>
            : <p className="muted">No account backups yet.</p>)}
        </>
      )}
    </details>
  );
}

export default function ListsView({ ws, activeId, user, dispatch, onOpen, notify }) {
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [preview, setPreview] = useState(null);
  const lists = Object.values(ws.lists).sort((a, b) => a.createdAt - b.createdAt);
  const add = (items) => dispatch({ type: 'addLists', lists: items });
  const full = lists.length >= LIMITS.lists;

  return (
    <>
      <h1>My Lists</h1>
      <form className="row" onSubmit={(e) => {
        e.preventDefault();
        const list = newList(e.target.name.value.trim() || 'New list');
        add([list]);
        onOpen(list.id);
      }}>
        <input name="name" placeholder="List name (optional)" aria-label="New list name" maxLength={LIMITS.title} />
        <button className="primary" disabled={full}>Create list</button>
        <button type="button" onClick={() => download('anime-tier-lists.json', exportJSON(ws))}>Export all</button>
        <label className="file">Import JSON
          <input type="file" accept=".json" onChange={async (e) => {
            const file = e.target.files[0];
            e.target.value = '';
            if (!file) return;
            try {
              if (file.size > LIMITS.importBytes) throw new Error('file is larger than 8 MB');
              setPreview(parseImport(await file.text()));
            } catch (error) { notify(`Import failed: ${error.message}`, true); }
          }} />
        </label>
      </form>

      <ul className="lists">
        {lists.map((l) => {
          const total = Object.keys(l.items).length;
          const ranked = rankedCount(l);
          const top = [...l.tiers.flatMap((t) => t.items), ...l.pool].slice(0, 5);
          return (
            <li key={l.id} className="panel">
              <h2>{l.title} {l.id === activeId && <span className="pill">Open</span>}</h2>
              {l.description && <p>{l.description}</p>}
              <p className="muted">{total} anime · {ranked} ranked · {total - ranked} unranked · edited {new Date(l.updatedAt).toLocaleDateString()}</p>
              <div className="preview" aria-hidden="true">{top.map((id) => <span key={id}><Cover item={l.items[id]} /></span>)}</div>
              <div className="row">
                <button className="primary" onClick={() => onOpen(l.id)}>Open in editor</button>
                <button onClick={() => setEditing(l)}>Rename</button>
                <button disabled={full} onClick={() => add([duplicateList(l)])}>Duplicate</button>
                <button onClick={() => download(`${l.title.replace(/[^\w-]+/g, '_')}.json`, exportJSON(ws, l.id))}>Export</button>
                <button className="danger" onClick={() => setDeleting(l)}>Delete</button>
              </div>
            </li>
          );
        })}
      </ul>

      <Backups user={user} onAdd={add} notify={notify} />

      {editing && (
        <Dialog title="Rename list" onClose={() => setEditing(null)}>
          <form onSubmit={(e) => {
            e.preventDefault();
            dispatch({ type: 'editList', listId: editing.id, title: e.target.title.value, description: e.target.description.value });
            setEditing(null);
          }}>
            <label>Title<input name="title" defaultValue={editing.title} maxLength={LIMITS.title} required /></label>
            <label>Description<textarea name="description" defaultValue={editing.description} maxLength={LIMITS.description} /></label>
            <div className="row end"><button className="primary">Save</button></div>
          </form>
        </Dialog>
      )}
      {deleting && (
        <Confirm title={`Delete “${deleting.title}”?`} message={`This removes the list and its ${Object.keys(deleting.items).length} anime. Export it first if you may want it back.`}
          action="Delete list" onClose={() => setDeleting(null)} onConfirm={() => dispatch({ type: 'deleteList', listId: deleting.id })} />
      )}
      {preview && (
        <Dialog title="Import as new lists" onClose={() => setPreview(null)}>
          <ul>{preview.map((l) => <li key={l.id}>{l.title}: {Object.keys(l.items).length} anime, {l.tiers.length} tiers</li>)}</ul>
          <div className="row end"><button className="primary" onClick={() => { add(preview); setPreview(null); notify('Imported'); }}>Import</button></div>
        </Dialog>
      )}
    </>
  );
}
