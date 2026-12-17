// Pictures drawn in the browser from the tier list: the list itself, and poster-wall wallpapers.
// Covers come through /api/img so the canvas stays exportable.

export const THEMES = {
  midnight: { name: 'Midnight', bg: ['#2a1a66', '#131426', '#4a1739'], ink: '#ffffff', soft: '#c9c4ee', card: '#ffffff1a', dark: false },
  sunrise: { name: 'Sunrise', bg: ['#ff9a6b', '#ff5f8f', '#6a3fb5'], ink: '#ffffff', soft: '#ffe6ee', card: '#ffffff26', dark: false },
  forest: { name: 'Forest', bg: ['#0f3d33', '#0b1f1c', '#25503a'], ink: '#f2fff8', soft: '#a9d8c4', card: '#ffffff17', dark: false },
  neon: { name: 'Neon', bg: ['#09090f', '#1b0a3a', '#041c2e'], ink: '#ffffff', soft: '#7ef0ff', card: '#7ef0ff1f', dark: false },
  paper: { name: 'Paper', bg: ['#f6f1e7', '#fbf8f1', '#ece4d3'], ink: '#1d1b16', soft: '#6d6658', card: '#00000010', dark: true },
};
export const KINDS = {
  tiers: { name: 'Tier list', size: [1600, 0] },
  phone: { name: 'Phone wallpaper', size: [1170, 2532] },
  desktop: { name: 'Desktop wallpaper', size: [1920, 1080] },
};
const FONT = 'Inter, system-ui, sans-serif';
const CAP = 30; // covers per tier row on the list picture

const cache = new Map();
const loadImage = (url) => {
  if (!url) return Promise.resolve(null);
  if (!cache.has(url)) {
    cache.set(url, new Promise((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => resolve(null), 8000);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = `/api/img?url=${encodeURIComponent(url)}`;
    }));
  }
  return cache.get(url);
};
/** All covers, a handful at a time so the proxy is not flooded. */
async function loadAll(items, onProgress) {
  const out = new Map();
  let done = 0;
  for (let i = 0; i < items.length; i += 8) {
    await Promise.all(items.slice(i, i + 8).map(async (item) => { out.set(item.id, await loadImage(item.img)); onProgress?.(++done, items.length); }));
  }
  return out;
}

function background(c, w, h, theme) {
  const g = c.createLinearGradient(0, 0, w, h);
  theme.bg.forEach((color, i) => g.addColorStop(i / (theme.bg.length - 1), color));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}
function round(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h);
}
function cover(c, img, item, x, y, w, h, theme, radius = 10) {
  c.save();
  round(c, x, y, w, h, radius); c.clip();
  if (img) {
    const s = Math.max(w / img.width, h / img.height); // fill the box, centred
    c.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
  } else {
    c.fillStyle = theme.card; c.fillRect(x, y, w, h);
    c.fillStyle = theme.ink; c.font = `600 ${Math.max(12, w * 0.12)}px ${FONT}`; c.textAlign = 'center';
    const words = item.title.split(' '); let line = '', row = 0;
    for (const word of words) { const t = line ? `${line} ${word}` : word; if (c.measureText(t).width > w - 12 && line) { c.fillText(line, x + w / 2, y + h / 2 + row++ * w * 0.15, w - 8); line = word; } else line = t; }
    c.fillText(line, x + w / 2, y + h / 2 + row * w * 0.15, w - 8);
    c.textAlign = 'left';
  }
  c.restore();
}
const toBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png'));
const readable = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#14141a' : '#ffffff'; };

/** The tiers as rows of covers. */
async function tierPicture(list, theme, onProgress) {
  const W = 1600, LABEL = 200, PAD = 40, GAP = 10, CW = 112, CH = 160, HEAD = 150, FOOT = 80;
  const cols = Math.floor((W - PAD * 2 - LABEL - GAP * 2) / (CW + GAP));
  const tiers = list.tiers.map((t) => ({ tier: t, items: t.items.map((id) => list.items[id]).filter(Boolean) })).filter((t) => t.items.length || list.tiers.length <= 8);
  const shown = tiers.map((t) => ({ ...t, show: t.items.slice(0, CAP) }));
  const rowsOf = (t) => Math.max(1, Math.ceil(t.show.length / cols));
  const H = HEAD + shown.reduce((n, t) => n + rowsOf(t) * (CH + GAP) + GAP * 2, 0) + FOOT;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas.getContext('2d');
  background(c, W, H, theme);
  c.fillStyle = theme.ink; c.font = `700 56px ${FONT}`; c.fillText(list.title, PAD, 84, W - PAD * 2);
  const ranked = shown.reduce((n, t) => n + t.items.length, 0);
  c.fillStyle = theme.soft; c.font = `500 26px ${FONT}`; c.fillText(`${ranked} anime ranked`, PAD, 126);
  const images = await loadAll(shown.flatMap((t) => t.show), onProgress);
  let y = HEAD;
  for (const t of shown) {
    const h = rowsOf(t) * (CH + GAP) + GAP * 2;
    c.fillStyle = theme.card; round(c, PAD, y, W - PAD * 2, h, 18); c.fill();
    c.fillStyle = t.tier.color; round(c, PAD, y, LABEL, h, 18); c.fill();
    c.fillStyle = readable(t.tier.color); c.font = `800 ${t.tier.name.length > 6 ? 30 : 56}px ${FONT}`; c.textAlign = 'center';
    c.fillText(t.tier.name, PAD + LABEL / 2, y + h / 2 + (t.tier.name.length > 6 ? 10 : 18), LABEL - 24);
    c.textAlign = 'left';
    t.show.forEach((item, i) => cover(c, images.get(item.id), item, PAD + LABEL + GAP * 2 + (i % cols) * (CW + GAP), y + GAP + Math.floor(i / cols) * (CH + GAP), CW, CH, theme, 8));
    if (t.items.length > t.show.length) {
      c.fillStyle = theme.soft; c.font = `600 22px ${FONT}`; c.textAlign = 'right';
      c.fillText(`+${t.items.length - t.show.length} more`, W - PAD - 16, y + h - 14);
      c.textAlign = 'left';
    }
    y += h;
  }
  c.fillStyle = theme.soft; c.font = `500 22px ${FONT}`; c.fillText('MyAnimeTierList', PAD, H - 30);
  return canvas;
}

/** Posters of the best-ranked shows, filling the screen. */
async function wallpaper(list, theme, kind, onProgress) {
  const [W, H] = KINDS[kind].size;
  const phone = kind === 'phone';
  const GAP = Math.round(W * 0.008);
  const top = phone ? Math.round(H * 0.2) : Math.round(H * 0.04), bottom = phone ? Math.round(H * 0.07) : Math.round(H * 0.04);
  const items = list.tiers.flatMap((t) => t.items.map((id) => list.items[id]).filter((i) => i?.img).sort((a, b) => (b.score || 0) - (a.score || 0))).slice(0, 80);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas.getContext('2d');
  background(c, W, H, theme);
  if (items.length) {
    const area = [W - GAP * 2, H - top - bottom];
    // The fewest columns whose posters hold every show; with many shows, as many as fit.
    const fit = (cols) => { const w = (area[0] - GAP * (cols - 1)) / cols, h = w * 1.45; return { cols, w, h, rows: Math.max(1, Math.floor((area[1] + GAP) / (h + GAP))) }; };
    let g = fit(12);
    for (let cols = 2; cols <= 12; cols++) { const t = fit(cols); if (t.cols * t.rows >= items.length) { g = t; break; } }
    const used = items.slice(0, g.cols * g.rows);
    const rows = Math.ceil(used.length / g.cols);
    g.h = Math.min(g.w * 1.75, (area[1] - GAP * (rows - 1)) / rows); // a little taller, so the posters fill the space
    const images = await loadAll(used, onProgress);
    const oy = top + (area[1] - (rows * g.h + (rows - 1) * GAP)) / 2;
    used.forEach((item, i) => {
      const inRow = i >= (rows - 1) * g.cols ? used.length - (rows - 1) * g.cols : g.cols; // the last row is centred
      const col = i % g.cols, row = Math.floor(i / g.cols);
      const ox = GAP + (area[0] - (inRow * g.w + (inRow - 1) * GAP)) / 2;
      cover(c, images.get(item.id), item, ox + col * (g.w + GAP), oy + row * (g.h + GAP), g.w, g.h, theme, Math.round(g.w * 0.06));
    });
  }
  // A soft fade at the edges keeps a lock-screen clock and dock readable.
  for (const [from, to, y0, h0] of phone ? [[0, 1, 0, top + 120], [1, 0, H - bottom - 200, bottom + 200]] : []) {
    const f = c.createLinearGradient(0, y0, 0, y0 + h0);
    f.addColorStop(from, `${theme.bg[1]}ee`); f.addColorStop(to, `${theme.bg[1]}00`);
    c.fillStyle = f; c.fillRect(0, y0, W, h0);
  }
  return canvas;
}

export async function makeImage(kind, list, themeKey, onProgress) {
  const theme = THEMES[themeKey] ?? THEMES.midnight;
  return toBlob(kind === 'tiers' ? await tierPicture(list, theme, onProgress) : await wallpaper(list, theme, kind, onProgress));
}
