import { login, logout } from "../lib/account.js";

export default function Header({ account, sync, options, setOptions, setStatus }) {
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
      <div>
        <h1>Anime Tier List</h1>
        <p className="sub">Type your MyAnimeList username, then drag each show into a tier. On a phone, tap a show, then tap the tier you want.</p>
      </div>
      <div className="top-side">
        {available !== null && (
          <div className="row">
            {sync && <span className="hint">{sync}</span>}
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
