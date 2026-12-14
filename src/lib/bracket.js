// Elimination tournaments. State is only the list of winners; everything else is replayed from it.

const roundName = (players) => (players === 2 ? 'Final' : players === 4 ? 'Semi-finals' : players === 8 ? 'Quarter-finals' : `Round of ${players}`);

/**
 * format 'knockout': one loss and out. 'double': two losses and out.
 * Returns the match to play (or null), the champion, finishing order and the rounds played so far.
 */
export function replay(format, ids, log) {
  const rounds = [];
  const out = []; // eliminated, earliest first
  let used = 0;
  let waiting = null;

  // Plays one round; returns false when it stops at an undecided match.
  const play = (name, pairs, winners, losers) => {
    const round = { name, matches: pairs.map(([a, b]) => ({ a, b, winner: null })) };
    rounds.push(round);
    for (const [i, match] of round.matches.entries()) {
      const choice = log[used];
      if (choice !== match.a && choice !== match.b) { waiting = { a: match.a, b: match.b, round: name, number: i + 1, of: round.matches.length }; return false; }
      used++;
      match.winner = choice;
      winners.push(choice);
      losers.push(choice === match.a ? match.b : match.a);
    }
    return true;
  };
  const pairsOf = (players) => Array.from({ length: Math.floor(players.length / 2) }, (_, i) => [players[2 * i], players[2 * i + 1]]);
  const done = (champion) => ({ match: waiting, champion, rounds, played: used, total: ids.length < 2 ? 0 : format === 'double' ? 2 * ids.length - 2 : ids.length - 1,
    order: champion ? [champion, ...[...out].reverse()] : [] });

  if (format !== 'double') {
    let players = ids;
    while (players.length > 1) {
      // Byes in the first round leave a clean power of two.
      const size = 2 ** Math.ceil(Math.log2(players.length));
      const byes = size - players.length;
      const winners = [];
      const losers = [];
      if (!play(roundName(size), pairsOf(players.slice(byes)), winners, losers)) return done(null);
      out.push(...losers);
      players = [...players.slice(0, byes), ...winners];
    }
    return done(players[0] ?? null);
  }

  let top = ids;
  let low = [];
  for (let round = 1; top.length > 1 || low.length > 1; round++) {
    if (top.length > 1) {
      const winners = [];
      const losers = [];
      if (!play(`Winners round ${round}`, pairsOf(top), winners, losers)) return done(null);
      top = [...winners, ...top.slice(top.length - (top.length % 2))];
      low = [...low, ...losers];
    }
    if (low.length > 1) {
      const winners = [];
      const losers = [];
      if (!play(`Second chance round ${round}`, pairsOf(low), winners, losers)) return done(null);
      // Whoever sat out goes first next time, so nobody sits out twice in a row.
      low = [...low.slice(low.length - (low.length % 2)), ...winners];
      out.push(...losers);
    }
  }
  if (!low.length) return done(top[0] ?? null);
  const first = [];
  const lost = [];
  if (!play('Grand final', [[top[0], low[0]]], first, lost)) return done(null);
  if (first[0] === top[0]) { out.push(low[0]); return done(top[0]); }
  // The unbeaten side has only lost once now, so they meet again.
  const second = [];
  const last = [];
  if (!play('Deciding match', [[top[0], low[0]]], second, last)) return done(null);
  out.push(last[0]);
  return done(second[0]);
}

/** Puts shows joined by sequel or prequel links together. Returns arrays of ids, in the order first met. */
export function groupSeries(ids, links) {
  const parent = new Map();
  const find = (id) => {
    const up = parent.get(id) ?? id;
    if (up === id) return id;
    const top = find(up);
    parent.set(id, top);
    return top;
  };
  for (const [a, b] of links) parent.set(find(a), find(b));
  const groups = new Map();
  for (const id of ids) {
    const key = find(id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  }
  return [...groups.values()];
}
