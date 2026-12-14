// What the race skills do (races.js holds the numbers): casting toward an aim point, projectiles (world.kshots),
// ground zones (world.kzones), allies (world.allies: a necromancer's skeletons, a shadow's clones), corpses
// (world.corpses) and statuses on any foe (o.st: chill, freeze, burn, slow, blind, curse; stun is o.stunT on monsters
// and animals, st.stunT on kings). Damage goes through king.js `damage`, so kills, XP and the daily quest count.
// No Phaser; deterministic (world.rng; exact math only: dist, no sin/cos).
import { dist } from './iso.js';
import { TRAITS, STATUS, slowMul } from './races.js';
import { powerOf, bsum } from './hunter.js';
import { MOBS } from './monsters.js';
import { foesNear, damage, kingAtk, kingHp, travel, walkOn, ahead } from './king.js';

const kingById = (world, id) => (world.kings ?? []).find((k) => k.id === id) ?? null;
const isBoss = (o) => !!(o.mob && MOBS[o.mob]?.boss);
const stOf = (o) => (o.st ??= {});
const alive = (t) => (t.kind === 'king' ? !t.o.dead : t.o.hp > 0);
const dgOf = (t, k) => (t.kind === 'mob' ? k.dg : t.kind === 'king' ? t.o.dg ?? 0 : 0);

// ---------------------------------------------------------------- statuses

/** Statuses spec (races.js `st`) on target t from king k; a boss takes half. Soldiers take only the damage. */
export function afflict(world, k, t, spec) {
  if (!spec || t.kind === 'soldier' || !alive(t)) return;
  const o = t.o, s = stOf(o);
  const b = isBoss(o) ? STATUS.boss : 1;
  const steady = t.kind === 'king' && bsum(o, 'steady') > 0;
  if (spec.chill && !steady) chill(world, k, t, spec.chill);
  if (spec.burn) {
    s.burnT = TRAITS.fire.time;
    s.burnDps = kingAtk(k) * TRAITS.fire.dps * (1 + bsum(k, 'burn'));
    s.burnBy = k.id;
  }
  if (spec.stun && !steady) stun(t, spec.stun * b);
  if (spec.slow && !steady) { s.slowT = 1.1; s.slowAmt = spec.slow; }
  if (spec.blind) s.blindT = 0.6;
  if (spec.curse) { s.curseT = spec.curse * b; s.curseBy = k.id; }
  if (spec.knock && !steady) knock(world, k, t, spec.knock * b);
}

/** Chill n stacks; at the most the foe freezes (a stun) and the stacks clear. */
export function chill(world, k, t, n) {
  const T = TRAITS.ice, s = stOf(t.o);
  s.chill = Math.min(T.max, (s.chillT > 0 ? s.chill ?? 0 : 0) + n);
  s.chillT = T.time;
  if (s.chill < T.max) return;
  const f = T.freeze * (isBoss(t.o) ? STATUS.boss : 1);
  s.frozenT = f;
  s.chill = 0;
  s.chillT = 0;
  stun(t, f);
}

export function stun(t, sec) {
  if (t.kind === 'soldier') return;
  if (t.kind === 'king') { const s = stOf(t.o); s.stunT = Math.max(s.stunT ?? 0, sec); return; }
  t.o.stunT = Math.max(t.o.stunT ?? 0, sec);
  if (t.o.state === 'windup' || t.o.state === 'slam') t.o.state = 'chase';
}

/** Push t away from (fromX, fromY) (the king by default) up to d tiles; true when a wall stopped it short. */
export function knock(world, k, t, d, fromX = k.x, fromY = k.y, toward = false) {
  if (t.kind === 'soldier') return false;
  const o = t.o;
  let ux = o.x - fromX, uy = o.y - fromY;
  const n = dist(ux, uy);
  if (n < 0.01) { ux = k.fx; uy = k.fy; } else { ux /= n; uy /= n; }
  if (toward) { ux = -ux; uy = -uy; d = Math.min(d, Math.max(0, n - 0.8)); }
  const dg = dgOf(t, k);
  const steps = Math.ceil(d / 0.25);
  for (let i = 0; i < steps; i++) {
    const step = Math.min(0.25, d - i * 0.25);
    const nx = o.x + ux * step, ny = o.y + uy * step;
    if (!walkOn(world, dg, Math.floor(nx), Math.floor(ny))) return true;
    o.x = nx;
    o.y = ny;
  }
  if (o.path) o.path = [];
  return false;
}

/** Statuses tick on every king, the monsters of busy dungeons and the animals that carry one. */
export function stepStatuses(world, dt) {
  for (const k of world.kings ?? []) if (k.st) tick(world, { kind: 'king', o: k }, k.dg ?? 0, dt);
  for (const id in world.dungeons ?? {}) {
    const dg = world.dungeons[id];
    if (!(world.kings ?? []).some((k) => k.dg === dg.id)) continue;
    for (const m of [...dg.mobs]) if (m.st) tick(world, { kind: 'mob', o: m }, dg.id, dt);
  }
  for (const a of [...world.animals]) if (a.st) tick(world, { kind: 'animal', o: a }, 0, dt);
}

function tick(world, t, dg, dt) {
  const s = t.o.st;
  for (const f of ['chillT', 'frozenT', 'slowT', 'blindT', 'curseT', 'stunT']) if (s[f] > 0) s[f] = Math.max(0, s[f] - dt);
  if (s.chillT <= 0) s.chill = 0;
  if (!(s.burnT > 0)) return;
  s.burnT -= dt;
  s.burnTick = (s.burnTick ?? 0) - dt;
  if (s.burnTick > 0) return;
  s.burnTick += 0.5;
  const by = kingById(world, s.burnBy);
  if (!by || by.dead || (by.dg ?? 0) !== dg || by === t.o) { s.burnT = 0; return; }
  damage(world, by, t, s.burnDps * 0.5, { dot: true });
}

// ---------------------------------------------------------------- casting

/** Where a skill goes: the aim the player gave (kept within range), else the nearest foe ahead, else straight on. */
function aimOf(world, k, s) {
  const range = s.range ?? s.dist ?? 0;
  if (!range) return { x: k.x, y: k.y };
  let x, y;
  if (k.aim) { x = k.aim.x; y = k.aim.y; } else {
    const near = foesNear(world, k, k.x, k.y, range);
    const t = near.find((o) => ahead(k, o)) ?? near[0];
    if (t) { x = t.o.x; y = t.o.y; } else { x = k.x + k.fx * range; y = k.y + k.fy * range; }
  }
  let dx = x - k.x, dy = y - k.y;
  const d = dist(dx, dy);
  if (d > range) { dx = (dx / d) * range; dy = (dy / d) * range; }
  if (d > 0.01) { const n = dist(dx, dy); k.fx = dx / n; k.fy = dy / n; }
  return { x: k.x + dx, y: k.y + dy };
}

/** Skill s goes off for king k (mana and cooldown already taken). Returns false to refund it (nothing to hit). */
export function cast(world, k, s) {
  const n = kingAtk(k) * (s.mult ?? 1) * powerOf(k);
  const at = aimOf(world, k, s);
  switch (s.kind) {
    case 'dash': {
      const x0 = k.x, y0 = k.y;
      travel(world, k, k.fx * s.dist, k.fy * s.dist);
      k.guardT = s.guard;
      if (s.trail) {
        const len = dist(k.x - x0, k.y - y0), steps = Math.max(1, Math.round(len));
        for (let i = 0; i <= steps; i++) zone(world, k, s, { x: x0 + ((k.x - x0) * i) / steps, y: y0 + ((k.y - y0) * i) / steps }, s.trail);
      }
      return true;
    }
    case 'bolt': {
      const count = s.count ?? 1;
      for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) / 2) * (s.spread ?? 0);
        let vx = k.fx - k.fy * off, vy = k.fy + k.fx * off;
        const m = dist(vx, vy);
        vx /= m; vy /= m;
        world.kshots ??= [];
        world.kshots.push({ id: world.nextId++, by: k.id, dg: k.dg ?? 0, key: s.key, x: k.x + vx * 0.4, y: k.y + vy * 0.4, vx: vx * s.speed, vy: vy * s.speed, life: s.range / s.speed, n, hit: [] });
      }
      return true;
    }
    case 'nova':
      for (const t of foesNear(world, k, k.x, k.y, s.r)) hitWith(world, k, t, n, s.st);
      return true;
    case 'cone':
      for (const t of foesNear(world, k, k.x, k.y, s.r)) if (ahead(k, t, 0.2)) hitWith(world, k, t, n, s.st);
      return true;
    case 'zone':
      zone(world, k, s, s.aim === 'self' ? { x: k.x, y: k.y } : at, s);
      return true;
    case 'buff':
      if (s.hp) k.hp = Math.max(1, k.hp - kingHp(k) * s.hp);
      k.buffs[s.key] = s.time;
      k.bfx[s.key] = s.fx;
      return true;
    case 'leap': {
      let x = at.x, y = at.y;
      for (let i = 0; i < 10 && !walkOn(world, k.dg ?? 0, Math.floor(x), Math.floor(y)); i++) { x -= (x - k.x) * 0.2; y -= (y - k.y) * 0.2; }
      if (walkOn(world, k.dg ?? 0, Math.floor(x), Math.floor(y))) { k.x = x; k.y = y; }
      k.guardT = 0.25;
      for (const t of foesNear(world, k, k.x, k.y, s.r)) hitWith(world, k, t, n, s.st);
      return true;
    }
    case 'step': {
      const t = foesNear(world, k, at.x, at.y, 2.5)[0] ?? foesNear(world, k, k.x, k.y, s.range)[0];
      if (!t) return false;
      const d = dist(t.o.x - k.x, t.o.y - k.y) || 1;
      const ux = (t.o.x - k.x) / d, uy = (t.o.y - k.y) / d;
      const bx = t.o.x + ux * 0.8, by = t.o.y + uy * 0.8; // behind it
      if (walkOn(world, k.dg ?? 0, Math.floor(bx), Math.floor(by))) { k.x = bx; k.y = by; } else { k.x = t.o.x - ux * 0.8; k.y = t.o.y - uy * 0.8; }
      k.fx = -ux; k.fy = -uy;
      const r = damage(world, k, t, n, { crit: true });
      if (r.killed && s.reset) k.cds[s.key] = 0.5;
      return true;
    }
    case 'pull': {
      let best = null, bp = 1e9;
      for (const t of foesNear(world, k, k.x, k.y, s.range)) {
        const dx = t.o.x - k.x, dy = t.o.y - k.y;
        const p = dx * k.fx + dy * k.fy, side = Math.abs(dx * k.fy - dy * k.fx);
        if (p > 0 && side <= 0.8 && p < bp) { bp = p; best = t; }
      }
      if (!best) return false;
      knock(world, k, best, s.range, k.x, k.y, true);
      hitWith(world, k, best, n, s.st);
      k.pullN = (k.pullN ?? 0) + 1;
      k.pullTo = { x: best.o.x, y: best.o.y };
      return true;
    }
    case 'combo': {
      travel(world, k, k.fx * s.dist, k.fy * s.dist);
      for (let i = 0; i < s.hits; i++) for (const t of foesNear(world, k, k.x, k.y, s.r)) if (ahead(k, t, 0.1) && alive(t)) damage(world, k, t, n);
      return true;
    }
    case 'channel': {
      let target = 0;
      if (!s.cone) {
        const t = foesNear(world, k, at.x, at.y, 2.5)[0] ?? foesNear(world, k, k.x, k.y, s.range)[0];
        if (!t) return false;
        target = t.o.id;
      }
      k.chan = { key: s.key, t: s.time, every: s.every, tick: 0, target };
      return true;
    }
    case 'summon':
      return summon(world, k, s, at);
  }
  return false;
}

/** One hit of a skill: damage, then its statuses if the foe still stands. */
function hitWith(world, k, t, n, st) {
  if (!alive(t)) return null;
  const r = damage(world, k, t, n);
  if (!r.killed) afflict(world, k, t, st);
  return r;
}

// ---------------------------------------------------------------- channels (king.js steps them)

/** A channel's tick: a cone of breath ahead, or a beam that drains one foe. Returns false when it breaks. */
export function channelTick(world, k, s) {
  const n = kingAtk(k) * s.mult * powerOf(k);
  if (s.cone) {
    for (const t of foesNear(world, k, k.x, k.y, s.range)) if (ahead(k, t, 0.5)) hitWith(world, k, t, n, s.st);
    return true;
  }
  const t = foesNear(world, k, k.x, k.y, s.range + 0.5).find((o) => o.o.id === k.chan.target);
  if (!t) return false;
  const d = dist(t.o.x - k.x, t.o.y - k.y);
  if (d > 0.01) { k.fx = (t.o.x - k.x) / d; k.fy = (t.o.y - k.y) / d; }
  const r = hitWith(world, k, t, n, s.st);
  if (r && s.heal) k.hp = Math.min(kingHp(k), k.hp + r.dealt * s.heal);
  return true;
}

// ---------------------------------------------------------------- projectiles

export function stepShots(world, dt) {
  if (!world.kshots?.length) return;
  for (const p of [...world.kshots]) {
    const k = kingById(world, p.by);
    if (!k || k.dead || (k.dg ?? 0) !== p.dg) { drop(world, p); continue; }
    const s = skillFor(k, p.key);
    if (s?.homing) home(world, k, p, s);
    p.life -= dt;
    const sub = Math.max(1, Math.ceil((dist(p.vx, p.vy) * dt) / 0.35));
    let gone = false;
    for (let i = 0; i < sub && !gone; i++) {
      p.x += (p.vx * dt) / sub;
      p.y += (p.vy * dt) / sub;
      if (p.dg && !walkOn(world, p.dg, Math.floor(p.x), Math.floor(p.y))) { gone = true; if (s?.boom) boom(world, k, s, p); break; }
      for (const t of foesNear(world, k, p.x, p.y, 0.6)) {
        if (p.hit.includes(t.o.id)) continue;
        if (s?.boom) { boom(world, k, s, p); gone = true; break; }
        hitWith(world, k, t, p.n, s?.st);
        p.hit.push(t.o.id);
        if (!s?.pierce) { gone = true; break; }
      }
    }
    if (!gone && p.life <= 0) { gone = true; if (s?.boom) boom(world, k, s, p); }
    if (gone) drop(world, p);
  }
}

function drop(world, p) {
  const i = world.kshots.indexOf(p);
  if (i >= 0) world.kshots.splice(i, 1);
}

function boom(world, k, s, p) {
  world.booms ??= [];
  if (world.booms.length > 40) world.booms.shift();
  world.booms.push({ x: p.x, y: p.y, dg: p.dg, key: s.key, r: s.boom });
  for (const t of foesNear(world, k, p.x, p.y, s.boom)) hitWith(world, k, t, p.n, s.st);
}

function home(world, k, p, s) {
  const t = foesNear(world, k, p.x, p.y, 4).find((o) => !p.hit.includes(o.o.id));
  if (!t) return;
  const d = dist(t.o.x - p.x, t.o.y - p.y) || 1;
  let vx = p.vx / s.speed + ((t.o.x - p.x) / d) * 0.35, vy = p.vy / s.speed + ((t.o.y - p.y) / d) * 0.35;
  const m = dist(vx, vy) || 1;
  p.vx = (vx / m) * s.speed;
  p.vy = (vy / m) * s.speed;
}

const skillFor = (k, key) => k.kit?.find((s) => s.key === key) ?? null;

// ---------------------------------------------------------------- zones

function zone(world, k, s, at, spec) {
  world.kzones ??= [];
  const z = {
    id: world.nextId++, by: k.id, dg: k.dg ?? 0, key: s.key, x: at.x, y: at.y, r: spec.r, t: spec.time ?? 0,
    every: spec.every ?? 1, tick: 0, delay: spec.delay ?? 0, follow: s.aim === 'self' && s.kind === 'zone',
    trail: spec !== s, life: (spec.delay ?? 0) + (spec.time ?? 0),
  };
  if (!z.delay && s.burst) burst(world, k, s, z);
  if (z.delay || z.t > 0) world.kzones.push(z);
  return z;
}

function burst(world, k, s, z) {
  const n = kingAtk(k) * s.burst * powerOf(k);
  world.booms ??= [];
  world.booms.push({ x: z.x, y: z.y, dg: z.dg, key: s.key, r: z.r });
  for (const t of foesNear(world, k, z.x, z.y, z.r)) hitWith(world, k, t, n, s.st);
}

export function stepZones(world, dt) {
  if (!world.kzones?.length) return;
  for (const z of [...world.kzones]) {
    const k = kingById(world, z.by);
    const s = k && skillFor(k, z.key);
    if (!k || k.dead || (k.dg ?? 0) !== z.dg || !s) { world.kzones.splice(world.kzones.indexOf(z), 1); continue; }
    if (z.follow) { z.x = k.x; z.y = k.y; }
    if (z.delay > 0) {
      z.delay -= dt;
      if (z.delay <= 0 && s.burst) burst(world, k, s, z);
      continue;
    }
    z.t -= dt;
    if (z.t <= 0) { world.kzones.splice(world.kzones.indexOf(z), 1); continue; }
    z.tick -= dt;
    if (z.tick > 0) continue;
    z.tick += z.every;
    const spec = z.trail ? s.trail : s;
    const n = kingAtk(k) * (spec.mult ?? 0) * powerOf(k);
    for (const t of foesNear(world, k, z.x, z.y, z.r)) {
      if (n > 0) { const r = damage(world, k, t, n, { noCrit: true }); if (r.killed) continue; }
      afflict(world, k, t, spec.st);
      if (s.pull) knock(world, k, t, s.pull * z.every, z.x, z.y, true);
    }
  }
}

/** Is king k inside a zone of his that hides him, or one that hastes him? */
export const inZone = (world, k, what) => (world.kzones ?? []).some((z) => z.by === k.id && z.delay <= 0 && skillFor(k, z.key)?.[what] && dist(z.x - k.x, z.y - k.y) <= z.r);
export const zoneHaste = (world, k) => {
  let h = 0;
  for (const z of world.kzones ?? []) {
    if (z.by !== k.id || z.delay > 0) continue;
    const s = skillFor(k, z.key);
    if (s?.haste && dist(z.x - k.x, z.y - k.y) <= z.r) h = Math.max(h, s.haste);
  }
  return h;
};

// ---------------------------------------------------------------- corpses and allies

/** A foe fell at (x, y): a corpse lies there a while (long for a necromancer's kills). */
export function corpse(world, k, o, dg) {
  world.corpses ??= [];
  if (world.corpses.length >= 60) world.corpses.shift();
  world.corpses.push({ id: world.nextId++, x: o.x, y: o.y, dg, t: k.race === 'necro' ? TRAITS.necro.corpse : 6, mob: o.mob ?? '' });
}

export function stepCorpses(world, dt) {
  if (!world.corpses?.length) return;
  for (const c of world.corpses) c.t -= dt;
  world.corpses = world.corpses.filter((c) => c.t > 0);
}

export const allyCap = (k) => 3 + Math.floor(k.level / 10);

function summon(world, k, s, at) {
  world.allies ??= [];
  const mine = () => world.allies.filter((a) => a.by === k.id && a.kind === s.ally && !a.bound).length;
  if (s.ally === 'clone') {
    world.allies = world.allies.filter((a) => !(a.by === k.id && a.kind === 'clone'));
    for (let i = 0; i < s.count; i++) {
      const ox = i ? -k.fy : k.fy, oy = i ? k.fx : -k.fx;
      const x = walkOn(world, k.dg ?? 0, Math.floor(k.x + ox), Math.floor(k.y + oy)) ? k.x + ox : k.x;
      const y = x === k.x ? k.y : k.y + oy;
      addAlly(world, k, 'clone', x, y, s.life, s.atk);
    }
    return true;
  }
  const dg = k.dg ?? 0;
  const here = (world.corpses ?? []).filter((c) => c.dg === dg && dist(c.x - at.x, c.y - at.y) <= s.r).sort((a, b) => a.id - b.id);
  let made = 0;
  for (const c of here) {
    if (mine() >= allyCap(k)) break;
    addAlly(world, k, 'skeleton', c.x, c.y, s.life, s.atk);
    world.corpses.splice(world.corpses.indexOf(c), 1);
    made++;
  }
  return made > 0;
}

/** A cursed foe of a necromancer fell: it rises at once as his (from its corpse), if he has room. */
export function riseNow(world, k) {
  const c = world.corpses?.[world.corpses.length - 1];
  if (!c || world.allies?.filter((a) => a.by === k.id && a.kind === 'skeleton' && !a.bound).length >= allyCap(k)) return;
  addAlly(world, k, 'skeleton', c.x, c.y, 30, 0.75);
  world.corpses.pop();
}

function addAlly(world, k, kind, x, y, life, atk) {
  world.allies ??= [];
  return world.allies.push({ id: world.nextId++, by: k.id, kind, dg: k.dg ?? 0, x, y, life, atk, atkT: 0.4, swingT: 0, fx: k.fx, fy: k.fy, moving: false });
}

export const ALLY = { speed: { skeleton: 2.3, clone: 3 }, reach: 1.2, every: 1.1, sight: 7, follow: 2.5 };

/** A necromancer's bound skeleton: always one beside him; `back` s after he rises (or it is gone) a new one stands up. */
function boundSkeletons(world, dt) {
  const B = TRAITS.necro.bound;
  for (const k of world.kings ?? []) {
    if (k.race !== 'necro' || k.dead) continue;
    const a = world.allies?.find((o) => o.by === k.id && o.bound);
    if (a) {
      if (a.dg !== (k.dg ?? 0)) { a.dg = k.dg ?? 0; a.x = k.x; a.y = k.y; } // through the gate with him
      continue;
    }
    k.boundT = (k.boundT ?? 0) - dt; // the first one stands up at once
    if (k.boundT > 0) continue;
    k.boundT = B.back;
    addAlly(world, k, 'skeleton', k.x, k.y, 1e9, B.atk); // bound: its life never runs down
    world.allies[world.allies.length - 1].bound = true;
  }
}

export function stepAllies(world, dt) {
  boundSkeletons(world, dt);
  if (!world.allies?.length) return;
  for (const a of [...world.allies]) {
    const k = kingById(world, a.by);
    if (!a.bound) a.life -= dt;
    if (!k || k.dead || (k.dg ?? 0) !== a.dg || a.life <= 0) { world.allies.splice(world.allies.indexOf(a), 1); continue; }
    if (a.swingT > 0) a.swingT -= dt;
    a.atkT -= dt;
    a.moving = false;
    const t = foesNear(world, k, a.x, a.y, ALLY.sight)[0];
    let gx = k.x, gy = k.y, stop = ALLY.follow;
    if (t) { gx = t.o.x; gy = t.o.y; stop = ALLY.reach - 0.1; }
    const d = dist(gx - a.x, gy - a.y);
    if (d > 0.01) { a.fx = (gx - a.x) / d; a.fy = (gy - a.y) / d; }
    if (d > stop) {
      const step = Math.min(d - stop + 0.05, ALLY.speed[a.kind] * dt);
      move(world, a, a.fx * step, a.fy * step);
      a.moving = true;
    } else if (t && a.atkT <= 0) {
      a.atkT = ALLY.every;
      a.swingT = 0.3;
      damage(world, k, t, kingAtk(k) * a.atk, { noCrit: true, trait: false });
    }
  }
}

function move(world, a, dx, dy) {
  const nx = a.x + dx, ny = a.y + dy;
  if (walkOn(world, a.dg, Math.floor(nx), Math.floor(ny))) { a.x = nx; a.y = ny; } else if (walkOn(world, a.dg, Math.floor(nx), Math.floor(a.y))) a.x = nx;
  else if (walkOn(world, a.dg, Math.floor(a.x), Math.floor(ny))) a.y = ny;
}

export { slowMul };
