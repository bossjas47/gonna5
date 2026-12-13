// Hard times: bandits who raid at night, fires that spread between wooden buildings, plague, drought and flood.
// Every roll uses the world's own RNG, so these happen the same way on every machine of an online room, and
// towns the AI keeps for an absent player face them too. No Phaser here; city.js binds the helpers it shares.
import { dist } from './iso.js';
import { T, idx, inBounds } from './mapgen.js';
import { SPECIES } from './animals.js';
import { SEASONS, WEATHER, seasonOf, weatherToday, isWet, isStorm } from './seasons.js';

export const EVENTS = {
  grace: 4, // no hard times before this day
  bandits: {
    minPop: 10, chance: 0.15, gap: 5, // a night's chance, after at least GAP days since the last raid
    size: [2, 8], perPop: 12, // 2 + one per PERPOP people, at most 8
    hour: 22, leave: 5, // they come at HOUR and slip away before dawn (LEAVE)
    from: [6, 10], // tiles past the town's edge where they gather
    hit: 2, every: 1.3, reach: 1.3, leash: 5, // a blow every EVERY s on someone in REACH; they chase whoever struck them this far
    loot: { food: 15, gold: 10 }, // each bandit carries off this much, if the town has it
    lootTime: 3, torch: 0.6, // seconds at the door; chance they set the place alight on the way out
  },
  fire: {
    flammable: ['house', 'storehouse', 'market', 'farm'],
    hp: 12, max: 20, grow: 4, // buckets to put it out; it grows by one every GROW s, up to MAX
    burn: 45, // s until the building is gutted (it becomes a ruin the builders must raise again)
    spread: 0.18, spreadEvery: 5, gap: 0.5, // chance per EVERY s to catch each touching wooden building (x GAP across a one-tile alley)
    crew: 4, perHp: 3, // firefighters: CREW, plus one per PERHP of the fire's strength
    reach: 16, // they come from this far
    lightning: 0.03, // a day's chance of a lightning fire in a town of 12+
  },
  plague: {
    minPop: 16, chance: 0.025, crowded: 2, // a day's chance; times CROWDED when the houses are nearly full
    days: [3, 5], immune: 12, // days sick, then days immune
    spread: 0.2, near: 2, // chance a day to pass it to each neighbour whose house is within NEAR tiles
    death: 0.04, elder: 2, // a day's chance of dying (elders twice as likely)
    church: 0.5, hungry: 1.5, // a church halves spread and deaths; hunger makes spread worse
    slow: 0.6, // the sick walk and work at this speed
  },
  drought: { chance: 0.03, days: [2, 4], farm: 0.4, paddy: 0.8, fire: 3 }, // food from fields x FARM/PADDY; fires x FIRE
  flood: { chance: 0.04, days: [1, 2], near: 1, hits: 0.5, max: 4, progress: 0.4, food: 0.15 }, // river towns only
};

let K = null; // helpers from city.js
export function bindEvents(api) {
  K = api;
}

const rint = (rng, [a, b]) => a + Math.floor(rng.next() * (b - a + 1));
const ring = (p, x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
const say = (world, city, type, text, x = city.hall.x, y = city.hall.y) => K.logEvent(world, city, type, text, x, y);
const isFlammable = (b) => b.done && EVENTS.fire.flammable.includes(b.type);
const nameOf = (b) => K.BUILDINGS[b.type].name;

// ---------------------------------------------------------------- daily rolls

/** Each morning: roll tomorrow night's raid, a lightning fire, plague, drought and flood for every town. */
export function eventsEndOfDay(world) {
  for (const city of world.cities) {
    const pop = city.villagers().length;
    const sky = weatherToday(world, city), season = seasonOf(world).index;
    if (city.drought && (--city.drought <= 0 || isWet(sky))) { city.drought = 0; say(world, city, 'peace', `ฝนตกแล้ว ภัยแล้งที่${city.name}ผ่านพ้นไป`); }
    if (city.flood && --city.flood <= 0) { city.flood = 0; say(world, city, 'peace', `น้ำลดแล้วที่${city.name}`); }
    plagueDay(world, city);
    if (world.day < EVENTS.grace) continue;
    const r = world.rng;
    const B = EVENTS.bandits;
    if (pop >= B.minPop && world.day >= (city.nextRaid ?? 0) && r.next() < B.chance) {
      city.raidTonight = true;
      city.nextRaid = world.day + B.gap;
      say(world, city, 'bandit', `พรานเห็นโจรป่าซุ่มอยู่ในป่าใกล้${city.name} คืนนี้อาจบุกเข้าเมือง เตรียมทหารเฝ้ากำแพง`);
    }
    const F = EVENTS.fire;
    if (pop >= 12 && r.next() < F.lightning * (city.drought ? EVENTS.drought.fire : 1) * (isStorm(sky) ? WEATHER.lightning : 1)) city.fireAt = world.time + r.next() * K.DAY;
    const P = EVENTS.plague;
    if (pop >= P.minPop && !city.villagers().some((v) => v.sick)) {
      const crowded = pop >= K.housing(city) - 2 ? P.crowded : 1;
      if (r.next() < P.chance * crowded * SEASONS.plague[season]) startPlague(world, city);
    }
    const D = EVENTS.drought;
    if (!city.drought && !city.flood && !isWet(sky) && r.next() < D.chance * SEASONS.drought[season]) {
      city.drought = rint(r, D.days);
      say(world, city, 'drought', `ภัยแล้งที่${city.name} ไร่ได้ผลผลิตน้อยลง และไฟติดง่ายขึ้น (${city.drought} วัน)`);
    }
    const W = EVENTS.flood;
    if (!city.drought && !city.flood && nearRiver(world, city) && r.next() < W.chance * SEASONS.flood[season] * (isWet(sky) ? 2 : 1)) startFlood(world, city);
  }
}

/** How much a field gives now: less in a drought, nothing from a flooded paddy. */
export function fieldYield(city, type) {
  if (type === 'paddy' && city.flood) return 0;
  if (city.drought) return type === 'paddy' ? EVENTS.drought.paddy : EVENTS.drought.farm;
  return 1;
}

// ---------------------------------------------------------------- per tick

export function stepEvents(world, dt) {
  const { hour } = K.clock(world);
  for (const city of world.cities) {
    if (city.raidTonight && hour >= EVENTS.bandits.hour) {
      city.raidTonight = false;
      raid(world, city);
    }
    if (city.fireAt && world.time >= city.fireAt) {
      city.fireAt = 0;
      const wood = city.buildings.filter((b) => isFlammable(b) && !b.fire);
      if (wood.length) {
        const b = wood[Math.floor(world.rng.next() * wood.length)];
        startFire(world, city, b);
        say(world, city, 'fire', `ฟ้าผ่าลง${nameOf(b)}ใน${city.name} ไฟกำลังลุก!`, b.x, b.y);
      }
    }
    for (const b of city.buildings) if (b.fire) burn(world, city, b, dt);
  }
}

// ---------------------------------------------------------------- bandits

function raid(world, city) {
  const B = EVENTS.bandits;
  const n = Math.min(B.size[1], B.size[0] + Math.floor(city.villagers().length / B.perPop));
  const at = gatherSpot(world, city);
  if (!at) return;
  const goal = targetFor(world, city, at);
  if (!goal) return;
  for (let i = 0; i < n; i++) {
    const a = K.newAnimal(world, 'bandit', at.x, at.y, 99);
    a.x += (world.rng.next() - 0.5) * 0.8;
    a.y += (world.rng.next() - 0.5) * 0.8;
    a.raid = { cityId: city.id, from: at, goal: goal.id, phase: 'march', lootT: 0, loot: null };
  }
  city.raids = (city.raids ?? 0) + 1;
  say(world, city, 'bandit', `โจรป่า ${n} คนบุกเข้า${city.name}!`, at.x, at.y);
}

/** A walkable tile in the woods a few tiles past the town's edge, the one closest to the town's wooden buildings. */
function gatherSpot(world, city) {
  const m = world.map, h = city.hall, r = K.radius(city);
  const r0 = r + EVENTS.bandits.from[0], r1 = r + EVENTS.bandits.from[1];
  const spots = [];
  for (let y = h.y - r1; y <= h.y + r1; y++) {
    for (let x = h.x - r1; x <= h.x + r1; x++) {
      const d = ring(h, x, y);
      if (d < r0 || d > r1 || !inBounds(m, x, y) || !K.isWalkable(world, x, y)) continue;
      if (m.tile[idx(m, x, y)] === T.WATER) continue;
      spots.push({ x, y, wood: m.tile[idx(m, x, y)] === T.FOREST ? 1 : 0 });
    }
  }
  if (!spots.length) return null;
  const woods = spots.filter((s) => s.wood);
  const pool = woods.length ? woods : spots;
  for (let tries = 0; tries < 8; tries++) {
    const s = pool[Math.floor(world.rng.next() * pool.length)];
    if (K.bfs(world, s.x, s.y, (x, y) => ring(h, x, y) <= 1, 120)) return s;
  }
  return null;
}

/** What they are after: a storehouse first, then a market, then the house nearest to where they gathered. */
function targetFor(world, city, from) {
  const order = ['storehouse', 'market', 'house'];
  const wood = city.buildings.filter((b) => b.done && order.includes(b.type) && !b.ruinedBy);
  if (!wood.length) return city.buildings.find((b) => b.type === 'hall');
  return wood.sort((p, q) => order.indexOf(p.type) - order.indexOf(q.type) || dist(p.x - from.x, p.y - from.y) - dist(q.x - from.x, q.y - from.y) || p.id - q.id)[0];
}

const findB = (city, id) => city.buildings.find((b) => b.id === id);
const tileOf = (a) => [Math.floor(a.x), Math.floor(a.y)];

/** One bandit's tick (called from animals.js for species 'bandit'). */
export function banditStep(world, a, dt) {
  const B = EVENTS.bandits;
  const R = a.raid;
  const city = world.cities.find((c) => c.id === R?.cityId);
  if (!R || !city) return vanish(world, a);
  a.atkT = Math.max(0, a.atkT - dt);
  const { hour } = K.clock(world);
  if (R.phase !== 'flee' && hour >= B.leave && hour < B.hour) flee(world, city, a, 'dawn');
  // whoever struck them: fight back while they stay close
  if (a.targetId) {
    const v = world.villagers.find((o) => o.id === a.targetId);
    const d = v ? dist(v.x - a.x, v.y - a.y) : Infinity;
    if (!v || d > B.leash || v.phase === 'sleep') a.targetId = 0;
    else if (d > B.reach) return chase(world, a, v, dt);
    else return strike(world, a, v);
  }
  // a defender in reach on the way gets a blow; townsfolk who are only in the way run home scared
  if (R.phase !== 'flee' && !a.atkT) {
    for (const v of world.villagers) {
      if (v.phase === 'sleep' || v.phase === 'onWall' || v.aboard || dist(v.x - a.x, v.y - a.y) > B.reach) continue;
      if (v.soldier || v.posse) return strike(world, a, v);
      if (v.phase !== 'toHall' && v.job !== 'fire') K.scare(world, v);
    }
  }
  if (R.phase === 'march') return march(world, city, a, dt);
  if (R.phase === 'loot') return loot(world, city, a, dt);
  return run(world, city, a, dt);
}

function strike(world, a, v) {
  a.path = [];
  if (a.atkT > 0) return;
  a.atkT = EVENTS.bandits.every;
  a.swingT = 0.4;
  K.hurt(world, v, EVENTS.bandits.hit, a);
}

function chase(world, a, v, dt) {
  a.repathT = (a.repathT ?? 0) - dt;
  if (a.repathT <= 0 || !a.path.length) {
    a.repathT = 0.5;
    const [tx, ty] = tileOf(v);
    const found = K.bfs(world, ...tileOf(a), (x, y) => x === tx && y === ty, 16);
    a.path = found ? found.path.slice(1) : [];
  }
  K.walkPath(a, SPECIES.bandit.chase, dt);
}

function march(world, city, a, dt) {
  const R = a.raid;
  let b = findB(city, R.goal);
  if (!b || !b.done) {
    b = targetFor(world, city, { x: a.x, y: a.y });
    if (!b) return flee(world, city, a, 'nothing');
    R.goal = b.id;
    a.path = [];
  }
  const near = (x, y) => Math.max(Math.abs(x - b.x - ((b.w ?? 1) - 1) / 2), Math.abs(y - b.y - ((b.h ?? 1) - 1) / 2)) <= 1 + ((b.w ?? 1) - 1) / 2;
  const [sx, sy] = tileOf(a);
  if (near(sx, sy) && !a.path.length) {
    R.phase = 'loot';
    R.lootT = EVENTS.bandits.lootTime;
    return;
  }
  a.repathT = (a.repathT ?? 0) - dt;
  if (!a.path.length && a.repathT <= 0) {
    a.repathT = 1;
    const found = K.bfs(world, sx, sy, near, 160);
    if (!found) return flee(world, city, a, 'nothing');
    a.path = found.path.slice(1);
  }
  K.walkPath(a, SPECIES.bandit.speed, dt);
}

function loot(world, city, a, dt) {
  const R = a.raid;
  R.lootT -= dt;
  if (R.lootT > 0) return;
  const take = {};
  for (const [k, n] of Object.entries(EVENTS.bandits.loot)) {
    const got = Math.min(n, Math.floor(city.res[k] ?? 0));
    if (got > 0) { K.spend(city, k, got); take[k] = got; }
  }
  R.loot = Object.keys(take).length ? take : null;
  city.stolen ??= {};
  for (const [k, n] of Object.entries(take)) city.stolen[k] = (city.stolen[k] ?? 0) + n;
  const b = findB(city, R.goal);
  if (b && isFlammable(b) && !b.fire && world.rng.next() < EVENTS.bandits.torch) {
    startFire(world, city, b);
    say(world, city, 'fire', `โจรจุดไฟเผา${nameOf(b)}ใน${city.name}!`, b.x, b.y);
  }
  flee(world, city, a, 'loot');
}

function flee(world, city, a, why) {
  const R = a.raid;
  if (R.phase === 'flee') return;
  R.phase = 'flee';
  a.path = [];
  a.targetId = 0;
  const left = world.animals.filter((o) => o.raid?.cityId === city.id && o.raid.phase !== 'flee').length;
  if (!left && why !== 'nothing') {
    const s = city.stolen ?? {};
    const what = Object.entries(s).filter(([, n]) => n).map(([k, n]) => `${{ food: 'อาหาร', gold: 'ทอง' }[k]} ${n}`).join(' ');
    say(world, city, 'bandit', what ? `โจรป่าถอยหนีจาก${city.name} พร้อม${what}` : `โจรป่าถอยหนีจาก${city.name} ไปมือเปล่า`, Math.floor(a.x), Math.floor(a.y));
    city.stolen = {};
  }
}

function run(world, city, a, dt) {
  const R = a.raid;
  const [sx, sy] = tileOf(a);
  if (ring(city.hall, sx, sy) >= K.radius(city) + EVENTS.bandits.from[0] - 1) return vanish(world, a);
  if (!a.path.length) {
    a.repathT = (a.repathT ?? 0) - dt;
    if (a.repathT > 0) return;
    a.repathT = 1;
    const found = K.bfs(world, sx, sy, (x, y) => x === R.from.x && y === R.from.y, 200);
    if (!found) return vanish(world, a);
    a.path = found.path.slice(1);
  }
  K.walkPath(a, SPECIES.bandit.speed * 1.2, dt);
}

function vanish(world, a) {
  const i = world.animals.indexOf(a);
  if (i >= 0) world.animals.splice(i, 1);
  for (const v of world.villagers) if (v.animal === a.id) K.stopJob(world, v);
}

/** A bandit struck down drops what he carried: it goes back to the store. */
export function banditFell(world, a) {
  const city = world.cities.find((c) => c.id === a.raid?.cityId);
  if (!city) return null;
  const loot = a.raid.loot;
  if (loot) for (const [k, n] of Object.entries(loot)) {
    K.gain(city, k, n);
    if (city.stolen?.[k]) city.stolen[k] = Math.max(0, city.stolen[k] - n);
  }
  const left = world.animals.filter((o) => o !== a && o.raid?.cityId === city.id).length;
  if (!left) say(world, city, 'peace', `ชาว${city.name}ไล่โจรป่าได้หมดแล้ว`, Math.floor(a.x), Math.floor(a.y));
  return loot;
}

// ---------------------------------------------------------------- fire

export function startFire(world, city, b) {
  if (b.fire) return;
  b.fire = { hp: EVENTS.fire.hp, burn: EVENTS.fire.burn, growT: EVENTS.fire.grow, spreadT: EVENTS.fire.spreadEvery, callT: 0 };
}

function burn(world, city, b, dt) {
  const F = EVENTS.fire;
  const f = b.fire;
  f.burn -= dt;
  f.growT -= dt;
  const wet = isWet(weatherToday(world, city));
  if (f.growT <= 0) { f.growT = F.grow; if (!wet) f.hp = Math.min(F.max, f.hp + 1); } // rain and snow keep it from growing
  f.callT -= dt;
  if (f.callT <= 0) { f.callT = 3; callCrew(world, city, b); }
  f.spreadT -= dt;
  if (f.spreadT <= 0) {
    f.spreadT = F.spreadEvery;
    const p = F.spread * (city.drought ? EVENTS.drought.fire : 1) * (wet ? WEATHER.damp : 1);
    for (const o of nearBy(world, b)) {
      if (!o.b.fire && isFlammable(o.b) && world.rng.next() < p * (o.d > 1 ? F.gap : 1)) {
        startFire(world, o.city, o.b);
        say(world, o.city, 'fire', `ไฟลามไปถึง${nameOf(o.b)}!`, o.b.x, o.b.y);
      }
    }
  }
  if (f.burn <= 0) ruin(world, city, b);
}

/** Buildings of any town within 2 tiles of b: d 1 touching (an edge or a corner), d 2 across a one-tile alley. */
function nearBy(world, b) {
  const m = world.map, seen = new Set([b.id]), out = [];
  const w = b.w ?? 1, h = b.h ?? 1;
  for (const d of [1, 2]) {
    for (let y = b.y - d; y < b.y + h + d; y++) {
      for (let x = b.x - d; x < b.x + w + d; x++) {
        if (!inBounds(m, x, y)) continue;
        const id = world.occ[idx(m, x, y)];
        if (!id || seen.has(id)) continue;
        seen.add(id);
        for (const c of world.cities) {
          const o = c.buildings.find((q) => q.id === id);
          if (o) { out.push({ city: c, b: o, d }); break; }
        }
      }
    }
  }
  return out;
}

/** Gutted: the building stands as a ruin (an unfinished site from nothing) until the builders raise it again. */
function ruin(world, city, b) {
  b.fire = null;
  b.done = false;
  b.progress = 0;
  b.ruinedBy = 'fire';
  for (const v of world.villagers) if (v.job === 'fire' && v.fireId === b.id) K.stopJob(world, v);
  say(world, city, 'fire', `ไฟไหม้${nameOf(b)}ใน${city.name}วอดทั้งหลัง ต้องสร้างใหม่`, b.x, b.y);
}

/** Enough townsfolk run to the fire with buckets, woken from bed if need be; soldiers on the wall stay put. */
function callCrew(world, city, b) {
  const F = EVENTS.fire;
  const want = F.crew + Math.floor(b.fire.hp / F.perHp);
  const on = world.villagers.filter((v) => v.job === 'fire' && v.fireId === b.id).length;
  if (on >= want) return;
  const free = city.villagers()
    .filter((v) => !K.isChild(v) && !v.aboard && v.job !== 'fire' && !v.posse && v.phase !== 'onWall' && v.phase !== 'toPost' && ring(b, Math.floor(v.x), Math.floor(v.y)) <= F.reach)
    .sort((p, q) => dist(p.x - b.x, p.y - b.y) - dist(q.x - b.x, q.y - b.y) || p.id - q.id)
    .slice(0, want - on);
  for (const v of free) K.sendFirefighter(world, city, v, b);
}

/** A bucket thrown (the 'fire' job's work). Returns 'stay' while the fire still burns. */
export function douse(world, city, v) {
  const b = city.buildings.find((o) => o.id === v.fireId);
  if (!b?.fire) { v.fireId = 0; return null; }
  b.fire.hp -= v.sick ? EVENTS.plague.slow : 1;
  v.xp += 1;
  if (b.fire.hp > 0) return 'stay';
  b.fire = null;
  for (const o of world.villagers) if (o !== v && o.job === 'fire' && o.fireId === b.id) K.stopJob(world, o);
  v.fireId = 0;
  say(world, city, 'peace', `ชาว${city.name}ดับไฟที่${nameOf(b)}ได้ทัน`, b.x, b.y);
  return null;
}

// ---------------------------------------------------------------- plague

function startPlague(world, city) {
  const people = city.villagers();
  const v = people[Math.floor(world.rng.next() * people.length)];
  infect(world, v);
  city.plagueDead = 0;
  say(world, city, 'plague', `โรคระบาดเริ่มที่${city.name} ${v.name}ล้มป่วย${K.countDone(city, 'church') ? '' : ' (โบสถ์ช่วยลดการแพร่และการตาย)'}`, Math.floor(v.x), Math.floor(v.y));
}

function infect(world, v) {
  v.sick = rint(world.rng, EVENTS.plague.days);
}

function plagueDay(world, city) {
  const P = EVENTS.plague;
  const people = city.villagers();
  const sick = people.filter((v) => v.sick);
  if (!sick.length) return;
  const church = K.countDone(city, 'church') ? P.church : 1;
  const hungry = city.starveDays ? P.hungry : 1;
  const homeAt = (v) => city.buildings.find((b) => b.id === v.home) ?? city.hall;
  let caught = 0;
  for (const s of sick) {
    const h = homeAt(s);
    for (const o of people) {
      if (o.sick || (o.immuneUntil ?? -1) > world.day || o === s) continue;
      if (ring(h, homeAt(o).x, homeAt(o).y) > P.near) continue;
      if (world.rng.next() < P.spread * church * hungry) { infect(world, o); o.newSick = true; caught++; }
    }
  }
  for (const s of sick) {
    if (city.villagers().length > 1 && world.rng.next() < P.death * church * (K.isElder(s) ? P.elder : 1)) {
      city.plagueDead = (city.plagueDead ?? 0) + 1;
      K.killVillager(world, city, s, `${s.name} เสียชีวิตด้วยโรคระบาด`);
      continue;
    }
    if (--s.sick <= 0) { s.sick = 0; s.immuneUntil = world.day + P.immune; }
  }
  for (const v of people) v.newSick = false;
  const still = city.villagers().filter((v) => v.sick).length;
  if (caught) say(world, city, 'plague', `โรคระบาดลามใน${city.name} ป่วยเพิ่ม ${caught} คน (ป่วยอยู่ ${still})`);
  if (!still) say(world, city, 'peace', `โรคระบาดที่${city.name}สงบแล้ว${city.plagueDead ? ` เสียชีวิต ${city.plagueDead} คน` : ''}`);
}

/** The sick move and work slower. */
export const sickSpeed = (v) => (v.sick ? EVENTS.plague.slow : 1);

// ---------------------------------------------------------------- drought and flood

function nearRiver(world, city) {
  return riverTiles(world, city).length > 0;
}

function riverTiles(world, city) {
  const m = world.map, h = city.hall, r = K.radius(city);
  const out = [];
  if (!m.river) return out;
  for (let y = h.y - r; y <= h.y + r; y++) for (let x = h.x - r; x <= h.x + r; x++) if (inBounds(m, x, y) && m.river[idx(m, x, y)]) out.push([x, y]);
  return out;
}

function startFlood(world, city) {
  const W = EVENTS.flood;
  city.flood = rint(world.rng, W.days);
  const by = (b) => K.riverDist(world.map, b.x, b.y, W.near + 1) <= W.near;
  const hit = city.buildings
    .filter((b) => b.done && ['house', 'farm', 'paddy', 'storehouse', 'market'].includes(b.type) && by(b))
    .filter(() => world.rng.next() < W.hits)
    .slice(0, W.max);
  for (const b of hit) {
    b.done = false;
    b.progress = K.BUILDINGS[b.type].buildTime * W.progress;
    b.ruinedBy = 'flood';
    if (b.fire) b.fire = null;
  }
  const lost = Math.floor((city.res.food ?? 0) * W.food);
  if (lost) K.spend(city, 'food', lost);
  say(world, city, 'flood', `น้ำท่วม${city.name}! ${hit.length ? `${hit.map(nameOf).join(' ')} ริมน้ำเสียหาย ` : ''}${lost ? `อาหารเสีย ${lost} ` : ''}นาข้าวจมน้ำ (${city.flood} วัน)`);
}

// ---------------------------------------------------------------- for the UI

export function eventStats(world, city) {
  const bandits = world.animals.filter((a) => a.raid?.cityId === city.id).length;
  return {
    bandits,
    raidTonight: !!city.raidTonight,
    fires: city.buildings.filter((b) => b.fire).length,
    ruins: city.buildings.filter((b) => !b.done && b.ruinedBy).length,
    sick: city.villagers().filter((v) => v.sick).length,
    drought: city.drought ?? 0,
    flood: city.flood ?? 0,
  };
}
