import { useEffect, useMemo, useState } from "react";
import MediaCard from "./MediaCard.jsx";
import { pickSeeds, recommend, tasteProfile } from "../lib/recommend.js";
import { FORMAT_LABEL, malUrl, seasonText } from "../lib/media.js";

const MAL_LOOKUPS = 20;

/** Fetches what the rules need. The rules themselves run on every render, so adding or dismissing is instant. */
function useInputs(catalog, list, attempt) {
  const seedIds = pickSeeds(list);
  const key = `${list.id}|${[...seedIds].sort((a, b) => a - b).join(",")}|${attempt}`;
  const [state, setState] = useState({ key: null, seeds: new Map(), discovered: [], malById: new Map() });
  const [progress, setProgress] = useState("");

  useEffect(() => {
    if (!seedIds.length) return;
    let live = true;
    const onWait = (s) => live && setProgress(`Waiting ${s}s for AniList's rate limit…`);
    (async () => {
      const errors = [];
      setProgress(`Looking up ${seedIds.length} shows you liked…`);
      const seeds = await catalog.seeds(seedIds, { onWait });
      if (seeds.error) errors.push(seeds.error.message);
      if (!live) return;

      setProgress("Finding well-rated shows in your favourite genres…");
      let discovered = [];
      try {
        const found = await catalog.discover(tasteProfile(list, seeds.byId).genres.slice(0, 3).map((g) => g.name), { onWait });
        discovered = found.value;
      } catch (e) { errors.push(e.message); }
      if (!live) return;

      const base = { key, seeds: seeds.byId, discovered, errors: [...new Set(errors)], failed: seeds.failed };
      setState({ ...base, malById: new Map() });
      setProgress("");

      // MAL community scores refine the order. Optional: stop quietly at the first sign they aren't available.
      const malById = new Map();
      for (const r of recommend({ list, seeds: seeds.byId, discovered, limit: MAL_LOOKUPS })) {
        try {
          const m = await catalog.mal(r.media.malId);
          if (m.unavailable) break;
          if (m.value) malById.set(r.media.malId, m.value);
        } catch { break; }
        if (!live) return;
      }
      if (live && malById.size) setState({ ...base, malById });
    })().catch((e) => {
      if (live) { setState({ key, seeds: new Map(), discovered: [], malById: new Map(), errors: [e.message] }); setProgress(""); }
    });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return { seedIds, ready: state.key === key, progress, ...state };
}

export default function RecommendationsView({ catalog, list, dismissed = {}, dispatchStore, onAdd, onOpen }) {
  const [attempt, setAttempt] = useState(0);
  const [later, setLater] = useState(() => new Set()); // "Not now": hidden until you come back, never remembered
  const inputs = useInputs(catalog, list, attempt);
  const { ready, seeds, discovered, malById } = inputs;
  const results = useMemo(
    () => (ready ? recommend({ list, seeds, discovered, dismissed, malById }).filter((r) => !later.has(r.media.malId)) : []),
    [ready, list, seeds, discovered, dismissed, malById, later]);
  const profile = useMemo(() => (ready ? tasteProfile(list, seeds) : null), [ready, list, seeds]);
  const hidden = Object.keys(dismissed).length;

  return (
    <section className="stack">
      <h2>For you · {list.title}</h2>
      {!inputs.seedIds.length ? (
        <p className="panel hint">Recommendations come from shows you've ranked, scored or completed. Load your list in the Editor and put a few favourites in the top tiers.</p>
      ) : (
        <>
          <p className="hint">Picked by fixed rules from your top tiers, scores and completed shows: sequels, shows fans of your favourites also like, and well-rated shows in your favourite genres. Every card says why. Nothing already in this list is suggested.</p>
          {profile && (profile.genres.length > 0 || profile.themes.length > 0) && (
            <p className="hint">
              {profile.genres.length > 0 && <>Favourite genres: <b>{profile.genres.map((g) => g.name).join(", ")}</b>. </>}
              {profile.themes.length > 0 && <>Themes: <b>{profile.themes.slice(0, 5).map((t) => t.name).join(", ")}</b>.</>}
            </p>
          )}
          {!ready && <p className="hint" role="status">{inputs.progress || "Working…"}</p>}
          {ready && inputs.errors?.length > 0 && (
            <div className="warn" role="alert">
              {results.length ? "These are incomplete: some data couldn't be loaded. " : "Couldn't build recommendations. "}
              {inputs.errors.join(" ")}{" "}
              <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            </div>
          )}
          {ready && !results.length && !inputs.errors?.length && <p className="panel hint">Nothing new to suggest from this list right now. Rank more shows, or restore dismissed ones.</p>}
          <ul className="media-grid">
            {results.map(({ media, reasons }) => (
              <MediaCard key={media.malId} cover={media.cover} title={media.title} onOpen={() => onOpen(media)}>
                <p className="hint">{[FORMAT_LABEL[media.format], seasonText(media), media.episodes && `${media.episodes} ep`].filter(Boolean).join(" · ")}</p>
                <ul className="reasons" aria-label="Why this was picked">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                <div className="row">
                  <button type="button" className="primary" onClick={() => onAdd(media)} title="Adds it to Unranked as Plan to Watch. You choose its tier.">Add to my list</button>
                  <button type="button" onClick={() => setLater((s) => new Set(s).add(media.malId))} title="Hide it for now; it can come back next time">Not now</button>
                  <button type="button" onClick={() => dispatchStore({ type: "dismiss", id: media.malId })} title="Never suggest it again">Not interested</button>
                  <a href={malUrl(media.malId)} target="_blank" rel="noopener noreferrer">MAL ↗</a>
                </div>
              </MediaCard>
            ))}
          </ul>
        </>
      )}
      {hidden > 0 && (
        <div className="row">
          <span className="hint">{hidden} marked not interested</span>
          <button type="button" onClick={() => dispatchStore({ type: "restoreDismissed" })}>Suggest them again</button>
        </div>
      )}
    </section>
  );
}
