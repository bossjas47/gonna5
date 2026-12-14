// Gates (ประตูมิติ): portals that open near the towns of players with a king, each leading to a dungeon of its own
// (a separate grid of rooms and corridors, made from the seed the first time a king steps in). Clear the boss and the
// gate closes with gold for the town; leave a gate too long and it breaks: its monsters pour out and march on the
// town (as raiders in world.animals, fought like bandits). The penalty zone of the daily quest (hunter.js) is a
// dungeon too: an arena of waves to outlast. Only dungeons with a king inside are simulated.
// No Phaser; deterministic (world.rng for the world's choices, a gate's own Rng for its layout; dist from iso.js).
import { dist } from './iso.js';
import { T, idx, inBounds } from './mapgen.js';
import { Rng } from './rng.js';
import { RANKS, rankIndex } from './hunter.js';
import { MOBS, MOB, POOL, BOSS, makeMob, mobXpOf } from './monsters.js';
import { TRAITS, STATUS, slowMul } from './races.js';
import { hurtKing, gainXp, onKing } from './king.js';
import { newAnimal, walkPath, hurt } from './animals.js';

export const GATE = {
  chance: 0.5, // a town of a player with a king: the odds of a new gate each midnight
  perTown: 2, max: 12, // open gates near one town, in the whole world
  from: 6, to: 22, // tiles past the territory's edge
  breakDays: [4, 4, 5, 5, 6, 6], // days by rank before a gate breaks (a warning the day before)
  out: [4, 5, 6, 8, 10, 12], // monsters that break out, by rank
  gold: [20, 40, 80, 150, 300, 600], // to the town for a cleared gate
  clearXp: 40, // × the gate's level, for every king inside when the boss falls
  closeAfter: 8, // seconds from the boss's fall to the gate closing (kings inside step out)
  size: [44, 48, 52, 56, 60, 64], // the dungeon's grid, by rank
  rooms: [4, 5, 5, 6, 7, 8], // rooms between the entry and the boss
  perRoom: [2, 3, 3, 3, 4, 4], // monsters in a room (+0..2)
  reach: 1.8, // tiles from a portal (or the dungeon's exit) to step through
  flowEvery: 0.5, // seconds between recomputing the path field toward the kings
  alert: 5, // tiles: a monster that notices a king wakes the others this close
  shot: 7, // tiles per second a shaman's bolt flies
};
export const PENALTY = { time: 45, size: 18, every: 7, first: 2 }; // seconds; an arena SIZE wide; a wave every EVERY s of FIRST + wave monsters

let K = null; // helpers from city.js: isWalkable, bfs, logEvent, gain, radius, nearestWalkable
export function bindDungeon(api) {
  K = api;
}

const cityOf = (world, id) => world.cities.find((c) => c.id === id);
const ring = (h, x, y) => Math.max(Math.abs(x - h.x), Math.abs(y - h.y));
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------------------------------------------------------------- gates in the world

/** Midnight: gates warn, break or open. */
export function dungeonEndOfDay(world) {
  world.portals ??= [];
  world.dungeons ??= {};
  for (const g of [...world.portals]) {
    if (g.cleared) continue;
    const inside = kingsIn(world, g.id).length;
    if (world.day === g.breakDay - 1 && !g.warned) {
      g.warned = true;
      const c = cityOf(world, g.cityId);
      if (c) K.logEvent(world, c, 'gate', `[ระบบ] ประตูมิติแรงค์ ${RANKS[g.rank].key} ใกล้${c.name}จะแตกในอีก 1 วัน!`, g.x, g.y);
    }
    if (world.day >= g.breakDay && !inside) breakGate(world, g);
  }
  for (const city of world.cities) {
    const king = (world.kings ?? []).find((k) => k.cityId === city.id);
    if (!king || world.portals.length >= GATE.max) continue;
    if (world.portals.filter((g) => g.cityId === city.id).length >= GATE.perTown) continue;
    if (!world.rng.chance(GATE.chance)) continue;
    openGate(world, city, king);
  }
}

/** A new gate near `city`, of a rank around its king's. */
export function openGate(world, city, king, rank) {
  world.portals ??= [];
  if (rank === undefined) {
    const base = rankIndex(king?.level ?? 1), roll = world.rng.next();
    rank = Math.max(0, Math.min(RANKS.length - 1, roll < 0.2 ? base - 1 : roll < 0.85 ? base : base + 1));
  }
  const at = gateSpot(world, city);
  if (!at) return null;
  const g = { id: world.nextId++, x: at.x, y: at.y, rank, cityId: city.id, day: world.day, breakDay: world.day + GATE.breakDays[rank], seed: (world.seed * 31 + world.nextId * 7919) >>> 0, warned: false, cleared: false };
  world.portals.push(g);
  K.logEvent(world, city, 'gate', `[ระบบ] ประตูมิติแรงค์ ${RANKS[rank].key} เปิดขึ้นใกล้${city.name}`, g.x, g.y);
  return g;
}

/** A walkable land tile in a ring past the town's edge that people can reach from the hall. */
function gateSpot(world, city) {
  const m = world.map, h = city.hall, r = K.radius(city);
  for (let tries = 0; tries < 40; tries++) {
    const d = r + GATE.from + Math.floor(world.rng.next() * (GATE.to - GATE.from + 1));
    const side = Math.floor(world.rng.next() * 4), along = Math.floor(world.rng.next() * (2 * d + 1)) - d;
    const x = h.x + (side === 0 ? d : side === 1 ? -d : along), y = h.y + (side === 2 ? d : side === 3 ? -d : along);
    if (!inBounds(m, x, y) || !K.isWalkable(world, x, y) || m.tile[idx(m, x, y)] === T.WATER) continue;
    if ((world.portals ?? []).some((g) => ring(g, x, y) < 4)) continue;
    if (!K.bfs(world, x, y, (px, py) => ring(h, px, py) <= 2, (GATE.to + r) * 3)) continue;
    return { x, y };
  }
  return null;
}

/** The gate breaks: its monsters come out and march on the town. */
function breakGate(world, g) {
  const city = cityOf(world, g.cityId);
  removeGate(world, g);
  if (!city) return;
  const level = RANKS[g.rank].level, pool = POOL[g.rank];
  const n = GATE.out[g.rank];
  for (let i = 0; i < n; i++) {
    const key = i === 0 && g.rank >= 2 ? BOSS[g.rank] : pool[Math.floor(world.rng.next() * pool.length)];
    const a = newAnimal(world, 'mob', g.x, g.y, 99);
    Object.assign(a, mobBody(key, level + (i === 0 && MOBS[key].boss ? 2 : 0)));
    a.x += (world.rng.next() - 0.5) * 1.2;
    a.y += (world.rng.next() - 0.5) * 1.2;
    a.raid = { cityId: city.id, from: { x: g.x, y: g.y }, goal: 0, phase: 'march', lootT: 0, loot: null };
  }
  K.logEvent(world, city, 'gate', `[ระบบ] ประตูมิติแรงค์ ${RANKS[g.rank].key} แตก! มอนสเตอร์ ${n} ตัวบุก${city.name}`, g.x, g.y);
}

/** The fighting numbers a monster of kind `key` and `level` brings onto an animal record. */
function mobBody(key, level) {
  const m = makeMob(0, key, level, 0, 0);
  return { mob: key, level, hp: m.hp, maxHp: m.maxHp, atk: m.atk, armor: m.armor, t: 0, stunT: 0, act: '' };
}

function removeGate(world, g) {
  world.portals = world.portals.filter((o) => o !== g);
  delete world.dungeons?.[g.id];
}

export const mobName = (o) => MOBS[o.mob]?.name ?? 'มอนสเตอร์';
export const mobXp = (o) => mobXpOf(o.mob, o.level);

/** A broken-out monster fell (to a king or to townsfolk): say so when the last of its kind for that town is gone. */
export function mobFell(world, a) {
  const city = cityOf(world, a.raid?.cityId);
  if (!city) return null;
  const left = world.animals.filter((o) => o !== a && o.mob && o.raid?.cityId === city.id).length;
  if (!left) K.logEvent(world, city, 'peace', `${city.name}กำจัดมอนสเตอร์จากประตูมิติได้หมดแล้ว`, Math.floor(a.x), Math.floor(a.y));
  return null;
}

// ---------------------------------------------------------------- broken-out monsters (in world.animals)

/** One broken-out monster's tick (animals.js calls it for species 'mob'). */
export function outsideStep(world, a, dt) {
  const M = MOBS[a.mob];
  a.atkT = Math.max(0, (a.atkT ?? 0) - dt);
  if (a.stunT > 0) { a.stunT -= dt; return; }
  if (a.act === 'windup') {
    a.t -= dt;
    if (a.t > 0) return;
    a.act = '';
    a.atkT = M.rate;
    a.swingT = 0.35;
    const o = foeOf(world, a);
    if (!o || dist(o.x - a.x, o.y - a.y) > M.reach + 0.5) return;
    if (a.st?.blindT > 0 && world.rng.chance(STATUS.blind)) return; // lost in the smoke
    if (o.race) hurtKing(world, o, onKing(o, a.atk), a);
    else hurt(world, o, Math.max(2, Math.round(a.atk * MOB.villagerHit)), a);
    return;
  }
  a.senseT = (a.senseT ?? 0) - dt;
  let o = foeOf(world, a);
  if (o && dist(o.x - a.x, o.y - a.y) > M.sense * 1.5) { a.targetId = 0; o = null; }
  if (!o && a.senseT <= 0) {
    a.senseT = 0.5;
    o = nearestPrey(world, a, M.sense);
    a.targetId = o?.id ?? 0;
  }
  if (o) {
    const d = dist(o.x - a.x, o.y - a.y);
    if (d <= M.reach) {
      a.path = [];
      if (a.atkT <= 0) { a.act = 'windup'; a.t = M.windup; }
      return;
    }
    a.repathT = (a.repathT ?? 0) - dt;
    if (a.repathT <= 0 || !a.path.length) {
      a.repathT = 0.5;
      const tx = Math.floor(o.x), ty = Math.floor(o.y);
      const found = K.bfs(world, Math.floor(a.x), Math.floor(a.y), (x, y) => x === tx && y === ty, 16);
      a.path = found ? found.path.slice(1) : [];
    }
    return walkPath(a, M.speed * 0.8, dt);
  }
  const city = cityOf(world, a.raid?.cityId);
  if (!city || ring(city.hall, Math.floor(a.x), Math.floor(a.y)) <= 2) return;
  if (!a.path.length) {
    a.repathT = (a.repathT ?? 0) - dt;
    if (a.repathT > 0) return;
    a.repathT = 2;
    const found = K.bfs(world, Math.floor(a.x), Math.floor(a.y), (x, y) => ring(city.hall, x, y) <= 2, 240);
    a.path = found ? found.path.slice(1) : [];
  }
  walkPath(a, M.speed * 0.6, dt);
}

const foeOf = (world, a) => {
  if (!a.targetId) return null;
  const v = world.villagers.find((o) => o.id === a.targetId);
  if (v) return v.aboard || v.phase === 'sleep' ? null : v;
  const k = world.kings?.find((o) => o.id === a.targetId);
  return k && !k.dead && !k.dg && !(k.hidden && dist(k.x - a.x, k.y - a.y) > TRAITS.shadow.seen) ? k : null;
};

function nearestPrey(world, a, r) {
  let best = null, bd = r;
  for (const k of world.kings ?? []) {
    if (k.dead || k.dg || k.hidden) continue;
    const d = dist(k.x - a.x, k.y - a.y);
    if (d < bd) { bd = d; best = k; }
  }
  for (const v of world.villagers) {
    if (v.aboard || v.phase === 'sleep' || v.phase === 'onWall') continue;
    const d = dist(v.x - a.x, v.y - a.y);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}

// ---------------------------------------------------------------- dungeons: the grid

/** The dungeon behind gate g (made the first time someone steps in). */
export function dungeonOf(world, g) {
  world.dungeons ??= {};
  return (world.dungeons[g.id] ??= makeDungeon(world, g));
}

/** Rooms and corridors from the gate's own seed: an entry room, RANKS rooms, the boss's room farthest from the entry. */
export function makeDungeon(world, g) {
  const rng = new Rng(g.seed || 1);
  const W = GATE.size[g.rank], H = W;
  const tiles = new Uint8Array(W * H);
  const rooms = [];
  const fits = (r) => rooms.every((o) => r.x + r.w + 2 <= o.x || o.x + o.w + 2 <= r.x || r.y + r.h + 2 <= o.y || o.y + o.h + 2 <= r.y);
  const want = GATE.rooms[g.rank] + 2;
  const boss = { w: 12, h: 12, x: rng.int(2, W - 14), y: rng.int(2, H - 14) };
  rooms.push(boss);
  for (let tries = 0; tries < 600 && rooms.length < want; tries++) {
    const w = rng.int(6, 10), h = rng.int(6, 10);
    const r = { w, h, x: rng.int(2, W - w - 2), y: rng.int(2, H - h - 2) };
    if (fits(r)) rooms.push(r);
  }
  const c = (r) => ({ x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) });
  const far = (r) => Math.abs(c(r).x - c(boss).x) + Math.abs(c(r).y - c(boss).y);
  const entry = rooms.slice(1).reduce((b, r) => (far(r) > far(b) ? r : b), rooms[1] ?? boss);
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) tiles[y * W + x] = 1;
  // corridors: a spanning tree by Manhattan distance (Prim), 2 wide, then one extra loop
  const dig = (a, b) => {
    const p = c(a), q = c(b), hFirst = rng.chance(0.5);
    const line = (x0, y0, x1, y1) => {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1) + (y0 === y1 ? 1 : 0); y++) if (x < W - 1 && y < H - 1) tiles[y * W + x] = 1;
      if (x0 === x1) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) if (x0 + 1 < W - 1) tiles[y * W + x0 + 1] = 1;
    };
    if (hFirst) { line(p.x, p.y, q.x, p.y); line(q.x, p.y, q.x, q.y); } else { line(p.x, p.y, p.x, q.y); line(p.x, q.y, q.x, q.y); }
  };
  const inTree = [rooms[0]];
  const rest = rooms.slice(1);
  while (rest.length) {
    let best = null;
    for (const a of inTree) for (const b of rest) {
      const d = Math.abs(c(a).x - c(b).x) + Math.abs(c(a).y - c(b).y);
      if (!best || d < best.d) best = { a, b, d };
    }
    dig(best.a, best.b);
    inTree.push(best.b);
    rest.splice(rest.indexOf(best.b), 1);
  }
  if (rooms.length > 3) dig(rooms[rng.int(1, rooms.length - 1)], rooms[rng.int(1, rooms.length - 1)]);
  const ec = c(entry);
  const dg = {
    id: g.id, kind: 'gate', rank: g.rank, level: RANKS[g.rank].level, w: W, h: H, tiles, rooms,
    entry: rooms.indexOf(entry), bossRoom: 0, exit: { x: ec.x, y: ec.y - 1 }, spawn: { x: ec.x + 0.5, y: ec.y + 1.5 },
    mobs: [], shots: [], flow: new Int16Array(W * H).fill(-1), flowT: 0, cleared: false, closeT: 0, bossId: 0, slams: 0,
  };
  // monsters: each room but the entry; the boss and two of its kind's adds in the boss's room
  const pool = POOL[g.rank];
  let id = 1;
  const put = (key, level, r) => {
    for (let t = 0; t < 30; t++) {
      const x = rng.int(r.x + 1, r.x + r.w - 2), y = rng.int(r.y + 1, r.y + r.h - 2);
      if (!tiles[y * W + x]) continue;
      const m = makeMob(id++, key, level, x + 0.5, y + 0.5);
      dg.mobs.push(m);
      return m;
    }
    return null;
  };
  rooms.forEach((r, i) => {
    if (r === entry) return;
    if (i === 0) {
      const b = put(BOSS[g.rank], dg.level + 2, { x: r.x + 4, y: r.y + 4, w: 4, h: 4 });
      dg.bossId = b?.id ?? 0;
      for (let n = 0; n < 2; n++) put(MOBS[BOSS[g.rank]].adds, dg.level, r);
      return;
    }
    const n = GATE.perRoom[g.rank] + rng.int(0, 2);
    for (let k = 0; k < n; k++) put(pool[rng.int(0, pool.length - 1)], dg.level + rng.int(-1, 1), r);
  });
  dg.nextMob = id;
  return dg;
}

/** The penalty zone for king k: an open arena; waves come until the time is up. */
function makeArena(world, k) {
  const S = PENALTY.size;
  const tiles = new Uint8Array(S * S);
  for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) tiles[y * S + x] = 1;
  for (const [x, y] of [[5, 5], [12, 5], [5, 12], [12, 12]]) tiles[y * S + x] = 0; // four pillars
  const id = world.nextId++;
  return {
    id, kind: 'penalty', rank: rankIndex(k.level), level: Math.max(1, k.level), w: S, h: S, tiles,
    rooms: [{ x: 1, y: 1, w: S - 2, h: S - 2 }], entry: 0, bossRoom: -1, exit: null, spawn: { x: S / 2, y: S / 2 },
    mobs: [], shots: [], flow: new Int16Array(S * S).fill(-1), flowT: 0, cleared: false, closeT: 0, bossId: 0, slams: 0,
    left: PENALTY.time, waveT: 1, wave: 0, nextMob: 1, rng: (world.seed * 977 + id * 131) >>> 0,
  };
}

export function dungeonWalkable(world, id, x, y) {
  const dg = world.dungeons?.[id];
  if (!dg || x < 0 || y < 0 || x >= dg.w || y >= dg.h) return false;
  return dg.tiles[y * dg.w + x] === 1;
}

const kingsIn = (world, id) => (world.kings ?? []).filter((k) => k.dg === id && !k.dead);

// ---------------------------------------------------------------- in and out

/** The command 'kgate': step into the gate in reach, or out by the dungeon's exit. '' or why not. */
export function useGate(world, k) {
  if (k.dead) return 'ราชาล้มอยู่';
  if (k.dg) {
    const dg = world.dungeons?.[k.dg];
    if (!dg) { leaveDungeon(world, k); return ''; }
    if (dg.kind === 'penalty') return 'ออกจากโซนลงโทษไม่ได้ ต้องรอดให้ครบเวลา';
    if (dist(k.x - dg.exit.x - 0.5, k.y - dg.exit.y - 0.5) > GATE.reach) return 'ต้องไปที่ประตูทางออก';
    leaveDungeon(world, k);
    return '';
  }
  const g = portalNear(world, k);
  if (!g) return 'ไม่มีประตูมิติใกล้ๆ';
  const dg = dungeonOf(world, g);
  if (dg.cleared) return 'ดันเจียนนี้ถูกเคลียร์แล้ว';
  enter(world, k, dg, { x: g.x + 0.5, y: g.y + 1.5 });
  const home = cityOf(world, k.cityId);
  if (home) K.logEvent(world, home, 'system', `[ระบบ] ราชา ${k.name} เข้าดันเจียนแรงค์ ${RANKS[g.rank].key}`, g.x, g.y);
  return '';
}

export const portalNear = (world, k) => (k.dg ? null : (world.portals ?? []).find((g) => !g.cleared && dist(g.x + 0.5 - k.x, g.y + 0.5 - k.y) <= GATE.reach) ?? null);

function enter(world, k, dg, out) {
  k.out = { x: out.x, y: out.y };
  k.dg = dg.id;
  k.x = dg.spawn.x;
  k.y = dg.spawn.y;
  k.path = [];
  k.input = { mx: 0, my: 0, atk: false };
}

/** King k steps (or is carried) out of his dungeon to where he came in; a cleared or empty penalty dungeon goes away. */
export function leaveDungeon(world, k) {
  const id = k.dg;
  k.dg = 0;
  const p = k.out && K.isWalkable(world, Math.floor(k.out.x), Math.floor(k.out.y)) ? k.out : (() => {
    const home = cityOf(world, k.cityId);
    const q = K.nearestWalkable(world, home.hall.x, home.hall.y + 1);
    return { x: q.x + 0.5, y: q.y + 0.5 };
  })();
  k.x = p.x;
  k.y = p.y;
  k.input = { mx: 0, my: 0, atk: false };
  const dg = world.dungeons?.[id];
  if (!dg || kingsIn(world, id).length) return;
  if (dg.kind === 'penalty') delete world.dungeons[id];
  else if (dg.cleared) {
    const g = world.portals?.find((o) => o.id === id);
    if (g) removeGate(world, g);
  } else dg.shots = []; // left for now: its monsters wait (and keep their wounds)
}

/** Daily quest left undone: king k is sent to the penalty zone. */
export function sendToPenalty(world, k) {
  world.dungeons ??= {};
  const dg = makeArena(world, k);
  world.dungeons[dg.id] = dg;
  enter(world, k, dg, { x: k.x, y: k.y });
  const home = cityOf(world, k.cityId);
  if (home) K.logEvent(world, home, 'system', `[ระบบ] เควสรายวันไม่สำเร็จ! ราชา ${k.name} ถูกส่งไปโซนลงโทษ เอาตัวรอด ${PENALTY.time} วินาที`, Math.floor(k.x), Math.floor(k.y));
}

// ---------------------------------------------------------------- fighting inside

/** King k's foes in his dungeon within r of (x, y), nearest first (king.js foesNear). */
export function dungeonFoes(world, k, x, y, r) {
  const dg = world.dungeons?.[k.dg];
  if (!dg) return [];
  const out = [];
  for (const m of dg.mobs) {
    if (m.hp <= 0) continue;
    const d = dist(m.x - x, m.y - y);
    if (d <= r) out.push({ kind: 'mob', o: m, d });
  }
  return out.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
}

/** King k strikes monster m for n (before its armour). Returns true when it falls (king.js gives XP for it). */
export function hurtMob(world, k, m, n) {
  const dg = world.dungeons?.[k.dg];
  if (!dg || m.hp <= 0) return false;
  m.hp -= n * 10 / (10 + m.armor);
  m.hurtT = 0.3;
  if (m.state === 'idle') wake(dg, m, k);
  if (m.hp > 0) return false;
  dg.mobs = dg.mobs.filter((o) => o !== m);
  if (m.id === dg.bossId) clear(world, dg);
  return true;
}

function wake(dg, m, k) {
  for (const o of dg.mobs) {
    if (o.state !== 'idle' || (o !== m && dist(o.x - m.x, o.y - m.y) > GATE.alert)) continue;
    o.state = 'chase';
    o.targetId = k.id;
  }
}

/** The boss fell: gold home, XP for every king inside; the gate closes shortly. */
function clear(world, dg) {
  dg.cleared = true;
  dg.closeT = GATE.closeAfter;
  const g = world.portals?.find((o) => o.id === dg.id);
  if (g) g.cleared = true;
  for (const k of kingsIn(world, dg.id)) {
    gainXp(world, k, GATE.clearXp * dg.level);
    const home = cityOf(world, k.cityId);
    if (!home) continue;
    K.gain(home, 'gold', GATE.gold[dg.rank]);
    K.logEvent(world, home, 'system', `[ระบบ] เคลียร์ดันเจียนแรงค์ ${RANKS[dg.rank].key}! ได้ทอง ${GATE.gold[dg.rank]} และ XP ${GATE.clearXp * dg.level}`, g?.x ?? home.hall.x, g?.y ?? home.hall.y);
  }
}

/** Every tick: the dungeons that have a king inside. */
export function stepDungeons(world, dt) {
  for (const id in world.dungeons ?? {}) {
    const dg = world.dungeons[id];
    const kings = kingsIn(world, dg.id);
    if (!kings.length) {
      if (dg.kind === 'penalty' && !(world.kings ?? []).some((k) => k.dg === dg.id)) delete world.dungeons[id];
      continue;
    }
    if (dg.kind === 'penalty') stepArena(world, dg, kings, dt);
    if (dg.cleared) {
      dg.closeT -= dt;
      if (dg.closeT <= 0) { for (const k of kings) leaveDungeon(world, k); continue; }
    }
    dg.flowT -= dt;
    if (dg.flowT <= 0) { dg.flowT = GATE.flowEvery; flowField(dg, kings); }
    for (const m of [...dg.mobs]) stepMob(world, dg, m, kings, dt);
    separate(dg);
    stepShots(world, dg, kings, dt);
  }
}

function stepArena(world, dg, kings, dt) {
  dg.left -= dt;
  if (dg.left <= 0) {
    for (const k of kings) {
      const home = cityOf(world, k.cityId);
      if (home) K.logEvent(world, home, 'system', `[ระบบ] ราชา ${k.name} รอดจากโซนลงโทษ`, Math.floor(k.out?.x ?? 0), Math.floor(k.out?.y ?? 0));
      leaveDungeon(world, k);
    }
    delete world.dungeons[dg.id];
    return;
  }
  dg.waveT -= dt;
  if (dg.waveT > 0) return;
  dg.waveT = PENALTY.every;
  dg.wave++;
  const rng = new Rng(dg.rng + dg.wave * 7919);
  const pool = POOL[dg.rank];
  const k = kings[0];
  for (let i = 0; i < PENALTY.first + dg.wave; i++) {
    for (let t = 0; t < 20; t++) {
      const x = rng.int(1, dg.w - 2), y = rng.int(1, dg.h - 2);
      if (!dg.tiles[y * dg.w + x] || dist(x + 0.5 - k.x, y + 0.5 - k.y) < 5) continue;
      const m = makeMob(dg.nextMob++, pool[rng.int(0, pool.length - 1)], dg.level, x + 0.5, y + 0.5);
      m.state = 'chase';
      m.targetId = k.id;
      dg.mobs.push(m);
      break;
    }
  }
}

/** Steps to the nearest king from every floor tile (multi-source BFS), within 40 steps. */
function flowField(dg, kings) {
  const { w, h, tiles, flow } = dg;
  flow.fill(-1);
  let frontier = [];
  for (const k of kings) {
    const i = Math.floor(k.y) * w + Math.floor(k.x);
    if (i >= 0 && i < flow.length && flow[i] < 0) { flow[i] = 0; frontier.push(i); }
  }
  for (let step = 1; step <= 40 && frontier.length; step++) {
    const next = [];
    for (const i of frontier) {
      const x = i % w, y = (i / w) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (!tiles[ni] || flow[ni] >= 0) continue;
        flow[ni] = step;
        next.push(ni);
      }
    }
    frontier = next;
  }
}

const open = (dg, x, y) => x >= 0 && y >= 0 && x < dg.w && y < dg.h && dg.tiles[y * dg.w + x] === 1;

/** Move o by (dx, dy) inside the dungeon, sliding along walls. */
function slide(dg, o, dx, dy) {
  const steps = Math.max(1, Math.ceil(dist(dx, dy) / 0.25));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (open(dg, Math.floor(o.x + sx), Math.floor(o.y + sy))) { o.x += sx; o.y += sy; }
    else if (open(dg, Math.floor(o.x + sx), Math.floor(o.y))) o.x += sx;
    else if (open(dg, Math.floor(o.x), Math.floor(o.y + sy))) o.y += sy;
    else break;
  }
}

/** A straight line from a to b crosses only floor. */
function sight(dg, a, b) {
  const d = dist(b.x - a.x, b.y - a.y);
  const n = Math.ceil(d / 0.3);
  for (let i = 1; i < n; i++) if (!open(dg, Math.floor(a.x + ((b.x - a.x) * i) / n), Math.floor(a.y + ((b.y - a.y) * i) / n))) return false;
  return true;
}

/** Walk toward king k: straight when close and in sight, else down the flow field. */
function approach(dg, m, k, speed, dt) {
  const d = dist(k.x - m.x, k.y - m.y);
  let tx = k.x, ty = k.y;
  if (d > 1.5 || !sight(dg, m, k)) {
    const x = Math.floor(m.x), y = Math.floor(m.y);
    const here = dg.flow[y * dg.w + x];
    let best = here < 0 ? 1e9 : here, bx = -1, by = -1;
    for (const [dx, dy] of DIRS) {
      const f = open(dg, x + dx, y + dy) ? dg.flow[(y + dy) * dg.w + x + dx] : -1;
      if (f >= 0 && f < best) { best = f; bx = x + dx; by = y + dy; }
    }
    if (bx < 0) return;
    tx = bx + 0.5; ty = by + 0.5;
  }
  const g = dist(tx - m.x, ty - m.y);
  if (g < 0.01) return;
  const step = Math.min(g, speed * dt);
  m.fx = (tx - m.x) / g; m.fy = (ty - m.y) / g;
  slide(dg, m, m.fx * step, m.fy * step);
}

function stepMob(world, dg, m, kings, dt) {
  const M = MOBS[m.mob];
  if (m.hurtT > 0) m.hurtT -= dt;
  if (m.swingT > 0) m.swingT -= dt;
  if (m.stunT > 0) { m.stunT -= dt; if (m.state === 'windup' || m.state === 'slam') m.state = 'chase'; return; }
  let k = kings.find((o) => o.id === m.targetId);
  if (m.state === 'idle') {
    k = kings.find((o) => !o.hidden && dist(o.x - m.x, o.y - m.y) <= M.sense && sight(dg, m, o));
    if (!k) return;
    wake(dg, m, k);
  }
  if (!k) { // its king left or fell: the next nearest
    k = kings.reduce((b, o) => (!b || dist(o.x - m.x, o.y - m.y) < dist(b.x - m.x, b.y - m.y) ? o : b), null);
    m.targetId = k.id;
  }
  const d = dist(k.x - m.x, k.y - m.y);
  if (k.hidden && d > TRAITS.shadow.seen && m.state === 'chase') { m.state = 'idle'; m.targetId = 0; return; } // lost him
  if (M.boss && !m.called && m.hp < m.maxHp / 2) { // calls its kin at half health
    m.called = true;
    for (let i = 0; i < 3; i++) {
      const x = Math.floor(m.x) + [1, -1, 0][i], y = Math.floor(m.y) + [0, 0, 1][i];
      if (!open(dg, x, y)) continue;
      const add = makeMob(dg.nextMob++, M.adds, Math.max(1, m.level - 2), x + 0.5, y + 0.5);
      add.state = 'chase';
      add.targetId = k.id;
      dg.mobs.push(add);
    }
  }
  if (m.state === 'slam') {
    m.t -= dt;
    if (m.t > 0) return;
    m.state = 'recover';
    m.t = M.rate * 0.6;
    m.slamT = M.slam.every;
    m.swingT = 0.5;
    dg.slams++;
    for (const o of kings) if (dist(o.x - m.x, o.y - m.y) <= M.slam.r) hurtKing(world, o, onKing(o, m.atk * M.slam.mult), m);
    return;
  }
  if (m.state === 'windup') {
    m.t -= dt;
    if (m.t > 0) return;
    m.state = 'recover';
    m.t = Math.max(0.2, M.rate - M.windup);
    m.swingT = 0.35;
    if (M.ranged) {
      const g = d || 1;
      dg.shots.push({ x: m.x, y: m.y, vx: ((k.x - m.x) / g) * GATE.shot, vy: ((k.y - m.y) / g) * GATE.shot, life: (M.reach + 2) / GATE.shot, dmg: m.atk, from: m.id });
    } else if (d <= M.reach + 0.5 && !(m.st?.blindT > 0 && world.rng.chance(STATUS.blind))) hurtKing(world, k, onKing(k, m.atk), m);
    return;
  }
  if (m.state === 'recover') {
    m.t -= dt;
    if (m.t > 0) return;
    m.state = 'chase';
  }
  if (M.slam) {
    m.slamT -= dt;
    if (m.slamT <= 0 && d <= M.slam.r) { m.state = 'slam'; m.t = M.slam.windup; return; }
  }
  if (d <= M.reach && (!M.ranged || sight(dg, m, k))) {
    m.fx = (k.x - m.x) / (d || 1); m.fy = (k.y - m.y) / (d || 1);
    m.state = 'windup';
    m.t = M.windup;
    return;
  }
  approach(dg, m, k, M.speed * slowMul(m), dt);
}

/** Monsters don't stand inside each other. */
function separate(dg) {
  const ms = dg.mobs;
  for (let i = 0; i < ms.length; i++) {
    const a = ms[i];
    if (a.state === 'idle') continue;
    for (let j = i + 1; j < ms.length; j++) {
      const b = ms[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) > 0.7 || Math.abs(dy) > 0.7) continue;
      const d = dist(dx, dy);
      if (d >= 0.7) continue;
      const push = (0.7 - d) / 2, ux = d > 0.001 ? dx / d : 1, uy = d > 0.001 ? dy / d : 0;
      slide(dg, a, -ux * push, -uy * push);
      slide(dg, b, ux * push, uy * push);
    }
  }
}

function stepShots(world, dg, kings, dt) {
  for (const s of [...dg.shots]) {
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    let gone = s.life <= 0 || !open(dg, Math.floor(s.x), Math.floor(s.y));
    if (!gone) {
      const k = kings.find((o) => dist(o.x - s.x, o.y - s.y) <= 0.5);
      if (k) { hurtKing(world, k, onKing(k, s.dmg), null); gone = true; }
    }
    if (gone) dg.shots.splice(dg.shots.indexOf(s), 1);
  }
}

// ---------------------------------------------------------------- for the HUD and the scene

/** King k's dungeon for the HUD: kind, rank, monsters left, the boss's health once it is awake, the exit. */
export function dungeonInfo(world, k) {
  const dg = world.dungeons?.[k.dg];
  if (!dg) return null;
  const boss = dg.mobs.find((m) => m.id === dg.bossId);
  return {
    kind: dg.kind, rank: RANKS[dg.rank].key, color: RANKS[dg.rank].color, level: dg.level, left: dg.mobs.length,
    boss: boss && boss.state !== 'idle' ? { name: MOBS[boss.mob].name, hp: Math.ceil(boss.hp), maxHp: boss.maxHp } : null,
    cleared: dg.cleared, close: Math.ceil(dg.closeT), time: dg.kind === 'penalty' ? Math.ceil(dg.left) : 0, wave: dg.wave ?? 0,
    atExit: !!dg.exit && dist(k.x - dg.exit.x - 0.5, k.y - dg.exit.y - 0.5) <= GATE.reach,
  };
}

/** The gate in reach of king k (outside), for the HUD's enter button. */
export function gateInfo(world, k) {
  const g = portalNear(world, k);
  if (!g) return null;
  return { rank: RANKS[g.rank].key, color: RANKS[g.rank].color, level: RANKS[g.rank].level, breakIn: Math.max(0, g.breakDay - world.day) };
}

/** Every open gate, for the scene and the minimap. */
export const gatesOf = (world) => world.portals ?? [];
