// Props preview: node tools/props-render.mjs -> records/terrain/props.png (4x, on a terrain-coloured strip)
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePNG } from '../node_modules/pixelfx/tools/lib/png.mjs';
import { makeProps } from '../src/terrain/props.js';

const props = Object.values(makeProps());
const k = 4, gap = 4;
const W = props.reduce((s, p) => s + p.w + gap, gap), H = Math.max(...props.map((p) => p.h)) + gap * 2;
const out = new Uint8ClampedArray(W * k * H * k * 4);
const base = [0x2b, 0x34, 0x20];
for (let i = 0; i < out.length; i += 4) out.set([...base, 255], i);
let x0 = gap;
for (const p of props) {
  const y0 = H - gap - p.h;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const i = (y * p.w + x) * 4; const a = p.rgba[i + 3] / 255; if (!a) continue;
    for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) {
      const j = (((y0 + y) * k + yy) * W * k + (x0 + x) * k + xx) * 4;
      for (let c = 0; c < 3; c++) out[j + c] = out[j + c] * (1 - a) + p.rgba[i + c] * a;
    }
  }
  x0 += p.w + gap;
}
mkdirSync('records/terrain', { recursive: true });
writeFileSync('records/terrain/props.png', encodePNG(W * k, H * k, out));
console.log('records/terrain/props.png');
