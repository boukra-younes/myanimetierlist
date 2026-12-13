import { useState } from "react";
import { ListCards, Status, sharePublic, useApi } from "./Community.jsx";

export default function ProfilePage({ name }) {
  const q = useApi(`/api/profile?name=${encodeURIComponent(name)}`);
  const [msg, setMsg] = useState("");
  const p = q.data;
  return (
    <main className="wrap public">
      <nav className="row"><a className="btn" href="/">Make your own tier list</a></nav>
      <Status q={q} />
      {p && (
        <>
          <header className="row">
            {p.avatar && <img className="avatar" src={p.avatar} alt={`${p.name}'s avatar`} referrerPolicy="no-referrer" />}
            <div><h1>{p.name}</h1><a href={`https://myanimelist.net/profile/${encodeURIComponent(p.name)}`} target="_blank" rel="noopener noreferrer">MyAnimeList profile</a></div>
            <button type="button" onClick={async () => setMsg(await sharePublic(window.location.href, p.name))}>Share</button>
            <span className="hint" role="status">{msg}</span>
          </header>
          {p.bio && <p className="synopsis">{p.bio}</p>}
          <div className="tiles">
            {[["Published lists", p.stats.lists], ["Different anime ranked", p.stats.anime], ["Favorites received", p.stats.favorites]].map(([k, v]) => (
              <div key={k} className="tile"><span className="hint">{k}</span><b>{v}</b></div>
            ))}
          </div>
          <h2>Public rankings, newest first</h2>
          {p.lists.length ? <ListCards lists={p.lists} /> : <p className="hint">No public rankings yet.</p>}
        </>
      )}
    </main>
  );
}
