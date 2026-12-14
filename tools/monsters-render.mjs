// Gate monsters preview: node tools/monsters-render.mjs -> records/terrain/monsters.png
// One row per humanoid kind (front view: idle, walk x4, strike x2; back view the same), then the wolf. ZOOM=6.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { makeMobs, MOB_KINDS, mobSheetKey, FW, FH, NCOLS } from '../src/art/villagers.js';
import { makeAnimals, animalKey, AW, AH, ANCOLS } from '../src/art/animals.js';

const mobs = makeMobs();
const wolf = makeAnimals()[animalKey('wolf')];
const cols = 7, pad = 2;
const W = 2 * cols * (FW + pad) + pad + 4, H = MOB_KINDS.length * (FH + pad) + AH + 3 * pad;
const img = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) { img[i * 4] = 0x1a; img[i * 4 + 1] = 0x18; img[i * 4 + 2] = 0x1e; img[i * 4 + 3] = 255; }
const blit = (s, sx, sy, w, h, dx, dy) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((sy + y) * s.w + sx + x) * 4, a = s.rgba[i + 3] / 255;
    if (!a) continue;
    const j = ((dy + y) * W + dx + x) * 4;
    for (let c = 0; c < 3; c++) img[j + c] = img[j + c] * (1 - a) + s.rgba[i + c] * a;
  }
};
MOB_KINDS.forEach((kind, r) => {
  const s = mobs[mobSheetKey(kind)];
  for (let v = 0; v < 2; v++) for (let c = 0; c < cols; c++) blit(s, c * FW, v * FH, FW, FH, pad + (v * cols + c) * (FW + pad) + v * 4, pad + r * (FH + pad));
});
for (let c = 0; c < ANCOLS; c++) blit(wolf, c * AW, 0, AW, AH, pad + c * (AW + pad), pad + MOB_KINDS.length * (FH + pad) + pad);
const k = Number(process.env.ZOOM ?? 6);
const out = new Uint8ClampedArray(W * k * H * k * 4);
for (let y = 0; y < H * k; y++) for (let x = 0; x < W * k; x++) {
  const i = (((y / k) | 0) * W + ((x / k) | 0)) * 4;
  out.set(img.subarray(i, i + 4), (y * W * k + x) * 4);
}
mkdirSync('records/terrain', { recursive: true });
writeFileSync('records/terrain/monsters.png', encodePNG(W * k, H * k, out));
console.log('records/terrain/monsters.png', NCOLS);
