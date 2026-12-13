// What a key press on a focused card means. `zones` is the board as shown: [{ id, ids, locked }], pool last.

export function cardKey(zones, id, key, shift) {
  const z = zones.findIndex((zone) => zone.ids.includes(id));
  if (z < 0) return null;
  const zone = zones[z];
  const i = zone.ids.indexOf(id);
  const move = (to, before = null) => (zone.locked || zones.find((x) => x.id === to)?.locked ? null : { move: { id, to, before } });

  if (key === "ArrowLeft" || key === "ArrowRight") {
    const j = i + (key === "ArrowLeft" ? -1 : 1);
    if (j < 0 || j >= zone.ids.length) return null;
    if (!shift) return { focus: zone.ids[j] };
    return move(zone.id, key === "ArrowLeft" ? zone.ids[j] : zone.ids[j + 1] ?? null);
  }
  if (key === "ArrowUp" || key === "ArrowDown") {
    const dir = key === "ArrowUp" ? -1 : 1;
    for (let j = z + dir; j >= 0 && j < zones.length; j += dir) {
      if (shift && !zones[j].locked) return move(zones[j].id);
      if (!shift && zones[j].ids.length) return { focus: zones[j].ids[Math.min(i, zones[j].ids.length - 1)] };
    }
    return null;
  }
  const tiers = zones.slice(0, -1);
  if (/^[1-9]$/.test(key)) {
    const target = tiers[+key - 1];
    return target && target.id !== zone.id ? move(target.id) : null;
  }
  if (key === "0" || key === "Backspace") return zone.id === "pool" ? null : move("pool");
  return null;
}
