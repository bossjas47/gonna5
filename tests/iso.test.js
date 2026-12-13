import test from 'node:test';
import assert from 'node:assert/strict';
import { tileToWorld, worldToTile, screenDirToTile } from '../src/rules/iso.js';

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
