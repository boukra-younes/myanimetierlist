import { useCallback, useEffect, useRef, useState } from "react";
import MediaCard from "./MediaCard.jsx";
import { toWatchEntry } from "../lib/add.js";
import { FORMAT_LABEL, malUrl, mediaKey, seasonOf, seasonText, shiftSeason } from "../lib/media.js";

/** Pages of one season, loaded on demand. */
function useSeason(catalog, when) {
  const key = `${when.year}:${when.season}`;
  const [state, setState] = useState({ key: null, media: [], pages: 0 });
  const [wait, setWait] = useState(0);
  const current = useRef(key);
  current.current = key;

  const load = useCallback(async (page, force = false) => {
    const mine = () => current.current === key;
    setState((s) => (s.key === key ? { ...s, loading: true, error: null } : { key, media: [], pages: 0, loading: true }));
    try {
      const r = await catalog.season(when, page, { force, onWait: (secs) => mine() && setWait(secs) });
      if (!mine()) return;
      setState((s) => {
        const before = page === 1 ? [] : s.media;
        const seen = new Set(before.map((m) => m.alId)); // popularity can shift between pages
        return {
          key, loading: false, pages: page, hasNext: r.value.hasNext, stale: r.stale, error: r.error?.message || null,
          media: [...before, ...r.value.media.filter((m) => !seen.has(m.alId))],
        };
      });
    } catch (e) {
      if (mine()) setState((s) => ({ ...s, loading: false, error: e.message }));
    }
    if (mine()) setWait(0);
  }, [catalog, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(1); }, [load]);
  const view = state.key === key ? state : { media: [], pages: 0, loading: true };
  return { ...view, wait, load };
}

function relatedLine(media, list, onOpen) {
  const rows = media.relations.filter((r) => r.relation === "PREQUEL" || r.relation === "SEQUEL");
  return rows.map((r) => (
    <p key={`${r.relation}${r.alId}`} className="hint">
      {r.relation === "PREQUEL" ? "Sequel to " : "Followed by "}
      <button type="button" className="link" onClick={() => onOpen(r)}>{r.title || "another entry"}</button>
      {r.malId && list.items[r.malId] ? <b> (in your list)</b> : null}
    </p>
  ));
}

const followsMine = (m, list) => m.relations.some((r) => r.relation === "PREQUEL" && r.malId && list.items[r.malId]);

function Watchlist({ list, watchlist, dispatchStore, onAdd, onOpen }) {
  const entries = Object.values(watchlist).sort((a, b) => b.addedAt - a.addedAt);
  if (!entries.length) return <p className="panel hint">Your watchlist is empty. Add shows from the season tabs or from any information panel.</p>;
  return (
    <ul className="media-grid">
      {entries.map((e) => {
        const media = { malId: e.malId, alId: e.alId, title: e.title, cover: e.img, year: e.year, season: e.season };
        const listed = e.malId && list.items[e.malId];
        return (
          <MediaCard key={e.id} cover={e.img} title={e.title} onOpen={() => onOpen(media)}>
            <p className="hint">{seasonText(media) || "Release date unknown"}</p>
            <div className="row">
              {listed ? <span className="hint">In your list</span>
                : e.malId && <button type="button" onClick={() => onAdd(media)}>Add to unranked</button>}
              <button type="button" onClick={() => dispatchStore({ type: "unwatch", id: e.id })}>Remove</button>
              {e.malId && <a href={malUrl(e.malId)} target="_blank" rel="noopener noreferrer">MAL ↗</a>}
            </div>
          </MediaCard>
        );
      })}
    </ul>
  );
}

function Season({ catalog, when, list, watchlist, dispatchStore, onOpen }) {
  const [onlySequels, setOnlySequels] = useState(false);
  const s = useSeason(catalog, when);
  const shown = onlySequels ? s.media.filter((m) => followsMine(m, list)) : s.media;

  return (
    <>
      <div className="row spread">
        <label className="chk"><input type="checkbox" checked={onlySequels} onChange={(e) => setOnlySequels(e.target.checked)} /> Only sequels to shows in my list</label>
        <button type="button" disabled={s.loading} onClick={() => s.load(1, true)}>Refresh</button>
      </div>
      {s.error && (
        <div className="warn" role="alert">
          {s.stale ? "Showing a saved copy. " : ""}{s.error}{" "}
          <button type="button" onClick={() => (s.stale ? s.load(s.pages, true) : s.load(s.pages + 1))}>Try again</button>
        </div>
      )}
      <ul className="media-grid">
        {shown.map((m) => {
          const key = mediaKey(m);
          const listed = m.malId && list.items[m.malId];
          return (
            <MediaCard key={m.alId} cover={m.cover} title={m.title} onOpen={() => onOpen(m)}>
              <p className="hint">{seasonText(m) || "Release date unknown"}{m.format && ` · ${FORMAT_LABEL[m.format] || m.format}`}{m.episodes && ` · ${m.episodes} ep`}</p>
              {m.nextEpisode && <p className="hint">Episode {m.nextEpisode.episode}: {new Date(m.nextEpisode.airingAt * 1000).toLocaleDateString()}</p>}
              {relatedLine(m, list, onOpen)}
              <div className="row">
                {listed ? <span className="hint">In your list</span>
                  : watchlist[key] ? <button type="button" aria-pressed="true" onClick={() => dispatchStore({ type: "unwatch", id: key })}>✓ On watchlist</button>
                  : <button type="button" onClick={() => dispatchStore({ type: "watch", entry: toWatchEntry(m) })}>Add to watchlist</button>}
                {m.malId ? <a href={malUrl(m.malId)} target="_blank" rel="noopener noreferrer">MAL ↗</a> : <span className="hint">No MAL page yet</span>}
              </div>
            </MediaCard>
          );
        })}
      </ul>
      {s.loading && <p className="hint" role="status">{s.wait ? `Waiting ${s.wait}s for AniList's rate limit…` : "Loading anime…"}</p>}
      {!s.loading && !s.error && !shown.length && <p className="panel hint">{onlySequels ? "None of the loaded shows continue something in your list." : "Nothing is listed for this season yet."}</p>}
      {s.hasNext && !s.loading && (
        <div className="row">
          <button type="button" onClick={() => s.load(s.pages + 1)}>Load more</button>
          {onlySequels && <span className="hint">The filter only covers what has been loaded.</span>}
        </div>
      )}
    </>
  );
}

export default function SeasonalView({ catalog, list, watchlist = {}, dispatchStore, onAdd, onOpen, today = new Date() }) {
  const now = seasonOf(today);
  const choices = [0, 1, 2].map((n) => shiftSeason(now, n));
  const [tab, setTab] = useState(0); // 0..2 = seasons, "watchlist"
  const tabs = [...choices.map((c, i) => [i, `${seasonText(c)}${i === 0 ? " (now)" : ""}`]), ["watchlist", `Watchlist (${Object.keys(watchlist).length})`]];

  return (
    <section className="stack">
      <h2>Seasonal anime</h2>
      <div className="tabs" role="group" aria-label="Season">
        {tabs.map(([id, label]) => <button key={id} type="button" className="tab" aria-current={tab === id ? "true" : undefined} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {tab === "watchlist"
        ? <Watchlist list={list} watchlist={watchlist} dispatchStore={dispatchStore} onAdd={onAdd} onOpen={onOpen} />
        : <Season key={tab} catalog={catalog} when={choices[tab]} list={list} watchlist={watchlist} dispatchStore={dispatchStore} onOpen={onOpen} />}
      <p className="hint">Season data from <a href="https://anilist.co" target="_blank" rel="noopener noreferrer">AniList</a>.</p>
    </section>
  );
}
