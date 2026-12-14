// The king: each player's own character, steered in player mode (ARPG: walk, strike and his race's skills, races.js
// and skills.js; ranks and stats, hunter.js). One of seven races, which shapes the king (looks, stats, trait, skills). Kings
// fight soldiers and kings of players at war, the rebels of their own colonies, wild animals (meat for the town) and
// monsters (dungeon.js: inside a gate's dungeon, or broken out of one). A fallen king rises again at the hall.
// No Phaser; city.js binds the helpers it shares (see bindKing).
import { banditFell } from './events.js';
import { dist } from './iso.js';
import { atWar } from './naval.js';
import {
  statsOf, hpOf, atkOf, armorOf, rateOf, speedOf, critOf, maxMana, manaRegen, powerOf, skillsAt, HUNTER, DAILY,
  newDaily, dailyTick, rankOf, rankIndex, RANKS, STATS, STAT_NAME, bsum,
} from './hunter.js';
import { kitOf, TRAITS, STATUS, ELEMENTS, elementMult, slowMul } from './races.js';
import { cast, channelTick, afflict, chill, knock, stun, corpse, riseNow, zoneHaste, inZone } from './skills.js';
import { dungeonWalkable, dungeonFoes, leaveDungeon, dungeonInfo, gateInfo, mobXp, mobName, mobFell, hurtMob } from './dungeon.js';

export const RACES = {
  ice: { name: 'Ice', th: 'เผ่าน้ำแข็ง', hp: 120, atk: 9, armor: 3, speed: 2.4, rate: 0.9, regen: 1 },
  fire: { name: 'Fire', th: 'เผ่าไฟ', hp: 100, atk: 11, armor: 2, speed: 2.5, rate: 0.85, regen: 1 },
  giant: { name: 'Giant', th: 'เผ่ายักษ์', hp: 170, atk: 13, armor: 5, speed: 2.0, rate: 1.25, regen: 1.3, scale: 1.3 },
  shadow: { name: 'Shadow', th: 'เผ่าเงา', hp: 90, atk: 12, armor: 1, speed: 2.9, rate: 0.7, regen: 1 },
  necro: { name: 'Necro', th: 'เผ่าเนโครแมนเซอร์', hp: 110, atk: 10.5, armor: 2, speed: 2.4, rate: 0.9, regen: 0.6 },
  dragon: { name: 'Dragon', th: 'เผ่ามังกร', hp: 150, atk: 10, armor: 4, speed: 2.2, rate: 1.1, regen: 1.2 },
  demon: { name: 'Demon', th: 'เผ่าปีศาจ', hp: 130, atk: 11, armor: 3, speed: 2.4, rate: 1, regen: 1 },
};
/** Races that were renamed: kings in older room logs come back as the new one. */
export const raceKey = (r) => (r === 'human' ? 'giant' : RACES[r] ? r : 'giant');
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
/** A town's race: its own, else its king's (null for towns with neither). */
export function raceOfCity(world, c) {
  if (!c) return null;
  return c.race ?? (world.kings ?? []).find((k) => k.cityId === c.id)?.race ?? null;
}

/** A new king for a player's town, standing by the hall. */
export function crownKing(world, city, name, race) {
  world.kings ??= [];
  race = raceKey(race);
  city.race ??= race;
  const p = K.nearestWalkable(world, city.hall.x, city.hall.y + 1);
  const k = {
    id: world.nextId++, player: playerOf(city), cityId: city.id, name, race,
    x: p.x + 0.5, y: p.y + 0.5, fx: 0, fy: 1, level: 1, xp: 0, hp: 0,
    input: { mx: 0, my: 0, atk: false }, atkT: 0, swingT: 0, hurtT: 0, quietT: 0,
    dead: false, respawnT: 0, kills: 0, moving: false, dg: 0, guardT: 0, castN: 0, cast: -1,
    fightT: 99, stillT: 0, blowN: 0, hidden: false, chan: null, dbT: 0, fury: 0,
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
  if (k.dead || k.dg || k.hidden) return false; // in a dungeon: out of this world; hidden: unseen
  if (v.rebel) return playerOf(cv) === k.player;
  return atWar(world, playerOf(cv), k.player);
}

/** Everything king k may strike within r tiles of (x, y): [{ kind, o, d }] nearest first. */
export function foesNear(world, k, x, y, r) {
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
export const ahead = (k, t, arc = KING.arc) => {
  const dx = t.o.x - k.x, dy = t.o.y - k.y;
  const d = dist(dx, dy);
  return d < 0.5 || (dx * k.fx + dy * k.fy) / d >= arc;
};

// ---------------------------------------------------------------- damage

/**
 * King k deals n to target t ({ kind, o }): crits (or a shadow's ambush), elements, curses, an ice king's shatter, the
 * race's trait on the blow, leech; opts: crit (sure), noCrit, dot (a burn tick: no crit, no trait), trait: false.
 * Returns { dealt, killed }. Kills give XP and count for the daily quest (kill), and leave a corpse.
 */
export function damage(world, k, t, n, opts = {}) {
  const o = t.o;
  if (t.kind === 'king' ? o.dead : !(o.hp > 0)) return { dealt: 0, killed: false };
  const T = TRAITS[k.race];
  let crit = false;
  if (!opts.dot && !opts.noCrit) {
    if (k.race === 'shadow' && k.fightT >= T.ambush) { n *= T.hit; crit = true; }
    else if (opts.crit || world.rng.chance(critOf(k))) { n *= HUNTER.critHit; crit = true; }
  }
  if (t.kind === 'king') n *= elementMult(k.race, o.race);
  else if (t.kind === 'soldier') n *= elementMult(k.race, raceOfCity(world, cityOf(world, o.cityId)));
  if (o.st?.curseT > 0) n *= 1 + STATUS.curse;
  if (k.race === 'ice' && o.st?.frozenT > 0 && !opts.dot) { // shatter
    n *= 1 + T.shatter;
    o.st.frozenT = 0;
    if (t.kind === 'king') o.st.stunT = 0; else o.stunT = 0;
  }
  if (!opts.dot) { k.fightT = 0; k.stillT = 0; }
  blow(world, k, o, n, crit);
  const at = { x: o.x, y: o.y }, dg = t.kind === 'mob' ? k.dg : 0;
  const cursed = o.st?.curseT > 0, burning = o.st?.burnT > 0;
  let dealt = n, killed = false;
  if (t.kind === 'king') {
    dealt = hurtKing(world, o, onKing(o, n), k);
    killed = o.dead;
  } else if (t.kind === 'mob') {
    dealt = n * 10 / (10 + o.armor);
    killed = hurtMob(world, k, o, n);
    if (killed) { killed = true; gainXp(world, k, mobXp(o)); killedFoe(world, k); }
  } else {
    if (o.mob) n = n * 10 / (10 + (o.armor ?? 0)); // broken out of a gate: a monster still has its armour
    dealt = n;
    o.hp -= n;
    o.hurtT = 1;
    if (o.hp <= 0) { kill(world, k, t); killed = true; }
  }
  const leech = (k.race === 'demon' ? T.leech : 0) + bsum(k, 'leech');
  if (leech > 0 && !k.dead) k.hp = Math.min(kingHp(k), k.hp + dealt * leech);
  if (!killed) {
    if (!opts.dot && opts.trait !== false) {
      if (k.race === 'ice') chill(world, k, t, 1);
      if (k.race === 'fire') afflict(world, k, t, { burn: 1 });
    }
    return { dealt, killed };
  }
  if (t.kind !== 'king') corpse(world, k, at, dg);
  if (k.race === 'necro') { k.mana = Math.min(maxMana(k), k.mana + T.soul); if (cursed) riseNow(world, k); }
  if (k.race === 'demon') {
    k.hp = Math.min(kingHp(k), k.hp + kingHp(k) * T.heal);
    k.fury = Math.min(T.furyMax, (k.buffs.fury > 0 ? k.fury : 0) + 1);
    k.buffs.fury = T.furyTime;
    k.bfx.fury = { atk: T.fury * k.fury };
  }
  if (burning && !opts.boom) { // a burning foe bursts
    const F = TRAITS.fire;
    for (const u of foesNear(world, k, at.x, at.y, F.boom)) damage(world, k, u, kingAtk(k) * F.boomMult, { noCrit: true, trait: false, boom: true });
    world.booms ??= [];
    world.booms.push({ x: at.x, y: at.y, dg: k.dg ?? 0, key: 'burst', r: F.boom });
  }
  return { dealt, killed };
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
    killedFoe(world, k);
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
  killedFoe(world, k);
  gainXp(world, k, KING.xp.soldier);
  if (!o.rebel) K.countLoss?.(world, home, them);
  K.killVillager(world, them, o, o.rebel ? `${o.name} กบฏของ${them.name} ถูกราชา ${k.name} ปราบ` : `${o.name} ทหารของ${them.name} ถูกราชา ${k.name} สังหาร`);
}

/** King k takes n damage (by: a king, a soldier, a monster or a bear). Returns what landed. */
export function hurtKing(world, k, n, by) {
  if (k.dead || n <= 0 || k.guardT > 0) return 0; // mid-dash nothing lands
  n *= Math.max(0.1, 1 + bsum(k, 'taken'));
  k.hp -= n;
  k.hurtT = 1;
  k.quietT = 0;
  k.fightT = 0;
  k.stillT = 0;
  if (by && by !== k && !by.dead && by.hp > 0) {
    const t = foeOf(world, k, by);
    const r = bsum(k, 'reflect');
    if (t && r > 0) damage(world, k, t, n * r, { noCrit: true, trait: false });
    if (t && bsum(k, 'thorns') > 0 && dist(by.x - k.x, by.y - k.y) <= 2.2) chill(world, k, t, 1);
  }
  if (k.race === 'dragon' && k.hp > 0 && k.hp < kingHp(k) * TRAITS.dragon.below && !(k.dbT > 0)) {
    const D = TRAITS.dragon;
    k.buffs.dblood = D.time;
    k.bfx.dblood = { armor: D.armor, regen: D.regen };
    k.dbT = D.cd;
  }
  if (k.hp > 0) return n;
  k.hp = 0;
  k.dead = true;
  k.respawnT = KING.respawn;
  k.input = { mx: 0, my: 0, atk: false };
  const home = cityOf(world, k.cityId);
  const killer = by && by.race ? by : null;
  if (killer) {
    killer.kills++;
    killedFoe(world, killer);
    gainXp(world, killer, KING.xp.king);
    const theirs = cityOf(world, killer.cityId);
    if (theirs) K.logEvent(world, theirs, 'war', `ราชา ${killer.name} สังหารราชา ${k.name}!`, Math.floor(k.x), Math.floor(k.y));
  }
  if (home) K.logEvent(world, home, 'death', `ราชา ${k.name} ล้มลง จะฟื้นที่ศาลากลางใน ${KING.respawn} วินาที`, Math.floor(k.x), Math.floor(k.y));
  return n;
}

/** Whoever hit king k, as a target of his ({ kind, o }), or null. */
function foeOf(world, k, by) {
  if (by.race) return by.dg === k.dg ? { kind: 'king', o: by } : null;
  if (k.dg) return world.dungeons?.[k.dg]?.mobs.includes(by) ? { kind: 'mob', o: by } : null;
  if (world.animals.includes(by)) return { kind: 'animal', o: by };
  if (by.soldier && world.villagers.includes(by)) return { kind: 'soldier', o: by };
  return null;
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
    const skill = kitOf(k.race).find((s) => s.level === k.level);
    if (skill) K.logEvent(world, home, 'system', `[ระบบ] ได้รับสกิลใหม่: ${skill.name}`, Math.floor(k.x), Math.floor(k.y));
    if (rankIndex(k.level) !== rank) K.logEvent(world, home, 'system', `[ระบบ] เลื่อนขั้นเป็นฮันเตอร์แรงค์ ${rankOf(k.level)}`, Math.floor(k.x), Math.floor(k.y));
  }
  if (k.level >= KING.level.max) k.xp = Math.min(k.xp, xpToNext(k.level));
}

/** A foe struck down by king k: counts for the daily quest. */
function killedFoe(world, k) {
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

/** Queue skill `slot` (0-4) for the next tick, aimed at tile point (ax, ay) if given: '' or why not. */
export function castSkill(k, slot, ax, ay) {
  statsOf(k);
  const s = skillsAt(k.level, k.race)[slot];
  if (!s) return 'ยังไม่ได้รับสกิลนี้';
  if (k.dead) return 'ราชาล้มอยู่';
  if ((k.cds[s.key] ?? 0) > 0) return 'สกิลยังคูลดาวน์';
  if (k.mana < s.mana) return 'มานาไม่พอ';
  k.cast = slot;
  k.aim = Number.isFinite(ax) && Number.isFinite(ay) ? { x: ax, y: ay } : null;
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
export function travel(world, k, dx, dy) {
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
/** Walkable in dungeon dg (0: the world). */
export const walkOn = (world, dg, x, y) => (dg ? dungeonWalkable(world, dg, x, y) : K.isWalkable(world, x, y));

export function stepKings(world, dt) {
  for (const k of world.kings ?? []) stepKing(world, k, dt);
}

function stepKing(world, k, dt) {
  const home = cityOf(world, k.cityId);
  statsOf(k);
  k.kit = kitOf(k.race);
  if (k.dead) {
    k.respawnT -= dt;
    if (k.respawnT > 0 || !home) return;
    if (k.dg) leaveDungeon(world, k); // died in a dungeon: out of it
    const p = K.nearestWalkable(world, home.hall.x, home.hall.y + 1);
    Object.assign(k, { dead: false, x: p.x + 0.5, y: p.y + 0.5, hp: kingHp(k), mana: maxMana(k), cast: -1, chan: null, st: null });
    K.logEvent(world, home, 'leader', `ราชา ${k.name} ฟื้นขึ้นที่ศาลากลาง`, home.hall.x, home.hall.y);
    return;
  }
  if (k.swingT > 0) k.swingT -= dt;
  if (k.hurtT > 0) k.hurtT -= dt;
  if (k.guardT > 0) k.guardT -= dt;
  if (k.dbT > 0) k.dbT -= dt;
  k.fightT = (k.fightT ?? 99) + dt;
  for (const s in k.cds) if (k.cds[s] > 0) k.cds[s] = Math.max(0, k.cds[s] - dt);
  for (const b in k.buffs) {
    if (!(k.buffs[b] > 0)) continue;
    k.buffs[b] = Math.max(0, k.buffs[b] - dt);
    const s = k.kit.find((o) => o.key === b);
    if (s?.aura) aura(world, k, s, dt);
    if (k.buffs[b] <= 0 && s?.end) { // the buff ends with a burst
      const n = kingAtk(k) * s.end.mult * powerOf(k);
      for (const t of foesNear(world, k, k.x, k.y, s.end.r)) { const r = damage(world, k, t, n, { noCrit: true }); if (!r.killed) afflict(world, k, t, s.end.st); }
      world.booms ??= [];
      world.booms.push({ x: k.x, y: k.y, dg: k.dg ?? 0, key: b, r: s.end.r });
    }
  }
  k.mana = Math.min(maxMana(k), k.mana + manaRegen(k) * dt);
  k.quietT += dt;
  const max = kingHp(k);
  if (k.hp > max) k.hp = max;
  const R = RACES[k.race];
  const surge = bsum(k, 'regen') * R.regen; // dragon blood, the wyrm: HP back even mid-fight
  if (surge > 0) k.hp = Math.min(max, k.hp + surge * dt);
  if (k.quietT >= KING.regenAfter && k.hp < max) {
    const atHome = !k.dg && home && Math.max(Math.abs(k.x - home.hall.x), Math.abs(k.y - home.hall.y)) <= K.radius(home);
    const regen = R.regen * (1 + (k.stat.vit - HUNTER.base) * 0.05) + (k.level - 1) * 0.05;
    k.hp = Math.min(max, k.hp + regen * (atHome ? 4 : 1) * dt);
  }
  const stunned = k.st?.stunT > 0;
  if (k.cast >= 0) { const slot = k.cast; k.cast = -1; if (!stunned) useSkill(world, k, slot); }
  if (k.chan) {
    const s = k.kit.find((o) => o.key === k.chan.key);
    k.chan.t -= dt;
    k.chan.tick -= dt;
    if (!s || stunned) k.chan = null;
    else if (k.chan.tick <= 0) {
      k.chan.tick += k.chan.every;
      if (!channelTick(world, k, s)) k.chan = null;
    }
    if (k.chan && k.chan.t <= 0) k.chan = null;
  }
  const { mx, my, atk } = stunned ? { mx: 0, my: 0, atk: false } : k.input;
  const ride = !k.dg && world.map.river?.[Math.floor(k.y) * world.map.w + Math.floor(k.x)] ? K.WADE_SPEED : 1;
  k.moving = !!(mx || my);
  const speed = speedOf(R.speed, k) * ride * slowMul(k) * (1 + zoneHaste(world, k)) * (k.chan ? 0.5 : 1) * dt;
  if (k.moving) {
    const went = travel(world, k, mx * speed, my * speed);
    if (went > 0 && dailyTick(k, 'walk', went)) dailyReward(world, k);
  }
  k.stillT = k.moving || atk || k.chan ? 0 : (k.stillT ?? 0) + dt;
  k.hidden = (k.race === 'shadow' && k.stillT >= TRAITS.shadow.hide) || inZone(world, k, 'hide');
  k.atkT -= dt;
  if (atk && !k.chan && k.atkT <= 0) {
    k.atkT = rateOf(R.rate, k);
    k.swingT = 0.3;
    if (dailyTick(k, 'swings')) dailyReward(world, k);
    const near = foesNear(world, k, k.x, k.y, KING.reach + 0.6);
    const t = near.find((o) => o.d <= KING.reach && ahead(k, o)) ?? near.find((o) => o.d <= KING.reach); // auto-face the nearest
    if (t) {
      const d = dist(t.o.x - k.x, t.o.y - k.y);
      if (d > 0.01) { k.fx = (t.o.x - k.x) / d; k.fy = (t.o.y - k.y) / d; }
      swing(world, k, t);
    }
    if (bsum(k, 'breathe') > 0) { // the wyrm breathes fire with every swing
      const n = kingAtk(k) * 0.5 * powerOf(k);
      for (const u of foesNear(world, k, k.x, k.y, 2.5)) if (u !== t && ahead(k, u, 0.4)) { const r = damage(world, k, u, n, { noCrit: true }); if (!r.killed) afflict(world, k, u, { burn: 1 }); }
      k.breathN = (k.breathN ?? 0) + 1;
    }
  }
  if (!k.dg) bearsBite(world, k, dt);
}

/** A sword blow on t; a giant knocks back every third (every one in his mountain form), into a wall for more. */
function swing(world, k, t) {
  const n = kingAtk(k);
  const r = damage(world, k, t, n);
  if (t.kind === 'animal' && t.o.species === 'bear' && t.o.hp > 0) t.o.kingFoe = k.id; // it turns on him
  if (k.race !== 'giant' || r.killed) return;
  const G = TRAITS.giant;
  k.blowN = (k.blowN ?? 0) + 1;
  if (k.blowN % G.every && !(bsum(k, 'knockAll') > 0)) return;
  const walled = knock(world, k, t, G.knock * (t.o.mob && t.kind === 'mob' && k.dg && isBossMob(t.o) ? STATUS.boss : 1));
  stun(t, walled ? G.wallStun : G.stun);
  if (walled) damage(world, k, t, n * G.wallMult, { noCrit: true, trait: false });
  k.knockN = (k.knockN ?? 0) + 1;
}
const isBossMob = (o) => !!o.boss || o.mob === 'chief' || o.mob === 'knight' || o.mob === 'lord';

/** A buff with an aura (fire's blaze): it scorches what stands around him. */
function aura(world, k, s, dt) {
  k.auraT = (k.auraT ?? 0) - dt;
  if (k.auraT > 0) return;
  k.auraT += s.aura.every;
  const n = kingAtk(k) * s.aura.mult * powerOf(k);
  for (const t of foesNear(world, k, k.x, k.y, s.aura.r)) { const r = damage(world, k, t, n, { noCrit: true }); if (!r.killed) afflict(world, k, t, s.aura.st); }
}

/** The skill in `slot` goes off (checked again: mana and cooldown may have changed since the command). */
function useSkill(world, k, slot) {
  const s = skillsAt(k.level, k.race)[slot];
  if (!s || (k.cds[s.key] ?? 0) > 0 || k.mana < s.mana) return;
  k.mana -= s.mana;
  k.cds[s.key] = s.cd;
  k.quietT = 0;
  k.stillT = 0;
  k.chan = null;
  if (!cast(world, k, s)) { k.cds[s.key] = 1; k.mana += s.mana; return; } // nothing to aim at: most of it back
  k.castN++;
  k.castKey = s.key;
  k.castAt = k.aim ? { x: k.aim.x, y: k.aim.y } : null;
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
    skills: kitOf(k.race).map((s, i) => ({
      key: s.key, name: s.name, desc: s.desc, level: s.level, mana: s.mana, cd: s.cd, slot: i,
      aim: s.aim, range: s.range ?? s.dist ?? 0, r: s.r ?? 0,
      have: k.level >= s.level, left: r1(k.cds[s.key] ?? 0), ready: k.level >= s.level && !(k.cds[s.key] > 0) && k.mana >= s.mana,
    })),
    trait: { name: TRAITS[k.race].name, desc: TRAITS[k.race].desc },
    beats: ELEMENTS[(ELEMENTS.indexOf(k.race) + 1) % ELEMENTS.length],
    weak: ELEMENTS[(ELEMENTS.indexOf(k.race) + ELEMENTS.length - 1) % ELEMENTS.length],
    beatsName: RACES[ELEMENTS[(ELEMENTS.indexOf(k.race) + 1) % ELEMENTS.length]].th,
    weakName: RACES[ELEMENTS[(ELEMENTS.indexOf(k.race) + ELEMENTS.length - 1) % ELEMENTS.length]].th,
    buffs: Object.keys(k.buffs).filter((b) => k.buffs[b] > 0).map((b) => ({ key: b, left: r1(k.buffs[b]), name: b === 'fury' ? 'โทสะ' : kitOf(k.race).find((s) => s.key === b)?.name ?? b })),
    fury: k.buffs.fury > 0 ? k.fury : 0, hidden: !!k.hidden, chan: k.chan?.key ?? '',
    guard: k.guardT > 0, castN: k.castN ?? 0, castKey: k.castKey ?? '',
    daily: q && {
      kills: q.kills, walk: Math.floor(q.walk), swings: q.swings, goal: q.goal, done: q.done,
      hours: Math.max(0, Math.ceil(((q.until ?? q.day + DAILY.days) * 120 - world.time) / 5)), // 5 s of game time an hour
    },
    dungeon: k.dg ? dungeonInfo(world, k) : null,
    gate: k.dg || k.dead ? null : gateInfo(world, k),
  };
}
