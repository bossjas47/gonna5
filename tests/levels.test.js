import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, LEVELS, levelNeeds, checkLevelUp, cityStats } from '../src/rules/city.js';
import { ARMY } from '../src/rules/military.js';
import { KINGDOM } from '../src/rules/kingdom.js';

// a town with n finished houses (stand-ins counted by type only) and p people
const fake = (city, n, p, more = []) => {
  city.buildings = city.buildings.filter((b) => b.type !== 'house');
  for (let i = 0; i < n; i++) city.buildings.push({ id: -1 - i, type: 'house', done: true, x: -9, y: -9 });
  for (const t of more) city.buildings.push({ id: -500 - city.buildings.length, type: t, done: true, x: -9, y: -9 });
  city.villagers = () => Array.from({ length: p }, (_, i) => ({ id: -1000 - i }));
};

test('levels: five steps, each wider, every per-level table covers them', () => {
  assert.deepEqual(LEVELS.map((l) => l.name), ['หมู่บ้าน', 'เมือง', 'นคร', 'เมืองหลวง', 'อาณาจักร']);
  for (let i = 1; i < LEVELS.length; i++) {
    assert.ok(LEVELS[i].radius > LEVELS[i - 1].radius && LEVELS[i].houses > LEVELS[i - 1].houses && LEVELS[i].pop > LEVELS[i - 1].pop);
  }
  for (const t of [ARMY.barracks.perLevel, KINGDOM.army.share, KINGDOM.ships.merchant]) assert.equal(t.length, LEVELS.length);
});

test('levels: a city becomes a capital with houses, people, a market and a church; a kingdom also needs a colony', () => {
  const w = createWorld({ seed: 3, w: 96, h: 96 });
  const c = w.cities[0];
  c.level = 2;
  fake(c, 28, 80);
  assert.deepEqual(levelNeeds(w, c), ['ต้องมีตลาด', 'ต้องมีโบสถ์หิน']);
  checkLevelUp(w, c);
  assert.equal(c.level, 2);
  fake(c, 28, 80, ['market', 'church']);
  checkLevelUp(w, c);
  assert.equal(c.level, 3);
  assert.equal(cityStats(w, c).levelName, 'เมืองหลวง');
  fake(c, 45, 140, ['market', 'church']);
  assert.deepEqual(levelNeeds(w, c), ['หมู่บ้านลูก 0/1']);
  w.cities.push({ ...w.cities[0], id: 999, parent: c.id, hall: { x: c.hall.x + 60, y: c.hall.y }, level: 0, buildings: [] });
  checkLevelUp(w, c);
  assert.equal(c.level, 4);
  assert.equal(cityStats(w, c).next, null, 'the top');
});

test('levels: a town hemmed in by a neighbour does not grow over it', () => {
  const w = createWorld({ seed: 3, w: 96, h: 96 });
  const c = w.cities[0];
  c.level = 2;
  fake(c, 28, 80, ['market', 'church']);
  w.cities.push({ ...c, id: 998, name: 'Near', parent: null, hall: { x: c.hall.x + LEVELS[3].radius + 3, y: c.hall.y }, level: 0, buildings: [] });
  assert.match(levelNeeds(w, c).join(), /ไม่มีที่ขยาย \(ติดNear\)/);
  checkLevelUp(w, c);
  assert.equal(c.level, 2);
});
