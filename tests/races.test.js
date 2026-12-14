import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepTicks } from '../src/rules/city.js';
import { applyCommand, worldHash } from '../src/rules/commands.js';
import { kingOf, gainXp, xpToNext, kingHp, damage, hurtKing, RACES, raceKey } from '../src/rules/king.js';
import { kitOf, SLOTS, RACE_ORDER, elementMult, ELEMENTS, slowMul } from '../src/rules/races.js';
import { openGate } from '../src/rules/dungeon.js';
import { makeMob } from '../src/rules/monsters.js';

const mp = (seed = 5) => createWorld({ seed, w: 96, h: 96, cities: 0, ai: false, hard: false });
const joined = (race, seed = 5) => {
  const w = mp(seed);
  applyCommand(w, { p: 0, c: 'join', name: 'A', race });
  return { w, k: kingOf(w, 0) };
};
const levelTo = (w, k, L) => { while (k.level < L) gainXp(w, k, xpToNext(k.level) - k.xp); };
/** King k in a gate's dungeon with its monsters cleared, and n fresh monsters of `kind` at the given offsets. */
function inDungeon(w, k, offsets, kind = 'goblin', level = 3) {
  const g = openGate(w, w.cities[0], k, 0);
  k.x = g.x + 0.5; k.y = g.y + 1.2;
  applyCommand(w, { p: 0, c: 'kgate' });
  const dg = w.dungeons[g.id];
  const r = dg.rooms[dg.entry];
  k.x = r.x + 3.5; k.y = r.y + 3.5; k.fx = 1; k.fy = 0;
  dg.mobs = offsets.map(([dx, dy], i) => Object.assign(makeMob(900 + i, kind, level, k.x + dx, k.y + dy), { state: 'chase', targetId: k.id, hp: 500, maxHp: 500 }));
  return dg;
}

test('races: seven races; every kit is dash plus four, the same mana and cooldown per slot; human becomes giant', () => {
  assert.deepEqual(RACE_ORDER.slice().sort(), Object.keys(RACES).sort());
  for (const r of RACE_ORDER) {
    const kit = kitOf(r);
    assert.equal(kit.length, 5);
    assert.equal(kit[0].key, 'dash');
    kit.forEach((s, i) => { assert.equal(s.level, SLOTS[i].level); assert.equal(s.cd, SLOTS[i].cd); });
  }
  assert.equal(raceKey('human'), 'giant');
  const { k } = joined('human');
  assert.equal(k.race, 'giant');
});

test('elements: each race beats the next by 15% and loses to the one before; others are even', () => {
  for (let i = 0; i < ELEMENTS.length; i++) {
    const a = ELEMENTS[i], b = ELEMENTS[(i + 1) % ELEMENTS.length];
    assert.equal(elementMult(a, b), 1.15);
    assert.equal(elementMult(b, a), 0.85);
    assert.equal(elementMult(a, a), 1);
  }
  assert.equal(elementMult('fire', 'shadow'), 1);
  assert.equal(elementMult('fire', null), 1);
});

test('ice: blows chill and slow; three stacks freeze; a blow on the frozen shatters for more', () => {
  const { w, k } = joined('ice');
  const dg = inDungeon(w, k, [[1, 0]]);
  const m = dg.mobs[0];
  w.rng.chance = () => false; // no crits
  const t = { kind: 'mob', o: m };
  damage(w, k, t, 10);
  assert.equal(m.st.chill, 1);
  assert.ok(slowMul(m) < 1);
  damage(w, k, t, 10); damage(w, k, t, 10);
  assert.ok(m.st.frozenT > 0 && m.stunT > 0, 'frozen');
  const hp = m.hp;
  damage(w, k, t, 10);
  assert.ok(hp - m.hp > (10 * 10) / (10 + m.armor) * 1.4, 'shattered');
  assert.equal(m.st.frozenT, 0);
});

test('fire: blows burn over time; the ice lance pierces a line; aimed casts go where aimed', () => {
  const { w, k } = joined('fire');
  const dg = inDungeon(w, k, [[1, 0]]);
  const m = dg.mobs[0];
  damage(w, k, { kind: 'mob', o: m }, 1);
  assert.ok(m.st.burnT > 0);
  const hp = m.hp;
  stepTicks(w, 15);
  assert.ok(m.hp < hp, 'burned');
  const ice = joined('ice', 7);
  levelTo(ice.w, ice.k, 4);
  const dg2 = inDungeon(ice.w, ice.k, [[2, 0], [4, 0], [0, 3]]);
  dg2.mobs.forEach((o) => { o.stunT = 99; }); // hold still
  assert.equal(applyCommand(ice.w, { p: 0, c: 'kcast', slot: 1, ax: ice.k.x + 6, ay: ice.k.y }).why, '');
  stepTicks(ice.w, 10);
  assert.ok(dg2.mobs[0].hp < 500 && dg2.mobs[1].hp < 500, 'both in the line');
  assert.equal(dg2.mobs[2].hp, 500, 'the one off the line untouched');
});

test('giant: every third swing knocks back; the stomp stuns all around', () => {
  const { w, k } = joined('giant');
  levelTo(w, k, 4);
  const dg = inDungeon(w, k, [[1, 0], [-1, 0.2], [0.2, 1]]);
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: true, fx: 1, fy: 0 });
  stepTicks(w, 50);
  assert.ok(k.knockN > 0, 'knocked something back');
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: false });
  dg.mobs.forEach((o) => { o.x = k.x + (o.x - k.x) * 0.5; o.y = k.y + (o.y - k.y) * 0.5; o.stunT = 0; });
  assert.equal(applyCommand(w, { p: 0, c: 'kcast', slot: 1 }).why, '');
  stepTicks(w, 1);
  assert.ok(dg.mobs.every((o) => o.stunT > 0), 'all stunned');
});

test('shadow: an ambush crit after quiet; standing still hides him and monsters lose him', () => {
  const { w, k } = joined('shadow');
  const dg = inDungeon(w, k, [[1, 0]]);
  const m = dg.mobs[0];
  w.rng.chance = () => false;
  k.fightT = 10;
  const hp = m.hp;
  damage(w, k, { kind: 'mob', o: m }, 10);
  const first = hp - m.hp;
  const hp2 = m.hp;
  damage(w, k, { kind: 'mob', o: m }, 10);
  assert.ok(first > (hp2 - m.hp) * 2, 'the first blow was an ambush');
  m.x = k.x + 5; m.state = 'chase'; m.stunT = 0;
  applyCommand(w, { p: 0, c: 'kin', mx: 0, my: 0, atk: false });
  stepTicks(w, 20);
  assert.ok(k.hidden);
  assert.equal(m.state, 'idle', 'lost him');
});

test('necromancer: raising needs corpses; skeletons fight for him and their kills are his', () => {
  const { w, k } = joined('necro');
  levelTo(w, k, 10);
  const dg = inDungeon(w, k, [[1, 0], [4, 0]]);
  assert.ok(applyCommand(w, { p: 0, c: 'kcast', slot: 2 }).why === '', 'queued');
  const mana = k.mana;
  stepTicks(w, 1);
  const raised = () => (w.allies ?? []).filter((a) => !a.bound);
  assert.equal(raised().length, 0, 'no corpses, no skeletons');
  assert.ok(k.mana >= mana - 1, 'most of it back');
  k.cds.raise = 0;
  dg.mobs[0].hp = 1;
  damage(w, k, { kind: 'mob', o: dg.mobs[0] }, 50);
  assert.equal(w.corpses.length, 1);
  assert.equal(applyCommand(w, { p: 0, c: 'kcast', slot: 2, ax: w.corpses[0].x, ay: w.corpses[0].y }).why, '');
  stepTicks(w, 1);
  assert.equal(raised().length, 1);
  assert.equal(raised()[0].kind, 'skeleton');
  const left = dg.mobs[0];
  left.hp = 30; left.stunT = 99;
  const xp = k.xp, level = k.level;
  stepTicks(w, 120);
  assert.ok(!dg.mobs.includes(left), 'the skeleton cut it down');
  assert.ok(k.xp > xp || k.level > level, 'the kill was his');
});

test('necromancer: a bound skeleton walks with him from the start, follows him through a gate and stands up again', () => {
  const { w, k } = joined('necro');
  stepTicks(w, 1); // the first one stands up at once
  const bound = () => (w.allies ?? []).filter((a) => a.bound && a.by === k.id);
  assert.equal(bound().length, 1, 'one bound skeleton');
  assert.ok(bound()[0].life >= 1e9);
  inDungeon(w, k, [[6, 0]]);
  stepTicks(w, 1);
  assert.equal(bound().length, 1);
  assert.equal(bound()[0].dg, k.dg, 'it went in with him');
  w.allies = w.allies.filter((a) => !a.bound);
  stepTicks(w, 40);
  assert.equal(bound().length, 0, 'not yet');
  stepTicks(w, 20);
  assert.equal(bound().length, 1, 'back after 5 s');
});

test('dragon: dragon blood surges below 30%; demon: leech and a kill heals', () => {
  const d = joined('dragon');
  inDungeon(d.w, d.k, [[1, 0]]);
  d.k.hp = kingHp(d.k) * 0.35;
  hurtKing(d.w, d.k, kingHp(d.k) * 0.1, null);
  assert.ok(d.k.buffs.dblood > 0, 'dragon blood');
  {
    const e = joined('demon');
    const dg = inDungeon(e.w, e.k, [[1, 0]]);
    e.k.hp = 50;
    damage(e.w, e.k, { kind: 'mob', o: dg.mobs[0] }, 40);
    assert.ok(e.k.hp > 50, 'leech');
    const hp = e.k.hp;
    dg.mobs[0].hp = 1;
    damage(e.w, e.k, { kind: 'mob', o: dg.mobs[0] }, 40);
    assert.ok(e.k.hp > hp + kingHp(e.k) * 0.05, 'a kill heals');
    assert.equal(e.k.fury, 1);
  }
});

test('every skill of every race goes off at level 30 in a dungeon without errors, and replays the same', () => {
  for (const race of RACE_ORDER) {
    const run = () => {
      const { w, k } = joined(race, 9);
      levelTo(w, k, 30);
      const dg = inDungeon(w, k, [[1.5, 0], [3, 0.5], [2, -1], [4, 1]], 'skeleton', 24);
      dg.mobs[0].hp = 1;
      for (let slot = 0; slot < 5; slot++) {
        k.mana = 999;
        k.cds = {};
        applyCommand(w, { p: 0, c: 'kcast', slot, ax: k.x + 3, ay: k.y });
        stepTicks(w, 12);
      }
      stepTicks(w, 40);
      return worldHash(w);
    };
    assert.equal(run(), run(), race);
  }
});
