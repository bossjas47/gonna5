// Day and night preview: the building lawn at several hours, graded like the game (sky matrix, window glow,
// halos, torch posts and flames). node tools/daynight-render.mjs -> records/terrain/daynight.png
// HOURS='6,9,13,18.5,21,0' ZOOM (default 2) CROP as in buildings-render.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { generateMap, T } from '../src/rules/mapgen.js';
import { tileToWorld } from '../src/rules/iso.js';
import { prepare } from '../src/terrain/shader.js';
import { bakeRect } from '../src/terrain/bake.js';
import { makeBuildings } from '../src/art/buildings.js';
import { torchPost, flameSheet, halo, skyAt, skyMatrix, FLAME_W, FLAME_H } from '../src/art/lights.js';
import { torchSpots } from '../src/art/torches.js';

const map = generateMap({ seed: 4 });
for (let i = 0; i < map.tile.length; i++) map.tile[i] = T.GRASS;
const ctx = prepare(map);
const b = makeBuildings();
const layout = [['hall', 10, 10], ['house0', 8, 12], ['house1', 12, 8], ['house2', 13, 11], ['market', 10, 13], ['farm', 7, 9]];
const rect = process.env.CROP ? JSON.parse(process.env.CROP) : { x: -110, y: 120, w: 220, h: 150 };
const hours = (process.env.HOURS ?? '6,9,13,18.5,21,0').split(',').map(Number);
const post = torchPost(), flame = flameSheet(), glow = halo(64);

function blit(dst, s, sw, sh, sx0, sy0, w, h, X0, Y0, mode = 'over', k = 1) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((sy0 + y) * sw + sx0 + x) * 4; const a = (s[i + 3] / 255) * k; if (!a) continue;
    const X = X0 + x, Y = Y0 + y; if (X < 0 || Y < 0 || X >= rect.w || Y >= rect.h) continue;
    const j = (Y * rect.w + X) * 4;
    for (let c = 0; c < 3; c++) dst[j + c] = mode === 'add' ? Math.min(255, dst[j + c] + s[i + c] * a) : dst[j + c] * (1 - a) + s[i + c] * a;
  }
}

const base = bakeRect(ctx, rect);
const items = [];
for (const [key, tx, ty] of layout) {
  items.push({ depth: tx + ty + 1, draw: (d) => { const s = b[key]; const p = tileToWorld(tx + 0.5, ty + 0.5); blit(d, s.rgba, s.w, s.h, 0, 0, s.w, s.h, Math.round(p.x - s.ox - rect.x), Math.round(p.y - s.oy - rect.y)); } });
  for (const [px, py] of torchSpots(key, tx, ty)) {
    const p = tileToWorld(px, py);
    items.push({ depth: px + py, draw: (d) => blit(d, post.rgba, post.w, post.h, 0, 0, post.w, post.h, Math.round(p.x - post.ox - rect.x), Math.round(p.y - post.oy - rect.y)), torch: p });
  }
}
items.sort((a, c) => a.depth - c.depth);
for (const it of items) it.draw(base);

const strips = hours.map((hour) => {
  const sky = skyAt(hour); const m = skyMatrix(sky);
  const out = new Uint8ClampedArray(base);
  for (let j = 0; j < out.length; j += 4) {
    const r = base[j], g = base[j + 1], bl = base[j + 2];
    out[j] = r * m[0] + g * m[1] + bl * m[2]; out[j + 1] = r * m[5] + g * m[6] + bl * m[7]; out[j + 2] = r * m[10] + g * m[11] + bl * m[12];
  }
  const n = sky.night;
  if (n > 0.02) {
    for (const [key, tx, ty] of layout) {
      const s = b[key]; const p = tileToWorld(tx + 0.5, ty + 0.5);
      blit(out, s.emit, s.w, s.h, 0, 0, s.w, s.h, Math.round(p.x - s.ox - rect.x), Math.round(p.y - s.oy - rect.y), 'over', n);
      for (const l of s.lights) blit(out, glow.rgba, glow.w, glow.h, 0, 0, glow.w, glow.h, Math.round(p.x + l.x - glow.w / 2 - rect.x), Math.round(p.y + l.y + 6 - glow.h / 2 - rect.y), 'add', n * 0.18);
    }
    for (const it of items) if (it.torch) {
      const p = it.torch;
      blit(out, glow.rgba, glow.w, glow.h, 0, 0, glow.w, glow.h, Math.round(p.x - glow.w / 2 - rect.x), Math.round(p.y - glow.h / 2 - rect.y), 'add', n * 0.34);
      blit(out, flame.rgba, flame.w, flame.h, 0, 0, FLAME_W, FLAME_H, Math.round(p.x - 3 - rect.x), Math.round(p.y - 12 - FLAME_H + 2 - rect.y), 'over', Math.min(1, n * 2));
    }
  }
  return out;
});

const k = Number(process.env.ZOOM ?? 2); const cols = Math.min(3, strips.length), rows = Math.ceil(strips.length / cols);
const W = rect.w * k * cols, H = rect.h * k * rows; const img = new Uint8ClampedArray(W * H * 4);
strips.forEach((s, n) => {
  const cx = (n % cols) * rect.w * k, cy = Math.floor(n / cols) * rect.h * k;
  for (let y = 0; y < rect.h * k; y++) for (let x = 0; x < rect.w * k; x++) {
    const i = (((y / k) | 0) * rect.w + ((x / k) | 0)) * 4, j = ((cy + y) * W + cx + x) * 4;
    img[j] = s[i]; img[j + 1] = s[i + 1]; img[j + 2] = s[i + 2]; img[j + 3] = 255;
  }
});
mkdirSync('records/terrain', { recursive: true });
writeFileSync('records/terrain/daynight.png', encodePNG(W, H, img));
console.log('records/terrain/daynight.png', hours.join(' '));
