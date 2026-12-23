import { useState } from 'react';
import { LIMITS, exportJSON, migrateAny, parseImport } from '../../shared/schema.js';
import * as api from '../lib/account.js';
import { readSnapshots } from '../lib/snapshots.js';
import { keyFor } from '../lib/storage.js';
import { saveText } from '../lib/saveFile.js';
import Dialog from './Dialog.jsx';

function Backups({ user, onAdd, notify }) {
  const [remote, setRemote] = useState(null);
  const local = readSnapshots(keyFor(user?.id));
  const restore = (ws) => {
    const lists = ws ? Object.values(ws.lists).filter((l) => Object.keys(l.items).length) : [];
    if (!lists.length) return notify('That backup holds no anime', true);
    onAdd(lists);
    notify('Added back everything missing from that backup');
  };
  const refresh = async () => {
    const { status, body } = await api.listBackups().catch(() => ({ status: 0 }));
    if (status === 200) setRemote(body.backups);
    else notify(body?.error ?? 'Could not load account backups', true);
  };
  const row = (at, items, load) => (
    <li key={at} className="row">
      <span>{new Date(at).toLocaleString()} · {items} anime</span>
      <button onClick={async () => restore(migrateAny(await load()))}>Add back missing shows</button>
    </li>
  );
  return (
    <details className="panel">
      <summary>Backups</summary>
      <h3>On this device</h3>
      {local.length ? <ul>{local.map((s) => row(s.at, s.items, () => s.workspace))}</ul> : <p className="muted">No snapshots yet.</p>}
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
            ? <ul>{remote.map((b) => row(b.at, b.items, async () => (await api.getBackup(b.id)).body?.workspace))}</ul>
            : <p className="muted">No account backups yet.</p>)}
        </>
      )}
    </details>
  );
}

export default function YourData({ ws, user, dispatch, notify }) {
  const [preview, setPreview] = useState(null);
  const listId = Object.keys(ws.lists)[0];
  const add = (lists) => dispatch({ type: 'addShows', listId, lists });
  return (
    <section aria-label="Your data">
      <h3>Your data</h3>
      <div className="row">
        <button onClick={() => saveText('anime-tier-list.json', exportJSON(ws), notify)}>Export</button>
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
      </div>
      <Backups user={user} onAdd={add} notify={notify} />
      {preview && (
        <Dialog title="Import into your tier list" onClose={() => setPreview(null)}>
          <p>{preview.reduce((n, l) => n + Object.keys(l.items).length, 0)} anime. Shows you already have keep their place.</p>
          <div className="row end"><button className="primary" onClick={() => { add(preview); setPreview(null); notify('Imported'); }}>Import</button></div>
        </Dialog>
      )}
    </section>
  );
}
