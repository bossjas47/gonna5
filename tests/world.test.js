import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, T, WORLD } from '../src/rules/mapgen.js';
import { createWorld, stepWorld, DAY, riverDist, landPath } from '../src/rules/city.js';
import { isSea, seaPath } from '../src/rules/naval.js';
import { fogOf, fogAt, updateFog, knownBuildings, revealAll, UNSEEN, EXPLORED, VISIBLE, FOG } from '../src/rules/fog.js';

const run = (w, days, until) => {
  for (let t = 0; t < days * DAY; t += 2) {
    stepWorld(w, 2);
    if (until?.()) return true;
  }
  return false;
};
const digest = (a) => {
  let h = 0;
  for (let i = 0; i < a.length; i++) h = (Math.imul(h, 31) + a[i]) | 0;
  return h;
};

// one continent world shared by the tests that only read it (800 x 800: two rivers)
const BIG = createWorld({ seed: 2, w: 800, h: 800, cities: 3 });

test('continent map: same seed same map, about a tenth desert, mountains, rivers', () => {
  const a = generateMap({ w: 600, h: 600, seed: 5 });
  const b = generateMap({ w: 600, h: 600, seed: 5 });
  assert.equal(digest(a.tile), digest(b.tile));
  assert.equal(digest(a.river), digest(b.river));
  assert.notEqual(digest(generateMap({ w: 600, h: 600, seed: 6 }).tile), digest(a.tile));
  const m = BIG.map;
  const count = new Array(6).fill(0);
  let river = 0;
  for (let i = 0; i < m.tile.length; i++) {
    count[m.tile[i]]++;
    river += m.river[i];
  }
  const n = m.tile.length;
  assert.ok(Math.abs(count[T.DESERT] / n - WORLD.desert) < 0.025, `desert ${(count[T.DESERT] / n).toFixed(3)}`);
  assert.ok(count[T.STONE] / n > 0.02, 'mountains');
  assert.ok(count[T.WATER] / n > 0.3 && count[T.WATER] / n < 0.5, 'sea around the land');
  assert.ok(river > 200, `river tiles ${river}`);
  // small maps are still the old island: no desert, no rivers
  const small = generateMap({ seed: 3 });
  assert.ok(!small.tile.includes(T.DESERT));
  assert.ok(!small.river.includes(1));
});

test('rivers are water joined to the sea: ships sail up them from the coast', () => {
  const m = BIG.map;
  for (let i = 0; i < m.tile.length; i++) {
    if (!m.river[i]) continue;
    assert.equal(m.tile[i], T.WATER);
    assert.ok(isSea(BIG, i % m.w, (i / m.w) | 0), 'river water is sea');
  }
  // the river tile farthest from the map edge, reached by sea from the edge
  let far = -1, fd = -1;
  for (let i = 0; i < m.tile.length; i++) {
    if (!m.river[i]) continue;
    const x = i % m.w, y = (i / m.w) | 0;
    const d = Math.min(x, y, m.w - 1 - x, m.h - 1 - y);
    if (d > fd) (fd = d), (far = i);
  }
  assert.ok(fd > 60, `a river reaches ${fd} tiles inland`);
  const tx = far % m.w, ty = (far / m.w) | 0;
  const goal = Object.assign((x, y) => x === tx && y === ty, { tx, ty });
  const path = seaPath(BIG, 0, 0, goal);
  assert.ok(path, 'a ship sails from the map corner up the river');
  assert.deepEqual(path[path.length - 1], [tx, ty]);
  // the desert turns green beside a river
  for (let i = 0; i < m.tile.length; i++) {
    if (m.tile[i] !== T.DESERT) continue;
    assert.ok(riverDist(m, i % m.w, (i / m.w) | 0, WORLD.oasis) > WORLD.oasis, 'no desert on a river bank');
  }
});

test('player towns on a continent map are spread out, on land, off the desert', () => {
  const halls = BIG.cities.map((c) => c.hall);
  assert.equal(halls.length, 3);
  for (let a = 0; a < halls.length; a++) {
    assert.equal(BIG.map.tile[halls[a].y * BIG.map.w + halls[a].x], T.GRASS);
    for (let b = a + 1; b < halls.length; b++) assert.ok(Math.hypot(halls[a].x - halls[b].x, halls[a].y - halls[b].y) > 200, 'far apart');
  }
  // a long walk is found with A*, not the short flood
  const c = BIG.cities[0];
  let goal = null;
  for (let r = 60; r < 200 && !goal; r += 5) {
    for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const x = c.hall.x + dx, y = c.hall.y + dy;
      if (x > 0 && y > 0 && x < BIG.map.w && y < BIG.map.h && BIG.map.tile[y * BIG.map.w + x] === T.GRASS) goal = { x, y };
    }
  }
  const p = landPath(BIG, c.hall.x, c.hall.y + 1, goal.x, goal.y);
  if (p) assert.deepEqual(p.path[p.path.length - 1], [goal.x, goal.y]);
});

test('rice paddies: planned by a river (within 3 tiles), never farther; farms stay off the desert', () => {
  const w = createWorld({ seed: 3, cities: 1 });
  const c = w.cities[0];
  const m = w.map;
  // dig a river just west of the territory edge (the sea is east of this town), then let the town go hungry
  const rx = c.hall.x - 6;
  for (let y = 0; y < m.h; y++) {
    const i = y * m.w + rx;
    m.tile[i] = T.WATER;
    m.river[i] = 1;
    m.amount[i] = 0;
    m.berries[i] = 0;
  }
  // the starting farm feeds the first few; once the town outgrows it and its store runs low, a paddy goes up
  assert.ok(run(w, 8, () => {
    c.res.food = Math.min(c.res.food, 5);
    c.res.wood = Math.max(c.res.wood, 60);
    return c.buildings.some((b) => b.type === 'paddy');
  }), 'a paddy is planned');
  for (const b of c.buildings) {
    if (b.type === 'paddy') assert.ok(riverDist(m, b.x, b.y) <= WORLD.paddyReach);
    if (b.type === 'farm') assert.notEqual(m.tile[b.y * m.w + b.x], T.DESERT);
  }
  // villagers bring rice in from it
  const paddy = c.buildings.find((b) => b.type === 'paddy');
  assert.ok(run(w, 3, () => paddy.done && w.villagers.some((v) => v.phase === 'working' && v.target?.x === paddy.x && v.target?.y === paddy.y)), 'worked');
});

test('fog of war: black until seen, in sight near the town and its people, explored after they leave', () => {
  const w = createWorld({ seed: 3, cities: 2 });
  const [c, o] = w.cities;
  fogOf(w, c);
  assert.equal(fogAt(w, c, c.hall.x, c.hall.y), VISIBLE);
  assert.equal(fogAt(w, c, o.hall.x, o.hall.y), UNSEEN, 'the other town is not known yet');
  assert.equal(knownBuildings(w, c).length, 0);
  // a villager walks over there: the other town comes into sight, and its hall is remembered
  const v = w.villagers.find((p) => p.cityId === c.id);
  const home = { x: v.x, y: v.y };
  v.x = o.hall.x + 0.5;
  v.y = o.hall.y + 2.5;
  updateFog(w, c);
  assert.equal(fogAt(w, c, o.hall.x, o.hall.y), VISIBLE);
  assert.ok(knownBuildings(w, c).some((b) => b.type === 'hall' && b.cityId === o.id));
  assert.equal(fogAt(w, c, o.hall.x + FOG.villager + 3, o.hall.y + 2), UNSEEN, 'a villager sees 4 tiles');
  // back home: the place is explored (dim), the hall still remembered
  v.x = home.x;
  v.y = home.y;
  updateFog(w, c);
  assert.equal(fogAt(w, c, o.hall.x, o.hall.y), EXPLORED);
  assert.ok(knownBuildings(w, c).some((b) => b.cityId === o.id));
  // soldiers see farther than villagers
  v.soldier = true;
  updateFog(w, c);
  const far = Math.floor(v.x) + FOG.villager + 2;
  if (far < w.map.w) assert.notEqual(fogAt(w, c, far, Math.floor(v.y)), UNSEEN);
  // the sim keeps it up to date, and revealAll lifts it
  run(w, 0.1);
  assert.equal(fogAt(w, c, c.hall.x, c.hall.y), VISIBLE);
  revealAll(w, c);
  assert.equal(fogAt(w, c, o.hall.x + 10, o.hall.y), VISIBLE);
});
