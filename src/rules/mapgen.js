// World map from a seed: plain data, no Phaser. Terrain noise comes from pixelfx core (fbm).
import { fbm } from 'pixelfx';
import { Rng } from './rng.js';

export const T = { WATER: 0, SAND: 1, GRASS: 2, FOREST: 3, STONE: 4 };
export const TILE_NAMES = ['water', 'sand', 'grass', 'forest', 'stone'];

/** Amount of resource a tile holds when generated. */
export const NODE_AMOUNT = { forest: 30, stone: 60, berries: 15 };

function percentile(values, p) {
  const s = Float32Array.from(values).sort();
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

export function generateMap({ w = 48, h = 48, seed = 1 } = {}) {
  const n = w * h;
  const height = new Float32Array(n);
  const moist = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // island mask: edges sink so the map is ringed by water
      const dx = (x / (w - 1)) * 2 - 1;
      const dy = (y / (h - 1)) * 2 - 1;
      const edge = Math.max(Math.abs(dx), Math.abs(dy));
      const i = y * w + x;
      height[i] = fbm(x / 11.3, y / 11.3, seed * 31 + 1, 4) - Math.pow(edge, 3) * 0.6;
      moist[i] = fbm(x / 7.7 + 100, y / 7.7 - 50, seed * 31 + 2, 3);
    }
  }
  // thresholds from percentiles, so every seed gets similar proportions whatever the noise range
  const sea = percentile(height, 0.3);
  const beach = percentile(height, 0.36);
  const hill = percentile(height, 0.9);
  const wet = percentile(moist, 0.55);

  const tile = new Uint8Array(n);
  const amount = new Uint16Array(n);
  const berries = new Uint16Array(n); // food bushes on grass
  const rng = new Rng(seed * 31 + 3);
  for (let i = 0; i < n; i++) {
    const hgt = height[i];
    let t;
    if (hgt < sea) t = T.WATER;
    else if (hgt < beach) t = T.SAND;
    else if (hgt > hill) t = T.STONE;
    else t = moist[i] > wet ? T.FOREST : T.GRASS;
    tile[i] = t;
    if (t === T.FOREST) amount[i] = NODE_AMOUNT.forest;
    if (t === T.STONE) amount[i] = NODE_AMOUNT.stone;
    if (t === T.GRASS && rng.chance(0.06)) berries[i] = NODE_AMOUNT.berries;
  }
  return { w, h, seed, tile, amount, berries };
}

export const idx = (map, x, y) => y * map.w + x;
export const inBounds = (map, x, y) => x >= 0 && y >= 0 && x < map.w && y < map.h;
