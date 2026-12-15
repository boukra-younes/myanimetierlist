// Small, pure helpers for the Play page games.

/** A repeatable random number source (for the daily pick, and for tests). */
export function seeded(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Shows that were actually watched: on the board, not Plan to Watch. */
export const watched = (list) => Object.values(list.items).filter((i) => i.status !== 'plan_to_watch');

/** Where each show sits: tier index (0 = best), the Unranked tray after every tier. */
export function tierRank(list) {
  const at = new Map();
  list.tiers.forEach((t, i) => t.items.forEach((id) => at.set(id, i)));
  return (id) => at.get(id) ?? list.tiers.length;
}

/**
 * Blind ranking: how far the slots agree with the tiers, 0 to 100.
 * Every pair in different tiers counts once: it agrees when the better tier got the better slot.
 */
export function agreement(order, rankOf) {
  let agree = 0, total = 0;
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      const a = rankOf(order[i]), b = rankOf(order[j]);
      if (a === b) continue;
      total++;
      if (a < b) agree++;
    }
  }
  return total ? Math.round((agree / total) * 100) : null;
}

/**
 * Bracket order for a seeded knockout. `best` is strongest first.
 * The top seeds get the byes; the rest meet strongest against weakest.
 */
export function seedOrder(best) {
  const n = best.length;
  if (n < 2) return [...best];
  const byes = 2 ** Math.ceil(Math.log2(n)) - n;
  const rest = best.slice(byes);
  const pairs = [];
  for (let i = 0; i < rest.length / 2; i++) pairs.push(rest[i], rest[rest.length - 1 - i]);
  return [...best.slice(0, byes), ...pairs];
}

const dayKey = (d) => d.toLocaleDateString('en-CA');

/** Today's show to rank from the Unranked tray: the same all day, a new one tomorrow. */
export function dailyPick(pool, date = new Date(), skip = 0) {
  if (!pool.length) return null;
  const order = shuffle([...pool].sort(), seeded(dayKey(date)));
  return order[skip % order.length];
}

/** The streak after ranking today's pick. state: { last: 'YYYY-MM-DD', streak }. */
export function advanceStreak(state, date = new Date()) {
  const today = dayKey(date);
  if (state?.last === today) return state;
  const yesterday = new Date(date);
  yesterday.setDate(yesterday.getDate() - 1);
  const streak = state?.last === dayKey(yesterday) ? (state.streak ?? 0) + 1 : 1;
  return { last: today, streak, best: Math.max(streak, state?.best ?? 0) };
}

/** The current streak, which ends once a day is missed. */
export function currentStreak(state, date = new Date()) {
  if (!state?.last) return 0;
  const yesterday = new Date(date);
  yesterday.setDate(yesterday.getDate() - 1);
  return state.last === dayKey(date) || state.last === dayKey(yesterday) ? state.streak : 0;
}

/** A synopsis with the show's name blanked out, cut to its first sentences. */
export function maskSynopsis(text, names, max = 260) {
  if (!text) return '';
  let out = text.replace(/\s*\(Source:[^)]*\)\s*$/i, '').split('\n')[0];
  const words = new Set();
  for (const name of names.filter(Boolean)) {
    for (const w of name.split(/[^\p{L}\p{N}]+/u)) if (w.length >= 4) words.add(w.toLowerCase());
  }
  for (const w of words) out = out.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'giu'), '▇▇▇');
  if (out.length > max) out = `${out.slice(0, out.lastIndexOf(' ', max))}…`;
  return out;
}

/** "Higher", "lower" or "same" for b compared with a. */
export const compare = (a, b, close = 0) => (Math.abs(b - a) <= close ? 'same' : b > a ? 'higher' : 'lower');

/** Wrong answers for a multiple choice question, from other shows. */
export function choicesFor(answer, others, rnd = Math.random, count = 4) {
  const titles = [...new Set(others.filter((o) => o.id !== answer.id).map((o) => o.title))];
  return shuffle([answer.title, ...shuffle(titles, rnd).slice(0, count - 1)], rnd);
}
