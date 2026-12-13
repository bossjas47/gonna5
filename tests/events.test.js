import { SEASONS } from '../src/rules/seasons.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepTicks, clock, DAY, TICK, cityStats } from '../src/rules/city.js';
import { worldHash } from '../src/rules/commands.js';
import { EVENTS, startFire, eventsEndOfDay, fieldYield, sickSpeed } from '../src/rules/events.js';
import { idx } from '../src/rules/mapgen.js';

const PER_DAY = Math.round(DAY / TICK);

/** A town grown for a few quiet days, then hard times switched on. */
function grown(days = 6, seed = 3) {
  const w = createWorld({ seed, w: 64, h: 64, hard: false });
  stepTicks(w, PER_DAY * days);
  w.hard = true;
  return w;
}

const untilHour = (w, h) => { let n = 0; while (Math.floor(clock(w).hour) !== h && n++ < PER_DAY) stepTicks(w, 1); };
const texts = (w) => w.events.map((e) => e.text);

/** Change some EVENTS numbers for one test. */
function withEvents(patch, fn) {
  const old = {};
  for (const [k, v] of Object.entries(patch)) { old[k] = { ...EVENTS[k] }; Object.assign(EVENTS[k], v); }
  try { return fn(); } finally { for (const [k, v] of Object.entries(old)) Object.assign(EVENTS[k], v); }
}

test('bandits: come the night after a warning, are fought off, and what a fallen one stole goes back', () => {
  const w = grown(8);
  const c = w.cities[0];
  c.raidTonight = true;
  untilHour(w, EVENTS.bandits.hour);
  stepTicks(w, 2);
  const band = w.animals.filter((a) => a.raid?.cityId === c.id);
  const pop = c.villagers().length;
  assert.equal(band.length, Math.min(EVENTS.bandits.size[1], EVENTS.bandits.size[0] + Math.floor(pop / EVENTS.bandits.perPop)));
  assert.ok(texts(w).some((t) => /โจรป่า \d+ คนบุก/.test(t)));
  // townsfolk get out of bed to fight
  let posse = false;
  for (let i = 0; i < 400 && !posse; i++) {
    stepTicks(w, 1);
    posse = w.villagers.some((v) => v.cityId === c.id && v.job === 'hunt' && band.some((a) => a.id === v.animal));
  }
  assert.ok(posse, 'a posse goes after them');
  // by morning none are left: killed, or gone with their loot
  untilHour(w, 7);
  assert.equal(w.animals.filter((a) => a.raid).length, 0);
  assert.ok(texts(w).some((t) => /ล้มโจรป่า|ถอยหนี|ไล่โจรป่าได้หมด/.test(t)));
  assert.ok(c.villagers().length >= 1);
});

test('bandits: the morning roll warns of a raid, never before the grace days', () => {
  withEvents({ bandits: { chance: 1, minPop: 1 } }, () => {
    const w = createWorld({ seed: 3, w: 64, h: 64 });
    w.day = EVENTS.grace - 1;
    eventsEndOfDay(w);
    assert.ok(!w.cities[0].raidTonight);
    w.day = EVENTS.grace;
    eventsEndOfDay(w);
    assert.ok(w.cities[0].raidTonight);
    assert.ok(texts(w).some((t) => /ซุ่มอยู่ในป่า/.test(t)));
  });
});

test('fire: townsfolk run with buckets and put it out; left alone it guts the building, which is raised again', () => {
  const w = grown(6);
  const c = w.cities[0];
  const house = c.buildings.find((b) => b.type === 'house' && b.done);
  untilHour(w, 10);
  startFire(w, c, house);
  let crew = false;
  for (let i = 0; i < 100 && !crew; i++) {
    stepTicks(w, 1);
    crew = w.villagers.some((v) => v.job === 'fire' && v.fireId === house.id);
  }
  assert.ok(crew, 'a bucket crew');
  stepTicks(w, Math.round(EVENTS.fire.burn / TICK));
  assert.ok(!house.fire && house.done, 'put out in time');
  assert.ok(texts(w).some((t) => /ดับไฟ/.test(t)));

  // nobody comes: it burns down to a ruin
  withEvents({ fire: { crew: 0, perHp: 999, spread: 0 } }, () => {
    startFire(w, c, house);
    stepTicks(w, Math.round((EVENTS.fire.burn + 1) / TICK));
  });
  assert.equal(house.done, false);
  assert.equal(house.ruinedBy, 'fire');
  assert.equal(cityStats(w, c).events.ruins, 1);
  stepTicks(w, PER_DAY * 2);
  assert.ok(house.done && !house.ruinedBy, 'the builders raised it again');
});

test('fire: jumps the one-tile alley to the next wooden building', () => {
  const w = grown(6);
  const c = w.cities[0];
  const wood = c.buildings.filter((b) => b.done && EVENTS.fire.flammable.includes(b.type));
  const pair = wood.flatMap((a) => wood.filter((b) => b !== a && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 2).map((b) => [a, b]))[0];
  assert.ok(pair, 'two wooden buildings an alley apart');
  withEvents({ fire: { crew: 0, perHp: 999, spread: 1, gap: 1 } }, () => {
    startFire(w, c, pair[0]);
    stepTicks(w, Math.round((EVENTS.fire.spreadEvery + 0.5) / TICK));
  });
  assert.ok(pair[1].fire, 'the neighbour caught');
});

test('plague: spreads between nearby houses, slows the sick, kills some, then ends with immunity', () => {
  const w = grown(10);
  const c = w.cities[0];
  w.day = Math.max(w.day, EVENTS.grace);
  withEvents({ plague: { chance: 1, minPop: 1, spread: 0.6 }, bandits: { chance: 0 }, drought: { chance: 0 }, flood: { chance: 0 }, fire: { lightning: 0 } }, () => {
    eventsEndOfDay(w);
    EVENTS.plague.chance = 0; // one outbreak (withEvents puts it back)
    const first = c.villagers().filter((v) => v.sick);
    assert.equal(first.length, 1);
    assert.equal(sickSpeed(first[0]), EVENTS.plague.slow);
    let most = 1;
    for (let d = 0; d < 80; d++) {
      eventsEndOfDay(w);
      most = Math.max(most, c.villagers().filter((v) => v.sick).length);
      if (!c.villagers().some((v) => v.sick)) break;
    }
    assert.ok(most > 1, 'it spread');
    assert.equal(c.villagers().filter((v) => v.sick).length, 0, 'it ended');
    assert.ok(c.villagers().some((v) => v.immuneUntil > w.day));
    assert.ok(texts(w).some((t) => /โรคระบาด.*สงบแล้ว/.test(t)));
  });
});

test('drought: fields give less and the town eats into its store; a flood drowns the paddies and damages riverside buildings', () => {
  const w = grown(6);
  const c = w.cities[0];
  c.drought = 3;
  assert.equal(fieldYield(c, 'farm'), EVENTS.drought.farm);
  assert.equal(fieldYield(c, 'paddy'), EVENTS.drought.paddy);
  c.drought = 0;
  // a river right beside a house
  const m = w.map;
  const house = c.buildings.find((b) => b.type === 'house' && b.done);
  m.river[idx(m, house.x + 1, house.y)] = 1;
  c.res.food = 100;
  w.day = 4 * SEASONS.days + EVENTS.grace; // a spring morning of the second year (no floods in winter)
  withEvents({ flood: { chance: 1, hits: 1 }, drought: { chance: 0 }, bandits: { chance: 0 }, plague: { chance: 0 }, fire: { lightning: 0 } }, () => eventsEndOfDay(w));
  assert.ok(c.flood > 0);
  assert.equal(fieldYield(c, 'paddy'), 0);
  assert.equal(house.done, false);
  assert.equal(house.ruinedBy, 'flood');
  assert.equal(c.res.food, 100 - Math.floor(100 * EVENTS.flood.food));
});

test('hard times are the same on every machine', () => {
  const a = createWorld({ seed: 5, w: 64, h: 64 });
  const b = createWorld({ seed: 5, w: 64, h: 64 });
  stepTicks(a, PER_DAY * 12);
  stepTicks(b, PER_DAY * 12);
  assert.equal(worldHash(a), worldHash(b));
});
