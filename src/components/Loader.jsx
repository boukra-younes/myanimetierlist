import { useState } from "react";
import { fetchListByUsername, fetchCovers, isValidUsername, parseExport, readExportFile } from "../lib/mal.js";
import { loadPref, savePref } from "../lib/tierState.js";

const DEMO = [
  [5114, 10], [9253, 9], [1535, 9], [16498, 8], [11061, 8], [32281, 7], [20583, 9], [30276, 10],
  [38000, 8], [40748, 7], [1, 9], [21, 10], [28851, 8], [37521, 7], [44511, 6], [52991, 8],
];

export default function Loader({ username, setUsername, importList, addCovers, needsCover, setStatus, busy, setBusy }) {
  const [inc, setInc] = useState({ completed: true, watching: true, plan: false, other: false });

  const statusCodes = () => [...(inc.completed ? [2] : []), ...(inc.watching ? [1] : []), ...(inc.plan ? [6] : []), ...(inc.other ? [3, 4] : [])];
  const statusNames = () => [...(inc.completed ? ["Completed"] : []), ...(inc.watching ? ["Watching"] : []), ...(inc.plan ? ["Plan to Watch"] : []), ...(inc.other ? ["On-Hold", "Dropped"] : [])];

  async function withCovers(list, who) {
    importList(list);
    const need = needsCover(list.map((a) => a.id));
    if (need.length) {
      try {
        addCovers(await fetchCovers(need, (m) => setStatus(m)));
      } catch (e) {
        setStatus(`Loaded the list, but cover art couldn't be fetched (${e.message}). Titles are shown instead.`, true);
        return;
      }
    }
    setStatus(`Loaded ${list.length} shows${who ? ` for ${who}` : ""}. Start ranking below.`);
  }

  async function onSubmit(e) {
    e.preventDefault();
    const user = username.trim();
    if (!isValidUsername(user)) return setStatus("That doesn't look like a MyAnimeList username (2–16 letters, numbers, - or _).", true);
    const codes = statusCodes();
    if (!codes.length) return setStatus("Tick at least one of Completed, Watching or On-hold / dropped.", true);
    savePref("user", user);
    setBusy(true);
    try {
      const list = await fetchListByUsername(user, codes, (m) => setStatus(m));
      if (!list.length) setStatus(`${user}'s list has no shows in the statuses you ticked.`, true);
      else { importList(list); setStatus(`Loaded ${list.length} shows for ${user}. Start ranking below.`); }
    } catch (err) {
      setStatus(err.message, true);
    }
    setBusy(false);
  }

  async function onFile(file) {
    if (!file) return;
    setBusy(true);
    try {
      setStatus(`Reading ${file.name}…`);
      const { user, list } = parseExport(await readExportFile(file), statusNames());
      if (!list.length) setStatus("No shows in that file matched the boxes you ticked.", true);
      else await withCovers(list, user);
    } catch (err) {
      setStatus(err.message, true);
    }
    setBusy(false);
  }

  async function demo() {
    setBusy(true);
    setStatus("Loading example list…");
    await withCovers(DEMO.map(([id, score], i) => ({ id: String(id), title: `#${id}`, status: i % 5 === 4 ? "Watching" : "Completed", score })), "the example");
    setBusy(false);
  }

  const check = (key, label) => (
    <label className="chk">
      <input id={`inc-${key}`} type="checkbox" checked={inc[key]} onChange={(e) => setInc({ ...inc, [key]: e.target.checked })} /> {label}
    </label>
  );

  return (
    <section className="panel">
      <h2 className="sr-only">Load your list</h2>
      <form className="row" onSubmit={onSubmit} autoComplete="on">
        <input
          id="username"
          name="username"
          type="text"
          className="grow"
          placeholder="MyAnimeList username"
          aria-label="MyAnimeList username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <button className="primary" type="submit" disabled={busy}>{busy ? "Loading…" : "Get my list"}</button>
        {check("completed", "Completed")}
        {check("watching", "Watching")}
        {check("plan", "Plan to watch")}
        {check("other", "On-hold / dropped")}
        <button type="button" onClick={demo} disabled={busy}>Try an example list</button>
      </form>
      <details>
        <summary className="hint">Username not working? Load your MAL export file instead</summary>
        <ol className="steps">
          <li>Open <a href="https://myanimelist.net/panel.php?go=export" target="_blank" rel="noopener noreferrer">myanimelist.net/panel.php?go=export</a> while logged in.</li>
          <li>Choose <b>Anime List</b> and click <b>Export My List</b>. You get a file like <code>animelist_…xml.gz</code>.</li>
          <li>Choose that file below (no need to unzip it).</li>
        </ol>
        <label className="btn" htmlFor="export-file">Choose MAL export file</label>
        <input id="export-file" type="file" hidden accept=".xml,.gz,application/xml,application/gzip"
          onChange={(e) => { onFile(e.target.files[0]); e.target.value = ""; }} />
      </details>
    </section>
  );
}

export const initialUsername = () => loadPref("user", "");
