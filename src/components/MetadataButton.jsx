import { useState } from "react";
import { fetchCovers } from "../lib/mal.js";

/** Fills in missing genres and years from AniList. */
export default function MetadataButton({ list, dispatch }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const missing = Object.values(list.items).filter((i) => !i.genres || !i.year).map((i) => i.id);
  if (!missing.length) return null;

  async function run() {
    setBusy(true);
    try {
      const found = await fetchCovers(missing, setMsg);
      dispatch({ type: "covers", covers: found });
      setMsg(`Found details for ${Object.keys(found).length} of ${missing.length} shows.`);
    } catch (e) {
      setMsg(`Couldn't fetch details (${e.message}).`);
    }
    setBusy(false);
  }

  return (
    <div className="row">
      <button type="button" onClick={run} disabled={busy}>{busy ? "Fetching…" : `Fetch missing genres and years (${missing.length})`}</button>
      <span className="hint" role="status">{msg}</span>
    </div>
  );
}
