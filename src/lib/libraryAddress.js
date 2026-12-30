// What the Library is searched and filtered by is part of its address, so a reload or a bookmark shows the same.
import { NO_FILTERS } from './filters.js';

/** { query, filters } named by an address's query string; null when it names none. */
export function readLibrary(search) {
  const params = new URLSearchParams(search);
  const query = (params.get('q') ?? '').slice(0, 100);
  const named = Object.keys(NO_FILTERS).filter((key) => params.get(key)).map((key) => [key, params.get(key).slice(0, 100)]);
  return query || named.length ? { query, filters: { ...NO_FILTERS, ...Object.fromEntries(named) } } : null;
}

/** The query string for them: '' when nothing is searched or filtered. */
export function libraryQuery(query, filters) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query);
  for (const key of Object.keys(NO_FILTERS)) if (filters[key]) params.set(key, filters[key]);
  const text = params.toString();
  return text ? `?${text}` : '';
}
