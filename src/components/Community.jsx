import { useCallback, useEffect, useState } from "react";
import CoverFace from "./CoverFace.jsx";
import { api } from "../lib/community.js";
import { compareLists, publicIdFrom } from "../lib/compare.js";
import { login } from "../lib/account.js";
import { copyText } from "../lib/files.js";
import { malUrl } from "../lib/media.js";

/** Loading / error / data for one request. */
export function useApi(path) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({});
  const key = `${path}#${attempt}`;
  useEffect(() => {
    if (!path) return;
    let live = true;
    api(path).then((data) => live && setState({ key, data })).catch((error) => live && setState({ key, error }));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return state.key === key ? { ...state, reload } : { loading: !!path, reload };
}

export function Status({ q }) {
  if (q.loading) return <p className="hint" role="status">Loading…</p>;
  if (!q.error) return null;
  return (
    <div className="warn" role="alert">
      {q.error.message}{" "}
      {q.error.status === 401 ? <button type="button" onClick={login}>Log in</button> : <button type="button" onClick={q.reload}>Try again</button>}
    </div>
  );
}

export async function sharePublic(url, title) {
  if (navigator.share) {
    try { await navigator.share({ url, title }); return ""; } catch (e) { if (e.name === "AbortError") return ""; }
  }
  return (await copyText(url)) ? "Link copied." : `Copy this link: ${url}`;
}

export function ListCards({ lists, extra }) {
  const [msg, setMsg] = useState("");
  return (
    <>
      <p className="hint" role="status">{msg}</p>
      <ul className="list-grid">
        {lists.map((l) => (
          <li key={l.id} className="list-card">
            <h3><a href={`/s/${l.id}`}>{l.title}</a></h3>
            <div className="preview">{l.preview.map((img) => <span key={img} className="card static"><CoverFace img={img} title="" showTitle={false} /></span>)}</div>
            {l.description && <p className="hint">{l.description}</p>}
            <p className="hint">{l.creator ? `by ${l.creator} · ` : ""}{l.ranked} ranked · ♥ {l.favorites}</p>
            <div className="row">
              <a className="btn" href={`/s/${l.id}`}>Open</a>
              <button type="button" onClick={async () => setMsg(await sharePublic(`${window.location.origin}/s/${l.id}`, l.title))}>Share</button>
              <a className="btn" href={`/?compare=${l.id}`}>Compare</a>
              {extra?.(l)}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

const SORTS = [["popular", "Popular (favorites, 30 days)"], ["recent", "Recently published"], ["favorites", "Most favorited"], ["featured", "Featured"], ["random", "Random"]];

function Discover() {
  const [query, setQuery] = useState({ sort: "popular", q: "", min: "0", page: 1 });
  const [text, setText] = useState("");
  const q = useApi(`/api/community?${new URLSearchParams(query)}`);
  const trend = useApi("/api/community/trending");
  const set = (patch) => setQuery((c) => ({ ...c, page: 1, ...patch }));
  return (
    <>
      <form className="panel row" onSubmit={(e) => { e.preventDefault(); set({ q: text }); }}>
        <input type="search" className="grow" aria-label="Search public lists" placeholder="Search title or creator" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit">Search</button>
        <label className="field">Sort
          <select value={query.sort} onChange={(e) => set({ sort: e.target.value })}>{SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        </label>
        <label className="field">Size
          <select value={query.min} onChange={(e) => set({ min: e.target.value })}><option value="0">Any</option><option value="10">10+ ranked</option><option value="50">50+ ranked</option></select>
        </label>
        {query.sort === "random" && <button type="button" onClick={q.reload}>Shuffle</button>}
      </form>
      <Status q={q} />
      {q.data && (q.data.lists.length ? (
        <>
          <p className="hint">{q.data.total} list{q.data.total === 1 ? "" : "s"}</p>
          <ListCards lists={q.data.lists} />
          {q.data.pages > 1 && (
            <nav className="row" aria-label="Pages">
              <button type="button" disabled={q.data.page <= 1} onClick={() => set({ page: q.data.page - 1 })}>Previous</button>
              <span className="hint">Page {q.data.page} of {q.data.pages}</span>
              <button type="button" disabled={q.data.page >= q.data.pages} onClick={() => set({ page: q.data.page + 1 })}>Next</button>
            </nav>
          )}
        </>
      ) : <p className="panel hint">{query.sort === "featured" ? "No featured rankings yet." : "No public lists match. Publish one with Share in the editor and tick “Show in Community”."}</p>)}
      <h3>Trending anime</h3>
      <p className="hint">In the top tiers of at least two people's public lists edited in the last 30 days.</p>
      <Status q={trend} />
      {trend.data && (trend.data.anime.length ? (
        <ul className="trend">
          {trend.data.anime.map((a) => (
            <li key={a.id}>
              <a href={malUrl(a.id)} target="_blank" rel="noopener noreferrer"><span className="card static"><CoverFace img={a.img} title={a.title} showTitle={false} /></span>{a.title}</a>
              <span className="hint">{a.people} people</span>
            </li>
          ))}
        </ul>
      ) : <p className="hint">Not enough public rankings yet.</p>)}
    </>
  );
}

function Group({ title, rows, note }) {
  return (
    <div className="panel">
      <h3>{title} ({rows.length})</h3>
      {note && <p className="hint">{note}</p>}
      <ul className="cmp">
        {rows.slice(0, 50).map((r) => (
          <li key={r.id}>
            <span className="card static"><CoverFace img={r.img} title="" showTitle={false} /></span>
            <span className="cmp-title">{r.title || `Anime #${r.id}`}</span>
            {[r.a, r.b].map((side, i) => side && (
              <span key={i} className="tag" style={side.tier ? { background: side.color, color: "#15131c" } : undefined}><span className="sr-only">{i ? "Second" : "First"} list: </span>{side.tier || "Unranked"}</span>
            ))}
          </li>
        ))}
      </ul>
      {rows.length > 50 && <p className="hint">and {rows.length - 50} more</p>}
    </div>
  );
}

function Compare({ initial }) {
  const [inputs, setInputs] = useState([initial || "", ""]);
  const [ids, setIds] = useState(null);
  const [problem, setProblem] = useState("");
  const a = useApi(ids && `/api/public?id=${ids[0]}`);
  const b = useApi(ids && `/api/public?id=${ids[1]}`);
  function submit(e) {
    e.preventDefault();
    const found = inputs.map(publicIdFrom);
    if (found.some((x) => !x)) return setProblem("Paste two public list links (they look like …/s/abc123…).");
    if (found[0] === found[1]) return setProblem("Those are the same list.");
    setProblem("");
    if (ids && found.join() === ids.join()) { a.reload(); b.reload(); }
    setIds(found);
  }
  const r = a.data && b.data ? compareLists(a.data, b.data) : null;
  return (
    <>
      <form className="panel stack" onSubmit={submit}>
        {["First public list link", "Second public list link"].map((label, i) => (
          <input key={label} type="text" aria-label={label} placeholder={label} value={inputs[i]} onChange={(e) => setInputs(inputs.map((v, j) => (j === i ? e.target.value : v)))} />
        ))}
        <div><button type="submit" className="primary">Compare</button></div>
        {problem && <p className="status err" role="alert">{problem}</p>}
      </form>
      {ids && <><Status q={a.error ? a : b.error ? b : { loading: a.loading || b.loading }} /></>}
      {r && (
        <>
          <p><b>{a.data.title}</b> (first tag) and <b>{b.data.title}</b> (second tag)</p>
          <div className="tiles">
            <div className="tile"><span className="hint">Agreement</span><b>{r.agreement === null ? "—" : `${r.agreement}%`}</b><span className="hint">over {r.ranked} ranked by both</span></div>
            <div className="tile"><span className="hint">Shared anime</span><b>{r.shared.length}</b></div>
            <div className="tile"><span className="hint">Shared favorites</span><b>{r.favorites.length}</b></div>
          </div>
          <p className="hint">Tier positions are scaled from top to bottom before comparing. Unranked shows count only if their owner publishes them.</p>
          <div className="stat-grid">
            <Group title="Biggest disagreements" rows={r.disagree} />
            <Group title="Same placement" rows={r.agree} />
            <Group title="Shared favorites" rows={r.favorites} />
            <Group title="Shared, not ranked by both" rows={r.unrankedShared} />
            <Group title="Only in the first" rows={r.onlyA.map((c) => ({ ...c, a: c }))} />
            <Group title="Only in the second" rows={r.onlyB.map((c) => ({ ...c, a: c }))} />
          </div>
        </>
      )}
    </>
  );
}

function Favorites() {
  const q = useApi("/api/favorites");
  const [error, setError] = useState("");
  const remove = async (id) => {
    try { await api("/api/favorites", { id, on: false }); setError(""); q.reload(); } catch (e) { setError(e.message); }
  };
  const all = q.data?.favorites || [];
  const gone = all.filter((f) => !f.list);
  return (
    <>
      <Status q={q} />
      {error && <p className="status err" role="alert">{error}</p>}
      {q.data && !all.length && <p className="panel hint">Nothing saved yet. Open a public list and choose Favorite.</p>}
      <ListCards lists={all.filter((f) => f.list).map((f) => f.list)} extra={(l) => <button type="button" onClick={() => remove(l.id)}>Remove</button>} />
      {gone.map((f) => (
        <div key={f.id} className="row panel"><span className="hint">A saved list is no longer public.</span><button type="button" onClick={() => remove(f.id)}>Remove</button></div>
      ))}
    </>
  );
}

function ProfileForm({ saved, reload }) {
  const [bio, setBio] = useState(saved.bio);
  const [enabled, setEnabled] = useState(saved.enabled);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try { await api("/api/profile", { bio, enabled }); setMsg("Profile saved."); reload(); } catch (err) { setMsg(err.message); }
    setBusy(false);
  }
  return (
    <form className="panel" onSubmit={submit}>
      <label className="chk"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Make my profile public</label>
      <label className="stack">Biography (optional)<textarea rows={4} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
      <p className="hint">A profile shows lists published with “Show in Community” and your username. Set that per list with Share in the editor.</p>
      <div className="row">
        <button type="submit" className="primary" disabled={busy}>Save profile</button>
        {saved.enabled && <a className="btn" href={`/u/${saved.name}`}>View profile</a>}
        <span className="hint" role="status">{msg}</span>
      </div>
    </form>
  );
}

function MyProfile() {
  const q = useApi("/api/profile");
  if (q.data) return <ProfileForm key={String(q.data.enabled)} saved={q.data} reload={q.reload} />;
  return <Status q={q} />;
}

const TABS = [["discover", "Discover"], ["compare", "Compare"], ["favorites", "Favorites"], ["profile", "My profile"]];

export default function CommunityView({ compare }) {
  const [tab, setTab] = useState(compare ? "compare" : "discover");
  return (
    <section className="stack">
      <h2>Community</h2>
      <div className="tabs" role="group" aria-label="Community pages">
        {TABS.map(([id, label]) => <button key={id} type="button" className="tab" aria-current={tab === id ? "true" : undefined} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {tab === "discover" ? <Discover /> : tab === "compare" ? <Compare initial={compare && `${window.location.origin}/s/${compare}`} /> : tab === "favorites" ? <Favorites /> : <MyProfile />}
    </section>
  );
}
