import { useState } from 'react';
import { EXAMPLE, fetchMalList, readExportFile } from '../lib/mal.js';
import { pref } from '../lib/storage.js';

const GROUPS = [['Completed', ['completed']], ['Watching', ['watching']], ['On-hold / dropped', ['on_hold', 'dropped']], ['Plan to Watch', ['plan_to_watch']]];

export default function Importer({ open, signedIn, onImport, notify }) {
  const [username, setUsername] = useState(pref.get('username') ?? '');
  const [chosen, setChosen] = useState(['Completed']);
  const [progress, setProgress] = useState('');
  const statuses = GROUPS.filter(([g]) => chosen.includes(g)).flatMap(([, s]) => s);

  async function run(load) {
    setProgress('Loading…');
    try {
      if (!statuses.length) throw new Error('Tick at least one status');
      const items = (await load()).filter((i) => statuses.includes(i.status));
      if (!items.length) throw new Error('Nothing matches the chosen statuses');
      onImport(items);
    } catch (error) { notify(error.message, true); }
    setProgress('');
  }

  return (
    <details className="panel" open={open}>
      <summary>{signedIn ? 'Import from a file' : 'Import anime'}</summary>
      {!signedIn && (
        <form className="row" onSubmit={(e) => {
          e.preventDefault();
          if (!/^[A-Za-z0-9_-]{2,16}$/.test(username)) return notify('A username is 2–16 letters, digits, - or _', true);
          pref.set('username', username);
          run(() => fetchMalList(username, setProgress));
        }}>
          <input value={username} onChange={(e) => setUsername(e.target.value.trim())} placeholder="MyAnimeList username" aria-label="MyAnimeList username" />
          <button className="primary" disabled={!!progress}>Load list</button>
        </form>
      )}
      <fieldset className="row">
        <legend>Statuses to import</legend>
        {GROUPS.map(([g]) => (
          <label key={g}><input type="checkbox" checked={chosen.includes(g)} onChange={() => setChosen((c) => (c.includes(g) ? c.filter((x) => x !== g) : [...c, g]))} /> {g}</label>
        ))}
      </fieldset>
      <div className="row">
        <label className="file">Choose MAL export file
          <input type="file" accept=".xml,.gz" onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = '';
            if (file) run(async () => { const r = await readExportFile(file); if (r.username) pref.set('username', r.username); return r.items; });
          }} />
        </label>
        <button onClick={() => onImport(EXAMPLE)}>Try an example list</button>
      </div>
      <p role="status">{progress}</p>
    </details>
  );
}
