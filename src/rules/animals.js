// Animals: wild herds that graze and breed, pens a city builds and enlarges, herders who lead wild animals
// home, hunters who bring meat back, bears that attack people (and the townsfolk who band together to drive
// them off), and horses people ride on long trips. No Phaser here; city.js binds the helpers it shares.
import { dist } from './iso.js';
import { T, idx, inBounds, WORLD } from './mapgen.js';
import { Rng } from './rng.js';
import { MOBS } from './monsters.js';
import { slowMul } from './races.js';

export const SPECIES = {
  cow: { name: 'วัว', young: 'ลูกวัว', tame: true, hp: 8, speed: 0.55, meat: 20, product: { food: 3 }, breed: 0.3, litter: 1, herds: 2, herdSize: 3, habitat: 'grass' },
  horse: { name: 'ม้า', young: 'ลูกม้า', tame: true, ride: true, hp: 8, speed: 0.9, meat: 15, product: {}, breed: 0.25, litter: 1, herds: 1, herdSize: 4, habitat: 'grass' },
  sheep: { name: 'แกะ', young: 'ลูกแกะ', tame: true, hp: 5, speed: 0.5, meat: 10, product: { gold: 1 }, breed: 0.4, litter: 1, herds: 2, herdSize: 4, habitat: 'grass' },
  goat: { name: 'แพะ', young: 'ลูกแพะ', tame: true, hp: 5, speed: 0.6, meat: 10, product: { food: 2 }, breed: 0.4, litter: 1, herds: 2, herdSize: 3, habitat: 'rock' },
  pig: { name: 'หมู', young: 'ลูกหมู', tame: true, hp: 6, speed: 0.5, meat: 15, product: {}, breed: 0.5, litter: 2, herds: 2, herdSize: 3, habitat: 'forest' },
  bear: { name: 'หมี', young: 'ลูกหมี', tame: false, hostile: true, hp: 16, speed: 0.5, chase: 1.6, meat: 30, product: {}, breed: 0.15, litter: 1, herds: 2, herdSize: 1, habitat: 'forest', kill: 'ถูกหมีขย้ำตาย' },
  // raiders out of the woods at night (events.js): fought like a bear, but never wild game, never bred, drawn as people
  // monsters broken out of a gate (dungeon.js): numbers per monster (monsters.js), drawn by kind
  mob: { name: 'มอนสเตอร์', young: 'มอนสเตอร์', tame: false, hostile: true, raider: true, hp: 30, speed: 2, chase: 2, meat: 0, product: {}, breed: 0, litter: 0, herds: 0, herdSize: 0, habitat: 'forest', kill: 'ถูกมอนสเตอร์จากประตูมิติฆ่าตาย' },
  bandit: { name: 'โจรป่า', young: 'โจรป่า', tame: false, hostile: true, raider: true, hp: 10, speed: 0.9, chase: 1.4, meat: 0, product: {}, breed: 0, litter: 0, herds: 0, herdSize: 0, habitat: 'forest', kill: 'ถูกโจรป่าฆ่าตาย' },
};
export const SPECIES_KEYS = Object.keys(SPECIES).filter((k) => !SPECIES[k].raider); // the animals of the land

export const ANIMAL = {
  youngDays: 3, // days before a young animal is grown: it can breed, give milk or wool, or be ridden
  wildAway: 9, // wild herds start at least this many tiles from a hall (bears 4 more)
  wildCap: 1.5, // wild herds breed back up to this many times their starting number
  wildRange: 60, // on a continent map, herds start within this many tiles of a town
  returnChance: 0.15, // a day's chance that a kind gone from the wild wanders back in as one new herd
  // pens are pastures outside the city's widest wall ring, PEN_RING tiles from the hall, so they never take house land
  // RING: tiles from the hall, past the widest wall ring (16) and its lane, so a later wall never runs through a pen
  pen: { size: 2, max: 4, maxByLevel: [3, 4, 5, 6, 6], perTile: 2, cost: { wood: 30 }, buildTime: 10, growCost: 6, minPop: 8, reach: 22, ring: [18, 24] },
  herders: 12, // at most 1 + pop / 12 herders, and as many hunters per HUNTERS
  hunters: 15,
  huntKeep: 3, // hunters leave the last few of each wild kind
  hit: 4, // a hunter's spear, every HIT_EVERY seconds
  hitEvery: 1,
  ride: { minPath: 12, speed: 1.8, back: 1.2, reach: 200, wait: 2, tries: 10 }, // a horse let go trots home at BACK tiles/s
  bear: { sense: 3, hit: 2, every: 1.5, giveUp: 10, leash: 8, threat: 4, posse: 3, retreat: 3 }, // hunters back off at RETREAT hp
  regen: 10, // seconds per hit point a villager heals
};

let K = null; // helpers from city.js: isWalkable, bfs, logEvent, gain, killVillager, goHome, territory radius...
export function bindAnimals(api) {
  K = api;
}

const ringDist = (p, x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
const tileOf = (a) => [Math.floor(a.x), Math.floor(a.y)];
const isYoung = (a) => a.ageDays < ANIMAL.youngDays;
export { isYoung as isYoungAnimal };
const byId = (list, id) => list.find((o) => o.id === id);
export const penCap = (b) => b.w * b.h * ANIMAL.pen.perTile;
export const penName = (species) => `คอก${SPECIES[species].name}`;
const inRect = (b, x, y) => x >= b.x && y >= b.y && x < b.x + (b.w ?? 1) && y < b.y + (b.h ?? 1);
const pensOf = (city) => city.buildings.filter((b) => b.type === 'pen');
const OUT = new Set(['penned', 'ridden', 'returning']); // a pen's own animals, in it or out on loan
const penned = (world, b) => world.animals.filter((a) => a.penId === b.id && OUT.has(a.state));

// ---------------------------------------------------------------- world setup

function habitatOk(world, species, x, y) {
  const m = world.map;
  if (!inBounds(m, x, y)) return false;
  const i = idx(m, x, y);
  if (!K.isWalkable(world, x, y) || world.occ[i]) return false;
  const h = SPECIES[species].habitat;
  if (h === 'forest') return m.tile[i] === T.FOREST;
  if (m.tile[i] !== T.GRASS) return false;
  if (h === 'rock') {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (inBounds(m, x + dx, y + dy) && m.tile[idx(m, x + dx, y + dy)] === T.STONE) return true;
    }
    return false;
  }
  return true;
}

function farFromTowns(world, species, x, y) {
  const away = ANIMAL.wildAway + (SPECIES[species].hostile ? 4 : 0);
  return world.cities.every((c) => ringDist(c.hall, x, y) >= away + K.radius(c));
}

export function newAnimal(world, species, x, y, ageDays) {
  const a = {
    id: world.nextId++,
    species,
    x: x + 0.5,
    y: y + 0.5,
    hp: SPECIES[species].hp,
    ageDays,
    state: 'wild',
    home: { x, y },
    path: [],
    waitT: world.animalRng.next() * 3,
    claim: 0,
    penId: 0,
    cityId: 0,
    leaderId: 0,
    targetId: 0,
    chaseT: 0,
    atkT: 0,
    senseT: 0,
  };
  world.animals.push(a);
  return a;
}

/** One herd of a kind on its habitat, away from the towns; false if no spot was found. */
function spawnHerd(world, species, near = null) {
  const rng = world.animalRng;
  const m = world.map;
  const R = ANIMAL.wildRange;
  for (let tries = 0; tries < 300; tries++) {
    const x = near ? rng.int(Math.max(1, near.x - R), Math.min(m.w - 2, near.x + R)) : rng.int(1, m.w - 2);
    const y = near ? rng.int(Math.max(1, near.y - R), Math.min(m.h - 2, near.y + R)) : rng.int(1, m.h - 2);
    if (!habitatOk(world, species, x, y) || !farFromTowns(world, species, x, y)) continue;
    for (let n = 0; n < SPECIES[species].herdSize; n++) {
      let px = x, py = y;
      for (let t = 0; t < 8; t++) {
        const qx = x + rng.int(-2, 2), qy = y + rng.int(-2, 2);
        if (inBounds(m, qx, qy) && K.isWalkable(world, qx, qy)) { px = qx; py = qy; break; }
      }
      const a = newAnimal(world, species, px, py, rng.int(ANIMAL.youngDays, 20));
      a.home = { x, y };
    }
    return true;
  }
  return false;
}

export function spawnWildlife(world) {
  world.animals = [];
  world.animalRng = new Rng(world.seed * 7333 + 91);
  world.posseT = 0;
  // a continent map gets each species' herds around every town (the wild far from anyone is left empty)
  const big = Math.max(world.map.w, world.map.h) >= WORLD.big;
  const homes = big ? world.cities.map((c) => c.hall) : [null];
  for (const near of homes) for (const species of SPECIES_KEYS) for (let h = 0; h < SPECIES[species].herds; h++) spawnHerd(world, species, near);
  world.wildCap = {};
  for (const species of SPECIES_KEYS) {
    const n = world.animals.filter((a) => a.species === species).length;
    world.wildCap[species] = Math.max(2, Math.ceil(n * ANIMAL.wildCap));
  }
}

// ---------------------------------------------------------------- movement

export function walkPath(a, speed, dt) {
  let budget = speed * dt * slowMul(a);
  while (budget > 0 && a.path.length) {
    const [cx, cy] = a.path[0];
    const tx = cx + 0.5, ty = cy + 0.5;
    const d = dist(tx - a.x, ty - a.y);
    if (d <= budget) {
      a.x = tx;
      a.y = ty;
      budget -= d;
      a.path.shift();
    } else {
      a.x += ((tx - a.x) / d) * budget;
      a.y += ((ty - a.y) / d) * budget;
      budget = 0;
    }
  }
}

/** Graze: amble to a spot near home (never inside a town), wait, repeat. */
function graze(world, a, dt) {
  if (a.path.length) {
    const [nx, ny] = a.path[0];
    if (!K.isWalkable(world, nx, ny)) a.path = []; // something was built in the way
    else return walkPath(a, SPECIES[a.species].speed, dt);
  }
  if (a.claim) return; // a herder or hunter is coming: it stands still, grazing
  a.waitT -= dt;
  if (a.waitT > 0) return;
  const rng = world.animalRng;
  a.waitT = 2 + rng.next() * 5;
  const gx = a.home.x + rng.int(-3, 3), gy = a.home.y + rng.int(-3, 3);
  if (!inBounds(world.map, gx, gy) || !K.isWalkable(world, gx, gy)) return;
  if (world.cities.some((c) => ringDist(c.hall, gx, gy) <= K.radius(c) + 1)) return;
  const [sx, sy] = tileOf(a);
  const found = K.bfs(world, sx, sy, (x, y) => x === gx && y === gy, 10);
  if (found) a.path = [...found.path.slice(1), [gx, gy]];
}

/** Inside a pen: straight to a random spot within the fence, then wait. */
function mill(world, a, pen, dt) {
  if (a.goal) {
    const d = dist(a.goal[0] - a.x, a.goal[1] - a.y);
    const step = SPECIES[a.species].speed * 0.7 * dt;
    if (d <= step) {
      a.x = a.goal[0];
      a.y = a.goal[1];
      a.goal = null;
    } else {
      a.x += ((a.goal[0] - a.x) / d) * step;
      a.y += ((a.goal[1] - a.y) / d) * step;
    }
    return;
  }
  a.waitT -= dt;
  if (a.waitT > 0) return;
  const rng = world.animalRng;
  a.waitT = 2 + rng.next() * 5;
  a.goal = [pen.x + 0.3 + rng.next() * (pen.w - 0.6), pen.y + 0.3 + rng.next() * (pen.h - 0.6)];
}

function putInPen(world, a, pen) {
  const rng = world.animalRng;
  a.state = 'penned';
  a.penId = pen.id;
  a.leaderId = 0;
  a.claim = 0;
  a.path = [];
  a.goal = null;
  a.x = pen.x + 0.3 + rng.next() * (pen.w - 0.6);
  a.y = pen.y + 0.3 + rng.next() * (pen.h - 0.6);
}

function goWild(a) {
  a.state = 'wild';
  a.penId = 0;
  a.cityId = 0;
  a.leaderId = 0;
  a.claim = 0;
  a.path = [];
  a.goal = null;
  a.home = { x: Math.floor(a.x), y: Math.floor(a.y) };
}

/** The point `back` tiles behind the head of a trail of [x, y] points, newest last. */
export function trailPoint(trail, back) {
  let i = trail.length - 1;
  let [x, y] = trail[i];
  let left = back;
  while (i > 0) {
    const [px, py] = trail[i - 1];
    const d = dist(x - px, y - py);
    if (d >= left) {
      const k = left / d;
      return { x: x + (px - x) * k, y: y + (py - y) * k, dx: x - px, dy: y - py };
    }
    left -= d;
    x = px;
    y = py;
    i--;
  }
  const [hx, hy] = trail[trail.length - 1];
  const [qx, qy] = trail[Math.max(0, trail.length - 2)];
  return { x, y, dx: hx - qx, dy: hy - qy };
}

function followTrail(v) {
  v.trail ??= [[v.x, v.y]];
  const last = v.trail[v.trail.length - 1];
  if (dist(v.x - last[0], v.y - last[1]) >= 0.1) {
    v.trail.push([v.x, v.y]);
    if (v.trail.length > 20) v.trail.shift();
  }
  return trailPoint(v.trail, 0.9);
}

// ---------------------------------------------------------------- bears

/** A bear or a bandit hurts villager v. */
export function hurt(world, v, n, bear) {
  const city = world.cities.find((c) => c.id === v.cityId);
  v.hp -= n;
  v.hurtT = 5;
  if (v.hp <= 0) {
    if (city.villagers().length > 1) {
      K.killVillager(world, city, v, `${v.name} ${SPECIES[bear.species].kill}`);
      bear.targetId = 0;
      return;
    }
    v.hp = 1; // the last of a town always gets away
  }
  if (v.job === 'hunt' && v.animal === bear.id && v.hp > ANIMAL.bear.retreat) return; // stands and fights
  K.flee(world, city, v);
}

function bearStep(world, a, dt) {
  const B = ANIMAL.bear;
  if (a.targetId) {
    const v = byId(world.villagers, a.targetId);
    const d = v ? dist(v.x - a.x, v.y - a.y) : Infinity;
    a.chaseT += dt;
    if (!v || v.phase === 'sleep' || a.chaseT > B.giveUp || d > B.leash) {
      a.targetId = 0;
      a.path = [];
      a.home = a.lair ?? a.home;
      return graze(world, a, dt);
    }
    if (d > 0.9) {
      a.repathT = (a.repathT ?? 0) - dt;
      if (a.repathT <= 0 || !a.path.length) {
        a.repathT = 0.5;
        const [sx, sy] = tileOf(a);
        const [tx, ty] = tileOf(v);
        const found = K.bfs(world, sx, sy, (x, y) => x === tx && y === ty, 16);
        a.path = found ? [...found.path.slice(1), [tx, ty]].filter(([x, y]) => K.isWalkable(world, x, y)) : [];
      }
      walkPath(a, SPECIES.bear.chase, dt);
      return;
    }
    a.path = [];
    a.atkT -= dt;
    if (a.atkT <= 0) {
      a.atkT = B.every;
      a.swingT = 0.4; // for the attack frame
      hurt(world, v, B.hit, a);
    }
    return;
  }
  a.lair ??= { ...a.home };
  graze(world, a, dt);
  a.senseT -= dt;
  if (a.senseT > 0) return;
  a.senseT = 0.5;
  let best = null, bd = B.sense;
  for (const v of world.villagers) {
    if (v.phase === 'sleep' || v.phase === 'onWall') continue; // indoors, or up out of reach
    const d = dist(v.x - a.x, v.y - a.y);
    if (d < bd) { best = v; bd = d; }
  }
  if (best) {
    a.targetId = best.id;
    a.chaseT = 0;
    a.atkT = 0.3;
  }
}

const rank = (v) => (v.soldier ? (v.arms ? 2 : 1) : 0);

/**
 * A bear close to a town: soldiers first, then the nearest adults (up to POSSE) take up spears and go after it.
 * Bandits: only their own target town answers, two for each, and the alarm gets people out of bed.
 */
function rallyPosse(world) {
  const B = ANIMAL.bear;
  for (const a of world.animals) {
    if (!SPECIES[a.species].hostile || a.state !== 'wild') continue;
    const raider = !!SPECIES[a.species].raider;
    for (const city of world.cities) {
      if (raider && a.raid?.cityId !== city.id) continue;
      if (raider && a.raid.phase === 'flee') continue; // let them go
      const d = ringDist(city.hall, Math.floor(a.x), Math.floor(a.y));
      const r = K.radius(city);
      if (d > r + B.threat) {
        if (d > r + B.threat + 4) a.alerted = false;
        continue;
      }
      const posse = raider ? 2 : B.posse;
      const on = world.villagers.filter((v) => v.cityId === city.id && v.job === 'hunt' && v.animal === a.id).length;
      if (on >= posse) continue;
      const busy = raider ? ['toPen', 'onWall', 'toPost'] : ['sleep', 'toBed', 'toPen', 'onWall', 'toPost'];
      const free = city.villagers()
        .filter((v) => !K.isChild(v) && !v.posse && !v.aboard && v.job !== 'fire' && v.hp > ANIMAL.bear.retreat && !busy.includes(v.phase))
        // soldiers answer first (armed ones before the rest), then the nearest townsfolk
        .sort((p, q) => rank(q) - rank(p) || dist(p.x - a.x, p.y - a.y) - dist(q.x - a.x, q.y - a.y) || p.id - q.id)
        .slice(0, posse - on);
      for (const v of free) K.sendHunter(world, city, v, a);
      if (!a.alerted && free.length && !raider) {
        a.alerted = true;
        K.logEvent(world, city, 'bear', `หมีบุกมาใกล้${city.name} ชาวบ้านออกไล่ล่า`, Math.floor(a.x), Math.floor(a.y));
      }
    }
  }
}

// ---------------------------------------------------------------- per tick

export function stepAnimals(world, dt) {
  for (const a of [...world.animals]) {
    a.swingT = Math.max(0, (a.swingT ?? 0) - dt);
    if (a.stunT > 0 && !a.mob) { a.stunT -= dt; continue; } // stunned or frozen by a king's skill
    if (a.state === 'wild') {
      if (a.mob) K.mobStep(world, a, dt);
      else if (SPECIES[a.species].raider) K.banditStep(world, a, dt);
      else if (SPECIES[a.species].hostile) bearStep(world, a, dt);
      else graze(world, a, dt);
    } else if (a.state === 'led') {
      const v = byId(world.villagers, a.leaderId);
      if (!v || v.animal !== a.id) { goWild(a); continue; }
      const p = followTrail(v);
      a.x = p.x;
      a.y = p.y;
    } else if (a.state === 'ridden') {
      const v = byId(world.villagers, a.leaderId);
      if (!v || v.horse !== a.id) { returnHorse(world, a); continue; }
      a.x = v.x;
      a.y = v.y;
    } else if (a.state === 'returning') {
      const pen = findPen(world, a.penId);
      if (!pen) { goWild(a); continue; }
      if (a.path.length && !K.isWalkable(world, ...a.path[0])) a.path = []; // something was built in the way
      if (a.path.length) { walkPath(a, ANIMAL.ride.back, dt); continue; }
      a.waitT -= dt;
      if (a.waitT > 0) continue; // boxed in (a wall going up): wait and look again
      const r = pathHome(world, a, pen);
      if (r === 'near' || (r === 'none' && a.tries >= ANIMAL.ride.tries)) putInPen(world, a, pen); // home, or let in at last
      else if (r === 'none') a.waitT = ANIMAL.ride.wait;
    } else if (a.state === 'penned') {
      const pen = findPen(world, a.penId);
      if (!pen) { goWild(a); continue; }
      mill(world, a, pen, dt);
    }
  }
  world.posseT -= dt;
  if (world.posseT <= 0) {
    world.posseT = 0.5;
    rallyPosse(world);
  }
  for (const v of world.villagers) {
    if (v.hp >= v.maxHp) continue;
    v.hurtT = Math.max(0, (v.hurtT ?? 0) - dt);
    if (v.hurtT > 0) continue;
    v.healT = (v.healT ?? 0) + dt;
    if (v.healT >= ANIMAL.regen) {
      v.healT = 0;
      v.hp += 1;
    }
  }
}

function findPen(world, id) {
  for (const c of world.cities) {
    const b = c.buildings.find((b) => b.id === id);
    if (b) return b;
  }
  return null;
}

// ---------------------------------------------------------------- pens and the planner

/** The kind a city wants a pen for next: wild ones near the hall, no pen for them yet. */
export function wantPen(world, city) {
  if (city.villagers().length < ANIMAL.pen.minPop) return null;
  const have = new Set(pensOf(city).map((b) => b.species));
  const near = {};
  for (const a of world.animals) {
    if (a.state !== 'wild' || !SPECIES[a.species].tame || have.has(a.species)) continue;
    if (ringDist(city.hall, Math.floor(a.x), Math.floor(a.y)) > ANIMAL.pen.reach) continue;
    near[a.species] = (near[a.species] ?? 0) + 1;
  }
  const best = Object.entries(near).sort((p, q) => q[1] - p[1] || SPECIES_KEYS.indexOf(p[0]) - SPECIES_KEYS.indexOf(q[0]))[0];
  return best && best[1] >= 2 ? best[0] : null;
}

/** Tile can become part of `pen` (null for a new pen): free grass or sand, nobody on it, fence-gap rule kept. */
function penTileOk(world, city, x, y, pen) {
  const m = world.map;
  if (!inBounds(m, x, y)) return false;
  const i = idx(m, x, y);
  if (world.occ[i] || m.berries[i] || world.saplings.has(i)) return false;
  if (m.tile[i] !== T.GRASS && m.tile[i] !== T.SAND && m.tile[i] !== T.DESERT) return false;
  const d = ringDist(city.hall, x, y);
  if (d < ANIMAL.pen.ring[0] || d > ANIMAL.pen.ring[1]) return false;
  if (world.cities.some((c) => c !== city && ringDist(c.hall, x, y) <= K.radius(c) + 2)) return false;
  for (const v of world.villagers) {
    if (Math.floor(v.x) === x && Math.floor(v.y) === y) return false;
    if (v.path.length && v.path[0][0] === x && v.path[0][1] === y) return false;
  }
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!inBounds(m, x + dx, y + dy)) continue;
    const o = world.occ[idx(m, x + dx, y + dy)];
    if (o && (!pen || o !== pen.id)) return false;
  }
  return true;
}

/** The top-left of a free size x size area, nearest the hall first. */
export function findPenSpot(world, city) {
  const n = ANIMAL.pen.size;
  const { x: hx, y: hy } = city.hall;
  const [R0, R1] = ANIMAL.pen.ring;
  for (let r = R0; r <= R1; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        let ok = true;
        for (let j = 0; j < n && ok; j++) for (let i = 0; i < n && ok; i++) ok = penTileOk(world, city, hx + dx + i, hy + dy + j, null);
        if (ok && K.reachable(world, city, hx + dx, hy + dy, n, n)) return { x: hx + dx, y: hy + dy };
      }
    }
  }
  return null;
}

/** The widest a pen may grow in this town: bigger as the town grows. */
export const penMax = (city) => ANIMAL.pen.maxByLevel[city.level] ?? ANIMAL.pen.max;

/** A pen that is nearly full grows by a row or a column (east, south, west, north), paid in wood. */
export function growPens(world, city) {
  const max = penMax(city);
  for (const b of pensOf(city)) {
    if (!b.done) continue;
    if (penned(world, b).length < penCap(b) - 1) continue;
    const options = [];
    if (b.w < max) {
      options.push({ x: b.x, w: b.w + 1, tiles: Array.from({ length: b.h }, (_, j) => [b.x + b.w, b.y + j]) });
      options.push({ x: b.x - 1, w: b.w + 1, tiles: Array.from({ length: b.h }, (_, j) => [b.x - 1, b.y + j]) });
    }
    if (b.h < max) {
      options.push({ y: b.y, h: b.h + 1, tiles: Array.from({ length: b.w }, (_, i) => [b.x + i, b.y + b.h]) });
      options.push({ y: b.y - 1, h: b.h + 1, tiles: Array.from({ length: b.w }, (_, i) => [b.x + i, b.y - 1]) });
    }
    options.sort((p, q) => p.tiles.length - q.tiles.length); // the cheaper side first
    for (const o of options) {
      const cost = o.tiles.length * ANIMAL.pen.growCost;
      if (city.res.wood < cost) break;
      if (!o.tiles.every(([x, y]) => penTileOk(world, city, x, y, b))) continue;
      K.spend(city, 'wood', cost);
      if (o.x !== undefined) { b.x = o.x; b.w = o.w; }
      if (o.y !== undefined) { b.y = o.y; b.h = o.h; }
      for (const [x, y] of o.tiles) K.occupy(world, b, x, y);
      b.grown = (b.grown ?? 0) + 1; // the scene redraws the fence
      K.logEvent(world, city, 'pen', `ขยาย${penName(b.species)}เป็น ${b.w}×${b.h}`, b.x, b.y);
      break;
    }
  }
}

// ---------------------------------------------------------------- herders and hunters

const workers = (world, city, job) => world.villagers.filter((v) => v.cityId === city.id && v.job === job).length;
const wildOf = (world, species) => world.animals.filter((a) => a.state === 'wild' && a.species === species);

/** Kinds a herder may go after: a finished pen with room, and a free wild one near the hall. */
function herdable(world, city) {
  const out = new Set();
  for (const b of pensOf(city)) {
    if (!b.done) continue;
    const coming = world.villagers.filter((v) => v.cityId === city.id && v.job === 'herd' && v.pen === b.id).length;
    if (penned(world, b).length + coming < penCap(b)) out.add(b.species);
  }
  return out;
}

function huntable(world) {
  const out = new Set();
  for (const species of SPECIES_KEYS) {
    if (SPECIES[species].hostile) continue; // bears are only fought when they come close (rallyPosse)
    if (wildOf(world, species).length > ANIMAL.huntKeep) out.add(species);
  }
  return out;
}

const nearHall = (city, a) => ringDist(city.hall, Math.floor(a.x), Math.floor(a.y)) <= ANIMAL.pen.reach;

export function animalScores(world, city, pop, foodLow, foodRoom) {
  const kinds = herdable(world, city);
  const herd = kinds.size && workers(world, city, 'herd') < 1 + Math.floor(pop / ANIMAL.herders) &&
    world.animals.some((a) => a.state === 'wild' && !a.claim && kinds.has(a.species) && nearHall(city, a));
  const prey = huntable(world);
  const hunt = foodRoom && workers(world, city, 'hunt') < 1 + Math.floor(pop / ANIMAL.hunters) &&
    world.animals.some((a) => a.state === 'wild' && !a.claim && prey.has(a.species) && nearHall(city, a));
  return { herd: herd ? 1.4 : 0, hunt: hunt ? (foodLow ? 1.8 : 0.4) : 0 };
}

/** BFS to a free wild animal for the job; claims it. Returns the bfs result plus the animal, or null. */
export function findAnimalWork(world, city, v, job, maxSteps) {
  const kinds = job === 'herd' ? herdable(world, city) : huntable(world);
  const at = new Map();
  for (const a of world.animals) {
    if (a.state !== 'wild' || a.claim || !kinds.has(a.species)) continue;
    at.set(idx(world.map, ...tileOf(a)), a);
  }
  if (!at.size) return null;
  const found = K.bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => at.has(idx(world.map, x, y)), maxSteps);
  if (!found) return null;
  const a = at.get(idx(world.map, found.tx, found.ty));
  a.claim = v.id;
  v.animal = a.id;
  v.chase = 0;
  if (job === 'herd') v.pen = pensOf(city).find((b) => b.done && b.species === a.species).id;
  return { ...found, animal: a };
}

/** A posse member goes after a bear (whatever they were doing). */
export function huntBear(world, city, v, bear) {
  const found = K.bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => x === Math.floor(bear.x) && y === Math.floor(bear.y), 40);
  if (!found) return false;
  v.job = 'hunt';
  v.phase = 'toWork';
  v.animal = bear.id;
  v.posse = true;
  v.chase = 0;
  v.path = found.path.slice(1);
  v.target = { x: found.tx, y: found.ty };
  return true;
}

/** Let go of the animal a villager was after or leading. */
export function dropAnimal(world, v) {
  if (!v.animal) return;
  const a = byId(world.animals, v.animal);
  if (a) {
    if (a.claim === v.id) a.claim = 0;
    if (a.state === 'led' && a.leaderId === v.id) goWild(a);
  }
  v.animal = 0;
  v.pen = 0;
  v.posse = false;
}

/** Arrived where the animal was. Returns 'work' when it is in reach, 'walk' after a re-path, or 'lost'. */
export function arriveAtAnimal(world, city, v) {
  const a = byId(world.animals, v.animal);
  if (!a || a.state !== 'wild') return 'lost';
  if (dist(a.x - v.x, a.y - v.y) <= 1.5) return 'work';
  v.chase = (v.chase ?? 0) + 1;
  if (v.chase > (v.posse ? 15 : 4)) return 'lost';
  const [tx, ty] = tileOf(a);
  const found = K.bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => x === tx && y === ty, 24);
  if (!found) return 'lost';
  v.path = found.path.slice(1);
  v.target = { x: tx, y: ty };
  return 'walk';
}

/**
 * One tick of herding or hunting in reach. Herding ties a rope (JOB time) then leads the animal to its pen;
 * hunting strikes every HIT_EVERY until the animal falls, then the hunter carries the meat home.
 * Returns 'pen' (walk to the pen), 'home' (carry meat home), 'chase' (it moved off) or null (keep working).
 */
export function workOnAnimal(world, city, v, dt, speed) {
  const a = byId(world.animals, v.animal);
  if (!a || a.state !== 'wild') return 'lost';
  if (dist(a.x - v.x, a.y - v.y) > 1.6) return 'chase';
  v.workT -= dt;
  if (v.workT > 0) return null;
  if (v.job === 'herd') {
    const pen = findPen(world, v.pen);
    const found = pen && K.bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => inRect(pen, x, y), ANIMAL.ride.reach); // round the wall to a gate can be long
    if (!found) return 'lost';
    a.state = 'led';
    a.leaderId = v.id;
    a.claim = 0;
    a.path = [];
    v.trail = [[v.x, v.y]];
    v.path = found.path.slice(1);
    return 'pen';
  }
  v.workT = ANIMAL.hitEvery;
  a.hp -= ANIMAL.hit * speed;
  if (SPECIES[a.species].hostile && !a.targetId) {
    a.targetId = v.id; // it turns on whoever struck it
    a.chaseT = 0;
  }
  if (a.hp > 0) return null;
  world.animals.splice(world.animals.indexOf(a), 1);
  for (const o of world.villagers) if (o !== v && o.animal === a.id) K.stopJob(world, o);
  v.animal = 0;
  v.posse = false;
  v.xp += SPECIES[a.species].hostile ? 5 : 1;
  if (SPECIES[a.species].raider) { // what he stole goes straight back to the store
    v.carry = null;
    const loot = a.mob ? K.mobFell(world, a) : K.banditFell(world, a);
    K.logEvent(world, city, 'army', `${v.name} ล้ม${a.mob ? MOBS[a.mob].name : 'โจรป่า'}ได้${loot ? ' ยึดของที่ขโมยคืนมา' : ''}`, Math.floor(a.x), Math.floor(a.y));
    return 'home';
  }
  v.carry = { kind: 'food', n: SPECIES[a.species].meat };
  if (SPECIES[a.species].hostile) K.logEvent(world, city, 'bear', `${v.name} ล้มหมีได้ ได้เนื้อ ${SPECIES.bear.meat}`, Math.floor(a.x), Math.floor(a.y));
  return 'home';
}

/** Reached the pen with an animal in tow. */
export function penAnimal(world, city, v) {
  const a = byId(world.animals, v.animal);
  const pen = findPen(world, v.pen);
  if (a && a.state === 'led' && pen) {
    putInPen(world, a, pen);
    a.cityId = city.id;
    v.xp += 1;
  } else if (a) goWild(a);
  v.animal = 0;
  v.pen = 0;
}

// ---------------------------------------------------------------- horses

/** On a long walk, take a grown horse from the city's stable if one is free. */
export function maybeRide(world, city, v) {
  if (v.horse || v.path.length < ANIMAL.ride.minPath) return;
  const pen = pensOf(city).find((b) => b.done && b.species === 'horse');
  if (!pen) return;
  const h = world.animals.find((a) => a.penId === pen.id && a.state === 'penned' && !isYoung(a));
  if (!h) return;
  h.state = 'ridden';
  h.leaderId = v.id;
  v.horse = h.id;
}

/** A horse let go walks back to its pen on its own; it counts as the pen's and nobody can ride it meanwhile. */
function returnHorse(world, h) {
  const pen = findPen(world, h.penId);
  if (!pen) return goWild(h);
  h.state = 'returning';
  h.leaderId = 0;
  h.path = [];
  h.tries = 0;
  h.waitT = 0;
  if (pathHome(world, h, pen) === 'near') putInPen(world, h, pen);
  else if (!h.path.length) h.waitT = ANIMAL.ride.wait;
}

/** Path to the tile beside the pen: 'near' (it is there), 'path' (set), or 'none' (no way right now). */
function pathHome(world, h, pen) {
  const [sx, sy] = tileOf(h);
  if (Math.max(pen.x - sx, sx - (pen.x + pen.w - 1), pen.y - sy, sy - (pen.y + pen.h - 1)) <= 1) return 'near';
  h.tries = (h.tries ?? 0) + 1;
  const found = K.bfs(world, sx, sy, (x, y) => inRect(pen, x, y), ANIMAL.ride.reach);
  if (!found) return 'none';
  h.path = found.path.slice(1);
  return h.path.length ? 'path' : 'near';
}

export function dismount(world, v) {
  if (!v.horse) return;
  const h = byId(world.animals, v.horse);
  v.horse = 0;
  if (h && h.state === 'ridden') returnHorse(world, h);
}

// ---------------------------------------------------------------- daily

export function animalsEndOfDay(world) {
  const rng = world.animalRng;
  for (const a of world.animals) a.ageDays += 1;
  for (const city of world.cities) {
    for (const pen of pensOf(city)) {
      if (!pen.done) continue;
      const S = SPECIES[pen.species];
      const inPen = penned(world, pen);
      const adults = inPen.filter((a) => !isYoung(a));
      for (const [k, n] of Object.entries(S.product)) {
        if (!adults.length) continue;
        if (k === 'gold' && !city.buildings.some((b) => b.type === 'market' && b.done)) continue; // wool sells at the market
        K.gain(city, k, n * adults.length);
      }
      // full (it grows first when it can): the oldest goes to the table
      if (inPen.length >= penCap(pen)) {
        const old = adults.filter((a) => a.state === 'penned').sort((p, q) => q.ageDays - p.ageDays)[0];
        if (old) {
          world.animals.splice(world.animals.indexOf(old), 1);
          K.gain(city, 'food', S.meat);
        }
      }
      let born = 0;
      let room = penCap(pen) - penned(world, pen).length;
      for (let p = 0; p < Math.floor(adults.length / 2) && room > 0; p++) {
        if (rng.next() >= S.breed) continue;
        for (let k = 0; k < S.litter && room > 0; k++, room--, born++) {
          const y = newAnimal(world, pen.species, pen.x, pen.y, 0);
          putInPen(world, y, pen);
          y.cityId = city.id;
        }
      }
      if (born) K.logEvent(world, city, 'animal', `${S.young}เกิดใน${penName(pen.species)} ${born} ตัว`, pen.x, pen.y);
    }
  }
  for (const species of SPECIES_KEYS) {
    const S = SPECIES[species];
    const wild = wildOf(world, species);
    if (!wild.length) {
      if (rng.next() < ANIMAL.returnChance) spawnHerd(world, species);
      continue;
    }
    let room = world.wildCap[species] - wild.length;
    const adults = wild.filter((a) => !isYoung(a));
    for (let p = 0; p < Math.floor(adults.length / 2) && room > 0; p++) {
      if (rng.next() >= S.breed * 0.5) continue;
      const mom = adults[p * 2];
      const [x, y] = tileOf(mom);
      const kid = newAnimal(world, species, x, y, 0);
      kid.home = { ...mom.home };
      if (mom.lair) kid.lair = { ...mom.lair };
      room--;
    }
  }
}

// ---------------------------------------------------------------- stats for the UI

export function animalStats(world, city) {
  const pens = pensOf(city).map((b) => {
    const inPen = penned(world, b);
    return {
      species: b.species,
      name: penName(b.species),
      done: b.done,
      adults: inPen.filter((a) => !isYoung(a)).length,
      young: inPen.filter(isYoung).length,
      ridden: inPen.filter((a) => a.state === 'ridden' || a.state === 'returning').length,
      cap: penCap(b),
      size: `${b.w}×${b.h}`,
    };
  });
  const wild = {};
  for (const species of SPECIES_KEYS) {
    wild[species] = world.animals.filter((a) => a.state === 'wild' && a.species === species && nearHall(city, a)).length;
  }
  return { pens, wild, bears: world.animals.filter((a) => a.species === 'bear' && a.targetId && byId(world.villagers, a.targetId)?.cityId === city.id).length };
}
