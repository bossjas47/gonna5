// Buildings preview on real terrain: node tools/buildings-render.mjs [seed] -> records/terrain/buildings.png (3x)
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { generateMap, T, idx } from '../src/rules/mapgen.js';
import { tileToWorld } from '../src/rules/iso.js';
import { prepare } from '../src/terrain/shader.js';
import { bakeRect } from '../src/terrain/bake.js';
import { makeBuildings } from '../src/art/buildings.js';

const seed = Number(process.argv[2] ?? 4);
const map = generateMap({ seed });
for (let i = 0; i < map.tile.length; i++) map.tile[i] = T.GRASS; // a clean lawn to judge buildings on
const ctx = prepare(map);
const b = makeBuildings();
const layout = [['hall', 10, 10], ['house0', 8, 12], ['house1', 12, 8], ['house2', 13, 11], ['market', 10, 13], ['farm', 7, 9], ['storehouse', 12, 15], ['farm', 8, 8], ['site0', 13, 14], ['site1', 14, 13], ['site2', 15, 12]];
const rect = process.env.CROP ? JSON.parse(process.env.CROP) : { x: -150, y: 110, w: 300, h: 190 };
const rgba = bakeRect(ctx, rect);
// draw back-to-front by tile depth
layout.sort((a, c) => a[1] + a[2] - (c[1] + c[2]));
for (const [key, tx, ty] of layout) {
  const s = b[key];
  const p = tileToWorld(tx + 0.5, ty + 0.5);
  const ox = Math.round(p.x - s.ox - rect.x), oy = Math.round(p.y - s.oy - rect.y);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const i = (y * s.w + x) * 4; const a = s.rgba[i + 3] / 255; if (!a) continue;
    const X = ox + x, Y = oy + y; if (X < 0 || Y < 0 || X >= rect.w || Y >= rect.h) continue;
    const j = (Y * rect.w + X) * 4;
    for (let c = 0; c < 3; c++) rgba[j + c] = rgba[j + c] * (1 - a) + s.rgba[i + c] * a;
  }
}
const k = Number(process.env.ZOOM ?? 3); const out = new Uint8ClampedArray(rect.w * k * rect.h * k * 4);
for (let y = 0; y < rect.h * k; y++) for (let x = 0; x < rect.w * k; x++) {
  const i = (((y / k) | 0) * rect.w + ((x / k) | 0)) * 4, j = (y * rect.w * k + x) * 4;
  out[j] = rgba[i]; out[j + 1] = rgba[i + 1]; out[j + 2] = rgba[i + 2]; out[j + 3] = 255;
}
mkdirSync('records/terrain', { recursive: true });
writeFileSync('records/terrain/buildings.png', encodePNG(rect.w * k, rect.h * k, out));
console.log('records/terrain/buildings.png');
