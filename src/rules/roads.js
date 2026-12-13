// Roads in town. Dirt paths wear in by themselves where villagers walk most; the player lays stone roads from the
// build menu (stone per tile). Both speed up walking. A building put on a dirt path takes the tile; the planner
// and the player keep off stone roads. map.road holds 0 none, 1 dirt, 2 stone per tile.
import { T, idx, inBounds } from './mapgen.js';

export const ROADS = {
  wear: 24, // steps on one tile (decaying) that wear a dirt path into it
  decay: 0.6, // the step count kept overnight
  speed: [1, 1.2, 1.4], // walking speed on none, dirt, stone
  cost: { stone: 1 }, // per stone tile
  max: 120, // tiles in one order
  reach: 1, // tiles past the town radius a road may run (the lane outside the wall)
};
export const DIRT = 1, STONE = 2;

let K = null;
/** city.js hands over what roads need (avoids a circular import). */
export function bindRoads(api) {
  K = api;
}

const roadsOf = (world) => (world.map.road ??= new Uint8Array(world.map.w * world.map.h));
export const roadAt = (world, x, y) => (inBounds(world.map, x, y) ? world.map.road?.[idx(world.map, x, y)] ?? 0 : 0);
const cityOf = (world, id) => world.cities.find((c) => c.id === id);
const inTown = (city, x, y) => Math.max(Math.abs(x - city.hall.x), Math.abs(y - city.hall.y)) <= K.radius(city) + ROADS.reach;

export function setRoad(world, x, y, kind) {
  const r = roadsOf(world);
  const i = idx(world.map, x, y);
  if (r[i] === kind) return;
  world.roadN = (world.roadN ?? 0) + (kind ? 1 : 0) - (r[i] ? 1 : 0);
  r[i] = kind;
  world.tileChanges.push({ x, y });
}

/** Walking speed factor on the tile with index i. */
export const roadSpeed = (world, i) => ROADS.speed[world.map.road?.[i] ?? 0];

/** A villager of a town stepped onto (x, y): busy ground inside the town wears into a dirt path. */
export function tread(world, v, x, y) {
  if (!v.cityId) return;
  const m = world.map;
  const i = idx(m, x, y);
  if (m.road?.[i] || world.occ[i] || m.berries[i] > 0) return;
  const t = m.tile[i];
  if (t !== T.GRASS && t !== T.SAND && t !== T.DESERT) return;
  const city = cityOf(world, v.cityId);
  if (!city || !inTown(city, x, y)) return;
  world.wear ??= new Map();
  const n = (world.wear.get(i) ?? 0) + 1;
  if (n < ROADS.wear) return void world.wear.set(i, n);
  world.wear.delete(i);
  setRoad(world, x, y, DIRT);
}

/** Overnight the step counts fade, so only ground walked day after day becomes a path. */
export function roadsEndOfDay(world) {
  if (!world.wear) return;
  for (const [i, n] of world.wear) {
    const k = n * ROADS.decay;
    if (k < 1) world.wear.delete(i);
    else world.wear.set(i, k);
  }
}

/** Why a stone road can't go on (x, y) for this town ('' = it can). */
export function roadBlock(world, city, x, y) {
  if (!inBounds(world.map, x, y)) return 'นอกแผนที่';
  if (!inTown(city, x, y)) return 'นอกเขตเมือง';
  const m = world.map;
  const i = idx(m, x, y);
  if (m.road?.[i] === STONE) return 'มีถนนหินแล้ว';
  if (world.occ[i] && !world.gates.has(i)) return 'มีอาคารอยู่';
  if (m.tile[i] === T.WATER) return 'ปูถนนบนน้ำไม่ได้';
  if (m.tile[i] === T.FOREST && m.amount[i] > 0) return 'ต้องตัดต้นไม้ก่อน';
  if (!K.isWalkable(world, x, y)) return 'ทางนี้เดินไม่ได้';
  return '';
}

/** The player lays stone road on tiles [[x, y], ...]: stone per tile, as far as the stone goes. Returns { n, why }. */
export function playerRoad(world, city, tiles) {
  if (city.uprising) return { n: 0, why: 'เมืองกำลังมีกบฏ' };
  let n = 0, why = '';
  const seen = new Set();
  for (const [x, y] of tiles.slice(0, ROADS.max)) {
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const w = roadBlock(world, city, x, y);
    if (w) { why ||= w; continue; }
    if ((city.res.stone ?? 0) < ROADS.cost.stone) { why = 'หินไม่พอ'; break; }
    K.spend(city, 'stone', ROADS.cost.stone);
    setRoad(world, x, y, STONE);
    n++;
  }
  if (n) K.logEvent(world, city, 'plan', `ปูถนนหิน ${n} ช่อง`, tiles[0][0], tiles[0][1]);
  return { n, why: n ? '' : why };
}
