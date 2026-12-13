// Colonies: a capital that has grown big enough sends settlers out to found a village of its own player. The village
// runs itself (the planner builds it; the player may build there too), sends a share of its gold and food to the
// capital every few days, and stays loyal while its people are happy. When loyalty runs out the people rise up:
// rebels take up arms in the village and fight the loyal soldiers there and any the capital sends. Crushed, the village
// settles down; left standing, it breaks away as a town of a new player.
// No Phaser; city.js binds the helpers it shares (see bindColony).
import { Rng } from './rng.js';
import { dist } from './iso.js';
import { T, idx, inBounds } from './mapgen.js';
import { soldiersOf, rise, COMBAT } from './military.js';
import { relation } from './kingdom.js';
import { fogOf } from './fog.js';

export const COLONY = {
  level: 2, // the capital must be a city (LEVELS index)
  pop: 80, // and this many people
  max: 2, // colonies per capital at level COLONY.level; one more for each level above (capital 3, kingdom 4)
  cooldown: 5, // days between two colonies of one capital
  towns: 24, // no new colony once the world has this many towns
  ring: [30, 90], // tiles from the capital's hall
  gap: 24, // tiles from any other hall
  settlers: 8, // adults who move out
  supplies: { food: 80, wood: 80, gold: 40 }, // from the capital's store, as far as it has them
  tribute: { every: 3, rates: [0, 0.1, 0.2, 0.3], start: 0.2, keep: 30, foodDays: 4 }, // a share of gold above KEEP and food above FOODDAYS of meals
  mood: 50, // happiness lost per 100% tribute rate
  loyalty: { start: 70, calm: 45, per: 0.4, rate: 20, garrison: 0.5, garrisonMax: 10, crushed: 50, aid: 10 },
  revolt: 20, // loyalty below this: an uprising
  rebels: { share: 0.4, min: 3, r: 4 }, // of the adults who are not soldiers
  hold: 2, // days rebels must hold the village with no loyal soldier left to win it
  aid: 100, // gold the capital sends to calm a village (+LOYALTY.aid)
};

let K = null;
export function bindColony(api) {
  K = api;
}

const playerOf = (c) => c?.player ?? 0;
const byId = (world, id) => world.cities.find((c) => c.id === id);
export const capitalOf = (world, city) => (city.parent ? byId(world, city.parent) : null);
export const coloniesOf = (world, city) => world.cities.filter((c) => c.parent === city.id);
const isHuman = (world, city) => (world.humans ?? [0]).includes(playerOf(city));
const ring = (a, x, y) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

// ---------------------------------------------------------------- founding

/** A site for a colony: open land with wood near, between RING tiles of the capital, clear of every hall, walkable from it. */
function colonySite(world, capital) {
  const m = world.map;
  const rng = (world.colonyRng ??= new Rng(world.seed * 6211 + 5));
  const [r0, r1] = COLONY.ring;
  let best = null;
  for (let t = 0; t < 500; t++) {
    let ux = rng.next() * 2 - 1, uy = rng.next() * 2 - 1; // a direction (exact math only: see iso.js dist)
    const n = dist(ux, uy) || 1;
    ux /= n;
    uy /= n;
    const d = r0 + rng.next() * (r1 - r0);
    const x = Math.round(capital.hall.x + ux * d), y = Math.round(capital.hall.y + uy * d);
    if (x < 6 || y < 6 || x >= m.w - 6 || y >= m.h - 6) continue;
    if (m.tile[idx(m, x, y)] !== T.GRASS) continue;
    if (world.cities.some((c) => ring(c.hall, x, y) < COLONY.gap)) continue;
    let score = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const k = m.tile[idx(m, x + dx, y + dy)];
      score += k === T.GRASS || k === T.SAND ? 2 : k === T.FOREST || k === T.STONE ? 1 : k === T.DESERT ? -1 : 0;
    }
    if (score < 100) continue;
    score -= d * 0.2; // closer is easier to hold
    if (best && score <= best.score) continue;
    best = { x, y, score };
  }
  if (!best) return null;
  return K.landPath(world, capital.hall.x, capital.hall.y + 1, best.x, best.y, 60000) ? best : null;
}

/** The capital sends settlers to found a village. Returns the colony or null. */
export function foundColony(world, capital) {
  const spot = colonySite(world, capital);
  if (!spot) return null;
  const movers = capital.villagers()
    .filter((v) => !K.isChild(v) && !v.soldier && !v.aboard && !v.boarding && !v.horse && v.id !== capital.leaderId)
    .slice(0, COLONY.settlers);
  if (movers.length < 3) return null;
  const colony = K.foundCity(world, spot.x, spot.y, 0);
  colony.player = playerOf(capital);
  colony.parent = capital.id;
  colony.banner = capital.banner;
  colony.loyalty = COLONY.loyalty.start;
  colony.tribute = COLONY.tribute.start;
  colony.nextTribute = world.day + COLONY.tribute.every;
  colony.fog = fogOf(world, capital); // one player, one fog (fog.js lights it from every town that shares it)
  colony.res.food = 0;
  colony.res.wood = 0;
  for (const [k, n] of Object.entries(COLONY.supplies)) {
    const q = Math.min(n, Math.floor(capital.res[k] ?? 0));
    if (q <= 0) continue;
    K.spend(capital, k, q);
    K.gain(colony, k, q);
  }
  for (const v of movers) {
    K.stopJob(world, v);
    v.carry = null;
    v.cityId = colony.id;
    const p = K.nearestWalkable(world, colony.hall.x, colony.hall.y + 1);
    v.x = p.x + 0.5;
    v.y = p.y + 0.5;
  }
  K.electLeader(world, colony);
  capital.nextColony = world.day + COLONY.cooldown;
  K.logEvent(world, capital, 'colony', `ชาวบ้าน ${movers.length} คนออกไปตั้งหมู่บ้าน${colony.name} (ส่งบรรณาการทุก ${COLONY.tribute.every} วัน)`, colony.hall.x, colony.hall.y);
  return colony;
}

// ---------------------------------------------------------------- every day

export function colonyEndOfDay(world) {
  for (const capital of [...world.cities]) {
    if (capital.parent || capital.level < COLONY.level || capital.villagers().length < COLONY.pop) continue;
    if (coloniesOf(world, capital).length >= COLONY.max + Math.max(0, capital.level - COLONY.level) || world.day < (capital.nextColony ?? 0) || world.cities.length >= COLONY.towns) continue;
    if (!foundColony(world, capital)) capital.nextColony = world.day + 1; // no room now: look again tomorrow
  }
  for (const colony of world.cities) {
    const capital = capitalOf(world, colony);
    if (!capital) continue;
    if (!isHuman(world, colony)) colony.tribute = colony.loyalty < 35 ? 0 : colony.loyalty > 70 ? 0.3 : 0.2; // a sim lord eases off when it must
    if (!colony.uprising && world.day >= colony.nextTribute) payTribute(world, colony, capital);
    const L = COLONY.loyalty;
    const garrison = Math.min(L.garrisonMax, soldiersOf(world, colony).length);
    colony.loyalty = Math.max(0, Math.min(100, colony.loyalty + (colony.happiness - L.calm) * L.per - colony.tribute * L.rate + garrison * L.garrison));
    if (!colony.uprising && colony.loyalty < COLONY.revolt) startUprising(world, colony, capital);
  }
}

/** Happiness a colony loses to the tribute it pays. */
export const tributeMood = (city) => (city.parent ? (city.tribute ?? 0) * COLONY.mood : 0);

function payTribute(world, colony, capital) {
  colony.nextTribute = world.day + COLONY.tribute.every;
  const R = COLONY.tribute;
  const meals = colony.villagers().length * 2 * R.foodDays;
  const gold = Math.floor(Math.max(0, colony.res.gold - R.keep) * colony.tribute);
  const food = Math.floor(Math.max(0, colony.res.food - meals) * colony.tribute);
  if (!gold && !food) return;
  K.spend(colony, 'gold', gold);
  K.spend(colony, 'food', food);
  K.gain(capital, 'gold', gold);
  K.gain(capital, 'food', food);
  colony.paid = (colony.paid ?? 0) + gold;
  const text = `${colony.name}ส่งบรรณาการ ทอง ${gold} อาหาร ${food}`;
  K.logEvent(world, capital, 'tribute', text, colony.hall.x, colony.hall.y);
  K.logEvent(world, colony, 'tribute', text, colony.hall.x, colony.hall.y);
}

// ---------------------------------------------------------------- the player's levers

/** The player sets a colony's tribute rate (one of COLONY.tribute.rates). */
export function setTribute(world, colony, rate) {
  if (!colony.parent || !COLONY.tribute.rates.includes(rate)) return 'ตั้งค่านี้ไม่ได้';
  colony.tribute = rate;
  return '';
}

/** The capital sends gold to a colony: its people calm down. */
export function aidColony(world, colony) {
  const capital = capitalOf(world, colony);
  if (!capital) return 'ไม่ใช่หมู่บ้านลูก';
  if (capital.res.gold < COLONY.aid) return 'ทองในเมืองหลวงไม่พอ';
  K.spend(capital, 'gold', COLONY.aid);
  K.gain(colony, 'gold', COLONY.aid);
  colony.loyalty = Math.min(100, colony.loyalty + COLONY.loyalty.aid);
  K.logEvent(world, colony, 'tribute', `${capital.name}ส่งทอง ${COLONY.aid} มาช่วยหมู่บ้าน`, colony.hall.x, colony.hall.y);
  return '';
}

// ---------------------------------------------------------------- uprising

function startUprising(world, colony, capital) {
  const adults = colony.villagers().filter((v) => !K.isChild(v) && !v.soldier && !v.aboard && !v.boarding);
  const n = Math.min(adults.length, Math.max(COLONY.rebels.min, Math.ceil(adults.length * COLONY.rebels.share)));
  if (n < COLONY.rebels.min) return;
  for (const v of adults.slice(-n)) rise(world, colony, v, colony.hall.x, colony.hall.y, COLONY.rebels.r);
  colony.uprising = { start: world.day, until: world.day + COLONY.hold, rebels: n };
  world.unrest = true;
  const text = `ชาวบ้าน${colony.name} ${n} คนลุกฮือเป็นกบฏ! ส่งทหารไปปราบภายใน ${COLONY.hold} วัน ไม่งั้นหมู่บ้านจะแยกตัว`;
  K.logEvent(world, capital, 'revolt', text, colony.hall.x, colony.hall.y);
  K.logEvent(world, colony, 'revolt', text, colony.hall.x, colony.hall.y);
}

const rebelsOf = (world, colony) => world.villagers.filter((v) => v.rebel === colony.id);

/** Loyal soldiers (of the colony's player, not rebels) inside the colony's area. */
function loyalNear(world, colony) {
  const R = K.radius(colony) + COMBAT.defend;
  return world.villagers.some((v) => v.soldier && !v.rebel && !v.aboard && playerOf(byId(world, v.cityId)) === playerOf(colony) && ring(colony.hall, Math.floor(v.x), Math.floor(v.y)) <= R);
}

/** Every 2 s while a village is in revolt: crushed when the last rebel falls, free when they hold it long enough. */
export function stepUprising(world, colony) {
  if (!colony.uprising) return;
  const capital = capitalOf(world, colony);
  const rebels = rebelsOf(world, colony);
  colony.uprising.rebels = rebels.length;
  if (!rebels.length) {
    colony.uprising = null;
    colony.loyalty = COLONY.loyalty.crushed;
    world.unrest = world.cities.some((c) => c.uprising);
    const text = `ปราบกบฏที่${colony.name}สำเร็จ หมู่บ้านกลับมาสงบ`;
    K.logEvent(world, colony, 'revolt', text, colony.hall.x, colony.hall.y);
    if (capital) K.logEvent(world, capital, 'revolt', text, colony.hall.x, colony.hall.y);
    return;
  }
  if (world.day < colony.uprising.until || loyalNear(world, colony)) return;
  breakAway(world, colony, capital, rebels);
}

/** The rebels won: the village becomes a town of a new player, hostile to its old lord. */
function breakAway(world, colony, capital, rebels) {
  const player = Math.max(...world.cities.map(playerOf), ...(world.humans ?? [0])) + 1;
  const old = colony.fog;
  colony.fog = old ? { state: old.state.slice(), lit: [], known: new Map(), all: old.all, ver: 0, owner: colony.id } : undefined;
  colony.player = player;
  colony.parent = undefined;
  colony.uprising = null;
  colony.tribute = 0;
  colony.banner = (colony.banner + 3) % 6;
  for (const v of world.villagers) if (v.cityId === colony.id && v.soldier && !v.rebel) { v.soldier = false; v.order = null; } // the old garrison is gone
  for (const v of rebels) { v.rebel = 0; v.order = { kind: 'guard' }; }
  const A = (colony.army ??= { target: 0, mode: 'volunteer', squads: [], unrest: 0, brokeDays: 0 });
  A.target = rebels.length;
  world.unrest = world.cities.some((c) => c.uprising);
  if (capital) {
    relation(world, capital, colony).opinion = -70;
    K.logEvent(world, capital, 'revolt', `${colony.name}แยกตัวเป็นอิสระ ไม่ส่งบรรณาการอีกแล้ว`, colony.hall.x, colony.hall.y);
  }
  K.logEvent(world, colony, 'revolt', `${colony.name}ประกาศอิสรภาพ`, colony.hall.x, colony.hall.y);
}

/** For the panel: a colony's ties to its capital, or a capital's colonies. */
export function colonyStats(world, city) {
  const capital = capitalOf(world, city);
  const row = (c) => ({
    id: c.id,
    name: c.name,
    pop: c.villagers().length,
    loyalty: Math.round(c.loyalty),
    happiness: c.happiness,
    tribute: c.tribute,
    nextTribute: Math.max(0, c.nextTribute - world.day),
    paid: c.paid ?? 0,
    uprising: c.uprising && { rebels: c.uprising.rebels, daysLeft: Math.max(0, c.uprising.until - world.day) },
  });
  return {
    capital: capital && { id: capital.id, name: capital.name },
    me: capital ? row(city) : null,
    colonies: coloniesOf(world, city).map(row),
    rates: COLONY.tribute.rates,
    aid: COLONY.aid,
    revolt: COLONY.revolt,
    every: COLONY.tribute.every,
  };
}
