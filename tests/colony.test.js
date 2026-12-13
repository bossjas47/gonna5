import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, DAY, playerBuild, placeBlock, setAutoBuild, cityStats, BUILDINGS } from '../src/rules/city.js';
import { foundColony, colonyEndOfDay, setTribute, aidColony, COLONY } from '../src/rules/colony.js';
import { setDraft, soldiersOf, orderSoldiers } from '../src/rules/military.js';
import { relation } from '../src/rules/kingdom.js';

const run = (w, days, until) => {
  for (let t = 0; t < days * DAY; t += 2) {
    stepWorld(w, 2);
    if (until?.()) return true;
  }
  return false;
};
const world = () => {
  const w = createWorld({ seed: 3, w: 128, h: 128, cities: 2, ai: false });
  run(w, 6);
  return { w, c: w.cities[0] };
};
/** The first spot around the hall where the player may put `type`. */
function spotFor(w, c, type) {
  for (let r = 2; r <= 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) === r && !placeBlock(w, c, type, c.hall.x + dx, c.hall.y + dy)) return [c.hall.x + dx, c.hall.y + dy];
  }
  return null;
}

test('build menu: the player places a house, pays for it, and the builders put it up before the planner\'s own', () => {
  const { w, c } = world();
  assert.equal(placeBlock(w, c, 'house', c.hall.x, c.hall.y), 'นอกเขตที่สร้างได้');
  assert.match(placeBlock(w, c, 'shipyard', c.hall.x + 3, c.hall.y), /ท่าเรือ/);
  const [x, y] = spotFor(w, c, 'house');
  c.res.wood = 100;
  assert.equal(playerBuild(w, c, 'house', x, y), '');
  assert.equal(c.res.wood, 100 - BUILDINGS.house.cost.wood);
  const b = c.buildings.find((o) => o.x === x && o.y === y);
  assert.ok(b.byPlayer && !b.done);
  assert.equal(cityStats(w, c, c).build.orders, 1);
  assert.ok(run(w, 3, () => b.done), 'built');
  c.res.wood = 0;
  c.res.gold = 0;
  assert.match(playerBuild(w, c, 'house', ...spotFor(w, c, 'house')), /^ขาด/);
});

test('build menu: with the planner off, the town builds only what the player orders', () => {
  const { w, c } = world();
  setAutoBuild(c, false);
  const before = c.buildings.length;
  c.res.wood += 500;
  c.res.stone += 200;
  run(w, 2);
  assert.equal(c.buildings.length, before, 'nothing planned');
  assert.equal(cityStats(w, c, c).build.auto, false);
});

test('colony: settlers found a village of the same player that shares the fog and pays tribute', () => {
  const { w, c } = world();
  const pop = c.villagers().length;
  const col = foundColony(w, c);
  assert.ok(col);
  assert.equal(col.player, c.player ?? 0);
  assert.equal(col.parent, c.id);
  assert.equal(col.villagers().length, COLONY.settlers);
  assert.equal(c.villagers().length, pop - COLONY.settlers);
  assert.equal(col.fog, c.fog);
  const d = Math.hypot(col.hall.x - c.hall.x, col.hall.y - c.hall.y);
  assert.ok(d >= COLONY.ring[0] - 1 && d <= COLONY.ring[1] + 1, `${d} tiles away`);
  col.res.gold = 230;
  col.nextTribute = w.day;
  const gold = c.res.gold;
  colonyEndOfDay(w);
  assert.equal(c.res.gold - gold, Math.floor((230 - COLONY.tribute.keep) * COLONY.tribute.start));
  assert.equal(setTribute(w, col, 0), '');
  assert.equal(col.tribute, 0);
  c.res.gold = 500;
  const l = col.loyalty;
  assert.equal(aidColony(w, col), '');
  assert.equal(col.loyalty, Math.min(100, l + COLONY.loyalty.aid));
  const st = cityStats(w, c, c).colony;
  assert.equal(st.colonies[0].id, col.id);
  assert.equal(cityStats(w, col, c).colony.capital.id, c.id);
});

test('uprising: unhappy colonists rise up; with nobody to stop them the village breaks away as a new player', () => {
  const { w, c } = world();
  const col = foundColony(w, c);
  col.loyalty = 5;
  colonyEndOfDay(w);
  assert.ok(col.uprising && col.uprising.rebels >= COLONY.rebels.min);
  assert.ok(w.villagers.some((v) => v.rebel === col.id && v.soldier));
  assert.ok(run(w, COLONY.hold + 1, () => col.player !== c.player && col.player !== undefined && col.player !== 0));
  assert.equal(col.parent, undefined);
  assert.notEqual(col.fog, c.fog);
  assert.ok(relation(w, c, col).opinion <= -50);
  assert.ok(soldiersOf(w, col).length >= 1, 'the rebels are its army now');
});

test('uprising: soldiers sent from the capital put it down; the village stays and calms down', () => {
  const { w, c } = world();
  c.res.gold += 800;
  c.res.wood += 300;
  c.res.stone += 150;
  setDraft(w, c, { target: 8, mode: 'draft' });
  assert.ok(run(w, 6, () => soldiersOf(w, c).length >= 8));
  const col = foundColony(w, c);
  col.loyalty = 5;
  colonyEndOfDay(w);
  assert.ok(col.uprising);
  assert.equal(orderSoldiers(w, c, soldiersOf(w, c).map((v) => v.id), { kind: 'attack', cityId: col.id }), 8);
  assert.ok(run(w, COLONY.hold, () => !col.uprising), 'crushed in time');
  assert.equal(col.parent, c.id);
  assert.equal(col.loyalty, COLONY.loyalty.crushed);
  assert.ok(!w.villagers.some((v) => v.rebel));
});
