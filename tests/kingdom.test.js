import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, DAY, buyFor, MARKET, SITE, cityStats } from '../src/rules/city.js';
import { setDraft, soldiersOf, orderSoldiers, COMBAT } from '../src/rules/military.js';
import { declareWar, offerPeace, makePeace, relation, sendGift, govern, DIPLO, KINGDOM } from '../src/rules/kingdom.js';
import { atWar } from '../src/rules/naval.js';
import { revealAll } from '../src/rules/fog.js';

const run = (w, days, until) => {
  for (let t = 0; t < days * DAY; t += 2) {
    stepWorld(w, 2);
    if (until?.()) return true;
  }
  return false;
};

/** Two towns on seed 3, both with an army of `n`. */
function armies(n, ai = false) {
  const w = createWorld({ seed: 3, cities: 2, ai });
  run(w, 7);
  for (const c of w.cities) {
    c.res.gold += 2000;
    c.res.wood += 300;
    c.res.stone += 100;
    setDraft(w, c, { target: n, mode: 'draft' });
  }
  assert.ok(run(w, 8, () => w.cities.every((c) => soldiersOf(w, c).length >= n)), 'both armies raised');
  return { w, c: w.cities[0], o: w.cities[1] };
}

test('buying: a town short of stone buys it with spare gold, dearer without a market; never below the reserve', () => {
  const w = createWorld({ seed: 3, ai: false });
  const c = w.cities[0];
  c.res.stone = 0;
  c.res.gold = 500;
  assert.ok(buyFor(w, c, { stone: 20 }));
  assert.equal(c.res.stone, 20);
  assert.equal(c.res.gold, 500 - Math.ceil(20 * MARKET.buy.stone * MARKET.noMarket));
  c.res.stone = 0;
  c.res.gold = MARKET.reserve + 10;
  assert.ok(!buyFor(w, c, { stone: 20 }), 'only the gold above the reserve is spent');
  assert.equal(c.res.stone, 0);
});

test('a construction site nobody can reach is given up after SITE.stall seconds, half the cost back', () => {
  const w = createWorld({ seed: 3, w: 96, h: 96, ai: false });
  const c = w.cities[0];
  run(w, 1);
  const far = { id: w.nextId++, type: 'house', x: c.hall.x < 48 ? 92 : 3, y: c.hall.y < 48 ? 92 : 3, w: 1, h: 1, done: false, progress: 0 };
  for (const b of c.buildings.filter((b) => !b.done)) c.buildings.splice(c.buildings.indexOf(b), 1);
  c.buildings.unshift(far);
  w.occ[far.y * w.map.w + far.x] = far.id;
  const wood = c.res.wood;
  assert.ok(run(w, 4, () => !c.buildings.includes(far)), 'given up');
  assert.ok(c.res.wood >= wood + 15 - 1 || c.res.wood >= 15, 'refund');
  assert.ok(c.log.some((l) => /ยกเลิกการสร้าง/.test(l.text)));
  assert.ok(c.skip.get(`${far.x},${far.y}`) > w.day, 'the spot is skipped for a while');
});

test('governor: a sim town keeps an army and orders ships of its own; the human town is left alone', () => {
  const w = createWorld({ seed: 3, cities: 2 });
  run(w, 14);
  const [me, sim] = w.cities;
  assert.ok(sim.level >= 1);
  assert.ok((sim.army?.target ?? 0) >= KINGDOM.army.min, 'drafts');
  assert.equal(me.army?.target ?? 0, 0, 'the human decides for their own town');
  govern(w, me);
  assert.equal(me.army?.target ?? 0, 0);
});

test('war: soldiers of towns at war fight on sight and the dead count as losses; at peace they leave each other alone', () => {
  const { w, c, o } = armies(4);
  const [a] = soldiersOf(w, c), [b] = soldiersOf(w, o);
  b.x = a.x + 0.8;
  b.y = a.y;
  run(w, 0.2);
  assert.equal(a.hp, a.maxHp, 'at peace: no blows');
  assert.equal(declareWar(w, o, c), '');
  assert.ok(atWar(w, 1, 0));
  assert.match(declareWar(w, o, c), /อยู่แล้ว/);
  const before = soldiersOf(w, c).length + soldiersOf(w, o).length;
  for (const v of soldiersOf(w, o)) { v.x = c.hall.x + 0.5; v.y = c.hall.y + 2.5; }
  assert.ok(run(w, 2, () => soldiersOf(w, c).length + soldiersOf(w, o).length < before), 'someone fell');
  const war = relation(w, c, o).war;
  assert.ok(war.losses[0] + war.losses[1] >= 1);
});

test('war: an expedition marches on an undefended town, plunders its hall and brings the loot home', () => {
  const { w, c, o } = armies(6);
  setDraft(w, c, { target: 0 });
  run(w, 0.1);
  assert.equal(soldiersOf(w, c).length, 0);
  declareWar(w, o, c);
  const ids = soldiersOf(w, o).map((v) => v.id);
  assert.ok(orderSoldiers(w, o, ids, { kind: 'attack', cityId: c.id }) >= 6);
  assert.ok(run(w, 4, () => c.log.some((l) => /ปล้น/.test(l.text))), 'plundered');
  assert.ok(relation(w, c, o).war.plunder[1] > 0, 'the war counts the plunder');
  assert.ok(o.log.some((l) => /ปล้น/.test(l.text)));
  assert.ok(run(w, 4, () => soldiersOf(w, o).every((v) => v.order.kind === 'guard')), 'back home');
});

test('peace: offered by the human after the first days, a truce follows; tribute from the side that did worse', () => {
  const { w, c, o } = armies(4);
  for (const v of [...soldiersOf(w, c), ...soldiersOf(w, o)]) v.arms = null; // even strength: neither side is winning outright
  declareWar(w, c, o);
  assert.match(offerPeace(w, c, o), /ปฏิเสธ/, 'too early');
  w.day += DIPLO.war.minDays; // (the clock itself is not moved: only the war's age matters here)
  relation(w, c, o).war.losses[0] = 3; // we did worse
  const gold = c.res.gold;
  assert.equal(offerPeace(w, c, o), '');
  assert.ok(!atWar(w, 0, 1));
  assert.ok(c.res.gold < gold, 'tribute paid');
  assert.match(declareWar(w, c, o), /สงบศึก/);
  assert.equal(cityStats(w, o, c).diplomacy.status, 'truce');
  assert.equal(cityStats(w, c, c).diplomacy, null);
});

test('gifts raise the opinion; sim towns decide war only when they hate a weaker town and can walk there', () => {
  const { w, c, o } = armies(4, true);
  const rel = relation(w, c, o);
  rel.opinion = -30;
  assert.equal(sendGift(w, c, o, KINGDOM.gift.gold), '');
  assert.ok(rel.opinion > -30);
  makePeace(w, c, o); // no-op at peace
  assert.equal(w.wars.length, 0);
  // the sim town grows its army while it hates us, then declares
  rel.opinion = -100;
  const fierce = w.villagers.find((v) => v.id === o.leaderId);
  fierce.trait = 'กล้าหาญ';
  setDraft(w, c, { target: 0 });
  const ok = run(w, 25, () => w.wars.length > 0);
  assert.ok(ok, 'war declared');
  assert.ok(o.log.some((l) => /ประกาศสงคราม/.test(l.text)));
  assert.ok(COMBAT.sight > 0);
});

test('panel: one\'s own town lists the towns met (only once their hall was seen), at war first', () => {
  const w = createWorld({ seed: 3, cities: 2, ai: false });
  const [c, o] = w.cities;
  assert.equal(cityStats(w, c, c).foreign.length, 0, 'the other hall is still in the fog');
  revealAll(w, c); // as with ?fog=0
  const before = cityStats(w, c, c).foreign;
  assert.equal(before.length, 1);
  assert.equal(before[0].status, 'peace');
  w.day = DIPLO.war.after;
  assert.equal(declareWar(w, c, o), '');
  const f = cityStats(w, c, c).foreign[0];
  assert.equal(f.id, o.id);
  assert.equal(f.status, 'war');
  assert.equal(cityStats(w, o, c).foreign, null, 'another player\'s panel has no list, only its own card');
  assert.equal(cityStats(w, o, c).diplomacy.status, 'war');
});
