// Whole-world overview: node tools/world-render.mjs [seed] [size] [cities]
// Writes records/terrain/world-<seed>.png, one pixel per 2x2 tiles (top-down, not iso): sea, rivers, sand, grass,
// forest, stone, desert, ore, and the town sites createWorld picks (white squares).
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { generateMap, T } from '../src/rules/mapgen.js';

const seed = Number(process.argv[2] ?? 1);
const size = Number(process.argv[3] ?? 2000);
const cities = Number(process.argv[4] ?? 0);
const t0 = performance.now();
let map, halls = [];
if (cities) {
  const { createWorld } = await import('../src/rules/city.js');
  const world = createWorld({ seed, w: size, h: size, cities });
  map = world.map;
  halls = world.cities.map((c) => c.hall);
} else map = generateMap({ w: size, h: size, seed });
console.log('generated in', Math.round(performance.now() - t0), 'ms');
const K = size > 1000 ? 2 : 1;
const W = Math.ceil(map.w / K), H = Math.ceil(map.h / K);
const COL = { [T.WATER]: [22, 44, 66], [T.SAND]: [170, 150, 100], [T.GRASS]: [70, 110, 50], [T.FOREST]: [34, 70, 36], [T.STONE]: [110, 108, 104], [T.DESERT]: [205, 170, 100] };
const out = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * K * map.w + x * K;
  let c = COL[map.tile[i]];
  if (map.river[i]) c = [60, 120, 170];
  if (map.ore[i]) c = [[0], [150, 90, 70], [200, 200, 210], [230, 190, 60]][map.ore[i]];
  const j = (y * W + x) * 4;
  out[j] = c[0]; out[j + 1] = c[1]; out[j + 2] = c[2]; out[j + 3] = 255;
}
for (const hall of halls) {
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = Math.floor(hall.x / K) + dx, y = Math.floor(hall.y / K) + dy;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    out.set([255, 255, 255, 255], (y * W + x) * 4);
  }
}
mkdirSync('records/terrain', { recursive: true });
writeFileSync(`records/terrain/world-${seed}.png`, encodePNG(W, H, out));
console.log(`records/terrain/world-${seed}.png`, W, 'x', H);
