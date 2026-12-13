// The king: each player's own character, steered in player mode (ARPG: walk, strike, two skills). One of seven
// races, which only shapes the king (looks, stats, skills); the town stays the same. Kings fight soldiers and kings
// of players at war, the rebels of their own colonies, and wild animals (meat for the town). A fallen king rises
// again at the hall. No Phaser; city.js binds the helpers it shares (see bindKing).
import { dist } from './iso.js';
import { atWar } from './naval.js';

export const RACES = {
  ice: { name: 'Ice', th: 'เผ่าน้ำแข็ง', hp: 120, atk: 9, armor: 3, speed: 2.4, rate: 0.9, regen: 1, skills: ['frostNova', 'iceLance'] },
  fire: { name: 'Fire', th: 'เผ่าไฟ', hp: 100, atk: 11, armor: 2, speed: 2.5, rate: 0.85, regen: 1, skills: ['fireball', 'flameRing'] },
  dragon: { name: 'Dragon', th: 'เผ่ามังกร', hp: 150, atk: 10, armor: 4, speed: 2.2, rate: 1.1, regen: 1.2, skills: ['breath', 'wingDash'] },
  shadow: { name: 'Shadow', th: 'เผ่าเงา', hp: 90, atk: 12, armor: 1, speed: 2.9, rate: 0.7, regen: 1, skills: ['shadowStep', 'smoke'] },
  necro: { name: 'Necro', th: 'เผ่าผู้ปลุกศพ', hp: 95, atk: 8, armor: 2, speed: 2.4, rate: 0.9, regen: 0.6, skills: ['drain', 'boneSpikes'] },
  demon: { name: 'Demon', th: 'เผ่าปีศาจ', hp: 130, atk: 11, armor: 3, speed: 2.4, rate: 1, regen: 1, skills: ['hellSlam', 'bloodRage'] },
  human: { name: 'Human', th: 'เผ่ามนุษย์', hp: 125, atk: 10, armor: 4, speed: 2.5, rate: 0.9, regen: 1, skills: ['shieldBash', 'rally'] },
};
export const RACE_KEYS = Object.keys(RACES);

/**
 * Skills. dmg is × the king's attack. Shapes: aoe (radius r around the king), line (len long, w wide, ahead), cone
 * (len long, within ARC of the facing), dash (run len ahead, hitting what is passed), blink (jump len ahead, strike
 * what is near the landing), drain (the nearest foe in r: damage, heal × heal), buff (self, t seconds), rally
 * (heal the king and own soldiers in r).
 */
export const SKILLS = {
  frostNova: { name: 'Frost Nova', th: 'ระเบิดน้ำแข็ง', kind: 'aoe', r: 3, dmg: 1.6, cd: 8, slow: 3 },
  iceLance: { name: 'Ice Lance', th: 'หอกน้ำแข็ง', kind: 'line', len: 6, w: 0.9, dmg: 2.2, cd: 5 },
  fireball: { name: 'Fireball', th: 'ลูกไฟ', kind: 'line', len: 7, w: 1.1, dmg: 2.5, cd: 4 },
  flameRing: { name: 'Flame Ring', th: 'วงเพลิง', kind: 'aoe', r: 2.5, dmg: 1.2, cd: 7, burn: 3 },
  breath: { name: 'Dragon Breath', th: 'ลมหายใจมังกร', kind: 'cone', len: 5, dmg: 2, cd: 6, burn: 2 },
  wingDash: { name: 'Wing Dash', th: 'พุ่งปีก', kind: 'dash', len: 5, dmg: 1.5, cd: 7 },
  shadowStep: { name: 'Shadow Step', th: 'ก้าวเงา', kind: 'blink', len: 5, r: 1.8, dmg: 2.6, cd: 6 },
  smoke: { name: 'Smoke Veil', th: 'ม่านควัน', kind: 'buff', buff: 'veil', t: 4, cd: 12 },
  drain: { name: 'Life Drain', th: 'ดูดชีวิต', kind: 'drain', r: 5, dmg: 2, heal: 1, cd: 5 },
  boneSpikes: { name: 'Bone Spikes', th: 'หนามกระดูก', kind: 'aoe', r: 3.5, dmg: 1.4, cd: 8, slow: 2 },
  hellSlam: { name: 'Hell Slam', th: 'ทุบนรก', kind: 'aoe', r: 2.5, dmg: 2.4, cd: 8 },
  bloodRage: { name: 'Blood Rage', th: 'คลั่งเลือด', kind: 'buff', buff: 'rage', t: 6, cd: 14, cost: 0.1 },
  shieldBash: { name: 'Shield Bash', th: 'กระแทกโล่', kind: 'cone', len: 2, dmg: 1.8, cd: 6, stun: 1.5 },
  rally: { name: 'Rally', th: 'ปลุกใจ', kind: 'rally', r: 6, heal: 0.3, cd: 15 },
};

export const KING = {
  reach: 1.5, // tiles a blow lands
  arc: 0.35, // cos of the half-angle a blow and a cone cover (about 70°)
  sight: 8, // fog sight
  respawn: 20, // seconds of game time dead
  regenAfter: 5, // seconds without a hit before HP comes back (RACES.regen per second, ×4 at home)
  level: { xp: 20, max: 30, hp: 0.1, atk: 0.08 }, // xp to the next level = xp × level²; each level +10% hp, +8% attack
  xp: { soldier: 10, king: 60, bear: 15, animal: 3 },
  vsSoldier: 1, // a soldier's blow on a king: COMBAT.hit × hit power × this, less armour
  veil: 0.75, // chance a blow misses a veiled king
  rage: { rate: 0.5, dmg: 1.3 },
  slow: 0.5, // speed of a slowed soldier
  burn: 0.15, // × attack per second while burning
};

let K = null;
export function bindKing(api) {
  K = api;
}

const playerOf = (c) => c?.player ?? 0;
const byId = (list, id) => list.find((o) => o.id === id);
const cityOf = (world, id) => world.cities.find((c) => c.id === id);
export const kingOf = (world, player) => (world.kings ?? []).find((k) => k.player === player) ?? null;

/** Max HP and attack at the king's level. */
export const kingHp = (k) => Math.round(RACES[k.race].hp * (1 + KING.level.hp * (k.level - 1)));
export const kingAtk = (k) => RACES[k.race].atk * (1 + KING.level.atk * (k.level - 1)) * (k.buffs.rage > 0 ? KING.rage.dmg : 1);
export const xpToNext = (level) => KING.level.xp * level * level;

/** A new king for a player's town, standing by the hall. */
export function crownKing(world, city, name, race) {
  world.kings ??= [];
  if (!RACES[race]) race = 'human';
  const p = K.nearestWalkable(world, city.hall.x, city.hall.y + 1);
  const k = {
    id: world.nextId++, player: playerOf(city), cityId: city.id, name, race,
    x: p.x + 0.5, y: p.y + 0.5, fx: 0, fy: 1, level: 1, xp: 0, hp: 0,
    input: { mx: 0, my: 0, atk: false }, cd: [0, 0], atkT: 0, swingT: 0, hurtT: 0, quietT: 0,
    buffs: {}, dead: false, respawnT: 0, kills: 0, moving: false,
  };
  k.hp = kingHp(k);
  world.kings.push(k);
  return k;
}

// ---------------------------------------------------------------- who is a foe

/** Is soldier v (of town cv) at odds with king k? Rebels fight their own lord; others, kings of players at war. */
export function soldierVsKing(world, v, cv, k) {
  if (k.dead) return false;
  if (v.rebel) return playerOf(cv) === k.player;
  return atWar(world, playerOf(cv), k.player);
}

/** Everything king k may strike within r tiles of (x, y): [{ kind, o, d }] nearest first. */
function foesNear(world, k, x, y, r) {
  const out = [];
  for (const v of world.villagers) {
    if (!v.soldier || v.aboard || v.boarding) continue;
    const d = dist(v.x - x, v.y - y);
    if (d > r) continue;
    if (soldierVsKing(world, v, cityOf(world, v.cityId), k)) out.push({ kind: 'soldier', o: v, d });
  }
  for (const o of world.kings) {
    if (o === k || o.dead || !atWar(world, k.player, o.player)) continue;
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

/** Deal n damage from king k to one target; kills give XP (and meat for animals). */
function hit(world, k, t, n, fx = {}) {
  const o = t.o;
  if (t.kind === 'king') return hurtKing(world, o, n * 10 / (10 + RACES[o.race].armor), k);
  o.hp -= n;
  o.hurtT = 1;
  if (fx.slow) o.slowT = Math.max(o.slowT ?? 0, fx.slow);
  if (fx.stun) o.stunT = Math.max(o.stunT ?? 0, fx.stun);
  if (fx.burn) o.burnT = Math.max(o.burnT ?? 0, fx.burn), (o.burnBy = k.id);
  if (o.hp > 0) return;
  kill(world, k, t);
}

function kill(world, k, t) {
  const o = t.o;
  const home = cityOf(world, k.cityId);
  if (t.kind === 'animal') {
    const i = world.animals.indexOf(o);
    if (i < 0) return;
    world.animals.splice(i, 1);
    for (const v of world.villagers) if (v.animal === o.id) K.stopJob(world, v);
    const bear = o.species === 'bear';
    if (home) K.gain(home, 'food', K.SPECIES[o.species].meat);
    gainXp(world, k, bear ? KING.xp.bear : KING.xp.animal);
    if (bear && home) K.logEvent(world, home, 'bear', `ราชา ${k.name} ล้มหมีได้ ได้เนื้อ ${K.SPECIES.bear.meat}`, Math.floor(o.x), Math.floor(o.y));
    return;
  }
  const them = cityOf(world, o.cityId);
  if (!them || !world.villagers.includes(o)) return;
  k.kills++;
  gainXp(world, k, KING.xp.soldier);
  if (!o.rebel) K.countLoss?.(world, home, them);
  K.killVillager(world, them, o, o.rebel ? `${o.name} กบฏของ${them.name} ถูกราชา ${k.name} ปราบ` : `${o.name} ทหารของ${them.name} ถูกราชา ${k.name} สังหาร`);
}

/** King k takes n damage (by: a king, a soldier or a bear). */
export function hurtKing(world, k, n, by) {
  if (k.dead || n <= 0) return;
  if (k.buffs.veil > 0 && world.rng.next() < KING.veil) return;
  k.hp -= n;
  k.hurtT = 1;
  k.quietT = 0;
  if (k.hp > 0) return;
  k.hp = 0;
  k.dead = true;
  k.respawnT = KING.respawn;
  k.input = { mx: 0, my: 0, atk: false };
  k.buffs = {};
  const home = cityOf(world, k.cityId);
  const killer = by && by.race ? by : null;
  if (killer) {
    killer.kills++;
    gainXp(world, killer, KING.xp.king);
    const theirs = cityOf(world, killer.cityId);
    if (theirs) K.logEvent(world, theirs, 'war', `ราชา ${killer.name} สังหารราชา ${k.name}!`, Math.floor(k.x), Math.floor(k.y));
  }
  if (home) K.logEvent(world, home, 'death', `ราชา ${k.name} ล้มลง จะฟื้นที่ศาลากลางใน ${KING.respawn} วินาที`, Math.floor(k.x), Math.floor(k.y));
}

function gainXp(world, k, n) {
  k.xp += n;
  while (k.level < KING.level.max && k.xp >= xpToNext(k.level)) {
    k.xp -= xpToNext(k.level);
    k.level++;
    k.hp = kingHp(k);
    const home = cityOf(world, k.cityId);
    if (home) K.logEvent(world, home, 'levelup', `ราชา ${k.name} ขึ้นเลเวล ${k.level}`, Math.floor(k.x), Math.floor(k.y));
  }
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

/** Cast skill slot i (0 or 1) facing (ax, ay). Returns '' or why not. */
export function castSkill(world, k, i, ax = k.fx, ay = k.fy) {
  if (k.dead) return 'ราชายังไม่ฟื้น';
  const key = RACES[k.race].skills[i];
  const S = SKILLS[key];
  if (!S) return 'ไม่มีสกิลนี้';
  if (k.cd[i] > 0) return `${S.th} ยังไม่พร้อม (${Math.ceil(k.cd[i])} วิ)`;
  const n = dist(ax, ay);
  if (n > 0) { k.fx = ax / n; k.fy = ay / n; }
  k.cd[i] = S.cd;
  k.swingT = 0.4;
  const atk = kingAtk(k);
  const fx = { slow: S.slow, stun: S.stun, burn: S.burn };
  let tx = k.x, ty = k.y;
  if (S.kind === 'aoe') {
    for (const t of foesNear(world, k, k.x, k.y, S.r)) hit(world, k, t, atk * S.dmg, fx);
  } else if (S.kind === 'line') {
    for (const t of foesNear(world, k, k.x, k.y, S.len)) {
      const dx = t.o.x - k.x, dy = t.o.y - k.y;
      const along = dx * k.fx + dy * k.fy, across = Math.abs(dx * k.fy - dy * k.fx);
      if (along >= -0.3 && along <= S.len && across <= S.w) hit(world, k, t, atk * S.dmg, fx);
    }
    tx = k.x + k.fx * S.len;
    ty = k.y + k.fy * S.len;
  } else if (S.kind === 'cone') {
    for (const t of foesNear(world, k, k.x, k.y, S.len)) if (ahead(k, t, 0.5)) hit(world, k, t, atk * S.dmg, fx);
  } else if (S.kind === 'dash' || S.kind === 'blink') {
    const from = { x: k.x, y: k.y };
    const to = travel(world, k, k.fx * S.len, k.fy * S.len);
    if (S.kind === 'dash') {
      const len = dist(to.x - from.x, to.y - from.y);
      for (const t of foesNear(world, k, (from.x + to.x) / 2, (from.y + to.y) / 2, len / 2 + 1)) hit(world, k, t, atk * S.dmg, fx);
    } else {
      const t = foesNear(world, k, to.x, to.y, S.r)[0];
      if (t) hit(world, k, t, atk * S.dmg, fx);
    }
    tx = to.x;
    ty = to.y;
  } else if (S.kind === 'drain') {
    const t = foesNear(world, k, k.x, k.y, S.r)[0];
    if (t) {
      const before = t.o.hp;
      hit(world, k, t, atk * S.dmg, fx);
      k.hp = Math.min(kingHp(k), k.hp + Math.max(0, before - Math.max(0, t.o.hp)) * S.heal);
      tx = t.o.x;
      ty = t.o.y;
    }
  } else if (S.kind === 'buff') {
    if (S.cost) k.hp = Math.max(1, k.hp - kingHp(k) * S.cost);
    k.buffs[S.buff] = S.t;
  } else if (S.kind === 'rally') {
    k.hp = Math.min(kingHp(k), k.hp + kingHp(k) * S.heal);
    for (const v of world.villagers) {
      if (!v.soldier || v.rebel || playerOf(cityOf(world, v.cityId)) !== k.player) continue;
      if (dist(v.x - k.x, v.y - k.y) <= S.r) v.hp = v.maxHp;
    }
  }
  world.events.push({ type: 'skill', skill: key, race: k.race, kingId: k.id, player: k.player, x: k.x, y: k.y, tx, ty, fx: k.fx, fy: k.fy, cityId: k.cityId });
  return '';
}

// ---------------------------------------------------------------- every tick

/** Move by (dx, dy) tiles, sliding along walls; returns where the king ended up. */
function travel(world, k, dx, dy) {
  const steps = Math.max(1, Math.ceil(dist(dx, dy) / 0.25));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (K.isWalkable(world, Math.floor(k.x + sx), Math.floor(k.y + sy))) { k.x += sx; k.y += sy; }
    else if (K.isWalkable(world, Math.floor(k.x + sx), Math.floor(k.y))) k.x += sx;
    else if (K.isWalkable(world, Math.floor(k.x), Math.floor(k.y + sy))) k.y += sy;
    else break;
  }
  return { x: k.x, y: k.y };
}

export function stepKings(world, dt) {
  for (const k of world.kings ?? []) stepKing(world, k, dt);
  // soldiers and animals the kings slowed, stunned or set burning
  for (const v of world.villagers) tickStatus(world, v, dt);
  for (const a of world.animals) tickStatus(world, a, dt);
}

function tickStatus(world, o, dt) {
  if (o.slowT > 0) o.slowT -= dt;
  if (o.stunT > 0) o.stunT -= dt;
  if (!(o.burnT > 0)) return;
  o.burnT -= dt;
  const k = byId(world.kings, o.burnBy);
  if (!k) return;
  o.hp -= kingAtk(k) * KING.burn * dt;
  if (o.hp <= 0) kill(world, k, { kind: o.species ? 'animal' : 'soldier', o });
}

function stepKing(world, k, dt) {
  const home = cityOf(world, k.cityId);
  if (k.dead) {
    k.respawnT -= dt;
    if (k.respawnT > 0 || !home) return;
    const p = K.nearestWalkable(world, home.hall.x, home.hall.y + 1);
    Object.assign(k, { dead: false, x: p.x + 0.5, y: p.y + 0.5, hp: kingHp(k), cd: [0, 0], buffs: {} });
    K.logEvent(world, home, 'leader', `ราชา ${k.name} ฟื้นขึ้นที่ศาลากลาง`, home.hall.x, home.hall.y);
    return;
  }
  for (const b of Object.keys(k.buffs)) if ((k.buffs[b] -= dt) <= 0) delete k.buffs[b];
  for (let i = 0; i < 2; i++) if (k.cd[i] > 0) k.cd[i] = Math.max(0, k.cd[i] - dt);
  if (k.swingT > 0) k.swingT -= dt;
  if (k.hurtT > 0) k.hurtT -= dt;
  k.quietT += dt;
  const max = kingHp(k);
  if (k.quietT >= KING.regenAfter && k.hp < max) {
    const atHome = home && Math.max(Math.abs(k.x - home.hall.x), Math.abs(k.y - home.hall.y)) <= K.radius(home);
    k.hp = Math.min(max, k.hp + RACES[k.race].regen * (atHome ? 4 : 1) * dt);
  }
  const { mx, my, atk } = k.input;
  const ride = world.map.river?.[Math.floor(k.y) * world.map.w + Math.floor(k.x)] ? K.WADE_SPEED : 1;
  k.moving = !!(mx || my);
  if (k.moving) travel(world, k, mx * RACES[k.race].speed * ride * dt, my * RACES[k.race].speed * ride * dt);
  k.atkT -= dt;
  if (atk && k.atkT <= 0) {
    k.atkT = RACES[k.race].rate * (k.buffs.rage > 0 ? KING.rage.rate : 1);
    k.swingT = 0.3;
    const near = foesNear(world, k, k.x, k.y, KING.reach + 0.6);
    const t = near.find((o) => o.d <= KING.reach && ahead(k, o)) ?? near.find((o) => o.d <= KING.reach); // auto-face the nearest
    if (t) {
      const d = dist(t.o.x - k.x, t.o.y - k.y);
      if (d > 0.01) { k.fx = (t.o.x - k.x) / d; k.fy = (t.o.y - k.y) / d; }
      hit(world, k, t, kingAtk(k));
      if (t.kind === 'animal' && t.o.species === 'bear' && t.o.hp > 0) t.o.kingFoe = k.id; // it turns on him
    }
  }
  bearsBite(world, k, dt);
}

/** A bear the king struck fights back while he stays close. */
function bearsBite(world, k, dt) {
  for (const a of world.animals) {
    if (a.kingFoe !== k.id) continue;
    if (dist(a.x - k.x, a.y - k.y) > 2.5) { a.kingFoe = 0; continue; }
    a.biteT = (a.biteT ?? 0) - dt;
    if (a.biteT > 0 || a.stunT > 0) continue;
    a.biteT = K.ANIMAL.bear.every;
    hurtKing(world, k, K.ANIMAL.bear.hit * 2 * 10 / (10 + RACES[k.race].armor), a);
  }
}

/** For the HUD: the player's king. */
export function kingStats(world, player) {
  const k = kingOf(world, player);
  if (!k) return null;
  const R = RACES[k.race];
  return {
    id: k.id, name: k.name, race: k.race, raceName: R.th, level: k.level, xp: Math.floor(k.xp), next: xpToNext(k.level),
    hp: Math.ceil(k.hp), maxHp: kingHp(k), atk: Math.round(kingAtk(k) * 10) / 10, armor: R.armor, kills: k.kills,
    dead: k.dead, respawn: Math.ceil(k.respawnT), buffs: { ...k.buffs },
    skills: R.skills.map((s, i) => ({ key: s, name: SKILLS[s].th, cd: Math.ceil(k.cd[i] * 10) / 10, max: SKILLS[s].cd })),
  };
}
