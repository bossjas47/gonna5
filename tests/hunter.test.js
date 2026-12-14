import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepTicks } from '../src/rules/city.js';
import { applyCommand, worldHash } from '../src/rules/commands.js';
import { kingOf, kingHp, kingAtk, gainXp, xpToNext, kingsEndOfDay, RACES, kingStats } from '../src/rules/king.js';
import { HUNTER, DAILY, RANKS, rankOf, maxMana, statsOf } from '../src/rules/hunter.js';
import { kitOf } from '../src/rules/races.js';
import { openGate, dungeonOf, makeDungeon, dungeonEndOfDay, sendToPenalty, GATE, PENALTY, stepDungeons } from '../src/rules/dungeon.js';
import { MOBS, POOL } from '../src/rules/monsters.js';
import { newAnimal } from '../src/rules/animals.js';

const mp = (seed = 5) => createWorld({ seed, w: 96, h: 96, cities: 0, ai: false, hard: false });
const joined = (seed = 5, race = 'demon') => {
  const w = mp(seed);
  applyCommand(w, { p: 0, c: 'join', name: 'A', race });
  return { w, k: kingOf(w, 0) };
};
const levelTo = (w, k, L) => { while (k.level < L) gainXp(w, k, xpToNext(k.level) - k.xp); };

test('hunter: a new king has five stats (his race leans one), rank E, full mana; a point raises HP at once', () => {
  const { w, k } = joined(5, 'ice');
  assert.deepEqual(k.stat, { str: 10, agi: 10, vit: 10, sen: 10, int: 12 });
  assert.equal(rankOf(k.level), 'E');
  assert.equal(k.mana, maxMana(k));
  assert.equal(k.points, 0);
  assert.ok(applyCommand(w, { p: 0, c: 'kstat', stat: 'vit' }).why, 'no points yet');
  gainXp(w, k, xpToNext(1));
  assert.equal(k.level, 2);
  assert.equal(k.points, HUNTER.perLevel);
  const hp = kingHp(k);
  assert.equal(applyCommand(w, { p: 0, c: 'kstat', stat: 'vit' }).why, '');
  assert.equal(kingHp(k), hp + HUNTER.hp);
  assert.equal(k.points, HUNTER.perLevel - 1);
  assert.ok(applyCommand(w, { p: 0, c: 'kstat', stat: 'luck' }).why, 'no such stat');
  const a = kingAtk(k);
  applyCommand(w, { p: 0, c: 'kstat', stat: 'str' });
  assert.ok(kingAtk(k) > a);
});

test('hunter: ranks by level; level up past a rank and at a skill level says so through the system', () => {
  const { w, k } = joined();
  levelTo(w, k, RANKS[1].from);
  assert.equal(kingStats(w, 0).rank, 'D');
  const sys = w.events.filter((e) => e.type === 'system').map((e) => e.text).join('\n');
  assert.match(sys, /แรงค์ D/);
  assert.match(sys, new RegExp(kitOf('demon')[1].name));
  assert.equal(k.points, HUNTER.perLevel * (RANKS[1].from - 1));
});

test('skills: locked until their level; cost mana, go on cooldown; dash moves him and nothing lands meanwhile', () => {
  const { w, k } = joined();
  assert.ok(applyCommand(w, { p: 0, c: 'kcast', slot: 1 }).why, 'slot 2 is locked at level 1');
  const x0 = k.x, y0 = k.y;
  k.fx = 1; k.fy = 0;
  assert.equal(applyCommand(w, { p: 0, c: 'kcast', slot: 0 }).why, '');
  const mana = k.mana;
  stepTicks(w, 1);
  assert.ok(k.x - x0 > 1 || Math.abs(k.y - y0) > 1 || k.guardT > 0, 'dashed');
  assert.ok(k.mana < mana);
  assert.ok(k.cds.dash > 0);
  assert.ok(applyCommand(w, { p: 0, c: 'kcast', slot: 0 }).why, 'cooling down');
  const hp = k.hp;
  w.kings[0].guardT = 0.3;
  const bear = newAnimal(w, 'bear', 1, 1, 5);
  return import('../src/rules/king.js').then(({ hurtKing }) => {
    hurtKing(w, k, 50, bear);
    assert.equal(k.hp, hp, 'unhurt mid-dash');
  });
});

test('skills: a giant stomp strikes every foe around him', () => {
  const { w, k } = joined(5, 'giant');
  levelTo(w, k, 4);
  const around = [[1, 0], [-1, 0], [0, 1]].map(([dx, dy]) => {
    const a = newAnimal(w, 'sheep', Math.floor(k.x), Math.floor(k.y), 5);
    a.x = k.x + dx; a.y = k.y + dy; a.hp = 1000;
    return a;
  });
  assert.equal(applyCommand(w, { p: 0, c: 'kcast', slot: 1 }).why, '');
  stepTicks(w, 1);
  for (const a of around) assert.ok(a.hp < 1000, 'struck');
});

test('daily quest: walking, swings and kills count; done = points and a full heal; undone after playing = penalty zone', () => {
  const { w, k } = joined();
  const q = k.daily;
  assert.equal(q.goal.walk, DAILY.walk);
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: true });
  stepTicks(w, 30);
  assert.ok(q.swings > 0 && q.active);
  q.walk = q.goal.walk; q.kills = q.goal.kills; q.swings = q.goal.swings - 1;
  k.hp = 5;
  const pts = k.points;
  stepTicks(w, 12);
  assert.ok(q.done);
  assert.ok(k.points >= pts + DAILY.points);
  assert.ok(k.hp > 5);
  // the next quest, played and left undone: to the penalty zone at the end of its days
  w.day = q.until;
  kingsEndOfDay(w, sendToPenalty);
  assert.ok(!k.dg, 'the finished quest sends nobody');
  k.daily.active = true;
  w.day = k.daily.until;
  kingsEndOfDay(w, sendToPenalty);
  assert.ok(k.dg, 'in the penalty zone');
  assert.equal(w.dungeons[k.dg].kind, 'penalty');
  k.hp = 1e9; // outlast it
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: false });
  assert.ok(applyCommand(w, { p: 0, c: 'kgate' }).why, 'no way out but time');
  const id = k.dg;
  stepTicks(w, PENALTY.time * 10 + 5);
  assert.equal(k.dg, 0, 'out again');
  assert.equal(w.dungeons[id], undefined);
});

test('dungeons: every room is reachable from the spawn, the boss is in its room, the exit by the spawn (sweep)', () => {
  for (let rank = 0; rank < RANKS.length; rank++) for (let seed = 1; seed <= 30; seed++) {
    const dg = makeDungeon({}, { id: 1, rank, seed: seed * 7919 + rank });
    const { w, h, tiles } = dg;
    const seen = new Uint8Array(w * h);
    const s = Math.floor(dg.spawn.y) * w + Math.floor(dg.spawn.x);
    assert.equal(tiles[s], 1, 'spawn on floor');
    let fr = [s]; seen[s] = 1;
    while (fr.length) {
      const nx = [];
      for (const i of fr) for (const d of [1, -1, w, -w]) if (tiles[i + d] && !seen[i + d]) { seen[i + d] = 1; nx.push(i + d); }
      fr = nx;
    }
    let floor = 0, reached = 0;
    for (let i = 0; i < w * h; i++) if (tiles[i]) { floor++; if (seen[i]) reached++; }
    assert.equal(reached, floor, `rank ${rank} seed ${seed}: unreachable floor`);
    assert.ok(dg.rooms.length >= GATE.rooms[rank], `rank ${rank} seed ${seed}: ${dg.rooms.length} rooms`);
    const boss = dg.mobs.find((m) => m.id === dg.bossId);
    assert.ok(boss && MOBS[boss.mob].boss, 'a boss');
    assert.equal(tiles[dg.exit.y * w + dg.exit.x], 1, 'exit on floor');
    for (const m of dg.mobs) assert.ok(tiles[Math.floor(m.y) * w + Math.floor(m.x)], 'monster on floor');
    for (const m of dg.mobs) if (!MOBS[m.mob].boss) assert.ok(POOL[rank].includes(m.mob) || m.mob === MOBS[boss.mob].adds);
  }
});

test('gates: one opens near the town; a king steps in, the monsters come at him; the boss falls, gold, out again', () => {
  const { w, k } = joined(7);
  const city = w.cities[0];
  const g = openGate(w, city, k, 0);
  assert.ok(g, 'a gate opened');
  k.x = g.x + 0.5; k.y = g.y + 1.2;
  assert.equal(applyCommand(w, { p: 0, c: 'kgate' }).why, '');
  assert.equal(k.dg, g.id);
  const dg = w.dungeons[g.id];
  // a monster in sight comes for him
  const m = dg.mobs.find((o) => o.id !== dg.bossId);
  m.x = k.x + 3; m.y = k.y;
  if (!dg.tiles[Math.floor(m.y) * dg.w + Math.floor(m.x)]) { m.x = k.x; m.y = k.y + 0.5; }
  stepTicks(w, 10);
  assert.notEqual(m.state, 'idle', 'it noticed him');
  // strike the boss down (set his health low and stand by it)
  const boss = dg.mobs.find((o) => o.id === dg.bossId);
  k.x = boss.x - 0.8; k.y = boss.y; k.fx = 1; k.fy = 0;
  boss.hp = 1;
  const gold = city.res.gold;
  k.hp = 1e9;
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: true, fx: 1, fy: 0 });
  stepTicks(w, 20);
  assert.ok(dg.cleared, 'cleared');
  assert.ok(city.res.gold >= gold + GATE.gold[0] - 1);
  stepTicks(w, GATE.closeAfter * 10 + 5);
  assert.equal(k.dg, 0, 'carried out');
  assert.ok(!w.portals.includes(g), 'the gate closed');
});

test('gates: left too long, a gate breaks and its monsters march on the town', () => {
  const { w, k } = joined(7);
  const g = openGate(w, w.cities[0], k, 1);
  w.day = g.breakDay;
  dungeonEndOfDay(w);
  assert.ok(!w.portals.includes(g));
  const mobs = w.animals.filter((a) => a.mob);
  assert.equal(mobs.length, GATE.out[1]);
  const h = w.cities[0].hall;
  const d0 = Math.max(...mobs.map((a) => Math.abs(a.x - h.x) + Math.abs(a.y - h.y)));
  stepTicks(w, 100);
  const left = w.animals.filter((a) => a.mob);
  assert.ok(left.length && Math.min(...left.map((a) => Math.abs(a.x - h.x) + Math.abs(a.y - h.y))) < d0, 'closer to the town');
  assert.ok(w.events.some((e) => e.type === 'gate' && /แตก/.test(e.text)));
});

test('lockstep: kings in a dungeon with skills and stats replay the same on two machines', () => {
  const run = () => {
    const { w, k } = joined(11);
    const g = openGate(w, w.cities[0], k, 0);
    k.x = g.x + 0.5; k.y = g.y + 1.2;
    const script = { 1: [{ p: 0, c: 'kgate' }], 2: [{ p: 0, c: 'kin', mx: 1, my: 0, atk: true }], 40: [{ p: 0, c: 'kcast', slot: 0 }], 80: [{ p: 0, c: 'kin', mx: 0, my: -1, atk: true }] };
    for (let t = 0; t < 400; t++) {
      for (const c of script[t] ?? []) applyCommand(w, c);
      stepTicks(w, 1);
    }
    return worldHash(w);
  };
  assert.equal(run(), run());
});
