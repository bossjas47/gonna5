// Isometric math. Plain module: no Phaser import, so it runs under `node --test`.
// Tile space: (tx, ty) on the ground grid, z = height in blocks.
// World space: Phaser pixels, the diamond's top-centre at tileToWorld.

export const VIEW_W = 480;
export const VIEW_H = 270;
export const TILE_W = 32; // diamond width (2:1 dimetric "isometric")
export const TILE_H = 16; // diamond height
export const BLOCK_H = 8; // pixel height of one z level (see docs/features/terrain-art)

export function tileToWorld(tx, ty, z = 0) {
  return {
    x: (tx - ty) * (TILE_W / 2),
    y: (tx + ty) * (TILE_H / 2) - z * BLOCK_H,
  };
}

/** Inverse of tileToWorld at height z (fractional tile coords). */
export function worldToTile(x, y, z = 0) {
  const yy = y + z * BLOCK_H;
  const a = x / (TILE_W / 2);
  const b = yy / (TILE_H / 2);
  return { tx: (a + b) / 2, ty: (b - a) / 2 };
}

/**
 * Draw order for 2.5D: things further "south" (larger tx + ty) and higher draw later.
 * Use for every sprite that lives on the grid so walls, props and actors overlap correctly.
 */
export function isoDepth(tx, ty, z = 0) {
  return (tx + ty) * 100 + z * 10;
}

/** Screen-relative input (up = up on screen) to a tile-space direction, normalised. */
export function screenDirToTile(dx, dy) {
  // screen up (0,-1) -> tile (-1,-1); screen right (1,0) -> tile (1,-1)
  let tx = dx + dy;
  let ty = dy - dx;
  const len = Math.hypot(tx, ty);
  if (len === 0) return { tx: 0, ty: 0 };
  return { tx: tx / len, ty: ty / len };
}

/**
 * Distance with exact IEEE arithmetic (sqrt is correctly rounded everywhere; Math.hypot is not), so every browser
 * in a multiplayer room computes the same world. Rules use this, never Math.hypot / sin / cos / pow.
 */
export const dist = (dx, dy) => Math.sqrt(dx * dx + dy * dy);
