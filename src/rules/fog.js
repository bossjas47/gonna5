// Fog of war, per player town: every tile is unexplored (black), explored (seen once: the ground and the buildings
// as they were last seen, nobody on it) or in sight now. Sight comes from the town's territory and buildings, its
// villagers, soldiers and ships. Plain data, no Phaser; the scene draws it for the local player.
import { idx, inBounds } from './mapgen.js';
import { sightBonus } from './hunter.js';

export const FOG = {
  every: 0.5, // seconds between sight updates
  territory: 2, // tiles past the territory edge the town itself sees
  building: 3, // around each of its buildings (a harbor down on the coast)
  villager: 4,
  soldier: 8,
  ship: 8,
  king: 9,
};
export const UNSEEN = 0, EXPLORED = 1, VISIBLE = 2;

/** The town's fog record, made on first use. */
export function fogOf(world, city) {
  const m = world.map;
  if (!city.fog) {
    city.fog = { state: new Uint8Array(m.w * m.h), lit: [], known: new Map(), all: false, ver: 0, owner: city.id };
    updateFog(world, city);
  }
  return city.fog;
}

/** 0 unexplored, 1 explored, 2 in sight (outside the map: unexplored). */
export function fogAt(world, city, x, y) {
  if (!inBounds(world.map, x, y)) return UNSEEN;
  const f = fogOf(world, city);
  return f.all ? VISIBLE : f.state[idx(world.map, x, y)];
}
export const sees = (world, city, x, y) => fogAt(world, city, Math.floor(x), Math.floor(y)) === VISIBLE;

/** Lift the fog for good (the scene's ?fog=0, tests). */
export function revealAll(world, city) {
  fogOf(world, city).all = true;
}

/** Other towns' buildings as this town last saw them: [{ id, cityId, type, x, y, w, h, dir, done, species }]. */
export function knownBuildings(world, city) {
  const f = fogOf(world, city);
  if (f.all) return world.cities.filter((o) => o !== city).flatMap((o) => o.buildings.map((b) => ({ ...b, cityId: o.id })));
  return [...f.known.values()];
}

/** Any tile of the block [x0, x1) x [y0, y1) explored (or in sight). */
export function explored(world, city, x0, y0, x1, y1) {
  const f = fogOf(world, city);
  if (f.all) return true;
  const w = world.map.w;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (f.state[y * w + x] !== UNSEEN) return true;
  return false;
}

function light(world, f, cx, cy, r) {
  const m = world.map;
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(m.w - 1, Math.floor(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(m.h - 1, Math.floor(cy + r));
  const r2 = (r + 0.5) * (r + 0.5);
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      if (dx * dx + dy * dy > r2) continue;
      const i = y * m.w + x;
      if (f.state[i] === VISIBLE) continue;
      f.state[i] = VISIBLE;
      f.lit.push(i);
    }
  }
}

function lightBox(world, f, cx, cy, r) {
  const m = world.map;
  for (let y = Math.max(0, cy - r); y <= Math.min(m.h - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(m.w - 1, cx + r); x++) {
      const i = y * m.w + x;
      if (f.state[i] === VISIBLE) continue;
      f.state[i] = VISIBLE;
      f.lit.push(i);
    }
  }
}

/** Recompute what the town sees now; what it saw before stays explored. */
export function updateFog(world, city) {
  const f = city.fog;
  f.ver += 1; // the scene redraws the fog when this changes
  for (const i of f.lit) f.state[i] = EXPLORED;
  f.lit = [];
  // a capital shares its fog with its colonies: every town on the same record lights it
  const mine = world.cities.filter((c) => c === city || c.fog === f);
  const ids = new Set(mine.map((c) => c.id));
  for (const c of mine) {
    lightBox(world, f, c.hall.x, c.hall.y, K.radius(c) + FOG.territory);
    for (const b of c.buildings) light(world, f, b.x + (b.w ?? 1) / 2, b.y + (b.h ?? 1) / 2, FOG.building + Math.max(b.w ?? 1, b.h ?? 1) / 2);
  }
  for (const v of world.villagers) {
    if (!ids.has(v.cityId) || v.aboard) continue;
    light(world, f, v.x, v.y, v.soldier ? FOG.soldier : FOG.villager);
  }
  for (const s of world.ships ?? []) if (ids.has(s.cityId)) light(world, f, s.x, s.y, FOG.ship);
  for (const k of world.kings ?? []) if (!k.dead && !k.dg && ids.has(k.cityId)) light(world, f, k.x, k.y, FOG.king + sightBonus(k));
  // other towns' buildings in sight: remember them as they are; forget those gone from a tile in sight
  const m = world.map;
  for (const o of world.cities) {
    if (o === city) continue;
    for (const b of o.buildings) {
      if (f.state[idx(m, b.x, b.y)] !== VISIBLE) continue;
      f.known.set(b.id, { id: b.id, cityId: o.id, type: b.type, x: b.x, y: b.y, w: b.w ?? 1, h: b.h ?? 1, dir: b.dir, done: b.done, progress: b.progress, species: b.species, dock: b.dock });
    }
  }
  for (const [id, k] of f.known) {
    if (f.state[idx(m, k.x, k.y)] !== VISIBLE) continue;
    const o = world.cities.find((c) => c.id === k.cityId);
    if (!o || !o.buildings.some((b) => b.id === id)) f.known.delete(id);
  }
}

/** Advance the sight timer of every town. */
export function stepFog(world, dt) {
  world.fogT = (world.fogT ?? 0) - dt;
  if (world.fogT > 0) return;
  world.fogT = FOG.every;
  for (const city of world.cities) {
    const f = fogOf(world, city);
    if ((f.owner ?? city.id) === city.id) updateFog(world, city); // a colony's shared fog is its capital's to update
  }
}

let K = null; // helpers from city.js (radius), bound to avoid a circular import
export function bindFog(api) {
  K = api;
}
