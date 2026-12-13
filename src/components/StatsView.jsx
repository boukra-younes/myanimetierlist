import { useMemo, useState } from "react";
import { Bars, Donut, Histogram } from "./Charts.jsx";
import MetadataButton from "./MetadataButton.jsx";
import { computeAllStats, computeInsights, computeStats } from "../lib/stats.js";

const num = (v) => (v === null || v === undefined ? "—" : v.toFixed(2));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

const Tile = ({ label, value, note }) => (
  <div className="tile"><span className="hint">{label}</span><b>{value}</b>{note && <span className="hint">{note}</span>}</div>
);
const Section = ({ title, hint, children }) => (
  <section className="stats-section">
    <h2>{title}</h2>
    {hint && <p className="hint">{hint}</p>}
    <div className="stat-grid">{children}</div>
  </section>
);
const Panel = ({ title, note, children }) => (
  <div className="panel"><h3>{title}</h3>{note && <p className="hint">{note}</p>}{children}</div>
);
const Missing = ({ known, total, what }) =>
  known < total ? <p className="hint">Known for {known} of {total} anime. {what} for the rest is unavailable, so these numbers cover only part of the collection.</p> : null;

function Show({ items, onOpen }) {
  return (
    <ol className="title-list">
      {items.map((i) => <li key={i.id}><button type="button" className="link" onClick={() => onOpen(i.id)}>{i.title}</button> <span className="hint">{i.score}/10</span></li>)}
    </ol>
  );
}

function Insights({ list, ins, onShow, onOpen }) {
  if (!ins.enough) {
    return <p className="hint">Rank at least 5 anime in 2 or more tiers to see insights about your placements. Right now: {`${ins.rankedCount} ranked anime`}, {plural(ins.tierCount, "tier")}.</p>;
  }
  const g = (grp, where) => (grp.shows < 5 ? <p className="hint">Not enough ranked anime with genre data in {where} ({grp.shows}).</p> : (
    <Bars label={`Genres in ${where}`} rows={grp.genres.map((x) => ({ label: x.label, count: x.count, text: `${x.count} · ${x.percent.toFixed(0)}%`, onClick: () => onShow({ genre: x.label }) }))} />
  ));
  return (
    <div className="stat-grid">
      <Panel title="Genres in your top tiers" note={`Among ${`${ins.topGenres.shows} ranked anime`} with genres in ${ins.topGenres.tiers.join(", ")}. A show can have several genres.`}>{g(ins.topGenres, "your top tiers")}</Panel>
      <Panel title="Genres in your lowest tiers" note={`Among ${`${ins.bottomGenres.shows} ranked anime`} with genres in ${ins.bottomGenres.tiers.join(", ")}.`}>{g(ins.bottomGenres, "your lowest tiers")}</Panel>
      <Panel title="Ranked higher than your MAL score suggests" note="Placement is compared with where the score would fall on your own tiers (10 = top tier, 1 = bottom).">
        {ins.higher.length ? <ul className="title-list">{ins.higher.map((x) => <li key={x.item.id}><button type="button" className="link" onClick={() => onOpen(x.item.id)}>{x.item.title}</button> <span className="hint">scored {x.item.score}, in {x.tier.name}</span></li>)}</ul> : <p className="hint">None. Your placements stay close to your scores{ins.scoredRanked < ins.rankedCount ? ` (${ins.rankedCount - ins.scoredRanked} ranked anime have no score and are left out)` : ""}.</p>}
      </Panel>
      <Panel title="Ranked lower than your MAL score suggests">
        {ins.lower.length ? <ul className="title-list">{ins.lower.map((x) => <li key={x.item.id}><button type="button" className="link" onClick={() => onOpen(x.item.id)}>{x.item.title}</button> <span className="hint">scored {x.item.score}, in {x.tier.name}</span></li>)}</ul> : <p className="hint">None.</p>}
      </Panel>
      <Panel title="Scores in top vs lowest tiers">
        {ins.topAverage === null || ins.bottomAverage === null ? <p className="hint">Needs scored anime in both your top and lowest tiers.</p>
          : <p>Your top tiers average <b>{num(ins.topAverage)}</b> and your lowest tiers <b>{num(ins.bottomAverage)}</b>, a difference of {num(ins.topAverage - ins.bottomAverage)} points.</p>}
      </Panel>
      <Panel title="Ranked anime by release decade" note="Average tier position: 1 is your top tier.">
        {ins.decades.length ? <Bars label="Ranked anime by decade" rows={ins.decades.map((d) => ({ label: d.label, count: d.count, text: `${d.count} · avg tier ${d.averagePosition.toFixed(1)}` }))} /> : <p className="hint">No release years known for ranked anime.</p>}
      </Panel>
    </div>
  );
}

/** Personal statistics. `lists` are all of the person's lists; the open list is `list`. Nothing here leaves the device. */
export default function StatsView({ list, lists, onSwitch, dispatch, onShow, onOpen }) {
  const [scope, setScope] = useState("list"); // "list" | "all"
  const one = useMemo(() => computeStats(list), [list]);
  const all = useMemo(() => (scope === "all" ? computeAllStats(lists) : null), [scope, lists]);
  const ins = useMemo(() => (scope === "list" ? computeInsights(list) : null), [scope, list]);
  const s = scope === "all" ? all : one;

  const header = (
    <div className="panel row spread">
      <div className="row">
        <div className="seg" role="group" aria-label="Statistics scope">
          <button type="button" aria-pressed={scope === "list"} onClick={() => setScope("list")}>This tier list</button>
          <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")} disabled={lists.length < 2}>All my lists ({lists.length})</button>
        </div>
        {scope === "list" && lists.length > 1 && (
          <label className="field">List
            <select value={list.id} onChange={(e) => onSwitch(e.target.value)} aria-label="List to analyse">
              {lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="hint">{scope === "all" ? `Each anime is counted once, even if it is on several of your ${lists.length} lists. Tier statistics are per list.` : `Only “${list.title}”.`}</p>
    </div>
  );

  if (!s.total) return <section className="stack"><h2>Statistics</h2>{header}<div className="panel empty"><p>{scope === "all" ? "None of your lists have anime yet." : "This list is empty."}</p><p className="hint">Load your anime in the Editor to see statistics.</p></div></section>;

  const showTier = (t) => () => onShow({ tier: t.id });
  return (
    <section className="stack">
      <h2>Statistics · {scope === "all" ? "all lists" : list.title}</h2>
      {header}

      <Section title="Collection overview">
        <div className="tiles wide">
          <Tile label={scope === "all" ? "Different anime" : "Total anime"} value={s.total} note={scope === "all" ? `${s.placements} placements across ${s.listCount} lists` : undefined} />
          <Tile label="Ranked" value={s.ranked} note={`${s.rankedPercent.toFixed(1)}% of the collection`} />
          <Tile label="Unranked" value={s.unranked} />
          <Tile label="Average MAL score" value={num(s.averageScore)} note={`your scores · ${s.scoredCount} of ${s.total} scored`} />
        </div>
        <Panel title="Watching status"><Donut label="Watching status" rows={s.statuses} /></Panel>
        {scope === "all" && (
          <Panel title="Progress per list" note="Ranked share of each list">
            <Bars label="Ranked share per list" rows={s.perList.map((l) => ({ key: l.id, label: l.title, count: l.percent, text: `${l.ranked}/${l.total} · ${l.percent.toFixed(0)}%` }))} />
          </Panel>
        )}
      </Section>

      {scope === "list" && (
        <Section title="Ranking distribution" hint="Your own tiers, in order, exactly as you set them up.">
          {!one.ranked ? <div className="panel"><p className="hint">Nothing is ranked yet, so there is no distribution to show.</p></div> : (
            <>
              <Panel title="Anime per tier" note={`Share of ${`${one.ranked} ranked anime`}. Select a tier name to see its anime.`}>
                <Bars label="Anime per tier" rows={one.tiers.map((t) => ({ key: t.id, label: t.name, swatch: t.color, count: t.count, text: `${t.count} · ${t.percent.toFixed(1)}%`, onClick: showTier(t) }))} />
                <p className="hint">
                  Most: {one.mostTiers.map((t) => t.name).join(", ")} ({one.mostTiers[0].count}).
                  {one.leastTiers.length > 0 && ` Fewest: ${one.leastTiers.map((t) => t.name).join(", ")} (${one.leastTiers[0].count}).`}
                </p>
              </Panel>
              <Panel title="Average score per tier" note="Unscored anime are left out, not counted as 0.">
                <Bars label="Average score per tier" rows={one.tiers.map((t) => ({ key: t.id, label: t.name, swatch: t.color, count: t.averageScore ?? 0, text: t.averageScore === null ? "no scores" : `${num(t.averageScore)} (${t.scoredCount})` }))} />
              </Panel>
              {one.tiers.filter((t) => t.count > 0).map((t) => (
                <Panel key={t.id} title={`Scores in ${t.name}`} note={`${`${t.scoredCount} scored anime`} of ${t.count}`}>
                  <Histogram bins={t.histogram} label={`Score distribution in ${t.name}`} color={t.color} />
                </Panel>
              ))}
            </>
          )}
        </Section>
      )}

      <Section title="MyAnimeList score analysis" hint="Your own scores from MyAnimeList. Anime without a score are never counted as 0.">
        <Panel title="Score distribution" note={`${s.scoredCount} scored · ${s.unscoredCount} not scored`}><Histogram bins={s.histogram} label="Score distribution" /></Panel>
        <Panel title="Highest rated">{s.top.length ? <Show items={s.top} onOpen={onOpen} /> : <p className="hint">No scored anime yet.</p>}</Panel>
        <Panel title="Lowest rated">{s.bottom.length ? <Show items={s.bottom} onOpen={onOpen} /> : <p className="hint">No scored anime yet.</p>}</Panel>
      </Section>

      <Section title="Anime details" hint="From AniList and MyAnimeList data saved with your anime. Nothing is fetched while you look at this page.">
        <Panel title="Genres" note="A show can have several, so the counts add up to more than the total.">
          <Missing known={s.genreKnown} total={s.total} what="Genre data" />
          {s.genres.length ? <Bars label="Genre distribution" rows={s.genres.slice(0, 12).map((g) => ({ ...g, onClick: scope === "list" ? () => onShow({ genre: g.label }) : undefined }))} /> : <p className="hint">No genre data yet.</p>}
        </Panel>
        <Panel title="Release decade">
          <Missing known={s.yearKnown} total={s.total} what="Release year" />
          {s.decades.length ? <Donut label="Release decades" rows={s.decades} max={8} /> : <p className="hint">No release year data yet.</p>}
        </Panel>
        <Panel title="Format">
          <Missing known={s.formatKnown} total={s.total} what="Format" />
          {s.formats.length ? <Donut label="Anime format" rows={s.formats} /> : <p className="hint">No format data yet. Use the button below to fetch it.</p>}
        </Panel>
        <Panel title="Studios" note="Main studios, top 10.">
          <Missing known={s.studioKnown} total={s.total} what="Studio data" />
          {s.studios.length ? <Bars label="Studio distribution" rows={s.studios.slice(0, 10)} /> : <p className="hint">No studio data yet. Use the button below to fetch it.</p>}
        </Panel>
        {scope === "list" && <div className="row"><MetadataButton list={list} dispatch={dispatch} /></div>}
      </Section>

      {scope === "list" && (
        <Section title="Personal ranking insights" hint="Descriptions of your current ranking. They compare your tiers with your scores and metadata, nothing more.">
          <Insights list={list} ins={ins} onShow={onShow} onOpen={onOpen} />
        </Section>
      )}
      <p className="hint">There is no history chart: the app doesn't record how your ranking changed over time, so none is shown.</p>
    </section>
  );
}
