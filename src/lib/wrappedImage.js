// 1080x1350 PNG drawn in the browser. Covers come through /api/img so the canvas stays exportable.
const loadImage = (url) => new Promise((resolve) => {
  if (!url) return resolve(null);
  const img = new Image();
  const timer = setTimeout(() => resolve(null), 8000);
  img.onload = () => { clearTimeout(timer); resolve(img); };
  img.onerror = () => { clearTimeout(timer); resolve(null); };
  img.src = `/api/img?url=${encodeURIComponent(url)}`;
});

export async function wrappedImage(title, period, data, onProgress) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 1350 });
  const c = canvas.getContext('2d');
  const bg = c.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, '#3b2483'); bg.addColorStop(0.5, '#161829'); bg.addColorStop(1, '#5a1c46');
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, 1350);
  const text = (s, x, y, size, color = '#fff', weight = 600) => {
    c.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
    c.fillStyle = color;
    c.fillText(s, x, y, 1080 - x - 60);
  };
  text('Anime Wrapped', 72, 140, 88, '#fff', 700);
  text(`${title} · ${period}`, 72, 200, 34, '#c9c4ee');
  const big = data.episodes > 0 ? [['Episodes', data.episodes], ['Ranked', data.ranked], ['Finished', data.finished.length]] : [['Added', data.added], ['Ranked', data.ranked], ['Moves', data.moves]];
  big.forEach(([label, v], i) => {
    text(String(v), 72 + i * 320, 340, 96, '#ff8fc6', 700);
    text(label, 72 + i * 320, 390, 32, '#c9c4ee');
  });
  let y = 480;
  const section = (label, value) => { if (value && y <= 840) { text(label, 72, y, 28, '#c9c4ee'); text(value, 72, y + 46, 38); y += 120; } };
  section('Highest scored', data.best.slice(0, 2).map((i) => `${i.title} (${i.score})`).join(', '));
  section('Top genres', data.genres.slice(0, 3).map((g) => g.key).join(', '));
  section('Top studio', data.studios[0]?.key);
  section('Busiest day', data.busiest && `${data.busiest.key} · ${data.busiest.count} actions`);
  section('Fullest tier now', data.fullest && `${data.fullest.name} · ${data.fullest.count} shows`);

  for (const [i, item] of data.covers.entries()) {
    onProgress(`Loading cover ${i + 1} of ${data.covers.length}…`);
    const img = await loadImage(item.img);
    const x = 72 + i * 190;
    if (img) c.drawImage(img, x, 1000, 176, 250);
    else { c.fillStyle = '#35307a'; c.fillRect(x, 1000, 176, 250); c.font = '22px sans-serif'; c.fillStyle = '#fff'; c.fillText(item.title, x + 8, 1120, 160); }
  }
  onProgress('Saving image…');
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png'));
}
