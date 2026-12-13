import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepTicks, stepWorld } from '../src/rules/city.js';
import { applyCommand, worldHash } from '../src/rules/commands.js';
import { kingOf, kingHp, RACES, SKILLS, KING, xpToNext } from '../src/rules/king.js';
import { newAnimal } from '../src/rules/animals.js';
import { rise, setDraft } from '../src/rules/military.js';

const mp = (seed = 5) => createWorld({ seed, w: 96, h: 96, cities: 0, ai: false });

test('join: each player gets a town and a king of their race; a second join is a no-op', () => {
  const w = mp();
  assert.equal(w.cities.length, 0);
  applyCommand(w, { p: 0, c: 'join', name: 'Aria', race: 'ice' });
  applyCommand(w, { p: 1, c: 'join', name: 'Bram', race: 'demon' });
  applyCommand(w, { p: 1, c: 'join', name: 'Bram', race: 'fire' });
  assert.equal(w.cities.length, 2);
  assert.deepEqual(w.cities.map((c) => c.player), [0, 1]);
  assert.equal(kingOf(w, 0).race, 'ice');
  assert.equal(kingOf(w, 1).race, 'demon');
  assert.equal(kingOf(w, 1).hp, RACES.demon.hp);
  assert.deepEqual(w.humans, [0, 1]);
});

test('lockstep: two machines applying the same commands at the same ticks stay identical', () => {
  const run = () => {
    const w = mp(9);
    const script = { 0: [{ p: 0, c: 'join', name: 'A', race: 'fire' }], 5: [{ p: 1, c: 'join', name: 'B', race: 'shadow' }], 30: [{ p: 0, c: 'kin', mx: 1, my: 0, atk: true }], 60: [{ p: 0, c: 'ksk', i: 0 }], 90: [{ p: 1, c: 'draft', target: 4 }] };
    for (let t = 0; t < 600; t++) {
      for (const c of script[t] ?? []) applyCommand(w, c);
      stepTicks(w, 1);
    }
    return worldHash(w);
  };
  assert.equal(run(), run());
});

test('king: walks with input, kills a wild animal for meat and XP, skills go on cooldown', () => {
  const w = mp(5);
  applyCommand(w, { p: 0, c: 'join', name: 'A', race: 'fire' });
  const k = kingOf(w, 0);
  const x0 = k.x;
  applyCommand(w, { p: 0, c: 'kin', mx: 1, my: 0 });
  stepTicks(w, 10);
  assert.ok(k.x !== x0 || k.y !== 0, 'moved');
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0 });
  const a = newAnimal(w, 'sheep', Math.floor(k.x) + 1, Math.floor(k.y), 5);
  a.x = k.x + 1; a.y = k.y;
  w.animals.push(a);
  const food = w.cities[0].res.food;
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: true });
  stepTicks(w, 30);
  assert.ok(!w.animals.includes(a), 'the sheep fell');
  assert.ok(w.cities[0].res.food > food, 'meat in store');
  assert.ok(k.xp > 0 || k.level > 1);
  assert.equal(applyCommand(w, { p: 0, c: 'ksk', i: 0 }).why, '');
  assert.equal(k.cd[0], SKILLS.fireball.cd);
  assert.match(applyCommand(w, { p: 0, c: 'ksk', i: 0 }).why, /ยังไม่พร้อม/);
  assert.equal(xpToNext(1), KING.level.xp);
});

test('fighting: rebels (like enemy soldiers at war) go for the king; a fallen king rises at his hall', () => {
  const w = mp(5);
  applyCommand(w, { p: 0, c: 'join', name: 'A', race: 'shadow' });
  const a = w.cities[0];
  const k = kingOf(w, 0);
  for (const v of w.villagers.filter((u) => u.cityId === a.id).slice(0, 3)) {
    rise(w, a, v, Math.floor(k.x), Math.floor(k.y), 2);
    v.x = k.x + 0.6; v.y = k.y; v.path = [];
  }
  w.unrest = true;
  k.hp = 5;
  stepTicks(w, 40);
  assert.ok(k.dead, 'the king fell');
  for (const v of w.villagers) if (v.rebel) { v.rebel = 0; v.soldier = false; } // the revolt is over
  w.unrest = false;
  stepTicks(w, KING.respawn * 10 + 5);
  assert.ok(!k.dead, 'and rose again');
  assert.equal(k.hp, kingHp(k));
  assert.ok(Math.max(Math.abs(k.x - a.hall.x), Math.abs(k.y - a.hall.y)) < 4, 'at home');
});

test('fighting: a king at war cuts down enemy soldiers and gains XP', () => {
  const w = mp(5);
  applyCommand(w, { p: 0, c: 'join', name: 'A', race: 'demon' });
  applyCommand(w, { p: 1, c: 'join', name: 'B', race: 'human' });
  const b = w.cities[1];
  w.wars.push([0, 1]);
  const k = kingOf(w, 0);
  const v = w.villagers.find((u) => u.cityId === b.id);
  setDraft(w, b, { target: 5 }); // keeps him in the army
  rise(w, b, v, Math.floor(k.x), Math.floor(k.y), 2);
  v.rebel = 0; // a plain enemy soldier
  v.x = k.x + 1; v.y = k.y; v.path = [];
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: true });
  stepTicks(w, 30);
  assert.ok(!w.villagers.includes(v), 'the soldier fell');
  assert.equal(k.kills, 1);
  assert.ok(k.xp >= KING.xp.soldier || k.level > 1);
});
