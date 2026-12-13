// Terrain look-loop preview: node tools/terrain-render.mjs [seed] [zoom]
// Writes records/terrain/map-<seed>.png (whole map) and crop-<seed>.png (a close-up at 4x).
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { generateMap } from '../src/rules/mapgen.js';
import { prepare } from '../src/terrain/shader.js';
import { bakeRect, tileBounds } from '../src/terrain/bake.js';

const seed = Number(process.argv[2] ?? 4);
const zoom = Number(process.argv[3] ?? 1);
const map = generateMap({ seed });
const ctx = prepare(map);
if (process.env.LOOK) ctx.look = JSON.parse(process.env.LOOK); // a season: LOOK='{"season":3,"snow":0.6}'
const tag = process.env.LOOK ? `-s${ctx.look.season}-${ctx.look.snow}` : '';
const rect = tileBounds(0, 0, map.w, map.h);
const t0 = performance.now();
const rgba = bakeRect(ctx, rect);
const ms = Math.round(performance.now() - t0);

const up = (src, w, h, k) => {
  const out = new Uint8ClampedArray(w * k * h * k * 4);
  for (let y = 0; y < h * k; y++)
    for (let x = 0; x < w * k; x++) {
      const i = ((y / k | 0) * w + (x / k | 0)) * 4;
      const j = (y * w * k + x) * 4;
      out[j] = src[i]; out[j + 1] = src[i + 1]; out[j + 2] = src[i + 2]; out[j + 3] = src[i + 3] || 255;
    }
  return out;
};
const bg = (src) => { // fill transparent with the background so the PNG matches the game
  const o = new Uint8ClampedArray(src);
  for (let i = 0; i < o.length; i += 4) if (!o[i + 3]) (o[i] = 7), (o[i + 1] = 13), (o[i + 2] = 16), (o[i + 3] = 255);
  return o;
};

mkdirSync('records/terrain', { recursive: true });
writeFileSync(`records/terrain/map-${seed}${tag}.png`, encodePNG(rect.w * zoom, rect.h * zoom, up(bg(rgba), rect.w, rect.h, zoom)));
// close-up: a 240x135 window around the map centre at 4x
const cw = 240, ch = 135, cx = Math.floor(rect.w / 2 - cw / 2 + (Number(process.argv[4] ?? 0))), cy = Math.floor(rect.h / 2 - ch / 2 + (Number(process.argv[5] ?? 0)));
const crop = new Uint8ClampedArray(cw * ch * 4);
const src = bg(rgba);
for (let y = 0; y < ch; y++) crop.set(src.subarray(((cy + y) * rect.w + cx) * 4, ((cy + y) * rect.w + cx + cw) * 4), y * cw * 4);
writeFileSync(`records/terrain/crop-${seed}${tag}.png`, encodePNG(cw * 4, ch * 4, up(crop, cw, ch, 4)));
console.log(`seed ${seed}: ${rect.w}x${rect.h}px baked in ${ms} ms -> records/terrain/`);
