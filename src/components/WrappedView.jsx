import { useMemo, useState } from "react";
import { Bars } from "./Charts.jsx";
import { computeWrapped, dayRange, trackingStart, yearRange } from "../lib/wrapped.js";
import { rangeLabel, renderWrapped } from "../lib/wrappedImage.js";
import { downloadBlob, slug } from "../lib/files.js";

const iso = (t) => new Date(t).toISOString().slice(0, 10);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function WrappedView({ list, lists, onSwitch, username }) {
  const thisYear = new Date().getUTCFullYear();
  const [mode, setMode] = useState("year");
  const [year, setYear] = useState(thisYear);
  const [from, setFrom] = useState(`${thisYear}-01-01`);
  const [to, setTo] = useState(iso(Date.now()));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const range = mode === "year" ? yearRange(year) : dayRange(from, to);
  const bad = !(range.from <= range.to) || Number.isNaN(range.from) || Number.isNaN(range.to);
  const w = useMemo(() => (bad ? null : computeWrapped(list, range)), [list, range.from, range.to, bad]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = trackingStart(list);
  const title = mode === "year" ? `My ${year} in Anime` : "My Anime Recap";

  async function save() {
    setBusy(true); setMsg("");
    try {
      const out = await renderWrapped(w, { title, listTitle: list.title, username }, setMsg);
      downloadBlob(`${slug(list.title)}-recap.png`, out.blob);
      setMsg(`Saved the image.${out.missing ? ` ${plural(out.missing, "cover")} couldn't be loaded and show the title instead.` : ""}`);
    } catch (e) { setMsg(`Couldn't create the image: ${e.message}`); }
    setBusy(false);
  }

  return (
    <div className="stack">
      <div className="panel row">
        {lists.length > 1 && (
          <label className="field">List
            <select value={list.id} onChange={(e) => onSwitch(e.target.value)}>{lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select>
          </label>
        )}
        <div className="seg" role="group" aria-label="Period">
          <button type="button" aria-pressed={mode === "year"} onClick={() => setMode("year")}>Calendar year</button>
          <button type="button" aria-pressed={mode === "range"} onClick={() => setMode("range")}>Custom dates</button>
        </div>
        {mode === "year"
          ? <label className="field">Year <input type="number" min="2000" max={thisYear} value={year} onChange={(e) => setYear(+e.target.value || thisYear)} /></label>
          : <><label className="field">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="field">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label></>}
      </div>

      <div className="panel hint" role="note">
        {start === null
          ? "Nothing has been recorded for this list yet. From now on the app notes when you add anime and when you move them between tiers, and this recap fills in as you go."
          : `Recording for this list began on ${new Date(start).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })}. Earlier activity isn't available, and watch dates and hours watched are never recorded.`}
        {w && w.coverage.undated > 0 && ` ${plural(w.coverage.undated, "anime")} in this list have no recorded date and aren't counted as added.`}
      </div>

      {bad ? <div className="panel warn" role="alert">Choose a start date that is before the end date.</div>
        : w.empty ? <div className="panel empty"><p>No recorded activity between {rangeLabel(range)}.</p><p className="hint">{w.coverage.partial && start !== null ? "That period starts before the app began recording." : "Add anime or move them between tiers and they will show up here."}</p></div>
        : (
          <div className="wrapped">
            <div className="wrapped-hero">
              <h3>{title}</h3>
              <p>{list.title} · {rangeLabel(range)}</p>
              <div className="tiles">
                <div className="tile"><span className="hint">Added</span><b>{w.addedCount}</b></div>
                <div className="tile"><span className="hint">Ranked</span><b>{w.rankedCount}</b></div>
                <div className="tile"><span className="hint">Tier changes</span><b>{w.moveCount}</b></div>
              </div>
            </div>
            {w.coverage.partial && <p className="hint">⚠ Limited coverage: part of this period is before recording began, so the numbers can be lower than what really happened.</p>}
            <div className="stat-grid">
              <div className="panel"><h3>Activity by month</h3>
                {w.months.length ? <Bars label="Activity by month" rows={w.months.map((m) => ({ key: m.key, label: m.label, count: m.added + m.ranked, text: `${m.added} added · ${m.ranked} ranked` }))} /> : <p className="hint">None.</p>}
              </div>
              <div className="panel"><h3>Highlights</h3>
                <ul className="title-list">
                  {w.tierUse[0] && <li>You placed the most anime in <b>{w.tierUse[0].label}</b> ({w.tierUse[0].count}).</li>}
                  {w.busiestDay && <li>Busiest day: <b>{w.busiestDay.day}</b> ({plural(w.busiestDay.count, "change")}).</li>}
                  {w.mostPopulatedNow && <li>Right now your fullest tier is <b>{w.mostPopulatedNow.name}</b> ({w.mostPopulatedNow.count}){w.mostPopulatedNow.tie ? ", tied" : ""}. That's today's list, not just this period.</li>}
                </ul>
              </div>
              <div className="panel"><h3>Highest scores</h3>
                {w.topRated.length ? <ol className="title-list">{w.topRated.map((i) => <li key={i.id}>{i.title} <span className="hint">{i.score}/10</span></li>)}</ol> : <p className="hint">None of the {plural(w.touchedCount, "anime")} from this period has a score.</p>}
              </div>
              <div className="panel"><h3>Genres and decades</h3>
                {w.genres.length ? <Bars label="Genres" rows={w.genres} /> : <p className="hint">No genre data for these anime.</p>}
                {w.decades.length > 0 && <Bars label="Decades" rows={w.decades} />}
              </div>
            </div>
            <div className="row">
              <button type="button" className="primary" onClick={save} disabled={busy}>{busy ? "Creating…" : "Save as image"}</button>
              <span className="hint" role="status">{msg}</span>
            </div>
          </div>
        )}
    </div>
  );
}
