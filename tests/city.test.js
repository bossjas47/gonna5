import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, drainEvents, cityStats, storageCap, maxStorehouses, BUILDINGS, LEVELS, bfs, clock, isWalkable, isChild, isElder, ELDER_DAYS, HOURS, DAY, TICK, wallRing, CARAVAN, FOREST, LAYOUT, FIELDS, NO_WORK_WAIT } from '../src/rules/city.js';
import { T } from '../src/rules/mapgen.js';

const run = (seed, minutes) => {
  const w = createWorld({ seed });
  for (let i = 0; i < minutes * 60; i++) stepWorld(w, 1);
  return w;
};

test('same seed, same city history', () => {
  const v = run(7, 5);
  const a = cityStats(v, v.cities[0]);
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
    assert.ok(!city.log.some((e) => e.type === 'hunger' || /อดอาหาร/.test(e.text)), 'nobody went hungry'); // bears may kill
  });
}

test('buildings are solid: no villager ever stands inside one (5 seeds x 10 min)', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const w = createWorld({ seed });
    for (let t = 0; t < 6000; t++) {
      stepWorld(w, 0.1);
      for (const v of w.villagers) {
        const i = Math.floor(v.y) * w.map.w + Math.floor(v.x);
        const free = (j) => w.occ[j] === 0 || w.gates.has(j); // a town gate is the one building you walk through
        assert.ok(free(i), `seed ${seed} t ${t}: ${v.name} (${v.phase}) inside building ${w.occ[i]}`);
        for (const [px, py] of v.path) assert.ok(free(py * w.map.w + px), `seed ${seed}: path through a building`);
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

test('children play until they grow up, then work', () => {
  const w = createWorld({ seed: 3 });
  const c = w.cities[0];
  const seen = new Map(); // id -> worked as a child?
  let grown = 0;
  for (let t = 0; t < DAY * 8; t += TICK) {
    stepWorld(w, TICK);
    for (const v of w.villagers) {
      if (isChild(v)) {
        assert.equal(v.job, 'idle', `${v.name} works at ${v.ageDays} days`);
        seen.set(v.id, false);
      } else if (seen.has(v.id) && v.job !== 'idle') seen.set(v.id, true);
    }
    grown += drainEvents(w).filter((e) => e.type === 'grown').length;
    assert.ok(!isChild(w.villagers.find((v) => v.id === c.leaderId)) || w.villagers.every(isChild));
  }
  assert.ok(seen.size > 0, 'someone was born');
  assert.ok(grown > 0, 'someone grew up');
  assert.ok([...seen.values()].some(Boolean), 'a grown child took a job');
  assert.equal(cityStats(w, c).children, w.villagers.filter(isChild).length);
});

test('traits steer job choice', () => {
  const picks = {};
  for (const seed of [1, 2, 3]) {
    const w = createWorld({ seed });
    const prev = new Map();
    for (let t = 0; t < DAY * 10; t += TICK) {
      stepWorld(w, TICK);
      for (const v of w.villagers) {
        if (v.phase === 'toWork' && prev.get(v.id) !== 'toWork') {
          const a = (picks[v.trait] ??= { wood: 0, stone: 0, food: 0, build: 0, n: 0 });
          a[v.job] += 1;
          a.n += 1;
        }
        prev.set(v.id, v.phase);
      }
    }
  }
  const share = (trait, job) => picks[trait][job] / picks[trait].n;
  const others = (job, trait) => Object.keys(picks).filter((k) => k !== trait).map((k) => share(k, job));
  assert.ok(share('ใจดี', 'food') > Math.max(...others('food', 'ใจดี')), 'kind people gather the most food');
  assert.ok(share('กล้าหาญ', 'stone') > Math.max(...others('stone', 'กล้าหาญ')), 'brave people dig the most stone');
  assert.ok(share('ตระหนี่', 'wood') > Math.max(...others('wood', 'ตระหนี่')), 'frugal people cut the most wood');
  assert.ok(share('ฉลาด', 'build') > Math.max(...others('build', 'ฉลาด')), 'clever people build the most');
});

test('people die of old age, the city carries on and picks a new leader', () => {
  const w = createWorld({ seed: 2 });
  const c = w.cities[0];
  const leader = w.villagers.find((v) => v.id === c.leaderId);
  for (const v of w.villagers) v.ageDays = v.lifespan - (v === leader ? 1 : 2); // the leader goes first
  const events = [];
  for (let t = 0; t < DAY * 3; t += TICK) {
    stepWorld(w, TICK);
    events.push(...drainEvents(w));
    for (const v of w.villagers) assert.ok(v.ageDays < v.lifespan, `${v.name} outlived ${v.lifespan} days`);
  }
  const old = events.filter((e) => e.type === 'death' && e.text.includes('ชรา'));
  assert.ok(old.length >= 1 && old[0].text.startsWith(leader.name), 'the leader dies first');
  const i = events.indexOf(old[0]);
  assert.equal(events[i + 1]?.type, 'leader', 'a new leader is named right after');
  assert.ok(w.villagers.length >= 1, 'the last villager is spared');
  assert.ok(w.villagers.some((v) => v.id === c.leaderId));
  assert.equal(cityStats(w, c).died, old.length);
});

test('the old walk slower', () => {
  const pace = (ageDays) => {
    const w = createWorld({ seed: 1 });
    const v = w.villagers[0];
    v.ageDays = ageDays;
    v.x = Math.floor(v.x) + 0.5;
    v.y = Math.floor(v.y) + 0.5;
    const sx = Math.floor(v.x), sy = Math.floor(v.y);
    const path = bfs(w, sx, sy, (x, y) => Math.abs(x - sx) + Math.abs(y - sy) >= 6, 20).path;
    // walk the same path (same seed, same start), counting ticks
    let ticks = 0;
    v.phase = 'stroll';
    v.path = path.slice(1);
    while (v.path.length && ticks < 500) {
      stepWorld(w, TICK);
      ticks++;
    }
    return { ticks, elder: isElder(v) };
  };
  const young = pace(20), old = pace(ELDER_DAYS);
  assert.ok(!young.elder && old.elder);
  assert.ok(old.ticks > young.ticks * 1.3, `old ${old.ticks} ticks vs young ${young.ticks}`);
});

test('a full store makes the city build a storehouse, which raises the cap', () => {
  const w = createWorld({ seed: 4 });
  const c = w.cities[0];
  const cap0 = storageCap(c);
  c.res.wood = cap0; // full of wood, plenty of stone to pay with
  c.res.stone = 50;
  let planned = false;
  for (let t = 0; t < DAY * 2 && !c.buildings.some((b) => b.type === 'storehouse' && b.done); t += TICK) {
    stepWorld(w, TICK);
    planned ||= c.buildings.some((b) => b.type === 'storehouse');
  }
  assert.ok(planned, 'a storehouse was planned');
  assert.ok(c.buildings.some((b) => b.type === 'storehouse' && b.done), 'and finished within 2 days');
  assert.equal(storageCap(c), cap0 + BUILDINGS.storehouse.storage * c.buildings.filter((b) => b.type === 'storehouse' && b.done).length);
});

test('storehouses stop at the per-level limit', () => {
  const w = createWorld({ seed: 1 });
  const c = w.cities[0];
  for (let t = 0; t < DAY * 20; t += TICK) {
    stepWorld(w, TICK);
    assert.ok(c.buildings.filter((b) => b.type === 'storehouse').length <= maxStorehouses(c));
  }
  assert.ok(c.buildings.some((b) => b.type === 'storehouse'));
});

test('the town walls itself in: 4 gates you walk through, towers on the corners, a solid wall, then a wider ring for the city', () => {
  const w = createWorld({ seed: 1 });
  const c = w.cities[0];
  const ring = (lvl) => c.buildings.filter((b) => BUILDINGS[b.type].wall && Math.max(Math.abs(b.x - c.hall.x), Math.abs(b.y - c.hall.y)) === LEVELS[lvl].radius);
  let townRing = null;
  for (let t = 0; t < DAY * 30 && c.level < 2; t += TICK) {
    stepWorld(w, TICK);
    for (const v of w.villagers) {
      const i = Math.floor(v.y) * w.map.w + Math.floor(v.x);
      assert.ok(!w.occ[i] || w.gates.has(i), `${v.name} stands in a wall`);
    }
    if (c.level === 1 && !townRing) {
      const pieces = ring(1);
      const plan = wallRing(w, c);
      if (pieces.length && pieces.length === plan.length && pieces.every((b) => b.done)) townRing = { pieces, plan };
    }
  }
  assert.ok(townRing, 'the town finished its wall ring');
  const { pieces, plan } = townRing;
  // one gate per side of the ring that is on the map (seed 1's town sits near the east edge: 3 gates)
  const gates = pieces.filter((b) => b.type === 'gate');
  assert.equal(gates.length, plan.filter((p) => p.type === 'gate').length);
  assert.ok(gates.length >= 3 && gates.length <= 4, `${gates.length} gates`);
  for (const side of [(b) => b.y - c.hall.y === -7, (b) => b.y - c.hall.y === 7, (b) => b.x - c.hall.x === -7, (b) => b.x - c.hall.x === 7]) {
    assert.ok(gates.filter(side).length <= 1, 'at most one gate a side');
  }
  // a corner on water or rock gets no tower
  assert.equal(pieces.filter((b) => b.type === 'tower').length, plan.filter((p) => p.type === 'tower').length);
  for (const b of pieces) assert.equal(b.type === 'tower', Math.abs(b.x - c.hall.x) === 7 && Math.abs(b.y - c.hall.y) === 7);
  assert.equal(c.level, 2, 'and still became a city within 30 days');
  assert.equal(ring(1).length, 0, 'the old ring came down');
  for (let t = 0; t < DAY * 8; t += TICK) stepWorld(w, TICK);
  const cityRing = ring(2);
  assert.ok(cityRing.length > 0, 'a new ring at radius 10');
  for (const b of cityRing.filter((b) => b.done)) {
    assert.equal(isWalkable(w, b.x, b.y), b.type === 'gate', `${b.type} at ${b.x},${b.y}`);
  }
});

test('a stone church goes up once the city is a town and makes people happier', () => {
  const w = createWorld({ seed: 2 });
  const c = w.cities[0];
  for (let t = 0; t < DAY * 16 && !c.buildings.some((b) => b.type === 'church' && b.done); t += TICK) stepWorld(w, TICK);
  assert.equal(c.buildings.filter((b) => b.type === 'church').length, 1);
  assert.ok(cityStats(w, c).church, 'built within 16 days');
});

test('a merchant caravan walks in, buys the surplus for gold and leaves', () => {
  const w = createWorld({ seed: 1 });
  const c = w.cities[0];
  for (let t = 0; t < DAY * 20 && !c.buildings.some((b) => b.type === 'market' && b.done); t += TICK) stepWorld(w, TICK);
  assert.ok(c.buildings.some((b) => b.type === 'market' && b.done), 'a market by day 20');
  c.nextCaravan = w.day; // due now
  c.res.wood = storageCap(c); // a full store of wood to sell
  let traded = null;
  let seen = false;
  for (let t = 0; t < DAY * 2; t += TICK) {
    if (!traded) c.res.wood = storageCap(c); // the store stays full until it comes (builders draw on it meanwhile)
    const gold = c.res.gold, wood = c.res.wood;
    stepWorld(w, TICK);
    seen ||= w.caravans.length > 0;
    const e = drainEvents(w).find((e) => e.type === 'trade');
    if (e) traded = { e, gold: c.res.gold - gold, wood: wood - c.res.wood, left: c.res.wood };
    if (traded && !w.caravans.length) break;
  }
  assert.ok(seen, 'a caravan came');
  assert.ok(traded, 'it traded');
  assert.ok(traded.wood > 0 && traded.wood <= CARAVAN.max, `sold ${traded.wood} wood`);
  assert.ok(traded.gold >= traded.wood * CARAVAN.price.wood, `for ${traded.gold} gold`);
  assert.ok(traded.left >= Math.floor(storageCap(c) * CARAVAN.keep) - 1, 'keeps half the store');
  assert.equal(w.caravans.length, 0, 'and left');
});

test('felled forest grows back: trees sow saplings outside the towns, a sapling becomes a tree', () => {
  const w = createWorld({ seed: 3 });
  const c = w.cities[0];
  const m = w.map;
  // clear every tree near the town, keep the ones far away
  const far = (i) => Math.max(Math.abs((i % m.w) - c.hall.x), Math.abs(((i / m.w) | 0) - c.hall.y)) > 16;
  for (let i = 0; i < m.w * m.h; i++) if (m.tile[i] === T.FOREST && !far(i)) { m.tile[i] = T.GRASS; m.amount[i] = 0; }
  const sown = new Set();
  let grown = 0;
  for (let t = 0; t < DAY * 8; t += TICK) {
    stepWorld(w, TICK);
    for (const [i] of w.saplings) {
      if (sown.has(i)) continue;
      sown.add(i);
      const x = i % m.w, y = (i / m.w) | 0;
      assert.ok(Math.max(Math.abs(x - c.hall.x), Math.abs(y - c.hall.y)) > LEVELS[c.level].radius + 1, 'never inside the town');
    }
    for (const i of sown) if (!w.saplings.has(i) && m.tile[i] === T.FOREST && m.amount[i] > 0) grown++, sown.delete(i);
  }
  assert.ok(grown > 0, 'saplings grew into trees');
});

test('foresters plant just outside the territory when the trees nearby run low', () => {
  const w = createWorld({ seed: 1 });
  const c = w.cities[0];
  const m = w.map;
  for (let i = 0; i < m.w * m.h; i++) if (m.tile[i] === T.FOREST) { m.tile[i] = T.GRASS; m.amount[i] = 0; } // a bare map
  let planters = 0;
  for (let t = 0; t < DAY * 3; t += TICK) {
    stepWorld(w, TICK);
    planters = Math.max(planters, w.villagers.filter((v) => v.job === 'plant').length);
    assert.equal(c.res.plant, undefined, 'a sapling is never banked as a resource');
  }
  assert.ok(planters >= 1, 'someone took up planting');
  assert.ok(planters <= 1 + Math.floor(w.villagers.length / FOREST.perPlanters), 'within the cap');
  const r = LEVELS[c.level].radius;
  assert.ok(w.saplings.size >= 5, `${w.saplings.size} saplings planted`);
  for (const [i] of w.saplings) {
    const d = Math.max(Math.abs((i % m.w) - c.hall.x), Math.abs(((i / m.w) | 0) - c.hall.y));
    assert.ok(d > r + 1 && d <= r + FOREST.plantBand, `planted at ring ${d}`);
  }
});

test('the wall never shuts people off from the hall (seed 5 has a pocket between rocks and the ring)', () => {
  const w = createWorld({ seed: 5 });
  const c = w.cities[0];
  const h = c.hall;
  for (let d = 1; d <= 20; d++) {
    for (let t = 0; t < DAY; t += TICK) stepWorld(w, TICK);
    for (const v of w.villagers) {
      if (v.phase === 'sleep') continue;
      const home = bfs(w, Math.floor(v.x), Math.floor(v.y), (x, y) => Math.abs(x - h.x) <= 1 && Math.abs(y - h.y) <= 1, 400);
      assert.ok(home, `day ${d}: ${v.name} at ${Math.floor(v.x) - h.x},${Math.floor(v.y) - h.y} cannot get back to the hall`);
    }
  }
  assert.ok(c.level >= 1 && c.buildings.some((b) => b.type === 'wall'), 'the wall went up');
});

test('the planner lays the town out: houses on a street grid, fields in strips along a row', () => {
  const w = createWorld({ seed: 3, size: 160, cities: 3 });
  for (let t = 0; t < DAY * 30; t += 0.25) stepWorld(w, 0.25);
  for (const c of w.cities) {
    const { x: hx, y: hy } = c.hall;
    const houses = c.buildings.filter((b) => b.type === 'house');
    const onGrid = houses.filter((b) => (b.x - hx) % LAYOUT.grid === 0 && (b.y - hy) % LAYOUT.grid === 0);
    assert.ok(onGrid.length >= houses.length * 0.8, `${c.name}: ${onGrid.length}/${houses.length} houses on the grid`);
    const fields = c.buildings.filter((b) => FIELDS.has(b.type));
    const inStrip = fields.filter((b) => fields.some((o) => o !== b && o.y === b.y && Math.abs(o.x - b.x) === 1));
    if (fields.length >= 3) assert.ok(inStrip.length >= fields.length / 2, `${c.name}: ${inStrip.length}/${fields.length} fields in strips`);
  }
});

test('a town with no stone in reach stops searching for it for a while (a failed search walks the whole radius)', () => {
  const w = createWorld({ seed: 4 });
  const c = w.cities[0];
  const m = w.map;
  for (let i = 0; i < m.tile.length; i++) if (m.tile[i] === T.STONE) m.tile[i] = T.GRASS; // no stone anywhere
  c.res.stone = 0;
  for (let t = 0; t < DAY * 0.5; t += 0.25) stepWorld(w, 0.25);
  assert.ok(c.noWork?.stone > w.time - NO_WORK_WAIT.stone, 'the failure is remembered');
  assert.ok(c.noWork.stone <= w.time + NO_WORK_WAIT.stone);
  assert.ok(!w.villagers.some((v) => v.job === 'stone'));
});
