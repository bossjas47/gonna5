import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, cityStats, storageCap, LEVELS, bfs, clock, isWalkable, HOURS } from '../src/rules/city.js';
import { T } from '../src/rules/mapgen.js';

const run = (seed, minutes) => {
  const w = createWorld({ seed });
  for (let i = 0; i < minutes * 60; i++) stepWorld(w, 1);
  return w;
};

test('same seed, same city history', () => {
  const a = cityStats(run(7, 5), run(7, 5).cities[0]);
  const w = run(7, 5);
  const b = cityStats(w, w.cities[0]);
  assert.deepEqual({ ...a, log: a.log.length }, { ...b, log: b.log.length });
});

test('the founding site is on land and the hall is reachable', () => {
  const w = createWorld({ seed: 3 });
  const { hall } = w.cities[0];
  assert.notEqual(w.map.tile[hall.y * w.map.w + hall.x], T.WATER);
  const v = w.villagers[0];
  assert.ok(bfs(w, Math.floor(v.x), Math.floor(v.y), (x, y) => x === hall.x && y === hall.y));
});

for (const seed of [1, 2, 3, 4, 5]) {
  test(`seed ${seed}: grows to a town within 12 minutes, stocks stay within 0..cap`, () => {
    const w = createWorld({ seed });
    const city = w.cities[0];
    let townAt = null;
    for (let s = 1; s <= 12 * 60; s++) {
      stepWorld(w, 1);
      for (const k of ['food', 'wood', 'stone']) {
        assert.ok(city.res[k] >= 0, `${k} negative at ${s}s`);
        assert.ok(city.res[k] <= storageCap(city), `${k} over cap at ${s}s`);
      }
      if (townAt === null && city.level >= 1) townAt = s;
    }
    const st = cityStats(w, city);
    assert.ok(townAt !== null, `still a ${LEVELS[city.level].key}: ${JSON.stringify({ pop: st.pop, houses: st.houses })}`);
    assert.ok(st.houses >= 6);
    assert.equal(st.died, 0);
  });
}

test('buildings are solid: no villager ever stands inside one (5 seeds x 10 min)', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const w = createWorld({ seed });
    for (let t = 0; t < 6000; t++) {
      stepWorld(w, 0.1);
      for (const v of w.villagers) {
        const i = Math.floor(v.y) * w.map.w + Math.floor(v.x);
        assert.equal(w.occ[i], 0, `seed ${seed} t ${t}: ${v.name} (${v.phase}) inside building ${w.occ[i]}`);
        for (const [px, py] of v.path) assert.equal(w.occ[py * w.map.w + px], 0, `seed ${seed}: path through a building`);
      }
    }
  }
});

test('day and night: no work after dark, everyone in bed in the small hours (3 days)', () => {
  const w = createWorld({ seed: 2 });
  let asleep = 0;
  for (let t = 0; t < 3600; t++) {
    stepWorld(w, 0.1);
    const { hour } = clock(w);
    const night = hour >= HOURS.bed || hour < HOURS.wake;
    for (const v of w.villagers) {
      if (night) assert.ok(!['working', 'toWork'].includes(v.phase), `${v.name} works at ${hour.toFixed(1)}h`);
      if (hour >= 1 && hour < 4) assert.ok(['sleep', 'toBed'].includes(v.phase), `${v.name} is ${v.phase} at ${hour.toFixed(1)}h`);
      if (v.phase === 'sleep') asleep++;
    }
  }
  assert.ok(asleep > 0);
});

test('people walk under the trees, not through boulders', () => {
  const w = createWorld({ seed: 4 });
  const m = w.map;
  const tile = (t) => { const i = m.tile.findIndex((x, k) => x === t && m.amount[k] > 0); return [i % m.w, Math.floor(i / m.w)]; };
  assert.equal(isWalkable(w, ...tile(T.FOREST)), true);
  assert.equal(isWalkable(w, ...tile(T.STONE)), false);
  let underTrees = 0;
  for (let t = 0; t < 3000; t++) {
    stepWorld(w, 0.1);
    for (const v of w.villagers) {
      const k = Math.floor(v.y) * m.w + Math.floor(v.x);
      if (m.tile[k] === T.FOREST && m.amount[k] > 0) underTrees++;
      assert.ok(!(m.tile[k] === T.STONE && m.amount[k] > 0), 'inside a boulder');
    }
  }
  assert.ok(underTrees > 0);
});
