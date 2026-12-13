// UI icon sheet: node tools/icons-render.mjs -> records/ui/icons.png (ZOOM, default 6) on the panel colour.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { makeIcons, ICON, ICON_NAMES } from '../src/art/icons.js';

const icons = makeIcons();
const cols = 10, gap = 4, cell = ICON + gap;
const rows = Math.ceil(ICON_NAMES.length / cols);
const W = cols * cell + gap, H = rows * cell + gap;
const img = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) img.set([0x2a, 0x2e, 0x35, 255], i * 4); // panel background
ICON_NAMES.forEach((name, n) => {
  const ox = gap + (n % cols) * cell, oy = gap + Math.floor(n / cols) * cell;
  const s = icons[name];
  for (let y = 0; y < ICON; y++) for (let x = 0; x < ICON; x++) {
    const i = (y * ICON + x) * 4, a = s[i + 3] / 255; if (!a) continue;
    const j = ((oy + y) * W + ox + x) * 4;
    for (let c = 0; c < 3; c++) img[j + c] = img[j + c] * (1 - a) + s[i + c] * a;
  }
});
const k = Number(process.env.ZOOM ?? 6), out = new Uint8ClampedArray(W * k * H * k * 4);
for (let y = 0; y < H * k; y++) for (let x = 0; x < W * k; x++) out.set(img.subarray((((y / k) | 0) * W + ((x / k) | 0)) * 4, (((y / k) | 0) * W + ((x / k) | 0)) * 4 + 4), (y * W * k + x) * 4);
mkdirSync('records/ui', { recursive: true });
writeFileSync('records/ui/icons.png', encodePNG(W * k, H * k, out));
console.log('records/ui/icons.png', ICON_NAMES.join(' '));
