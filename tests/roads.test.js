import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepTicks, DAY, placeBlock } from '../src/rules/city.js';
import { applyCommand, worldHash } from '../src/rules/commands.js';
import { ROADS, DIRT, STONE, roadAt, roadSpeed } from '../src/rules/roads.js';
import { isAway } from '../src/rules/absence.js';
import { kingdomEndOfDay, relation } from '../src/rules/kingdom.js';
import { RoomCore } from '../server/room-core.js';
import { idx } from '../src/rules/mapgen.js';

const TICKS = DAY * 10; // ticks in a day (TICK = 0.1 s)

test('roads: villagers wear dirt paths into busy ground inside their town, and walk faster on them', () => {
  const w = createWorld({ seed: 3, w: 64, h: 64 });
  stepTicks(w, TICKS * 4);
  const c = w.cities[0];
  const dirt = [];
  for (let y = 0; y < w.map.h; y++) for (let x = 0; x < w.map.w; x++) if (roadAt(w, x, y) === DIRT) dirt.push([x, y]);
  assert.ok(dirt.length > 5, `paths worn: ${dirt.length}`);
  for (const [x, y] of dirt) assert.ok(Math.abs(x - c.hall.x) < 40 && Math.abs(y - c.hall.y) < 40, 'only near the town');
  const [x, y] = dirt[0];
  assert.equal(roadSpeed(w, idx(w.map, x, y)), ROADS.speed[DIRT]);
  assert.ok(ROADS.speed[STONE] > ROADS.speed[DIRT] && ROADS.speed[DIRT] > 1);
});

test('roads: the player lays stone road for stone per tile; no building goes on it', () => {
  const w = createWorld({ seed: 3, w: 64, h: 64 });
  const c = w.cities[0];
  c.res.stone = 3;
  const tiles = [];
  for (let i = 2; i < 12; i++) tiles.push([c.hall.x + i, c.hall.y + 2]);
  const r = applyCommand(w, { p: 0, c: 'road', city: c.id, tiles });
  assert.ok(r.n >= 1 && r.n <= 3, `laid ${r.n}`);
  assert.equal(c.res.stone, 3 - r.n * ROADS.cost.stone);
  const laid = tiles.filter(([x, y]) => roadAt(w, x, y) === STONE);
  assert.equal(laid.length, r.n);
  assert.match(placeBlock(w, c, 'house', laid[0][0], laid[0][1]), /.+/, 'no house on the road');
  const again = applyCommand(w, { p: 0, c: 'road', city: c.id, tiles: [laid[0]] });
  assert.equal(again.n, 0);
  assert.match(again.why, /ถนนหิน|หิน/);
  assert.equal(applyCommand(w, { p: 1, c: 'road', city: c.id, tiles }).why !== '', true, 'not someone else’s town');
});

const mp = () => {
  const w = createWorld({ seed: 5, w: 96, h: 96, cities: 0 });
  applyCommand(w, { p: 0, c: 'join', name: 'A', race: 'ice' });
  applyCommand(w, { p: 1, c: 'join', name: 'B', race: 'fire' });
  return w;
};

test('away: the town AI takes a leaving player’s towns, and the report on return says what changed', () => {
  const w = mp();
  stepTicks(w, TICKS);
  const h0 = worldHash(w);
  applyCommand(w, { p: 0, c: 'away' });
  assert.ok(isAway(w, w.cities[0]));
  assert.deepEqual(w.humans, [1]);
  assert.notEqual(worldHash(w), h0);
  stepTicks(w, TICKS * 2);
  const { report } = applyCommand(w, { p: 0, c: 'back' });
  assert.deepEqual(w.humans.sort(), [0, 1]);
  assert.equal(isAway(w, w.cities[0]), false);
  assert.ok(report.days >= 2 && report.days <= 3, `day counter crossed: ${report.days}`);
  assert.equal(report.hours, 48);
  assert.equal(report.towns.length, 1);
  const t = report.towns[0];
  assert.equal(t.name, w.cities[0].name);
  assert.ok(t.before && t.now && t.now.pop >= 1);
  assert.ok(t.births + t.built + t.deaths >= 0);
  assert.deepEqual(applyCommand(w, { p: 0, c: 'back' }), {}, 'a second return is a no-op');
});

test('away: the town AI never starts a war for an absent player; a sim town in the same place would', () => {
  const primed = (away) => {
    const w = mp();
    stepTicks(w, TICKS);
    applyCommand(w, { p: 0, c: 'away' });
    if (!away) w.away = []; // a plain sim town, not standing in for anyone
    w.day = 20;
    const [a, b] = w.cities;
    const leader = w.villagers.find((v) => v.id === a.leaderId);
    leader.trait = 'กล้าหาญ';
    a.temperJitter = 0.1;
    for (const v of w.villagers.filter((v) => v.cityId === a.id).slice(0, 10)) v.soldier = true;
    for (const v of w.villagers.filter((v) => v.cityId === b.id)) v.soldier = false;
    relation(w, a, b).opinion = -100;
    kingdomEndOfDay(w);
    return relation(w, a, b).war;
  };
  assert.ok(primed(false), 'the premise: a sim town would declare war here');
  assert.equal(primed(true), null);
});

test('room: leaving hands the towns to the AI and coming back hands them back, in the turns', () => {
  const r = new RoomCore('ABC', null, 3);
  r.join('A', 'ice');
  r.tick();
  r.leave('A');
  r.leave('A');
  assert.deepEqual(r.tick().c, [{ p: 0, c: 'away' }], 'once');
  r.join('A', 'ice');
  r.join('A', 'ice');
  assert.deepEqual(r.tick().c, [{ p: 0, c: 'back' }], 'once, and not a second join');
});
