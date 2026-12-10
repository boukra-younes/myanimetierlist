import { createList } from "../shared/schema.js";

export const item = (id, score = 0, extra = {}) => ({ id: String(id), title: `Show ${id}`, status: "Completed", score, ...extra });

/** A board with the given items, all in the pool, using fixed tier ids. */
export function board(ids = [], tierNames = ["S", "A", "B"]) {
  const items = {};
  ids.forEach((id, i) => { items[String(id)] = item(id, 10 - i); });
  return { items, pool: ids.map(String), tiers: tierNames.map((n) => ({ id: `t-${n}`, name: n, color: "#ff7f7f", items: [] })) };
}

export const listWith = (ids, opts = {}) => createList({ now: 1000, board: board(ids), ...opts });
