import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, cityStats, DAY, BUILDINGS } from '../src/rules/city.js';
import {
  NAVAL, queueShip, cancelShip, setTroops, orderShips, createFleet, disbandFleet, navalStats, isSea, seaPath, shipUpkeep,
} from '../src/rules/naval.js';
import { setDraft, soldiersOf, upkeepOf } from '../src/rules/military.js';

// Two player towns on seed 3: Selford (player 0) on the east coast, the other on the west; both are towns by day 7.
const run = (w, days, until) => {
  for (let t = 0; t < days * DAY; t += 2) {
    stepWorld(w, 2);
    if (until?.()) return true;
  }
  return false;
};
const rich = (c) => {
  c.res.wood += 600;
  c.res.stone += 100;
  c.res.gold += 500;
  c.res.iron = (c.res.iron ?? 0) + 40;
};
/** A coastal town with a harbor, rich enough to order ships. */
const port = () => {
  const w = createWorld({ seed: 3, cities: 2, ai: false }); // the other town stays still (no ships or wars of its own)
  run(w, 7);
  const [c, o] = w.cities;
  rich(c);
  return { w, c, o };
};
const ready = (w, c, kinds) => {
  for (const k of kinds) assert.equal(queueShip(w, c, k), '', k);
  assert.ok(run(w, 6, () => w.ships.filter((s) => s.cityId === c.id && s.crew.length >= NAVAL.ships[s.kind].crew).length === kinds.length), 'ships launched and crewed');
  return w.ships.filter((s) => s.cityId === c.id);
};

test('several player towns: far apart, numbered; one town by default', () => {
  const one = createWorld({ seed: 3 });
  assert.equal(one.cities.length, 1);
  const w = createWorld({ seed: 3, cities: 2 });
  assert.equal(w.cities.length, 2);
  assert.deepEqual(w.cities.map((c) => c.player), [0, 1]);
  const [a, b] = w.cities;
  assert.ok(Math.max(Math.abs(a.hall.x - b.hall.x), Math.abs(a.hall.y - b.hall.y)) >= 20);
  assert.deepEqual(w.ships, []);
  assert.deepEqual(w.wars, []);
});

test('harbor on the coast; ordering a ship pays at once, raises a shipyard on the same sea, and villagers crew it', () => {
  const { w, c } = port();
  const harbor = c.buildings.find((b) => b.type === 'harbor');
  assert.ok(harbor?.done, 'a town by the sea builds a harbor');
  assert.ok(isSea(w, harbor.dock.x, harbor.dock.y));
  c.res.wood = 200; // under the store cap, so a refund is not lost
  const wood = c.res.wood;
  assert.equal(queueShip(w, c, 'fishing'), '');
  assert.equal(c.res.wood, wood - NAVAL.ships.fishing.cost.wood);
  c.res.gold = 0;
  assert.match(queueShip(w, c, 'merchant'), /ไม่พอ/, 'cannot pay: refused');
  c.res.gold = 500;
  assert.equal(queueShip(w, c, 'boat'), '');
  cancelShip(w, c, 1);
  assert.equal(c.res.wood, wood - NAVAL.ships.fishing.cost.wood, 'cancelled before work: full refund');
  assert.ok(run(w, 6, () => w.ships.length && w.ships[0].crew.length === NAVAL.ships.fishing.crew));
  const yard = c.buildings.find((b) => b.type === 'shipyard');
  assert.ok(yard?.done && seaPath(w, yard.dock.x, yard.dock.y, (x, y) => x === harbor.dock.x && y === harbor.dock.y), 'shipyard reaches the harbor by sea');
  const s = w.ships[0];
  for (const id of s.crew) {
    const v = w.villagers.find((v) => v.id === id);
    assert.ok(v.aboard === s.id && !v.soldier && v.cityId === c.id, 'crewed by the town\'s villagers');
  }
  assert.equal(navalStats(w, c).ships[0].kind, 'fishing');
  assert.equal(cityStats(w, c).navy.harbor, true);
});

test('fishing boats bring fish home as food; the fish thin out and come back', () => {
  const { w, c } = port();
  const [s] = ready(w, c, ['fishing']);
  let caught = 0;
  const fishBefore = w.map.fish.reduce((a, b) => a + b, 0);
  let low = fishBefore;
  run(w, 2, () => {
    caught = Math.max(caught, s.fishLoad ?? 0);
    low = Math.min(low, w.map.fish.reduce((a, b) => a + b, 0));
  });
  assert.ok(caught >= NAVAL.ships.fishing.hold, 'filled the hold');
  assert.ok(low < fishBefore, 'the sea was fished');
  assert.ok((c.yesterday.gain.food ?? 0) + (c.today.gain.food ?? 0) > 0);
  const after = w.map.fish.reduce((a, b) => a + b, 0);
  w.ships.length = 0; // nobody fishes now
  run(w, 2);
  assert.ok(w.map.fish.reduce((a, b) => a + b, 0) > after, 'fish come back');
});

test('a merchant ship sails to the other player\'s town and sells; no harbor there: it lies off the beach', () => {
  const { w, c, o } = port();
  o.buildings = o.buildings.filter((b) => b.type !== 'harbor'); // the other town has no harbor yet
  c.res.silver = 20;
  const [s] = ready(w, c, ['merchant']);
  const gold = o.res.gold;
  let sold = null;
  assert.ok(run(w, 4, () => (sold = w.events.find((e) => e.cityId === o.id && /เรือสินค้า/.test(e.text)))), 'sold');
  assert.ok(o.res.gold < gold, 'the buyer paid from its treasury');
  const at = { x: sold.x, y: sold.y };
  assert.ok(isSea(w, at.x, at.y) && Math.hypot(at.x - o.hall.x, at.y - o.hall.y) <= 30, 'off the other town\'s beach');
  const before = c.res.gold;
  assert.ok(run(w, 3, () => s.phase === 'moored' && !s.tradePhase && !s.gold), 'home again');
  assert.ok(c.res.gold > before - 50, 'the takings came home');
});

test('a warship carries soldiers and lands them anywhere on a coast; supplies are stocked for everyone aboard', () => {
  const { w, c, o } = port();
  setDraft(w, c, { target: 8, mode: 'draft' });
  const [s] = ready(w, c, ['warship']);
  assert.ok(soldiersOf(w, c).length >= 5);
  setTroops(w, c, s, 5);
  assert.ok(run(w, 1, () => s.troops.length === 5 && s.supplies >= 11 * NAVAL.meals * s.supplyDays), 'boarded and stocked');
  orderShips(w, c, [s.id], { kind: 'land', x: o.hall.x + 3, y: o.hall.y });
  assert.ok(run(w, 2, () => s.troops.length === 0), 'landed');
  const landed = w.villagers.filter((v) => v.landedFrom === s.id);
  assert.equal(landed.length, 5);
  for (const v of landed) assert.ok(!v.aboard && v.order.kind === 'scatter' && Math.hypot(v.x - o.hall.x - 3, v.y - o.hall.y) < 12);
});

test('at sea the ship feeds its people from supplies and turns for home before they run out', () => {
  const { w, c } = port();
  const [s] = ready(w, c, ['boat']);
  s.supplyDays = 1;
  const far = [[w.map.w - 1, 0], [w.map.w - 1, w.map.h - 1]]; // up and down the coast
  orderShips(w, c, [s.id], { kind: 'patrol', route: far });
  let lowest = Infinity;
  const home = run(w, 4, () => {
    lowest = Math.min(lowest, s.supplies);
    return w.events.some((e) => /เสบียงใกล้หมด/.test(e.text));
  });
  assert.ok(home, 'warned and turned home');
  assert.ok(lowest < NAVAL.meals * s.crew.length, 'ate its supplies');
});

test('cannons fire only at the ships of a player at war', () => {
  const { w, c, o } = port();
  rich(o);
  const [war] = ready(w, c, ['warship']);
  const [boat] = ready(w, o, ['boat']);
  orderShips(w, c, [war.id], { kind: 'moor' }); // at its berth, inside the map
  assert.ok(run(w, 1, () => war.phase === 'moored'));
  orderShips(w, o, [boat.id], { kind: 'move', x: Math.floor(war.x), y: Math.floor(war.y) });
  run(w, 1, () => Math.hypot(boat.x - war.x, boat.y - war.y) <= NAVAL.cannon.range - 1);
  const close = Math.hypot(boat.x - war.x, boat.y - war.y);
  assert.ok(close <= NAVAL.cannon.range, `close by (${close.toFixed(1)})`);
  assert.ok(!w.events.some((e) => e.type === 'cannon'), 'at peace: no shots');
  assert.equal(boat.hp, NAVAL.ships.boat.hp);
  w.wars.push([0, 1]);
  assert.ok(run(w, 0.2, () => w.events.some((e) => e.type === 'cannon')), 'at war: fire');
  run(w, 0.2);
  assert.ok(!w.ships.includes(boat) || boat.hp < NAVAL.ships.boat.hp, 'hit or sunk');
});

test('fleets: a ship is in one fleet at most; orders go to the fleet; ships cost upkeep', () => {
  const { w, c } = port();
  const ships = ready(w, c, ['boat', 'boat', 'fishing']);
  const ids = ships.map((s) => s.id);
  const f1 = createFleet(w, c, ids.slice(0, 2));
  const f2 = createFleet(w, c, ids.slice(1));
  const st = navalStats(w, c);
  assert.deepEqual(st.fleets.find((f) => f.id === f1.id).ids, [ids[0]], 'moved to the newer fleet');
  assert.deepEqual(st.fleets.find((f) => f.id === f2.id).ids, ids.slice(1));
  orderShips(w, c, f2.ids, { kind: 'guard', x: Math.floor(ships[0].x), y: Math.floor(ships[0].y) + 4 });
  assert.deepEqual(ships.slice(1).map((s) => s.order.kind), ['guard', 'guard']);
  assert.notEqual(ships[1].order.slot, ships[2].order.slot, 'each takes its own spot');
  disbandFleet(c, f1.id);
  assert.equal(navalStats(w, c).fleets.length, 1);
  const upkeep = 2 * NAVAL.ships.boat.upkeep + NAVAL.ships.fishing.upkeep;
  assert.equal(shipUpkeep(w, c), upkeep);
  assert.equal(upkeepOf(w, c).ships, upkeep);
  assert.ok(BUILDINGS.harbor.upkeep > 0 && BUILDINGS.shipyard.upkeep > 0);
});
