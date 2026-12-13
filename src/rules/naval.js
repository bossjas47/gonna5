// The navy: a harbor and a shipyard on the coast, ships the player orders in the menu (built by shipwrights),
// crewed by villagers. Small boats do a bit of everything, fishing boats fish, merchant ships carry the surplus to
// other players' cities (their harbor, or a beach near their hall if they have none), warships carry cannons and
// soldiers and land them anywhere on a coast. Ships at sea eat from the supplies they took on board.
// Ships sail alone or in fleets, by the player's orders or on their own (auto).
// No Phaser here; city.js binds the helpers it shares (see bindNaval).
import { dist } from './iso.js';
import { astar } from './path.js';
import { T, idx, inBounds } from './mapgen.js';
import { Rng } from './rng.js';

export const NAVAL = {
  harbor: { reach: 8 }, // a harbor goes on the coast within the territory radius + REACH
  berths: 6, // water tiles around a dock where ships moor
  meals: 3, // food per person per day at sea
  supplyDays: 3, // default days of supplies a ship takes on board (player: 1..MAXDAYS)
  maxDays: 24, // enough for a merchant to reach a neighbour ~1500 tiles away on the big map and come back
  build: { workers: 3, score: 2.2 }, // shipwrights at the shipyard; a ship's BUILD is in worker-seconds
  crewReach: 80, // BFS steps a sailor walks to board
  fish: { deep: 8, shallow: 4, regrow: 1, every: 1.5, reach: 24 }, // stock per water tile; a catch every EVERY s
  trade: {
    keep: 0.5, // sell what is above this share of the store's cap
    time: 8, // seconds at the quay
    rest: 0.5, // days an auto merchant waits at home between voyages
    goods: ['wood', 'stone', 'food', 'iron', 'tools', 'silver'],
    price: { wood: 1, stone: 1.5, food: 1, iron: 4, tools: 6, silver: 14 }, // × (1.5 − their stock / their cap), 0.5..1.5
    wind: 1.4, // a sea route is about this much longer than the straight line
  },
  guard: { r: 8, wait: [3, 6], sight: 10 },
  landing: { r: 3, reach: 24 }, // landed troops scatter within R of the beach
  cannon: { damage: 12, range: 6, reload: 4 },
  ships: {
    boat: { name: 'เรือเล็ก', cost: { wood: 30 }, build: 40, crew: 1, speed: 2.4, hp: 20, hold: 10, troops: 2, fish: 1, cannons: 0, upkeep: 1 },
    fishing: { name: 'เรือประมง', cost: { wood: 50 }, build: 60, crew: 2, speed: 1.8, hp: 30, hold: 30, troops: 0, fish: 2, cannons: 0, upkeep: 1 },
    merchant: { name: 'เรือสินค้า', cost: { wood: 80, gold: 40 }, build: 90, crew: 3, speed: 1.6, hp: 40, hold: 120, troops: 0, fish: 0, cannons: 0, upkeep: 2 },
    warship: { name: 'เรือรบ', cost: { wood: 120, iron: 20, gold: 60 }, build: 150, crew: 6, speed: 1.4, hp: 120, hold: 0, troops: 20, fish: 0, cannons: 2, upkeep: 4 },
  },
};
export const SHIP_KINDS = Object.keys(NAVAL.ships);
export const SHIP_ORDERS = {
  moor: 'จอดท่า',
  move: 'แล่นไปที่',
  patrol: 'ลาดตระเวน',
  guard: 'ปกป้องน่านน้ำ',
  auto: 'อัตโนมัติ',
  land: 'ยกพลขึ้นบก',
  trade: 'ค้าขาย',
  stay: 'ทอดสมอ',
};

let K = null; // helpers from city.js
export function bindNaval(api) {
  K = api;
}

const rngOf = (world) => (world.navyRng ??= new Rng(world.seed * 3571 + 61));
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ringDist = (p, x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
const shipsOf = (world, city) => (world.ships ?? []).filter((s) => s.cityId === city.id);
const byId = (list, id) => list.find((o) => o.id === id);
export const shipDef = (s) => NAVAL.ships[s.kind];

// ---------------------------------------------------------------- the sea

/** Water connected to the map edge (lakes are not sea), and the fish in it; built once per map. */
function seaOf(world) {
  const m = world.map;
  if (m.sea) return m.sea;
  const sea = new Uint8Array(m.w * m.h);
  const fish = new Uint8Array(m.w * m.h);
  const region = 1; // all water joined to the edge is one sea (the offshore ring links it); lakes stay 0
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const i0 = idx(m, x, y);
    if (!(x === 0 || y === 0 || x === m.w - 1 || y === m.h - 1) || m.tile[i0] !== T.WATER || sea[i0]) continue;
    sea[i0] = region;
    const q = [i0];
    while (q.length) {
      const i = q.pop();
      const cx = i % m.w, cy = (i / m.w) | 0;
      for (const [dx, dy] of D4) {
        const nx = cx + dx, ny = cy + dy;
        if (!inBounds(m, nx, ny)) continue;
        const j = idx(m, nx, ny);
        if (sea[j] || m.tile[j] !== T.WATER) continue;
        sea[j] = region;
        q.push(j);
      }
    }
  }
  for (let i = 0; i < sea.length; i++) {
    if (!sea[i]) continue;
    const x = i % m.w, y = (i / m.w) | 0;
    const shore = D8.some(([dx, dy]) => inBounds(m, x + dx, y + dy) && m.tile[idx(m, x + dx, y + dy)] !== T.WATER);
    fish[i] = shore ? NAVAL.fish.shallow : NAVAL.fish.deep;
  }
  m.sea = sea;
  m.fish = fish;
  m.fishMax = fish.slice(); // shoals refill up to where they started
  return sea;
}
/** Open sea just past the map edge: ships sail round the island there, so every sea that reaches the edge is one. */
export const OFFSHORE = 2;
const offshore = (m, x, y) => !inBounds(m, x, y) && x >= -OFFSHORE && y >= -OFFSHORE && x < m.w + OFFSHORE && y < m.h + OFFSHORE;
/** Which body of sea (x, y) is in, 0 for none (the edge seas and the offshore ring are 1). */
export const seaRegion = (world, x, y) => (inBounds(world.map, x, y) ? seaOf(world)[idx(world.map, x, y)] : offshore(world.map, x, y) ? 1 : 0);
export const isSea = (world, x, y) => seaRegion(world, x, y) > 0;

/**
 * A* over sea tiles and rivers (8 directions, no cutting a land corner). goal(x, y) -> bool; goal.tx / goal.ty, when
 * set, aim the search. Long voyages on a continent map search more cells, a little greedily; routes to a fixed tile
 * are cached (the sea never changes). Returns [[x, y], ...] from the start, or null.
 */
export function seaPath(world, sx, sy, goal, maxNodes = Math.max(6000, (world.map.w * world.map.h) >> 3)) {
  const m = world.map;
  seaOf(world);
  const aimed = goal.tx !== undefined;
  const ck = aimed ? `${sx},${sy}>${goal.tx},${goal.ty}` : null;
  world.seaRoutes ??= new Map();
  if (ck && world.seaRoutes.has(ck)) return world.seaRoutes.get(ck).map((p) => [...p]);
  const far = aimed && Math.max(Math.abs(goal.tx - sx), Math.abs(goal.ty - sy)) > 60;
  const found = astar({
    W: m.w + 2 * OFFSHORE, H: m.h + 2 * OFFSHORE, o: OFFSHORE, sx, sy,
    pass: (x, y) => isSea(world, x, y),
    goal,
    to: aimed ? { x: goal.tx, y: goal.ty } : null,
    diag: true,
    greed: far ? 2 : 1,
    maxNodes,
  });
  const path = found ? found.path : null;
  if (ck && path) {
    if (world.seaRoutes.size >= 128) world.seaRoutes.delete(world.seaRoutes.keys().next().value);
    world.seaRoutes.set(ck, path.map((p) => [...p]));
  }
  return path;
}
const toTile = (tx, ty) => Object.assign((x, y) => x === tx && y === ty, { tx, ty });

/** The sea tile nearest (x, y), within r, or null. */
export function nearestSea(world, x, y, r = 12, ok = () => true) {
  let best = null, bd = Infinity;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = x + dx, ny = y + dy;
    if (!isSea(world, nx, ny) || !ok(nx, ny)) continue;
    const d = dist(dx, dy);
    if (d < bd) { bd = d; best = { x: nx, y: ny }; }
  }
  return best;
}
const touchesLand = (world, x, y) => D4.some(([dx, dy]) => K.isWalkable(world, x + dx, y + dy));

// ---------------------------------------------------------------- harbor and shipyard

const LEVEL_RINGS = () => K.LEVELS.map((l) => l.radius);

/** A coast tile for a harbor or shipyard: buildable land beside the sea, off every wall ring, near the hall. */
function findCoastSpot(world, city, region = 0) {
  // the planner asks on every step: keep the answer for a day per town level instead of scanning the square again
  // (an inland town has none; a coastal one keeps its spot while it stays buildable)
  const key = `${region}:${city.level}`;
  const memo = city.coastSpot?.[key];
  if (memo && memo.until > world.time && (!memo.spot || K.isBuildable(world, memo.spot.x, memo.spot.y))) return memo.spot;
  const spot = scanCoast(world, city, region);
  (city.coastSpot ??= {})[key] = { spot, until: world.time + K.DAY };
  return spot;
}

function scanCoast(world, city, region) {
  const r0 = K.radius(city);
  const rings = LEVEL_RINGS();
  const { x: hx, y: hy } = city.hall;
  for (let r = 2; r <= r0 + NAVAL.harbor.reach; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || rings.includes(r)) continue;
      const x = hx + dx, y = hy + dy;
      if (!K.isBuildable(world, x, y)) continue;
      if (world.cities.some((c) => c !== city && ringDist(c.hall, x, y) <= K.radius(c) + 2)) continue;
      const dock = D4.map(([ex, ey]) => ({ x: x + ex, y: y + ey })).find((p) => inBounds(world.map, p.x, p.y) && (region ? seaRegion(world, p.x, p.y) === region : isSea(world, p.x, p.y)));
      if (dock && K.reachable(world, city, x, y)) return { x, y, dock };
    }
  }
  return null;
}

/** A player's harbor or shipyard on (x, y): the sea tile beside it for the dock, or null (a shipyard on the harbor's sea). */
export function dockFor(world, city, x, y, type) {
  const region = type === 'shipyard' ? harborSea(world, city) : 0;
  return D4.map(([ex, ey]) => ({ x: x + ex, y: y + ey })).find((p) => inBounds(world.map, p.x, p.y) && (region ? seaRegion(world, p.x, p.y) === region : isSea(world, p.x, p.y))) ?? null;
}

const hasDone = (city, type) => city.buildings.some((b) => b.type === type && b.done);
const has = (city, type) => city.buildings.some((b) => b.type === type);

/** Planner: the town wants a harbor (from town level, if it has a coast) or a shipyard (once a ship is ordered). */
export function wantNaval(world, city) {
  if (city.level < 1) return null;
  if (!has(city, 'harbor')) return findCoastSpot(world, city) ? 'harbor' : null;
  if (!has(city, 'shipyard') && (city.shipQueue ?? []).length && hasDone(city, 'harbor')) return findCoastSpot(world, city, harborSea(world, city)) ? 'shipyard' : null;
  return null;
}
/** The shipyard goes on the harbor's sea, so new ships can sail home. */
const harborSea = (world, city) => {
  const d = city.buildings.find((b) => b.type === 'harbor')?.dock;
  return d ? seaRegion(world, d.x, d.y) : 0;
};

export function planNaval(world, city, type) {
  const spot = findCoastSpot(world, city, type === 'shipyard' ? harborSea(world, city) : 0);
  if (!spot) return false;
  for (const [k, n] of Object.entries(K.BUILDINGS[type].cost)) K.spend(city, k, n);
  const b = K.placeBuilding(world, city, type, spot.x, spot.y, false, undefined, { dock: spot.dock });
  K.logEvent(world, city, 'plan', `เริ่มสร้าง${K.BUILDINGS[type].name}`, spot.x, spot.y);
  return !!b;
}

const harborOf = (city) => city.buildings.find((b) => b.type === 'harbor' && b.done);
const shipyardOf = (city) => city.buildings.find((b) => b.type === 'shipyard' && b.done);
const homeDock = (city) => (harborOf(city) ?? shipyardOf(city))?.dock ?? null;

/** Water tiles around a dock where ships moor, nearest first (cached per dock). */
function berthsOf(world, dock) {
  if (dock.berths) return dock.berths;
  const out = [];
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const x = dock.x + dx, y = dock.y + dy;
    if (isSea(world, x, y)) out.push({ x, y, d: dist(dx, dy) });
  }
  out.sort((a, b) => a.d - b.d);
  return (dock.berths = out.slice(0, NAVAL.berths));
}
function berthFor(world, city, s) {
  const dock = homeDock(city);
  if (!dock) return null;
  const list = berthsOf(world, dock);
  const i = shipsOf(world, city).indexOf(s);
  return list[Math.max(0, i) % list.length];
}
const atBerth = (world, city, s) => {
  const b = berthFor(world, city, s);
  return !!b && Math.floor(s.x) === b.x && Math.floor(s.y) === b.y;
};

// ---------------------------------------------------------------- building ships (the player's queue)

/** Player: order a ship. Pays now; the shipyard (planned if missing) builds the queue in order. Returns '' or why not. */
/** Why a ship cannot be ordered now, or '' if it can. */
export function whyNotShip(world, city, kind) {
  const def = NAVAL.ships[kind];
  if (!def) return 'ไม่มีเรือแบบนี้';
  if (city.level < 1) return 'ต้องเป็นเมืองก่อนจึงจะต่อเรือได้';
  if (!has(city, 'harbor') && !findCoastSpot(world, city)) return 'ไม่มีชายฝั่งใกล้เมือง';
  for (const [k, n] of Object.entries(def.cost)) if ((city.res[k] ?? 0) < n) return `${K.RES_NAME[k] ?? k}ไม่พอ`;
  return '';
}

export function queueShip(world, city, kind) {
  const def = NAVAL.ships[kind];
  const why = whyNotShip(world, city, kind);
  if (why) return why;
  for (const [k, n] of Object.entries(def.cost)) K.spend(city, k, n);
  (city.shipQueue ??= []).push({ kind, progress: 0 });
  K.logEvent(world, city, 'ship', `สั่งต่อ${def.name}`, city.hall.x, city.hall.y);
  return '';
}

/** Player: take an order back (full refund before work starts, half after). */
export function cancelShip(world, city, i) {
  const q = city.shipQueue ?? [];
  const o = q[i];
  if (!o) return;
  const back = o.progress > 0 ? 0.5 : 1;
  for (const [k, n] of Object.entries(NAVAL.ships[o.kind].cost)) K.gain(city, k, Math.floor(n * back));
  q.splice(i, 1);
}

export function navalScores(world, city) {
  const q = city.shipQueue ?? [];
  const n = world.villagers.filter((v) => v.cityId === city.id && v.job === 'shipwright').length;
  return { shipwright: q.length && shipyardOf(city) && n < NAVAL.build.workers ? NAVAL.build.score : 0 };
}
export const shipyardFor = (city) => shipyardOf(city);

/** A shipwright finished a cycle of work on the ship at the head of the queue. */
export function shipwrightWork(world, city, v, work) {
  const q = city.shipQueue ?? [];
  const o = q[0];
  const yard = shipyardOf(city);
  if (!o || !yard) return false;
  o.progress += work;
  v.xp += 1;
  if (o.progress >= NAVAL.ships[o.kind].build) {
    q.shift();
    launch(world, city, o.kind, yard);
  }
  return !!q.length;
}

const SHIP_START = ['Gale', 'Tide', 'Brine', 'Storm', 'Kestrel', 'Heron', 'Salt', 'Morrow', 'Swift', 'Grey'];
const SHIP_END = ['wake', 'sail', 'gull', 'fin', 'keel', 'crest', 'wind', 'runner', 'star', 'maid'];

function launch(world, city, kind, yard) {
  const def = NAVAL.ships[kind];
  const rng = rngOf(world);
  const s = {
    id: world.nextId++,
    cityId: city.id,
    kind,
    name: rng.pick(SHIP_START) + rng.pick(SHIP_END),
    x: yard.dock.x + 0.5,
    y: yard.dock.y + 0.5,
    dir: 1,
    hp: def.hp,
    crew: [],
    troops: [],
    cargo: {},
    gold: 0,
    supplies: 0,
    supplyDays: NAVAL.supplyDays,
    path: [],
    phase: 'moored',
    order: { kind: 'auto' },
    waitT: 0,
    reload: 0,
  };
  (world.ships ??= []).push(s);
  K.logEvent(world, city, 'ship', `ต่อ${def.name} "${s.name}" เสร็จ`, yard.x, yard.y);
  return s;
}

/** Retire a ship at home: crew and troops step ashore, a quarter of its wood comes back. */
export function scrapShip(world, city, s) {
  if (!atHome(world, city, s)) return false;
  for (const id of [...s.crew, ...s.troops]) {
    const v = byId(world.villagers, id);
    if (v) disembark(world, city, v, s);
  }
  K.gain(city, 'wood', Math.floor((shipDef(s).cost.wood ?? 0) / 4));
  world.ships.splice(world.ships.indexOf(s), 1);
  for (const f of city.fleets ?? []) f.ids = f.ids.filter((id) => id !== s.id);
  return true;
}

// ---------------------------------------------------------------- crew and troops

const aboard = (s) => s.crew.length + s.troops.length;
const crewReady = (s) => s.crew.length >= shipDef(s).crew;
const atHome = (world, city, s) =>
  s.phase === 'moored' || atBerth(world, city, s) ||
  [harborOf(city), shipyardOf(city)].some((b) => b && dist(s.x - b.dock.x - 0.5, s.y - b.dock.y - 0.5) < 1.5);

/** Plan tick: ships short of hands call villagers to the quay (never soldiers, the leader, children or elders). */
function callCrew(world, city) {
  for (const s of shipsOf(world, city)) {
    const want = shipDef(s).crew - s.crew.length - world.villagers.filter((v) => v.boarding === s.id && !v.soldier).length;
    if (want <= 0 || !atHome(world, city, s)) continue;
    const pool = world.villagers
      .filter((v) => v.cityId === city.id && !K.isChild(v) && !K.isElder(v) && !v.soldier && !v.aboard && !v.boarding && v.id !== city.leaderId && !v.posse && v.hp >= v.maxHp * 0.6)
      .sort((p, q) => (p.job === 'idle' ? 0 : 1) - (q.job === 'idle' ? 0 : 1) || p.id - q.id);
    for (const v of pool.slice(0, want)) sendAboard(world, city, v, s);
  }
}

function sendAboard(world, city, v, s) {
  K.stopJob(world, v);
  v.boarding = s.id;
  v.job = v.soldier ? 'soldier' : 'sailor';
  v.phase = 'toShip';
  v.path = [];
}

/** A villager walking to a ship (crew or troops). Returns true when it handled them. */
export function stepBoarding(world, city, v, dt) {
  const s = byId(world.ships ?? [], v.boarding);
  if (!s) {
    v.boarding = null;
    if (!v.soldier) v.job = 'idle';
    v.phase = 'idle';
    v.waitT = 0.3;
    return true;
  }
  if (v.phase !== 'toShip') v.phase = 'toShip';
  const sx = Math.floor(s.x), sy = Math.floor(s.y);
  const near = Math.abs(Math.floor(v.x) - sx) <= 1 && Math.abs(Math.floor(v.y) - sy) <= 1;
  const yard = [harborOf(city), shipyardOf(city)].find((b) => b && dist(b.dock.x - sx, b.dock.y - sy) < 4);
  const byQuay = yard && Math.abs(Math.floor(v.x) - yard.x) <= 1 && Math.abs(Math.floor(v.y) - yard.y) <= 1;
  if (near || byQuay) {
    board(world, city, v, s);
    return true;
  }
  if (!v.path.length) {
    const goal = (x, y) => (x === sx && y === sy) || (yard && x === yard.x && y === yard.y);
    const found = K.bfs(world, Math.floor(v.x), Math.floor(v.y), goal, NAVAL.crewReach);
    if (!found) { // can't reach it: stay ashore
      v.boarding = null;
      if (!v.soldier) v.job = 'idle';
      v.phase = 'idle';
      v.waitT = 2;
      return true;
    }
    v.path = found.path.slice(1);
    if (!v.path.length) { board(world, city, v, s); return true; }
  }
  K.walk(world, v, dt);
  return true;
}

function board(world, city, v, s) {
  v.boarding = null;
  v.aboard = s.id;
  v.path = [];
  v.phase = 'aboard';
  K.release(world, v);
  if (v.soldier) {
    if (s.troops.length < shipDef(s).troops) s.troops.push(v.id);
    else return disembark(world, city, v, s);
  } else {
    if (s.crew.length < shipDef(s).crew) s.crew.push(v.id);
    else return disembark(world, city, v, s);
    v.job = 'sailor';
  }
  v.x = s.x;
  v.y = s.y;
}

/** Off the ship onto the nearest land. */
function disembark(world, city, v, s, at) {
  s.crew = s.crew.filter((id) => id !== v.id);
  s.troops = s.troops.filter((id) => id !== v.id);
  v.aboard = null;
  v.boarding = null;
  const p = at ?? K.nearestWalkable(world, Math.floor(s.x), Math.floor(s.y));
  v.x = p.x + 0.5;
  v.y = p.y + 0.5;
  v.path = [];
  v.phase = 'idle';
  v.waitT = 0.3;
  if (!v.soldier) v.job = 'idle';
}

/** A villager left the world (death) or the army: off any ship. */
export function leaveShip(world, v) {
  for (const s of world.ships ?? []) {
    s.crew = s.crew.filter((id) => id !== v.id);
    s.troops = s.troops.filter((id) => id !== v.id);
  }
  v.aboard = null;
  v.boarding = null;
}

/** Player: soldiers (ids) go aboard ship s (it must be at home or at anchor by a coast). Returns how many were sent. */
export function embarkSoldiers(world, city, s, ids) {
  const room = shipDef(s).troops - s.troops.length - world.villagers.filter((v) => v.boarding === s.id && v.soldier).length;
  if (room <= 0) return 0;
  if (!atHome(world, city, s) && !touchesLand(world, Math.floor(s.x), Math.floor(s.y))) return 0;
  const want = new Set(ids);
  const list = world.villagers.filter((v) => want.has(v.id) && v.cityId === city.id && v.soldier && !v.aboard && !v.boarding).slice(0, room);
  for (const v of list) {
    K.climbDown(world, v);
    sendAboard(world, city, v, s);
    v.order = { kind: 'guard' };
  }
  return list.length;
}

/** Player: how many soldiers ship s should carry; the nearest free soldiers (not on the wall) go aboard. */
export function setTroops(world, city, s, n) {
  const max = shipDef(s).troops;
  n = Math.max(0, Math.min(max, Math.floor(n)));
  if (n < s.troops.length) {
    if (!atHome(world, city, s) && !touchesLand(world, Math.floor(s.x), Math.floor(s.y))) return;
    for (const id of s.troops.slice(n)) {
      const v = byId(world.villagers, id);
      if (v) disembark(world, city, v, s);
    }
    return;
  }
  const free = world.villagers
    .filter((v) => v.cityId === city.id && v.soldier && !v.aboard && !v.boarding && v.order?.kind !== 'wall')
    .sort((p, q) => dist(p.x - s.x, p.y - s.y) - dist(q.x - s.x, q.y - s.y));
  embarkSoldiers(world, city, s, free.slice(0, n - s.troops.length).map((v) => v.id));
}

// ---------------------------------------------------------------- supplies

const perDay = (s) => aboard(s) * NAVAL.meals;
export const supplyTarget = (s) => perDay(s) * s.supplyDays;
/** Player: how many days of food ship s takes on board at home (1..10). */
export function setSupplyDays(world, city, s, n) {
  s.supplyDays = Math.max(1, Math.min(NAVAL.maxDays, Math.floor(n)));
}
/** Days the food on board lasts. */
export const daysLeft = (s) => (perDay(s) ? s.supplies / perDay(s) : Infinity);

/** At home: top the supplies up from the city store (dropping any extra back if the target fell). */
function stockUp(world, city, s) {
  const want = supplyTarget(s);
  if (s.supplies > want) {
    K.gain(city, 'food', Math.floor(s.supplies - want));
    s.supplies = want;
    return;
  }
  const n = Math.min(want - s.supplies, Math.max(0, Math.floor(city.res.food)));
  if (n > 0) {
    K.spend(city, 'food', n);
    s.supplies += n;
  }
}

/** Day end: ships away from home feed their people from the supplies; short of food, each loses 3 HP. Returns ids fed at sea. */
export function feedAtSea(world, city) {
  const fed = new Set();
  for (const s of shipsOf(world, city)) {
    if (atHome(world, city, s)) continue;
    const need = perDay(s);
    const eat = Math.min(need, s.supplies);
    s.supplies -= eat;
    for (const id of [...s.crew, ...s.troops]) fed.add(id);
    if (eat < need) {
      for (const id of [...s.crew, ...s.troops]) {
        const v = byId(world.villagers, id);
        if (v) v.hp = Math.max(1, v.hp - 3);
      }
      K.logEvent(world, city, 'ship', `"${s.name}" เสบียงหมด ลูกเรือหิวโหย`, Math.floor(s.x), Math.floor(s.y));
    }
  }
  return fed;
}

// ---------------------------------------------------------------- orders

const inMap = (world, x, y) => Number.isInteger(x) && Number.isInteger(y) && inBounds(world.map, x, y);

/** Validate an order from the player; returns a clean copy or null. */
function cleanOrder(world, city, o, s) {
  switch (o?.kind) {
    case 'moor':
    case 'auto':
    case 'stay':
      return { kind: o.kind };
    case 'move':
    case 'land':
      return inMap(world, o.x, o.y) ? { kind: o.kind, x: o.x, y: o.y } : null;
    case 'guard': {
      const c = inMap(world, o.x, o.y) ? { x: o.x, y: o.y } : homeDock(city) ?? { x: Math.floor(s.x), y: Math.floor(s.y) };
      return { kind: 'guard', x: c.x, y: c.y, r: Math.max(2, Math.min(16, Math.floor(o.r ?? NAVAL.guard.r))) };
    }
    case 'patrol': {
      const route = (o.route ?? []).filter(([x, y]) => inMap(world, x, y)).slice(0, 8);
      return route.length >= 2 ? { kind: 'patrol', route, i: 0 } : null;
    }
    case 'trade': {
      if (shipDef(s).hold <= 0) return null;
      const to = o.cityId && byId(world.cities, o.cityId);
      return to && to !== city ? { kind: 'trade', cityId: to.id } : { kind: 'trade', cityId: 0 };
    }
    default:
      return null;
  }
}

/** Player: order ships (ids). A group spreads out around a target point. Returns how many took it. */
export function orderShips(world, city, ids, order) {
  const list = shipsOf(world, city).filter((s) => ids.includes(s.id));
  let n = 0;
  list.forEach((s, k) => {
    const o = cleanOrder(world, city, order, s);
    if (!o) return;
    if (o.kind === 'land' && !s.troops.length) return;
    o.slot = k; // spread out in a group
    s.order = o;
    s.tradePhase = null;
    s.fishAt = null;
    s.path = [];
    s.phase = s.phase === 'moored' ? 'moored' : 'hold';
    s.waitT = 0;
    s.warned = false;
    n++;
  });
  return n;
}

/** Player: ships out of their fleets into a new one (named in order). Returns the fleet. */
export function createFleet(world, city, ids) {
  const own = new Set(shipsOf(world, city).map((s) => s.id));
  ids = ids.filter((id) => own.has(id));
  if (!ids.length) return null;
  city.fleets ??= [];
  for (const f of city.fleets) f.ids = f.ids.filter((id) => !ids.includes(id));
  city.fleets = city.fleets.filter((f) => f.ids.length);
  city.fleetNo = (city.fleetNo ?? 0) + 1;
  const f = { id: world.nextId++, name: `กองเรือ ${city.fleetNo}`, ids: [...ids] };
  city.fleets.push(f);
  return f;
}
export function disbandFleet(city, id) {
  city.fleets = (city.fleets ?? []).filter((f) => f.id !== id);
}

// ---------------------------------------------------------------- sailing

/** Steer s to sea tile (tx, ty); false if there is no way. */
function sailTo(world, s, tx, ty) {
  const sx = Math.floor(s.x), sy = Math.floor(s.y);
  if (sx === tx && sy === ty) {
    s.path = [];
    return true;
  }
  const path = seaPath(world, sx, sy, toTile(tx, ty));
  if (!path) return false;
  s.path = path.slice(1);
  s.phase = 'sail';
  return true;
}

function moveAlong(s, dt) {
  let budget = shipDef(s).speed * dt;
  while (budget > 0 && s.path.length) {
    const [cx, cy] = s.path[0];
    const tx = cx + 0.5, ty = cy + 0.5;
    const d = dist(tx - s.x, ty - s.y);
    if (Math.abs(tx - s.x) > 1e-3 || Math.abs(ty - s.y) > 1e-3) s.dir = tx - s.x - (ty - s.y) >= 0 ? 1 : -1; // screen right or left
    if (d <= budget) {
      s.x = tx;
      s.y = ty;
      budget -= d;
      s.path.shift();
    } else {
      s.x += ((tx - s.x) / d) * budget;
      s.y += ((ty - s.y) / d) * budget;
      budget = 0;
    }
  }
  return !s.path.length;
}

/** Spread a group's targets: slot k takes the k-th nearest free sea tile around (x, y). */
function slotNear(world, x, y, k = 0) {
  const out = [];
  for (let r = 0; r <= 4 && out.length <= k; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (isSea(world, x + dx, y + dy)) out.push({ x: x + dx, y: y + dy });
    }
  }
  return out[Math.min(k, out.length - 1)] ?? nearestSea(world, x, y, 12);
}

/** Where a ship lies to land troops or trade at a city: the sea tile by a coast nearest (x, y). */
function beachNear(world, x, y, r = NAVAL.landing.reach) {
  return nearestSea(world, x, y, r, (sx, sy) => touchesLand(world, sx, sy));
}

/** The best trading partner: another player's city (a city of another player, by trade value), or null. */
export function partnersOf(world, city) {
  return world.cities.filter((c) => c !== city && (c.player ?? 0) !== (city.player ?? 0) && !atWar(world, c.player ?? 0, city.player ?? 0));
}
function quayOf(world, to, s) {
  const reg = seaRegion(world, Math.floor(s.x), Math.floor(s.y));
  const dock = harborOf(to)?.dock;
  if (dock && seaRegion(world, dock.x, dock.y) === reg) {
    const q = slotNear(world, dock.x, dock.y, (s.slot ?? 0) % 4);
    if (q && seaRegion(world, q.x, q.y) === reg) return { ...q, quay: 'harbor' };
  }
  const b = nearestSea(world, to.hall.x, to.hall.y, 30, (x, y) => seaRegion(world, x, y) === reg && touchesLand(world, x, y));
  return b ? { ...b, quay: 'beach' } : null; // no harbor (or none on this sea): lie off the beach and carry the goods up
}
const sellPrice = (to, k) => NAVAL.trade.price[k] * Math.max(0.5, Math.min(1.5, 1.5 - (to.res[k] ?? 0) / K.storageCap(to)));

/** Load what we can spare and `to` can store, the best-paying goods first. */
function loadCargo(world, city, s, to) {
  const cap = K.storageCap(city);
  let room = shipDef(s).hold - Object.values(s.cargo).reduce((a, b) => a + b, 0);
  const goods = [...NAVAL.trade.goods].sort((a, b) => sellPrice(to, b) - sellPrice(to, a));
  for (const k of goods) {
    if (room <= 0) break;
    const wants = Math.max(0, K.storageCap(to) - (to.res[k] ?? 0));
    const n = Math.max(0, Math.min(room, wants, Math.floor((city.res[k] ?? 0) - (k === 'silver' ? 4 : cap * NAVAL.trade.keep))));
    if (!n) continue;
    K.spend(city, k, n);
    s.cargo[k] = (s.cargo[k] ?? 0) + n;
    room -= n;
  }
  return Object.keys(s.cargo).length > 0;
}

/** Sell the cargo at city `to`: they pay from their treasury at their price, for what their stores can take. */
function sellCargo(world, city, s, to) {
  const sold = [];
  let gold = 0;
  for (const [k, n0] of Object.entries(s.cargo)) {
    const p = sellPrice(to, k);
    const fits = k === 'gold' ? n0 : Math.max(0, K.storageCap(to) - (to.res[k] ?? 0));
    const affordable = Math.floor(Math.max(0, to.res.gold) / p);
    const n = Math.min(n0, fits, affordable);
    if (n <= 0) continue;
    const pay = Math.floor(n * p);
    K.spend(to, 'gold', pay);
    K.gain(to, k, n);
    gold += pay;
    s.cargo[k] -= n;
    if (!s.cargo[k]) delete s.cargo[k];
    sold.push(`${K.RES_NAME[k] ?? k} ${n}`);
  }
  s.gold += gold;
  const x = Math.floor(s.x), y = Math.floor(s.y);
  if (sold.length) {
    K.logEvent(world, to, 'ship', `เรือสินค้า "${s.name}" จาก ${city.name} ขาย ${sold.join(' ')} ได้ทอง ${gold}`, x, y);
    K.logEvent(world, city, 'trade', `"${s.name}" ขายของที่ ${to.name}: ${sold.join(' ')} ได้ทอง ${gold}`, x, y);
    K.noteTrade?.(world, city, to);
  } else K.logEvent(world, city, 'ship', `"${s.name}" ขายของที่ ${to.name} ไม่ได้ (ไม่มีทองหรือที่เก็บ)`, x, y);
}

/** Back at the home berth: cargo left over and the takings go into the store. */
function unload(world, city, s) {
  if (s.gold) {
    K.gain(city, 'gold', s.gold);
    s.gold = 0;
  }
  for (const [k, n] of Object.entries(s.cargo)) K.gain(city, k, n);
  s.cargo = {};
  if (s.fishLoad) {
    K.gain(city, 'food', s.fishLoad);
    s.fishLoad = 0;
  }
}

// ---------------------------------------------------------------- the ship's brain

function goHomeBerth(world, city, s) {
  const b = berthFor(world, city, s);
  if (!b) return false;
  if (Math.floor(s.x) === b.x && Math.floor(s.y) === b.y) {
    s.phase = 'moored';
    s.path = [];
    unload(world, city, s);
    if (s.tradePhase === 'back') {
      s.tradePhase = null;
      s.restUntil = world.time + NAVAL.trade.rest * K.DAY;
    }
    return true;
  }
  if (!sailTo(world, s, b.x, b.y)) {
    s.phase = 'hold';
    s.waitT = 3;
    return false;
  }
  s.homeward = true;
  return true;
}

function fishSpot(world, city, s) {
  const m = world.map;
  seaOf(world);
  const home = homeDock(city) ?? { x: Math.floor(s.x), y: Math.floor(s.y) };
  const taken = new Set((world.ships ?? []).filter((o) => o !== s && o.fishAt).map((o) => o.fishAt));
  let best = null, bd = Infinity;
  const R = NAVAL.fish.reach;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const x = home.x + dx, y = home.y + dy;
    if (!inBounds(m, x, y) || !isSea(world, x, y)) continue;
    const i = idx(m, x, y);
    if (m.fish[i] < 2 || taken.has(i)) continue;
    const d = dist(x - s.x, y - s.y) + dist(dx, dy) * 0.5;
    if (d < bd) { bd = d; best = { x, y, i }; }
  }
  return best;
}

function thinkFish(world, city, s) {
  const def = shipDef(s);
  const hour = K.clock(world).hour;
  if ((s.fishLoad ?? 0) >= def.hold || K.isBedTime(hour) || !K.isWorkTime(hour)) {
    s.fishAt = null;
    return goHomeBerth(world, city, s);
  }
  if (s.fishAt !== null && s.fishAt !== undefined && world.map.fish[s.fishAt] >= 1) {
    const x = s.fishAt % world.map.w, y = (s.fishAt / world.map.w) | 0;
    if (Math.floor(s.x) === x && Math.floor(s.y) === y) {
      s.phase = 'fish';
      s.waitT = NAVAL.fish.every;
      return true;
    }
  }
  const spot = fishSpot(world, city, s);
  if (!spot) return goHomeBerth(world, city, s);
  s.fishAt = spot.i;
  if (!sailTo(world, s, spot.x, spot.y)) {
    s.fishAt = null;
    s.phase = 'hold';
    s.waitT = 2;
  }
  return true;
}

function thinkTrade(world, city, s) {
  const o = s.order;
  const to = byId(world.cities, o.cityId) ?? (o.kind === 'auto' || !o.cityId ? bestPartner(world, city, s) : null);
  if (s.tradePhase === 'out' && to) {
    s.phase = 'trade';
    s.waitT = NAVAL.trade.time;
    s.tradeWith = to.id;
    return true;
  }
  if (!atHome(world, city, s) && !s.tradePhase) return goHomeBerth(world, city, s);
  if (s.tradePhase === 'back' || !to) {
    s.tradePhase = null;
    if (!to && !s.warned) {
      s.warned = true;
      K.logEvent(world, city, 'ship', `"${s.name}" ยังไม่มีเมืองของผู้เล่นอื่นให้ไปค้าขาย`, Math.floor(s.x), Math.floor(s.y));
    }
    if (!atHome(world, city, s)) return goHomeBerth(world, city, s);
    s.phase = 'moored';
    s.waitT = 5;
    return true;
  }
  if (world.time < (s.restUntil ?? 0)) {
    s.phase = 'moored';
    s.waitT = 3;
    return true;
  }
  if (!Object.keys(s.cargo).length && !loadCargo(world, city, s, to)) {
    s.phase = 'moored';
    s.waitT = 10; // nothing to sell yet
    return true;
  }
  const q = quayOf(world, to, s);
  if (!q || !sailTo(world, s, q.x, q.y)) {
    s.phase = 'moored';
    s.waitT = 10;
    return true;
  }
  // there and back on this route: too long a voyage is given up; otherwise take food for all of it
  const days = voyageDays(s, s.path.length);
  if (days > NAVAL.maxDays) {
    (s.tooFar ??= []).push(to.id);
    s.path = [];
    s.phase = 'moored';
    s.waitT = 3;
    return true;
  }
  if (o.kind === 'auto' || !o.cityId) {
    s.supplyDays = Math.max(NAVAL.supplyDays, Math.min(NAVAL.maxDays, Math.ceil(days)));
    if (atHome(world, city, s)) stockUp(world, city, s);
  }
  s.tradePhase = 'out';
  return true;
}

/** Days at sea out to a quay LEN tiles of route away and back, with time at the quay. */
export const voyageDays = (s, len) => (2 * len) / (shipDef(s).speed * K.DAY) + 0.5;
/** A trading partner within a voyage's reach as the crow flies (routes wind: × NAVAL.trade.wind). */
export const inTradeReach = (world, a, b, kind = 'merchant') =>
  dist(a.hall.x - b.hall.x, a.hall.y - b.hall.y) * NAVAL.trade.wind <= ((NAVAL.maxDays - 0.5) * NAVAL.ships[kind].speed * K.DAY) / 2;

function bestPartner(world, city, s) {
  let best = null, bv = 0;
  for (const to of partnersOf(world, city)) {
    if (s.tooFar?.includes(to.id) || !inTradeReach(world, city, to, s.kind)) continue;
    if (!quayOf(world, to, s)) continue;
    let v = 0;
    for (const k of NAVAL.trade.goods) v += sellPrice(to, k);
    v /= 1 + dist(to.hall.x - city.hall.x, to.hall.y - city.hall.y) / 40;
    if (v > bv) { bv = v; best = to; }
  }
  return best;
}

function thinkGuard(world, city, s, o) {
  const foe = hostileNear(world, s, NAVAL.guard.sight);
  if (foe) return sailTo(world, s, Math.floor(foe.x), Math.floor(foe.y));
  const rng = rngOf(world);
  for (let t = 0; t < 8; t++) {
    const x = o.x + rng.int(-o.r, o.r), y = o.y + rng.int(-o.r, o.r);
    if (isSea(world, x, y) && sailTo(world, s, x, y)) {
      s.arriveWait = NAVAL.guard.wait[0] + rng.next() * (NAVAL.guard.wait[1] - NAVAL.guard.wait[0]);
      return true;
    }
  }
  s.phase = 'hold';
  s.waitT = 2;
  return false;
}

function thinkLand(world, city, s, o) {
  const spot = beachNear(world, o.x, o.y);
  if (!spot) {
    s.order = { kind: 'stay' };
    K.logEvent(world, city, 'ship', `"${s.name}" หาที่ขึ้นฝั่งใกล้จุดนั้นไม่ได้`, o.x, o.y);
    return false;
  }
  if (Math.floor(s.x) === spot.x && Math.floor(s.y) === spot.y) {
    landTroops(world, city, s, o);
    s.order = { kind: 'stay' };
    s.phase = 'hold';
    return true;
  }
  if (!sailTo(world, s, spot.x, spot.y)) {
    s.order = { kind: 'stay' };
    return false;
  }
  return true;
}

/** Troops step ashore near the ship and spread out around the landing point. */
function landTroops(world, city, s, o) {
  const n = s.troops.length;
  for (const id of [...s.troops]) {
    const v = byId(world.villagers, id);
    if (!v) continue;
    disembark(world, city, v, s);
    v.order = { kind: 'scatter', x: o.x, y: o.y, r: NAVAL.landing.r };
    v.landedFrom = s.id;
  }
  if (n) K.logEvent(world, city, 'army', `"${s.name}" ยกพลขึ้นบก ทหาร ${n} นาย`, o.x, o.y);
}

/** An idle ship picks up its order again. */
function think(world, city, s) {
  const o = s.order ?? (s.order = { kind: 'auto' });
  s.homeward = false;
  if (!crewReady(s)) {
    if (!atHome(world, city, s)) return goHomeBerth(world, city, s);
    s.phase = 'moored';
    s.waitT = 2;
    return;
  }
  if (atHome(world, city, s)) {
    stockUp(world, city, s);
    if (world.villagers.some((v) => v.boarding === s.id)) { // someone is on the way aboard: wait for them
      s.phase = 'moored';
      s.waitT = 1;
      return;
    }
  }
  // short of food for a day at sea: home (an order to stay put or to moor is kept)
  if (!atHome(world, city, s) && perDay(s) && s.supplies < perDay(s) && !['moor', 'stay'].includes(o.kind) && !(o.kind === 'auto' && ['fishing', 'boat'].includes(s.kind))) {
    if (!s.warned) {
      s.warned = true;
      K.logEvent(world, city, 'ship', `"${s.name}" เสบียงใกล้หมด กลับท่าเรือ`, Math.floor(s.x), Math.floor(s.y));
    }
    return goHomeBerth(world, city, s);
  }
  switch (o.kind) {
    case 'moor':
      if (!atBerth(world, city, s)) return goHomeBerth(world, city, s);
      s.phase = 'moored';
      unload(world, city, s);
      s.waitT = 2;
      return;
    case 'stay':
      s.phase = 'hold';
      s.waitT = 2;
      return;
    case 'move': {
      const t = slotNear(world, o.x, o.y, o.slot ?? 0);
      if (!t || (Math.floor(s.x) === t.x && Math.floor(s.y) === t.y) || !sailTo(world, s, t.x, t.y)) s.order = { kind: 'stay' };
      return;
    }
    case 'patrol': {
      const [x, y] = o.route[o.i % o.route.length];
      o.i = (o.i + 1) % o.route.length;
      const t = slotNear(world, x, y, o.slot ?? 0);
      if (!t || !sailTo(world, s, t.x, t.y)) { s.phase = 'hold'; s.waitT = 1; }
      return;
    }
    case 'guard':
      return thinkGuard(world, city, s, o);
    case 'land':
      return thinkLand(world, city, s, o);
    case 'trade':
      return thinkTrade(world, city, s);
    case 'auto':
    default:
      if (s.kind === 'fishing' || s.kind === 'boat') return thinkFish(world, city, s);
      if (s.kind === 'merchant') return thinkTrade(world, city, s);
      if (s.kind === 'warship') {
        const d = homeDock(city);
        if (!d) { s.phase = 'moored'; s.waitT = 5; return; }
        return thinkGuard(world, city, s, { x: d.x, y: d.y, r: NAVAL.guard.r });
      }
  }
}

// ---------------------------------------------------------------- war at sea (players at war; none yet)

const playerOf = (world, s) => byId(world.cities, s.cityId)?.player ?? 0;
/** Two players at war (world.wars holds [a, b] pairs; empty until diplomacy exists). */
export const atWar = (world, a, b) => a !== b && (world.wars ?? []).some(([p, q]) => (p === a && q === b) || (p === b && q === a));

function hostileNear(world, s, r) {
  const me = playerOf(world, s);
  let best = null, bd = r;
  for (const o of world.ships ?? []) {
    if (o === s || !atWar(world, me, playerOf(world, o))) continue;
    const d = dist(o.x - s.x, o.y - s.y);
    if (d <= bd) { bd = d; best = o; }
  }
  return best;
}

function fireCannons(world, city, s, dt) {
  const def = shipDef(s);
  if (!def.cannons) return;
  s.reload = Math.max(0, s.reload - dt);
  if (s.reload > 0) return;
  const foe = hostileNear(world, s, NAVAL.cannon.range);
  if (!foe) return;
  s.reload = NAVAL.cannon.reload;
  foe.hp -= NAVAL.cannon.damage * def.cannons;
  world.events.push({ type: 'cannon', cityId: city.id, text: '', x: Math.floor(s.x), y: Math.floor(s.y), tx: foe.x, ty: foe.y, day: world.day, quiet: true });
  if (foe.hp <= 0) sink(world, foe);
}

/** A ship goes down: whoever is aboard is lost unless the shore is a tile away. */
export function sink(world, s) {
  const city = byId(world.cities, s.cityId);
  world.ships.splice(world.ships.indexOf(s), 1);
  if (!city) return;
  for (const f of city.fleets ?? []) f.ids = f.ids.filter((id) => id !== s.id);
  const shore = touchesLand(world, Math.floor(s.x), Math.floor(s.y));
  for (const id of [...s.crew, ...s.troops]) {
    const v = byId(world.villagers, id);
    if (!v) continue;
    if (shore) disembark(world, city, v, s);
    else K.killVillager(world, city, v);
  }
  K.logEvent(world, city, 'ship', `เรือ "${s.name}" อับปาง`, Math.floor(s.x), Math.floor(s.y));
}

// ---------------------------------------------------------------- step

export function stepShips(world, dt) {
  for (const s of [...(world.ships ?? [])]) {
    const city = byId(world.cities, s.cityId);
    if (!city) continue;
    fireCannons(world, city, s, dt);
    for (const id of [...s.crew, ...s.troops]) { // people aboard move with the ship
      const v = byId(world.villagers, id);
      if (v) { v.x = s.x; v.y = s.y; }
    }
    switch (s.phase) {
      case 'sail':
        if (s.order?.kind === 'guard' || (s.order?.kind === 'auto' && s.kind === 'warship')) {
          const foe = hostileNear(world, s, NAVAL.cannon.range - 1);
          if (foe) { s.path = []; s.phase = 'hold'; s.waitT = 1; break; } // in range: hold and fire
        }
        if (moveAlong(s, dt)) {
          if (s.homeward && atBerth(world, city, s)) {
            s.phase = 'moored';
            s.homeward = false;
            unload(world, city, s);
            if (s.tradePhase === 'back') {
              s.tradePhase = null;
              s.restUntil = world.time + NAVAL.trade.rest * K.DAY;
            }
            s.waitT = 1;
          } else {
            s.phase = 'hold';
            s.waitT = s.arriveWait ?? 0.2;
            s.arriveWait = 0;
          }
        }
        break;
      case 'fish': {
        s.waitT -= dt;
        if (s.waitT > 0) break;
        const m = world.map;
        const i = s.fishAt;
        const def = shipDef(s);
        if (i === null || i === undefined || m.fish[i] < 1) { s.phase = 'hold'; s.waitT = 0; break; }
        const n = Math.min(def.fish, m.fish[i], def.hold - (s.fishLoad ?? 0));
        m.fish[i] -= n;
        s.fishLoad = (s.fishLoad ?? 0) + n;
        for (const id of s.crew) { const v = byId(world.villagers, id); if (v) v.xp += 0.2; }
        if (s.fishLoad >= def.hold || m.fish[i] < 1 || K.isBedTime(K.clock(world).hour)) { s.phase = 'hold'; s.waitT = 0; }
        else s.waitT = NAVAL.fish.every;
        break;
      }
      case 'trade': {
        s.waitT -= dt;
        if (s.waitT > 0) break;
        const to = byId(world.cities, s.tradeWith);
        if (to) sellCargo(world, city, s, to);
        s.tradePhase = 'back';
        s.tradeWith = null;
        goHomeBerth(world, city, s);
        break;
      }
      case 'moored':
      case 'hold':
      default:
        s.waitT -= dt;
        if (s.waitT <= 0) think(world, city, s);
    }
  }
}

/** Plan tick (every 2 s): call crews, refill supplies at home. */
export function stepNavy(world, city) {
  callCrew(world, city);
}

/** Day end: fish come back. */
export function navalEndOfDay(world) {
  const m = world.map;
  if (!m.fish) return;
  for (let i = 0; i < m.fish.length; i++) {
    if (!m.sea[i]) continue;
    m.fish[i] = Math.min(m.fishMax[i], m.fish[i] + NAVAL.fish.regrow);
  }
}

/** Daily gold for the ships (added to the city's upkeep bill). */
export const shipUpkeep = (world, city) => shipsOf(world, city).reduce((n, s) => n + shipDef(s).upkeep, 0);

// ---------------------------------------------------------------- stats for the UI

export function navalStats(world, city) {
  const ships = shipsOf(world, city).map((s) => {
    const def = shipDef(s);
    const fleet = (city.fleets ?? []).find((f) => f.ids.includes(s.id));
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      kindName: def.name,
      hp: Math.round(s.hp),
      maxHp: def.hp,
      crew: s.crew.length,
      needCrew: def.crew,
      troops: s.troops.length,
      maxTroops: def.troops,
      supplies: Math.floor(s.supplies),
      supplyDays: s.supplyDays,
      daysLeft: Number.isFinite(daysLeft(s)) ? Math.floor(daysLeft(s) * 10) / 10 : null,
      cargo: { ...s.cargo, ...(s.fishLoad ? { food: s.fishLoad } : {}) },
      order: s.order?.kind ?? 'auto',
      state: !crewReady(s) ? 'crew' : s.phase,
      home: atHome(world, city, s),
      fleet: fleet?.id ?? null,
      tradeWith: s.order?.cityId ?? null,
    };
  });
  return {
    harbor: hasDone(city, 'harbor'),
    harborPlanned: has(city, 'harbor'),
    shipyard: hasDone(city, 'shipyard'),
    coast: !!(has(city, 'harbor') || findCoastSpot(world, city)),
    queue: (city.shipQueue ?? []).map((o) => ({ kind: o.kind, name: NAVAL.ships[o.kind].name, progress: o.progress, build: NAVAL.ships[o.kind].build })),
    ships,
    fleets: (city.fleets ?? []).map((f) => ({ id: f.id, name: f.name, ids: [...f.ids] })),
    partners: partnersOf(world, city).map((c) => ({ id: c.id, name: c.name, harbor: hasDone(c, 'harbor') })),
    upkeep: shipUpkeep(world, city),
    kinds: SHIP_KINDS.map((kind) => {
      const why = whyNotShip(world, city, kind);
      const d = NAVAL.ships[kind];
      return { kind, name: d.name, cost: { ...d.cost }, crew: d.crew, ok: !why, why };
    }),
    shipwrights: world.villagers.filter((v) => v.cityId === city.id && v.job === 'shipwright').length,
    sailors: world.villagers.filter((v) => v.cityId === city.id && v.aboard && !v.soldier).length,
  };
}
