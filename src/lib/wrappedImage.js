// A personal, shareable-by-you PNG of the recap. Drawn on a canvas; nothing is uploaded anywhere.
import { loadCovers } from "./exportImage.js";

const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif';
const BODY = "Inter, system-ui, sans-serif";
const W = 1080, H = 1350;
const fmt = (t) => new Date(t).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

export const rangeLabel = (r) => `${fmt(r.from)} – ${fmt(r.to)}`;

function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export async function renderWrapped(w, { title, listTitle, username = "" }, onProgress = () => {}) {
  const covers = await loadCovers([...new Set(w.topRated.map((i) => i.img).filter(Boolean))], onProgress);
  try { await Promise.all([`800 40px ${DISPLAY}`, `600 20px ${BODY}`].map((f) => document.fonts.load(f))); } catch { /* system fonts */ }
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser couldn't create the image.");
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#1b1340"); g.addColorStop(0.6, "#4b2a8a"); g.addColorStop(1, "#b83c7a");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "top"; ctx.fillStyle = "#fff";
  ctx.font = `800 76px ${DISPLAY}`; ctx.fillText(fit(ctx, title, W - 120), 60, 70);
  ctx.font = `500 28px ${BODY}`; ctx.fillStyle = "rgba(255,255,255,.75)";
  ctx.fillText(`${listTitle} · ${rangeLabel(w.range)}`, 60, 168);
  if (username) ctx.fillText(`by ${username} on MyAnimeList`, 60, 208);

  const stat = (x, y, n, label) => {
    ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.beginPath(); ctx.roundRect(x, y, 300, 150, 22); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = `800 64px ${DISPLAY}`; ctx.fillText(String(n), x + 24, y + 20);
    ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.font = `600 24px ${BODY}`; ctx.fillText(label, x + 24, y + 100);
  };
  stat(60, 270, w.addedCount, "anime added");
  stat(390, 270, w.rankedCount, "anime ranked");
  stat(720, 270, w.moveCount, "tier changes");

  let y = 470;
  const block = (head, lines) => {
    ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.font = `700 24px ${BODY}`; ctx.fillText(head.toUpperCase(), 60, y); y += 40;
    ctx.fillStyle = "#fff"; ctx.font = `600 34px ${BODY}`;
    for (const l of lines) { ctx.fillText(fit(ctx, l, W - 120), 60, y); y += 46; }
    y += 24;
  };
  if (w.genres.length) block("Top genres", [w.genres.slice(0, 3).map((x) => `${x.label} (${x.count})`).join("  ·  ")]);
  if (w.decades.length) block("Release decades", [w.decades.map((x) => `${x.label} (${x.count})`).join("  ·  ")]);
  if (w.tierUse[0]) block("Most-used tier", [`${w.tierUse[0].label} · ${w.tierUse[0].count} placements`]);
  if (w.busiestDay) block("Busiest day", [`${fmt(Date.parse(w.busiestDay.day))} · ${w.busiestDay.count} changes`]);

  if (w.topRated.length) {
    const top = Math.max(y, 820);
    ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.font = `700 24px ${BODY}`; ctx.fillText("YOUR HIGHEST SCORES", 60, top);
    const cw = 180, ch = 256;
    w.topRated.slice(0, 5).forEach((it, i) => {
      const x = 60 + i * (cw + 15), yy = top + 44;
      const img = it.img ? covers.get(it.img) : null;
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, yy, cw, ch, 14); ctx.clip();
      if (img) { const s = Math.max(cw / img.width, ch / img.height); ctx.drawImage(img, x + (cw - img.width * s) / 2, yy + (ch - img.height * s) / 2, img.width * s, img.height * s); }
      else { ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(x, yy, cw, ch); ctx.fillStyle = "#fff"; ctx.font = `600 20px ${BODY}`; ctx.fillText(fit(ctx, it.title, cw - 16), x + 8, yy + 16); }
      ctx.restore();
      ctx.fillStyle = "#fff"; ctx.font = `700 24px ${BODY}`; ctx.fillText(`${it.score}/10`, x, yy + ch + 8);
    });
  }
  ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.font = `500 20px ${BODY}`;
  ctx.fillText(w.coverage.partial ? "Based on activity recorded in the app; earlier history isn't available." : "Based on activity recorded in the app.", 60, H - 50);

  const blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("The browser couldn't encode the image."))), "image/png"));
  return { blob, missing: w.topRated.filter((i) => !i.img || !covers.get(i.img)).length };
}
