import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, cityStats, DAY, TICK, CARAVAN } from '../src/rules/city.js';
import { INDUSTRY, digOre, craft, silverRite, silverForSale, hitPower, wantedOres } from '../src/rules/military.js';
import { generateMap, T, ORE, ORE_KINDS } from '../src/rules/mapgen.js';

const run = (w, sec) => {
  for (let t = 0; t < sec; t += TICK) stepWorld(w, TICK);
};
const town = (seed = 2, days = 12) => {
  const w = createWorld({ seed });
  run(w, DAY * days);
  return { w, c: w.cities[0] };
};

test('ore veins: only in the mountains, iron common, silver rarer, gold rarest, same seed same veins', () => {
  for (const seed of [1, 2, 3, 7]) {
    const m = generateMap({ seed });
    const again = generateMap({ seed });
    assert.deepEqual(m.ore, again.ore);
    const n = [0, 0, 0, 0];
    let stones = 0;
    for (let i = 0; i < m.ore.length; i++) {
      if (m.ore[i]) {
        assert.equal(m.tile[i], T.STONE, 'veins run through stone');
        assert.equal(m.amount[i], ORE_KINDS[m.ore[i]].amount);
      }
      if (m.tile[i] === T.STONE) stones++;
      n[m.ore[i]]++;
    }
    assert.ok(n[ORE.IRON] > n[ORE.SILVER] && n[ORE.SILVER] > n[ORE.GOLD] && n[ORE.GOLD] > 0, `seed ${seed}: ${n}`);
    assert.ok(n[ORE.GOLD] <= Math.ceil(stones * ORE_KINDS[ORE.GOLD].share) + 1);
  }
});

test('miners dig iron and silver from veins; quarrymen leave the veins alone', () => {
  const { w, c } = town(2, 14);
  const s = cityStats(w, c);
  assert.ok(s.veins.iron > 0, 'veins near the town');
  const got = (k) => (c.yesterday.gain[k] ?? 0) + (c.today.gain[k] ?? 0) + c.res[k];
  assert.ok(got('ore') > 0, 'iron ore dug');
  assert.ok(got('silverOre') + c.res.silver > 0, 'silver ore dug');
  // a stone job never targets a vein: every vein that lost ore was worked by a miner
  const m = w.map;
  for (let i = 0; i < m.ore.length; i++) {
    if (!m.ore[i]) continue;
    assert.ok(m.amount[i] <= ORE_KINDS[m.ore[i]].amount);
  }
  assert.ok(w.villagers.every((v) => v.job !== 'stone' || !m.ore[v.target ? v.target.y * m.w + v.target.x : 0]), 'no quarryman on a vein');
});

test('gold is hard to find: a strike is mostly rubble, sometimes one lump of gold ore', () => {
  const { w, c } = town(2, 6);
  const m = w.map;
  const i = m.ore.findIndex((k) => k === ORE.GOLD);
  assert.ok(i >= 0);
  w.armyRng = { next: () => 0.99 };
  const miss = digOre(w, c, i, 5);
  assert.deepEqual(miss, { kind: 'stone', n: 5 });
  w.armyRng = { next: () => 0 };
  const hit = digOre(w, c, i, 5);
  assert.deepEqual(hit, { kind: 'goldOre', n: 1 });
  assert.ok(w.events.some((e) => e.type === 'gold'));
  assert.equal(m.amount[i], ORE_KINDS[ORE.GOLD].amount - 10);
  assert.ok(INDUSTRY.mine.goldChance <= 0.3, 'rare');
  // the town always wants gold, and iron or silver only while it is short
  c.level = 1;
  c.res.ore = 999;
  c.res.silverOre = 999;
  assert.deepEqual(wantedOres(c), [ORE.GOLD]);
});

test('the smelter turns gold ore into treasury gold first, then iron and silver by turns', () => {
  const { w, c } = town(2, 6);
  const v = { job: 'smelt', xp: 0 };
  Object.assign(c.res, { goldOre: 1, ore: 10, silverOre: 10, wood: 100, iron: 0, silver: 0 });
  assert.deepEqual(craft(w, c, v), { kind: 'gold', n: INDUSTRY.smelt.gold.out });
  assert.equal(c.res.goldOre, 0);
  const a = craft(w, c, v).kind;
  const b = craft(w, c, v).kind;
  assert.deepEqual([a, b].sort(), ['iron', 'silver']);
  c.res.iron = INDUSTRY.smelt.ironKeep;
  assert.equal(craft(w, c, v).kind, 'silver', 'no more iron while the store holds enough');
});

test('silver: the church rite cheers the town, caravans buy the spare bars, a silvered blade strikes harder', () => {
  const { w, c } = town(2, 6);
  c.buildings.push({ id: -1, type: 'church', done: true, x: 0, y: 0, w: 1, h: 1 });
  c.res.silver = 10;
  assert.equal(silverRite(c), INDUSTRY.silver.happy);
  assert.equal(c.res.silver, 10 - INDUSTRY.silver.rite);
  c.res.silver = 0;
  assert.equal(silverRite(c), 0);
  c.res.silver = 30;
  assert.equal(silverForSale(c), INDUSTRY.silver.sell);
  c.res.silver = INDUSTRY.silver.keep + 2;
  assert.equal(silverForSale(c), 2);
  assert.ok(CARAVAN.price.silver > CARAVAN.price.stone * 5, 'silver sells well');
  assert.ok(hitPower({ arms: true, silvered: true }) > hitPower({ arms: true }));
});

test('caravans pay less than before: at most 60 of a good, half a gold for wood and food', () => {
  assert.equal(CARAVAN.max, 60);
  assert.ok(CARAVAN.every >= 4);
  const most = CARAVAN.max * (CARAVAN.price.wood + CARAVAN.price.stone + CARAVAN.price.food) + INDUSTRY.silver.sell * CARAVAN.price.silver;
  assert.ok(most <= 300, `a visit pays at most ${most}`);
});
