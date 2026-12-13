import test from 'node:test';
import { ANIMAL } from '../src/rules/animals.js';
import { barracksMax } from '../src/rules/military.js';
import { penMax } from '../src/rules/animals.js';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, cityStats, clock, DAY, TICK, BUILDINGS, LEVELS, placeBlock } from '../src/rules/city.js';
import { ARMY, INDUSTRY, setDraft, orderSoldiers, soldiersOf, unitMembers, upkeepOf, armyOf, draftLimit } from '../src/rules/military.js';
import { idx } from '../src/rules/mapgen.js';
import { newAnimal } from '../src/rules/animals.js';

const run = (w, sec, each) => {
  for (let t = 0; t < sec; t += TICK) {
    stepWorld(w, TICK);
    if (each && each(t) === false) break;
  }
};
const ring = (c, x, y) => Math.max(Math.abs(x - c.hall.x), Math.abs(y - c.hall.y));
const town = (seed = 2, days = 12) => {
  const w = createWorld({ seed, hard: false });
  run(w, DAY * days);
  return { w, c: w.cities[0] };
};

test('every building has a daily gold upkeep; soldiers draw wages', () => {
  for (const [k, b] of Object.entries(BUILDINGS)) assert.equal(typeof b.upkeep, 'number', `${k} upkeep`);
  const { w, c } = town(2, 6);
  const bill = upkeepOf(w, c);
  const sum = Math.round(c.buildings.filter((b) => b.done).reduce((n, b) => n + BUILDINGS[b.type].upkeep, 0));
  assert.equal(bill.buildings, sum);
  assert.equal(bill.wages, soldiersOf(w, c).length * ARMY.wage);
  assert.ok(bill.total > 0);
});

test('short of gold for the upkeep: the city is broke, builds nothing new and is unhappier', () => {
  const { w, c } = town(2, 6);
  const happy = c.happiness;
  const before = c.buildings.length;
  // a day with every coin gone, and nothing coming in
  run(w, DAY, () => {
    c.res.gold = 0;
    c.taxRate = 0;
  });
  assert.equal(c.broke, true);
  assert.ok(c.log.some((e) => e.type === 'broke'));
  assert.ok(c.happiness <= happy - ARMY.broke + 20, `happiness ${happy} -> ${c.happiness}`);
  const sites = c.buildings.length;
  run(w, DAY * 0.5, () => { c.res.gold = 0; });
  assert.equal(c.buildings.length, sites, 'no new building while broke');
  assert.ok(sites >= before - 1);
  // paid in full again: back to building
  c.taxRate = 0.1;
  c.res.gold = 5000;
  run(w, DAY);
  assert.equal(c.broke, false);
});

test('miners dig ore from the veins; a town builds a smelter and a smithy; iron becomes tools for workers', () => {
  const { w, c } = town(2, 14);
  assert.ok(c.level >= 1);
  const done = (t) => c.buildings.some((b) => b.type === t && b.done);
  assert.ok(done('smelter'), 'smelter');
  assert.ok(done('smithy'), 'smithy');
  const s = cityStats(w, c);
  assert.ok(s.res.iron + s.yesterday.spend.iron >= 0);
  assert.ok((c.yesterday.gain.iron ?? 0) + (c.today.gain.iron ?? 0) > 0 || c.res.iron > 0, 'iron smelted');
  assert.ok(s.tools > 0, 'some workers carry tools');
  assert.ok(w.villagers.every((v) => !v.tool || v.tool <= INDUSTRY.tool.uses));
});

test('the draft fills a barracks; squads of 10; the barracks grows; lowering the target sends soldiers home', () => {
  const { w, c } = town(2, 12);
  const happy = c.happiness;
  setDraft(w, c, { target: 20, mode: 'draft' });
  let maxS = 0;
  run(w, DAY * 3, () => { // the adult share caps the draft until the town grows a little
    const n = soldiersOf(w, c).length;
    maxS = Math.max(maxS, n);
    assert.ok(n <= draftLimit(w, c) || n <= armyOf(c).target, 'never past the beds or the adult share');
  });
  const s = cityStats(w, c).army;
  assert.equal(s.soldiers, 20);
  assert.ok(s.beds >= 20, `beds ${s.beds}`);
  assert.ok(s.squads.every((q) => q.size <= ARMY.squad));
  assert.equal(s.squads.length, 2);
  assert.ok(c.log.some((e) => e.type === 'army' && e.text.includes('เกณฑ์')));
  assert.ok(happy > c.happiness - 30, 'unrest lowers happiness');
  assert.ok(armyOf(c).unrest > 0 || c.happiness < happy);
  for (const v of soldiersOf(w, c)) assert.notEqual(v.id, c.leaderId, 'the leader is never drafted');
  assert.ok(soldiersOf(w, c).some((v) => v.arms), 'the smithy arms soldiers');
  setDraft(w, c, { target: 5 });
  run(w, 3);
  assert.equal(soldiersOf(w, c).length, 5);
  assert.equal(cityStats(w, c).army.squads.reduce((n, q) => n + q.size, 0), 5);
});

test('volunteers trickle in over days, with no unrest', () => {
  const { w, c } = town(2, 12);
  setDraft(w, c, { target: 8, mode: 'volunteer' });
  run(w, DAY * 0.2);
  const early = soldiersOf(w, c).length;
  run(w, DAY * 4);
  const late = soldiersOf(w, c).length;
  assert.ok(late > early, `${early} -> ${late}`);
  assert.ok(late <= 8);
  assert.equal(armyOf(c).unrest, 0);
  assert.ok(w.events.some((e) => e.type === 'army' && e.text.includes('อาสา')));
});

test('units: squad 10, company 50 (5 squads), battalion 200 (20 squads)', () => {
  const c = { army: { squads: Array.from({ length: 23 }, (_, i) => ({ ids: Array.from({ length: 10 }, (_, j) => i * 10 + j) })) } };
  assert.equal(ARMY.company / ARMY.squad, 5);
  assert.equal(unitMembers(c, 'squad', 2).length, ARMY.squad);
  assert.equal(unitMembers(c, 'company', 0).length, ARMY.company);
  assert.deepEqual(unitMembers(c, 'company', 1), Array.from({ length: 50 }, (_, i) => 50 + i));
  assert.equal(unitMembers(c, 'battalion', 0).length, ARMY.battalion);
  assert.equal(unitMembers(c, 'battalion', 1).length, 30);
});

test('orders: wall watch day and night, a fixed patrol, a scattered patrol inside its radius', () => {
  const { w, c } = town(2, 12);
  setDraft(w, c, { target: 20, mode: 'draft' });
  run(w, DAY * 2);
  const [a, b] = cityStats(w, c).army.squads.map((q) => q.ids);
  const h = c.hall;
  assert.equal(orderSoldiers(w, c, a, { kind: 'wall' }), 10);
  assert.equal(orderSoldiers(w, c, b, { kind: 'patrol', route: [[h.x - 4, h.y - 4]] }), 0, 'a route needs two points');
  orderSoldiers(w, c, b, { kind: 'patrol', route: [[h.x - 4, h.y - 4], [h.x + 4, h.y + 4]] });
  const visits = new Map();
  run(w, 40, () => {
    for (const v of soldiersOf(w, c)) {
      if (v.order.kind !== 'patrol') continue;
      const x = Math.floor(v.x), y = Math.floor(v.y);
      for (const [px, py] of v.order.route) if (Math.abs(x - px) + Math.abs(y - py) <= 1) visits.set(`${v.id}:${px},${py}`, 1);
    }
  });
  const wall = soldiersOf(w, c).filter((v) => v.order.kind === 'wall');
  assert.ok(wall.every((v) => v.phase === 'onWall'), wall.map((v) => v.phase).join());
  const posts = new Set(wall.map((v) => `${Math.floor(v.x)},${Math.floor(v.y)}`));
  assert.equal(posts.size, wall.length, 'one guard per post');
  for (const v of wall) {
    assert.equal(ring(c, Math.floor(v.x), Math.floor(v.y)), LEVELS[c.level].radius, 'on the ring');
    const o = w.occ[idx(w.map, Math.floor(v.x), Math.floor(v.y))];
    assert.ok(BUILDINGS[c.buildings.find((q) => q.id === o)?.type]?.wall, 'standing on the wall');
  }
  assert.ok(visits.size >= 10, `patrol stops reached ${visits.size}`);

  orderSoldiers(w, c, b, { kind: 'scatter', x: h.x + 2, y: h.y, r: 3 });
  run(w, 30);
  run(w, 30, () => {
    for (const v of soldiersOf(w, c)) {
      if (v.order.kind !== 'scatter' || v.phase !== 'idle') continue;
      assert.ok(ring({ hall: { x: h.x + 2, y: h.y } }, Math.floor(v.x), Math.floor(v.y)) <= 3, 'scatter stays inside its radius');
    }
  });

  while (clock(w).hour < 22) run(w, 1);
  run(w, 5);
  assert.ok(wall.every((v) => v.phase === 'onWall'), 'the watch stands at night');
  assert.ok(soldiersOf(w, c).filter((v) => v.order.kind !== 'wall').every((v) => ['toBed', 'sleep'].includes(v.phase)));
});

test('a guard on the wall spots a bear and soldiers at the barracks go after it', () => {
  const { w, c } = town(2, 12);
  setDraft(w, c, { target: 12, mode: 'draft' });
  run(w, DAY * 2);
  const all = soldiersOf(w, c);
  orderSoldiers(w, c, all.slice(0, 2).map((v) => v.id), { kind: 'wall' });
  run(w, 20);
  const guard = all.find((v) => v.phase === 'onWall');
  assert.ok(guard, 'a guard is up');
  // a bear slips in just inside the guard's stretch of wall (outside, the nearest gate can be too far round to chase it)
  const sx = Math.sign(c.hall.x - guard.x), sy = Math.sign(c.hall.y - guard.y);
  const bear = newAnimal(w, 'bear', Math.floor(guard.x) + 3 * sx, Math.floor(guard.y) + 3 * sy, 5);
  run(w, 1.5);
  assert.ok(c.log.some((e) => e.type === 'alert'), c.log.slice(0, 5).map((e) => e.text).join('|'));
  const alert = c.log.find((e) => e.type === 'alert');
  assert.match(alert.text, /ทหาร \d+ นาย/, 'soldiers sally out');
  const gone = !w.animals.includes(bear);
  assert.ok(gone || soldiersOf(w, c).some((v) => v.posse && v.animal === bear.id), 'they are after it, or it is down already');
});

test('pens and barracks may grow bigger as the town grows', () => {
  const sizes = (f) => [0, 1, 2, 3, 4].map((level) => f({ level }));
  assert.deepEqual(sizes(barracksMax), [3, 4, 5, 6, 6]);
  assert.deepEqual(sizes(penMax), [3, 4, 5, 6, 6]);
});

test('camps and pens never stand on or next to a wall ring, now or after the town grows', () => {
  const widest = Math.max(...LEVELS.map((l) => l.radius));
  assert.ok(ARMY.barracks.ring[0] >= widest + 2, 'camps outside the wall start past the widest ring and its lane');
  assert.ok(ANIMAL.pen.ring[0] >= widest + 2, 'pens too');
  const w = createWorld({ seed: 3, size: 160, cities: 2 });
  const c = w.cities[0];
  c.level = 2;
  const R = LEVELS[c.level].radius;
  // the player may not put a barracks in the lane just inside the wall
  assert.match(placeBlock(w, c, 'barracks', c.hall.x + R - 1, c.hall.y), /นอกเขต/);
});
