// MyAnimeList rankings and title search through our server function, kept while the site is open.
const pages = new Map();

export async function loadMal(key, offset) {
  const url = `/api/anime?${new URLSearchParams({ ...key, offset })}`;
  if (!pages.has(url)) {
    const res = await fetch(url);
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.shows) throw new Error(body?.error ?? 'Discover needs the deployed site (the server function is not available here)');
    pages.set(url, body);
  }
  return pages.get(url);
}
