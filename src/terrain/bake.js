// Bakes terrain into RGBA with pixelfx: a frame, Painter.shade() running the terrain shader, composite().
import { createFrame, painterFor, composite } from 'pixelfx';
import { tileToWorld, TILE_W, TILE_H } from '../rules/iso.js';
import { shadeAt } from './shader.js';

export const CHUNK = 16; // tiles per chunk side
const PAD = 4; // px for the cliff faces under the bottom edge

/** World-pixel bounds of a block of tiles [x0, x1) x [y0, y1). */
export function tileBounds(x0, y0, x1, y1) {
  const left = tileToWorld(x0, y1).x;
  const right = tileToWorld(x1, y0).x;
  const top = tileToWorld(x0, y0).y;
  const bottom = tileToWorld(x1, y1).y + PAD;
  return { x: Math.floor(left), y: Math.floor(top), w: Math.ceil(right - left), h: Math.ceil(bottom - top) };
}

/**
 * Shade the world rect { x, y, w, h } into RGBA (Uint8ClampedArray, w*h*4).
 * owns(tx, ty) limits it to pixels over tiles this chunk owns, so neighbouring chunks never overlap.
 */
export function bakeRect(ctx, rect, owns = null, out = new Uint8ClampedArray(rect.w * rect.h * 4)) {
  const frame = createFrame(rect.w, rect.h, rect.x, rect.y);
  const p = painterFor(frame);
  p.place(0, 0);
  p.shade(rect.x, rect.y, rect.x + rect.w - 1e-6, rect.y + rect.h - 1e-6, (wx, wy) => {
    if (owns && !owns(wx, wy)) return 0;
    return shadeAt(ctx, wx, wy, Math.floor(wx), Math.floor(wy));
  });
  return composite(frame, out, null);
}

/** Pixel rect touched when tile (x, y) changes, padded for wobbly borders and cliff faces. */
export function tileDirtyRect(x, y) {
  const r = tileBounds(x - 1, y - 1, x + 2, y + 2);
  return r;
}

export { TILE_W, TILE_H };
