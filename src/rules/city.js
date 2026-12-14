// City development sim: villagers gather, build and grow their city on their own.
// Plain module, no Phaser: the scene reads this state, draws it and calls stepWorld().
import { dist } from './iso.js';
import { Rng } from './rng.js';
import { generateMap, T, idx, inBounds, NODE_AMOUNT, WORLD } from './mapgen.js';
import { scratch, astar } from './path.js';
import { bindFog, stepFog, fogOf } from './fog.js';
import { bindKing, stepKings, crownKing, kingsEndOfDay } from './king.js';
import { stepShots, stepZones, stepAllies, stepStatuses, stepCorpses } from './skills.js';
import { bindDungeon, stepDungeons, dungeonEndOfDay, outsideStep, mobFell, sendToPenalty } from './dungeon.js';
import { bindRoads, tread, roadSpeed, roadsEndOfDay, setRoad, STONE, ROADS } from './roads.js';
import { bindKingdom, govern, kingdomEndOfDay, noteTrade, countLoss, countPlunder, diplomacyStats, foreignStats } from './kingdom.js';
import { townName, personName } from './names.js';
import { bindColony, colonyEndOfDay, stepUprising, tributeMood, colonyStats } from './colony.js';
import {
  bindAnimals, spawnWildlife, stepAnimals, animalsEndOfDay, animalScores, findAnimalWork, arriveAtAnimal, workOnAnimal,
  penAnimal, dropAnimal, maybeRide, dismount, huntBear, wantPen, findPenSpot, growPens, animalStats, ANIMAL, SPECIES, penName,
  newAnimal, walkPath, hurt,
} from './animals.js';
import { seasonField, weatherWalk, seasonEndOfDay, seasonStats } from './seasons.js';
import { bindEvents, eventsEndOfDay, stepEvents, banditStep, banditFell, douse, fieldYield, sickSpeed, eventStats } from './events.js';
import { bindNaval, wantNaval, planNaval, dockFor, navalScores, shipyardFor, shipwrightWork, stepBoarding, feedAtSea, stepShips, stepNavy, navalEndOfDay, leaveShip, shipUpkeep, navalStats } from './naval.js';
import {
  bindMilitary, ARMY, INDUSTRY, upkeepOf, isSoldier, soldiersOf, armyBeds, payUpkeep, armyMood, armyEndOfDay, industryScores, scanVeins, isMineTarget, digOre, silverRite, silverForSale,
  wantIndustry, craft, takeTool, toolLoad, toolSpeed, hitPower, wantBarracks, planBarracks, barracksFor, stepArmy, soldierThink,
  stepSoldier, leaveArmy, armyStats, climbDown,
} from './military.js';

export const TICK = 0.1; // seconds per sim step (10 Hz)
const CITY_GAP = 22; // tiles between town halls when a world has several towns
export const WORLD_TOWNS = 7; // the most player towns on one map; a continent map spaces sites for this many
export const DAY = 120; // seconds per in-game day (a day starts at 06:00)
export const WALK_SPEED_FOREST = 0.65; // speed factor under the trees
export const WALK_SPEED = 2; // tiles per second
/** The daily routine, in in-game hours. */
export const HOURS = { workStart: 6, workEnd: 19, bed: 21, wake: 5 };
export const CARRY = 5;
export const SEARCH_RADIUS = 24; // BFS steps a villager will walk for work
export const WADE_SPEED = 0.45; // speed factor wading a river ford (rivers on big maps are shallow enough to cross)
/** Construction: builders walk at most REACH steps from the hall; a site with no work for STALL s is given up. */
export const SUBURB = { types: ['house', 'farm', 'paddy', 'storehouse'], depth: 4 }; // tiles past the wall
export const SITE = { reach: 60, stall: 180, refund: 0.5, skipDays: 10, farWood: 48 };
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
  { key: 'capital', name: 'เมืองหลวง', radius: 13, houses: 28, pop: 80, need: ['market', 'church'] },
  { key: 'kingdom', name: 'อาณาจักร', radius: 16, houses: 45, pop: 140, need: ['market', 'church'], colonies: 1 },
];
/** Halls of other towns must stay this many tiles past both towns' radii for a town to grow into the next level. */
export const LEVEL_ROOM = 2;

// upkeep: gold paid every day for each finished building (wall pieces add up, then the bill is rounded)
export const BUILDINGS = {
  hall: { name: 'ศาลากลาง', cost: {}, buildTime: 0, housing: 4, upkeep: 0 },
  house: { name: 'บ้าน', cost: { wood: 30 }, buildTime: 12, housing: 4, upkeep: 1 },
  farm: { name: 'ไร่', cost: { wood: 20 }, buildTime: 8, food: 24, upkeep: 1 },
  // a rice paddy: only within WORLD.paddyReach tiles of a river; harvests PADDY.speed times as fast as a farm
  paddy: { name: 'นาข้าว', cost: { wood: 25 }, buildTime: 10, food: 36, upkeep: 1 },
  market: { name: 'ตลาด', cost: { wood: 30, stone: 20 }, buildTime: 15, gold: 20, minLevel: 1, upkeep: 2 },
  storehouse: { name: 'คลังสินค้า', cost: { wood: 40, stone: 10 }, buildTime: 14, storage: 100, upkeep: 1 },
  church: { name: 'โบสถ์หิน', cost: { stone: 120, wood: 40, gold: 60 }, buildTime: 40, happy: 10, minLevel: 1, upkeep: 4 },
  pen: { name: 'คอกสัตว์', cost: ANIMAL.pen.cost, buildTime: ANIMAL.pen.buildTime, upkeep: 1 }, // size and kind per pen (animals.js)
  smelter: { name: 'โรงหลอมแร่', cost: { wood: 40, stone: 30 }, buildTime: 16, minLevel: 1, upkeep: 3 },
  smithy: { name: 'โรงตีเหล็ก', cost: { wood: 40, stone: 20 }, buildTime: 16, minLevel: 1, upkeep: 3 },
  harbor: { name: 'ท่าเรือ', cost: { wood: 60, stone: 20 }, buildTime: 20, minLevel: 1, upkeep: 2 }, // on the coast, with a dock (naval.js)
  shipyard: { name: 'อู่ต่อเรือ', cost: { wood: 80, stone: 30 }, buildTime: 24, minLevel: 1, upkeep: 3 },
  barracks: { name: 'ค่ายทหาร', cost: ARMY.barracks.cost, buildTime: ARMY.barracks.buildTime, upkeep: 4 }, // grows with the army (military.js)
  // the town wall: one piece per tile on the territory edge (see wallRing)
  wall: { name: 'กำแพง', cost: { stone: 6 }, buildTime: 3, wall: true, upkeep: 0.1 },
  gate: { name: 'ประตูเมือง', cost: { stone: 20, wood: 10, gold: 10 }, buildTime: 10, wall: true, upkeep: 1 },
  tower: { name: 'หอคอย', cost: { stone: 30 }, buildTime: 12, wall: true, upkeep: 1 },
};

export const JOBS = {
  wood: { name: 'ตัดไม้', time: 3 },
  stone: { name: 'ขุดหิน', time: 4 },
  food: { name: 'หาอาหาร', time: 2 },
  plant: { name: 'ปลูกป่า', time: 3 },
  herd: { name: 'ต้อนสัตว์', time: 2 },
  hunt: { name: 'ล่าสัตว์', time: 1 },
  smelt: { name: 'หลอมแร่', time: 4 },
  smith: { name: 'ตีเหล็ก', time: 5 },
  mine: { name: 'ขุดแร่', time: 5 },
  shipwright: { name: 'ต่อเรือ', time: 3 },
  sailor: { name: 'ลูกเรือ', time: 0 },
  soldier: { name: 'ทหาร', time: 0 },
  build: { name: 'ก่อสร้าง', time: 0 },
  fire: { name: 'ดับไฟ', time: 2 }, // never chosen: the town calls people to a fire (events.js)
  idle: { name: 'ว่าง', time: 0 },
};

/**
 * Forests: a planted or self-sown sapling grows into a full tree after SAPLING_DAYS. Each day every tree may sow
 * a neighbouring grass tile outside the towns (SPREAD). Foresters plant saplings just outside the territory while
 * fewer than TARGET trees and saplings stand within REACH tiles of the hall beyond the territory edge.
 */
export const PADDY = { speed: 1.5 };

export const FOREST = { saplingDays: 4, spread: 0.03, target: 60, reach: 10, plantBand: 8, perPlanters: 12, wild: 30 };
export const MEALS = 2; // food each villager eats per day
export const WALL_REFUND = 0.5; // share of a torn-down wall's stone that comes back
/** Merchant caravans: one visit every few days once the city has a market; they buy what is above KEEP of the cap. */
// prices are per unit; the sum is rounded down. Silver bars sell above INDUSTRY.silver.keep (military.js).
export const CARAVAN = { every: 4, hour: 8, trade: 10, speed: 1.6, keep: 0.5, max: 60, price: { wood: 0.5, stone: 1, food: 0.5, silver: 12 } };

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

/** cities > 1 founds more towns (other players' stand-ins until multiplayer), far from each other. */
export function createWorld({ seed = 1, w = 48, h = 48, cities = 1, ai = true, hard = true } = {}) {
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
    gates: new Set(), // tile indices of city gates: built, but walkable
    caravans: [],
    ships: [], // naval.js
    wars: [], // [playerA, playerB] pairs at war (kingdom.js)
    hard, // bandits, fire, plague, drought and flood (events.js); false for tests of other things
    ai, // other players' towns govern themselves and keep relations (kingdom.js); false freezes them for tests
    humans: [0], // players that are people: no kingdom AI for their towns
    relations: {}, // 'a:b' -> opinion, war, truce (kingdom.js)
    animals: [], // wild, led, penned and ridden animals (animals.js)
    reserved: new Map(), // tile index -> gatherers heading there
    saplings: new Map(), // tile index -> days of growth left (the tile stays grass until it is a tree)
    cities: [],
    villagers: [],
    kings: [], // each player's own character (king.js)
    events: [], // events since the scene last drained them
    tileChanges: [], // tiles whose look changed (tree cut, bush picked)
  };
  for (let n = 0; n < cities; n++) {
    const site = findCitySite(world);
    if (!site) break;
    foundCity(world, site.x, site.y, 6).player = n;
  }
  spawnWildlife(world);
  return world;
}

export function isWalkable(world, x, y) {
  const m = world.map;
  if (!inBounds(m, x, y)) return false;
  const i = idx(m, x, y);
  if (world.occ[i] && !world.gates.has(i)) return false; // buildings block; a city gate lets people through
  const t = m.tile[i];
  if (t === T.WATER) return !!m.river?.[i]; // the sea is not, a river ford is
  if (t === T.STONE && m.amount[i] > 0) return false; // boulders block; people walk under the trees
  return true;
}

function isBuildable(world, x, y, field = false) {
  const m = world.map;
  if (!isWalkable(world, x, y)) return false;
  const i = idx(m, x, y);
  if (world.occ[i]) return false; // a gate is walkable but taken
  if (m.berries[i] > 0) return false;
  if (m.road?.[i] === STONE) return false; // the player's roads stay roads
  const t = m.tile[i];
  if (t !== T.GRASS && t !== T.SAND && t !== T.DESERT) return false;
  // never build on top of someone, or on the cell they are stepping into
  for (const v of world.villagers) {
    if (Math.floor(v.x) === x && Math.floor(v.y) === y) return false;
    if (v.path.length && v.path[0][0] === x && v.path[0][1] === y) return false;
  }
  // keep a free ring around every building so streets stay open; a field may touch a field beside it in its row
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!(dx || dy) || !inBounds(m, x + dx, y + dy)) continue;
      const o = world.occ[idx(m, x + dx, y + dy)];
      if (o && !(field && !dy && FIELDS.has(buildingType(world, o)))) return false;
    }
  }
  return true;
}

/** Field buildings, laid out in strips along a row. */
export const FIELDS = new Set(['farm', 'paddy']);
/** Town layout: buildings on a street grid of LAYOUT.grid tiles from the hall, fields in strips of up to LAYOUT.strip. */
export const LAYOUT = { grid: 2, strip: 4 };

/** The type of the building with id `id` (any town). */
function buildingType(world, id) {
  for (const c of world.cities) for (const b of c.buildings) if (b.id === id) return b.type;
  return null;
}

function findCitySite(world) {
  const m = world.map;
  if (Math.max(m.w, m.h) >= WORLD.big) return findWorldSite(world);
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
      score -= dist(cx, cy) * 0.5; // prefer the middle of the island
      if (world.cities.some((c) => Math.max(Math.abs(c.hall.x - x), Math.abs(c.hall.y - y)) < CITY_GAP)) continue; // room for each town
      if (!best || score > best.score) best = { x, y, score };
    }
  }
  return best;
}

/** Local land score of a 9 x 9 block around (x, y) (the small-map rule): open land counts most, trees and rock help. */
function siteScore(m, x, y) {
  let score = 0;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const t = m.tile[idx(m, x + dx, y + dy)];
      if (t === T.GRASS || t === T.SAND) score += 2;
      else if (t === T.FOREST || t === T.STONE) score += 1;
      else if (t === T.DESERT) score -= 1;
    }
  }
  return score;
}

/**
 * Town sites on a continent map: sample land, keep sites far from every town already founded (the gap shrinks
 * until one fits), and prefer open land with forest, rock and a river or the sea close by (farms, paddies, ships).
 */
function findWorldSite(world) {
  const m = world.map;
  const rng = (world.siteRng ??= new Rng(world.seed * 4441 + 29));
  const side = Math.max(m.w, m.h);
  const cands = [];
  for (let t = 0; t < 6000 && cands.length < 1500; t++) {
    const x = rng.int(12, m.w - 13), y = rng.int(12, m.h - 13);
    if (m.tile[idx(m, x, y)] !== T.GRASS) continue;
    let score = siteScore(m, x, y);
    if (score < 110) continue;
    let river = 99, sea = 99;
    for (let r = 2; r <= 14 && (river === 99 || sea === 99); r += 2) {
      for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
        if (!inBounds(m, x + dx, y + dy)) continue;
        const i = idx(m, x + dx, y + dy);
        if (m.river[i] && river === 99) river = r;
        else if (m.tile[i] === T.WATER && sea === 99) sea = r;
      }
    }
    if (river < 99) score += 30 - river;
    else if (sea < 99) score += 15 - sea / 2;
    let wood = 0; // forest within 12 tiles (sampled every 2): a town with no trees near stalls for timber
    for (let dy = -12; dy <= 12; dy += 2) for (let dx = -12; dx <= 12; dx += 2) {
      if (inBounds(m, x + dx, y + dy) && m.tile[idx(m, x + dx, y + dy)] === T.FOREST) wood++;
    }
    score += Math.min(wood, 40) * 0.75 - (wood < 6 ? 20 : 0);
    cands.push({ x, y, score });
  }
  const gap0 = side / (Math.sqrt(WORLD_TOWNS) + 0.6);
  for (let gap = gap0; gap >= CITY_GAP; gap *= 0.8) {
    let best = null;
    for (const c of cands) {
      if (world.cities.some((o) => dist(o.hall.x - c.x, o.hall.y - c.y) < gap)) continue;
      if (!best || c.score > best.score) best = c;
    }
    if (best) return best;
  }
  return null;
}

function foundCity(world, x, y, settlers) {
  const rng = world.rng;
  const city = {
    id: world.nextId++,
    name: townName(rng),
    banner: rng.int(0, 5),
    hall: { x, y },
    level: 0,
    res: { food: 30, wood: 20, stone: 0, gold: 0, ore: 0, iron: 0, tools: 0, arms: 0, silverOre: 0, silver: 0, goldOre: 0 },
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
  city.leaderId = city.villagers()[0]?.id ?? 0; // a colony's settlers move in afterwards
  logEvent(world, city, 'found', `ก่อตั้ง${LEVELS[0].name} ${city.name}`, x, y);
  return city;
}

// helper bound per city so callers can ask a city for its people
function cityVillagers(world, city) {
  return world.villagers.filter((v) => v.cityId === city.id);
}

function placeBuilding(world, city, type, x, y, done = false, dir, size) {
  const b = { id: world.nextId++, type, x, y, w: 1, h: 1, done, progress: 0 };
  if (dir) b.dir = dir;
  if (size) Object.assign(b, size); // { w, h, species } for a pen
  city.buildings.push(b);
  for (let j = 0; j < b.h; j++) for (let k = 0; k < b.w; k++) occupy(world, b, x + k, y + j);
  return b;
}

/** Tile (x, y) becomes part of building b. */
function occupy(world, b, x, y) {
  const i = idx(world.map, x, y);
  world.occ[i] = b.id;
  world.saplings.delete(i); // a young tree in the way is dug up
  if (b.type === 'gate') world.gates.add(i);
  else {
    if (world.map.road?.[i]) setRoad(world, x, y, 0); // a building takes the path's tile
    blockTile(world, x, y);
  }
}

/** Building b covers tile (x, y). */
export const covers = (b, x, y) => x >= b.x && y >= b.y && x < b.x + (b.w ?? 1) && y < b.y + (b.h ?? 1);

/** A site of w x h at (x, y) that builders can walk to from the hall, and not one given up lately. */
export function reachable(world, city, x, y, w = 1, h = 1) {
  const skip = city.skip?.get(`${x},${y}`);
  if (skip !== undefined && world.day < skip) return false;
  const box = { x, y, w, h };
  return !!bfs(world, city.hall.x, city.hall.y, (gx, gy) => covers(box, gx, gy), SITE.reach);
}

/** A site nobody has worked on for SITE.stall seconds (out of reach, walled off): give it up, half the cost back. */
function checkStall(world, city, dt) {
  const s = site(city);
  if (!s) return;
  if (s.progress !== s.lastProgress) {
    s.lastProgress = s.progress;
    s.stallT = 0;
    return;
  }
  if (!isWorkTime(clock(world).hour)) return; // nights do not count
  s.stallT = (s.stallT ?? 0) + dt;
  if (s.stallT < SITE.stall) return;
  const cost = s.type === 'pen' ? ANIMAL.pen.cost : s.type === 'barracks' ? ARMY.barracks.cost : BUILDINGS[s.type].cost;
  for (const [k, n] of Object.entries(cost)) gain(city, k, Math.floor(n * SITE.refund));
  removeBuilding(world, city, s);
  (city.skip ??= new Map()).set(`${s.x},${s.y}`, world.day + SITE.skipDays);
  logEvent(world, city, 'plan', `ยกเลิกการสร้าง${nameOf(s)} (ช่างเดินไปไม่ถึง) ได้ของคืนครึ่งหนึ่ง`, s.x, s.y);
}

function removeBuilding(world, city, b) {
  for (let j = 0; j < b.h; j++) {
    for (let k = 0; k < b.w; k++) {
      const i = idx(world.map, b.x + k, b.y + j);
      world.occ[i] = 0;
      world.gates.delete(i);
    }
  }
  city.buildings.splice(city.buildings.indexOf(b), 1);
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
  if (city.awayLog && city.awayLog.length < 400) city.awayLog.push(e); // its player is away (absence.js)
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
  const { mark, prev, gen } = scratch(m.w * m.h); // stamped, so no map-sized array per call
  const start = idx(m, sx, sy);
  mark[start] = gen;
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
        if (mark[ni] === gen) continue;
        mark[ni] = gen;
        prev[ni] = i;
        next.push(ni);
      }
    }
    frontier = next;
  }
  return null;
}

/**
 * A* on foot to tile (gx, gy) (or next to it when it blocks), for long walks such as march orders across the
 * continent. Same result shape as bfs.
 */
export function landPath(world, sx, sy, gx, gy, maxNodes = 120000) {
  const m = world.map;
  const near = !isWalkable(world, gx, gy);
  return astar({
    W: m.w, H: m.h, sx, sy,
    pass: (x, y) => isWalkable(world, x, y),
    goal: (x, y) => x === gx && y === gy,
    adjacent: near,
    to: { x: gx, y: gy },
    greed: 1.2,
    maxNodes,
  });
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
  return cap + Math.min(armyBeds(city), city.army ? city.villagers().filter(isSoldier).length : 0); // barracks beds in use
}

const countDone = (city, type) => city.buildings.filter((b) => b.done && b.type === type).length;
// the player's orders go up first, then the planner's (it waits while any site is open)
const site = (city) => city.buildings.find((b) => !b.done && b.byPlayer) ?? city.buildings.find((b) => !b.done);

function affordable(city, type) {
  const cost = BUILDINGS[type].cost;
  return Object.entries(cost).every(([k, n]) => city.res[k] >= n);
}

/** Wood, stone or food is nearly at the cap. */
const storeFull = (city) => ['wood', 'stone', 'food'].some((k) => city.res[k] >= storageCap(city) * STORE_FULL);

// ---------------------------------------------------------------- town wall

/**
 * The wall ring at the territory edge (Chebyshev radius r from the hall): a tower on each corner, a gate in the
 * middle of each side (moved along the side to the nearest open land if the middle is water or rock), wall
 * pieces elsewhere. Water and boulders are left as they are: they already keep people out.
 * dir 'x' = the piece runs along tile x (top and bottom sides), 'y' = along tile y.
 */
export function wallRing(world, city, r = LEVELS[city.level].radius) {
  const m = world.map;
  const { x: hx, y: hy } = city.hall;
  const open = (x, y) => {
    if (!inBounds(m, x, y)) return false;
    const i = idx(m, x, y);
    return m.tile[i] !== T.WATER && !(m.tile[i] === T.STONE && m.amount[i] > 0);
  };
  const gates = new Set();
  for (const [sx, sy, ax, ay] of [[0, -r, 1, 0], [0, r, 1, 0], [-r, 0, 0, 1], [r, 0, 0, 1]]) {
    const offsets = [0, 1, -1, 2, -2, 3, -3];
    // a gate already standing on this side stays the gate (a rock mined out later must not open a second one)
    const built = offsets.find((o) => city.buildings.some((b) => b.type === 'gate' && b.x === hx + sx + ax * o && b.y === hy + sy + ay * o));
    for (const o of built !== undefined ? [built] : offsets) {
      if (built !== undefined || open(hx + sx + ax * o, hy + sy + ay * o)) {
        gates.add(`${hx + sx + ax * o},${hy + sy + ay * o}`);
        break;
      }
    }
  }
  const pieces = [];
  // walk the ring in order so the wall grows around the city, not in random spots
  const ring = [];
  for (let d = -r; d < r; d++) ring.push([d, -r]);
  for (let d = -r; d < r; d++) ring.push([r, d]);
  for (let d = r; d > -r; d--) ring.push([d, r]);
  for (let d = r; d > -r; d--) ring.push([-r, d]);
  for (const [dx, dy] of ring) {
    const x = hx + dx, y = hy + dy;
    if (!open(x, y)) continue;
    const corner = Math.abs(dx) === r && Math.abs(dy) === r;
    const dir = Math.abs(dy) === r ? 'x' : 'y';
    const type = corner ? 'tower' : gates.has(`${x},${y}`) ? 'gate' : 'wall';
    pieces.push({ type, x, y, dir });
  }
  // gates first (there is always a way through), then the towers, then the wall
  const order = { gate: 0, tower: 1, wall: 2 };
  return pieces.sort((a, b) => order[a.type] - order[b.type]);
}

/**
 * Tiles reachable on foot from beside the hall, with tile `block` (an index, or -1) treated as solid. The search
 * keeps to a box a few tiles past the wall ring (the pockets that matter are inside it), so it stays small on a
 * continent. Returns { has(x, y) }.
 */
function reachFromHall(world, city, block = -1) {
  const m = world.map;
  const R = LEVELS[city.level].radius + 4;
  const ox = city.hall.x - R, oy = city.hall.y - R, S = 2 * R + 1;
  const seen = new Uint8Array(S * S);
  const inBox = (x, y) => x >= ox && y >= oy && x < ox + S && y < oy + S;
  const at = (x, y) => (y - oy) * S + (x - ox);
  const stack = [];
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const x = city.hall.x + dx, y = city.hall.y + dy;
    if (!isWalkable(world, x, y) || idx(m, x, y) === block) continue;
    seen[at(x, y)] = 1;
    stack.push([x, y]);
  }
  while (stack.length) {
    const [x, y] = stack.pop();
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (!inBox(nx, ny) || !isWalkable(world, nx, ny)) continue;
      if (idx(m, nx, ny) === block || seen[at(nx, ny)]) continue;
      seen[at(nx, ny)] = 1;
      stack.push([nx, ny]);
    }
  }
  return { has: (x, y) => inBox(x, y) && seen[at(x, y)] === 1 };
}

/** A wall piece here would shut off land people can walk to now (a pocket between the ring and rocks or water). */
function wouldSealPocket(world, city, x, y, before) {
  const m = world.map;
  const after = reachFromHall(world, city, idx(m, x, y));
  return DIRS.some(([dx, dy]) => {
    const nx = x + dx, ny = y + dy;
    return inBounds(m, nx, ny) && before.has(nx, ny) && !after.has(nx, ny);
  });
}

/**
 * The next ring piece still to plan: its tile holds no building, nobody stands on it, and it does not seal off
 * a pocket of land (that tile is left open: a gap people walk through, never built).
 */
function nextWallPiece(world, city) {
  const m = world.map;
  let before = null;
  for (const p of wallRing(world, city)) {
    const i = idx(m, p.x, p.y);
    if (world.occ[i]) continue;
    if ((city.skip?.get(`${p.x},${p.y}`) ?? -1) > world.day) continue; // given up lately
    if (world.villagers.some((v) => (Math.floor(v.x) === p.x && Math.floor(v.y) === p.y) || (v.path[0] && v.path[0][0] === p.x && v.path[0][1] === p.y))) continue;
    if (p.type !== 'gate') {
      before ??= reachFromHall(world, city);
      if (wouldSealPocket(world, city, p.x, p.y, before)) continue;
    }
    return p;
  }
  return null;
}

function planWall(world, city) {
  const p = nextWallPiece(world, city);
  if (!p || !affordable(city, p.type)) return false;
  const m = world.map;
  const i = idx(m, p.x, p.y);
  if (world.saplings.delete(i)) world.tileChanges.push({ x: p.x, y: p.y });
  if (m.tile[i] === T.FOREST || m.berries[i] > 0) {
    // clear the trees and bushes under the wall
    world.reserved.delete(i); // gatherers on their way find nothing and come back
    m.tile[i] = T.GRASS;
    m.amount[i] = 0;
    m.berries[i] = 0;
    world.tileChanges.push({ x: p.x, y: p.y });
  }
  for (const [k, n] of Object.entries(BUILDINGS[p.type].cost)) spend(city, k, n);
  if (!city.buildings.some((b) => BUILDINGS[b.type].wall)) logEvent(world, city, 'plan', 'เริ่มสร้างกำแพงเมือง', p.x, p.y);
  placeBuilding(world, city, p.type, p.x, p.y, false, p.dir);
  return true;
}

/** Wall pieces done and planned on the current ring. */
function wallProgress(world, city) {
  const ring = wallRing(world, city);
  const at = new Map(city.buildings.filter((b) => BUILDINGS[b.type].wall).map((b) => [`${b.x},${b.y}`, b]));
  const done = ring.filter((p) => at.get(`${p.x},${p.y}`)?.done).length;
  return { done, total: ring.length };
}

/** On growing past the old ring, tear it down (half its stone back) so the new wall can go up further out. */
function tearDownWall(world, city, r) {
  let back = 0;
  for (const b of [...city.buildings]) {
    if (!BUILDINGS[b.type].wall) continue;
    if (Math.max(Math.abs(b.x - city.hall.x), Math.abs(b.y - city.hall.y)) !== r) continue;
    const stone = BUILDINGS[b.type].cost.stone ?? 0;
    back += b.done ? Math.floor(stone * WALL_REFUND) : stone;
    removeBuilding(world, city, b);
  }
  if (back) {
    gain(city, 'stone', back);
    logEvent(world, city, 'wall', `รื้อกำแพงเก่าเพื่อขยายเมือง ได้หินคืน ${back}`, city.hall.x, city.hall.y);
  }
}

function planConstruction(world, city) {
  if (site(city) || city.broke) return; // short of gold for the upkeep: nothing new goes up
  if (city.autoBuild === false || city.uprising) return; // the player builds this town by hand; nobody builds in a revolt
  const pop = city.villagers().length;
  const cap = housing(city);
  const farms = countDone(city, 'farm') + countDone(city, 'paddy') * (BUILDINGS.paddy.food / BUILDINGS.farm.food);
  const mouths = pop + soldiersOf(world, city).length * (ARMY.meals - MEALS) / MEALS;
  // wishes in priority order; [type, essential, extra]. An essential wish the town cannot pay (even buying) waits
  // for the money; any other is passed over for the next, so one missing resource never stalls the whole town.
  const wishes = [];
  if (pop >= cap - 1) wishes.push(['house', true]);
  if (farms * BUILDINGS.farm.food < mouths && city.res.food < mouths * 6) wishes.push([farmKind(world, city), true]);
  if (wantBarracks(world, city)) wishes.push(['barracks']);
  if (storeFull(city) && city.buildings.filter((b) => b.type === 'storehouse').length < maxStorehouses(city)) wishes.push(['storehouse']);
  if (city.level >= 1 && countDone(city, 'market') === 0) wishes.push(['market']);
  const naval = wantNaval(world, city);
  if (naval) wishes.push([naval]);
  const industry = wantIndustry(world, city);
  if (industry) wishes.push([industry]);
  if (city.level >= 1 && !city.buildings.some((b) => b.type === 'church')) wishes.push(['church']);
  const pen = wantPen(world, city);
  if (pen) wishes.push(['pen', false, pen]);
  const piece = city.level >= 1 && nextWallPiece(world, city);
  if (piece) wishes.push([piece.type, false, 'wall']);
  if (pop >= cap - 4) wishes.push(['house']);
  for (const [want, essential, extra] of wishes) {
    const cost = BUILDINGS[want].cost;
    if (!canPay(city, cost)) buyFor(world, city, cost);
    if (!canPay(city, cost)) {
      if (essential) return;
      continue;
    }
    if (placeWish(world, city, want, extra)) return;
  }
}

// ---------------------------------------------------------------- the player's build menu

/** What the build menu offers, in its order; ONE: at most one of these per town. */
export const BUILD_MENU = ['house', 'farm', 'paddy', 'storehouse', 'market', 'church', 'barracks', 'smelter', 'smithy', 'harbor', 'shipyard'];
const ONE = new Set(['market', 'church', 'smelter', 'smithy', 'harbor', 'shipyard']);

/** Footprint of a building the player places: barracks are ARMY.barracks.size square, the rest one tile. */
export const footprint = (type) => (type === 'barracks' ? ARMY.barracks.size : 1);

/** Why the player may not order `type` at all in this town right now ('' = may). */
export function buildBlock(world, city, type) {
  const def = BUILDINGS[type];
  if (!def || !BUILD_MENU.includes(type)) return 'สร้างไม่ได้';
  if ((def.minLevel ?? 0) > city.level) return `ต้องเป็น${LEVELS[def.minLevel].name}ก่อน`;
  if (ONE.has(type) && city.buildings.some((b) => b.type === type)) return `มี${def.name}แล้ว`;
  if (type === 'storehouse' && city.buildings.filter((b) => b.type === 'storehouse').length >= maxStorehouses(city)) return `คลังเต็มโควตา (${maxStorehouses(city)})`;
  if (type === 'barracks' && city.buildings.filter((b) => b.type === 'barracks').length >= (ARMY.barracks.perLevel[city.level] ?? 1)) return 'ค่ายทหารเต็มโควตาของระดับนี้';
  if (type === 'shipyard' && !city.buildings.some((b) => b.type === 'harbor' && b.done)) return 'ต้องมีท่าเรือก่อน';
  if (city.uprising) return 'เมืองกำลังมีกบฏ';
  return '';
}

/** Where the player may place: the territory (the wall ring and its lane kept free), plus the suburb ring for homes and fields, plus the coast reach for a harbor. */
function inBuildArea(world, city, type, x, y) {
  const r = Math.max(Math.abs(x - city.hall.x), Math.abs(y - city.hall.y));
  const R = LEVELS[city.level].radius;
  const walled = city.level >= 1;
  if (r < 2) return false;
  if (walled && (r === R || r === R + 1)) return false;
  if (type === 'barracks' || type === 'pen') return r <= R - 2; // a free lane inside the wall (camps grow only there or past every wall ring)
  if (r <= R - (walled ? 1 : 0)) return true;
  if (type === 'harbor' || type === 'shipyard') return r <= R + NAVAL_REACH;
  return SUBURB.types.includes(type) && city.level >= 1 && r <= R + SUBURB.depth;
}
const NAVAL_REACH = 8; // = NAVAL.harbor.reach

/** Why (x, y) will not do for the player's `type` ('' = it will). Cost is not checked here. */
export function placeBlock(world, city, type, x, y) {
  const why = buildBlock(world, city, type);
  if (why) return why;
  const n = footprint(type);
  for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    if (!inBuildArea(world, city, type, x + k, y + j)) return 'นอกเขตที่สร้างได้';
    if (!isBuildable(world, x + k, y + j, FIELDS.has(type))) return 'ที่ตรงนี้ไม่ว่าง (ต้องเว้นทางเดินรอบอาคาร)';
    if (!groundFor(world, type, x + k, y + j)) return type === 'paddy' ? 'นาข้าวต้องอยู่ใกล้แม่น้ำ' : 'ไร่ปลูกบนทะเลทรายไม่ได้';
  }
  if (world.cities.some((o) => o !== city && Math.max(Math.abs(o.hall.x - x), Math.abs(o.hall.y - y)) <= LEVELS[o.level].radius + 2)) return 'ใกล้เมืองอื่นเกินไป';
  if ((type === 'harbor' || type === 'shipyard') && !dockFor(world, city, x, y, type)) return type === 'shipyard' ? 'ต้องติดทะเลเดียวกับท่าเรือ' : 'ต้องอยู่ติดทะเล';
  if (!reachable(world, city, x, y, n, n)) return 'ช่างเดินไปไม่ถึง';
  return '';
}

const costOf = (type) => (type === 'barracks' ? ARMY.barracks.cost : BUILDINGS[type].cost);

/** The player orders `type` at (x, y): paid now (buying any shortfall with spare gold), built before the planner's own. Returns '' or why not. */
export function playerBuild(world, city, type, x, y) {
  const why = placeBlock(world, city, type, x, y);
  if (why) return why;
  const cost = costOf(type);
  if (!canPay(city, cost)) buyFor(world, city, cost);
  if (!canPay(city, cost)) {
    const short = Object.entries(cost).filter(([k, n]) => (city.res[k] ?? 0) < n).map(([k, n]) => `${RES_NAME[k]} ${n - Math.floor(city.res[k] ?? 0)}`);
    return `ขาด${short.join(' ')}`;
  }
  for (const [k, n] of Object.entries(cost)) spend(city, k, n);
  const n = footprint(type);
  const extra = type === 'barracks' ? { w: n, h: n } : type === 'harbor' || type === 'shipyard' ? { dock: dockFor(world, city, x, y, type) } : undefined;
  const b = placeBuilding(world, city, type, x, y, false, undefined, extra);
  b.byPlayer = true;
  logEvent(world, city, 'plan', `เริ่มสร้าง${BUILDINGS[type].name} (สั่งเอง)`, x, y);
  return '';
}

/** The build menu for one town: each entry's cost and whether it can be ordered now. */
export function buildMenu(world, city) {
  const menu = BUILD_MENU.map((type) => ({ type, name: BUILDINGS[type].name, cost: costOf(type), size: footprint(type), block: buildBlock(world, city, type), afford: canPay(city, costOf(type)) }));
  menu.push({ type: 'road', name: 'ถนนหิน', cost: { ...ROADS.cost }, size: 1, block: city.uprising ? 'เมืองกำลังมีกบฏ' : '', afford: canPay(city, ROADS.cost), road: true });
  return menu;
}

/** The player's own orders still waiting, and whether the planner may build too. */
export function setAutoBuild(city, on) {
  city.autoBuild = !!on;
}

/** Put up what the planner chose; false when there is no spot for it. */
function placeWish(world, city, want, extra) {
  if (want === 'barracks') return planBarracks(world, city);
  if (want === 'harbor' || want === 'shipyard') return planNaval(world, city, want);
  if (want === 'pen') return planPen(world, city, extra);
  if (extra === 'wall') return planWall(world, city);
  // the edge of the territory is kept free for the wall once the city has one; when the inside is full, houses,
  // fields and stores go up in a suburb ring outside the wall (inside the next level's territory)
  const radius = LEVELS[city.level].radius - (city.level >= 1 ? 1 : 0);
  const { x: hx, y: hy } = city.hall;
  const suburb = SUBURB.types.includes(want) && city.level >= 1 ? LEVELS[city.level].radius + SUBURB.depth : radius;
  const field = FIELDS.has(want);
  const ok = (dx, dy) => {
    const r = Math.max(Math.abs(dx), Math.abs(dy));
    if (r < 2 || r > suburb || (r > radius && r <= LEVELS[city.level].radius + 1)) return false; // the wall ring and the lane outside it
    if (!isBuildable(world, hx + dx, hy + dy, field) || !groundFor(world, want, hx + dx, hy + dy)) return false;
    if (r > radius && world.cities.some((o) => o !== city && Math.max(Math.abs(o.hall.x - hx - dx), Math.abs(o.hall.y - hy - dy)) <= LEVELS[o.level].radius + 2)) return false;
    return reachable(world, city, hx + dx, hy + dy);
  };
  const put = (dx, dy) => {
    for (const [k, n] of Object.entries(BUILDINGS[want].cost)) spend(city, k, n);
    placeBuilding(world, city, want, hx + dx, hy + dy);
    logEvent(world, city, 'plan', `เริ่มสร้าง${BUILDINGS[want].name}`, hx + dx, hy + dy);
    return true;
  };
  const G = LAYOUT.grid;
  const onGrid = (dx, dy) => dx % G === 0 && dy % G === 0;
  if (field) {
    // 1. lengthen a strip of fields along its row, up to LAYOUT.strip
    for (const b of city.buildings) {
      if (!FIELDS.has(b.type)) continue;
      for (const sx of [1, -1]) {
        let n = 1;
        for (let x = b.x - sx; city.buildings.some((o) => FIELDS.has(o.type) && o.x === x && o.y === b.y); x -= sx) n++;
        if (n >= LAYOUT.strip || city.buildings.some((o) => o.x === b.x + sx && o.y === b.y)) continue;
        if (ok(b.x + sx - hx, b.y - hy)) return put(b.x + sx - hx, b.y - hy);
      }
    }
    // 2. start a new strip on a grid row, from the edge of the town inward: fields ring the houses
    const rings = [];
    for (let r = radius; r >= 2; r--) rings.push(r);
    for (let r = LEVELS[city.level].radius + 2; r <= suburb; r++) rings.push(r);
    // where the row has room for the whole strip first, then for part of one, then anywhere on the grid
    const room = (dx, dy) => Math.max(...[1, -1].map((sx) => {
      let k = 1;
      while (k < LAYOUT.strip && ok(dx + sx * k, dy)) k++;
      return k - 1;
    }));
    for (const need of [LAYOUT.strip - 1, 1, 0]) {
      for (const r of rings) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === r && onGrid(dx, dy) && ok(dx, dy) && (need === 0 || room(dx, dy) >= need)) return put(dx, dy);
        }
      }
    }
  }
  // houses and the rest: grid spots from the hall outward, then anywhere that fits
  for (const grid of [true, false]) {
    for (let r = 2; r <= suburb; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || (grid && !onGrid(dx, dy))) continue;
          if (ok(dx, dy)) return put(dx, dy);
        }
      }
    }
  }
  return false;
}

const canPay = (city, cost) => Object.entries(cost).every(([k, n]) => (city.res[k] ?? 0) >= n);

/**
 * Buying from traders: a town short of wood, stone, food or iron buys the shortfall with gold it can spare
 * (above a reserve of a few days' upkeep), at most MARKET.perDay units a day; dearer without a market of its own.
 */
export const MARKET = { buy: { wood: 1.5, stone: 2, food: 1.5, iron: 6 }, noMarket: 1.5, perDay: 120, reserve: 60, reserveDays: 3 };
export function goldToSpare(world, city) {
  const bill = upkeepOf(world, city).total;
  return Math.max(0, city.res.gold - Math.max(MARKET.reserve, bill * MARKET.reserveDays));
}
export function buyFor(world, city, cost) {
  const mult = countDone(city, 'market') ? 1 : MARKET.noMarket;
  const bought = [];
  let paid = 0;
  for (const [k, n] of Object.entries(cost)) {
    const price = MARKET.buy[k];
    const short = n - (city.res[k] ?? 0);
    if (!price || short <= 0) continue;
    if (city.boughtDay !== world.day) { city.boughtDay = world.day; city.bought = 0; }
    const p = price * mult;
    const q = Math.min(short, MARKET.perDay - city.bought, Math.floor(goldToSpare(world, city) / p), storageCap(city) - (city.res[k] ?? 0));
    if (q <= 0 || q < short) continue; // buy the whole shortfall or nothing
    const g = Math.ceil(q * p);
    spend(city, 'gold', g);
    gain(city, k, q);
    city.bought += q;
    paid += g;
    bought.push(`${RES_NAME[k]} ${q}`);
  }
  if (bought.length) logEvent(world, city, 'buy', `ซื้อ${bought.join(' ')} จากพ่อค้า จ่ายทอง ${paid}`, city.hall.x, city.hall.y);
  return bought.length > 0;
}

export function riverDist(map, x, y, max = WORLD.paddyReach) {
  for (let r = 1; r <= max; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !inBounds(map, x + dx, y + dy)) continue;
        if (map.river[idx(map, x + dx, y + dy)]) return r;
      }
    }
  }
  return max + 1;
}

/** Ground rules on top of isBuildable: a paddy needs a river close by, a farm will not grow in the desert. */
function groundFor(world, type, x, y) {
  const m = world.map;
  if (type === 'paddy') return riverDist(m, x, y) <= WORLD.paddyReach;
  if (type === 'farm') return m.tile[idx(m, x, y)] !== T.DESERT;
  return true;
}

/** A paddy when the territory has a free spot by a river (worth waiting a little wood for), else a farm. */
function farmKind(world, city) {
  const radius = LEVELS[city.level].radius - (city.level >= 1 ? 1 : 0);
  const { x: hx, y: hy } = city.hall;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 2) continue;
      if (isBuildable(world, hx + dx, hy + dy) && groundFor(world, 'paddy', hx + dx, hy + dy)) return 'paddy';
    }
  }
  return 'farm';
}

function planPen(world, city, species) {
  const spot = findPenSpot(world, city);
  if (!spot) return false;
  for (const [k, n] of Object.entries(BUILDINGS.pen.cost)) spend(city, k, n);
  const n = ANIMAL.pen.size;
  placeBuilding(world, city, 'pen', spot.x, spot.y, false, undefined, { w: n, h: n, species });
  logEvent(world, city, 'plan', `เริ่มสร้าง${penName(species)}`, spot.x, spot.y);
  return true;
}

/** A building's display name (a pen is named for its animals). */
const nameOf = (b) => (b.type === 'pen' ? penName(b.species) : BUILDINGS[b.type].name);

// ---------------------------------------------------------------- villagers

/**
 * Town management (the panel's management tab): the tax rate, how much each kind of work matters, and festivals.
 * TAX: the rates on offer; gold a day = people x rate x 20, happiness falls by rate x 100.
 * PRIORITY: weights on a group's job scores (stop, low, normal, high); GROUPS name the jobs in each group.
 * FESTIVAL: gold = base + perHead x people; happy is added on each of its `days` evenings; one per `cooldown` days.
 */
export const GOVERN = {
  tax: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3],
  priority: [0, 0.5, 1, 2],
  groups: { food: ['food', 'herd', 'hunt'], wood: ['wood', 'plant'], stone: ['stone'], ore: ['mine', 'smelt', 'smith'], build: ['build', 'shipwright'] },
  festival: { base: 40, perHead: 2, happy: 15, days: 2, cooldown: 5 },
};
const PRIORITY_NORMAL = 2; // index of 1x in GOVERN.priority

/** Set the tax rate to the nearest rate on offer. */
export function setTax(city, rate) {
  const r = Number(rate);
  if (!Number.isFinite(r)) return 'อัตราภาษีไม่ถูกต้อง';
  city.taxRate = GOVERN.tax.reduce((best, t) => (Math.abs(t - r) < Math.abs(best - r) ? t : best), GOVERN.tax[0]);
  return '';
}

/** Set how much a group of jobs matters: 0 stop, 1 low, 2 normal, 3 high. */
export function setPriority(city, group, level) {
  if (!GOVERN.groups[group]) return 'ไม่มีงานกลุ่มนี้';
  const l = Math.max(0, Math.min(GOVERN.priority.length - 1, Math.floor(Number(level) || 0)));
  city.priority = { ...(city.priority ?? {}), [group]: l };
  return '';
}

export const festivalCost = (city) => GOVERN.festival.base + GOVERN.festival.perHead * city.villagers().length;
/** Why the town cannot hold a festival now ('' = it can). */
export function festivalBlock(world, city) {
  if (city.festivalDays > 0) return 'กำลังมีงานเฉลิมฉลองอยู่';
  if ((city.festivalReady ?? 0) > world.day) return `จัดได้อีกครั้งวันที่ ${city.festivalReady}`;
  if (city.res.gold < festivalCost(city)) return `ทองไม่พอ (ต้องใช้ ${festivalCost(city)})`;
  return '';
}
/** Spend gold on a festival: happiness rises on each of the next evenings. */
export function holdFestival(world, city) {
  const why = festivalBlock(world, city);
  if (why) return why;
  spend(city, 'gold', festivalCost(city));
  city.festivalDays = GOVERN.festival.days;
  city.festivalReady = world.day + GOVERN.festival.cooldown;
  logEvent(world, city, 'festival', `จัดงานเฉลิมฉลองที่ลานศาลากลาง ชาวเมืองยิ้มแย้ม`, city.hall.x, city.hall.y);
  return '';
}
/** The evening's festival mood (and one day fewer left). */
function festivalMood(city) {
  if (!(city.festivalDays > 0)) return 0;
  city.festivalDays -= 1;
  return GOVERN.festival.happy;
}

/** The weight on job `job` from the town's priorities. */
const GROUP_OF = Object.fromEntries(Object.entries(GOVERN.groups).flatMap(([g, jobs]) => jobs.map((j) => [j, g])));
function priorityOf(city, job) {
  const g = GROUP_OF[job];
  return g ? GOVERN.priority[city.priority?.[g] ?? PRIORITY_NORMAL] : 1;
}

function jobScores(world, city) {
  const raw = baseJobScores(world, city);
  if (!city.priority) return raw;
  for (const job in raw) raw[job] *= priorityOf(city, job);
  return raw;
}

function baseJobScores(world, city) {
  const pop = city.villagers().length;
  const s = site(city);
  const builders = s ? world.villagers.filter((v) => v.cityId === city.id && v.job === 'build').length : 0;
  const cap = storageCap(city);
  const room = (k) => city.res[k] < cap;
  return {
    build: s && builders < 3 ? 3 : 0,
    food: !room('food') ? 0 : city.res.food < pop * 4 ? 2.5 : 0.6,
    wood: !room('wood') ? 0 : city.res.wood < 40 ? 1.6 : 0.6,
    stone: !room('stone') ? 0 : city.level >= 1 && city.res.stone < 60 ? 1.6 : city.level >= 1 || city.res.stone < 20 ? 0.8 : 0.25, // the wall eats stone
    plant: (city.forest ?? 0) < FOREST.target && planters(world, city) < 1 + Math.floor(pop / FOREST.perPlanters) ? 1.2 : 0,
    ...animalScores(world, city, pop, city.res.food < pop * 4, room('food')),
    ...industryScores(world, city),
    ...navalScores(world, city),
  };
}

const RESERVE_LIMIT = { wood: 2, stone: 2, food: 1, plant: 1, mine: 2 };

const planters = (world, city) => world.villagers.filter((v) => v.cityId === city.id && v.job === 'plant').length;
const ringDist = (city, x, y) => Math.max(Math.abs(x - city.hall.x), Math.abs(y - city.hall.y));

/** Trees and saplings in the band just outside the territory, where foresters work; cached every plan tick. */
function forestNear(world, city) {
  const m = world.map;
  const r = LEVELS[city.level].radius;
  let n = 0;
  for (let y = city.hall.y - r - FOREST.reach; y <= city.hall.y + r + FOREST.reach; y++) {
    for (let x = city.hall.x - r - FOREST.reach; x <= city.hall.x + r + FOREST.reach; x++) {
      if (!inBounds(m, x, y)) continue;
      const i = idx(m, x, y);
      if ((m.tile[i] === T.FOREST && m.amount[i] > 0) || world.saplings.has(i)) n++;
    }
  }
  return n;
}

/** Grass where a forester may plant: outside the territory (and its wall), free, not already sown. */
function plantable(world, city, x, y) {
  const m = world.map;
  const i = idx(m, x, y);
  const d = ringDist(city, x, y);
  const r = LEVELS[city.level].radius;
  return d > r + 1 && d <= r + FOREST.plantBand && m.tile[i] === T.GRASS && !world.occ[i] && !m.berries[i] && !world.saplings.has(i);
}

/**
 * Seconds a town stops looking for a kind of work after a villager inside it found none in reach: a failed search
 * walks the whole radius, and with hundreds of villagers asking every few seconds that was most of the sim's time.
 */
export const NO_WORK_WAIT = { stone: 60, wood: 30, mine: 30, food: 15, herd: 15, hunt: 15 };

function findWork(world, city, v, job) {
  const wait = NO_WORK_WAIT[job];
  if (wait && (city.noWork?.[job] ?? 0) > world.time) return null;
  const found = searchWork(world, city, v, job);
  if (!found && wait && ringDist(city, Math.floor(v.x), Math.floor(v.y)) <= LEVELS[city.level].radius) (city.noWork ??= {})[job] = world.time + wait;
  return found;
}

function searchWork(world, city, v, job) {
  const m = world.map;
  const sx = Math.floor(v.x);
  const sy = Math.floor(v.y);
  if (job === 'build') {
    const s = site(city);
    if (!s) return null;
    return bfs(world, sx, sy, (x, y) => covers(s, x, y), SITE.reach);
  }
  if (job === 'herd' || job === 'hunt') return findAnimalWork(world, city, v, job, SEARCH_RADIUS + 10);
  if (job === 'shipwright') {
    const b = shipyardFor(city);
    return b ? bfs(world, sx, sy, (x, y) => covers(b, x, y), 60) : null;
  }
  if (job === 'smelt' || job === 'smith') {
    const b = city.buildings.find((o) => o.done && o.type === (job === 'smelt' ? 'smelter' : 'smithy'));
    return b ? bfs(world, sx, sy, (x, y) => covers(b, x, y), 60) : null;
  }
  const isTarget = (x, y) => {
    const i = idx(m, x, y);
    if ((world.reserved.get(i) ?? 0) >= RESERVE_LIMIT[job]) return false;
    if (job === 'wood') return m.tile[i] === T.FOREST && m.amount[i] > 0;
    if (job === 'stone') return m.tile[i] === T.STONE && m.amount[i] > 0 && !m.ore[i]; // veins are left for miners
    if (job === 'mine') return isMineTarget(world, city, i);
    if (job === 'plant') return plantable(world, city, x, y);
    return m.berries[i] > 0 || (world.occ[i] && isFarmOf(city, world.occ[i]));
  };
  const near = bfs(world, sx, sy, isTarget, job === 'plant' ? SEARCH_RADIUS + 6 : job === 'mine' ? INDUSTRY.mine.reach : SEARCH_RADIUS);
  // short of wood or stone with none close: walk farther for it
  if (!near && (job === 'wood' || job === 'stone') && city.res[job] < 80) return bfs(world, sx, sy, isTarget, SITE.farWood);
  return near;
}

const isFarmOf = (city, id) => city.buildings.some((b) => b.id === id && (b.type === 'farm' || b.type === 'paddy') && b.done);

function onPaddy(world, city, v) {
  const id = v.target && world.occ[idx(world.map, v.target.x, v.target.y)];
  return !!id && city.buildings.some((b) => b.id === id && b.type === 'paddy');
}

function chooseJob(world, city, v) {
  if (v.carry?.kind === 'plant') v.carry = null; // an unplanted sapling goes back to the nursery
  dismount(world, v); // a borrowed horse goes back to its pen
  if (v.soldier) return soldierThink(world, city, v);
  const { hour } = clock(world);
  if (isBedTime(hour)) return goToBed(world, city, v);
  if (!isWorkTime(hour) || isChild(v)) return stroll(world, city, v); // children play by the hall all day
  const scores = jobScores(world, city);
  const like = traitOf(v).like;
  const order = Object.entries(scores)
    .filter(([job]) => priorityOf(city, job) > 0) // stopped from the management tab: even those who like it leave it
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
    if (!NO_RESERVE.has(job)) world.reserved.set(ti, (world.reserved.get(ti) ?? 0) + 1);
    if (job === 'plant') v.carry = { kind: 'plant', n: 1 }; // a sapling from the hall's nursery
    takeTool(world, city, v);
    maybeRide(world, city, v);
    return;
  }
  v.job = 'idle';
  v.phase = 'idle';
  v.waitT = 1 + world.rng.next() * 2;
}

const NO_RESERVE = new Set(['build', 'herd', 'hunt', 'smelt', 'smith', 'soldier', 'shipwright', 'sailor', 'fire']); // jobs that hold no tile

function release(world, v) {
  dropAnimal(world, v);
  if (!v.target || NO_RESERVE.has(v.job)) return;
  const ti = idx(world.map, v.target.x, v.target.y);
  const n = (world.reserved.get(ti) ?? 1) - 1;
  if (n > 0) world.reserved.set(ti, n);
  else world.reserved.delete(ti);
}

/** Move along v.path; returns true when the path is finished. */
function walk(world, v, dt) {
  const m = world.map;
  const here = idx(m, Math.floor(v.x), Math.floor(v.y));
  const slow = m.tile[here] === T.FOREST && m.amount[here] > 0 ? WALK_SPEED_FOREST : m.tile[here] === T.WATER ? WADE_SPEED : 1;
  let budget = WALK_SPEED * slow * roadSpeed(world, here) * (isElder(v) ? WALK_SPEED_ELDER : 1) * (v.horse ? ANIMAL.ride.speed : 1) * sickSpeed(v) * weatherWalk(world, world.cities.find((c) => c.id === v.cityId)) * dt;
  while (budget > 0 && v.path.length) {
    const [cx, cy] = v.path[0];
    const tx = cx + 0.5;
    const ty = cy + 0.5;
    const d = dist(tx - v.x, ty - v.y);
    if (d <= budget) {
      v.x = tx;
      v.y = ty;
      budget -= d;
      v.path.shift();
      tread(world, v, cx, cy);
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
  if (v.job === 'shipwright') { // a spell of work on the ship at the head of the queue; stays while there is more
    return shipwrightWork(world, city, v, JOBS.shipwright.time) ? 'stay' : null;
  }
  if (v.job === 'fire') return douse(world, city, v);
  if (v.job === 'smelt' || v.job === 'smith') {
    release(world, v);
    v.carry = craft(world, city, v);
    return;
  }
  const load = CARRY + (traitOf(v).carry ?? 0) + (v.job === 'plant' ? 0 : toolLoad(v));
  if (v.job === 'plant') {
    if (plantable(world, city, x, y)) {
      world.saplings.set(i, FOREST.saplingDays);
      world.tileChanges.push({ x, y });
      v.xp += 1;
    }
    release(world, v);
    v.carry = null;
    return;
  }
  if (v.job === 'food') {
    if (m.berries[i] > 0) {
      got = Math.min(load, m.berries[i]);
      m.berries[i] -= got;
      if (!m.berries[i]) world.tileChanges.push({ x, y });
    } else got = Math.round(load * fieldYield(city, onPaddy(world, city, v) ? 'paddy' : 'farm') * seasonField(world)); // farm field: less in a drought and in winter
  } else if (v.job === 'mine') {
    if (m.amount[i] > 0) {
      const dug = digOre(world, city, i, load);
      kind = dug.kind;
      got = dug.n;
      if (!m.amount[i]) {
        m.tile[i] = T.GRASS; // the vein is worked out
        m.ore[i] = 0;
        world.tileChanges.push({ x, y });
      }
    }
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
  if (v.soldier) return barracksFor(world, city, v) ?? city.buildings.find((b) => b.type === 'hall');
  const people = city.villagers().filter((o) => !o.soldier);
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
  if (v.aboard) return; // at sea: the ship carries them (naval.js)
  if (v.boarding && stepBoarding(world, city, v, dt)) return;
  if (v.soldier && stepSoldier(world, city, v, dt)) return;
  switch (v.phase) {
    case 'idle':
      v.waitT -= dt;
      if (v.soldier && v.order?.kind === 'wall') { if (v.waitT <= 0) chooseJob(world, city, v); break; } // the watch keeps no hours
      if (v.waitT <= 0 || isBedTime(clock(world).hour)) chooseJob(world, city, v); // bedtime does not wait
      break;
    case 'toWork':
      if (isBedTime(clock(world).hour) && !v.posse && v.job !== 'fire') { // a long walk out ran into the night: leave it for tomorrow
        release(world, v);
        chooseJob(world, city, v);
        break;
      }
      if (walk(world, v, dt)) {
        if (v.job === 'herd' || v.job === 'hunt') {
          const r = arriveAtAnimal(world, city, v);
          if (r === 'walk') break;
          if (r === 'lost') {
            stopJob(world, v);
            break;
          }
        }
        dismount(world, v); // off the horse at the work site: it walks itself home
        v.phase = 'working';
        v.workT = (JOBS[v.job].time / (traitOf(v).speed ?? 1) / sickSpeed(v)) * toolSpeed(v);
        if (v.job === 'food' && onPaddy(world, city, v)) v.workT /= PADDY.speed; // rice by the river comes in faster
      }
      break;
    case 'toPen':
      if (clock(world).hour < HOURS.wake && !v.posse) { // a long lead home ran past midnight: let the beast go, off to bed
        release(world, v);
        chooseJob(world, city, v);
        break;
      }
      if (walk(world, v, dt)) {
        penAnimal(world, city, v);
        v.job = 'idle';
        v.phase = 'idle';
        v.waitT = 0.3;
      }
      break;
    case 'working':
      if (v.job === 'herd' || v.job === 'hunt') {
        if (isBedTime(clock(world).hour) && !v.posse) {
          release(world, v);
          chooseJob(world, city, v);
          break;
        }
        const r = workOnAnimal(world, city, v, dt, (traitOf(v).speed ?? 1) * hitPower(v));
        if (r === 'pen') v.phase = 'toPen';
        else if (r === 'home') goHome(world, city, v);
        else if (r === 'chase') v.phase = 'toWork'; // walk() finishes at once, then arriveAtAnimal re-paths
        else if (r === 'lost') stopJob(world, v);
        break;
      }
      if (v.job === 'build') {
        const s = site(city);
        if (!isWorkTime(clock(world).hour)) {
          v.phase = 'idle';
          v.job = 'idle';
          v.waitT = 0.5;
          break;
        }
        if (!s || !covers(s, v.target.x, v.target.y)) {
          v.phase = 'idle';
          v.job = 'idle';
          break;
        }
        s.progress += dt * (traitOf(v).speed ?? 1) * (traitOf(v).buildSpeed ?? 1);
        if (s.progress >= BUILDINGS[s.type].buildTime) finishBuilding(world, city, s);
        break;
      }
      if (isBedTime(clock(world).hour) && v.job !== 'fire') {
        release(world, v);
        chooseJob(world, city, v);
        break;
      }
      v.workT -= dt;
      if (v.workT <= 0) {
        if (harvest(world, city, v) === 'stay') v.workT = JOBS[v.job].time / (traitOf(v).speed ?? 1) / sickSpeed(v);
        else if (v.job === 'shipwright') stopJob(world, v);
        else goHome(world, city, v);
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
        if (v.carry && v.carry.kind !== 'plant') {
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
  delete b.ruinedBy; // a burnt or flooded building raised again
  for (const v of world.villagers) {
    if (v.cityId === city.id && v.job === 'build') {
      v.job = 'idle';
      v.phase = 'idle';
      v.waitT = 0.2;
      v.xp += 2;
    }
  }
  if (b.type === 'wall') {
    const { done, total } = wallProgress(world, city);
    if (done === total) logEvent(world, city, 'wall', `กำแพงเมือง${city.name}สร้างครบรอบแล้ว`, b.x, b.y);
    return; // one toast per finished ring, not per piece
  }
  logEvent(world, city, 'built', `สร้าง${nameOf(b)}เสร็จแล้ว`, b.x, b.y);
}

// ---------------------------------------------------------------- daily economy

function endOfDay(world, city) {
  const people = city.villagers();
  const pop = people.length;
  for (const b of city.buildings) {
    if (!b.done) continue;
    const def = BUILDINGS[b.type];
    if (def.food) gain(city, 'food', Math.round(def.food * fieldYield(city, b.type) * seasonField(world)));
    if (def.gold) gain(city, 'gold', def.gold);
  }
  const tax = Math.floor(pop * city.taxRate * 20);
  if (tax) gain(city, 'gold', tax);

  const atSea = feedAtSea(world, city); // ships away from home feed their people from their supplies
  const ashore = people.filter((v) => !atSea.has(v.id));
  const soldiers = ashore.filter(isSoldier).length;
  const need = (ashore.length - soldiers) * MEALS + soldiers * ARMY.meals;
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

  payUpkeep(world, city);
  armyEndOfDay(world, city);
  const season = seasonEndOfDay(world, city, { spend, countDone, logEvent }); // winter firewood, the spring mood
  const rite = silverRite(city);
  const fed = city.res.food >= need;
  const markets = countDone(city, 'market');
  city.happiness = Math.round(
    Math.max(0, Math.min(100, 50 + (fed ? 15 : -10) - city.starveDays * 15 + markets * 8 + countDone(city, 'church') * BUILDINGS.church.happy - city.taxRate * 100 + (housing(city) > pop ? 5 : -5) - armyMood(city) + rite - tributeMood(city) + season + festivalMood(city))),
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
  leaveArmy(world, city, v);
  leaveShip(world, v);
  release(world, v);
  dismount(world, v);
  world.villagers.splice(world.villagers.indexOf(v), 1);
  city.died += 1;
  if (v.id === city.leaderId) electLeader(world, city);
}

/** Give up the current job and stand idle a moment. */
function stopJob(world, v) {
  release(world, v);
  v.job = 'idle';
  v.phase = 'idle';
  v.path = [];
  v.waitT = 0.5;
}

bindAnimals({
  reachable: (...a) => reachable(...a),
  isWalkable: (...a) => isWalkable(...a),
  bfs: (...a) => bfs(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  spend: (...a) => spend(...a),
  occupy: (...a) => occupy(...a),
  isChild: (v) => isChild(v),
  radius: (city) => LEVELS[city.level].radius,
  stopJob: (...a) => stopJob(...a),
  killVillager(world, city, v, text) {
    logEvent(world, city, 'death', text, Math.floor(v.x), Math.floor(v.y));
    removeVillager(world, city, v);
  },
  flee(world, city, v) {
    release(world, v);
    if (v.carry?.kind === 'plant') v.carry = null;
    v.job = 'idle';
    goHome(world, city, v);
  },
  banditStep: (...a) => banditStep(...a),
  banditFell: (...a) => banditFell(...a),
  mobStep: (...a) => outsideStep(...a),
  mobFell: (...a) => mobFell(...a),
  sendHunter(world, city, v, bear) {
    release(world, v);
    if (v.carry?.kind === 'plant') v.carry = null;
    if (!huntBear(world, city, v, bear)) stopJob(world, v);
  },
});

bindEvents({
  bfs: (...a) => bfs(...a),
  isWalkable: (...a) => isWalkable(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  spend: (...a) => spend(...a),
  clock: (w) => clock(w),
  radius: (city) => LEVELS[city.level].radius,
  housing: (city) => housing(city),
  countDone: (...a) => countDone(...a),
  riverDist: (...a) => riverDist(...a),
  isChild: (v) => isChild(v),
  isElder: (v) => isElder(v),
  stopJob: (...a) => stopJob(...a),
  newAnimal: (...a) => newAnimal(...a),
  walkPath: (...a) => walkPath(...a),
  hurt: (...a) => hurt(...a),
  scare(world, v) {
    const city = world.cities.find((c) => c.id === v.cityId);
    release(world, v);
    dropAnimal(world, v);
    if (v.carry?.kind === 'plant') v.carry = null;
    v.job = 'idle';
    goHome(world, city, v);
  },
  BUILDINGS,
  DAY,
  killVillager(world, city, v, text) {
    logEvent(world, city, 'death', text, Math.floor(v.x), Math.floor(v.y));
    removeVillager(world, city, v);
  },
  /** Off to a fire with a bucket: to the nearest open tile beside the building, from bed if need be. */
  sendFirefighter(world, city, v, b) {
    release(world, v);
    dropAnimal(world, v);
    if (v.carry?.kind === 'plant') v.carry = null;
    dismount(world, v);
    if (v.onWall) climbDown(world, v);
    const w = b.w ?? 1, h = b.h ?? 1;
    const beside = (x, y) => x >= b.x - 1 && y >= b.y - 1 && x <= b.x + w && y <= b.y + h;
    const found = bfs(world, Math.floor(v.x), Math.floor(v.y), beside, 60);
    if (!found) return stopJob(world, v);
    v.job = 'fire';
    v.fireId = b.id;
    v.phase = 'toWork';
    v.path = found.path.slice(1);
    v.target = { x: found.tx, y: found.ty };
  },
});

bindMilitary({
  landPath: (...a) => landPath(...a),
  countLoss: (...a) => countLoss(...a),
  countPlunder: (...a) => countPlunder(...a),
  killVillager(world, city, v, text) {
    logEvent(world, city, 'death', text, Math.floor(v.x), Math.floor(v.y));
    removeVillager(world, city, v);
  },
  reachable: (...a) => reachable(...a),
  BUILDINGS,
  DAY,
  isWalkable: (...a) => isWalkable(...a),
  bfs: (...a) => bfs(...a),
  walk: (...a) => walk(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  spend: (...a) => spend(...a),
  occupy: (...a) => occupy(...a),
  placeBuilding: (...a) => placeBuilding(...a),
  isChild: (v) => isChild(v),
  isElder: (v) => isElder(v),
  radius: (city) => LEVELS[city.level].radius,
  clock: (w) => clock(w),
  isBedTime: (h) => isBedTime(h),
  goToBed: (...a) => goToBed(...a),
  stopJob: (...a) => stopJob(...a),
  release: (...a) => release(...a),
  nearestWalkable: (...a) => nearestWalkable(...a),
  wallRing: (...a) => wallRing(...a),
  shipUpkeep: (...a) => shipUpkeep(...a),
});

export const RES_NAME = { food: 'อาหาร', wood: 'ไม้', stone: 'หิน', gold: 'ทอง', ore: 'แร่เหล็ก', iron: 'เหล็ก', tools: 'เครื่องมือ', arms: 'อาวุธ', silverOre: 'แร่เงิน', silver: 'เงินแท่ง', goldOre: 'แร่ทอง' };

bindFog({ radius: (city) => LEVELS[city.level].radius });

bindRoads({
  radius: (city) => LEVELS[city.level].radius,
  isWalkable: (...a) => isWalkable(...a),
  spend: (...a) => spend(...a),
  logEvent: (...a) => logEvent(...a),
});
bindDungeon({
  isWalkable: (...a) => isWalkable(...a),
  bfs: (...a) => bfs(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  radius: (city) => LEVELS[city.level].radius,
  nearestWalkable: (...a) => nearestWalkable(...a),
});
bindKing({
  nearestWalkable: (...a) => nearestWalkable(...a),
  isWalkable: (...a) => isWalkable(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  stopJob: (...a) => stopJob(...a),
  countLoss: (...a) => countLoss(...a),
  killVillager(world, city, v, text) {
    logEvent(world, city, 'death', text, Math.floor(v.x), Math.floor(v.y));
    removeVillager(world, city, v);
  },
  radius: (city) => LEVELS[city.level].radius,
  SPECIES,
  ANIMAL,
  WADE_SPEED,
});

/**
 * A player joins a multiplayer world: their town goes up on the next free site (the same one on every machine, the
 * sim being deterministic) and their king stands by the hall. Returns the town, or null when the map is full.
 */
export function foundPlayerTown(world, player, name, race) {
  const site = findCitySite(world);
  if (!site) return null;
  const city = foundCity(world, site.x, site.y, 6);
  city.player = player;
  city.owner = name;
  world.humans ??= [];
  if (!world.humans.includes(player)) world.humans.push(player);
  fogOf(world, city);
  crownKing(world, city, name, race);
  return city;
}

bindColony({
  landPath: (...a) => landPath(...a),
  foundCity: (...a) => foundCity(...a),
  electLeader: (...a) => electLeader(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  spend: (...a) => spend(...a),
  stopJob: (...a) => stopJob(...a),
  nearestWalkable: (...a) => nearestWalkable(...a),
  isChild: (v) => isChild(v),
  radius: (city) => LEVELS[city.level].radius,
});

bindKingdom({
  landPath: (...a) => landPath(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  spend: (...a) => spend(...a),
  isChild: (v) => isChild(v),
  storageCap: (...a) => storageCap(...a),
  countDone: (...a) => countDone(...a),
  goldToSpare: (...a) => goldToSpare(...a),
  buyFor: (...a) => buyFor(...a),
});

bindNaval({
  reachable: (...a) => reachable(...a),
  noteTrade: (...a) => noteTrade(...a),
  BUILDINGS,
  LEVELS,
  DAY,
  RES_NAME,
  isWalkable: (...a) => isWalkable(...a),
  isBuildable: (...a) => isBuildable(...a),
  bfs: (...a) => bfs(...a),
  walk: (...a) => walk(...a),
  logEvent: (...a) => logEvent(...a),
  gain: (...a) => gain(...a),
  spend: (...a) => spend(...a),
  placeBuilding: (...a) => placeBuilding(...a),
  storageCap: (...a) => storageCap(...a),
  isChild: (v) => isChild(v),
  isElder: (v) => isElder(v),
  radius: (city) => LEVELS[city.level].radius,
  clock: (w) => clock(w),
  isBedTime: (h) => isBedTime(h),
  isWorkTime: (h) => isWorkTime(h),
  stopJob: (...a) => stopJob(...a),
  release: (...a) => release(...a),
  nearestWalkable: (...a) => nearestWalkable(...a),
  climbDown: (...a) => climbDown(...a),
  killVillager(world, city, v) {
    removeVillager(world, city, v);
  },
});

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

/** What still keeps a town from its next level: [] when it can grow (or is at the top). */
export function levelNeeds(world, city) {
  const next = LEVELS[city.level + 1];
  if (!next) return [];
  const out = [];
  if (countDone(city, 'house') < next.houses) out.push(`บ้าน ${countDone(city, 'house')}/${next.houses}`);
  if (city.villagers().length < next.pop) out.push(`ประชากร ${city.villagers().length}/${next.pop}`);
  for (const t of next.need ?? []) if (!countDone(city, t)) out.push(`ต้องมี${BUILDINGS[t].name}`);
  const cols = world.cities.filter((c) => c.parent === city.id).length;
  if (next.colonies && cols < next.colonies) out.push(`หมู่บ้านลูก ${cols}/${next.colonies}`);
  if (city.parent && next.colonies) out.push('หมู่บ้านลูกเป็นอาณาจักรเองไม่ได้');
  const crowd = world.cities.find((o) => o !== city && Math.max(Math.abs(o.hall.x - city.hall.x), Math.abs(o.hall.y - city.hall.y)) <= next.radius + LEVELS[o.level].radius + LEVEL_ROOM);
  if (crowd) out.push(`ไม่มีที่ขยาย (ติด${crowd.name})`);
  return out;
}

export function checkLevelUp(world, city) {
  const next = LEVELS[city.level + 1];
  if (!next) return;
  if (!levelNeeds(world, city).length) {
    city.level += 1;
    if (city.level >= 2) tearDownWall(world, city, LEVELS[city.level - 1].radius);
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

// ---------------------------------------------------------------- merchant caravans

/**
 * Walkable route from (sx, sy) out past the territory: BFS, then one of the tiles farthest from the hall
 * (at least radius + 5 out) picked with the world RNG. Returns the path from (sx, sy) to it, or null.
 */
function caravanRoute(world, city, sx, sy) {
  const m = world.map;
  const { mark, prev, gen } = scratch(m.w * m.h);
  const start = idx(m, sx, sy);
  mark[start] = gen;
  prev[start] = -1;
  const minR = LEVELS[city.level].radius + 5;
  let frontier = [start];
  let far = [];
  let farD = minR;
  for (let step = 0; step < 90 && frontier.length; step++) {
    const next = [];
    for (const i of frontier) {
      const x = i % m.w, y = (i / m.w) | 0;
      const d = Math.max(Math.abs(x - city.hall.x), Math.abs(y - city.hall.y));
      if (d > farD) { far = [i]; farD = d; } else if (d === farD) far.push(i);
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (!isWalkable(world, nx, ny)) continue;
        const ni = idx(m, nx, ny);
        if (mark[ni] === gen) continue;
        mark[ni] = gen;
        prev[ni] = i;
        next.push(ni);
      }
    }
    frontier = next;
  }
  return far.length ? unwind(m, prev, world.rng.pick(far)) : null;
}

function spawnCaravan(world, city) {
  city.nextCaravan = world.day + 1; // try again tomorrow if there is no way in
  const market = city.buildings.find((b) => b.type === 'market' && b.done);
  if (!market) return;
  const stop = DIRS.map(([dx, dy]) => [market.x + dx, market.y + dy]).find(([x, y]) => isWalkable(world, x, y));
  if (!stop) return;
  const route = caravanRoute(world, city, stop[0], stop[1]);
  if (!route || route.length < 4) return;
  const [ex, ey] = route[route.length - 1];
  world.caravans.push({
    id: world.nextId++,
    cityId: city.id,
    x: ex + 0.5,
    y: ey + 0.5,
    path: route.slice(0, -1).reverse(), // in to the market
    back: route.slice(1), // and out again
    market: { x: market.x, y: market.y },
    phase: 'arrive',
    t: 0,
    trail: [[ex + 0.5, ey + 0.5]],
  });
  city.nextCaravan = world.day + CARAVAN.every;
  logEvent(world, city, 'caravan', 'กองคาราวานพ่อค้ากำลังเดินทางมาที่ตลาด', ex, ey);
}

/** The caravan buys what is above KEEP of the cap, up to MAX of each, for gold. */
function trade(world, city, c) {
  const cap = storageCap(city);
  const sold = {};
  let gold = 0;
  for (const k of ['wood', 'stone', 'food']) {
    const n = Math.max(0, Math.min(CARAVAN.max, Math.floor(city.res[k] - cap * CARAVAN.keep)));
    if (!n) continue;
    spend(city, k, n);
    sold[k] = n;
    gold += n * CARAVAN.price[k];
  }
  const bars = silverForSale(city);
  if (bars) {
    spend(city, 'silver', bars);
    sold.silver = bars;
    gold += bars * CARAVAN.price.silver;
  }
  gold = Math.floor(gold);
  c.sold = sold;
  c.gold = gold;
  const { x, y } = c.market;
  if (!gold) return logEvent(world, city, 'trade', 'กองคาราวานแวะมา แต่ไม่มีของเหลือขาย', x, y);
  gain(city, 'gold', gold);
  const names = { wood: 'ไม้', stone: 'หิน', food: 'อาหาร', silver: 'เงินแท่ง' };
  const list = Object.entries(sold).map(([k, n]) => `${names[k]} ${n}`).join(' ');
  logEvent(world, city, 'trade', `ขายให้กองคาราวาน ${list} ได้ทอง ${gold}`, x, y);
}

function stepCaravans(world, dt) {
  for (const c of [...world.caravans]) {
    const city = world.cities.find((ct) => ct.id === c.cityId);
    if (c.phase === 'trade') {
      c.t -= dt;
      if (c.t <= 0) {
        trade(world, city, c);
        c.phase = 'leave';
        c.path = c.back;
      }
      continue;
    }
    // a wall may have gone up across the road since: find a way round (through a gate)
    if (c.path.length && !isWalkable(world, c.path[0][0], c.path[0][1])) {
      const [dx, dy] = c.path[c.path.length - 1];
      const found = bfs(world, Math.floor(c.x), Math.floor(c.y), (x, y) => x === dx && y === dy, 120);
      if (found) c.path = [...found.path.slice(1), [dx, dy]];
    }
    let budget = CARAVAN.speed * dt;
    while (budget > 0 && c.path.length) {
      const [px, py] = c.path[0];
      const tx = px + 0.5, ty = py + 0.5;
      const d = dist(tx - c.x, ty - c.y);
      if (d <= budget) {
        c.x = tx;
        c.y = ty;
        budget -= d;
        c.path.shift();
      } else {
        c.x += ((tx - c.x) / d) * budget;
        c.y += ((ty - c.y) / d) * budget;
        budget = 0;
      }
    }
    const last = c.trail[c.trail.length - 1];
    if (dist(c.x - last[0], c.y - last[1]) >= 0.1) {
      c.trail.push([c.x, c.y]);
      if (c.trail.length > 40) c.trail.shift();
    }
    if (c.path.length) continue;
    if (c.phase === 'arrive') {
      c.phase = 'trade';
      c.t = CARAVAN.trade;
    } else world.caravans.splice(world.caravans.indexOf(c), 1); // gone over the hills
  }
}

// ---------------------------------------------------------------- step

function tick(world) {
  world.time += TICK;
  const day = Math.floor(world.time / DAY);
  for (const city of world.cities) {
    city.planTimer -= TICK;
    if (city.planTimer <= 0) {
      city.planTimer = 2;
      checkStall(world, city, 2);
      stepUprising(world, city);
      if (world.ai) govern(world, city);
      city.forest = forestNear(world, city);
      scanVeins(world, city);
      if (!city.broke) growPens(world, city);
      stepArmy(world, city, 2);
      stepNavy(world, city);
      planConstruction(world, city);
    }
    stepBirths(world, city, TICK);
    const { hour } = clock(world);
    if (
      hour >= CARAVAN.hour && hour < 12 && world.day >= (city.nextCaravan ?? 0) &&
      countDone(city, 'market') && !world.caravans.some((c) => c.cityId === city.id)
    ) spawnCaravan(world, city);
  }
  stepCaravans(world, TICK);
  stepShips(world, TICK);
  stepAnimals(world, TICK);
  if (world.hard) stepEvents(world, TICK);
  stepKings(world, TICK);
  stepShots(world, TICK);
  stepZones(world, TICK);
  stepAllies(world, TICK);
  stepDungeons(world, TICK);
  stepStatuses(world, TICK);
  stepCorpses(world, TICK);
  stepFog(world, TICK);
  for (const v of world.villagers) {
    const city = world.cities.find((c) => c.id === v.cityId);
    stepVillager(world, city, v, TICK);
  }
  if (day !== world.day) {
    world.day = day;
    for (const city of world.cities) endOfDay(world, city);
    growForests(world);
    animalsEndOfDay(world);
    if (world.hard) eventsEndOfDay(world);
    navalEndOfDay(world);
    roadsEndOfDay(world);
    if (world.ai) kingdomEndOfDay(world);
    colonyEndOfDay(world);
    dungeonEndOfDay(world);
    kingsEndOfDay(world, sendToPenalty);
  }
}

/** Saplings grow a day (a grown one becomes a forest tile); then every tree may sow a neighbouring grass tile. */
function growForests(world) {
  const m = world.map;
  for (const [i, left] of [...world.saplings]) {
    if (left > 1) {
      world.saplings.set(i, left - 1);
      if (left - 1 === Math.ceil(FOREST.saplingDays / 2)) world.tileChanges.push({ x: i % m.w, y: (i / m.w) | 0 }); // the next stage of growth
      continue;
    }
    world.saplings.delete(i);
    if (m.tile[i] !== T.GRASS || world.occ[i]) continue;
    m.tile[i] = T.FOREST;
    m.amount[i] = NODE_AMOUNT.forest;
    world.tileChanges.push({ x: i % m.w, y: (i / m.w) | 0 });
  }
  const inTown = (x, y) => world.cities.some((c) => ringDist(c, x, y) <= LEVELS[c.level].radius + 1);
  for (const i of spreadTiles(world)) {
    if (m.tile[i] !== T.FOREST || m.amount[i] <= 0) continue;
    if (world.rng.next() >= FOREST.spread) continue;
    const x = (i % m.w) + world.rng.int(-1, 1), y = ((i / m.w) | 0) + world.rng.int(-1, 1);
    if (!inBounds(m, x, y)) continue;
    const j = idx(m, x, y);
    if (m.tile[j] !== T.GRASS || world.occ[j] || m.berries[j] || world.saplings.has(j) || inTown(x, y)) continue;
    world.saplings.set(j, FOREST.saplingDays);
    world.tileChanges.push({ x, y });
  }
}

/**
 * Tiles where forests may spread today: the whole map when it is small; on a continent only around the towns
 * (FOREST.wild tiles past the territory), so the wild far away stays as generated and the day end stays cheap.
 */
function* spreadTiles(world) {
  const m = world.map;
  if (Math.max(m.w, m.h) < WORLD.big) {
    for (let i = 0; i < m.w * m.h; i++) yield i;
    return;
  }
  const done = [];
  for (const c of world.cities) {
    const R = LEVELS[c.level].radius + FOREST.wild;
    for (let y = Math.max(0, c.hall.y - R); y <= Math.min(m.h - 1, c.hall.y + R); y++) {
      for (let x = Math.max(0, c.hall.x - R); x <= Math.min(m.w - 1, c.hall.x + R); x++) {
        if (done.some((d) => Math.max(Math.abs(x - d.hall.x), Math.abs(y - d.hall.y)) <= LEVELS[d.level].radius + FOREST.wild)) continue;
        yield idx(m, x, y);
      }
    }
    done.push(c);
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

/** Exactly n sim steps: the lockstep turn (n = world.speed) and the replay of a room's log use this, not stepWorld. */
export function stepTicks(world, n) {
  for (let i = 0; i < n; i++) tick(world);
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

export function cityStats(world, city, viewer = null) {
  const people = city.villagers();
  const jobs = { wood: 0, stone: 0, food: 0, build: 0, plant: 0, herd: 0, hunt: 0, smelt: 0, smith: 0, mine: 0, shipwright: 0, sailor: 0, soldier: 0, fire: 0, idle: 0 };
  let children = 0;
  for (const v of people) {
    if (isChild(v)) children += 1;
    else if (v.soldier) jobs.soldier += 1;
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
    next: next && { name: next.name, houses: next.houses, pop: next.pop, needs: levelNeeds(world, city) },
    pop: people.length,
    housing: housing(city),
    houses: countDone(city, 'house'),
    farms: countDone(city, 'farm'),
    paddies: countDone(city, 'paddy'),
    markets: countDone(city, 'market'),
    storehouses: countDone(city, 'storehouse'),
    church: countDone(city, 'church') > 0,
    wall: city.level >= 1 ? wallProgress(world, city) : null,
    caravan: world.caravans.find((c) => c.cityId === city.id)?.phase ?? null,
    nextCaravan: countDone(city, 'market') ? Math.max(0, (city.nextCaravan ?? 0) - world.day) : null,
    maxStorehouses: maxStorehouses(city),
    buildings: city.buildings.filter((b) => b.done).length,
    site: s && { name: nameOf(s), pct: Math.floor((s.progress / BUILDINGS[s.type].buildTime) * 100) },
    res: { ...city.res },
    cap: storageCap(city),
    yesterday: city.yesterday,
    happiness: city.happiness,
    taxRate: city.taxRate,
    govern: { // the management tab
      tax: city.taxRate,
      taxSteps: GOVERN.tax,
      taxGold: Math.floor(city.villagers().length * city.taxRate * 20),
      taxMood: Math.round(city.taxRate * 100),
      priority: Object.fromEntries(Object.keys(GOVERN.groups).map((g) => [g, city.priority?.[g] ?? PRIORITY_NORMAL])),
      festival: { cost: festivalCost(city), days: city.festivalDays ?? 0, block: festivalBlock(world, city), happy: GOVERN.festival.happy },
    },
    born: city.born,
    died: city.died,
    ageDays: world.day - city.foundedDay,
    territory: territory(world, city).length,
    jobs,
    forest: city.forest ?? 0,
    forestTarget: FOREST.target,
    saplings: world.saplings.size,
    animals: animalStats(world, city),
    events: eventStats(world, city),
    season: seasonStats(world, city),
    army: armyStats(world, city),
    navy: navalStats(world, city),
    smelter: countDone(city, 'smelter') > 0,
    smithy: countDone(city, 'smithy') > 0,
    veins: city.veins ?? { iron: 0, silver: 0, gold: 0 }, // unworked veins within reach of the hall
    blessed: !!city.blessed, // the church held a silver rite last night
    tools: world.villagers.filter((v) => v.cityId === city.id && v.tool).length,
    sleeping: people.filter((v) => v.phase === 'sleep' && !isChild(v) && !v.soldier).length,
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
    player: city.player ?? 0,
    diplomacy: diplomacyStats(world, viewer, city), // how the viewer's town and this one get on (null for one's own)
    colony: colonyStats(world, city), // a colony's ties to its capital, or a capital's colonies
    build: { menu: buildMenu(world, city), auto: city.autoBuild !== false, orders: city.buildings.filter((b) => !b.done && b.byPlayer).length },
    foreign: !viewer || (viewer.player ?? 0) === (city.player ?? 0) ? foreignStats(world, city) : null, // one's own: every town met
  };
}
