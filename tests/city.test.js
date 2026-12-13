import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, cityStats, storageCap, LEVELS, bfs } from '../src/rules/city.js';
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
