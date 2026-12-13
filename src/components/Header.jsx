import { login, logout } from "../lib/account.js";

const ICON = { local: "●", saved: "✓", saving: "↻", unsaved: "●", offline: "⚠", error: "✕", info: "●" };

/** One small, always-visible indicator: saving / saved / offline / error / local-only. */
function SyncBadge({ me, sync, online }) {
  let kind = sync.kind, text = sync.text;
  if (!me) { kind = "local"; text = "Saved on this device"; }
  else if (!online) { kind = "offline"; text = "Offline. Changes are kept on this device and will sync when you're back online."; }
  if (!text) return null;
  return <span className={`sync hint ${kind}`} role="status" title={text}><span aria-hidden="true">{ICON[kind] || "●"}</span> {text}</span>;
}

export default function Header({ account, sync, online, options, setOptions, setStatus }) {
  const { available, me } = account;

  function onLogin() {
    if (available === false) {
      setStatus("Login isn't set up on this site yet: the login function wasn't deployed. Deploy again with the full project folder.", true);
      return;
    }
    login();
  }

  return (
    <header className="top">
      <div className="brand">
        <span className="logo" aria-hidden="true">★</span>
        <div>
          <h1>Anime Tier List</h1>
          <p className="sub">Rank your MyAnimeList shows. Drag a card into a tier, or tap it for details and quick tier buttons.</p>
        </div>
      </div>
      <div className="top-side">
        {available !== null && (
          <div className="row">
            <SyncBadge me={me} sync={sync} online={online} />
            {me ? (
              <>
                <span>Logged in as <b>{me.name}</b></span>
                <button type="button" onClick={logout}>Log out</button>
              </>
            ) : (
              <button type="button" className="primary" onClick={onLogin}>Log in with MyAnimeList</button>
            )}
          </div>
        )}
        <div className="row">
          <label className="chk">
            <input id="opt-titles" type="checkbox" checked={options.titles} onChange={(e) => setOptions({ ...options, titles: e.target.checked })} /> Show titles
          </label>
          <label className="chk">
            <input id="opt-scores" type="checkbox" checked={options.scores} onChange={(e) => setOptions({ ...options, scores: e.target.checked })} /> Show my MAL score
          </label>
        </div>
      </div>
    </header>
  );
}
