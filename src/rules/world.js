// Game state and rules. No Phaser import: scenes read this, draw it and send input back.
import { screenDirToTile } from './iso.js';

// Height map: '.' floor (z0), '#' block (z1), '^' tall block (z2), 'c' coin on floor, '~' water (blocked)
export const LEVEL = [
  '##########',
  '#...c....#',
  '#.##..~~.#',
  '#.#^...~.#',
  '#....c...#',
  '#..^.....#',
  '#.c...##.#',
  '#....#^c.#',
  '#........#',
  '##########',
];

const SPEED = 3.2; // tiles per second
const RADIUS = 0.25; // player collision radius in tiles

export function parseLevel(rows = LEVEL) {
  const h = rows.length;
  const w = rows[0].length;
  const tiles = [];
  const coins = [];
  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      const ch = rows[ty][tx];
      const z = ch === '#' ? 1 : ch === '^' ? 2 : 0;
      tiles.push({ tx, ty, z, kind: ch === '~' ? 'water' : z > 0 ? 'block' : 'floor' });
      if (ch === 'c') coins.push({ id: coins.length, tx: tx + 0.5, ty: ty + 0.5, taken: false });
    }
  }
  return { w, h, tiles, coins };
}

export function createWorld(rows = LEVEL) {
  const map = parseLevel(rows);
  return { map, player: { tx: 1.5, ty: 1.5, facing: 1 }, score: 0, events: [] };
}

export function tileAt(map, tx, ty) {
  const x = Math.floor(tx);
  const y = Math.floor(ty);
  if (x < 0 || y < 0 || x >= map.w || y >= map.h) return null;
  return map.tiles[y * map.w + x];
}

export function isWalkable(map, tx, ty) {
  const t = tileAt(map, tx, ty);
  return !!t && t.kind === 'floor';
}

function canStand(map, tx, ty) {
  return (
    isWalkable(map, tx - RADIUS, ty - RADIUS) &&
    isWalkable(map, tx + RADIUS, ty - RADIUS) &&
    isWalkable(map, tx - RADIUS, ty + RADIUS) &&
    isWalkable(map, tx + RADIUS, ty + RADIUS)
  );
}

/** Advance one step. input: { dx, dy } in screen directions (-1..1). Returns events this step. */
export function stepWorld(world, input, dt) {
  world.events = [];
  const p = world.player;
  const d = screenDirToTile(input.dx ?? 0, input.dy ?? 0);
  if (input.dx) p.facing = input.dx < 0 ? -1 : 1;
  // axis-separated movement so the player slides along walls
  const nx = p.tx + d.tx * SPEED * dt;
  if (canStand(world.map, nx, p.ty)) p.tx = nx;
  const ny = p.ty + d.ty * SPEED * dt;
  if (canStand(world.map, p.tx, ny)) p.ty = ny;

  for (const c of world.map.coins) {
    if (!c.taken && Math.hypot(c.tx - p.tx, c.ty - p.ty) < 0.45) {
      c.taken = true;
      world.score += 1;
      world.events.push({ type: 'coin', coin: c });
    }
  }
  return world.events;
}
