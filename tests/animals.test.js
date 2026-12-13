import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld, drainEvents, cityStats, DAY, TICK, LEVELS, isWalkable, isChild } from '../src/rules/city.js';
import { SPECIES, SPECIES_KEYS, ANIMAL, penCap, animalsEndOfDay, isYoungAnimal } from '../src/rules/animals.js';
import { T } from '../src/rules/mapgen.js';

const ring = (c, a) => Math.max(Math.abs(Math.floor(a.x) - c.hall.x), Math.abs(Math.floor(a.y) - c.hall.y));
const pens = (c) => c.buildings.filter((b) => b.type === 'pen');
const inPen = (w, b) => w.animals.filter((a) => a.penId === b.id && a.state !== 'wild');
const run = (w, days, each) => {
  for (let t = 0; t < DAY * days; t += TICK) {
    stepWorld(w, TICK);
    if (each && each(t) === false) break;
  }
};

test('wild herds of every kind start away from the town; bears in the forest; same seed, same herds', () => {
  const w = createWorld({ seed: 2 });
  const c = w.cities[0];
  for (const k of SPECIES_KEYS) assert.ok(w.animals.some((a) => a.species === k), `${k} on the map`);
  for (const a of w.animals) {
    assert.ok(ring(c, a) >= ANIMAL.wildAway + LEVELS[0].radius - 2, `${a.species} too close: ${ring(c, a)}`);
    if (a.species === 'bear') assert.equal(w.map.tile[a.home.y * w.map.w + a.home.x], T.FOREST);
  }
  const again = createWorld({ seed: 2 });
  assert.deepEqual(again.animals.map((a) => [a.species, a.x, a.y]), w.animals.map((a) => [a.species, a.x, a.y]));
});

test('herders lead wild animals into a pen outside the wall; pens breed, give milk or wool, and grow', () => {
  const w = createWorld({ seed: 2 });
  const c = w.cities[0];
  let led = 0;
  run(w, 20, () => {
    led = Math.max(led, w.animals.filter((a) => a.state === 'led').length);
    for (const v of w.villagers) {
      const i = Math.floor(v.y) * w.map.w + Math.floor(v.x);
      assert.ok(!w.occ[i] || w.gates.has(i), `${v.name} inside a building`);
      if (isChild(v)) assert.ok(v.job !== 'herd' && v.job !== 'hunt', 'children never herd or hunt');
    }
  });
  assert.ok(led > 0, 'someone led an animal home');
  assert.ok(pens(c).length >= 2, `${pens(c).length} pens`);
  for (const b of pens(c)) {
    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
      const d = Math.max(Math.abs(b.x + i - c.hall.x), Math.abs(b.y + j - c.hall.y));
      assert.ok(d >= ANIMAL.pen.ring[0] && d <= ANIMAL.pen.ring[1], `pen tile at ring ${d}`);
    }
    const here = inPen(w, b);
    assert.ok(here.length <= penCap(b), 'never over the pen capacity');
    for (const a of here) assert.equal(a.species, b.species);
    for (const a of here.filter((a) => a.state === 'penned')) {
      assert.ok(a.x >= b.x && a.x <= b.x + b.w && a.y >= b.y && a.y <= b.y + b.h, 'penned animals stay inside the fence');
    }
  }
  assert.ok(pens(c).some((b) => b.w * b.h > ANIMAL.pen.size ** 2), 'a full pen grew');
  assert.ok(w.animals.some((a) => a.penId && a.ageDays < ANIMAL.youngDays) || c.log.some((e) => e.type === 'animal'), 'young were born in a pen');
});

test('at day end grown animals in a pen give milk or wool, and pairs have young', () => {
  const w = createWorld({ seed: 2 });
  const c = w.cities[0];
  let pen = null;
  run(w, 20, () => {
    pen = pens(c).find((b) => b.done && Object.keys(SPECIES[b.species].product).length && inPen(w, b).filter((a) => !isYoungAnimal(a)).length >= 2);
    if (pen) return false;
  });
  assert.ok(pen, 'a pen of milk or wool animals');
  const [kind, per] = Object.entries(SPECIES[pen.species].product)[0];
  c.res[kind] = 0;
  c.today.gain[kind] = 0;
  for (const a of inPen(w, pen)) a.ageDays = ANIMAL.youngDays + 1; // all grown, so all can breed
  const adults = inPen(w, pen).length;
  const others = w.animals.filter((a) => a.penId === pen.id).length;
  w.animalRng.next = () => 0; // every pair breeds
  const otherPens = pens(c).filter((b) => b !== pen && b.done); // count this pen alone: other pens stand down for the day
  for (const b of otherPens) b.done = false;
  animalsEndOfDay(w);
  for (const b of otherPens) b.done = true;
  const market = c.buildings.some((b) => b.type === 'market' && b.done);
  const want = kind === 'gold' && !market ? 0 : per * adults; // wool only sells at a market
  assert.equal(c.today.gain[kind], want, `${kind} from ${adults} grown ${pen.species}`);
  const now = inPen(w, pen);
  assert.ok(now.length <= penCap(pen));
  if (others < penCap(pen) - 1) assert.ok(now.some((a) => a.ageDays === 0), 'young born');
});

test('hunters bring meat home when food runs low, and leave the last few of a wild kind', () => {
  const w = createWorld({ seed: 4 });
  const c = w.cities[0];
  let meat = 0;
  run(w, 6, () => {
    c.res.food = Math.min(c.res.food, 5); // keep the town hungry for meat
    for (const v of w.villagers) if (v.job === 'hunt' && v.carry?.kind === 'food') meat = Math.max(meat, v.carry.n);
  });
  assert.ok(meat >= 10, `a hunter carried ${meat} meat`);
  for (const k of SPECIES_KEYS) {
    if (SPECIES[k].hostile) continue;
    const wild = w.animals.filter((a) => a.species === k && a.state === 'wild').length;
    const start = createWorld({ seed: 4 }).animals.filter((a) => a.species === k).length;
    assert.ok(wild >= Math.min(start, ANIMAL.huntKeep) || wild === 0, `${k}: ${wild} left in the wild`);
  }
});

test('a bear mauls whoever comes close; the town gathers a posse and brings it down', () => {
  const w = createWorld({ seed: 1 });
  const c = w.cities[0];
  run(w, 0.3);
  // move a bear to the edge of town
  const bear = w.animals.find((a) => a.species === 'bear');
  let spot = null;
  for (let r = 4; r <= 6 && !spot; r++) {
    for (let dx = -r; dx <= r && !spot; dx++) if (isWalkable(w, c.hall.x + dx, c.hall.y + r)) spot = [c.hall.x + dx, c.hall.y + r];
  }
  bear.x = spot[0] + 0.5;
  bear.y = spot[1] + 0.5;
  bear.home = { x: spot[0], y: spot[1] };
  let posse = 0;
  const events = [];
  run(w, 1, () => {
    posse = Math.max(posse, w.villagers.filter((v) => v.posse).length);
    events.push(...drainEvents(w));
    if (!w.animals.includes(bear)) return false;
  });
  assert.ok(posse >= 2, `posse of ${posse}`);
  assert.ok(posse <= ANIMAL.bear.posse);
  assert.ok(events.some((e) => e.type === 'bear' && /ไล่ล่า/.test(e.text)), 'the town was warned');
  assert.ok(!w.animals.includes(bear), 'the bear was killed');
  assert.ok(events.some((e) => e.type === 'bear' && /ล้มหมี/.test(e.text)));
  assert.ok(c.villagers().length >= 4, 'the town survived');
});

test('a villager with a long way to go rides a horse from the stable, faster, and brings it back', () => {
  const w = createWorld({ seed: 5 });
  const c = w.cities[0];
  let rode = null;
  let horsePen = null;
  run(w, 25, () => {
    horsePen ??= pens(c).find((b) => b.species === 'horse' && b.done);
    const v = w.villagers.find((v) => v.horse);
    if (v && v.path.length > 4) {
      rode = { v, x: v.x, y: v.y, h: w.animals.find((a) => a.id === v.horse) };
      return false;
    }
  });
  assert.ok(horsePen, 'a horse pen');
  assert.ok(rode, 'somebody rode');
  assert.equal(rode.h.state, 'ridden');
  assert.ok(rode.h.ageDays >= ANIMAL.youngDays, 'a grown horse');
  let moved = 0; // along the path: streets turn corners
  for (let t = 0, x = rode.x, y = rode.y; t < 1 - 1e-9; t += 0.05) {
    stepWorld(w, 0.05);
    moved += Math.hypot(rode.v.x - x, rode.v.y - y);
    [x, y] = [rode.v.x, rode.v.y];
  }
  assert.ok(moved > 2 * 1.2, `rode ${moved.toFixed(2)} tiles in a second`);
  for (let t = 0; t < DAY && rode.v.horse; t += TICK) stepWorld(w, TICK);
  assert.equal(rode.v.horse, 0, 'got off again');
  assert.equal(rode.h.penId, horsePen.id);
  const letGo = rode.h.state; // 'returning', or already home when the ride ended at the stable
  // let go, it walks home on its own: never a jump, and it ends up in the pen
  let jump = 0, steps = 0, last = [rode.h.x, rode.h.y];
  for (let t = 0; t < DAY && rode.h.state === 'returning'; t += TICK) {
    stepWorld(w, TICK);
    if (rode.h.state === 'returning') {
      jump = Math.max(jump, Math.hypot(rode.h.x - last[0], rode.h.y - last[1]));
      steps++;
    }
    last = [rode.h.x, rode.h.y];
  }
  assert.ok(jump <= ANIMAL.ride.back * TICK + 1e-6, `walked, no jumps (${jump.toFixed(2)})`);
  assert.ok(['penned', 'ridden'].includes(rode.h.state), `back: ${rode.h.state}`);
  if (rode.h.state === 'penned') {
    const p = horsePen;
    assert.ok(rode.h.x >= p.x && rode.h.x <= p.x + p.w && rode.h.y >= p.y && rode.h.y <= p.y + p.h);
  }
  if (letGo === 'returning') assert.ok(steps > 0, 'it walked for a while');
});

test('cityStats reports pens and wild animals nearby', () => {
  const w = createWorld({ seed: 2 });
  run(w, 10);
  const s = cityStats(w, w.cities[0]);
  assert.ok(Array.isArray(s.animals.pens));
  assert.ok(s.animals.pens.length > 0);
  assert.ok(s.animals.pens.every((p) => p.adults + p.young <= p.cap));
  assert.ok('herd' in s.jobs && 'hunt' in s.jobs);
});
