// Saving a show's poster as a picture, in a chosen size. Pictures come through /api/img, so they can be redrawn here.

export const MAX_WIDTH = 2400;
export const MIN_WIDTH = 100;
/** Widths offered next to the original. */
export const WIDTHS = [['Small', 225], ['Large', 1000], ['Extra large', 2000]];

/** The largest version the same site keeps of a cover: AniList's "large" folder, MyAnimeList's file ending in l. */
export function biggest(url) {
  if (/^https:\/\/s4\.anilist\.co\//.test(url)) return url.replace(/\/cover\/(small|medium)\//, '/cover/large/');
  if (/^https:\/\/cdn\.myanimelist\.net\//.test(url)) return url.replace(/(\/\d+)[tvm]?\.(jpg|webp)$/, '$1l.$2');
  return url;
}

/** Different posters among these addresses, each in its largest version. */
export const posters = (urls) => [...new Set(urls.filter((u) => /^https:/.test(u ?? '')).map(biggest))];

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
export const fileName = (title, width, type) => `${title.normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60).toLowerCase() || 'poster'}-${width}px.${EXT[type] ?? 'jpg'}`;

/** A width someone typed: a whole number within what can be drawn, or null. */
export function widthOf(text) {
  const n = Math.round(Number(text));
  return Number.isFinite(n) && n >= MIN_WIDTH && n <= MAX_WIDTH ? n : null;
}

async function fetchPicture(url) {
  const res = await fetch(`/api/img?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new Error('Could not load this poster. Try again in a minute.');
  const blob = await res.blob();
  const img = new Image();
  const src = URL.createObjectURL(blob);
  try { img.src = src; await img.decode(); } catch { URL.revokeObjectURL(src); throw new Error('Could not read this poster.'); }
  return { blob, img, src, width: img.naturalWidth, height: img.naturalHeight };
}

const loaded = new Map(); // address -> promise of its picture, while the page is open
/** The poster in its largest version, or as it was given when the site has no larger one. */
export function loadPoster(url, given) {
  if (!loaded.has(url)) {
    const job = fetchPicture(url).catch((e) => { if (given && given !== url) return fetchPicture(given); throw e; });
    loaded.set(url, job);
    job.catch(() => loaded.delete(url));
  }
  return loaded.get(url);
}

/** The picture as a file `width` pixels wide. The untouched original when nothing has to change. */
export async function posterFile(picture, width, type) {
  if (width === picture.width && type === picture.blob.type) return picture.blob;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(width * picture.height / picture.width);
  const c = canvas.getContext('2d');
  if (type === 'image/jpeg') { c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); }
  c.imageSmoothingQuality = 'high';
  c.drawImage(picture.img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the picture'))), type, 0.94));
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
