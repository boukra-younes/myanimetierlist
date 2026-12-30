// Pure search, filter and sort for the Library.
import { STATUS_LABELS } from '../../shared/schema.js';
import { decadeOf } from './stats.js';
import { staleWatching } from './profile.js';

export const NO_FILTERS = { score: '', status: '', genre: '', year: '', tier: '', ranked: '', format: '', studio: '', decade: '', collection: '', stale: '' };
export const SORTS = { title: 'Title A–Z', score: 'Score', year: 'Year', added: 'Recently added', ranked: 'Recently ranked', popularity: 'Popularity' };

export const tierOfMap = (list) => new Map(list.tiers.flatMap((t) => t.items.map((id) => [id, t])));

export function filterItems(list, query, filters, sort, reverse = false, inCollection = null) {
  const tierOf = tierOfMap(list);
  const q = query.trim().toLowerCase();
  const stale = filters.stale ? new Set(staleWatching(Object.values(list.items), list).map((i) => i.id)) : null;
  const matches = (it) => {
    if (q) {
      if (q.startsWith('#')) { if (it.id !== q.slice(1)) return false; }
      else if (it.id !== q && ![it.title, ...(it.altTitles ?? [])].some((t) => t.toLowerCase().includes(q))) return false;
    }
    const f = filters;
    const tier = tierOf.get(it.id)?.id ?? 'pool';
    if (f.score === 'none') { if (it.score) return false; }
    else if (f.score?.startsWith('=')) { if (it.score !== Number(f.score.slice(1))) return false; }
    else if (f.score && it.score < Number(f.score)) return false;
    if (f.format && it.format !== f.format) return false;
    if (f.studio && it.studio !== f.studio) return false;
    if (f.decade && String(decadeOf(it)) !== f.decade) return false;
    if (f.status && it.status !== f.status) return false;
    if (f.genre && !it.genres?.includes(f.genre)) return false;
    if (f.year && String(it.year) !== f.year) return false;
    // Plan to Watch never goes onto a board, so it is neither in a tier nor waiting for one.
    if (f.tier && (it.planned || tier !== f.tier)) return false;
    if (f.ranked && (it.planned || (tier !== 'pool') !== (f.ranked === 'yes'))) return false;
    if (stale && !stale.has(it.id)) return false;
    if (f.collection && !inCollection?.has(it.id)) return false;
    return true;
  };
  const all = Object.values(list.items);
  const count = (k) => all.filter((i) => i[k]).length;
  const popular = count('members') >= count('alPopularity') ? 'members' : 'alPopularity';
  const key = { score: 'score', year: 'year', added: 'addedAt', ranked: 'rankedAt', popularity: popular }[sort];
  const dir = reverse ? -1 : 1;
  const byTitle = (a, b) => a.title.localeCompare(b.title);
  if (!key) return all.filter(matches).sort((a, b) => dir * byTitle(a, b));
  // Shows without a value (unscored, unknown year) stay at the end in both directions.
  return all.filter(matches).sort((a, b) => {
    const x = a[key] || 0;
    const y = b[key] || 0;
    if (!x || !y) return (!x - !y) || dir * byTitle(a, b);
    return dir * (y - x) || byTitle(a, b);
  });
}

export function facets(list) {
  const all = Object.values(list.items);
  return {
    genres: [...new Set(all.flatMap((i) => i.genres ?? []))].sort(),
    years: [...new Set(all.map((i) => i.year).filter(Boolean))].sort((a, b) => b - a),
    formats: [...new Set(all.map((i) => i.format).filter(Boolean))].sort(),
    studios: [...new Set(all.map((i) => i.studio).filter(Boolean))].sort(),
  };
}

export function filterLabel(key, value, list, collections = []) {
  if (key === 'collection') return `In ${collections.find((c) => c.id === value)?.name ?? 'a list'}`;
  if (key === 'score') return value === 'none' ? 'Unscored' : value.startsWith('=') ? `Score ${value.slice(1)}` : `Score ${value}+`;
  if (key === 'decade') return `${value}s`;
  if (key === 'status') return STATUS_LABELS[value];
  if (key === 'tier') return value === 'pool' ? 'Unranked' : `Tier ${list.tiers.find((t) => t.id === value)?.name ?? '?'}`;
  if (key === 'ranked') return value === 'yes' ? 'Ranked' : 'Not ranked';
  if (key === 'stale') return 'Not moved in 60 days';
  return value;
}

/** Spreadsheet export. Cells that could be read as formulas are quoted as text. */
export function toCSV(list, items) {
  const tierOf = tierOfMap(list);
  const cell = (v) => {
    const text = String(v ?? '');
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  };
  const rows = items.map((i) => [i.id, i.title, STATUS_LABELS[i.status], i.score || '', tierOf.get(i.id)?.name ?? 'Unranked', i.year, i.format, i.studio, (i.genres ?? []).join('; ')]);
  return [['MAL id', 'Title', 'Status', 'Score', 'Tier', 'Year', 'Format', 'Studio', 'Genres'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
