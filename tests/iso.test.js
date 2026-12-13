import test from 'node:test';
import assert from 'node:assert/strict';
import { tileToWorld, worldToTile, screenDirToTile } from '../src/rules/iso.js';
import { createWorld, stepWorld } from '../src/rules/world.js';

test('worldToTile inverts tileToWorld', () => {
  for (const [tx, ty, z] of [[0, 0, 0], [3.5, 2.25, 0], [7, 1, 2]]) {
    const w = tileToWorld(tx, ty, z);
    const t = worldToTile(w.x, w.y, z);
    assert.ok(Math.abs(t.tx - tx) < 1e-9 && Math.abs(t.ty - ty) < 1e-9);
  }
});

test('screen up moves toward smaller tx and ty', () => {
  const d = screenDirToTile(0, -1);
  assert.ok(d.tx < 0 && d.ty < 0);
});

test('walls block the player', () => {
  const w = createWorld();
  for (let i = 0; i < 120; i++) stepWorld(w, { dx: 0, dy: -1 }, 1 / 60);
  assert.ok(w.player.tx >= 1.25 && w.player.ty >= 1.25);
});

test('walking onto a coin collects it once', () => {
  const w = createWorld(['#####', '#.c.#', '#####']);
  let events = 0;
  for (let i = 0; i < 60; i++) events += stepWorld(w, { dx: 1, dy: 1 }, 1 / 60).length; // screen down-right = +tx
  assert.equal(w.score, 1);
  assert.equal(events, 1);
});
