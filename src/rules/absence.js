// A player who leaves an online room: their towns go on under the town AI (kingdom.js), which runs them and defends
// them but never starts a war, sends no expedition and gives no gifts while they are away. When they come back,
// a report says what changed: people, soldiers, ships, buildings, stores, and the events of note.
// The room server sends 'away' and 'back' as commands in its turns, so every machine switches at the same tick.
import { kingOf, steerKing } from './king.js';

const RES = ['food', 'wood', 'stone', 'gold', 'iron', 'arms'];
const NOTE = new Set(['war', 'peace', 'levelup', 'revolt', 'colony', 'tribute', 'alert', 'broke', 'hunger', 'leader', 'bear', 'cannon', 'ship', 'bandit', 'fire', 'plague', 'drought', 'flood']);
const own = (world, p) => world.cities.filter((c) => (c.player ?? 0) === p);
export const isAway = (world, city) => !!world.away?.includes(city.player ?? 0);

function snap(world, c) {
  return {
    id: c.id,
    name: c.name,
    level: c.level,
    pop: c.villagers().length,
    soldiers: world.villagers.filter((v) => v.cityId === c.id && v.soldier && !v.rebel).length,
    ships: (world.ships ?? []).filter((s) => s.cityId === c.id).length,
    buildings: c.buildings.filter((b) => b.done).length,
    res: Object.fromEntries(RES.map((k) => [k, Math.floor(c.res[k] ?? 0)])),
  };
}

export function goAway(world, p) {
  world.away ??= [];
  if (world.away.includes(p)) return {};
  world.away.push(p);
  world.humans = (world.humans ?? []).filter((o) => o !== p);
  world.awaySnap ??= {};
  world.awaySnap[p] = { day: world.day, time: world.time, towns: own(world, p).map((c) => snap(world, c)) };
  for (const c of own(world, p)) c.awayLog = [];
  const k = kingOf(world, p);
  if (k) steerKing(k, 0, 0, false);
  return {};
}

/** Returns { report } for the player: { hours, days, towns: [{ name, new, before, now, births, deaths, built, notes }], lost }. */
export function comeBack(world, p) {
  if (!world.away?.includes(p)) return {};
  world.away = world.away.filter((o) => o !== p);
  world.humans ??= [];
  if (!world.humans.includes(p)) world.humans.push(p);
  const s = world.awaySnap?.[p];
  if (world.awaySnap) delete world.awaySnap[p];
  if (!s) return {};
  const towns = own(world, p);
  const report = { hours: Math.round(((world.time - s.time) / 120) * 24), days: world.day - s.day, towns: [], lost: [] };
  for (const c of towns) {
    const log = c.awayLog ?? [];
    delete c.awayLog;
    const count = (t) => log.filter((e) => e.type === t).length;
    report.towns.push({
      name: c.name,
      new: !s.towns.some((t) => t.id === c.id),
      before: s.towns.find((t) => t.id === c.id) ?? null,
      now: snap(world, c),
      births: count('birth'),
      deaths: count('death'),
      built: count('built'),
      notes: log.filter((e) => NOTE.has(e.type)).slice(-10).map((e) => ({ type: e.type, text: e.text, day: e.day })),
    });
  }
  for (const t of s.towns) if (!towns.some((c) => c.id === t.id)) report.lost.push(t.name);
  return { report };
}
