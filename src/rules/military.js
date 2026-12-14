// Industry and the army. A smelter turns ore into iron, a smithy turns iron into tools (faster, bigger loads for
// gatherers) or arms (for soldiers). Every building costs gold each day. A barracks houses soldiers and grows with
// them; the player drafts or calls for volunteers, and orders soldiers (picked by squad, company or a drag box) to
// hold the barracks, patrol a fixed route, scatter over an area, hunt, or stand watch on the town wall.
// No Phaser here; city.js binds the helpers it shares (see bindMilitary).
import { elementMult } from './races.js';
import { dist } from './iso.js';
import { soldierVsKing, hurtKing, KING, onKing, raceOfCity } from './king.js';
import { T, idx, inBounds, ORE, ORE_KINDS } from './mapgen.js';
import { Rng } from './rng.js';
import { findAnimalWork, huntBear, dismount, SPECIES } from './animals.js';
import { atWar } from './naval.js';

export const INDUSTRY = {
  // miners dig ore out of the veins in the mountains (mapgen ORE_KINDS)
  mine: { score: 1.3, perMiners: 15, reach: 44, near: 30, iron: 30, silver: 20, goldChance: 0.25 },
  smelt: {
    workers: 2,
    gold: { goldOre: 1, wood: 3, out: 30 }, // -> 30 gold into the treasury
    silver: { silverOre: 2, wood: 2 }, // -> 1 silver bar
    iron: { ore: 2, wood: 2 }, // -> 1 iron
    ironKeep: 40, // stop smelting iron with this much in store
  },
  smith: { iron: 1, workers: 2 }, // -> 1 tool or 1 arms
  smelterOre: { ore: 8, silverOre: 4, goldOre: 1 }, // any of these in stock before a town builds its smelter
  smithyIron: 3, // iron in stock (or a smelter) before it builds a smithy
  tool: { uses: 30, carry: 2, speed: 0.75, hit: 1.5, share: 0.5 }, // a tool lasts USES loads; SHARE of workers want one
  arms: { hit: 2.5, hp: 4 }, // iron arms: an armed soldier strikes harder and has more hit points
  // silver: caravans pay well for it, the church holds a silver rite, the smithy silvers soldiers' blades
  silver: { price: 12, keep: 4, sell: 10, rite: 1, happy: 5, coat: 1, hit: 3.5 },
};

export const ARMY = {
  squad: 10, // หมู่
  company: 50, // กองร้อย = 5 squads
  battalion: 200, // กองพัน = 4 companies
  wage: 2, // gold per soldier per day
  meals: 3, // food per soldier per day (civilians eat 2)
  maxShare: 0.5, // at most this share of the adults may serve
  volunteer: [0.05, 0.15], // a day's chance an adult volunteers: base + happiness share
  unrest: 3, // happiness lost per conscript, halving every day
  broke: 15, // happiness lost on a day the upkeep could not be paid in full
  desertAfter: 2, // unpaid days before soldiers start to desert (one a day)
  barracks: { size: 2, max: 4, maxByLevel: [3, 4, 5, 6, 6], perTile: 3, cost: { wood: 40, stone: 20, gold: 20 }, buildTime: 18, growCost: { wood: 8, stone: 4 }, perLevel: [1, 2, 4, 6, 8], ring: [18, 24], ringOut: [2, 8] }, // RING: tiles from the hall, past the widest wall ring (16) and its lane, so a later wall never runs through a camp; inside the wall a camp keeps a free tile before it
  guardSpread: 2, // soldiers holding the barracks stand within this many tiles of it
  scatter: [3, 5, 8], // radius choices for a scattered patrol (tiles)
  wait: [2, 5], // seconds a soldier holds a spot before the next
  march: 200, // BFS steps for a march order
  far: 40, // tiles: a march farther than this is found with A* (landPath), any length
  hunt: 40, // BFS steps a soldier looks for game
  sight: 9, // tiles a wall guard sees
  sally: 4, // soldiers holding the barracks sent after a bear a guard spots
};

/** Soldiers of players at war fight on sight; an expedition marches on an enemy town and plunders its hall. */
export const COMBAT = {
  sight: 6, // tiles a soldier spots an enemy soldier
  defend: 8, // tiles past its territory a soldier at home goes after one
  hit: 2, // damage per blow × hitPower (bare 1, tool 1.5, arms 2.5, silvered 3.5); a villager has 10 hp (+4 armed)
  every: 1, // seconds between blows
  reach: 1.3, // tiles: close enough to strike
  archer: 4, // tiles a soldier on the wall shoots
  step: 25, // route points a marching soldier takes at a time (short BFS legs along a shared A* route)
  raid: { gold: 0.08, max: 40, food: 10, at: 3 }, // each raider at the hall takes this share of the gold (up to MAX) and food
};

export const ORDERS = {
  attack: 'บุกเมือง',
  return: 'กลับเมือง',
  guard: 'ประจำค่าย',
  patrol: 'ลาดตระเวนตามเส้นทาง',
  scatter: 'กระจายกำลัง',
  hunt: 'ล่าสัตว์',
  wall: 'เฝ้ากำแพง',
};

let K = null; // helpers from city.js
export function bindMilitary(api) {
  K = api;
}

const ringDist = (p, x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
const byId = (list, id) => list.find((o) => o.id === id);
export const isSoldier = (v) => !!v.soldier;
const rngOf = (world) => (world.armyRng ??= new Rng(world.seed * 4801 + 29));

export function armyOf(city) {
  return (city.army ??= { target: 0, mode: 'volunteer', squads: [], unrest: 0, brokeDays: 0 });
}
export const soldiersOf = (world, city) => world.villagers.filter((v) => v.cityId === city.id && v.soldier && !v.rebel); // rebels are no one's army
const barracksOf = (city) => city.buildings.filter((b) => b.type === 'barracks');
export const barracksCap = (b) => b.w * b.h * ARMY.barracks.perTile;
/** Beds in finished barracks. */
export const armyBeds = (city) => barracksOf(city).filter((b) => b.done).reduce((n, b) => n + barracksCap(b), 0);
const maxBarracks = (city) => ARMY.barracks.perLevel[city.level] ?? 1;
const adultsOf = (world, city) => world.villagers.filter((v) => v.cityId === city.id && !K.isChild(v));
/** Most soldiers the city may keep: the adult share, and beds in its barracks. */
export const draftLimit = (world, city) => Math.min(Math.floor(adultsOf(world, city).length * ARMY.maxShare), armyBeds(city));

// ---------------------------------------------------------------- upkeep

/** Today's bill: each finished building's upkeep plus soldiers' wages, in gold. */
export function upkeepOf(world, city) {
  let buildings = 0;
  for (const b of city.buildings) if (b.done) buildings += K.BUILDINGS[b.type].upkeep ?? 0;
  buildings = Math.round(buildings);
  const wages = soldiersOf(world, city).length * ARMY.wage;
  const ships = K.shipUpkeep ? K.shipUpkeep(world, city) : 0;
  return { buildings, wages, ships, total: buildings + wages + ships };
}

/** Pay the day's upkeep. Short of gold: pay what there is, the city is broke (no new building, unhappy). */
export function payUpkeep(world, city) {
  const A = armyOf(city);
  const bill = upkeepOf(world, city);
  const paid = Math.min(bill.total, Math.max(0, city.res.gold));
  if (paid) K.spend(city, 'gold', paid);
  city.broke = paid < bill.total;
  if (!city.broke) {
    A.brokeDays = 0;
    return;
  }
  A.brokeDays += 1;
  K.logEvent(world, city, 'broke', `ทองไม่พอจ่ายค่าบำรุง (ขาด ${bill.total - paid}) หยุดสร้างอาคารใหม่`, city.hall.x, city.hall.y);
  if (A.brokeDays >= ARMY.desertAfter) {
    const s = soldiersOf(world, city);
    const v = s[s.length - 1];
    if (v) {
      discharge(world, city, v);
      A.target = Math.min(A.target, soldiersOf(world, city).length);
      K.logEvent(world, city, 'army', `${v.name} หนีทัพเพราะไม่ได้ค่าจ้าง`, Math.floor(v.x), Math.floor(v.y));
    }
  }
}

/** Happiness lost to the draft and an unpaid bill. */
export function armyMood(city) {
  const A = armyOf(city);
  return Math.round(A.unrest) + (city.broke ? ARMY.broke : 0);
}

export function armyEndOfDay(world, city) {
  const A = armyOf(city);
  A.unrest *= 0.5;
  if (A.unrest < 0.5) A.unrest = 0;
  for (const b of barracksOf(city)) b.full = false; // look again tomorrow (someone may have stood in the way)
}

// ---------------------------------------------------------------- industry

/** Ore kinds (ORE ids) the city wants dug now. */
export function wantedOres(city) {
  if (city.level < 1) return [];
  const M = INDUSTRY.mine;
  const out = [];
  if (city.res.ore < M.iron) out.push(ORE.IRON);
  if (city.res.silverOre < M.silver) out.push(ORE.SILVER);
  out.push(ORE.GOLD); // gold is always welcome
  return out;
}

/** Plan tick: is a wanted vein within reach of the hall? (cached, so idle villagers don't search far for nothing) */
export function scanVeins(world, city) {
  const m = world.map;
  const want = new Set(wantedOres(city));
  const R = INDUSTRY.mine.near;
  city.veins = { iron: 0, silver: 0, gold: 0 };
  let any = false;
  for (let y = city.hall.y - R; y <= city.hall.y + R; y++) {
    for (let x = city.hall.x - R; x <= city.hall.x + R; x++) {
      if (!inBounds(m, x, y)) continue;
      const i = idx(m, x, y);
      const k = m.ore[i];
      if (!k || m.tile[i] !== T.STONE || !m.amount[i]) continue;
      city.veins[ORE_KINDS[k].key] += 1;
      if (want.has(k)) any = true;
    }
  }
  city.veinNear = any;
}

/** A miner's target: a vein of a kind the city wants. */
export function isMineTarget(world, city, i) {
  const m = world.map;
  return m.tile[i] === T.STONE && m.amount[i] > 0 && m.ore[i] > 0 && wantedOres(city).includes(m.ore[i]);
}

/** A miner's strike: what comes out of vein tile i for a load of `load`. Gold is hard to find: mostly rubble. */
export function digOre(world, city, i, load) {
  const m = world.map;
  const k = m.ore[i];
  const took = Math.min(load, m.amount[i]);
  m.amount[i] -= took;
  if (k === ORE.IRON) return { kind: 'ore', n: took };
  if (k === ORE.SILVER) return { kind: 'silverOre', n: Math.max(1, Math.round(took / 2)) };
  if (rngOf(world).next() < INDUSTRY.mine.goldChance) {
    const x = i % m.w, y = Math.floor(i / m.w);
    K.logEvent(world, city, 'gold', 'คนขุดแร่พบแร่ทอง!', x, y);
    return { kind: 'goldOre', n: 1 };
  }
  return { kind: 'stone', n: took }; // rubble from the gold seam
}

const workers = (world, city, job) => world.villagers.filter((v) => v.cityId === city.id && v.job === job).length;
const civilians = (world, city) => adultsOf(world, city).filter((v) => !v.soldier);

/** Arms still wanted: unarmed soldiers and recruits to come, less arms in store. */
function armsNeed(world, city) {
  const s = soldiersOf(world, city);
  const unarmed = s.filter((v) => !v.arms).length + Math.max(0, armyOf(city).target - s.length);
  return unarmed - city.res.arms;
}
function toolsNeed(world, city) {
  const civ = civilians(world, city);
  return Math.ceil(civ.length * INDUSTRY.tool.share) - civ.filter((v) => v.tool).length - city.res.tools;
}

/** The smelting recipe that can run now, or null: gold first, then iron and silver by turns. */
function smeltRecipe(city) {
  const S = INDUSTRY.smelt;
  const can = (kind) =>
    !(kind === 'iron' && city.res.iron >= S.ironKeep) && Object.entries(S[kind]).every(([k, n]) => k === 'out' || city.res[k] >= n);
  const turn = city.smeltLast === 'iron' ? ['silver', 'iron'] : ['iron', 'silver'];
  return ['gold', ...turn].find(can) ?? null;
}

export function industryScores(world, city) {
  const done = (type) => city.buildings.some((b) => b.type === type && b.done);
  const smelt = done('smelter') && smeltRecipe(city) && workers(world, city, 'smelt') < INDUSTRY.smelt.workers;
  const smith = done('smithy') && city.res.iron >= INDUSTRY.smith.iron && workers(world, city, 'smith') < INDUSTRY.smith.workers &&
    (armsNeed(world, city) > 0 || toolsNeed(world, city) > 0);
  const M = INDUSTRY.mine;
  const pop = world.villagers.filter((v) => v.cityId === city.id).length;
  const mine = city.veinNear && workers(world, city, 'mine') < 1 + Math.floor(pop / M.perMiners);
  return { smelt: smelt ? 1.5 : 0, smith: smith ? 1.5 : 0, mine: mine ? M.score : 0 };
}

/** The town wants a smelter or a smithy next (planner), or null. */
export function wantIndustry(world, city) {
  if (city.level < 1) return null;
  const has = (type) => city.buildings.some((b) => b.type === type);
  if (!has('smelter') && Object.entries(INDUSTRY.smelterOre).some(([k, n]) => city.res[k] >= n)) return 'smelter';
  if (!has('smithy') && (city.res.iron >= INDUSTRY.smithyIron || city.buildings.some((b) => b.type === 'smelter' && b.done))) return 'smithy';
  return null;
}

/** A smelter or smith finished a piece: take the inputs from the store, return what they carry home (or null). */
export function craft(world, city, v) {
  if (v.job === 'smelt') {
    const kind = smeltRecipe(city);
    if (!kind) return null;
    const r = INDUSTRY.smelt[kind];
    for (const [k, n] of Object.entries(r)) if (k !== 'out') K.spend(city, k, n);
    if (kind !== 'gold') city.smeltLast = kind;
    v.xp += 1;
    if (kind === 'gold') return { kind: 'gold', n: r.out };
    return { kind: kind === 'silver' ? 'silver' : 'iron', n: 1 };
  }
  if (city.res.iron < INDUSTRY.smith.iron) return null;
  const kind = armsNeed(world, city) > 0 ? 'arms' : toolsNeed(world, city) > 0 ? 'tools' : null;
  if (!kind) return null;
  K.spend(city, 'iron', INDUSTRY.smith.iron);
  v.xp += 1;
  return { kind, n: 1 };
}

// ---------------------------------------------------------------- silver

/** Day end: the church holds a silver rite if there is silver (happier town tomorrow). */
export function silverRite(city) {
  const S = INDUSTRY.silver;
  city.blessed = city.buildings.some((b) => b.type === 'church' && b.done) && city.res.silver >= S.rite;
  if (city.blessed) K.spend(city, 'silver', S.rite);
  return city.blessed ? S.happy : 0;
}

/** Silver bars a caravan buys: what is above KEEP, up to SELL. */
export const silverForSale = (city) => Math.max(0, Math.min(INDUSTRY.silver.sell, city.res.silver - INDUSTRY.silver.keep));

/** An armed soldier gets a silvered blade at the smithy while silver is spare. */
function silverBlade(city, v) {
  const S = INDUSTRY.silver;
  if (!v.arms || v.silvered || !city.buildings.some((b) => b.type === 'smithy' && b.done)) return;
  if (city.res.silver < S.coat + S.keep / 2) return; // keep some for the church
  K.spend(city, 'silver', S.coat);
  v.silvered = true;
}

const TOOL_JOBS = new Set(['wood', 'stone', 'food', 'plant', 'herd', 'hunt']);
/** A gatherer setting out takes a tool from the store if they have none. */
export function takeTool(world, city, v) {
  if (v.tool || v.soldier || !TOOL_JOBS.has(v.job) || city.res.tools < 1) return;
  K.spend(city, 'tools', 1);
  v.tool = INDUSTRY.tool.uses;
}
/** Extra load for this trip (and the tool wears). */
export function toolLoad(v) {
  if (!v.tool) return 0;
  v.tool -= 1;
  return INDUSTRY.tool.carry;
}
export const toolSpeed = (v) => (v.tool ? INDUSTRY.tool.speed : 1);
/** How hard this villager strikes game or a bear. */
export const hitPower = (v) => (v.silvered ? INDUSTRY.silver.hit : v.arms ? INDUSTRY.arms.hit : v.tool ? INDUSTRY.tool.hit : 1);

// ---------------------------------------------------------------- barracks

/** Tile can be part of barracks `b` (null for a new one): free land, inside the town clear of the wall, or out past the widest ring. */
const barracksRing = (city) => {
  const B = ARMY.barracks;
  return [Math.max(B.ring[0], K.radius(city) + B.ringOut[0]), Math.max(B.ring[1], K.radius(city) + B.ringOut[1])];
};

function barracksTileOk(world, city, x, y, b) {
  const m = world.map;
  if (!inBounds(m, x, y)) return false;
  const i = idx(m, x, y);
  if (world.occ[i] || m.berries[i] || world.saplings.has(i)) return false;
  if (m.tile[i] !== T.GRASS && m.tile[i] !== T.SAND && m.tile[i] !== T.DESERT) return false;
  const d = ringDist(city.hall, x, y);
  const r = K.radius(city);
  const [R0, R1] = barracksRing(city);
  if (!((d >= 2 && d <= r - 2) || (d >= R0 && d <= R1))) return false;
  if (world.cities.some((c) => c !== city && ringDist(c.hall, x, y) <= K.radius(c) + 2)) return false;
  for (const v of world.villagers) {
    if (Math.floor(v.x) === x && Math.floor(v.y) === y) return false;
    if (v.path.length && v.path[0][0] === x && v.path[0][1] === y) return false;
  }
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!inBounds(m, x + dx, y + dy)) continue;
    const o = world.occ[idx(m, x + dx, y + dy)];
    if (o && (!b || o !== b.id)) return false;
  }
  return true;
}

function findBarracksSpot(world, city) {
  const n = ARMY.barracks.size;
  const { x: hx, y: hy } = city.hall;
  for (let r = 2; r <= barracksRing(city)[1]; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        let ok = true;
        for (let j = 0; j < n && ok; j++) for (let i = 0; i < n && ok; i++) ok = barracksTileOk(world, city, hx + dx + i, hy + dy + j, null);
        if (ok && K.reachable(world, city, hx + dx, hy + dy, n, n)) return { x: hx + dx, y: hy + dy };
      }
    }
  }
  return null;
}

/** Beds the city will have once every barracks (built or going up) is done. */
const plannedBeds = (city) => barracksOf(city).reduce((n, b) => n + barracksCap(b), 0);
/** The widest a barracks may grow in this town: a camp of tents becomes a fort as the town grows. */
export const barracksMax = (city) => ARMY.barracks.maxByLevel[city.level] ?? ARMY.barracks.max;
const canGrow = (city, b) => b.done && !b.full && (b.w < barracksMax(city) || b.h < barracksMax(city));

/** The army wants more beds than there will be, and no barracks can grow: plan a new one. */
export function wantBarracks(world, city) {
  const A = armyOf(city);
  if (A.target <= plannedBeds(city)) return false;
  const all = barracksOf(city);
  if (all.some((b) => !b.done || canGrow(city, b))) return false;
  return all.length < maxBarracks(city);
}

export function planBarracks(world, city) {
  const spot = findBarracksSpot(world, city);
  if (!spot) return false;
  for (const [k, n] of Object.entries(ARMY.barracks.cost)) K.spend(city, k, n);
  const n = ARMY.barracks.size;
  K.placeBuilding(world, city, 'barracks', spot.x, spot.y, false, undefined, { w: n, h: n });
  K.logEvent(world, city, 'plan', 'เริ่มสร้างค่ายทหาร', spot.x, spot.y);
  return true;
}

/** Barracks grow a row or a column (paid per tile) while the army wants more beds than there are. */
export function growBarracks(world, city) {
  const A = armyOf(city);
  if (A.target <= plannedBeds(city)) return;
  const G = ARMY.barracks.growCost;
  for (const b of barracksOf(city)) {
    if (!canGrow(city, b)) continue;
    const max = barracksMax(city);
    const options = [];
    if (b.w < max) {
      options.push({ x: b.x, w: b.w + 1, tiles: Array.from({ length: b.h }, (_, j) => [b.x + b.w, b.y + j]) });
      options.push({ x: b.x - 1, w: b.w + 1, tiles: Array.from({ length: b.h }, (_, j) => [b.x - 1, b.y + j]) });
    }
    if (b.h < max) {
      options.push({ y: b.y, h: b.h + 1, tiles: Array.from({ length: b.w }, (_, i) => [b.x + i, b.y + b.h]) });
      options.push({ y: b.y - 1, h: b.h + 1, tiles: Array.from({ length: b.w }, (_, i) => [b.x + i, b.y - 1]) });
    }
    options.sort((p, q) => p.tiles.length - q.tiles.length);
    const fits = options.filter((o) => o.tiles.every(([x, y]) => barracksTileOk(world, city, x, y, b)));
    if (!fits.length) {
      b.full = true; // boxed in: the next beds come from a new barracks
      continue;
    }
    for (const o of fits) {
      const n = o.tiles.length;
      if (Object.entries(G).some(([k, c]) => city.res[k] < c * n)) return;
      for (const [k, c] of Object.entries(G)) K.spend(city, k, c * n);
      if (o.x !== undefined) { b.x = o.x; b.w = o.w; }
      if (o.y !== undefined) { b.y = o.y; b.h = o.h; }
      for (const [x, y] of o.tiles) K.occupy(world, b, x, y);
      b.grown = (b.grown ?? 0) + 1;
      K.logEvent(world, city, 'army', `ขยายค่ายทหารเป็น ${b.w}×${b.h} (${barracksCap(b)} เตียง)`, b.x, b.y);
      return;
    }
  }
}

/** The barracks a soldier sleeps in (filled in enlistment order), or null. */
export function barracksFor(world, city, v) {
  const n = soldiersOf(world, city).indexOf(v);
  let beds = 0;
  for (const b of barracksOf(city)) {
    if (!b.done) continue;
    beds += barracksCap(b);
    if (n < beds) return b;
  }
  return null;
}

// ---------------------------------------------------------------- recruiting

/** Player: how many soldiers the city keeps, and how it gets them ('draft' at once, or 'volunteer' over time). */
export function setDraft(world, city, { target, mode }) {
  const A = armyOf(city);
  if (target !== undefined) A.target = Math.max(0, Math.min(ARMY.battalion * 4, Math.floor(target)));
  if (mode === 'draft' || mode === 'volunteer') A.mode = mode;
}

function squadOrder(city, squad) {
  return squad.order ?? { kind: 'guard' };
}

function enlist(world, city, v) {
  const A = armyOf(city);
  K.stopJob(world, v);
  dismount(world, v);
  if (v.carry && v.carry.kind !== 'plant') K.gain(city, v.carry.kind, v.carry.n); // drop the load at the store
  v.carry = null;
  if (v.tool) { K.gain(city, 'tools', 1); v.tool = 0; }
  let squad = A.squads.find((s) => s.ids.length < ARMY.squad);
  if (!squad) {
    squad = { ids: [], order: null };
    A.squads.push(squad);
  }
  squad.ids.push(v.id);
  v.soldier = { since: world.day };
  v.order = copyOrder(squadOrder(city, squad), v);
  v.job = 'soldier';
  v.waitT = 0.3;
}

/** Back to civilian life: off the wall, arms back in the store. */
export function discharge(world, city, v) {
  const A = armyOf(city);
  climbDown(world, v);
  K.stopJob(world, v);
  for (const s of A.squads) s.ids = s.ids.filter((id) => id !== v.id);
  A.squads = A.squads.filter((s) => s.ids.length);
  if (v.arms) {
    K.gain(city, 'arms', 1);
    v.arms = false;
    v.silvered = false; // the silvering wears off in the store
    v.maxHp -= INDUSTRY.arms.hp;
    v.hp = Math.min(v.hp, v.maxHp);
  }
  v.soldier = null;
  v.order = null;
  v.job = 'idle';
}

/** A soldier died or left the city: off the roll. */
export function leaveArmy(world, city, v) {
  if (!v.soldier) return;
  const A = armyOf(city);
  for (const s of A.squads) s.ids = s.ids.filter((id) => id !== v.id);
  A.squads = A.squads.filter((s) => s.ids.length);
}

/** Who may be called up: grown, not old, not the leader, not hurt, not already serving. */
function eligible(world, city) {
  return adultsOf(world, city)
    .filter((v) => !v.soldier && !K.isElder(v) && v.id !== city.leaderId && v.hp >= v.maxHp * 0.6 && !v.posse && !v.aboard && !v.boarding)
    .sort((p, q) => (p.job === 'idle' ? 0 : 1) - (q.job === 'idle' ? 0 : 1) || p.ageDays - q.ageDays || p.id - q.id);
}

/** Every plan tick: grow the barracks, call up or send home soldiers toward the target. */
export function stepArmy(world, city, dt) {
  const A = armyOf(city);
  if (!city.broke) growBarracks(world, city);
  let s = soldiersOf(world, city);
  while (s.length > A.target) {
    const v = [...s].reverse().find((o) => !o.aboard && !o.boarding) ?? s[s.length - 1]; // those at sea last
    if (v.aboard || v.boarding) break; // the rest come home first
    discharge(world, city, v);
    s = soldiersOf(world, city);
  }
  const room = Math.min(A.target, draftLimit(world, city)) - s.length;
  if (room <= 0) return;
  const pool = eligible(world, city);
  if (A.mode === 'draft') {
    const take = pool.slice(0, room);
    for (const v of take) enlist(world, city, v);
    if (take.length) {
      A.unrest += take.length * ARMY.unrest;
      K.logEvent(world, city, 'army', `เกณฑ์ทหาร ${take.length} คน ชาวเมืองไม่ค่อยพอใจ`, city.hall.x, city.hall.y);
    }
    return;
  }
  const rng = rngOf(world);
  const p = (ARMY.volunteer[0] + (ARMY.volunteer[1] * city.happiness) / 100) * (dt / K.DAY);
  let n = 0;
  for (const v of pool) {
    if (n >= room) break;
    if (rng.next() >= p) continue;
    enlist(world, city, v);
    n++;
    K.logEvent(world, city, 'army', `${v.name} อาสาเป็นทหาร`, Math.floor(v.x), Math.floor(v.y));
  }
}

// ---------------------------------------------------------------- orders

function copyOrder(o, v) {
  const c = { ...o };
  if (o.kind === 'patrol') {
    // start at the nearest point of the route
    let best = 0, bd = Infinity;
    o.route.forEach(([x, y], i) => {
      const d = dist(x + 0.5 - v.x, y + 0.5 - v.y);
      if (d < bd) { bd = d; best = i; }
    });
    c.route = o.route.map((p) => [...p]);
    c.i = best;
  }
  return c;
}

/** Validate an order from the player; returns a clean copy or null. */
function cleanOrder(world, order) {
  const m = world.map;
  const ok = (x, y) => Number.isInteger(x) && Number.isInteger(y) && inBounds(m, x, y);
  switch (order?.kind) {
    case 'guard':
    case 'hunt':
    case 'wall':
      return { kind: order.kind };
    case 'patrol': {
      const route = (order.route ?? []).filter(([x, y]) => ok(x, y)).slice(0, 8);
      return route.length >= 2 ? { kind: 'patrol', route, i: 0 } : null;
    }
    case 'attack': {
      const foe = world.cities.find((c) => c.id === order.cityId);
      if (!foe) return null;
      return { kind: 'attack', cityId: foe.id, x: foe.hall.x, y: foe.hall.y, route: order.route ?? null };
    }
    case 'return':
      return { kind: 'return', route: order.route ?? null };
    case 'scatter':
      if (!ok(order.x, order.y)) return null;
      return { kind: 'scatter', x: order.x, y: order.y, r: Math.max(1, Math.min(12, Math.floor(order.r ?? ARMY.scatter[1]))) };
    default:
      return null;
  }
}

/** Player: give soldiers (by villager id) an order. Whole squads keep it for their next recruits. Returns how many took it. */
export function orderSoldiers(world, city, ids, order) {
  const o = cleanOrder(world, order);
  if (!o) return 0;
  const A = armyOf(city);
  const want = new Set(ids);
  if ((o.kind === 'attack' || o.kind === 'return') && !o.route) { // one A* for the whole column, from where they stand
    const them = soldiersOf(world, city).filter((v) => want.has(v.id));
    if (them.length) {
      const sx = Math.floor(them.reduce((n, v) => n + v.x, 0) / them.length), sy = Math.floor(them.reduce((n, v) => n + v.y, 0) / them.length);
      const s = K.nearestWalkable(world, sx, sy);
      const [gx, gy] = o.kind === 'attack' ? [o.x, o.y] : [city.hall.x, city.hall.y];
      if (Math.max(Math.abs(gx - s.x), Math.abs(gy - s.y)) > ARMY.far) o.route = K.landPath(world, s.x, s.y, gx, gy)?.path ?? null;
    }
  }
  let n = 0;
  for (const v of soldiersOf(world, city)) {
    if (!want.has(v.id) || v.aboard || v.boarding) continue; // aboard a ship: the ship's orders hold
    climbDown(world, v);
    K.stopJob(world, v);
    v.job = 'soldier';
    v.order = copyOrder(o, v);
    v.post = null;
    v.waitT = 0;
    n++;
  }
  for (const s of A.squads) if (s.ids.every((id) => want.has(id))) s.order = o;
  return n;
}

/** Soldier ids in a squad, company or battalion (level 'squad' | 'company' | 'battalion', index from 0). */
export function unitMembers(city, level, i) {
  const A = armyOf(city);
  const per = level === 'battalion' ? ARMY.battalion / ARMY.squad : level === 'company' ? ARMY.company / ARMY.squad : 1;
  return A.squads.slice(i * per, (i + 1) * per).flatMap((s) => s.ids);
}

function march(world, v, gx, gy, wait) {
  const sx = Math.floor(v.x), sy = Math.floor(v.y);
  v.marchWait = wait;
  if (sx === gx && sy === gy) {
    v.phase = 'idle';
    v.waitT = wait;
    return true;
  }
  if (Math.max(Math.abs(gx - sx), Math.abs(gy - sy)) > ARMY.far) {
    // a long march (across the map, exploring): A* instead of the flood
    const far = K.landPath(world, sx, sy, gx, gy);
    if (!far) return false;
    v.path = far.path.slice(1);
  } else {
    const found = K.bfs(world, sx, sy, (x, y) => x === gx && y === gy, ARMY.march);
    if (!found) return false;
    v.path = found.path.slice(1);
    if (K.isWalkable(world, gx, gy)) v.path.push([gx, gy]);
  }
  v.phase = 'march';
  return true;
}

/** A random walkable tile within r of (cx, cy). */
function spotNear(world, cx, cy, r) {
  const rng = rngOf(world);
  for (let t = 0; t < 12; t++) {
    const x = cx + rng.int(-r, r), y = cy + rng.int(-r, r);
    if (K.isWalkable(world, x, y)) return [x, y];
  }
  return null;
}

const waitTime = (world) => ARMY.wait[0] + rngOf(world).next() * (ARMY.wait[1] - ARMY.wait[0]);

function holdNear(world, city, v, b) {
  const c = b ? [b.x + Math.floor(b.w / 2), b.y + b.h] : [city.hall.x, city.hall.y + 1];
  const p = spotNear(world, c[0], c[1], ARMY.guardSpread + (b ? Math.max(b.w, b.h) : 0));
  if (!p || !march(world, v, p[0], p[1], waitTime(world))) {
    v.phase = 'idle';
    v.waitT = 2;
  }
}

/** An idle soldier picks up its order again. */
export function soldierThink(world, city, v) {
  v.job = 'soldier';
  v.path = [];
  const o = v.order ?? (v.order = { kind: 'guard' });
  if (o.kind === 'wall') return goToPost(world, city, v); // the watch stands day and night
  if (o.kind === 'attack' || o.kind === 'return') {
    if (K.isBedTime(K.clock(world).hour)) { // on campaign: they camp where they are
      v.phase = 'sleep';
      v.path = [];
      return;
    }
    return o.kind === 'attack' ? thinkAttack(world, city, v, o) : thinkReturn(world, city, v, o);
  }
  if (K.isBedTime(K.clock(world).hour)) return K.goToBed(world, city, v);
  if (!v.arms && city.res.arms >= 1) {
    K.spend(city, 'arms', 1);
    v.arms = true;
    v.maxHp += INDUSTRY.arms.hp;
    v.hp += INDUSTRY.arms.hp;
  }
  silverBlade(city, v);
  if (o.kind === 'guard') return holdNear(world, city, v, barracksFor(world, city, v));
  if (o.kind === 'patrol') {
    const [x, y] = o.route[o.i % o.route.length];
    o.i = (o.i + 1) % o.route.length;
    if (!march(world, v, x, y, 0.5)) { v.phase = 'idle'; v.waitT = 1; }
    return;
  }
  if (o.kind === 'scatter') {
    const p = spotNear(world, o.x, o.y, o.r);
    if (!p || !march(world, v, p[0], p[1], waitTime(world))) { v.phase = 'idle'; v.waitT = 1.5; }
    return;
  }
  if (o.kind === 'hunt') {
    const found = findAnimalWork(world, city, v, 'hunt', ARMY.hunt);
    if (!found) return holdNear(world, city, v, null); // nothing in reach: wait by the hall
    v.job = 'hunt';
    v.phase = 'toWork';
    v.path = found.path.slice(1);
    v.target = { x: found.tx, y: found.ty };
  }
}

// ---------------------------------------------------------------- war

const byCity = (world, id) => world.cities.find((c) => c.id === id);
const playerOf = (c) => c?.player ?? 0;
const hostile = (world, a, b) => atWar(world, playerOf(a), playerOf(b));
/** Soldier v of town cv against soldier u of town cu: rebels fight the loyal soldiers of their own player; others fight towns at war. */
const foeOf = (world, v, cv, u, cu) => (v.rebel || u.rebel ? !v.rebel !== !u.rebel && playerOf(cv) === playerOf(cu) : cu !== cv && hostile(world, cv, cu));

/** A villager of a colony in revolt takes up arms: a rebel who holds the village around (x, y). */
export function rise(world, city, v, x, y, r) {
  climbDown(world, v);
  K.stopJob(world, v);
  v.carry = null;
  v.soldier = true;
  v.rebel = city.id;
  v.job = 'soldier';
  v.order = { kind: 'scatter', x, y, r };
  v.post = null;
}

/** Walk a long way along a shared route: to a point COMBAT.step ahead of the nearest one, or straight to (gx, gy) when close. */
function follow(world, v, route, gx, gy, wait) {
  const x = Math.floor(v.x), y = Math.floor(v.y);
  if (!route?.length || Math.max(Math.abs(gx - x), Math.abs(gy - y)) <= ARMY.far) return march(world, v, gx, gy, wait);
  let best = 0, bd = Infinity;
  for (let i = 0; i < route.length; i++) {
    const d = Math.abs(route[i][0] - x) + Math.abs(route[i][1] - y);
    if (d < bd) { bd = d; best = i; }
  }
  const [px, py] = route[Math.min(route.length - 1, best + COMBAT.step)];
  return march(world, v, px, py, 0.1);
}

function thinkAttack(world, city, v, o) {
  const foe = byCity(world, o.cityId);
  if (foe && foe.uprising && playerOf(foe) === playerOf(city)) { // put down a revolt: stand by the hall, engage() finds the rebels
    if (Math.max(Math.abs(Math.floor(v.x) - foe.hall.x), Math.abs(Math.floor(v.y) - foe.hall.y)) <= COMBAT.raid.at + 1) { v.phase = 'idle'; v.waitT = 1; return; }
    const p = spotNear(world, foe.hall.x, foe.hall.y, 2) ?? [foe.hall.x, foe.hall.y + 1];
    if (!follow(world, v, o.route, p[0], p[1], 0.5)) { v.phase = 'idle'; v.waitT = 2; }
    return;
  }
  if (!foe || !hostile(world, city, foe)) {
    v.order = { kind: 'return', route: o.route ? [...o.route].reverse() : null };
    return thinkReturn(world, city, v, v.order);
  }
  const d = Math.max(Math.abs(Math.floor(v.x) - foe.hall.x), Math.abs(Math.floor(v.y) - foe.hall.y));
  if (d <= COMBAT.raid.at) return plunder(world, city, v, foe, o);
  const p = spotNear(world, foe.hall.x, foe.hall.y, 2) ?? [foe.hall.x, foe.hall.y + 1];
  if (!follow(world, v, o.route, p[0], p[1], 0.5)) {
    v.phase = 'idle';
    v.waitT = 2;
    v.stuck = (v.stuck ?? 0) + 1;
    if (v.stuck > 5) v.order = { kind: 'return', route: o.route ? [...o.route].reverse() : null }; // no way through: turn back
  } else v.stuck = 0;
}

/** At the enemy hall with nobody left to stop them: take a share of the treasury and the granary, then go home. */
function plunder(world, city, v, foe, o) {
  const guards = world.villagers.some((u) => u.cityId === foe.id && u.soldier && !u.aboard && dist(u.x - v.x, u.y - v.y) <= COMBAT.sight);
  if (guards) { // fight first (engage() picks them up)
    v.phase = 'idle';
    v.waitT = 1;
    return;
  }
  const R = COMBAT.raid;
  const gold = Math.min(R.max, Math.floor(Math.max(0, foe.res.gold) * R.gold));
  const food = Math.min(R.food, Math.floor(foe.res.food));
  if (gold) K.spend(foe, 'gold', gold);
  if (food) K.spend(foe, 'food', food);
  v.loot = { gold: (v.loot?.gold ?? 0) + gold, food: (v.loot?.food ?? 0) + food };
  K.countPlunder?.(world, city, foe, gold);
  foe.raided ??= {};
  if (!foe.raided[city.id] || world.time - foe.raided[city.id] > 30) {
    foe.raided[city.id] = world.time;
    K.logEvent(world, foe, 'war', `ทหาร${city.name}ปล้นเมือง! เสียทองและอาหาร`, foe.hall.x, foe.hall.y);
    K.logEvent(world, city, 'war', `ทหารของเราปล้น${foe.name}ได้สำเร็จ`, foe.hall.x, foe.hall.y);
  }
  foe.happiness = Math.max(0, foe.happiness - 1);
  v.order = { kind: 'return', route: o.route ? [...o.route].reverse() : null };
  v.phase = 'idle';
  v.waitT = 0.5;
}

function thinkReturn(world, city, v, o) {
  const d = Math.max(Math.abs(Math.floor(v.x) - city.hall.x), Math.abs(Math.floor(v.y) - city.hall.y));
  if (d <= K.radius(city) + 1) {
    if (v.loot) {
      if (v.loot.gold) K.gain(city, 'gold', v.loot.gold);
      if (v.loot.food) K.gain(city, 'food', v.loot.food);
      v.loot = null;
    }
    v.order = { kind: 'guard' };
    return holdNear(world, city, v, barracksFor(world, city, v));
  }
  if (!follow(world, v, o.route, city.hall.x, city.hall.y + 1, 0.1)) {
    v.phase = 'idle';
    v.waitT = 2;
    v.stuck = (v.stuck ?? 0) + 1;
    if (v.stuck > 8) { o.route = null; v.stuck = 0; } // lost the road: find our own way
  } else v.stuck = 0;
}

/** The nearest enemy soldier this soldier should go for, or null. */
function nearestFoe(world, city, v) {
  const home = v.order?.kind !== 'attack' && v.order?.kind !== 'return' && !v.landedFrom;
  const range = v.onWall ? COMBAT.archer : COMBAT.sight;
  const leash = K.radius(city) + COMBAT.defend;
  let best = null, bd = range;
  for (const u of world.villagers) {
    if (!u.soldier || u === v || u.aboard || u.boarding) continue;
    const d = dist(u.x - v.x, u.y - v.y);
    if (d > bd) continue;
    if (!foeOf(world, v, city, u, u.cityId === city.id ? city : byCity(world, u.cityId))) continue;
    if (home && Math.max(Math.abs(Math.floor(u.x) - city.hall.x), Math.abs(Math.floor(u.y) - city.hall.y)) > leash) continue;
    bd = d;
    best = u;
  }
  for (const k of world.kings ?? []) { // kings of players at war (or, for rebels, their own lord)
    const d = dist(k.x - v.x, k.y - v.y);
    if (d > bd || !soldierVsKing(world, v, city, k)) continue;
    if (home && Math.max(Math.abs(Math.floor(k.x) - city.hall.x), Math.abs(Math.floor(k.y) - city.hall.y)) > leash) continue;
    bd = d;
    best = k;
  }
  return best;
}

function strike(world, city, v, foe) {
  v.swingT = 0.3;
  const mine = raceOfCity(world, city);
  if (foe.race) return hurtKing(world, foe, onKing(foe, hitPower(v) * COMBAT.hit * KING.vsSoldier * elementMult(mine, foe.race)), v);
  foe.hp -= hitPower(v) * COMBAT.hit * elementMult(mine, raceOfCity(world, byCity(world, foe.cityId)));
  foe.hurtT = 1;
  if (foe.hp > 0) return;
  const them = byCity(world, foe.cityId);
  v.xp = (v.xp ?? 0) + 3;
  if (foe.rebel) return K.killVillager(world, them, foe, `${foe.name} กบฏของ${them.name} ถูกปราบ`);
  if (v.rebel) return K.killVillager(world, them, foe, `${foe.name} ทหารของ${them.name} ถูกกบฏสังหาร`);
  K.countLoss?.(world, city, them);
  K.killVillager(world, them, foe, `${foe.name} ทหารของ${them.name} เสียชีวิตในการรบกับ${city.name}`);
  v.foe = 0;
}

/** A soldier of a town at war fights an enemy soldier in sight. Returns true while it is fighting. */
function engage(world, city, v, dt) {
  if (v.aboard || v.boarding || v.phase === 'sleep' || v.phase === 'toBed') return false;
  const me = playerOf(city);
  if (!world.unrest && !world.wars?.some(([p, q]) => p === me || q === me)) return false; // no war, no revolt: nothing to fight
  let foe = v.foe ? world.villagers.find((u) => u.id === v.foe) ?? world.kings?.find((k) => k.id === v.foe) : null;
  if (foe && (foe.aboard || foe.hp <= 0 || foe.dead)) foe = null;
  v.scanT = (v.scanT ?? 0) - dt;
  if (!foe && v.scanT <= 0) {
    v.scanT = 0.5;
    foe = nearestFoe(world, city, v);
  }
  v.foe = foe?.id ?? 0;
  if (!foe) return false;
  const d = dist(foe.x - v.x, foe.y - v.y);
  v.atkT = (v.atkT ?? 0) - dt;
  if (v.onWall) { // archers on the wall shoot what comes close and stay up there
    if (d > COMBAT.archer) { v.foe = 0; return false; }
    if (v.atkT <= 0) { v.atkT = COMBAT.every * 1.5; strike(world, city, v, foe); }
    return true;
  }
  if (d > COMBAT.sight * 1.5) { v.foe = 0; return false; }
  if (v.phase !== 'fight') { K.release(world, v); v.phase = 'fight'; v.path = []; }
  if (d > COMBAT.reach) {
    v.repathT = (v.repathT ?? 0) - dt;
    const tx = Math.floor(foe.x), ty = Math.floor(foe.y);
    const moved = !v.chase || Math.max(Math.abs(v.chase[0] - tx), Math.abs(v.chase[1] - ty)) > 1;
    if (!v.path.length || (v.repathT <= 0 && moved)) { // keep the route while the foe stays put: re-pathing every step jitters between equal routes
      v.repathT = 0.5;
      v.chase = [tx, ty];
      const found = K.bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => x === tx && y === ty, 14);
      v.path = found ? found.path.slice(1) : [];
      if (found && K.isWalkable(world, tx, ty)) v.path.push([tx, ty]);
    }
    K.walk(world, v, dt);
    return true;
  }
  v.path = [];
  if (v.atkT <= 0) {
    v.atkT = COMBAT.every;
    strike(world, city, v, foe);
  }
  return true;
}

// ---------------------------------------------------------------- wall watch

/** Places to stand watch: finished towers, gates and wall pieces of the ring (spread out), else spots inside the edge. */
function posts(world, city) {
  const ring = K.wallRing(world, city);
  const at = new Map(city.buildings.filter((b) => b.done && K.BUILDINGS[b.type].wall).map((b) => [`${b.x},${b.y}`, b]));
  const built = ring.filter((p) => at.has(`${p.x},${p.y}`));
  if (built.length) {
    const rank = { tower: 0, gate: 1, wall: 2 };
    return built
      .map((p, i) => ({ x: p.x, y: p.y, high: p.type !== 'gate', type: p.type, i }))
      .sort((a, b) => rank[a.type] - rank[b.type] || (a.i % 4) - (b.i % 4) || a.i - b.i);
  }
  const r = K.radius(city) - 1;
  const out = [];
  const { x: hx, y: hy } = city.hall;
  for (const [dx, dy] of [[-r, -r], [r, -r], [r, r], [-r, r], [0, -r], [r, 0], [0, r], [-r, 0]]) {
    if (K.isWalkable(world, hx + dx, hy + dy)) out.push({ x: hx + dx, y: hy + dy, high: false });
  }
  return out;
}

function goToPost(world, city, v) {
  const taken = new Set(soldiersOf(world, city).filter((o) => o !== v && o.post).map((o) => `${o.post.x},${o.post.y}`));
  const p = posts(world, city).find((q) => !taken.has(`${q.x},${q.y}`));
  if (!p) return holdNear(world, city, v, barracksFor(world, city, v)); // every post is manned
  v.post = { x: p.x, y: p.y, high: p.high };
  if (Math.floor(v.x) === p.x && Math.floor(v.y) === p.y) return arriveAtPost(world, city, v);
  const found = K.bfs(world, Math.floor(v.x), Math.floor(v.y), (x, y) => x === p.x && y === p.y, ARMY.march);
  if (!found) {
    v.post = null;
    v.phase = 'idle';
    v.waitT = 2;
    return;
  }
  v.path = found.path.slice(1);
  if (!p.high) v.path.push([p.x, p.y]);
  v.phase = 'toPost';
}

function postStands(world, city, post) {
  if (!post.high) return true;
  const b = byId(city.buildings, world.occ[idx(world.map, post.x, post.y)]);
  return !!b && b.done && K.BUILDINGS[b.type].wall;
}

function arriveAtPost(world, city, v) {
  if (!v.post || !postStands(world, city, v.post)) {
    v.post = null;
    v.phase = 'idle';
    v.waitT = 0.5;
    return;
  }
  v.x = v.post.x + 0.5;
  v.y = v.post.y + 0.5;
  v.onWall = v.post.high;
  v.phase = 'onWall';
  v.watchT = 0;
}

/** Off the wall to the nearest open ground. */
export function climbDown(world, v) {
  if (v.onWall) {
    const s = K.nearestWalkable(world, Math.floor(v.x), Math.floor(v.y));
    v.x = s.x + 0.5;
    v.y = s.y + 0.5;
  }
  v.onWall = false;
  v.post = null;
  if (v.phase === 'onWall') v.phase = 'idle';
}

/** A guard looks out: a bear near the town is called out (soldiers at the barracks go after it); so is a caravan. */
function watch(world, city, v) {
  const S = ARMY.sight;
  for (const a of world.animals) {
    if (!SPECIES[a.species].hostile || a.state !== 'wild') continue;
    if (a.raid && (a.raid.cityId !== city.id || a.raid.phase === 'flee')) continue; // bandits: only ours, and not as they run
    if (dist(a.x - v.x, a.y - v.y) > S) continue;
    a.spotted ??= {};
    if (a.spotted[city.id] && world.time - a.spotted[city.id] < 30) continue;
    a.spotted[city.id] = world.time;
    const sent = soldiersOf(world, city)
      .filter((o) => o.order?.kind === 'guard' && !o.posse && !['sleep', 'toBed'].includes(o.phase))
      .sort((p, q) => dist(p.x - a.x, p.y - a.y) - dist(q.x - a.x, q.y - a.y))
      .slice(0, ARMY.sally);
    let n = 0;
    for (const o of sent) {
      K.release(world, o);
      if (huntBear(world, city, o, a)) n++;
    }
    K.logEvent(world, city, 'alert', `${v.name} บนกำแพงเห็น${SPECIES[a.species].name}ใกล้เมือง${n ? ` ทหาร ${n} นายออกไปจัดการ` : ''}`, Math.floor(a.x), Math.floor(a.y));
  }
  for (const c of world.caravans) {
    if (c.cityId !== city.id || c.spotted || dist(c.x - v.x, c.y - v.y) > S) continue;
    c.spotted = true;
    K.logEvent(world, city, 'watch', `${v.name} เห็นกองคาราวานกำลังเข้ามา`, Math.floor(c.x), Math.floor(c.y));
  }
}

/** Phases only soldiers use. Returns true when it handled the villager this tick. */
export function stepSoldier(world, city, v, dt) {
  if (engage(world, city, v, dt)) return true;
  if (v.phase === 'fight') { // the fight is over: back to the order
    v.phase = 'idle';
    v.waitT = 0.2;
    v.path = [];
  }
  switch (v.phase) {
    case 'march':
      if (v.order?.kind !== 'wall' && v.order?.kind !== 'attack' && v.order?.kind !== 'return' && K.isBedTime(K.clock(world).hour)) {
        soldierThink(world, city, v);
        return true;
      }
      if (v.path.length && !K.isWalkable(world, ...v.path[0])) { // something was built in the way
        v.phase = 'idle';
        v.waitT = 0.2;
        return true;
      }
      if (K.walk(world, v, dt)) {
        v.phase = 'idle';
        v.waitT = v.marchWait ?? 1;
      }
      return true;
    case 'toPost':
      if (v.path.length && !K.isWalkable(world, ...v.path[0])) {
        v.phase = 'idle';
        v.waitT = 0.2;
        return true;
      }
      if (K.walk(world, v, dt)) arriveAtPost(world, city, v);
      return true;
    case 'onWall':
      if (!v.post || !postStands(world, city, v.post)) { // pulled down (the town grew past this ring)
        climbDown(world, v);
        v.waitT = 0.2;
        return true;
      }
      v.watchT -= dt;
      if (v.watchT <= 0) {
        v.watchT = 1;
        watch(world, city, v);
      }
      return true;
  }
  return false;
}

// ---------------------------------------------------------------- stats for the UI

export function armyStats(world, city) {
  const A = armyOf(city);
  const all = soldiersOf(world, city);
  const by = new Map(all.map((v) => [v.id, v]));
  const orderOf = (ids) => {
    const kinds = new Set(ids.map((id) => by.get(id)?.order?.kind ?? 'guard'));
    return kinds.size === 1 ? [...kinds][0] : 'mixed';
  };
  const squads = A.squads.map((s, i) => ({
    n: i + 1,
    ids: [...s.ids],
    size: s.ids.length,
    armed: s.ids.filter((id) => by.get(id)?.arms).length,
    order: orderOf(s.ids),
  }));
  const group = (per) => {
    const out = [];
    for (let i = 0; i * per < squads.length; i++) {
      const part = squads.slice(i * per, (i + 1) * per);
      const ids = part.flatMap((s) => s.ids);
      out.push({ n: i + 1, squads: part.map((s) => s.n), size: ids.length, ids, order: orderOf(ids) });
    }
    return out;
  };
  const bill = upkeepOf(world, city);
  return {
    soldiers: all.length,
    target: A.target,
    mode: A.mode,
    beds: armyBeds(city),
    plannedBeds: plannedBeds(city),
    barracks: barracksOf(city).map((b) => ({ size: `${b.w}×${b.h}`, beds: barracksCap(b), done: b.done })),
    maxBarracks: maxBarracks(city),
    limit: draftLimit(world, city),
    shareLimit: Math.floor(adultsOf(world, city).length * ARMY.maxShare),
    armed: all.filter((v) => v.arms).length,
    silvered: all.filter((v) => v.silvered).length,
    onWall: all.filter((v) => v.phase === 'onWall').length,
    wages: bill.wages,
    upkeep: bill,
    broke: !!city.broke,
    unrest: Math.round(A.unrest),
    squads,
    companies: group(ARMY.company / ARMY.squad),
    battalions: group(ARMY.battalion / ARMY.squad),
    sizes: { squad: ARMY.squad, company: ARMY.company, battalion: ARMY.battalion },
  };
}
