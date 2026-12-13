// Terrain as a pixel shader: one color per world pixel, from the map data and pixelfx noise.
// Sampling happens in "ground space" (tile coords x 16), so the iso projection foreshortens the texture
// the way real ground recedes; dithering uses screen pixels so ramps stay crisp pixel art.
import { clamp, mix, scale } from 'pixelfx';
import { fbm, noise2, rand } from './fastnoise.js'; // pixelfx's noise, same numbers, without the rest-argument cost
import { worldToTile } from '../rules/iso.js';
import { T, idx, inBounds } from '../rules/mapgen.js';
import { R, FOG } from './palette.js';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (sx, sy) => BAYER[((sy & 3) << 2) | (sx & 3)];

/** Ordered-dither v (0..1) onto a ramp. */
export function dq(ramp, v, sx, sy) {
  const n = ramp.length;
  return ramp[clamp(Math.floor(clamp(v) * (n - 1) + bayer(sx, sy)), 0, n - 1)];
}

const CLIFF_H = 3; // px of earth face where land meets water
const SHORE = 4; // water depth steps

/** Per-map data the shader needs: distance (in tiles) from each water tile to land. */
export function prepare(map) {
  const n = map.w * map.h;
  const dist = new Uint8Array(n).fill(255);
  let frontier = [];
  // land is 0; the search starts only from coast tiles (land with water beside it), so a 2000 x 2000 map stays quick
  for (let i = 0; i < n; i++) {
    if (map.tile[i] === T.WATER) continue;
    dist[i] = 0;
    const x = i % map.w, y = (i / map.w) | 0;
    if ((x > 0 && map.tile[i - 1] === T.WATER) || (x < map.w - 1 && map.tile[i + 1] === T.WATER) ||
      (y > 0 && map.tile[i - map.w] === T.WATER) || (y < map.h - 1 && map.tile[i + map.w] === T.WATER) ||
      (x > 0 && y > 0 && map.tile[i - map.w - 1] === T.WATER) || (x < map.w - 1 && y < map.h - 1 && map.tile[i + map.w + 1] === T.WATER) ||
      (x > 0 && y < map.h - 1 && map.tile[i + map.w - 1] === T.WATER) || (x < map.w - 1 && y > 0 && map.tile[i - map.w + 1] === T.WATER)) frontier.push(i);
  }
  for (let d = 1; d <= SHORE && frontier.length; d++) {
    const next = [];
    for (const i of frontier) {
      const x = i % map.w;
      const y = (i / map.w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        if (!inBounds(map, x + dx, y + dy)) continue;
        const j = idx(map, x + dx, y + dy);
        if (dist[j] === 255) (dist[j] = d), next.push(j);
      }
    }
    frontier = next;
  }
  // tiles whose 8 neighbours are the same kind: their pixels can skip the border wobble (most of a big map)
  const same = new Uint8Array(n);
  for (let y = 1; y < map.h - 1; y++) {
    for (let x = 1; x < map.w - 1; x++) {
      const i = y * map.w + x, t = map.tile[i];
      if (map.tile[i - 1] === t && map.tile[i + 1] === t && map.tile[i - map.w] === t && map.tile[i + map.w] === t &&
        map.tile[i - map.w - 1] === t && map.tile[i - map.w + 1] === t && map.tile[i + map.w - 1] === t && map.tile[i + map.w + 1] === t) same[i] = 1;
    }
  }
  return { map, dist, same, seed: map.seed * 97 + 13 };
}

/** After tile (x, y) changes kind: recompute the "same as all neighbours" flag around it. */
export function refreshTile(ctx, x, y) {
  const { map, same } = ctx;
  for (let j = y - 1; j <= y + 1; j++) {
    for (let i = x - 1; i <= x + 1; i++) {
      if (i < 1 || j < 1 || i >= map.w - 1 || j >= map.h - 1) continue;
      const k = j * map.w + i, t = map.tile[k];
      same[k] = map.tile[k - 1] === t && map.tile[k + 1] === t && map.tile[k - map.w] === t && map.tile[k + map.w] === t &&
        map.tile[k - map.w - 1] === t && map.tile[k - map.w + 1] === t && map.tile[k + map.w - 1] === t && map.tile[k + map.w + 1] === t ? 1 : 0;
    }
  }
}

const tileAt = (map, x, y) => (inBounds(map, x, y) ? map.tile[idx(map, x, y)] : T.WATER);
const isLand = (map, x, y) => tileAt(map, x, y) !== T.WATER;

// ---------------------------------------------------------------- biomes

/**
 * The season's look (set by the scene from rules/seasons.js): { season: 0 spring .. 3 winter, snow: 0..1 cover }.
 * Summer is the base look; a chunk is baked again when this changes.
 */
export const LOOK = { season: 1, snow: 0 };
export const lookKey = (look) => `${look.season}:${look.snow}`;

function grass(gx, gy, sx, sy, s, season) {
  let v = 0.5 + fbm(gx / 14, gy / 14, s, 3) * 0.45;
  const dead = fbm(gx / 46, gy / 46, s + 5, 2);
  const mud = fbm(gx / 20, gy / 20, s + 9, 3);
  // tufts: a bright blade with a dark pixel under it
  if (rand(sx, sy, s + 7) < 0.05) v += 0.3;
  else if (rand(sx, sy - 1, s + 7) < 0.05) v -= 0.3;
  // soft, dithered edges: inside a 0.08 band the patch wins only where it beats the Bayer threshold
  const edge = (n, at) => (n - at) / 0.08 > bayer(sx + 1, sy + 2);
  if (mud > 0.36 && edge(mud, 0.36)) return dq(R.mud, 0.4 + (mud - 0.36) * 1.5 + fbm(gx / 4, gy / 4, s + 3, 2) * 0.3, sx, sy);
  const deadAt = season === 2 ? -0.05 : season === 3 ? -0.3 : season === 0 ? 0.3 : 0.16; // autumn and winter brown it
  if (dead > deadAt && edge(dead, deadAt)) return dq(R.deadGrass, v - 0.05, sx, sy);
  if (season === 0 && rand(sx, sy, s + 31) < 0.012) return R.flowers[Math.floor(rand(sx >> 3, sy >> 3, s + 33) * 4)]; // spring meadow flowers
  if (rand(sx, sy, s + 31) < 0.0025) return R.deadGrass[4]; // pale wildflower
  return dq(season === 0 ? R.grassSpring : season === 2 ? R.grassAutumn : R.grass, v, sx, sy);
}

function forest(gx, gy, sx, sy, s, season) {
  const roots = Math.abs(noise2(gx / 7, gy / 7, s + 2));
  if (roots < 0.035) return R.forest[0];
  const litter = fbm(gx / 11, gy / 11, s + 10, 2);
  if (season === 2 && litter > -0.05 && rand(sx, sy, s + 4) < 0.05 + (litter + 0.05) * 0.25) return dq(R.leaves, rand(sx, sy, s + 6) * 0.8, sx, sy); // fallen leaves
  if (litter > 0.15 && rand(sx, sy, s + 4) < 0.05 + (litter - 0.15) * 0.3) return dq(R.litter, 0.2 + rand(sx, sy, s + 6) * 0.6, sx, sy);
  const moss = fbm(gx / 18, gy / 18, s + 8, 3);
  return dq(R.forest, 0.45 + moss * 0.6, sx, sy);
}

function silt(gx, gy, sx, sy, s, wet) {
  let v = 0.55 + fbm(gx / 10, gy / 10, s, 3) * 0.35 - wet * 0.45;
  if (rand(sx, sy, s + 12) < 0.025) v += 0.35; // pebble
  else if (rand(sx, sy - 1, s + 12) < 0.025) v -= 0.35; // its shadow
  return dq(R.silt, v, sx, sy);
}

/** Desert: dune ripples bent by noise, wind-darkened troughs, a few pebbles. */
function dunes(gx, gy, sx, sy, s) {
  const warp = fbm(gx / 40, gy / 40, s + 51, 2) * 6;
  const crest = Math.sin(gx / 9 + gy / 23 + warp);
  let v = 0.5 + crest * 0.18 + fbm(gx / 16, gy / 16, s + 53, 3) * 0.3;
  if (crest > 0.93) v += 0.2; // the lit lip of a ridge
  else if (crest < -0.8) v -= 0.12;
  if (rand(sx, sy, s + 55) < 0.012) v -= 0.35; // a pebble
  return dq(R.sand, v, sx, sy);
}

function slate(gx, gy, sx, sy, s) {
  if (Math.abs(noise2(gx / 6, gy / 6, s + 1)) < 0.05) return R.slate[0]; // cracks
  const lichen = fbm(gx / 12, gy / 12, s + 3, 3);
  if (lichen > 0.38) return dq(R.lichen, 0.5 + (lichen - 0.38) * 3, sx, sy);
  const v = 0.5 + fbm(gx / 9, gy / 9, s + 5, 3) * 0.5;
  return dq(R.slate, v, sx, sy);
}

// ---------------------------------------------------------------- roads (map.road: 1 dirt path, 2 stone road)

const ROAD_W = 0.27; // half-width of a road strip, in tiles

/** The road kind drawn at tile-space point (tx, ty): a disc in the middle of a road tile and strips to its road neighbours. */
function roadAt(map, tx, ty, gx, gy, s) {
  const x = Math.floor(tx), y = Math.floor(ty);
  const r = map.road;
  const k = r[y * map.w + x];
  if (!k) return 0;
  const u = tx - x - 0.5, v = ty - y - 0.5;
  const hw = ROAD_W + fbm(gx / 5, gy / 5, s + 61, 2) * 0.07; // ragged edges
  if (u * u + v * v < hw * hw * 1.4) return k;
  const at = (dx, dy) => inBounds(map, x + dx, y + dy) && r[(y + dy) * map.w + x + dx] > 0;
  if (Math.abs(v) < hw && ((u > 0 && at(1, 0)) || (u < 0 && at(-1, 0)))) return k;
  if (Math.abs(u) < hw && ((v > 0 && at(0, 1)) || (v < 0 && at(0, -1)))) return k;
  // diagonal steps join corner to corner
  const d = hw * 0.75;
  if (Math.abs(u - v) < d && ((u > 0 && v > 0 && at(1, 1)) || (u < 0 && v < 0 && at(-1, -1)))) return k;
  if (Math.abs(u + v) < d && ((u > 0 && v < 0 && at(1, -1)) || (u < 0 && v > 0 && at(-1, 1)))) return k;
  return 0;
}

/** Packed earth with wheel-worn darker streaks. */
function dirt(gx, gy, sx, sy, s) {
  let v = 0.5 + fbm(gx / 6, gy / 6, s + 71, 2) * 0.45;
  if (rand(sx, sy, s + 73) < 0.03) v += 0.3; // grit
  return dq(R.mud, v + 0.15, sx, sy);
}

/** Cobbles: offset rows of small stones lit from the top left, dark mortar between. */
function cobbles(gx, gy, sx, sy, s) {
  const row = Math.floor(gy / 3);
  const off = (row & 1) * 2;
  const col = Math.floor((gx + off) / 4);
  const fx = (gx + off) / 4 - col, fy = gy / 3 - row;
  if (fx < 0.16 || fy < 0.2) return R.slate[1];
  let v = 0.45 + rand(col, row, s + 77) * 0.3;
  if (fy < 0.45 && fx < 0.6) v += 0.18; // lit corner
  else if (fy > 0.8) v -= 0.12;
  return dq(R.slate, v, sx, sy);
}

function water(ctx, gx, gy, sx, sy, tx, ty) {
  const { map, dist, seed: s } = ctx;
  const x = Math.floor(tx);
  const y = Math.floor(ty);
  const d = dist[idx(map, x, y)];
  // distance to the nearest land edge inside this tile, for foam and the shallow fringe
  const fx = tx - x;
  const fy = ty - y;
  let edge = 1;
  if (isLand(map, x - 1, y)) edge = Math.min(edge, fx);
  if (isLand(map, x + 1, y)) edge = Math.min(edge, 1 - fx);
  if (isLand(map, x, y - 1)) edge = Math.min(edge, fy);
  if (isLand(map, x, y + 1)) edge = Math.min(edge, 1 - fy);
  const wob = fbm(gx / 6, gy / 6, s + 21, 2) * 0.06;
  if (edge + wob < 0.07) return dq(R.foam, 0.3 + rand(sx, sy, s) * 0.5, sx, sy);
  let v = 0.62 - Math.min(d, SHORE) * 0.11 + (edge < 0.35 ? (0.35 - edge) * 0.5 : 0);
  v += fbm(gx / 24, gy / 24, s + 23, 2) * 0.15;
  // long low ripples read as wind on a cold lake
  const ripple = noise2(sx / 11, sy / 1.4, s + 25);
  if (ripple > 0.55) v += 0.25;
  else if (ripple < -0.7) v -= 0.12;
  if (rand(sx, sy, s + 27) < 0.004 * (SHORE + 1 - Math.min(d, SHORE))) v += 0.5; // a glint
  return dq(R.water, v, sx, sy);
}

function cliffFace(ctx, sx, sy, depth, rightFace) {
  const strata = noise2(sx / 6, sy * 1.7, ctx.seed + 41) * 0.25;
  const v = 0.62 - depth * 0.12 - (rightFace ? 0.25 : 0) + strata;
  return dq(R.cliff, v, sx, sy);
}

// ---------------------------------------------------------------- the shader

/** Wobble offset in tiles for a ground point: big lobes plus small bites, so borders stop following diamonds. */
function wobble(gx, gy, s) {
  return {
    x: fbm(gx / 26, gy / 26, s + 11, 2) * 0.7 + fbm(gx / 7, gy / 7, s + 13, 2) * 0.25,
    y: fbm(gx / 26 + 40, gy / 26, s + 12, 2) * 0.7 + fbm(gx / 7 + 40, gy / 7, s + 14, 2) * 0.25,
  };
}

/**
 * Which tile's look a ground point takes. Land/water borders only wobble into tiles of the other kind next
 * to them, so walkable tiles stay mostly land on screen and water stays mostly water.
 */
function lookTile(map, tx, ty, s) {
  const x = Math.floor(tx);
  const y = Math.floor(ty);
  const w = wobble(tx * 16, ty * 16, s);
  const jx = Math.floor(tx + w.x * 0.8);
  const jy = Math.floor(ty + w.y * 0.8);
  return inBounds(map, jx, jy) ? map.tile[idx(map, jx, jy)] : tileAt(map, x, y);
}

/** Color (pixelfx ABGR number) for world pixel centre (wx, wy), or 0 for nothing. */
export function shadeAt(ctx, wx, wy, sx, sy) {
  const { map, seed: s } = ctx;
  const { tx, ty } = worldToTile(wx, wy);
  const x = Math.floor(tx);
  const y = Math.floor(ty);
  if (!inBounds(map, x, y)) return 0;
  const gx = tx * 16;
  const gy = ty * 16;
  const plain = ctx.same?.[idx(map, x, y)] === 1; // wobble reaches at most one tile: nothing to bend here
  const t = plain ? map.tile[idx(map, x, y)] : lookTile(map, tx, ty, s);
  let c, cliff = false;

  if (t === T.WATER && plain) c = water(ctx, gx, gy, sx, sy, tx, ty);
  else if (t === T.WATER) {
    // earth face of the land just above this pixel?
    for (let k = 1; k <= CLIFF_H; k++) {
      const up = worldToTile(wx, wy - k);
      if (lookTile(map, up.tx, up.ty, s) !== T.WATER) {
        const right = worldToTile(wx - 2, wy - k);
        c = cliffFace(ctx, sx, sy, k, lookTile(map, right.tx, right.ty, s) === T.WATER);
        cliff = true;
        break;
      }
    }
    if (!c) c = water(ctx, gx, gy, sx, sy, tx, ty);
  } else {
    let wet = 0;
    if (t === T.SAND) wet = isLand(map, x, y) ? 0 : 0.4; // sand bitten out of a water tile is wet
    const look = ctx.look ?? LOOK;
    if (t === T.GRASS) c = grass(gx, gy, sx, sy, s, look.season);
    else if (t === T.FOREST) c = forest(gx, gy, sx, sy, s, look.season);
    else if (t === T.SAND) c = silt(gx, gy, sx, sy, s, wet);
    else if (t === T.DESERT) c = dunes(gx, gy, sx, sy, s);
    else c = slate(gx, gy, sx, sy, s);
    if (map.road && t !== T.WATER) {
      const r = roadAt(map, tx, ty, gx, gy, s);
      if (r) c = r === 2 ? cobbles(gx, gy, sx, sy, s) : dirt(gx, gy, sx, sy, s);
    }
    if (look.snow > 0 && t !== T.DESERT) { // snow lies in drifts; trodden roads and the forest floor keep less of it
      const r = map.road?.[idx(map, x, y)] ? 0.45 : t === T.FOREST ? 0.75 : 1;
      const drift = 0.5 + fbm(gx / 22, gy / 22, s + 81, 3) * 0.6 + fbm(gx / 5, gy / 5, s + 83, 2) * 0.12;
      const at = look.snow * r;
      if (drift < at && (at - drift) / 0.06 > bayer(sx + 2, sy + 1)) c = dq(R.snow, 0.5 + (at - drift) * 0.8 + fbm(gx / 7, gy / 7, s + 85, 2) * 0.25 - (t === T.FOREST ? 0.2 : 0), sx, sy);
    }
  }
  if (t === T.WATER && !cliff && (ctx.look ?? LOOK).snow >= 0.5 && ctx.dist[idx(map, x, y)] <= 1) { // winter: the shallows freeze
    c = dq(R.ice, 0.45 + fbm(gx / 9, gy / 9, s + 87, 2) * 0.5 + (rand(sx, sy, s + 89) < 0.02 ? 0.4 : 0), sx, sy);
  }

  // overcast: slow cloud shadows, then a cold haze over everything
  // clouds change over tens of tiles: one sample per 4 x 4 screen pixels is plenty (pixels are shaded in rows)
  const bx = sx >> 2, by = sy >> 2;
  if (ctx.cbx !== bx || ctx.cby !== by) {
    const b = worldToTile((bx << 2) + 2, (by << 2) + 2);
    ctx.cbx = bx;
    ctx.cby = by;
    ctx.cloud = fbm(b.tx * 16 / 110, b.ty * 16 / 110, s + 99, 2);
  }
  const cloud = ctx.cloud;
  c = scale(c, 0.86 + clamp(cloud + 0.3) * 0.22);
  return mix(c, FOG, 0.1);
}
