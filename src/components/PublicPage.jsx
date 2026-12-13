import { useEffect, useState } from "react";
import { BACKGROUNDS } from "../../shared/schema.js";
import { PUBLIC_ID_RE } from "../../shared/public.js";
import { copyText } from "../lib/files.js";
import CoverFace from "./CoverFace.jsx";
import { api } from "../lib/community.js";
import { sharePublic } from "./Community.jsx";

function Cards({ items, showTitles }) {
  return (
    <ul className="zone public-zone">
      {items.map((it, i) => (
        <li key={i} className="card static" title={it.title}>
          <CoverFace img={it.img} title={it.title} showTitle={showTitles} alt={it.title || ""} referrerPolicy="no-referrer" />
          {it.score > 0 && <span className="score">{it.score}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Read-only page for /s/<id>. It never touches the visitor's own lists. */
export default function PublicPage({ id }) {
  const [state, setState] = useState({ loading: true });
  const [copied, setCopied] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setState({ loading: true });
    (async () => {
      if (!PUBLIC_ID_RE.test(id)) return setState({ missing: true });
      try {
        const r = await fetch(`/api/public?id=${id}`);
        if (r.status === 404) return live && setState({ missing: true });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        if (live) { setState({ data }); document.title = `${data.title} · Anime Tier List`; }
      } catch {
        if (live) setState({ error: true });
      }
    })();
    return () => { live = false; };
  }, [id, attempt]);

  const [saved, setSaved] = useState(false);
  useEffect(() => {
    api("/api/favorites").then((d) => setSaved(d.favorites.some((f) => f.id === id))).catch(() => {}); // logged out: offer to save
  }, [id]);

  async function favorite(on) {
    try {
      await api("/api/favorites", { id, on });
      setSaved(on);
      setCopied(on ? "Saved to your favorites." : "Removed from your favorites.");
    } catch (e) { setCopied(e.message); }
  }

  const home = <a className="btn" href="/">Make your own tier list</a>;
  if (state.loading) return <main className="wrap"><p className="hint" role="status">Loading tier list…</p></main>;
  if (state.missing) return <main className="wrap"><h1>List not found</h1><p className="sub">This list doesn't exist or is no longer public.</p><div>{home}</div></main>;
  if (state.error) return (
    <main className="wrap"><h1>Couldn't load this list</h1><p className="sub">Check your connection and try again.</p>
      <div className="row"><button type="button" className="primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>{home}</div></main>
  );

  const { data } = state;
  const bg = BACKGROUNDS[data.background] || data.background || undefined;
  return (
    <main className="wrap public">
      <header className="top">
        <div>
          <h1>{data.title}</h1>
          {data.creator && <p className="sub">by <a href={data.hasProfile ? `/u/${data.creator}` : `https://myanimelist.net/profile/${encodeURIComponent(data.creator)}`}>{data.creator}</a></p>}
          {data.description && <p className="sub">{data.description}</p>}
        </div>
        <div className="row">
          <span className="hint" role="status">{copied}</span>
          <button type="button" className="primary" onClick={async () => setCopied((await copyText(window.location.href)) ? "Link copied." : "Copy the address from your browser.")}>Copy URL</button>
          <button type="button" aria-pressed={saved} onClick={() => favorite(!saved)}>{saved ? "♥ Saved" : "♡ Favorite"}</button>
          <button type="button" onClick={async () => setCopied(await sharePublic(window.location.href, data.title))}>Share</button>
          <a className="btn" href={`/?compare=${id}`}>Compare</a>
          {home}
        </div>
      </header>
      <div className="board" style={bg ? { background: bg } : undefined}>
        {data.tiers.map((t, i) => (
          <section className="tier public-tier" key={i} aria-label={`Tier ${t.name}`}>
            <div className="label" style={{ background: t.color }}><h2 className="label-text">{t.name}</h2></div>
            <Cards items={t.items} showTitles={data.showTitles} />
          </section>
        ))}
      </div>
      {data.unranked.length > 0 && (
        <section className="stack"><h2>Unranked</h2><div className="board"><Cards items={data.unranked} showTitles={data.showTitles} /></div></section>
      )}
    </main>
  );
}
