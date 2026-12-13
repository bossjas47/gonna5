// Animal sheets preview: node tools/animals-render.mjs -> records/terrain/animals.png
// One row per kind (adult, then young), every column, on a dark grass swatch. ZOOM=6 by default.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { makeAnimals, ANIMAL_KINDS, animalKey, AW, AH, ANCOLS } from '../src/art/animals.js';

const sheets = makeAnimals();
const rows = ANIMAL_KINDS.flatMap((k) => [animalKey(k), animalKey(k, true)]);
const pad = 2;
const W = ANCOLS * (AW + pad) + pad, H = rows.length * (AH + pad) + pad;
const img = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) { img[i * 4] = 0x1f; img[i * 4 + 1] = 0x2a; img[i * 4 + 2] = 0x1c; img[i * 4 + 3] = 255; }
rows.forEach((key, r) => {
  const s = sheets[key];
  for (let col = 0; col < ANCOLS; col++) {
    for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
      const i = (y * s.w + col * AW + x) * 4, a = s.rgba[i + 3] / 255;
      if (!a) continue;
      const j = ((pad + r * (AH + pad) + y) * W + pad + col * (AW + pad) + x) * 4;
      for (let c = 0; c < 3; c++) img[j + c] = img[j + c] * (1 - a) + s.rgba[i + c] * a;
    }
  }
});
const k = Number(process.env.ZOOM ?? 6);
const out = new Uint8ClampedArray(W * k * H * k * 4);
for (let y = 0; y < H * k; y++) for (let x = 0; x < W * k; x++) {
  const i = (((y / k) | 0) * W + ((x / k) | 0)) * 4, j = (y * W * k + x) * 4;
  out.set(img.subarray(i, i + 4), j);
}
mkdirSync('records/terrain', { recursive: true });
writeFileSync('records/terrain/animals.png', encodePNG(W * k, H * k, out));
console.log('records/terrain/animals.png');

// Pens on a grass lawn with animals inside: records/terrain/pens.png (PEN_ZOOM, default 3)
{
  const { generateMap, T } = await import('../src/rules/mapgen.js');
  const { tileToWorld } = await import('../src/rules/iso.js');
  const { prepare } = await import('../src/terrain/shader.js');
  const { bakeRect } = await import('../src/terrain/bake.js');
  const { makePens, penKey } = await import('../src/art/buildings.js');
  const { animalFrame, AFOOT } = await import('../src/art/animals.js');
  const map = generateMap({ seed: 4 });
  for (let i = 0; i < map.tile.length; i++) map.tile[i] = T.GRASS;
  const ctx = prepare(map);
  const pens = makePens();
  const rect = process.env.PCROP ? JSON.parse(process.env.PCROP) : { x: -40, y: 70, w: 210, h: 150 };
  const rgba = bakeRect(ctx, rect);
  const blit = (s, wx, wy, ox, oy, sw = s.w, sh = s.h, sx = 0, flip = false) => {
    const bx = Math.round(wx - ox - rect.x), by = Math.round(wy - oy - rect.y);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const xx = flip ? sw - 1 - x : x;
      const i = (y * s.w + sx + xx) * 4, a = s.rgba[i + 3] / 255; if (!a) continue;
      const X = bx + x, Y = by + y; if (X < 0 || Y < 0 || X >= rect.w || Y >= rect.h) continue;
      const j = (Y * rect.w + X) * 4;
      for (let c = 0; c < 3; c++) rgba[j + c] = rgba[j + c] * (1 - a) + s.rgba[i + c] * a;
    }
  };
  const scene = [[2, 2, false, 6, 8, ['cow', 'cow', 'cow']], [3, 2, false, 10, 6, ['sheep', 'sheep', 'sheep', 'sheep', 'sheep']], [4, 3, false, 9, 11, ['horse', 'horse', 'pig', 'pig']], [2, 2, true, 14, 7, []]];
  for (const [tw, th, site, x0, y0, kinds] of scene) {
    const c = tileToWorld(x0 + tw / 2, y0 + th / 2);
    const back = pens[penKey(tw, th, site, 'back')], front = pens[penKey(tw, th, site, 'front')];
    blit(back, c.x, c.y, back.ox, back.oy);
    kinds.forEach((k, i) => {
      const f = { w: AW, h: AH, rgba: animalFrame(k, i === kinds.length - 1, i % 2 ? 0 : 5) };
      const p = tileToWorld(x0 + 0.5 + (i % tw) * 0.9 + 0.2, y0 + 0.6 + Math.floor(i / tw) * 0.9);
      blit(f, p.x, p.y, AFOOT[0], AFOOT[1], AW, AH, 0, i % 2 === 1);
    });
    blit(front, c.x, c.y, front.ox, front.oy);
  }
  const k = Number(process.env.PEN_ZOOM ?? 3);
  const out = new Uint8ClampedArray(rect.w * k * rect.h * k * 4);
  for (let y = 0; y < rect.h * k; y++) for (let x = 0; x < rect.w * k; x++) {
    const i = (((y / k) | 0) * rect.w + ((x / k) | 0)) * 4, j = (y * rect.w * k + x) * 4;
    out[j] = rgba[i]; out[j + 1] = rgba[i + 1]; out[j + 2] = rgba[i + 2]; out[j + 3] = 255;
  }
  writeFileSync('records/terrain/pens.png', encodePNG(rect.w * k, rect.h * k, out));
  console.log('records/terrain/pens.png');
}
