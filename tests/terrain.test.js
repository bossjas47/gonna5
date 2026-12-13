import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/rules/mapgen.js';
import { prepare } from '../src/terrain/shader.js';
import { bakeRect, tileBounds } from '../src/terrain/bake.js';

test('terrain bake is deterministic and covers the land', () => {
  const rect = tileBounds(16, 16, 24, 24);
  const a = bakeRect(prepare(generateMap({ seed: 9 })), rect);
  const b = bakeRect(prepare(generateMap({ seed: 9 })), rect);
  assert.deepEqual(a, b);
  let opaque = 0;
  for (let i = 3; i < a.length; i += 4) if (a[i]) opaque++;
  assert.ok(opaque > (rect.w * rect.h) / 3, `only ${opaque} opaque pixels`);
});
