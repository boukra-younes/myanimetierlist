import { useRef, useState } from "react";
import ConfirmDialog from "./ConfirmDialog.jsx";
import { LIMITS, SchemaError, exportList, exportWorkspace, itemCount, migrateAny, parseImport, rankedCount } from "../../shared/schema.js";
import { downloadBlob, downloadJson, readText, slug } from "../lib/files.js";
import { backupNow, listBackups, loadBackup } from "../lib/account.js";
import { listsInOrder } from "../lib/store.js";
import { addManualSnapshot, loadSnapshots, saveSnapshots } from "../lib/snapshots.js";
import { dropUnreadable, findUnreadable } from "../lib/storage.js";

const when = (ms) => (ms > 0 ? new Date(ms).toLocaleString() : "—");
const sameBoard = (a, b) => JSON.stringify([a.tiers.map((t) => [t.name, t.items]), a.pool]) === JSON.stringify([b.tiers.map((t) => [t.name, t.items]), b.pool]);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function ListsView({ store, dispatch, account, setStatus, onOpenEditor, flush }) {
  const lists = listsInOrder(store);
  const [newTitle, setNewTitle] = useState("");
  const [editing, setEditing] = useState(null); // { id, title, description }
  const [confirm, setConfirm] = useState(null); // { kind: "delete" | "import" | "restore", ... }
  const [backups, setBackups] = useState(null); // null = not loaded
  const [backupsBusy, setBackupsBusy] = useState(false);
  const [localSnaps, setLocalSnaps] = useState(loadSnapshots);
  const [unreadable, setUnreadable] = useState(findUnreadable);

  async function backUp() {
    const kept = saveSnapshots(addManualSnapshot(loadSnapshots(), store.ws));
    setLocalSnaps(kept);
    if (!account.me) return setStatus("Backup saved on this device.");
    try {
      if (flush && !(await flush())) throw new Error("your latest changes haven't reached your account yet");
      await backupNow();
      setBackups(null);
      setStatus("Backup saved on this device and in your account.");
    } catch (e) {
      setStatus(`Backup saved on this device, but not in your account (${e.message}).`, true);
    }
  }
  const fileRef = useRef(null);
  const full = lists.length >= LIMITS.lists;

  function create(e) {
    e.preventDefault();
    dispatch({ type: "createList", title: newTitle });
    setNewTitle("");
    setStatus("Created a new tier list with the default tiers.");
    onOpenEditor();
  }

  function saveEdit(e) {
    e.preventDefault();
    dispatch({ type: "updateListMeta", id: editing.id, title: editing.title, description: editing.description });
    setEditing(null);
  }

  async function onFile(file) {
    if (!file) return;
    try {
      const { lists: incoming, warnings, templates, watchlist, dismissed } = parseImport(await readText(file));
      setConfirm({ kind: "import", lists: incoming, templates, watchlist, dismissed, skip: new Set(), warnings, fileName: file.name });
    } catch (err) {
      setStatus(err instanceof SchemaError ? `Couldn't import ${file.name}: ${err.message}` : `Couldn't read ${file.name}.`, true);
    }
  }

  async function showBackups() {
    setBackupsBusy(true);
    try { setBackups(await listBackups()); }
    catch (e) { setStatus(e.loggedOut ? "Log in again to see your backups." : `Couldn't load backups (${e.message}).`, true); }
    setBackupsBusy(false);
  }

  async function pickBackup(b) {
    setBackupsBusy(true);
    try {
      const ws = migrateAny(await loadBackup(b.id)).ws;
      const stamp = new Date(b.at).toLocaleString();
      const restored = Object.values(ws.lists).map((l) => ({ ...l, title: `${l.title} (backup ${stamp})`.slice(0, LIMITS.title) }));
      setConfirm({ kind: "restore", lists: restored, skip: new Set(), warnings: [], at: stamp });
    } catch (e) {
      setStatus(`Couldn't open that backup (${e.message}).`, true);
    }
    setBackupsBusy(false);
  }

  function pickLocal(snap) {
    try {
      const ws = migrateAny(snap.ws).ws;
      const stamp = new Date(snap.at).toLocaleString();
      const restored = Object.values(ws.lists).map((l) => ({ ...l, title: `${l.title} (backup ${stamp})`.slice(0, LIMITS.title) }));
      setConfirm({ kind: "restore", lists: restored, skip: new Set(), warnings: [], at: stamp });
    } catch (e) {
      setStatus("That snapshot couldn't be read.", true);
    }
  }

  function doConfirm() {
    const c = confirm;
    setConfirm(null);
    if (c.kind === "delete") {
      dispatch({ type: "deleteList", id: c.list.id });
      setStatus(`Deleted “${c.list.title}”.`);
    } else {
      const chosen = c.lists.filter((_, i) => !c.skip?.has(i));
      if (!chosen.length) return setStatus("No lists were selected, so nothing was added.");
      dispatch({ type: "importLists", lists: chosen, templates: c.templates, watchlist: c.watchlist, dismissed: c.dismissed });
      setStatus(`Added ${plural(chosen.length, "list")} as new. Nothing you already had was changed.`);
      onOpenEditor();
    }
  }

  return (
    <section className="stack">
      <div className="row spread">
        <h2>My Lists ({lists.length})</h2>
        <div className="row">
          <button type="button" onClick={() => fileRef.current?.click()}>Import JSON…</button>
          <button type="button" onClick={() => downloadJson("anime-tier-lists-all.json", exportWorkspace(store.ws))}>Export all (JSON)</button>
          <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={(e) => { onFile(e.target.files[0]); e.target.value = ""; }} />
        </div>
      </div>

      <form className="panel row" onSubmit={create}>
        <input type="text" className="grow" placeholder="Name for a new list (optional)" aria-label="New tier list name" maxLength={LIMITS.title}
          value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
        <button type="submit" className="primary" disabled={full}>New tier list</button>
        {full && <span className="hint">You've reached the limit of {LIMITS.lists} lists.</span>}
        <span className="hint">New lists start with the default S–F tiers. Use Duplicate to copy an existing list.</span>
      </form>

      <ul className="list-grid">
        {lists.map((l) => {
          const active = l.id === store.activeId;
          return (
            <li key={l.id} className={`list-card${active ? " active" : ""}`} aria-current={active ? "true" : undefined}>
              {editing?.id === l.id ? (
                <form className="stack" onSubmit={saveEdit}>
                  <input type="text" aria-label="List title" maxLength={LIMITS.title} value={editing.title} autoFocus
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                  <textarea aria-label="List description" rows={3} maxLength={LIMITS.description} placeholder="Description (optional)"
                    value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
                  <div className="row">
                    <button type="submit" className="primary">Save</button>
                    <button type="button" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="row spread">
                    <h3>{l.title}</h3>
                    {active && <span className="pill">Open</span>}
                  </div>
                  {l.description && <p className="hint">{l.description}</p>}
                  <p className="hint">{itemCount(l)} anime · {rankedCount(l)} ranked · {l.pool.length} unranked</p>
                  <p className="hint">Last edited {when(l.updatedAt)}</p>
                  <div className="row">
                    <button type="button" className={active ? "" : "primary"} onClick={() => { dispatch({ type: "switchList", id: l.id }); onOpenEditor(); }}>
                      {active ? "Go to editor" : "Open"}
                    </button>
                    <button type="button" onClick={() => setEditing({ id: l.id, title: l.title, description: l.description })}>Rename / edit</button>
                    <button type="button" disabled={full} onClick={() => { dispatch({ type: "duplicateList", id: l.id }); setStatus(`Duplicated “${l.title}”.`); }}>Duplicate</button>
                    <button type="button" onClick={() => downloadJson(`${slug(l.title)}.tierlist.json`, exportList(l))}>Export JSON</button>
                    <button type="button" className="danger-outline" onClick={() => setConfirm({ kind: "delete", list: l })}>Delete</button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>

      {unreadable.length > 0 && (
        <div className="warn" role="alert">
          <b>Some saved data from this browser couldn't be read.</b> It is kept safe and untouched.{" "}
          {unreadable.map((u) => (
            <span key={u.key} className="row">
              <button type="button" onClick={() => downloadBlob(`unreadable-${u.key}.txt`, new Blob([u.raw], { type: "text/plain" }))}>Download it</button>
              <button type="button" onClick={() => { dropUnreadable(u.key); setUnreadable(findUnreadable()); }}>Discard it</button>
            </span>
          ))}
        </div>
      )}

      <div className="panel">
        <div className="row spread">
          <h2>Backups</h2>
          <button type="button" className="primary" onClick={backUp}>Back up now</button>
        </div>
        <p className="hint">Export JSON saves a file you keep yourself. {account.me
          ? "While you're logged in, snapshots of your account are also kept automatically (the latest 10)."
          : "Log in with MyAnimeList to also get automatic account snapshots."}</p>
        <h3>Snapshots on this device</h3>
        {!localSnaps.length ? <p className="hint">None yet. One is taken automatically before your next change (at most every 15 minutes, and before anything that removes most of your anime). The latest 5 automatic ones and 5 of your own are kept.</p> : (
          <ul className="backup-list">
            {localSnaps.map((sn) => (
              <li key={sn.at} className="row spread">
                <span>{new Date(sn.at).toLocaleString()}{sn.manual && <b> · your backup</b>} <span className="hint">· {plural(sn.lists, "list")}, {sn.items} anime</span></span>
                <button type="button" onClick={() => pickLocal(sn)}>Restore as new lists…</button>
              </li>
            ))}
          </ul>
        )}
        {account.me && (
          <>
            <h3>Account snapshots</h3>
            <div className="row">
              <button type="button" onClick={showBackups} disabled={backupsBusy}>{backupsBusy ? "Loading…" : backups ? "Refresh backups" : "Show account backups"}</button>
            </div>
            {backups && !backups.length && <p className="hint">No snapshots yet. The first one is made the next time your lists are saved after a change.</p>}
            {backups?.length > 0 && (
              <ul className="backup-list">
                {backups.map((b) => (
                  <li key={b.id} className="row spread">
                    <span>{new Date(b.at).toLocaleString()} <span className="hint">· {plural(b.lists, "list")}, {b.items} anime</span></span>
                    <button type="button" disabled={backupsBusy} onClick={() => pickBackup(b)}>Restore as new lists…</button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirm?.kind === "delete"}
        title="Delete this tier list?"
        confirmLabel="Delete list"
        danger
        onConfirm={doConfirm}
        onCancel={() => setConfirm(null)}
      >
        <p><b>{confirm?.list?.title}</b> and all its rankings will be removed{account.me ? " from your account too" : ""}. This can't be undone, but if you're logged in a recent backup may still have it.</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm?.kind === "import" || confirm?.kind === "restore"}
        title={confirm?.kind === "restore" ? `Restore backup from ${confirm?.at}?` : `Import ${confirm?.fileName ?? "file"}?`}
        confirmLabel={`Add ${plural((confirm?.lists?.length ?? 0) - (confirm?.skip?.size ?? 0), "list")}`}
        onConfirm={doConfirm}
        onCancel={() => setConfirm(null)}
      >
        <p>These will be added as <b>new lists</b>. Your existing lists won't be changed.</p>
        <ul className="plain">
          {confirm?.lists?.map((l, i) => (
            <li key={i}>
              <label className="chk">
                <input type="checkbox" checked={!confirm.skip?.has(i)} onChange={() => {
                  const skip = new Set(confirm.skip);
                  if (!skip.delete(i)) skip.add(i);
                  setConfirm({ ...confirm, skip });
                }} />
                <span><b>{l.title}</b> · {itemCount(l)} anime, {rankedCount(l)} ranked{lists.some((x) => sameBoard(x, l)) && " · identical to a list you already have"}</span>
              </label>
            </li>
          ))}
        </ul>
        {confirm?.warnings?.length > 0 && (
          <details><summary className="hint">{plural(confirm.warnings.length, "thing")} repaired while reading</summary>
            <ul>{confirm.warnings.slice(0, 20).map((w, i) => <li key={i} className="hint">{w}</li>)}</ul>
          </details>
        )}
      </ConfirmDialog>
    </section>
  );
}
