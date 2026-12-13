import { useEffect, useRef, useState } from "react";
import CoverFace from "./CoverFace.jsx";
import Modal from "./Modal.jsx";
import { LIST_STATUSES } from "../lib/account.js";
import { releaseOf } from "../lib/media.js";
import { FORMAT_LABEL, RELATION_LABEL, SEASON_LABEL, combine, malUrl, mediaKey } from "../lib/media.js";

const count = (n) => n.toLocaleString("en-US");

/** Loads both sources for one show; keeps nothing from the previous show while the next one loads. */
function useDetails(catalog, ref, attempt) {
  const key = `${ref.malId || ""}:${ref.alId || ""}:${attempt}`;
  const [state, setState] = useState({ key: null });
  const [wait, setWait] = useState(0);
  useEffect(() => {
    let live = true;
    setWait(0);
    catalog.anime(ref, { onWait: (s) => live && setWait(s) })
      .then((data) => live && setState({ key, ...data }))
      .catch((e) => live && setState({ key, al: null, mal: null, errors: [e.message] }));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? { ...state, loading: false } : { loading: true, wait, errors: [] };
}

function Chips({ title, items }) {
  if (!items.length) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ul className="chips">{items.map((g) => <li key={g}>{g}</li>)}</ul>
    </div>
  );
}

function Relations({ title, items, list, onOpen }) {
  if (!items.length) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ul className="relations">
        {items.map((r, i) => (
          <li key={`${r.malId || r.alId || i}`}>
            <button type="button" onClick={() => onOpen({ malId: r.malId, alId: r.alId, title: r.title, cover: r.cover })}>
              <span className="card static" aria-hidden="true"><CoverFace img={r.cover} title="" showTitle={false} /></span>
              <span>
                <b>{r.title || "Untitled"}</b>
                <span className="hint">{[RELATION_LABEL[r.relation] || "Related", FORMAT_LABEL[r.format], r.year, r.malId && list.items[r.malId] && "in your list"].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Watch status + score of a listed show; changes go to the real MyAnimeList when logged in. */
function MalControls({ item, onMal, loggedIn }) {
  return (
    <div className="row">
      <label className="hint">MAL status{" "}
        <select value={item.status || ""} onChange={(e) => onMal(item.id, { status: e.target.value })}>
          {!item.status && <option value="" disabled>Not on my list</option>}
          {LIST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <label className="hint">Score{" "}
        <select value={item.score || 0} onChange={(e) => onMal(item.id, { score: +e.target.value })}>
          <option value={0}>–</option>
          {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      {!loggedIn && <span className="hint">Log in to sync with MAL</span>}
    </div>
  );
}

/** Takes a show out of this list (not out of MyAnimeList). Two clicks, so it can't happen by accident. */
function RemoveFromList({ item, ranked, dispatch, onClose }) {
  const [armed, setArmed] = useState(false);
  if (!armed) return <div><button type="button" className="danger-outline" onClick={() => setArmed(true)}>Remove from this list…</button></div>;
  return (
    <div className="row">
      <span className="hint">{ranked ? "This also clears its tier. " : ""}Other lists and MyAnimeList aren't affected.</span>
      <button type="button" className="danger" onClick={() => { dispatch({ type: "remove", ids: [item.id] }); onClose(); }}>Yes, remove</button>
      <button type="button" onClick={() => setArmed(false)}>Keep</button>
    </div>
  );
}

/** Tier buttons for a show that's on the list: the quickest way to rank it, especially on a phone. */
function Placement({ id, list, dispatch, onClose, onPick }) {
  const where = list.tiers.find((t) => t.items.includes(id));
  if (where?.locked) return <p className="hint">In tier {where.name}, which is locked.</p>;
  const move = (to) => { dispatch({ type: "move", id, to }); onClose(); };
  return (
    <div className="stack">
      <span className="hint">{where ? `In tier ${where.name}. Move to:` : "Unranked. Move to:"}</span>
      <div className="row placement">
        {list.tiers.map((t) => (
          <button key={t.id} type="button" style={{ background: t.color, color: "#15131c" }} disabled={t.locked || where?.id === t.id} onClick={() => move(t.id)}>{t.name}</button>
        ))}
        {where && <button type="button" onClick={() => move("pool")}>Unranked</button>}
        {onPick && <button type="button" title="Close this panel, then tap the spot where the show should go" onClick={onPick}>Choose a spot…</button>}
      </div>
    </div>
  );
}

/**
 * Everything known about one anime. `target` is { malId?, alId?, title?, cover? }.
 * `onPick` is offered when the panel was opened from the board.
 */
export default function InfoPanel({ target, catalog, list, watchlist, dispatch, dispatchStore, onAdd, onWatch, onMal, loggedIn, onPick, onClose }) {
  const [trail, setTrail] = useState([target]); // related shows open on top of the first one
  const [attempt, setAttempt] = useState(0);
  const ref = trail[trail.length - 1];
  const data = useDetails(catalog, ref, attempt);
  const top = useRef(null);
  const depth = trail.length;
  useEffect(() => { if (depth > 1) top.current?.focus(); }, [depth]);

  const id = ref.malId ? String(ref.malId) : null;
  const local = id ? list.items[id] : null;
  const info = combine({ al: data.al, mal: data.mal, local });
  const title = (info.title && !info.title.startsWith("#") ? info.title : ref.title) || (data.loading ? "Loading…" : `Anime #${ref.malId || ref.alId}`);
  const malId = info.malId || ref.malId;
  const listed = malId ? list.items[String(malId)] : null;
  const media = { ...info, malId, alId: info.alId || ref.alId || null, title, cover: info.cover || ref.cover || null };
  const watched = watchlist?.[mediaKey(media)];
  const nothing = !data.loading && !data.al && !data.mal;

  const facts = [
    ["Year", info.year],
    ["Season", info.season && SEASON_LABEL[info.season]],
    ["Format", FORMAT_LABEL[info.format]],
    ["Status", releaseOf(info).label],
    ["Studio", info.studios.join(", ")],
    ["Episodes", info.episodes],
    ["MAL score", info.malScore?.toFixed(2)],
    ["MAL popularity", [info.malRank && `#${count(info.malRank)}`, info.malMembers && `${count(info.malMembers)} members`].filter(Boolean).join(" · ")],
    ["AniList average", info.alScore && `${info.alScore}%`],
    ["AniList popularity", info.alPopularity && `${count(info.alPopularity)} users`],
    ["Your score", listed?.score > 0 && `${listed.score}/10`],
  ];
  // the core facts are listed even when unknown, so a gap is visibly a gap
  const core = new Set(["Year", "Season", "Studio", "Episodes", "MAL score"]);
  if (!info.malMembers && !info.malRank) core.add("MAL popularity");

  const of = (kind) => info.relations.filter((r) => r.relation === kind);
  const others = info.relations.filter((r) => r.relation !== "PREQUEL" && r.relation !== "SEQUEL");

  return (
    <Modal title={title} onClose={onClose} className="info">
      <div className="info-bar row spread" tabIndex={-1} ref={top}>
        {trail.length > 1
          ? <button type="button" onClick={() => setTrail((t) => t.slice(0, -1))}>← Back</button>
          : <span />}
        <button type="button" onClick={onClose}>Close</button>
      </div>

      <div className="info-head">
        <div className="card static info-cover"><CoverFace img={media.cover} title={title} showTitle={false} /></div>
        <div className="stack">
          {info.altTitles.length > 0 && (
            <div>
              <span className="hint">Also known as</span>
              <ul className="alt-titles">{info.altTitles.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          )}
          {listed && <MalControls item={list.items[listed.id]} onMal={onMal} loggedIn={loggedIn} />}
          {listed ? (
            <Placement id={listed.id} list={list} dispatch={dispatch} onClose={onClose}
              onPick={trail.length === 1 && onPick ? () => onPick(listed.id) : null} />
          ) : (
            <div className="row">
              {malId && <button type="button" className="primary" disabled={data.loading} onClick={() => onAdd(media)}>Add as Plan to Watch</button>}
              {watched
                ? <button type="button" onClick={() => dispatchStore({ type: "unwatch", id: watched.id })}>Remove from watchlist</button>
                : <button type="button" disabled={data.loading} onClick={() => onWatch(media)}>Add to watchlist</button>}
            </div>
          )}
          {listed && trail.length === 1 && <RemoveFromList item={listed} ranked={list.tiers.some((t) => t.items.includes(listed.id))} dispatch={dispatch} onClose={onClose} />}
        </div>
      </div>

      {data.loading && <p className="hint" role="status">{data.wait ? `Waiting ${data.wait}s for AniList's rate limit…` : "Loading details…"}</p>}
      {!data.loading && data.errors.length > 0 && (
        <div className="warn" role="alert">
          {nothing ? "Couldn't load details. Only what's saved in your list is shown. " : data.stale ? "Showing a saved copy. " : "Some details are missing. "}
          {data.errors.join(" ")}{" "}
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}
      {nothing && !data.errors.length && <p className="hint">Neither source has details for this show.</p>}

      {!data.loading && (
        <>
          <dl className="facts">
            {facts.filter(([k, v]) => v || core.has(k)).map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v || <span className="hint">Not available</span>}</dd></div>
            ))}
          </dl>
          {data.note && <p className="hint">{data.note}</p>}

          <div>
            <h3>Synopsis</h3>
            {info.synopsis
              ? <><p className="synopsis">{info.synopsis}</p><span className="hint">From {info.synopsisSource}</span></>
              : <p className="hint">No synopsis available.</p>}
          </div>
          <Chips title="Genres" items={info.genres} />
          <Chips title="Themes" items={info.themes} />

          <Relations title="Prequels" items={of("PREQUEL")} list={list} onOpen={(r) => setTrail((t) => [...t, r])} />
          <Relations title="Sequels" items={of("SEQUEL")} list={list} onOpen={(r) => setTrail((t) => [...t, r])} />
          <Relations title="Related anime" items={others} list={list} onOpen={(r) => setTrail((t) => [...t, r])} />
          {!nothing && !info.relations.length && <p className="hint">No related anime listed.</p>}

          <p className="row">
            {malId && <a className="btn" href={malUrl(malId)} target="_blank" rel="noopener noreferrer">View on MyAnimeList</a>}
            {info.url && <a className="btn" href={info.url} target="_blank" rel="noopener noreferrer">View on AniList</a>}
          </p>
        </>
      )}
    </Modal>
  );
}
