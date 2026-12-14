// Focus movement between cards with the arrow keys.
export function focusNeighbour(card, key) {
  const zones = [...document.querySelectorAll('[data-zone]')];
  const zone = card.closest('[data-zone]');
  const cards = [...zone.querySelectorAll('.card')];
  const i = cards.indexOf(card);
  if (key === 'ArrowLeft') return cards[i - 1]?.focus();
  if (key === 'ArrowRight') return cards[i + 1]?.focus();
  const step = key === 'ArrowUp' ? -1 : 1;
  for (let z = zones.indexOf(zone) + step; zones[z]; z += step) {
    const next = zones[z].querySelectorAll('.card');
    if (next.length) return next[Math.min(i, next.length - 1)].focus();
  }
}
