// Dungeon art painted with pixelfx (rules/dungeon.js grids): iso flagstone floor tiles and wall blocks of dark,
// cold stone, lit from the top left in hard steps like the town, with cracks and moss picked by a hash; a gate's
// rank tints the mortar faintly. The scene draws the floor into one texture and each wall as a sprite with its
// iso depth. The portals themselves are pixelfx's arcane/portal, run live by FxLayer.
import { createFrame, painterFor, composite, ramp } from 'pixelfx';

export const TW = 32, TH = 16; // a tile, as in iso.js
export const WALL_H = 14; // px a wall block rises
export const FLOOR_VARIANTS = 4, WALL_VARIANTS = 3;

const STONE = ramp(['#0a0b0f', '#1e2129', '#282c37', '#343a47', '#444b5c']);
const WALLP = ramp(['#08090c', '#181b21', '#22262f', '#2e3340', '#3c4252']);
const MOSS = ramp(['#0a1008', '#16220f', '#1f2f15']);

const hash = (x, y, s) => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function paint(w, h, fn) {
  const frame = createFrame(w, h);
  const p = painterFor(frame);
  p.place(0, 0);
  p.shade(0, 0, w - 1e-6, h - 1e-6, (x, y) => fn(Math.floor(x), Math.floor(y)));
  return composite(frame, new Uint8ClampedArray(w * h * 4), null);
}

/** Inside the diamond whose top vertex is (16, top): its (u, v) in 0..1 along the two tile axes, else null. */
function diamond(x, y, top) {
  const px = x + 0.5 - TW / 2, py = y + 0.5 - top;
  const u = py / TH + px / TW, v = py / TH - px / TW;
  return u >= 0 && u < 1 && v >= 0 && v < 1 ? [u, v] : null;
}

/** Four big flagstones per tile with dark joints; variant v moves the cracks and moss. 32 x 16, origin (16, 0). */
export function floorTile(v) {
  const rgba = paint(TW, TH, (x, y) => {
    const d = diamond(x, y, 0);
    if (!d) return 0;
    const [u, w] = d;
    const su = Math.floor(u * 2), sw = Math.floor(w * 2);
    const fu = u * 2 - su, fw = w * 2 - sw;
    if (fu < 0.07 || fw < 0.07) return STONE[0]; // joints
    const n = hash(su + v * 3, sw, 7);
    let step = n < 0.3 ? 1 : n < 0.8 ? 2 : 3;
    if (fu < 0.18 || fw < 0.18) step = Math.min(4, step + 1); // the lit top-left edge of each stone
    else if (fu > 0.88 || fw > 0.88) step = Math.max(1, step - 1);
    if (hash(x, y, v + 11) < 0.04) return STONE[1]; // grit
    if (Math.abs(fu - fw - (hash(su, sw, v) - 0.5) * 0.8) < 0.05 && hash(su, sw, v + 5) < 0.35) return STONE[0]; // a crack
    if (v === 3 && su === 1 && sw === 0 && hash(x, y, 3) < 0.5) return MOSS[1 + (fu < 0.5 ? 1 : 0)];
    return STONE[step];
  });
  return { w: TW, h: TH, ox: 16, oy: 0, rgba };
}

/** A block of rough stone: a top face and two lit sides. 32 x (16 + WALL_H), origin (16, WALL_H + 8): the floor centre. */
export function wallBlock(v) {
  const H = TH + WALL_H;
  const rgba = paint(TW, H, (x, y) => {
    const top = diamond(x, y, 0);
    if (top) {
      const [u, w] = top;
      if (u > 0.94 || w > 0.94) return WALLP[2];
      return WALLP[hash(Math.floor(u * 3), Math.floor(w * 3), v) < 0.5 ? 3 : 4];
    }
    // the sides: below the top diamond's lower edges, down WALL_H px
    const px = x + 0.5 - TW / 2;
    const edge = TH - Math.abs(px) / 2; // the top face's lower edge at this column
    if (y + 0.5 < edge || y + 0.5 > edge + WALL_H) return 0;
    const depth = y + 0.5 - edge;
    const left = px < 0;
    // courses of stone: a joint every 5 px, staggered blocks
    const course = Math.floor(depth / 5);
    const along = left ? -px : px;
    const brick = Math.floor((along + course * 4 + v * 3) / 7);
    if (depth % 5 < 1 || (along + course * 4 + v * 3) % 7 < 1) return WALLP[0];
    let step = left ? 2 : 1;
    if (hash(brick, course, v + (left ? 0 : 9)) < 0.3) step += left ? 1 : 0;
    if (depth > WALL_H - 3 && hash(x, y, v + 4) < 0.4) return MOSS[0];
    if (Math.abs(px) < 1) return WALLP[0];
    return WALLP[step];
  });
  return { w: TW, h: H, ox: 16, oy: WALL_H + 8, rgba };
}

/** Rank tints for the portals (arcane/portal palettes), E..S, and the dungeon's exit. */
export const PORTAL_PAL = [
  ['#0b0f16', '#1a2a3e', '#2c4a6a', '#4a7aa6', '#7fb0d8', '#b8d8f0', '#e6f4ff'], // E: pale blue
  ['#08120a', '#14301a', '#24522c', '#3a7a44', '#62a868', '#9ad09a', '#d8f4d0'], // D: green
  ['#141008', '#3a2c0c', '#6a5214', '#a07e22', '#d0ac3a', '#f0d670', '#fff6c0'], // C: gold
  ['#160a04', '#40180a', '#702a10', '#a8481a', '#e0742c', '#f8a660', '#ffe0b8'], // B: orange
  ['#160404', '#420a0a', '#741414', '#aa2420', '#de4a3a', '#f88a78', '#ffd6cc'], // A: red
  ['#0c0616', '#26103e', '#42206a', '#6a38a0', '#9a62d0', '#c89af0', '#f0e0ff'], // S: violet
];
export const EXIT_PAL = ['#04100e', '#0a2a26', '#145048', '#207a6c', '#3aaa96', '#7ad8c4', '#d4fff4'];
