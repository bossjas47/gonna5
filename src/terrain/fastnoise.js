// pixelfx's rand / noise2 / fbm (src/core/math.js), unrolled for three integer arguments. The numbers are the same
// bit for bit; only the speed differs (no rest arguments, no loop over them), which matters when the terrain shader
// runs on hundreds of thousands of pixels per chunk of a 2000 x 2000 map.

function hash3(a, b, c) {
  let h = 0x9e3779b9;
  h = Math.imul(h ^ (a | 0), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h ^ (b | 0), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h ^ (c | 0), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** rand(a, b, seed) of pixelfx: [0, 1). */
export const rand = (a, b, c) => hash3(a, b, c) / 4294967296;

export function noise2(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash3(ix, iy, seed) / 4294967296, b = hash3(ix + 1, iy, seed) / 4294967296;
  const c = hash3(ix, iy + 1, seed) / 4294967296, d = hash3(ix + 1, iy + 1, seed) / 4294967296;
  const top = a + (b - a) * ux, bot = c + (d - c) * ux;
  return (top + (bot - top) * uy) * 2 - 1;
}

export function fbm(x, y, seed = 0, octaves = 3) {
  let s = 0, a = 0.5, n = 0;
  for (let o = 0; o < octaves; o++) {
    s += noise2(x, y, seed + o * 101) * a;
    n += a;
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return s / n;
}
