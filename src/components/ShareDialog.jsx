import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import { getShares, login, saveShare } from "../lib/account.js";
import { DEFAULT_SHARE_OPTIONS } from "../../shared/public.js";
import { copyText } from "../lib/files.js";

export const shareUrl = (id) => `${window.location.origin}/s/${id}`;

export default function ShareDialog({ list, me, flush, onClose }) {
  const [share, setShare] = useState(null);
  const [options, setOptions] = useState({ ...DEFAULT_SHARE_OPTIONS, showTitles: list.settings.titles, showScores: list.settings.scores });
  const [loading, setLoading] = useState(!!me);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!me) return;
    let live = true;
    getShares().then((all) => {
      if (!live) return;
      const s = all[list.id];
      if (s) { setShare(s); setOptions((o) => Object.fromEntries(Object.keys(o).map((k) => [k, s[k] ?? o[k]]))); }
    }).catch((e) => live && setMsg(`Couldn't check sharing status (${e.message}).`)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [me, list.id]);

  async function submit(enabled, opts = options) {
    setBusy(true);
    setMsg(enabled ? "Saving your latest changes…" : "");
    try {
      // the public page shows the saved copy, so make sure that copy is current first
      if (enabled && !(await flush())) throw new Error("your latest changes couldn't be saved to your account yet");
      setShare(await saveShare({ listId: list.id, enabled, ...opts }));
      setMsg(enabled ? "Public page updated." : "Public access is off. The link no longer works.");
    } catch (e) {
      setMsg(`Couldn't update sharing: ${e.message}.`);
    }
    setBusy(false);
  }

  async function copy() {
    setMsg((await copyText(shareUrl(share.id))) ? "Link copied." : "Couldn't copy. Select the link and copy it yourself.");
  }

  const toggle = (key, label) => (
    <label className="chk">
      <input type="checkbox" checked={options[key]} disabled={busy || loading} onChange={(e) => {
        const next = { ...options, [key]: e.target.checked };
        setOptions(next);
        if (share?.enabled) submit(true, next);
      }} /> {label}
    </label>
  );

  return (
    <Modal title="Share this list" onClose={onClose}>
      <p className="hint">{list.title}</p>
      {!me ? (
        <>
          <p>Log in with MyAnimeList to publish a list. Until then it stays on this device only.</p>
          <div className="row dlg-actions">
            <button type="button" onClick={onClose}>Close</button>
            <button type="button" className="primary" onClick={login}>Log in with MyAnimeList</button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">Anyone with the link can view this list, without logging in. They can't edit it, and later changes you make appear there too.</p>
          {toggle("showTitles", "Show titles")}
          {toggle("showScores", "Show my MAL scores")}
          {toggle("showCreator", `Show my username (${me.name})`)}
          {toggle("showUnranked", "Include unranked shows")}
          {toggle("listed", "Show in Community (anyone can discover it)")}
          {share?.enabled && (
            <div className="row">
              <input type="text" className="grow" readOnly value={shareUrl(share.id)} aria-label="Public link" onFocus={(e) => e.target.select()} />
              <button type="button" onClick={copy}>Copy link</button>
              <a className="btn" href={shareUrl(share.id)} target="_blank" rel="noopener noreferrer">Open</a>
            </div>
          )}
          <p className="hint" role="status">{loading ? "Checking…" : msg}</p>
          <div className="row dlg-actions">
            <button type="button" onClick={onClose}>Close</button>
            {share?.enabled
              ? <button type="button" className="danger-outline" disabled={busy} onClick={() => submit(false)}>Turn off public access</button>
              : <button type="button" className="primary" disabled={busy || loading} onClick={() => submit(true)}>Publish</button>}
          </div>
        </>
      )}
    </Modal>
  );
}
