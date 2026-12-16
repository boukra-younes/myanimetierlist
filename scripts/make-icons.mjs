// Draws the install icons in public/icons from the app's logo: `node scripts/make-icons.mjs`.
// "any" icons keep the rounded square; "maskable" and Apple icons fill the square, with the mark inside the safe zone.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const svg = readFileSync(new URL('../src/logos/MyAnimeTierList-Classic-Violet-icon.svg', import.meta.url), 'utf8');
const BG = '#1D1640';
// The logo without its tile, moved so the mark's own box (x 31-205, y 33-190) sits in the middle.
const mark = svg.replace(/<rect width="240" height="240" rx="60" fill="#1D1640"\/>/, '<g transform="translate(2 8.5)">').replace(/<\/g><\/svg>$/, '</g></g></svg>');
if (mark === svg) throw new Error('The logo changed: update make-icons.mjs');
const plain = (size) => `<body style="margin:0;background:transparent">${svg.replace('width="240" height="240"', `width="${size}" height="${size}"`)}</body>`;
// The mark spans about 75% of the logo; maskable icons keep it within the central 80% circle, so it is drawn at 72%.
const filled = (size, scale) => `<body style="margin:0;background:${BG}"><div style="width:${size}px;height:${size}px;display:grid;place-items:center">${mark.replace('width="240" height="240"', `width="${Math.round(size * scale)}" height="${Math.round(size * scale)}"`)}</div></body>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage({ deviceScaleFactor: 1 });
const draw = async (html, size, file, transparent) => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(html);
  await page.screenshot({ path: new URL(`../public/icons/${file}`, import.meta.url).pathname, omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
};
await draw(plain(192), 192, 'icon-192.png', true);
await draw(plain(512), 512, 'icon-512.png', true);
await draw(filled(192, 0.72), 192, 'maskable-192.png', false);
await draw(filled(512, 0.72), 512, 'maskable-512.png', false);
await draw(filled(180, 0.82), 180, 'apple-touch-icon.png', false);
await browser.close();
