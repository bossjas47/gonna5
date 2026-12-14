// Every action a player takes goes through applyCommand: offline it runs at once, online the room server orders
// everyone's commands into turns and each machine applies the same commands at the same tick (lockstep), so the
// worlds never drift. A command names its player (`p`, set by the server); it may only touch that player's own
// towns, soldiers and ships. Returns a result for the player who sent it: { why } when it was refused, plus extras.
import { foundPlayerTown, playerBuild, setAutoBuild, setTax, setPriority, holdFestival } from './city.js';
import { setDraft, orderSoldiers } from './military.js';
import { queueShip, cancelShip, setTroops, setSupplyDays, orderShips, createFleet, disbandFleet } from './naval.js';
import { declareWar, offerPeace, sendGift } from './kingdom.js';
import { setTribute, aidColony } from './colony.js';
import { kingOf, steerKing, raceKey, spendPoint, castSkill } from './king.js';
import { useGate } from './dungeon.js';
import { goAway, comeBack } from './absence.js';
import { playerRoad } from './roads.js';

const num = (x, d = 0) => (Number.isFinite(Number(x)) ? Number(x) : d);
const ids = (a) => (Array.isArray(a) ? a.slice(0, 2000).map((x) => num(x)) : []);

/** The town `id` if player p owns it; else p's first town. */
function own(world, p, id) {
  const c = world.cities.find((o) => o.id === num(id) && (o.player ?? 0) === p);
  return c ?? world.cities.find((o) => (o.player ?? 0) === p && !o.parent) ?? null;
}

export function applyCommand(world, cmd) {
  const p = num(cmd.p);
  const city = own(world, p, cmd.city);
  switch (cmd.c) {
    case 'join': {
      if (world.cities.some((o) => (o.player ?? 0) === p)) return {};
      const race = raceKey(cmd.race);
      const town = foundPlayerTown(world, p, String(cmd.name ?? '').slice(0, 24) || `ผู้เล่น ${p + 1}`, race);
      return town ? { town: town.id } : { why: 'แผนที่เต็มแล้ว ไม่มีที่ตั้งเมือง' };
    }
    case 'away': // the room server: the player left (their towns go on under the town AI)
      return goAway(world, p);
    case 'back': // ... and came back: what changed meanwhile
      return comeBack(world, p);
    case 'speed': // online time is fixed at 1x; old room logs may still hold one
      return { why: 'โหมดหลายคนปรับความเร็วไม่ได้' };
    case 'kin': {
      const k = kingOf(world, p);
      if (k && !k.dead) {
        steerKing(k, num(cmd.mx), num(cmd.my), !!cmd.atk, num(cmd.fx), num(cmd.fy));
        if (k.daily && (cmd.mx || cmd.my || cmd.atk)) k.daily.active = true; // played today: the quest counts
      }
      return {};
    }
    case 'kcast': { // a skill of his race (slot 0-4), aimed at tile point (ax, ay) or at the nearest foe
      const k = kingOf(world, p);
      if (!k) return { why: 'ยังไม่มีราชา' };
      const aim = cmd.ax !== undefined && cmd.ay !== undefined;
      const why = castSkill(k, Math.floor(num(cmd.slot, -1)), aim ? num(cmd.ax) : NaN, aim ? num(cmd.ay) : NaN);
      if (!why && k.daily) k.daily.active = true;
      return { why };
    }
    case 'kstat': { // spend a stat point
      const k = kingOf(world, p);
      return { why: k ? spendPoint(k, String(cmd.stat)) : 'ยังไม่มีราชา' };
    }
    case 'kgate': { // step into the gate in reach, or out of the dungeon
      const k = kingOf(world, p);
      return { why: k ? useGate(world, k) : 'ยังไม่มีราชา' };
    }
    case 'ksk':
      return { why: 'ราชาไม่มีสกิลแล้ว' }; // removed: older room logs may still hold it
  }
  if (!city) return { why: 'ยังไม่มีเมือง' };
  switch (cmd.c) {
    case 'draft':
      setDraft(world, city, { target: cmd.target === undefined ? undefined : Math.max(0, Math.min(800, num(cmd.target))), mode: cmd.mode === 'draft' || cmd.mode === 'volunteer' ? cmd.mode : undefined });
      return {};
    case 'order':
      return { n: orderSoldiers(world, city, ids(cmd.ids), sanitizeOrder(cmd.o)) };
    case 'ships':
      return { n: orderShips(world, city, ids(cmd.ids), sanitizeOrder(cmd.o)) };
    case 'navy': {
      const ship = (id) => world.ships.find((s) => s.id === num(id) && s.cityId === city.id);
      if (cmd.act === 'build') return { why: queueShip(world, city, String(cmd.a)) };
      if (cmd.act === 'cancel') cancelShip(world, city, num(cmd.a));
      else if (cmd.act === 'troops') { const s = ship(cmd.a); if (s) setTroops(world, city, s, s.troops.length + num(cmd.b)); }
      else if (cmd.act === 'supply') { const s = ship(cmd.a); if (s) setSupplyDays(world, city, s, s.supplyDays + num(cmd.b)); }
      else if (cmd.act === 'disband') disbandFleet(city, num(cmd.a));
      else if (cmd.act === 'mkfleet') { const f = createFleet(world, city, ids(cmd.ids)); return f ? { fleet: { name: f.name, n: f.ids.length } } : {}; }
      return {};
    }
    case 'build':
      return { why: playerBuild(world, city, String(cmd.type), Math.floor(num(cmd.x)), Math.floor(num(cmd.y))) };
    case 'road': {
      const tiles = Array.isArray(cmd.tiles) ? cmd.tiles.slice(0, 200).map((t) => [Math.floor(num(t?.[0])), Math.floor(num(t?.[1]))]) : [];
      return playerRoad(world, city, tiles);
    }
    case 'auto':
      setAutoBuild(city, !!cmd.on);
      return {};
    case 'tax': // the management tab
      return { why: city ? setTax(city, num(cmd.rate)) : 'ไม่มีเมือง' };
    case 'prio':
      return { why: city ? setPriority(city, String(cmd.group), num(cmd.level, 2)) : 'ไม่มีเมือง' };
    case 'fest':
      return { why: city ? holdFestival(world, city) : 'ไม่มีเมือง' };
    case 'diplo': {
      const other = world.cities.find((o) => o.id === num(cmd.target));
      if (!other) return { why: 'ไม่พบเมืองนั้น' };
      const why = cmd.act === 'war' ? declareWar(world, city, other) : cmd.act === 'peace' ? offerPeace(world, city, other) : cmd.act === 'gift' ? sendGift(world, city, other) : 'ทำไม่ได้';
      return { why };
    }
    case 'tribute':
    case 'aid': {
      const colony = world.cities.find((o) => o.id === num(cmd.colony) && o.parent && world.cities.find((c) => c.id === o.parent)?.player === p);
      if (!colony) return { why: 'ไม่ใช่หมู่บ้านลูกของเรา' };
      return { why: cmd.c === 'tribute' ? setTribute(world, colony, num(cmd.rate)) : aidColony(world, colony) };
    }
  }
  return { why: 'ไม่รู้จักคำสั่งนี้' };
}

/** Only the fields an order may carry, as numbers and short arrays. */
function sanitizeOrder(o = {}) {
  const out = { kind: String(o.kind ?? 'guard') };
  for (const k of ['x', 'y', 'r', 'cityId']) if (o[k] !== undefined) out[k] = num(o[k]);
  if (Array.isArray(o.route)) out.route = o.route.slice(0, 8).map((pt) => [Math.floor(num(pt?.[0])), Math.floor(num(pt?.[1]))]);
  return out;
}

/** A checksum of the parts of the world most likely to drift (positions, health, stores): machines in a room compare it. */
export function worldHash(world) {
  let h = 2166136261 >>> 0;
  const add = (n) => { h = Math.imul(h ^ (Math.round(n * 1000) | 0), 16777619) >>> 0; };
  add(world.time); add(world.villagers.length); add(world.animals.length); add(world.nextId);
  for (const v of world.villagers) { add(v.id); add(v.x); add(v.y); add(v.hp ?? 0); }
  for (const k of world.kings ?? []) { add(k.id); add(k.x); add(k.y); add(k.hp); add(k.xp); add(k.mana ?? 0); add(k.dg ?? 0); add(k.points ?? 0); }
  for (const g of world.portals ?? []) { add(g.id); add(g.rank); }
  for (const a of world.allies ?? []) { add(a.id); add(a.x); add(a.y); }
  for (const z of world.kzones ?? []) { add(z.id); add(z.t); }
  for (const s of world.kshots ?? []) { add(s.id); add(s.x); add(s.y); }
  for (const id in world.dungeons ?? {}) for (const m of world.dungeons[id].mobs) { add(m.id); add(m.x); add(m.y); add(m.hp); }
  for (const c of world.cities) for (const r of ['food', 'wood', 'stone', 'gold']) add(c.res[r] ?? 0);
  for (const s of world.ships ?? []) { add(s.id); add(s.x); add(s.y); }
  add(world.roadN ?? 0); add(world.away?.length ?? 0);
  return h >>> 0;
}
