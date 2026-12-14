// The king: each player's own character, steered in player mode (ARPG: walk, strike and the skills the system grants,
// hunter.js). One of seven races, which shapes the king (looks and starting stats); the town stays the same. Kings
// fight soldiers and kings of players at war, the rebels of their own colonies, wild animals (meat for the town) and
// monsters (dungeon.js: inside a gate's dungeon, or broken out of one). A fallen king rises again at the hall.
// No Phaser; city.js binds the helpers it shares (see bindKing).
import { banditFell } from './events.js';
import { dist } from './iso.js';
import { atWar } from './naval.js';
import {
  statsOf, hpOf, atkOf, armorOf, rateOf, speedOf, critOf, maxMana, manaRegen, powerOf, skillsAt, HUNTER, DAILY,
  newDaily, dailyTick, rankOf, rankIndex, RANKS, STATS, STAT_NAME, SKILLS,
} from './hunter.js';
import { dungeonWalkable, dungeonFoes, leaveDungeon, dungeonInfo, gateInfo, mobXp, mobName, mobFell, hurtMob } from './dungeon.js';

export const RACES = {
  ice: { name: 'Ice', th: 'เผ่าน้ำแข็ง', hp: 120, atk: 9, armor: 3, speed: 2.4, rate: 0.9, regen: 1 },
  fire: { name: 'Fire', th: 'เผ่าไฟ', hp: 100, atk: 11, armor: 2, speed: 2.5, rate: 0.85, regen: 1 },
  dragon: { name: 'Dragon', th: 'เผ่ามังกร', hp: 150, atk: 10, armor: 4, speed: 2.2, rate: 1.1, regen: 1.2 },
  shadow: { name: 'Shadow', th: 'เผ่าเงา', hp: 90, atk: 12, armor: 1, speed: 2.9, rate: 0.7, regen: 1 },
  necro: { name: 'Necro', th: 'เผ่าผู้ปลุกศพ', hp: 95, atk: 8, armor: 2, speed: 2.4, rate: 0.9, regen: 0.6 },
  demon: { name: 'Demon', th: 'เผ่าปีศาจ', hp: 130, atk: 11, armor: 3, speed: 2.4, rate: 1, regen: 1 },
  human: { name: 'Human', th: 'เผ่ามนุษย์', hp: 125, atk: 10, armor: 4, speed: 2.5, rate: 0.9, regen: 1 },
};
export const RACE_KEYS = Object.keys(RACES);

export const KING = {
  reach: 1.5, // tiles a blow lands
  arc: 0.35, // cos of the half-angle a blow and a cone cover (about 70°)
  sight: 8, // fog sight
  respawn: 20, // seconds of game time dead
  regenAfter: 5, // seconds without a hit before HP comes back (RACES.regen per second, ×4 at home)
  level: { xp: 20, max: HUNTER.maxLevel }, // xp to the next level = xp × level²; what a level gives is in hunter.js
  xp: { soldier: 10, king: 60, bear: 15, animal: 3 },
  vsSoldier: 1, // a soldier's blow on a king: COMBAT.hit × hit power × this, less armour
};

let K = null;
export function bindKing(api) {
  K = api;
}

const playerOf = (c) => c?.player ?? 0;
const cityOf = (world, id) => world.cities.find((c) => c.id === id);
export const kingOf = (world, player) => (world.kings ?? []).find((k) => k.player === player) ?? null;

/** Max HP, attack and armour at the king's level and stats (hunter.js). */
export const kingHp = (k) => hpOf(RACES[k.race].hp, k);
export const kingAtk = (k) => atkOf(RACES[k.race].atk, k);
export const kingArmor = (k) => armorOf(RACES[k.race].armor, k);
export const xpToNext = (level) => KING.level.xp * level * level;
/** What a blow of n does to king k after his armour (K = 10: ten armour halves a blow). */
export const onKing = (k, n) => n * 10 / (10 + kingArmor(k));

/** A new king for a player's town, standing by the hall. */
export function crownKing(world, city, name, race) {
  world.kings ??= [];
  if (!RACES[race]) race = 'human';
  const p = K.nearestWalkable(world, city.hall.x, city.hall.y + 1);
  const k = {
    id: world.nextId++, player: playerOf(city), cityId: city.id, name, race,
    x: p.x + 0.5, y: p.y + 0.5, fx: 0, fy: 1, level: 1, xp: 0, hp: 0,
    input: { mx: 0, my: 0, atk: false }, atkT: 0, swingT: 0, hurtT: 0, quietT: 0,
    dead: false, respawnT: 0, kills: 0, moving: false, dg: 0, guardT: 0, castN: 0, cast: -1,
  };
  statsOf(k);
  k.hp = kingHp(k);
  newDaily(k, world.day);
  world.kings.push(k);
  return k;
}

// ---------------------------------------------------------------- who is a foe

/** Is soldier v (of town cv) at odds with king k? Rebels fight their own lord; others, kings of players at war. */
export function soldierVsKing(world, v, cv, k) {
  if (k.dead || k.dg) return false; // in a dungeon: out of this world
  if (v.rebel) return playerOf(cv) === k.player;
  return atWar(world, playerOf(cv), k.player);
}

/** Everything king k may strike within r tiles of (x, y): [{ kind, o, d }] nearest first. */
function foesNear(world, k, x, y, r) {
  if (k.dg) return dungeonFoes(world, k, x, y, r);
  const out = [];
  for (const v of world.villagers) {
    if (!v.soldier || v.aboard || v.boarding) continue;
    const d = dist(v.x - x, v.y - y);
    if (d > r) continue;
    if (soldierVsKing(world, v, cityOf(world, v.cityId), k)) out.push({ kind: 'soldier', o: v, d });
  }
  for (const o of world.kings) {
    if (o === k || o.dead || o.dg || !atWar(world, k.player, o.player)) continue;
    const d = dist(o.x - x, o.y - y);
    if (d <= r) out.push({ kind: 'king', o, d });
  }
  for (const a of world.animals) {
    if (a.state !== 'wild') continue;
    const d = dist(a.x - x, a.y - y);
    if (d <= r) out.push({ kind: 'animal', o: a, d });
  }
  return out.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
}

/** Within ARC of the king's facing (or right on top of him). */
const ahead = (k, t, arc = KING.arc) => {
  const dx = t.o.x - k.x, dy = t.o.y - k.y;
  const d = dist(dx, dy);
  return d < 0.5 || (dx * k.fx + dy * k.fy) / d >= arc;
};

// ---------------------------------------------------------------- damage

/** Deal n damage from king k to one target (a crit on the world's dice, or sure with `crit`); kills give XP. */
function hit(world, k, t, n, crit = false) {
  const o = t.o;
  if (crit || world.rng.chance(critOf(k))) { n *= HUNTER.critHit; crit = true; }
  blow(world, k, o, n, crit);
  if (t.kind === 'king') return hurtKing(world, o, onKing(o, n), k);
  if (t.kind === 'mob') {
    if (hurtMob(world, k, o, n)) { killed(world, k); gainXp(world, k, mobXp(o)); }
    return;
  }
  if (o.mob) n = n * 10 / (10 + (o.armor ?? 0)); // broken out of a gate: a monster still has its armour
  o.hp -= n;
  o.hurtT = 1;
  if (o.hp > 0) return;
  kill(world, k, t);
}

/** A blow for the scene to show (damage numbers); the scene drains world.blows. */
export function blow(world, k, o, n, crit) {
  world.blows ??= [];
  if (world.blows.length > 120) world.blows.shift(); // nobody draining (tests, a hidden tab): keep it small
  world.blows.push({ x: o.x, y: o.y, dg: k?.dg ?? 0, n: Math.round(n), crit: !!crit, onKing: !!o.race });
}

function kill(world, k, t) {
  const o = t.o;
  const home = cityOf(world, k.cityId);
  if (t.kind === 'animal') {
    const i = world.animals.indexOf(o);
    if (i < 0) return;
    world.animals.splice(i, 1);
    for (const v of world.villagers) if (v.animal === o.id) K.stopJob(world, v);
    killed(world, k);
    if (o.mob) { // broken out of a gate
      mobFell(world, o);
      gainXp(world, k, mobXp(o));
      if (home) K.logEvent(world, home, 'army', `ราชา ${k.name} ปราบ${mobName(o)}ได้`, Math.floor(o.x), Math.floor(o.y));
      return;
    }
    if (o.raid) { // a bandit: what he stole goes back to his victims
      banditFell(world, o);
      gainXp(world, k, KING.xp.bear);
      if (home) K.logEvent(world, home, 'army', `ราชา ${k.name} ล้มโจรป่าได้`, Math.floor(o.x), Math.floor(o.y));
      return;
    }
    const bear = o.species === 'bear';
    if (home) K.gain(home, 'food', K.SPECIES[o.species].meat);
    gainXp(world, k, bear ? KING.xp.bear : KING.xp.animal);
    if (bear && home) K.logEvent(world, home, 'bear', `ราชา ${k.name} ล้มหมีได้ ได้เนื้อ ${K.SPECIES.bear.meat}`, Math.floor(o.x), Math.floor(o.y));
    return;
  }
  const them = cityOf(world, o.cityId);
  if (!them || !world.villagers.includes(o)) return;
  k.kills++;
  killed(world, k);
  gainXp(world, k, KING.xp.soldier);
  if (!o.rebel) K.countLoss?.(world, home, them);
  K.killVillager(world, them, o, o.rebel ? `${o.name} กบฏของ${them.name} ถูกราชา ${k.name} ปราบ` : `${o.name} ทหารของ${them.name} ถูกราชา ${k.name} สังหาร`);
}

/** King k takes n damage (by: a king, a soldier or a bear). */
export function hurtKing(world, k, n, by) {
  if (k.dead || n <= 0 || k.guardT > 0) return; // mid-dash nothing lands
  k.hp -= n;
  k.hurtT = 1;
  k.quietT = 0;
  if (k.hp > 0) return;
  k.hp = 0;
  k.dead = true;
  k.respawnT = KING.respawn;
  k.input = { mx: 0, my: 0, atk: false };
  const home = cityOf(world, k.cityId);
  const killer = by && by.race ? by : null;
  if (killer) {
    killer.kills++;
    killed(world, killer);
    gainXp(world, killer, KING.xp.king);
    const theirs = cityOf(world, killer.cityId);
    if (theirs) K.logEvent(world, theirs, 'war', `ราชา ${killer.name} สังหารราชา ${k.name}!`, Math.floor(k.x), Math.floor(k.y));
  }
  if (home) K.logEvent(world, home, 'death', `ราชา ${k.name} ล้มลง จะฟื้นที่ศาลากลางใน ${KING.respawn} วินาที`, Math.floor(k.x), Math.floor(k.y));
}

/** XP for king k; each level gives stat points, full HP and mana, and at set levels a skill or a new rank. */
export function gainXp(world, k, n) {
  statsOf(k);
  k.xp += n;
  const home = cityOf(world, k.cityId);
  while (k.level < KING.level.max && k.xp >= xpToNext(k.level)) {
    k.xp -= xpToNext(k.level);
    const rank = rankIndex(k.level);
    k.level++;
    k.points += HUNTER.perLevel;
    k.hp = kingHp(k);
    k.mana = maxMana(k);
    if (!home) continue;
    K.logEvent(world, home, 'system', `[ระบบ] เลเวลอัป! ราชา ${k.name} เลเวล ${k.level} ได้แต้มสถานะ ${HUNTER.perLevel}`, Math.floor(k.x), Math.floor(k.y));
    const skill = SKILLS.find((s) => s.level === k.level);
    if (skill) K.logEvent(world, home, 'system', `[ระบบ] ได้รับสกิลใหม่: ${skill.name}`, Math.floor(k.x), Math.floor(k.y));
    if (rankIndex(k.level) !== rank) K.logEvent(world, home, 'system', `[ระบบ] เลื่อนขั้นเป็นฮันเตอร์แรงค์ ${rankOf(k.level)}`, Math.floor(k.x), Math.floor(k.y));
  }
  if (k.level >= KING.level.max) k.xp = Math.min(k.xp, xpToNext(k.level));
}

/** A foe struck down by king k: counts for the daily quest. */
function killed(world, k) {
  if (dailyTick(k, 'kills')) dailyReward(world, k);
}

/** The daily quest is done: points, XP, full HP and mana. */
function dailyReward(world, k) {
  k.points += DAILY.points;
  gainXp(world, k, DAILY.xp(k.level));
  k.hp = kingHp(k);
  k.mana = maxMana(k);
  const home = cityOf(world, k.cityId);
  if (home) K.logEvent(world, home, 'system', `[ระบบ] เควสรายวันสำเร็จ! ได้แต้มสถานะ ${DAILY.points} และฟื้นพลังเต็ม`, Math.floor(k.x), Math.floor(k.y));
}

/**
 * Midnight, once a quest's days are up: the next quest. A king who played and left the last one unfinished goes to
 * the penalty zone (dungeon.js `penalty`, which city.js passes in).
 */
export function kingsEndOfDay(world, penalty) {
  for (const k of world.kings ?? []) {
    statsOf(k);
    const q = k.daily;
    if (q && world.day < (q.until ?? q.day + DAILY.days)) continue;
    const away = world.away?.includes(k.player);
    if (q && q.active && !q.done && !away && !k.dead && !k.dg) penalty(world, k);
    newDaily(k, world.day);
  }
}

/** Spend a stat point (a command): '' or why not. */
export function spendPoint(k, stat) {
  statsOf(k);
  if (!STATS.includes(stat)) return 'ไม่มีค่าสถานะนี้';
  if (!(k.points > 0)) return 'ไม่มีแต้มเหลือ';
  const hp = kingHp(k), mana = maxMana(k);
  k.points--;
  k.stat[stat]++;
  k.hp += kingHp(k) - hp; // what the point adds to the maximum comes full
  k.mana += maxMana(k) - mana;
  return '';
}

/** Queue skill `slot` (0-4) for the next tick: '' or why not. */
export function castSkill(k, slot) {
  statsOf(k);
  const s = skillsAt(k.level)[slot];
  if (!s) return 'ยังไม่ได้รับสกิลนี้';
  if (k.dead) return 'ราชาล้มอยู่';
  if ((k.cds[s.key] ?? 0) > 0) return 'สกิลยังคูลดาวน์';
  if (k.mana < s.mana) return 'มานาไม่พอ';
  k.cast = slot;
  return '';
}

// ---------------------------------------------------------------- input (from commands)

/** Movement and attack held: mx, my a direction in tile space (0, 0 = stand). */
export function steerKing(k, mx, my, atk, fx = 0, fy = 0) {
  const n = dist(mx, my);
  k.input = n > 0 ? { mx: mx / n, my: my / n, atk: !!atk } : { mx: 0, my: 0, atk: !!atk };
  if (n > 0) { k.fx = mx / n; k.fy = my / n; } else {
    const f = dist(fx, fy); // standing still: turn to face (fx, fy), e.g. toward the cursor for a swing
    if (f > 0) { k.fx = fx / f; k.fy = fy / f; }
  }
}

// ---------------------------------------------------------------- every tick

/** Move by (dx, dy) tiles, sliding along walls; returns where the king ended up. */
function travel(world, k, dx, dy) {
  const ok = k.dg ? (x, y) => dungeonWalkable(world, k.dg, x, y) : (x, y) => K.isWalkable(world, x, y);
  const steps = Math.max(1, Math.ceil(dist(dx, dy) / 0.25));
  const sx = dx / steps, sy = dy / steps;
  const x0 = k.x, y0 = k.y;
  for (let i = 0; i < steps; i++) {
    if (ok(Math.floor(k.x + sx), Math.floor(k.y + sy))) { k.x += sx; k.y += sy; }
    else if (ok(Math.floor(k.x + sx), Math.floor(k.y))) k.x += sx;
    else if (ok(Math.floor(k.x), Math.floor(k.y + sy))) k.y += sy;
    else break;
  }
  return dist(k.x - x0, k.y - y0);
}
export const kingWalkable = (world, k, x, y) => (k.dg ? dungeonWalkable(world, k.dg, x, y) : K.isWalkable(world, x, y));

export function stepKings(world, dt) {
  for (const k of world.kings ?? []) stepKing(world, k, dt);
}

function stepKing(world, k, dt) {
  const home = cityOf(world, k.cityId);
  statsOf(k);
  if (k.dead) {
    k.respawnT -= dt;
    if (k.respawnT > 0 || !home) return;
    if (k.dg) leaveDungeon(world, k); // died in a dungeon: out of it
    const p = K.nearestWalkable(world, home.hall.x, home.hall.y + 1);
    Object.assign(k, { dead: false, x: p.x + 0.5, y: p.y + 0.5, hp: kingHp(k), mana: maxMana(k), cast: -1 });
    K.logEvent(world, home, 'leader', `ราชา ${k.name} ฟื้นขึ้นที่ศาลากลาง`, home.hall.x, home.hall.y);
    return;
  }
  if (k.swingT > 0) k.swingT -= dt;
  if (k.hurtT > 0) k.hurtT -= dt;
  if (k.guardT > 0) k.guardT -= dt;
  for (const s in k.cds) if (k.cds[s] > 0) k.cds[s] = Math.max(0, k.cds[s] - dt);
  for (const b in k.buffs) if (k.buffs[b] > 0) k.buffs[b] = Math.max(0, k.buffs[b] - dt);
  k.mana = Math.min(maxMana(k), k.mana + manaRegen(k) * dt);
  k.quietT += dt;
  const max = kingHp(k);
  if (k.hp > max) k.hp = max;
  if (k.quietT >= KING.regenAfter && k.hp < max) {
    const atHome = !k.dg && home && Math.max(Math.abs(k.x - home.hall.x), Math.abs(k.y - home.hall.y)) <= K.radius(home);
    const regen = RACES[k.race].regen * (1 + (k.stat.vit - HUNTER.base) * 0.05) + (k.level - 1) * 0.05;
    k.hp = Math.min(max, k.hp + regen * (atHome ? 4 : 1) * dt);
  }
  if (k.cast >= 0) { const slot = k.cast; k.cast = -1; useSkill(world, k, slot); }
  const { mx, my, atk } = k.input;
  const ride = !k.dg && world.map.river?.[Math.floor(k.y) * world.map.w + Math.floor(k.x)] ? K.WADE_SPEED : 1;
  k.moving = !!(mx || my);
  const speed = speedOf(RACES[k.race].speed, k) * ride * dt;
  if (k.moving) {
    const went = travel(world, k, mx * speed, my * speed);
    if (went > 0 && dailyTick(k, 'walk', went)) dailyReward(world, k);
  }
  k.atkT -= dt;
  if (atk && k.atkT <= 0) {
    k.atkT = rateOf(RACES[k.race].rate, k);
    k.swingT = 0.3;
    if (dailyTick(k, 'swings')) dailyReward(world, k);
    const near = foesNear(world, k, k.x, k.y, KING.reach + 0.6);
    const t = near.find((o) => o.d <= KING.reach && ahead(k, o)) ?? near.find((o) => o.d <= KING.reach); // auto-face the nearest
    if (t) {
      const d = dist(t.o.x - k.x, t.o.y - k.y);
      if (d > 0.01) { k.fx = (t.o.x - k.x) / d; k.fy = (t.o.y - k.y) / d; }
      strikeAt(world, k, t, kingAtk(k));
    }
  }
  if (!k.dg) bearsBite(world, k, dt);
}

function strikeAt(world, k, t, n, crit = false) {
  hit(world, k, t, n, crit);
  if (t.kind === 'animal' && t.o.species === 'bear' && t.o.hp > 0) t.o.kingFoe = k.id; // it turns on him
}

/** The skill in `slot` goes off (checked again: mana and cooldown may have changed since the command). */
function useSkill(world, k, slot) {
  const s = skillsAt(k.level)[slot];
  if (!s || (k.cds[s.key] ?? 0) > 0 || k.mana < s.mana) return;
  k.mana -= s.mana;
  k.cds[s.key] = s.cd;
  k.castN++;
  k.castKey = s.key;
  k.quietT = 0;
  const n = kingAtk(k) * (s.mult ?? 1) * powerOf(k);
  if (s.key === 'dash') {
    travel(world, k, k.fx * s.dist, k.fy * s.dist);
    k.guardT = s.guard;
    return;
  }
  if (s.key === 'rage') {
    k.buffs.rage = s.time;
    return;
  }
  if (s.key === 'whirl') {
    for (const t of foesNear(world, k, k.x, k.y, s.r)) strikeAt(world, k, t, n);
    return;
  }
  if (s.key === 'step') {
    const t = foesNear(world, k, k.x, k.y, s.r)[0];
    if (!t) { k.cds[s.key] = 1; k.mana += s.mana; return; } // nobody to step to: most of it back
    const d = dist(t.o.x - k.x, t.o.y - k.y) || 1;
    const ux = (t.o.x - k.x) / d, uy = (t.o.y - k.y) / d;
    const bx = t.o.x + ux * 0.8, by = t.o.y + uy * 0.8; // behind it
    if (kingWalkable(world, k, Math.floor(bx), Math.floor(by))) { k.x = bx; k.y = by; }
    else { k.x = t.o.x - ux * 0.8; k.y = t.o.y - uy * 0.8; }
    k.fx = -ux; k.fy = -uy;
    strikeAt(world, k, t, n, true);
    return;
  }
  if (s.key === 'quake') {
    for (const t of foesNear(world, k, k.x, k.y, s.r)) {
      if (!ahead(k, t, 0.2)) continue;
      strikeAt(world, k, t, n);
      if (t.kind !== 'king' && t.o.hp > 0) t.o.stunT = s.stun;
    }
  }
}

/** A bear the king struck fights back while he stays close. */
function bearsBite(world, k, dt) {
  for (const a of world.animals) {
    if (a.kingFoe !== k.id) continue;
    if (dist(a.x - k.x, a.y - k.y) > 2.5) { a.kingFoe = 0; continue; }
    a.biteT = (a.biteT ?? 0) - dt;
    if (a.biteT > 0) continue;
    a.biteT = K.ANIMAL.bear.every;
    hurtKing(world, k, onKing(k, K.ANIMAL.bear.hit * 2), a);
  }
}

/** For the HUD: the player's king. */
export function kingStats(world, player) {
  const k = kingOf(world, player);
  if (!k) return null;
  statsOf(k);
  const R = RACES[k.race];
  const ri = rankIndex(k.level);
  const q = k.daily;
  const r1 = (x) => Math.round(x * 10) / 10;
  return {
    id: k.id, name: k.name, race: k.race, raceName: R.th, level: k.level, xp: Math.floor(k.xp), next: xpToNext(k.level),
    hp: Math.ceil(k.hp), maxHp: kingHp(k), atk: r1(kingAtk(k)), armor: r1(kingArmor(k)), kills: k.kills,
    dead: k.dead, respawn: Math.ceil(k.respawnT),
    rank: RANKS[ri].key, rankColor: RANKS[ri].color, nextRank: RANKS[ri + 1] ? RANKS[ri + 1].from : 0,
    mana: Math.floor(k.mana), maxMana: maxMana(k), points: k.points,
    stats: STATS.map((s) => ({ key: s, name: STAT_NAME[s], value: k.stat[s] })),
    crit: Math.round(critOf(k) * 100), rate: r1(1 / rateOf(R.rate, k)), speed: r1(speedOf(R.speed, k)),
    skills: SKILLS.map((s, i) => ({
      key: s.key, name: s.name, desc: s.desc, level: s.level, mana: s.mana, cd: s.cd, slot: i,
      have: k.level >= s.level, left: r1(k.cds[s.key] ?? 0), ready: k.level >= s.level && !(k.cds[s.key] > 0) && k.mana >= s.mana,
    })),
    rage: r1(k.buffs.rage ?? 0), guard: k.guardT > 0, castN: k.castN ?? 0, castKey: k.castKey ?? '',
    daily: q && {
      kills: q.kills, walk: Math.floor(q.walk), swings: q.swings, goal: q.goal, done: q.done,
      hours: Math.max(0, Math.ceil(((q.until ?? q.day + DAILY.days) * 120 - world.time) / 5)), // 5 s of game time an hour
    },
    dungeon: k.dg ? dungeonInfo(world, k) : null,
    gate: k.dg || k.dead ? null : gateInfo(world, k),
  };
}
