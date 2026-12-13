// Buildings preview on real terrain: node tools/buildings-render.mjs [seed] -> records/terrain/buildings.png (3x)
// WALL=1 shows a walled yard (wall, gates, towers, wall sites, church) instead of the town;
// HALLS=1 shows the town hall at each of the 5 town levels in a row;
// RIVER=1 shows rice paddies by a river with desert past it; ARMY=1 shows the smelter, the smithy and a 3x2 barracks (tents and a yard).
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { generateMap, T, idx } from '../src/rules/mapgen.js';
import { tileToWorld } from '../src/rules/iso.js';
import { prepare } from '../src/terrain/shader.js';
import { bakeRect } from '../src/terrain/bake.js';
import { makeBuildings, makePens, campKey } from '../src/art/buildings.js';

const seed = Number(process.argv[2] ?? 4);
const map = generateMap({ seed });
for (let i = 0; i < map.tile.length; i++) map.tile[i] = T.GRASS; // a clean lawn to judge buildings on
if (process.env.RIVER) {
  // RIVER=1: a river two tiles wide with rice paddies on one bank and desert dunes past the other
  for (let y = 0; y < map.h; y++) for (let x = 13; x < map.w; x++) map.tile[idx(map, x, y)] = x < 15 ? T.WATER : x < 17 ? T.GRASS : T.DESERT;
}
if (process.env.NAVY) {
  for (let y = 0; y < map.h; y++) for (let x = 13; x < map.w; x++) map.tile[idx(map, x, y)] = T.WATER;
  for (let y = 0; y < map.h; y++) map.tile[idx(map, 12, y)] = T.SAND;
}
const ctx = prepare(map);
const b = { ...makeBuildings(), ...(process.env.CAMP ? makePens() : {}) };
const layout = [['hall1', 10, 10], ['house0', 8, 12], ['house1', 12, 8], ['house2', 13, 11], ['market', 10, 13], ['farm', 7, 9], ['storehouse', 12, 15], ['farm', 8, 8], ['site0', 13, 14], ['site1', 14, 13], ['site2', 15, 12]];
if (process.env.WALL) {
  // WALL=1: a small walled yard with a church: towers on the corners, a gate on each side, two sites
  layout.length = 0;
  const [x0, y0, r] = [10, 10, 3];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const corner = Math.abs(dx) === r && Math.abs(dy) === r;
    const dir = Math.abs(dy) === r ? 'x' : 'y';
    const gate = (dx === 0 || dy === 0);
    const site = dx === 2 && dy === r;
    layout.push([corner ? 'tower' : site ? `wallsite${dir}` : gate ? `gate${dir}` : `wall${dir}`, x0 + dx, y0 + dy]);
  }
  layout.push(['church', x0, y0], ['house0', x0 - 1, y0 + 2]);
}
if (process.env.ARMY) {
  layout.length = 0;
  layout.push(['smelter', 8, 11], ['smithy', 11, 8], ['house0', 13, 13]);
  // a barracks: the front tile is the yard, the rest tents (as the game lays them out)
  const [bx, by, bw, bh] = [9, 13, 3, 2];
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
    const x = bx + i, y = by + j;
    layout.push([i === bw - 1 && j === bh - 1 ? 'yard' : `tent${(x + y) % 2}`, x, y]);
  }
}
if (process.env.NAVY) {
  // NAVY=1: a harbor and a shipyard on a shore, each with its pier on the water tile beside it
  layout.length = 0;
  layout.push(['house0', 10, 9], ['harbor', 12, 9], ['pier', 13, 9], ['shipyard', 12, 12], ['pier', 13, 12]);
}
if (process.env.HALLS) {
  layout.length = 0;
  for (let i = 0; i < 5; i++) layout.push([`hall${i}`, 6 + i * 2, 14 - i * 2]);
}
if (process.env.TIERS) {
  // TIERS=1: houses, market, storehouse and church in rows by art tier (0 village/town, 1 city, 2 capital)
  layout.length = 0;
  const kinds = ['house0', 'house1', 'house2', 'market', 'storehouse', 'church'];
  for (let t = 0; t < 3; t++) kinds.forEach((kd, i) => layout.push([t ? `${kd}-${t}` : kd, 5 + i * 2 + t * 3, 15 - i * 2 + t * 3]));
}
if (process.env.CAMP) {
  // CAMP=1: a 4x4 barracks at each art tier: tents; a palisade with timber huts; a stone wall with stone barracks and a drill yard
  layout.length = 0;
  [[4, 15, 0], [9, 10, 1], [14, 5, 2]].forEach(([bx, by, t]) => {
    const n = 4, style = ['', 'palisade', 'stone'][t];
    if (t) layout.push([campKey(n, n, style, 'back'), bx + n / 2 - 0.5, by + n / 2 - 0.5, -1e3]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = bx + i, y = by + j;
      if (!t) { layout.push([i === n - 1 && j === n - 1 ? 'yard' : `tent${(x + y) % 2}`, x, y]); continue; }
      // as PlayScene.barracksSprites: barracks along the back and side walls, the parade ground open, the drill yard in the middle
      const mid = i === Math.floor(n / 2) && j === Math.floor(n / 2);
      if (mid) layout.push([t === 2 ? 'drill' : 'yard', x, y]);
      else if ((j === 0 || i === 0 || i === n - 1) && j < n - 1) layout.push([`${t === 1 ? 'hut' : 'keep'}${(x + y) % 2}`, x, y]);
      else if (t === 2 && i === n - 1 && j === n - 1) layout.push(['yard', x, y]);
    }
    if (t) layout.push([campKey(n, n, style, 'front'), bx + n / 2 - 0.5, by + n / 2 - 0.5, 1e3]);
  });
}
if (process.env.RIVER) {
  layout.length = 0;
  layout.push(['paddy', 12, 8], ['paddy', 12, 10], ['paddy', 11, 9], ['farm', 9, 9], ['house0', 10, 11], ['paddy', 15, 12]);
}
const rect = process.env.CROP ? JSON.parse(process.env.CROP) : { x: -150, y: 110, w: 300, h: 190 };
const rgba = bakeRect(ctx, rect);
// draw back-to-front by tile depth (ties: left to right)
layout.sort((a, c) => (a[3] ?? a[1] + a[2]) - (c[3] ?? c[1] + c[2]) || a[1] - c[1]);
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
