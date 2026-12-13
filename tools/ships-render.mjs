// Ship sheets preview: node tools/ships-render.mjs -> records/terrain/ships.png
// Every kind, both columns and a flipped copy, on a dark sea swatch. ZOOM=6 by default.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { makeShips, SHIP_KINDS_ART, shipKey, SHIP_COLS } from '../src/art/ships.js';

const sheets = makeShips();
const pad = 4;
const cells = SHIP_KINDS_ART.map((k) => sheets[shipKey(k)]);
const W = Math.max(...cells.map((s) => (s.fw + pad) * (SHIP_COLS + 1))) + pad;
const H = cells.reduce((n, s) => n + s.fh + pad, pad);
const img = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) { img[i * 4] = 0x12; img[i * 4 + 1] = 0x1f; img[i * 4 + 2] = 0x27; img[i * 4 + 3] = 255; }
let top = pad;
for (const s of cells) {
  for (let c = 0; c <= SHIP_COLS; c++) {
    const col = c % SHIP_COLS, flip = c === SHIP_COLS;
    for (let y = 0; y < s.fh; y++) for (let x = 0; x < s.fw; x++) {
      const sx = flip ? s.fw - 1 - x : x;
      const i = (y * s.w + col * s.fw + sx) * 4, a = s.rgba[i + 3] / 255;
      if (!a) continue;
      const j = ((top + y) * W + pad + c * (s.fw + pad) + x) * 4;
      for (let k = 0; k < 3; k++) img[j + k] = img[j + k] * (1 - a) + s.rgba[i + k] * a;
    }
  }
  top += s.fh + pad;
}
const k = Number(process.env.ZOOM ?? 6);
const out = new Uint8ClampedArray(W * k * H * k * 4);
for (let y = 0; y < H * k; y++) for (let x = 0; x < W * k; x++) out.set(img.subarray((((y / k) | 0) * W + ((x / k) | 0)) * 4, (((y / k) | 0) * W + ((x / k) | 0)) * 4 + 4), (y * W * k + x) * 4);
mkdirSync('records/terrain', { recursive: true });
writeFileSync('records/terrain/ships.png', encodePNG(W * k, H * k, out));
console.log('records/terrain/ships.png');
