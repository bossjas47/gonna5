// Villager sheets preview on real terrain: node tools/villagers-render.mjs -> records/terrain/villagers.png
// KINGS=1 shows the race kings; VARIANTS='0,3' picks the outfit variants (3 = leader), JOBS='idle,child' the jobs, ELDER=1 the elders' sheets; ZOOM (default 4).
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { generateMap, T } from '../src/rules/mapgen.js';
import { prepare } from '../src/terrain/shader.js';
import { bakeRect } from '../src/terrain/bake.js';
import { makeVillagers, makeKings, kingSheetKey, KING_RACES, sheetKey, JOB_KEYS, CHILD, FW, FH, NCOLS } from '../src/art/villagers.js';

const map = generateMap({ seed: 4 });
for (let i = 0; i < map.tile.length; i++) map.tile[i] = T.GRASS;
const ctx = prepare(map);
const kings = process.env.KINGS === '1'; // KINGS=1: the 7 race kings instead
const sheets = kings ? makeKings() : makeVillagers();
const variants = (process.env.VARIANTS ?? '0,1,2,3').split(',').map(Number);
const gap = 4;
const jobs = (process.env.JOBS ?? [...JOB_KEYS, CHILD].join(',')).split(',');
const elder = process.env.ELDER === '1';
const rows = kings ? KING_RACES.map((r) => [r, 0]) : variants.flatMap((variant) => jobs.filter((job) => sheets[sheetKey(job, variant, elder)]).map((job) => [job, variant]));
const rect = { x: -100, y: 150, w: FW * NCOLS + gap * 2, h: (FH * 2 + gap) * rows.length + gap };
const rgba = bakeRect(ctx, rect);
let row = 0;
for (const [job, variant] of rows) {
  const s = kings ? sheets[kingSheetKey(job)] : sheets[sheetKey(job, variant, elder)];
  const ox = gap, oy = gap + row++ * (FH * 2 + gap);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const i = (y * s.w + x) * 4; const a = s.rgba[i + 3] / 255; if (!a) continue;
    const j = ((oy + y) * rect.w + ox + x) * 4;
    for (let c = 0; c < 3; c++) rgba[j + c] = rgba[j + c] * (1 - a) + s.rgba[i + c] * a;
  }
}
const k = Number(process.env.ZOOM ?? 4); const out = new Uint8ClampedArray(rect.w * k * rect.h * k * 4);
for (let y = 0; y < rect.h * k; y++) for (let x = 0; x < rect.w * k; x++) {
  const i = (((y / k) | 0) * rect.w + ((x / k) | 0)) * 4, j = (y * rect.w * k + x) * 4;
  out[j] = rgba[i]; out[j + 1] = rgba[i + 1]; out[j + 2] = rgba[i + 2]; out[j + 3] = 255;
}
mkdirSync('records/terrain', { recursive: true });
writeFileSync('records/terrain/villagers.png', encodePNG(rect.w * k, rect.h * k, out));
console.log('records/terrain/villagers.png', rect.w * k, 'x', rect.h * k);
