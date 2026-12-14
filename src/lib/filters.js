// Pure search, filter and sort for the Library.
import { STATUS_LABELS } from '../../shared/schema.js';
import { decadeOf } from './stats.js';

export const NO_FILTERS = { score: '', status: '', genre: '', year: '', tier: '', ranked: '', format: '', studio: '', decade: '' };
export const SORTS = { title: 'Title A–Z', score: 'Score', year: 'Year', added: 'Recently added', ranked: 'Recently ranked', popularity: 'Popularity' };

export const tierOfMap = (list) => new Map(list.tiers.flatMap((t) => t.items.map((id) => [id, t])));

export function filterItems(list, query, filters, sort) {
  const tierOf = tierOfMap(list);
  const q = query.trim().toLowerCase();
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
    if (f.tier && tier !== f.tier) return false;
    if (f.ranked && (tier !== 'pool') !== (f.ranked === 'yes')) return false;
    return true;
  };
  const all = Object.values(list.items);
  const count = (k) => all.filter((i) => i[k]).length;
  const popular = count('members') >= count('alPopularity') ? 'members' : 'alPopularity';
  const key = { score: 'score', year: 'year', added: 'addedAt', ranked: 'rankedAt', popularity: popular }[sort];
  const byTitle = (a, b) => a.title.localeCompare(b.title);
  return all.filter(matches).sort(key ? (a, b) => (b[key] ?? 0) - (a[key] ?? 0) || byTitle(a, b) : byTitle);
}

export function facets(list) {
  const all = Object.values(list.items);
  return {
    genres: [...new Set(all.flatMap((i) => i.genres ?? []))].sort(),
    years: [...new Set(all.map((i) => i.year).filter(Boolean))].sort((a, b) => b - a),
  };
}

export function filterLabel(key, value, list) {
  if (key === 'score') return value === 'none' ? 'Unscored' : value.startsWith('=') ? `Score ${value.slice(1)}` : `Score ${value}+`;
  if (key === 'decade') return `${value}s`;
  if (key === 'status') return STATUS_LABELS[value];
  if (key === 'tier') return value === 'pool' ? 'Unranked' : `Tier ${list.tiers.find((t) => t.id === value)?.name ?? '?'}`;
  if (key === 'ranked') return value === 'yes' ? 'Ranked' : 'Not ranked';
  return value;
}
