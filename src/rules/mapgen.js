// World map from a seed: plain data, no Phaser. Terrain noise comes from pixelfx core (fbm).
import { fbm } from 'pixelfx';
import { Rng } from './rng.js';

export const T = { WATER: 0, SAND: 1, GRASS: 2, FOREST: 3, STONE: 4 };
export const TILE_NAMES = ['water', 'sand', 'grass', 'forest', 'stone'];

/** Amount of resource a tile holds when generated. */
export const NODE_AMOUNT = { forest: 30, stone: 60, berries: 15 };

/**
 * Ore veins run through the mountains (stone tiles): 0 none, 1 iron, 2 silver, 3 gold. Each kind is its own noise
 * field; a stone tile is a vein where its field is in the top SHARE of stone tiles (gold wins over silver over iron).
 * AMOUNT replaces the rock's stone amount. New kinds (fantasy ores later) add a row here and a prop in props.js.
 */
export const ORE = { NONE: 0, IRON: 1, SILVER: 2, GOLD: 3 };
export const ORE_KINDS = [
  null,
  { key: 'iron', name: 'แร่เหล็ก', res: 'ore', share: 0.22, scale: 3.1, amount: 40 },
  { key: 'silver', name: 'แร่เงิน', res: 'silverOre', share: 0.08, scale: 2.3, amount: 30 },
  { key: 'gold', name: 'แร่ทอง', res: 'goldOre', share: 0.03, scale: 1.9, amount: 40 },
];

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
  const ore = new Uint8Array(n);
  const stones = [];
  for (let i = 0; i < n; i++) if (tile[i] === T.STONE) stones.push(i);
  for (let k = 1; k < ORE_KINDS.length; k++) {
    if (!stones.length) break;
    const o = ORE_KINDS[k];
    const field = (i) => fbm((i % w) / o.scale + k * 37, Math.floor(i / w) / o.scale - k * 19, seed * 31 + 10 + k, 2);
    const v = stones.map(field);
    const cut = percentile(v, 1 - o.share);
    stones.forEach((i, j) => {
      if (v[j] >= cut) {
        ore[i] = k;
        amount[i] = o.amount;
      }
    });
  }
  return { w, h, seed, tile, amount, berries, ore };
}

export const idx = (map, x, y) => y * map.w + x;
export const inBounds = (map, x, y) => x >= 0 && y >= 0 && x < map.w && y < map.h;
