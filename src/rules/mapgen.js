// World map from a seed: plain data, no Phaser. Terrain noise comes from pixelfx core (fbm).
import { dist } from './iso.js';
import { fbm } from 'pixelfx';
import { Rng } from './rng.js';

export const T = { WATER: 0, SAND: 1, GRASS: 2, FOREST: 3, STONE: 4, DESERT: 5 };
export const TILE_NAMES = ['water', 'sand', 'grass', 'forest', 'stone', 'desert'];

/**
 * Big maps (a side of BIG or more) are continents with deserts and rivers; smaller ones (tests, quick games) stay
 * the single island they always were. Numbers for the big generator; the feature note world-map owns them.
 */
export const WORLD = {
  big: 256, // side from which a map is a continent map
  sea: 0.42, // share of the map under water before rivers
  beach: 0.035, // share of sand above the sea line
  hill: 0.99, // height percentile of land that is a peak
  ridges: 0.09, // share of land in mountain ranges (ridged noise)
  desert: 0.1, // share of the whole map that is desert
  oasis: 2, // tiles beside a river in the desert that stay green
  rivers: 330000, // one river per this many tiles (12 on 2000 x 2000)
  riverMinLen: 16, // coarse cells (8 tiles each) from the source to the sea, at least
  riverWidth: [2, 4], // tiles at the source, at the mouth
  riverGap: 140, // tiles between two sources
  paddyReach: 3, // a rice paddy stands within this many tiles of a river (city.js)
};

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
  if (Math.max(w, h) >= WORLD.big) return generateWorld({ w, h, seed });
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
      height[i] = fbm(x / 11.3, y / 11.3, seed * 31 + 1, 4) - edge * edge * edge * 0.6;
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
  return { w, h, seed, tile, amount, berries, ore, river: new Uint8Array(n) };
}

export const idx = (map, x, y) => y * map.w + x;
export const inBounds = (map, x, y) => x >= 0 && y >= 0 && x < map.w && y < map.h;

// ---------------------------------------------------------------- continent maps

/** Integer hash of (x, y, seed) in [0, 1): the lattice of the value noise below. */
function h3(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise in [-1, 1], fast enough for millions of tiles (pixelfx fbm is used on small maps). */
export function vnoise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = h3(ix, iy, s), b = h3(ix + 1, iy, s), c = h3(ix, iy + 1, s), d = h3(ix + 1, iy + 1, s);
  return (a + (b - a) * ux + (c - a + (a - b + d - c) * ux) * uy) * 2 - 1;
}

export function vfbm(x, y, s, oct) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += vnoise(x, y, s + o * 101) * amp;
    norm += amp;
    x *= 2.03;
    y *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

/** A smooth field sampled every `step` tiles and read back bilinearly (big features need no per-tile noise). */
function coarseField(w, h, step, f) {
  const cw = Math.ceil(w / step) + 2, ch = Math.ceil(h / step) + 2;
  const v = new Float32Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) v[cy * cw + cx] = f(cx * step, cy * step);
  return (x, y) => {
    const gx = x / step, gy = y / step;
    const ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy;
    const i = iy * cw + ix;
    const a = v[i], b = v[i + 1], c = v[i + cw], d = v[i + cw + 1];
    return a + (b - a) * fx + (c - a + (a - b + d - c) * fx) * fy;
  };
}

/** p-th value of a sample of `values` (every `every`-th entry passing keep). */
function samplePct(values, p, every = 7, keep = null) {
  const out = [];
  for (let i = 0; i < values.length; i += every) if (!keep || keep(i)) out.push(values[i]);
  if (!out.length) return 0;
  const s = Float32Array.from(out).sort();
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

/**
 * Continents ringed by ocean, mountains, a desert belt (WORLD.desert of the map), and rivers from the hills to the
 * sea that ships can sail. Same seed, same map.
 */
export function generateWorld({ w, h, seed }) {
  const n = w * h;
  const S = seed * 131 + 7;
  const side = Math.max(w, h);
  const big = side / 4.5; // continent features
  const cont = coarseField(w, h, 4, (x, y) => vfbm(x / big, y / big, S + 1, 6));
  const moistF = coarseField(w, h, 4, (x, y) => vfbm(x / 48 + 100, y / 48 - 50, S + 2, 4));
  // mountain ranges: ridged noise, kept to a few belts by a slow mask so the ranges come out thick
  const ridgeF = coarseField(w, h, 2, (x, y) => {
    const r = 1 - Math.abs(vfbm(x / 140 + 11, y / 140 - 7, S + 7, 4));
    const belt = vfbm(x / (side / 3) - 40, y / (side / 3) + 25, S + 9, 2);
    return r * r + belt * 0.9;
  });
  const aridF = coarseField(w, h, 8, (x, y) => vfbm(x / (side / 7) - 30, y / (side / 7) + 70, S + 3, 3));
  const height = new Float32Array(n);
  const moist = new Float32Array(n);
  const arid = new Float32Array(n);
  const ridge = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const dy = (y / (h - 1)) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const dx = (x / (w - 1)) * 2 - 1;
      const edge = Math.max(Math.abs(dx), Math.abs(dy));
      const i = y * w + x;
      height[i] = cont(x, y) + vfbm(x / 11.3, y / 11.3, S + 4, 2) * 0.12 - (edge * edge * edge) * (edge * edge * edge) * 0.9;
      moist[i] = moistF(x, y) + vnoise(x / 5.1, y / 5.1, S + 5) * 0.15;
      arid[i] = aridF(x, y) + vnoise(x / 9.7, y / 9.7, S + 6) * 0.04;
      ridge[i] = ridgeF(x, y) + vnoise(x / 4.3, y / 4.3, S + 8) * 0.05;
    }
  }
  const sea = samplePct(height, WORLD.sea);
  const beach = samplePct(height, WORLD.sea + WORLD.beach);
  const hill = samplePct(height, WORLD.hill, 7, (i) => height[i] >= beach);
  const inland = beach + (hill - beach) * 0.12; // ranges keep off the shore
  const crest = samplePct(ridge, 1 - WORLD.ridges, 7, (i) => height[i] >= inland);
  const mount = (i) => height[i] > hill || (height[i] >= inland && ridge[i] > crest);
  const wet = samplePct(moist, 0.55, 7, (i) => height[i] >= beach && !mount(i));
  const lowland = (i) => height[i] >= beach && !mount(i);
  let lowCount = 0;
  for (let i = 0; i < n; i += 7) if (lowland(i)) lowCount++;
  const lowShare = (lowCount * 7) / n;
  const dry = samplePct(arid, Math.max(0, 1 - WORLD.desert / Math.max(lowShare, 1e-6)), 7, lowland);

  const tile = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const hgt = height[i];
    if (hgt < sea) tile[i] = T.WATER;
    else if (hgt < beach) tile[i] = T.SAND;
    else if (mount(i)) tile[i] = T.STONE;
    else if (arid[i] > dry) tile[i] = T.DESERT;
    else tile[i] = moist[i] > wet ? T.FOREST : T.GRASS;
  }
  const river = carveRivers(w, h, seed, tile, S);
  // the desert turns green along its rivers: an oasis strip where farms and paddies can go
  if (WORLD.oasis > 0) {
    const r = WORLD.oasis;
    for (let i = 0; i < n; i++) {
      if (!river[i]) continue;
      const x = i % w, y = (i / w) | 0;
      for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
        const nx = x + ox, ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (tile[j] === T.DESERT) tile[j] = T.GRASS;
      }
    }
  }
  const amount = new Uint16Array(n);
  const berries = new Uint16Array(n);
  const rng = new Rng(seed * 31 + 3);
  for (let i = 0; i < n; i++) {
    const t = tile[i];
    if (t === T.FOREST) amount[i] = NODE_AMOUNT.forest;
    else if (t === T.STONE) amount[i] = NODE_AMOUNT.stone;
    else if (t === T.GRASS && rng.chance(0.06)) berries[i] = NODE_AMOUNT.berries;
  }
  const ore = new Uint8Array(n);
  for (let k = 1; k < ORE_KINDS.length; k++) {
    const o = ORE_KINDS[k];
    const field = new Float32Array(n);
    for (let i = 0; i < n; i++) if (tile[i] === T.STONE) field[i] = vfbm((i % w) / o.scale + k * 37, ((i / w) | 0) / o.scale - k * 19, S + 10 + k, 2);
    const cut = samplePct(field, 1 - o.share, 3, (i) => tile[i] === T.STONE);
    for (let i = 0; i < n; i++) {
      if (tile[i] === T.STONE && field[i] >= cut) {
        ore[i] = k;
        amount[i] = o.amount;
      }
    }
  }
  return { w, h, seed, tile, amount, berries, ore, river };
}

/**
 * Rivers on a coarse grid of 8-tile cells: each runs down the distance-to-ocean field (so it always reaches the sea),
 * wandering with noise, then is smoothed and drawn at tile scale, widening from the source to the mouth.
 * A river that meets an older one joins it. Returns map.river (1 = river water).
 */
function carveRivers(w, h, seed, tile, S) {
  const n = w * h;
  const river = new Uint8Array(n);
  const count = Math.round(n / WORLD.rivers);
  if (!count) return river;
  const C = 8;
  const cw = Math.ceil(w / C), ch = Math.ceil(h / C);
  const cn = cw * ch;
  const cellTile = (cx, cy) => tile[Math.min(h - 1, cy * C + 4) * w + Math.min(w - 1, cx * C + 4)];
  // ocean cells: water cells joined to the map edge
  const ocean = new Uint8Array(cn);
  const q = [];
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    if ((cx === 0 || cy === 0 || cx === cw - 1 || cy === ch - 1) && cellTile(cx, cy) === T.WATER) {
      ocean[cy * cw + cx] = 1;
      q.push(cy * cw + cx);
    }
  }
  for (let k = 0; k < q.length; k++) {
    const c = q[k], cx = c % cw, cy = (c / cw) | 0;
    for (const [dx, dy] of D8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
      const j = ny * cw + nx;
      if (ocean[j] || cellTile(nx, ny) !== T.WATER) continue;
      ocean[j] = 1;
      q.push(j);
    }
  }
  // cost to the ocean (Dijkstra): each cell costs 1 plus a noisy "hardness", so the cheapest way down winds through
  // soft valleys and mountains are crossed only where they must be. No local minima: every land cell has a lower
  // neighbour, so a river always reaches the sea.
  const hard = new Float32Array(cn);
  for (let c = 0; c < cn; c++) {
    const cx = c % cw, cy = (c / cw) | 0;
    hard[c] = 1 + 4 * (vfbm(cx / 6.5, cy / 6.5, S + 20, 3) * 0.5 + 0.5) + (cellTile(cx, cy) === T.STONE ? 6 : 0);
  }
  const cdist = new Float32Array(cn).fill(Infinity);
  const steps = new Int32Array(cn);
  const heap = [];
  const hpush = (d, c) => {
    heap.push([d, c]);
    for (let k = heap.length - 1; k > 0; ) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const hpop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ; ) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  for (let c = 0; c < cn; c++) if (ocean[c]) (cdist[c] = 0), hpush(0, c);
  while (heap.length) {
    const [d, c] = hpop();
    if (d > cdist[c]) continue;
    const cx = c % cw, cy = (c / cw) | 0;
    for (const [dx, dy] of D8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
      const j = ny * cw + nx;
      const nd = d + hard[j] * (dx && dy ? 1.41 : 1);
      if (nd < cdist[j]) {
        cdist[j] = nd;
        steps[j] = steps[c] + 1;
        hpush(nd, j);
      }
    }
  }
  const rng = new Rng(seed * 97 + 11);
  const sources = [];
  for (let tries = 0; tries < 4000 && sources.length < count; tries++) {
    const x = rng.int(8, w - 9), y = rng.int(8, h - 9);
    const i = y * w + x;
    if (tile[i] === T.WATER) continue;
    const c = ((y / C) | 0) * cw + ((x / C) | 0);
    if (steps[c] < WORLD.riverMinLen) continue;
    if (sources.some((s) => dist(s.x - x, s.y - y) < WORLD.riverGap)) continue;
    sources.push({ x, y, c });
  }
  for (const [r, src] of sources.entries()) {
    // walk down the field: each step to a neighbour nearer the sea, the choice nudged by noise so it meanders
    const pts = [[src.x, src.y]];
    let c = src.c;
    for (let guard = 0; guard < cn && !ocean[c]; guard++) {
      const cx = c % cw, cy = (c / cw) | 0;
      let best = -1;
      for (const [dx, dy] of D8) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const j = ny * cw + nx;
        if (best < 0 || cdist[j] < cdist[best]) best = j;
      }
      if (best < 0 || cdist[best] >= cdist[c]) break;
      c = best;
      pts.push([(c % cw) * C + 4 + (rng.next() - 0.5) * 6, ((c / cw) | 0) * C + 4 + (rng.next() - 0.5) * 6]);
    }
    // Chaikin smoothing: coarse zigzags become bends
    let line = pts;
    for (let k = 0; k < 3; k++) {
      const out = [line[0]];
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, ay] = line[i], [bx, by] = line[i + 1];
        out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
      }
      out.push(line[line.length - 1]);
      line = out;
    }
    // draw it, in small steps, with a disc that widens downstream; stop where it meets an older river
    const [w0, w1] = WORLD.riverWidth;
    let len = 0;
    for (let i = 0; i + 1 < line.length; i++) len += dist(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    let at = 0, joined = false;
    for (let i = 0; i + 1 < line.length && !joined; i++) {
      const [ax, ay] = line[i], [bx, by] = line[i + 1];
      const seg = dist(bx - ax, by - ay);
      for (let s = 0; s < seg; s += 0.5) {
        const x = ax + ((bx - ax) * s) / seg, y = ay + ((by - ay) * s) / seg;
        const wd = w0 + (w1 - w0) * Math.min(1, (at + s) / len);
        const rad = wd / 2;
        const cxr = Math.round(x), cyr = Math.round(y);
        if (at + s > 30 && cxr >= 0 && cyr >= 0 && cxr < w && cyr < h && river[cyr * w + cxr] && river[cyr * w + cxr] !== r + 1) {
          joined = true;
          break;
        }
        const R = Math.ceil(rad);
        for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) {
          const tx = Math.floor(x + ox + 0.5), ty = Math.floor(y + oy + 0.5);
          if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
          if (dist(tx + 0.5 - x - 0.5, ty + 0.5 - y - 0.5) > rad) continue;
          const j = ty * w + tx;
          if (tile[j] === T.WATER && !river[j]) continue; // already the sea
          tile[j] = T.WATER;
          river[j] = r + 1;
        }
      }
      at += seg;
    }
  }
  for (let i = 0; i < n; i++) if (river[i]) river[i] = 1;
  return river;
}
