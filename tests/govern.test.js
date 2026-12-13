import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, cityStats, DAY, GOVERN, setTax, setPriority, holdFestival, festivalCost } from '../src/rules/city.js';
import { applyCommand } from '../src/rules/commands.js';

const run = (w, days) => { for (let t = 0; t < DAY * days; t += 0.5) stepWorld(w, 0.5); };

test('tax snaps to a rate on offer; more tax, more gold and less happiness', () => {
  const rich = createWorld({ seed: 4 });
  const fair = createWorld({ seed: 4 });
  assert.equal(setTax(rich.cities[0], 0.27), '');
  assert.equal(rich.cities[0].taxRate, 0.25);
  setTax(rich.cities[0], 0.3);
  setTax(fair.cities[0], 0.1); // no tax at all leaves no gold for the upkeep, which costs happiness too
  run(rich, 6);
  run(fair, 6);
  const [r, f] = [cityStats(rich, rich.cities[0]), cityStats(fair, fair.cities[0])];
  assert.ok(r.happiness < f.happiness, `happiness ${r.happiness} < ${f.happiness}`);
  assert.ok(r.govern.taxGold > f.govern.taxGold);
});

test('a stopped job group gets nobody; a high one gets more hands', () => {
  const base = createWorld({ seed: 4 });
  const w = createWorld({ seed: 4 });
  setPriority(w.cities[0], 'wood', 0);
  setPriority(w.cities[0], 'stone', 3);
  const count = (world, job) => world.villagers.filter((v) => v.cityId === world.cities[0].id && v.job === job).length;
  let wood = 0, stone = 0, baseStone = 0;
  for (let t = 0; t < DAY * 3; t += 0.5) {
    stepWorld(w, 0.5);
    stepWorld(base, 0.5);
    wood += count(w, 'wood');
    stone += count(w, 'stone');
    baseStone += count(base, 'stone');
  }
  assert.equal(wood, 0, 'no woodcutters while wood is stopped');
  assert.ok(stone > baseStone, `stone hands ${stone} > ${baseStone}`);
  assert.match(setPriority(w.cities[0], 'magic', 1), /ไม่มี/);
});

test('a festival costs gold, lifts the mood for its days, then waits out its cooldown', () => {
  const w = createWorld({ seed: 4 });
  const twin = createWorld({ seed: 4 });
  const c = w.cities[0];
  c.res.gold = twin.cities[0].res.gold = 500;
  const cost = festivalCost(c);
  assert.equal(applyCommand(w, { p: 0, c: 'fest' }).why, '');
  assert.equal(c.res.gold, 500 - cost);
  assert.match(holdFestival(w, c), /กำลังมีงาน/);
  run(w, 2);
  run(twin, 2);
  assert.ok(c.happiness >= twin.cities[0].happiness + GOVERN.festival.happy - 10, `${c.happiness} vs ${twin.cities[0].happiness}`);
  run(w, GOVERN.festival.days);
  assert.equal(c.festivalDays, 0);
  assert.match(holdFestival(w, c), /อีกครั้ง/);
});

test('management commands only touch the sender\'s own town', () => {
  const w = createWorld({ seed: 4, cities: 2 });
  const [a, b] = w.cities;
  const before = b.taxRate;
  applyCommand(w, { p: a.player ?? 0, c: 'tax', rate: 0.3, city: b.id });
  assert.equal(b.taxRate, before);
});

test('a stopped job stays stopped for villagers whose trait likes it', () => {
  const w = createWorld({ seed: 4 });
  const c = w.cities[0];
  for (const v of w.villagers) v.trait = 'ใจดี'; // likes gathering food
  setPriority(c, 'food', 0);
  let food = 0;
  for (let t = 0; t < DAY * 2; t += 0.5) {
    stepWorld(w, 0.5);
    food += w.villagers.filter((v) => v.cityId === c.id && v.job === 'food').length;
  }
  assert.equal(food, 0);
});
