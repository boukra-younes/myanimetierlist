// PNG export. The image is drawn on a canvas from the list's data, so no editor UI can end up in it.

import { BACKGROUNDS } from "../../shared/schema.js";

export const LAYOUTS = {
  compact: { cardW: 90, cardH: 128, gap: 6, label: 110, pad: 24, cols: 12, font: 10, title: 34 },
  spacious: { cardW: 140, cardH: 199, gap: 12, label: 160, pad: 40, cols: 8, font: 13, title: 46 },
};
const MAX_SIDE = 8192;
const MAX_AREA = 16_000_000; // phones refuse to create larger canvases

/** Pure: where everything goes, in logical pixels, plus the pixel scale to draw at. */
export function layoutImage(list, { layout = "compact", unranked = false } = {}) {
  const L = LAYOUTS[layout] || LAYOUTS.compact;
  const rows = list.tiers.map((t) => ({ name: t.name, color: t.color, ids: t.items }));
  if (unranked && list.pool.length) rows.push({ name: "Unranked", color: "#cfcfcf", ids: list.pool });
  const total = rows.reduce((n, r) => n + r.ids.length, 0);
  // widen very large lists so the picture stays roughly shareable instead of becoming a thin, endless strip
  const cols = Math.max(L.cols, Math.ceil(Math.sqrt(total * 1.6)));
  const width = L.pad * 2 + L.label + L.gap + cols * (L.cardW + L.gap);
  const header = L.title * 2;
  let y = L.pad + header;
  const placed = rows.map((r) => {
    const lines = Math.max(1, Math.ceil(r.ids.length / cols));
    const height = lines * (L.cardH + L.gap) + L.gap;
    const cards = r.ids.map((id, i) => ({
      id,
      x: L.pad + L.label + L.gap + (i % cols) * (L.cardW + L.gap),
      y: y + L.gap + Math.floor(i / cols) * (L.cardH + L.gap),
    }));
    const row = { ...r, y, height, cards };
    y += height + 2;
    return row;
  });
  const height = y + L.pad;
  const scale = Math.min(2, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_AREA / (width * height)));
  return { ...L, width, height, scale, rows: placed, total };
}

/** Break text into at most `max` lines that fit `width`, ending with an ellipsis when cut. */
export function wrapText(measure, text, width, max) {
  const lines = [];
  let line = "";
  let cut = false;
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= width) { line = next; continue; }
    if (line) lines.push(line);
    line = word;
    while (measure(line) > width && line.length > 1) { // a single word wider than the card
      let n = line.length - 1;
      while (n > 1 && measure(line.slice(0, n)) > width) n--;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  if (line) lines.push(line);
  if (lines.length > max) { lines.length = max; cut = true; }
  if (cut) {
    let last = lines[max - 1];
    while (last && measure(`${last}…`) > width) last = last.slice(0, -1);
    lines[max - 1] = `${last}…`;
  }
  return lines;
}

const withTimeout = (ms) => (typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined);

function loadElement(src, ms = 10000) {
  return new Promise((resolve) => {
    const img = new Image();
    const done = (v) => { clearTimeout(t); resolve(v); };
    const t = setTimeout(() => done(null), ms);
    img.crossOrigin = "anonymous";
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });
}

/** Through our relay first (always canvas-safe), then directly with CORS. null when neither works. */
async function loadCover(url) {
  try {
    const r = await fetch(`/api/img?u=${encodeURIComponent(url)}`, { signal: withTimeout(10000) });
    if (r.ok && (r.headers.get("content-type") || "").startsWith("image/")) return await createImageBitmap(await r.blob());
  } catch { /* fall through */ }
  return loadElement(url);
}

export async function loadCovers(urls, onProgress) {
  const out = new Map();
  let next = 0, done = 0;
  const worker = async () => {
    while (next < urls.length) {
      const url = urls[next++];
      out.set(url, await loadCover(url));
      onProgress(`Loading covers… ${++done} of ${urls.length}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}

const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif';
const BODY = "Inter, system-ui, sans-serif";

function drawCover(ctx, img, x, y, w, h) {
  // same crop as CSS object-fit: cover
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function drawCard(ctx, L, item, img, x, y, { titles, scores }) {
  const { cardW: w, cardH: h, font } = L;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const measure = (t) => ctx.measureText(t).width;
  if (img) {
    drawCover(ctx, img, x, y, w, h);
    if (titles) {
      ctx.font = `600 ${font}px ${BODY}`;
      const lines = wrapText(measure, item.title, w - 10, 3);
      const top = y + h - lines.length * (font + 2) - 16;
      const g = ctx.createLinearGradient(0, top, 0, y + h);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(0.5, "rgba(0,0,0,.75)");
      g.addColorStop(1, "rgba(0,0,0,.9)");
      ctx.fillStyle = g;
      ctx.fillRect(x, top, w, y + h - top);
      ctx.fillStyle = "#fff";
      lines.forEach((t, i) => ctx.fillText(t, x + 5, y + h - 6 - (lines.length - 1 - i) * (font + 2)));
    }
  } else {
    // no artwork: a plain tile that still says which show it is
    ctx.fillStyle = "#34314a";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#ece9f7";
    ctx.font = `600 ${font + 1}px ${BODY}`;
    ctx.textAlign = "center";
    const lines = wrapText(measure, item.title, w - 12, 6);
    lines.forEach((t, i) => ctx.fillText(t, x + w / 2, y + h / 2 - ((lines.length - 1) / 2 - i) * (font + 4)));
  }
  if (scores && item.score > 0) {
    ctx.font = `700 ${font + 1}px ${BODY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bw = measure(String(item.score)) + 10;
    ctx.fillStyle = "rgba(255,255,255,.92)";
    ctx.fillRect(x + w - bw - 4, y + 4, bw, font + 7);
    ctx.fillStyle = "#15131c";
    ctx.fillText(String(item.score), x + w - 4 - bw / 2, y + 4 + (font + 7) / 2 + 0.5);
  }
  ctx.restore();
}

/** Returns { blob, width, height, missing, scale }. */
export async function renderPng(list, options = {}, onProgress = () => {}) {
  const { titles = true, scores = false, username = "", layout = "compact", unranked = false } = options;
  const L = layoutImage(list, { layout, unranked });
  const urls = [...new Set(L.rows.flatMap((r) => r.cards.map((c) => list.items[c.id]?.img).filter(Boolean)))];
  const covers = await loadCovers(urls, onProgress);
  try {
    await Promise.all([`800 30px ${DISPLAY}`, `600 12px ${BODY}`].map((f) => document.fonts.load(f)));
  } catch { /* system fonts will do */ }

  onProgress("Drawing image…");
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(L.width * L.scale);
  canvas.height = Math.floor(L.height * L.scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser couldn't create an image that large.");
  ctx.scale(L.scale, L.scale);
  ctx.fillStyle = "#121119";
  ctx.fillRect(0, 0, L.width, L.height);

  const inner = L.width - L.pad * 2;
  ctx.fillStyle = "#ece9f7";
  ctx.textBaseline = "top";
  ctx.font = `800 ${L.title}px ${DISPLAY}`;
  ctx.fillText(wrapText((t) => ctx.measureText(t).width, list.title, inner, 1)[0] || "", L.pad, L.pad);
  if (username) {
    ctx.font = `500 ${Math.round(L.title * 0.45)}px ${BODY}`;
    ctx.fillStyle = "#9a96b0";
    ctx.fillText(`by ${username} on MyAnimeList`, L.pad, L.pad + L.title * 1.25);
  }

  // the list's custom board background, behind the rows
  const colors = (BACKGROUNDS[list.settings.bg] || list.settings.bg || "").match(/#[0-9a-f]{6}/gi);
  let rowFill = "#1c1b26";
  if (colors) {
    rowFill = ctx.createLinearGradient(0, L.rows[0]?.y || 0, L.width, L.height);
    rowFill.addColorStop(0, colors[0]);
    rowFill.addColorStop(1, colors[1] || colors[0]);
  }
  let missing = 0;
  for (const row of L.rows) {
    ctx.fillStyle = rowFill;
    ctx.fillRect(L.pad, row.y, inner, row.height);
    ctx.fillStyle = row.color;
    ctx.fillRect(L.pad, row.y, L.label, row.height);
    ctx.fillStyle = "#15131c";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const size = row.name.length <= 3 ? L.title : Math.round(L.title * 0.5);
    ctx.font = `800 ${size}px ${DISPLAY}`;
    const lines = wrapText((t) => ctx.measureText(t).width, row.name, L.label - 12, 3);
    lines.forEach((t, i) => ctx.fillText(t, L.pad + L.label / 2, row.y + row.height / 2 + (i - (lines.length - 1) / 2) * size * 1.1));
    for (const c of row.cards) {
      const item = list.items[c.id];
      if (!item) continue;
      const img = item.img ? covers.get(item.img) : null;
      if (!img) missing++;
      drawCard(ctx, L, item, img, c.x, c.y, { titles, scores });
    }
    ctx.textAlign = "left";
  }

  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The browser couldn't encode the image."))), "image/png"));
  return { blob, width: canvas.width, height: canvas.height, missing, scale: L.scale };
}
