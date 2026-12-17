// Draws the install icons in public/icons from the app's logo: `node scripts/make-icons.mjs`.
// Also the sources in native/assets that `npm run native:assets` turns into the iPhone and Android app icons and
// launch screens.
// "any" icons keep the rounded square; "maskable" and Apple icons fill the square, with the mark inside the safe zone.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const svg = readFileSync(new URL('../src/logos/MyAnimeTierList-Classic-Violet-icon.svg', import.meta.url), 'utf8');
const BG = '#1D1640';
// The logo without its tile, moved so the mark's own box (x 31-205, y 33-190) sits in the middle.
const mark = svg.replace(/<rect width="240" height="240" rx="60" fill="#1D1640"\/>/, '<g transform="translate(2 8.5)">').replace(/<\/g><\/svg>$/, '</g></g></svg>');
if (mark === svg) throw new Error('The logo changed: update make-icons.mjs');
const plain = (size) => `<body style="margin:0;background:transparent">${svg.replace('width="240" height="240"', `width="${size}" height="${size}"`)}</body>`;
// The mark spans about 75% of the logo; maskable icons keep it within the central 80% circle, so it is drawn at 72%.
const filled = (size, scale) => `<body style="margin:0;background:${BG}"><div style="width:${size}px;height:${size}px;display:grid;place-items:center">${mark.replace('width="240" height="240"', `width="${Math.round(size * scale)}" height="${Math.round(size * scale)}"`)}</div></body>`;

// A launch screen: the logo tile in the middle of the app's background colour.
const splash = (size, logo, bg) => `<body style="margin:0;background:${bg}"><div style="width:${size}px;height:${size}px;display:grid;place-items:center">${svg.replace('width="240" height="240"', `width="${logo}" height="${logo}"`)}</div></body>`;
const solid = (size) => `<body style="margin:0;background:${BG};width:${size}px;height:${size}px"></body>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage({ deviceScaleFactor: 1 });
const draw = async (html, size, file, transparent, dir = 'public/icons') => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(html);
  await page.screenshot({ path: new URL(`../${dir}/${file}`, import.meta.url).pathname, omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
};
await draw(plain(192), 192, 'icon-192.png', true);
await draw(plain(512), 512, 'icon-512.png', true);
await draw(filled(192, 0.72), 192, 'maskable-192.png', false);
await draw(filled(512, 0.72), 512, 'maskable-512.png', false);
await draw(filled(180, 0.82), 180, 'apple-touch-icon.png', false);

// The phone apps. iPhone icons must be opaque and are rounded by the system. On Android the asset tool fits the
// foreground to the visible part of the icon, which the launcher cuts to a shape of its own; every shape keeps the
// middle 92% circle, and the mark at 76% stays well inside it.
mkdirSync(new URL('../native/assets', import.meta.url), { recursive: true });
await draw(filled(1024, 0.82), 1024, 'icon-only.png', false, 'native/assets');
await draw(filled(1024, 0.76).replace(`background:${BG}`, 'background:transparent'), 1024, 'icon-foreground.png', true, 'native/assets');
await draw(solid(1024), 1024, 'icon-background.png', false, 'native/assets');
await draw(splash(2732, 480, '#f4f4f6'), 2732, 'splash.png', false, 'native/assets');
await draw(splash(2732, 480, '#111113'), 2732, 'splash-dark.png', false, 'native/assets');
await browser.close();
