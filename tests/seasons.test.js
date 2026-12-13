import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepTicks, DAY, TICK, cityStats } from '../src/rules/city.js';
import { worldHash } from '../src/rules/commands.js';
import { SEASONS, WEATHER, seasonOf, weatherOf, wetness, seasonField, weatherWalk, seasonEndOfDay } from '../src/rules/seasons.js';

const PER_DAY = Math.round(DAY / TICK);
const YEAR = SEASONS.days * 4;

test('seasons: spring, summer, autumn, winter, then the next year', () => {
  const w = createWorld({ seed: 3, w: 48, h: 48 });
  const at = (day) => seasonOf(w, day);
  assert.equal(at(0).key, 'spring');
  assert.equal(at(0).day, 1);
  assert.equal(at(SEASONS.days).key, 'summer');
  assert.equal(at(SEASONS.days * 2 + 3).key, 'autumn');
  assert.equal(at(SEASONS.days * 3).key, 'winter');
  assert.equal(at(YEAR).key, 'spring');
  assert.equal(at(YEAR).year, 2);
  w.day = SEASONS.days * 3;
  assert.equal(seasonField(w), SEASONS.field[3]);
});

test('weather: comes in spells, differs between towns, snows only in winter, and is the same for the same seed', () => {
  const w = createWorld({ seed: 5, w: 64, h: 64, cities: 2 });
  const [a, b] = w.cities;
  const kinds = new Set(), spells = [];
  let differ = 0, prev = null, run = 0;
  for (let day = 0; day < YEAR * 4; day++) {
    const k = weatherOf(w, a, day);
    kinds.add(k);
    if (k !== weatherOf(w, b, day)) differ++;
    const winter = seasonOf(w, day).index === 3;
    if (winter) assert.ok(!['rain', 'storm'].includes(k), `rain in winter on day ${day}`);
    else assert.ok(!['snow', 'blizzard'].includes(k), `snow outside winter on day ${day}`);
    const wet = wetness(w, a.id, day);
    assert.ok(wet >= 0 && wet < 1);
    if (k === prev) run++;
    else { if (prev) spells.push(run); run = 1; prev = k; }
  }
  for (const k of ['clear', 'cloudy', 'rain', 'snow']) assert.ok(kinds.has(k), `never ${k}`);
  assert.ok(differ > 0, 'two towns always share the weather');
  assert.ok(spells.reduce((s, n) => s + n, 0) / spells.length > 1.2, 'weather flips every day');
  const w2 = createWorld({ seed: 5, w: 64, h: 64, cities: 2 });
  for (let day = 0; day < YEAR; day++) assert.equal(weatherOf(w2, w2.cities[0], day), weatherOf(w, a, day));
});

test('weather: snow slows walkers; winter fields give little; houses burn firewood or the town is cold', () => {
  const w = createWorld({ seed: 3, w: 64, h: 64 });
  stepTicks(w, PER_DAY * 4);
  const c = w.cities[0];
  // a snowy winter day
  let day = SEASONS.days * 3;
  while (weatherOf(w, c, day) !== 'snow' && day < YEAR * 20) day += day % YEAR === YEAR - 1 ? SEASONS.days * 3 + 1 : 1;
  w.day = day;
  assert.equal(weatherOf(w, c), 'snow');
  assert.equal(weatherWalk(w, c), WEATHER.walk.snow);
  assert.ok(seasonField(w) < 0.5);
  const api = { spend: (city, k, n) => { city.res[k] -= n; }, countDone: (city, t) => city.buildings.filter((b) => b.type === t && b.done).length, logEvent: (world, city, type, text) => world.events.push({ type, text }) };
  const houses = api.countDone(c, 'house');
  assert.ok(houses > 0);
  c.res.wood = houses + 5;
  assert.equal(seasonEndOfDay(w, c, api), 0);
  assert.equal(c.res.wood, 5);
  c.res.wood = 0;
  assert.equal(seasonEndOfDay(w, c, api), -SEASONS.cold);
  assert.ok(w.events.some((e) => e.type === 'cold'));
  const s = cityStats(w, c).season;
  assert.equal(s.seasonKey, 'winter');
  assert.equal(s.weather, 'snow');
});

test('seasons and weather keep a room in step: the same hash on two runs', () => {
  const run = () => {
    const w = createWorld({ seed: 9, w: 64, h: 64, cities: 2 });
    stepTicks(w, PER_DAY * (SEASONS.days * 3 + 2)); // into the first winter
    return worldHash(w);
  };
  assert.equal(run(), run());
});
