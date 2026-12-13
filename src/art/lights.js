// Night lights painted with pixelfx: a torch post, a small looping flame, a soft warm halo, and the colour
// grading of the day. The flame is a tiny hand-scaled cousin of pixelfx's fire/torch (that one is 72 x 120 px,
// bigger than a house here): a teardrop that licks and leans with seamless loop noise, hard ramp steps,
// white only in the hottest core.
import { createFrame, painterFor, composite, ramp, noise2 } from 'pixelfx';

const FLAME = ramp(['#4a1712', '#8a1f17', '#c9281f', '#f2561d', '#ff8a2a', '#ffc23d', '#ffe26b']);
const WOOD = ramp(['#0f0a07', '#24170e', '#3b2a1c', '#564028']);
const IRON = ramp(['#0d0b12', '#26232d', '#45404f']);

function paint(w, h, fn) {
  const frame = createFrame(w, h);
  const p = painterFor(frame);
  p.place(0, 0);
  p.shade(0, 0, w - 1e-6, h - 1e-6, (x, y) => fn(Math.floor(x), Math.floor(y)));
  return composite(frame, new Uint8ClampedArray(w * h * 4), null);
}

/** A torch post, 5 x 13 px; origin (2, 12) at its foot. The pitch wrap sits at y 1..3. */
export function torchPost() {
  const w = 5, h = 13;
  const rgba = paint(w, h, (x, y) => {
    if (y <= 3 && x >= 1 && x <= 3) {
      if (y === 3) return IRON[x === 1 ? 2 : 1]; // iron cup
      return y === 1 ? WOOD[0] : WOOD[1]; // pitch-soaked wrap
    }
    if (y > 3 && y < 12 && x === 2) return WOOD[y < 6 ? 3 : 2];
    if (y > 3 && y < 12 && x === 3) return WOOD[1];
    if (y === 12 && x >= 1 && x <= 3) return WOOD[1];
    return 0;
  });
  return { w, h, ox: 2, oy: 12, rgba };
}

/** FRAMES looping flame frames of FLAME_W x FLAME_H, side by side; origin (3, FLAME_H - 1) at the wrap. */
export const FLAME_W = 7;
export const FLAME_H = 11;
export const FLAME_FRAMES = 6;

export function flameSheet() {
  const w = FLAME_W * FLAME_FRAMES, h = FLAME_H;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let f = 0; f < FLAME_FRAMES; f++) {
    const ph = (f / FLAME_FRAMES) * Math.PI * 2;
    const lean = Math.sin(ph) * 0.6;
    const tall = 7.2 + Math.sin(ph * 2 + 1) * 1.1;
    const one = paint(FLAME_W, FLAME_H, (x, y) => {
      const hgt = FLAME_H - 1 - y + 0.5; // height above the wrap
      const t = hgt / tall; // 0 base .. 1 tip
      if (t > 1 || hgt < 0) return 0;
      const cx = 3.5 + lean * t * t * 2;
      // a teardrop: round at the base, licking to a point
      const half = 2.6 * Math.pow(1 - t, 0.75) * Math.min(1, 0.55 + t * 3);
      // loop noise on a circle of the phase, so frame N wraps into frame 0; it only moves the edge
      const n = noise2(x * 0.6 + Math.cos(ph) * 1.2, y * 0.5 + Math.sin(ph) * 1.2, 3);
      const d = Math.abs(x + 0.5 - cx) / Math.max(half, 0.01);
      if (d > 1 + (n - 0.5) * 0.5) return 0;
      const heat = 1 - 0.55 * d - 0.65 * t + (n - 0.5) * 0.2;
      return heat > 0.78 ? FLAME[6] : heat > 0.64 ? FLAME[5] : heat > 0.5 ? FLAME[4] : heat > 0.37 ? FLAME[3] : heat > 0.25 ? FLAME[2] : FLAME[1];
    });
    for (let y = 0; y < h; y++) rgba.set(one.subarray(y * FLAME_W * 4, (y + 1) * FLAME_W * 4), (y * w + f * FLAME_W) * 4);
  }
  return { w, h, rgba };
}

/** A soft warm halo for additive blending: an iso ellipse, w x w/2, brightest in the middle. */
export function halo(w = 64) {
  const h = w / 2;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5 - w / 2) / (w / 2), v = (y + 0.5 - h / 2) / (h / 2);
      const d = Math.min(1, Math.hypot(u, v));
      const a = (1 - d) ** 2.4;
      const i = (y * w + x) * 4;
      rgba[i] = 255;
      rgba[i + 1] = 150;
      rgba[i + 2] = 70;
      rgba[i + 3] = Math.round(a * 255);
    }
  }
  return { w, h, rgba };
}

// ---------------------------------------------------------------- the day's light

// Colour gains through the day [hour, r, g, b, desaturation]: cold blue nights, a rosy dawn, a bright
// morning, a warm low sun at dusk. Interpolated linearly, wrapping at 24.
const KEYS = [
  [0, 0.34, 0.4, 0.66, 0.45],
  [4.5, 0.34, 0.4, 0.66, 0.45],
  [6, 0.9, 0.72, 0.68, 0.15],
  [8, 1.32, 1.24, 1.12, 0],
  [12, 1.34, 1.3, 1.22, 0],
  [16.5, 1.22, 1.12, 0.98, 0],
  [18.5, 1.0, 0.74, 0.6, 0.05],
  [20.5, 0.48, 0.48, 0.7, 0.3],
  [24, 0.34, 0.4, 0.66, 0.45],
];

/** Light at an hour: { r, g, b, desat, night } where night is 0 by day and 1 in the dead of night. */
export function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (KEYS[i + 1][0] < h) i++;
  const [h0, ...a] = KEYS[i];
  const [h1, ...b] = KEYS[i + 1];
  const t = (h - h0) / (h1 - h0);
  const [r, g, bl, desat] = a.map((v, k) => v + (b[k] - v) * t);
  const lum = (r + g + bl) / 3;
  const night = Math.max(0, Math.min(1, (1.0 - lum) / 0.5));
  return { r, g, b: bl, desat, night };
}

/** A 4 x 5 colour matrix (Phaser ColorMatrix.set) for that light: partial desaturation, then per-channel gain. */
export function skyMatrix({ r, g, b, desat }) {
  const s = desat;
  const L = [0.3, 0.59, 0.11];
  const row = (gain, ch) => [0, 1, 2].map((k) => gain * ((k === ch ? 1 - s : 0) + s * L[k]));
  return [...row(r, 0), 0, 0, ...row(g, 1), 0, 0, ...row(b, 2), 0, 0, 0, 0, 0, 1, 0];
}
