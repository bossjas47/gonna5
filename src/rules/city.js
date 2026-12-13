// City development sim: villagers gather, build and grow their city on their own.
// Plain module, no Phaser: the scene reads this state, draws it and calls stepWorld().
import { Rng } from './rng.js';
import { generateMap, T, idx, inBounds } from './mapgen.js';
import { townName, personName } from './names.js';

export const TICK = 0.1; // seconds per sim step (10 Hz)
export const DAY = 120; // seconds per in-game day (a day starts at 06:00)
export const WALK_SPEED_FOREST = 0.65; // speed factor under the trees
export const WALK_SPEED = 2; // tiles per second
/** The daily routine, in in-game hours. */
export const HOURS = { workStart: 6, workEnd: 19, bed: 21, wake: 5 };
export const CARRY = 5;
export const SEARCH_RADIUS = 24; // BFS steps a villager will walk for work
export const BIRTH_TIME = 40; // seconds between births at 50% happiness
export const CHILD_DAYS = 3; // days a newborn plays before it grows up and starts working
export const ELDER_DAYS = 45; // from this age a villager is old: grey hair and a slower walk
export const WALK_SPEED_ELDER = 0.7; // speed factor for the old
export const LIFESPAN = [55, 75]; // days: each villager dies of old age at an age drawn from this range

/** Max stock per resource: the hall's storage grows with the city level, and each storehouse adds more. */
export const storageCap = (city) => 100 + city.level * 150 + countDone(city, 'storehouse') * BUILDINGS.storehouse.storage;
/** Storehouses a city may have: 2 per level (village 2, town 4, city 6). */
export const maxStorehouses = (city) => 2 * (city.level + 1);
const STORE_FULL = 0.9; // a resource this close to the cap asks for a storehouse

export const LEVELS = [
  { key: 'village', name: 'หมู่บ้าน', radius: 5, houses: 0, pop: 0 },
  { key: 'town', name: 'เมือง', radius: 7, houses: 6, pop: 15 },
  { key: 'city', name: 'นคร', radius: 10, houses: 15, pop: 40 },
];

export const BUILDINGS = {
  hall: { name: 'ศาลากลาง', cost: {}, buildTime: 0, housing: 4 },
  house: { name: 'บ้าน', cost: { wood: 30 }, buildTime: 12, housing: 4 },
  farm: { name: 'ไร่', cost: { wood: 20 }, buildTime: 8, food: 24 },
  market: { name: 'ตลาด', cost: { wood: 30, stone: 20 }, buildTime: 15, gold: 20, minLevel: 1 },
  storehouse: { name: 'คลังสินค้า', cost: { wood: 40, stone: 10 }, buildTime: 14, storage: 100 },
};

export const JOBS = {
  wood: { name: 'ตัดไม้', time: 3 },
  stone: { name: 'ขุดหิน', time: 4 },
  food: { name: 'หาอาหาร', time: 2 },
  build: { name: 'ก่อสร้าง', time: 0 },
  idle: { name: 'ว่าง', time: 0 },
};

export const MEALS = 2; // food each villager eats per day

/** In-game clock: hour 0..24 (fractional) and the day number. */
export function clock(world) {
  const f = (world.time % DAY) / DAY;
  return { hour: (HOURS.workStart + f * 24) % 24, day: world.day };
}
const isWorkTime = (h) => h >= HOURS.workStart && h < HOURS.workEnd;
const isBedTime = (h) => h >= HOURS.bed || h < HOURS.wake;

/**
 * Traits steer a villager's own choices. `like` is added to the city's need for a job when that need is above 0
 * (a full store or no site still means no), so a favourite job wins unless something else is urgent.
 * `speed` scales gathering and building, `buildSpeed` building only, `carry` adds to each load,
 * `charm` weighs XP when a new leader is chosen.
 */
export const TRAITS = {
  ขยัน: { like: {}, speed: 1.25, desc: 'ทำงานทุกอย่างเร็วขึ้น 25%' },
  ใจดี: { like: { food: 1.2 }, desc: 'ชอบหาอาหารเลี้ยงคนอื่น' },
  ฉลาด: { like: { build: 1 }, buildSpeed: 1.3, desc: 'ชอบก่อสร้าง สร้างเร็วขึ้น 30%' },
  กล้าหาญ: { like: { stone: 1.2, wood: 0.4 }, desc: 'ชอบขุดหินและตัดไม้' },
  ตระหนี่: { like: { wood: 0.8 }, carry: 2, desc: 'แบกของกลับได้ทีละ 7 แทน 5' },
  มีเสน่ห์: { like: {}, charm: 1.5, desc: 'คนอยากเลือกเป็นผู้นำ' },
};
const TRAIT_KEYS = Object.keys(TRAITS);
const traitOf = (v) => TRAITS[v.trait] ?? { like: {} };
export const isChild = (v) => v.ageDays < CHILD_DAYS;
export const isElder = (v) => v.ageDays >= ELDER_DAYS;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------------------------------------------------------------- world

export function createWorld({ seed = 1, w = 48, h = 48 } = {}) {
  const map = generateMap({ w, h, seed });
  const world = {
    seed,
    map,
    rng: new Rng(seed * 7919 + 17),
    time: 0,
    acc: 0,
    day: 0,
    nextId: 1,
    occ: new Int32Array(w * h), // building id per tile, 0 = free
    reserved: new Map(), // tile index -> gatherers heading there
    cities: [],
    villagers: [],
    events: [], // events since the scene last drained them
    tileChanges: [], // tiles whose look changed (tree cut, bush picked)
  };
  const site = findCitySite(world);
  foundCity(world, site.x, site.y, 6);
  return world;
}

export function isWalkable(world, x, y) {
  const m = world.map;
  if (!inBounds(m, x, y)) return false;
  const i = idx(m, x, y);
  if (world.occ[i]) return false;
  const t = m.tile[i];
  if (t === T.WATER) return false;
  if (t === T.STONE && m.amount[i] > 0) return false; // boulders block; people walk under the trees
  return true;
}

function isBuildable(world, x, y) {
  const m = world.map;
  if (!isWalkable(world, x, y)) return false;
  const i = idx(m, x, y);
  if (m.berries[i] > 0) return false;
  const t = m.tile[i];
  if (t !== T.GRASS && t !== T.SAND) return false;
  // never build on top of someone, or on the cell they are stepping into
  for (const v of world.villagers) {
    if (Math.floor(v.x) === x && Math.floor(v.y) === y) return false;
    if (v.path.length && v.path[0][0] === x && v.path[0][1] === y) return false;
  }
  // keep a free ring around every building so streets stay open
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && inBounds(m, x + dx, y + dy) && world.occ[idx(m, x + dx, y + dy)]) return false;
    }
  }
  return true;
}

function findCitySite(world) {
  const m = world.map;
  let best = null;
  for (let y = 4; y < m.h - 4; y++) {
    for (let x = 4; x < m.w - 4; x++) {
      if (m.tile[idx(m, x, y)] !== T.GRASS) continue;
      let score = 0;
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const t = m.tile[idx(m, x + dx, y + dy)];
          if (t === T.GRASS || t === T.SAND) score += 2;
          else if (t === T.FOREST || t === T.STONE) score += 1; // resources nearby help
        }
      }
      const cx = x - m.w / 2;
      const cy = y - m.h / 2;
      score -= Math.hypot(cx, cy) * 0.5; // prefer the middle of the island
      if (!best || score > best.score) best = { x, y, score };
    }
  }
  return best;
}

function foundCity(world, x, y, settlers) {
  const rng = world.rng;
  const city = {
    id: world.nextId++,
    name: townName(rng),
    banner: rng.int(0, 5),
    hall: { x, y },
    level: 0,
    res: { food: 30, wood: 20, stone: 0, gold: 0 },
    buildings: [],
    foundedDay: world.day,
    born: 0,
    died: 0,
    happiness: 60,
    taxRate: 0.1,
    starveDays: 0,
    birthTimer: 0,
    planTimer: 0,
    leaderId: 0,
    today: { gain: {}, spend: {} },
    yesterday: { gain: {}, spend: {} },
    log: [],
  };
  city.villagers = () => cityVillagers(world, city);
  world.cities.push(city);
  placeBuilding(world, city, 'hall', x, y, true);
  for (let i = 0; i < settlers; i++) spawnVillager(world, city, false);
  city.leaderId = city.villagers()[0].id;
  logEvent(world, city, 'found', `ก่อตั้ง${LEVELS[0].name} ${city.name}`, x, y);
  return city;
}

// helper bound per city so callers can ask a city for its people
function cityVillagers(world, city) {
  return world.villagers.filter((v) => v.cityId === city.id);
}

function placeBuilding(world, city, type, x, y, done = false) {
  const b = { id: world.nextId++, type, x, y, done, progress: 0 };
  city.buildings.push(b);
  world.occ[idx(world.map, x, y)] = b.id;
  blockTile(world, x, y);
  return b;
}

/** A building just went up on (x, y): nobody may stand in it or walk through it. */
function blockTile(world, x, y) {
  for (const v of world.villagers) {
    if (Math.floor(v.x) === x && Math.floor(v.y) === y) {
      const spot = nearestWalkable(world, x, y);
      v.x = spot.x + 0.5;
      v.y = spot.y + 0.5;
      v.path = [];
    }
    if (!v.path.some(([px, py]) => px === x && py === y)) continue;
    const city = world.cities.find((c) => c.id === v.cityId);
    if (v.phase === 'toHall') {
      goHome(world, city, v);
    } else if (v.phase === 'toWork' && v.target) {
      const { x: gx, y: gy } = v.target;
      const found = bfs(world, Math.floor(v.x), Math.floor(v.y), (ax, ay) => ax === gx && ay === gy);
      if (found) v.path = found.path.slice(1);
      else {
        release(world, v);
        v.path = [];
        v.job = 'idle';
        v.phase = 'idle';
        v.waitT = 0.5;
      }
    } else if (v.phase === 'toBed') {
      goToBed(world, city, v);
    } else {
      v.path = [];
      v.phase = 'idle';
      v.waitT = 0.5;
    }
  }
}

function spawnVillager(world, city, born) {
  const rng = world.rng;
  const spot = nearestWalkable(world, city.hall.x, city.hall.y);
  const v = {
    id: world.nextId++,
    cityId: city.id,
    name: personName(rng),
    x: spot.x + 0.5,
    y: spot.y + 0.5,
    path: [],
    job: 'idle',
    phase: 'idle',
    target: null,
    workT: 0,
    waitT: rng.next(),
    carry: null,
    hp: 10,
    maxHp: 10,
    xp: 0,
    ageDays: born ? 0 : rng.int(16, 40),
    trait: rng.pick(TRAIT_KEYS),
    lifespan: rng.int(LIFESPAN[0], LIFESPAN[1]),
  };
  world.villagers.push(v);
  return v;
}

function nearestWalkable(world, x, y) {
  for (let r = 1; r < 6; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (isWalkable(world, x + dx, y + dy)) return { x: x + dx, y: y + dy };
      }
    }
  }
  return { x, y };
}

function logEvent(world, city, type, text, x, y) {
  const e = { type, cityId: city.id, text, x, y, day: world.day };
  world.events.push(e);
  city.log.unshift(e);
  if (city.log.length > 40) city.log.length = 40;
}

function gain(city, kind, n) {
  if (kind !== 'gold') n = Math.max(0, Math.min(n, storageCap(city) - city.res[kind])); // overflow is lost
  city.res[kind] += n;
  city.today.gain[kind] = (city.today.gain[kind] ?? 0) + n;
}

function spend(city, kind, n) {
  city.res[kind] -= n;
  city.today.spend[kind] = (city.today.spend[kind] ?? 0) + n;
}

// ---------------------------------------------------------------- pathfinding

/**
 * Breadth-first search from (sx, sy) over walkable tiles. goal(x, y) is tested on tiles NEXT to the
 * walkable frontier, so targets that block movement (trees, rocks, buildings) can be reached from beside them.
 * Returns { path: [[x, y], ...] (walkable cells to stand on), tx, ty } or null.
 */
export function bfs(world, sx, sy, goal, maxSteps = SEARCH_RADIUS) {
  const m = world.map;
  const prev = new Int32Array(m.w * m.h).fill(-2);
  const start = idx(m, sx, sy);
  prev[start] = -1;
  let frontier = [start];
  for (let step = 0; step <= maxSteps && frontier.length; step++) {
    const next = [];
    for (const i of frontier) {
      const x = i % m.w;
      const y = (i / m.w) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(m, nx, ny)) continue;
        if (goal(nx, ny)) return { path: unwind(m, prev, i), tx: nx, ty: ny };
      }
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!isWalkable(world, nx, ny)) continue;
        const ni = idx(m, nx, ny);
        if (prev[ni] !== -2) continue;
        prev[ni] = i;
        next.push(ni);
      }
    }
    frontier = next;
  }
  return null;
}

function unwind(m, prev, i) {
  const out = [];
  while (i >= 0) {
    out.push([i % m.w, (i / m.w) | 0]);
    i = prev[i];
  }
  return out.reverse();
}

// ---------------------------------------------------------------- city planning

export function housing(city) {
  let cap = 0;
  for (const b of city.buildings) if (b.done) cap += BUILDINGS[b.type].housing ?? 0;
  return cap;
}

const countDone = (city, type) => city.buildings.filter((b) => b.done && b.type === type).length;
const site = (city) => city.buildings.find((b) => !b.done);

function affordable(city, type) {
  const cost = BUILDINGS[type].cost;
  return Object.entries(cost).every(([k, n]) => city.res[k] >= n);
}

/** Wood, stone or food is nearly at the cap. */
const storeFull = (city) => ['wood', 'stone', 'food'].some((k) => city.res[k] >= storageCap(city) * STORE_FULL);

function planConstruction(world, city) {
  if (site(city)) return;
  const pop = city.villagers().length;
  const cap = housing(city);
  const farms = countDone(city, 'farm');
  let want = null;
  if (pop >= cap - 1) want = 'house';
  else if (farms * BUILDINGS.farm.food < pop && city.res.food < pop * 6) want = 'farm';
  else if (storeFull(city) && city.buildings.filter((b) => b.type === 'storehouse').length < maxStorehouses(city)) want = 'storehouse';
  else if (city.level >= 1 && countDone(city, 'market') === 0) want = 'market';
  else if (pop >= cap - 4) want = 'house';
  if (!want || !affordable(city, want)) return;

  const radius = LEVELS[city.level].radius;
  const { x: hx, y: hy } = city.hall;
  for (let r = 2; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (!isBuildable(world, hx + dx, hy + dy)) continue;
        for (const [k, n] of Object.entries(BUILDINGS[want].cost)) spend(city, k, n);
        placeBuilding(world, city, want, hx + dx, hy + dy);
        logEvent(world, city, 'plan', `เริ่มสร้าง${BUILDINGS[want].name}`, hx + dx, hy + dy);
        return;
      }
    }
  }
}

// ---------------------------------------------------------------- villagers

function jobScores(world, city) {
  const pop = city.villagers().length;
  const s = site(city);
  const builders = s ? world.villagers.filter((v) => v.cityId === city.id && v.job === 'build').length : 0;
  const cap = storageCap(city);
  const room = (k) => city.res[k] < cap;
  return {
    build: s && builders < 3 ? 3 : 0,
    food: !room('food') ? 0 : city.res.food < pop * 4 ? 2.5 : 0.6,
    wood: !room('wood') ? 0 : city.res.wood < 40 ? 1.6 : 0.6,
    stone: !room('stone') ? 0 : city.level >= 1 || city.res.stone < 20 ? 0.8 : 0.25,
  };
}

const RESERVE_LIMIT = { wood: 2, stone: 2, food: 1 };

function findWork(world, city, v, job) {
  const m = world.map;
  const sx = Math.floor(v.x);
  const sy = Math.floor(v.y);
  if (job === 'build') {
    const s = site(city);
    if (!s) return null;
    return bfs(world, sx, sy, (x, y) => x === s.x && y === s.y, 40);
  }
  const isTarget = (x, y) => {
    const i = idx(m, x, y);
    if ((world.reserved.get(i) ?? 0) >= RESERVE_LIMIT[job]) return false;
    if (job === 'wood') return m.tile[i] === T.FOREST && m.amount[i] > 0;
    if (job === 'stone') return m.tile[i] === T.STONE && m.amount[i] > 0;
    return m.berries[i] > 0 || (world.occ[i] && isFarmOf(city, world.occ[i]));
  };
  return bfs(world, sx, sy, isTarget);
}

const isFarmOf = (city, id) => city.buildings.some((b) => b.id === id && b.type === 'farm' && b.done);

function chooseJob(world, city, v) {
  const { hour } = clock(world);
  if (isBedTime(hour)) return goToBed(world, city, v);
  if (!isWorkTime(hour) || isChild(v)) return stroll(world, city, v); // children play by the hall all day
  const scores = jobScores(world, city);
  const like = traitOf(v).like;
  const order = Object.entries(scores)
    .map(([job, s]) => [job, (s + (like[job] ?? 0)) * (0.7 + world.rng.next() * 0.6)])
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1]);
  for (const [job] of order) {
    const found = findWork(world, city, v, job);
    if (!found) continue;
    v.job = job;
    v.phase = 'toWork';
    v.path = found.path.slice(1);
    v.target = { x: found.tx, y: found.ty };
    const ti = idx(world.map, found.tx, found.ty);
    if (job !== 'build') world.reserved.set(ti, (world.reserved.get(ti) ?? 0) + 1);
    return;
  }
  v.job = 'idle';
  v.phase = 'idle';
  v.waitT = 1 + world.rng.next() * 2;
}

function release(world, v) {
  if (!v.target || v.job === 'build') return;
  const ti = idx(world.map, v.target.x, v.target.y);
  const n = (world.reserved.get(ti) ?? 1) - 1;
  if (n > 0) world.reserved.set(ti, n);
  else world.reserved.delete(ti);
}

/** Move along v.path; returns true when the path is finished. */
function walk(world, v, dt) {
  const m = world.map;
  const here = idx(m, Math.floor(v.x), Math.floor(v.y));
  const slow = m.tile[here] === T.FOREST && m.amount[here] > 0 ? WALK_SPEED_FOREST : 1;
  let budget = WALK_SPEED * slow * (isElder(v) ? WALK_SPEED_ELDER : 1) * dt;
  while (budget > 0 && v.path.length) {
    const [cx, cy] = v.path[0];
    const tx = cx + 0.5;
    const ty = cy + 0.5;
    const d = Math.hypot(tx - v.x, ty - v.y);
    if (d <= budget) {
      v.x = tx;
      v.y = ty;
      budget -= d;
      v.path.shift();
    } else {
      v.x += ((tx - v.x) / d) * budget;
      v.y += ((ty - v.y) / d) * budget;
      budget = 0;
    }
  }
  return v.path.length === 0;
}

function harvest(world, city, v) {
  const m = world.map;
  const { x, y } = v.target;
  const i = idx(m, x, y);
  let kind = v.job;
  let got = 0;
  const load = CARRY + (traitOf(v).carry ?? 0);
  if (v.job === 'food') {
    if (m.berries[i] > 0) {
      got = Math.min(load, m.berries[i]);
      m.berries[i] -= got;
      if (!m.berries[i]) world.tileChanges.push({ x, y });
    } else got = load; // farm field
  } else if (m.amount[i] > 0) {
    got = Math.min(load, m.amount[i]);
    m.amount[i] -= got;
    if (!m.amount[i]) {
      m.tile[i] = T.GRASS; // cleared land: the tree or rock is gone
      world.tileChanges.push({ x, y });
    }
  }
  release(world, v);
  v.carry = got ? { kind, n: got } : null;
}

/** Evening free time: wander to a spot near the hall. */
function stroll(world, city, v) {
  const { x: hx, y: hy } = city.hall;
  const rng = world.rng;
  const gx = hx + rng.int(-3, 3), gy = hy + rng.int(-3, 3);
  const found = isWalkable(world, gx, gy) && bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => x === gx && y === gy, 30);
  v.job = 'idle';
  if (found) {
    v.phase = 'stroll';
    v.path = [...found.path.slice(1), [gx, gy]];
  } else {
    v.phase = 'idle';
    v.waitT = 1 + rng.next() * 2;
  }
}

/** The building a villager sleeps in: houses first (4 beds each), then the hall for everyone else. */
function homeOf(world, city, v) {
  const people = city.villagers();
  const n = people.indexOf(v);
  let beds = 0;
  for (const b of city.buildings) {
    if (!b.done || b.type !== 'house') continue;
    beds += BUILDINGS.house.housing;
    if (n < beds) return b;
  }
  return city.buildings.find((b) => b.type === 'hall');
}

function goToBed(world, city, v) {
  const home = homeOf(world, city, v);
  v.job = 'idle';
  v.home = home.id;
  const found = bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => x === home.x && y === home.y, 80);
  v.phase = found ? 'toBed' : 'sleep';
  v.path = found ? found.path.slice(1) : [];
}

function goHome(world, city, v) {
  const { x: hx, y: hy } = city.hall;
  const found = bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => x === hx && y === hy, 80);
  v.phase = 'toHall';
  v.path = found ? found.path.slice(1) : [];
}

function stepVillager(world, city, v, dt) {
  switch (v.phase) {
    case 'idle':
      v.waitT -= dt;
      if (v.waitT <= 0 || isBedTime(clock(world).hour)) chooseJob(world, city, v); // bedtime does not wait
      break;
    case 'toWork':
      if (walk(world, v, dt)) {
        v.phase = 'working';
        v.workT = JOBS[v.job].time / (traitOf(v).speed ?? 1);
      }
      break;
    case 'working':
      if (v.job === 'build') {
        const s = site(city);
        if (!isWorkTime(clock(world).hour)) {
          v.phase = 'idle';
          v.job = 'idle';
          v.waitT = 0.5;
          break;
        }
        if (!s || s.x !== v.target.x || s.y !== v.target.y) {
          v.phase = 'idle';
          v.job = 'idle';
          break;
        }
        s.progress += dt * (traitOf(v).speed ?? 1) * (traitOf(v).buildSpeed ?? 1);
        if (s.progress >= BUILDINGS[s.type].buildTime) finishBuilding(world, city, s);
        break;
      }
      v.workT -= dt;
      if (v.workT <= 0) {
        harvest(world, city, v);
        goHome(world, city, v);
      }
      break;
    case 'stroll':
      if (walk(world, v, dt)) {
        v.phase = 'idle';
        v.waitT = 2 + world.rng.next() * 4;
      }
      break;
    case 'toBed':
      if (walk(world, v, dt)) v.phase = 'sleep';
      break;
    case 'sleep':
      if (!isBedTime(clock(world).hour)) {
        v.phase = 'idle';
        v.waitT = world.rng.next() * 1.5;
      }
      break;
    case 'toHall':
      if (walk(world, v, dt)) {
        if (v.carry) {
          gain(city, v.carry.kind, v.carry.n);
          v.xp += 1;
        }
        v.carry = null;
        v.job = 'idle';
        v.phase = 'idle';
        v.waitT = 0.3;
      }
      break;
  }
}

function finishBuilding(world, city, b) {
  b.done = true;
  for (const v of world.villagers) {
    if (v.cityId === city.id && v.job === 'build') {
      v.job = 'idle';
      v.phase = 'idle';
      v.waitT = 0.2;
      v.xp += 2;
    }
  }
  logEvent(world, city, 'built', `สร้าง${BUILDINGS[b.type].name}เสร็จแล้ว`, b.x, b.y);
}

// ---------------------------------------------------------------- daily economy

function endOfDay(world, city) {
  const people = city.villagers();
  const pop = people.length;
  for (const b of city.buildings) {
    if (!b.done) continue;
    const def = BUILDINGS[b.type];
    if (def.food) gain(city, 'food', def.food);
    if (def.gold) gain(city, 'gold', def.gold);
  }
  const tax = Math.floor(pop * city.taxRate * 20);
  if (tax) gain(city, 'gold', tax);

  const need = pop * MEALS;
  const eat = Math.min(need, city.res.food);
  spend(city, 'food', eat);
  if (eat < need) {
    city.starveDays += 1;
    if (city.starveDays >= 2 && people.length > 1) {
      const victim = people[people.length - 1];
      removeVillager(world, city, victim);
      logEvent(world, city, 'death', `${victim.name} อดอาหารตาย`, Math.floor(victim.x), Math.floor(victim.y));
    } else logEvent(world, city, 'hunger', 'อาหารไม่พอ ชาวเมืองหิวโหย', city.hall.x, city.hall.y);
  } else city.starveDays = 0;

  const fed = city.res.food >= need;
  const markets = countDone(city, 'market');
  city.happiness = Math.round(
    Math.max(0, Math.min(100, 50 + (fed ? 15 : -10) - city.starveDays * 15 + markets * 8 - city.taxRate * 100 + (housing(city) > pop ? 5 : -5))),
  );

  for (const v of [...people]) {
    v.ageDays += 1;
    if (v.ageDays >= v.lifespan && city.villagers().length > 1) {
      logEvent(world, city, 'death', `${v.name} จากไปอย่างสงบเพราะชราภาพ อายุ ${v.ageDays} วัน`, Math.floor(v.x), Math.floor(v.y));
      removeVillager(world, city, v); // a new leader is announced after the death
      continue;
    }
    if (v.ageDays === CHILD_DAYS) logEvent(world, city, 'grown', `${v.name} โตเป็นผู้ใหญ่ เริ่มทำงานได้แล้ว`, Math.floor(v.x), Math.floor(v.y));
  }
  const leader = world.villagers.find((v) => v.id === city.leaderId);
  if (leader) leader.xp += 3;
  else electLeader(world, city);

  checkLevelUp(world, city);
  city.yesterday = city.today;
  city.today = { gain: {}, spend: {} };
}

function removeVillager(world, city, v) {
  release(world, v);
  world.villagers.splice(world.villagers.indexOf(v), 1);
  city.died += 1;
  if (v.id === city.leaderId) electLeader(world, city);
}

function electLeader(world, city) {
  const all = city.villagers();
  const adults = all.filter((v) => !isChild(v));
  const people = adults.length ? adults : all;
  if (!people.length) return;
  const weight = (v) => v.xp * (traitOf(v).charm ?? 1) + v.ageDays * 0.01; // ties go to the elder
  const best = people.reduce((a, b) => (weight(b) > weight(a) ? b : a));
  city.leaderId = best.id;
  logEvent(world, city, 'leader', `${best.name} ได้เป็นผู้นำคนใหม่`, city.hall.x, city.hall.y);
}

function checkLevelUp(world, city) {
  const next = LEVELS[city.level + 1];
  if (!next) return;
  const houses = countDone(city, 'house');
  if (houses >= next.houses && city.villagers().length >= next.pop) {
    city.level += 1;
    logEvent(world, city, 'levelup', `${city.name} เลื่อนขั้นเป็น${next.name}!`, city.hall.x, city.hall.y);
  }
}

function stepBirths(world, city, dt) {
  const pop = city.villagers().length;
  if (pop >= housing(city) || city.res.food < 10) return;
  city.birthTimer += dt * (0.5 + city.happiness / 100);
  if (city.birthTimer < BIRTH_TIME) return;
  city.birthTimer = 0;
  spend(city, 'food', 5);
  const v = spawnVillager(world, city, true);
  city.born += 1;
  logEvent(world, city, 'birth', `${v.name} เกิดใน ${city.name}`, city.hall.x, city.hall.y);
}

// ---------------------------------------------------------------- step

function tick(world) {
  world.time += TICK;
  const day = Math.floor(world.time / DAY);
  for (const city of world.cities) {
    city.planTimer -= TICK;
    if (city.planTimer <= 0) {
      city.planTimer = 2;
      planConstruction(world, city);
    }
    stepBirths(world, city, TICK);
  }
  for (const v of world.villagers) {
    const city = world.cities.find((c) => c.id === v.cityId);
    stepVillager(world, city, v, TICK);
  }
  if (day !== world.day) {
    world.day = day;
    for (const city of world.cities) endOfDay(world, city);
  }
}

/** Advance real time dt (seconds, already multiplied by game speed) in fixed ticks. */
export function stepWorld(world, dt) {
  world.acc += Math.min(dt, 2);
  while (world.acc >= TICK) {
    world.acc -= TICK;
    tick(world);
  }
}

export function drainEvents(world) {
  const e = world.events;
  world.events = [];
  return e;
}

// ---------------------------------------------------------------- read-only views for UI

export function territory(world, city) {
  const r = LEVELS[city.level].radius;
  const out = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const x = city.hall.x + dx;
      const y = city.hall.y + dy;
      if (inBounds(world.map, x, y) && world.map.tile[idx(world.map, x, y)] !== T.WATER) out.push({ x, y });
    }
  }
  return out;
}

export function leaderLevel(xp) {
  return Math.floor(Math.sqrt(xp / 5)) + 1;
}

export function cityStats(world, city) {
  const people = city.villagers();
  const jobs = { wood: 0, stone: 0, food: 0, build: 0, idle: 0 };
  let children = 0;
  for (const v of people) {
    if (isChild(v)) children += 1;
    else jobs[v.job] += 1;
  }
  const s = site(city);
  const leader = people.find((v) => v.id === city.leaderId) ?? null;
  const next = LEVELS[city.level + 1] ?? null;
  return {
    name: city.name,
    banner: city.banner,
    level: city.level,
    levelName: LEVELS[city.level].name,
    next: next && { name: next.name, houses: next.houses, pop: next.pop },
    pop: people.length,
    housing: housing(city),
    houses: countDone(city, 'house'),
    farms: countDone(city, 'farm'),
    markets: countDone(city, 'market'),
    storehouses: countDone(city, 'storehouse'),
    maxStorehouses: maxStorehouses(city),
    buildings: city.buildings.filter((b) => b.done).length,
    site: s && { name: BUILDINGS[s.type].name, pct: Math.floor((s.progress / BUILDINGS[s.type].buildTime) * 100) },
    res: { ...city.res },
    cap: storageCap(city),
    yesterday: city.yesterday,
    happiness: city.happiness,
    taxRate: city.taxRate,
    born: city.born,
    died: city.died,
    ageDays: world.day - city.foundedDay,
    territory: territory(world, city).length,
    jobs,
    sleeping: people.filter((v) => v.phase === 'sleep' && !isChild(v)).length,
    children,
    leader: leader && {
      name: leader.name,
      trait: leader.trait,
      traitDesc: TRAITS[leader.trait]?.desc ?? '',
      xp: leader.xp,
      level: leaderLevel(leader.xp),
      hp: leader.hp,
      maxHp: leader.maxHp,
      ageDays: leader.ageDays,
      job: JOBS[leader.job].name,
      jobKey: leader.job,
      elder: isElder(leader),
    },
    log: city.log.slice(0, 20),
  };
}
