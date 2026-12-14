// Animals painted in code with pixelfx: one parametric four-legged body (an ellipse barrel, a neck capsule, a head
// and muzzle, four legs and a tail) lit from the top left in three hard steps like the villagers, with per-kind
// extras (a cow's patches and horns, a horse's mane, a sheep's wool, a goat's horns and beard, a pig's snout and
// curly tail, a bear's round ears). Young animals use the same body at 0.65 with a bigger head.
//
// One sheet per (species, young): one profile row of COLS frames, facing screen-right (flip for left).
import { createFrame, painterFor, composite, ramp } from 'pixelfx';

export const AW = 26;
export const AH = 22;
export const AFOOT = [13, 20];
export const ACOLS = { idle: 0, walk: 1, eat: 5, rear: 6 };
export const ANCOLS = 7;
export const ANIMAL_KINDS = ['cow', 'horse', 'sheep', 'goat', 'pig', 'bear', 'wolf']; // wolf: a gate monster (rules/monsters.js)
export const animalKey = (species, young = false) => `ani-${species}${young ? '-young' : ''}`;

const SHADOW = (100 << 24) >>> 0;
const hoof = ramp(['#050404', '#0e0b09', '#17120e', '#201a14']);
const horn = ramp(['#1a1612', '#6b6050', '#8a7d68', '#a89a80']);

// rx, ry: barrel half-size; leg: leg length; lw: leg half-width; neck: [dx, dy] shoulder->head; head: [rx, ry];
// muzzle: [len, ry]; tail: [dx, dy] from the rump
const KINDS = {
  cow: {
    pal: ramp(['#14110f', '#6e655c', '#8b8177', '#a69b8e']),
    dark: ramp(['#0a0807', '#1f1a16', '#2b241f', '#372f28']),
    rx: 6.6, ry: 3.3, leg: 5, lw: 0.75, neck: [2.6, -2.4], head: [2.1, 1.8], muzzle: [2, 1.35], tail: [-1.2, 4.6],
  },
  horse: {
    pal: ramp(['#120b07', '#4a2e1c', '#613d26', '#7b5133']),
    dark: ramp(['#060404', '#120d0a', '#1c1510', '#271d16']),
    rx: 6, ry: 2.9, leg: 6.6, lw: 0.65, neck: [3, -4.6], head: [1.6, 1.35], muzzle: [2.6, 1.05], tail: [-1.8, 5],
  },
  sheep: {
    pal: ramp(['#1d1b17', '#857f70', '#a09886', '#bdb59f']),
    dark: ramp(['#090807', '#1b1916', '#27231f', '#332e29']),
    rx: 5, ry: 3.4, leg: 3.4, lw: 0.6, neck: [2.2, -1.8], head: [1.7, 1.6], muzzle: [1.5, 1.05], tail: [-0.6, 1.4],
  },
  goat: {
    pal: ramp(['#14110e', '#5c5246', '#75695a', '#908370']),
    dark: ramp(['#08070a', '#1a1716', '#26221f', '#322d28']),
    rx: 4.5, ry: 2.5, leg: 4.6, lw: 0.55, neck: [2.2, -3], head: [1.4, 1.2], muzzle: [1.6, 0.95], tail: [-0.8, -1.4],
  },
  pig: {
    pal: ramp(['#1c100f', '#764a45', '#8f5e58', '#a9746c']),
    dark: ramp(['#0e0807', '#3a2421', '#4b2f2b', '#5c3a35']),
    rx: 5.2, ry: 3, leg: 2.6, lw: 0.7, neck: [1.4, -0.6], head: [2, 1.8], muzzle: [1.2, 1.1], tail: [-0.4, -1],
  },
  wolf: { // iron-fanged, from the gates: lean, long-legged, a low head and a brush tail; eyes lit
    pal: ramp(['#0c0d10', '#3a3e46', '#4c525c', '#646c78']),
    dark: ramp(['#040406', '#111318', '#1a1d24', '#242830']),
    rx: 5.6, ry: 2.5, leg: 4.8, lw: 0.6, neck: [2.6, -1.4], head: [1.6, 1.3], muzzle: [2.3, 0.85], tail: [-3, 0.8],
  },
  bear: {
    pal: ramp(['#0b0706', '#2f1e15', '#3f291c', '#513626']),
    dark: ramp(['#050303', '#170f0b', '#22160f', '#2d1d14']),
    rx: 7, ry: 4, leg: 4.2, lw: 1.15, neck: [2.2, -1.2], head: [2.4, 2.1], muzzle: [1.6, 1.15], tail: [-0.3, 0.6],
  },
};

function seg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  const ox = px - (ax + dx * t), oy = py - (ay + dy * t);
  const d = Math.hypot(ox, oy);
  return [d, d ? ox / d : 0, d ? oy / d : 0, t];
}
const lit = (nx, ny, bias = 0) => {
  const l = -0.75 * nx - 0.55 * ny + bias;
  return l > 0.38 ? 3 : l < -0.3 ? 1 : 2;
};
const hash = (x, y) => {
  let h = (Math.floor(x) * 374761393 + Math.floor(y) * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The pose of a column: leg swing phase, body tilt, head drop. */
function poseOf(col) {
  if (col === ACOLS.eat) return { ph: null, tilt: 0, graze: 1, bob: 0 };
  if (col === ACOLS.rear) return { ph: null, tilt: -0.55, graze: 0, bob: 0, rear: true };
  if (col >= ACOLS.walk && col < ACOLS.eat) {
    const ph = ((col - ACOLS.walk) / 4) * Math.PI * 2;
    return { ph, tilt: 0, graze: 0, bob: Math.abs(Math.cos(ph)) < 0.5 ? -1 : 0 };
  }
  return { ph: null, tilt: 0, graze: 0, bob: 0 };
}

function parts(species, young, col) {
  const K = KINDS[species];
  const s = young ? 0.65 : 1;
  const hs = young ? 1.25 : 1; // a young head is big for its body
  const [fx, fy] = AFOOT;
  const pose = poseOf(col);
  const rx = K.rx * s, ry = K.ry * s, leg = K.leg * s, lw = Math.max(0.5, K.lw * s);
  // the barrel's centre; rearing pivots on the hind feet
  const c0 = { x: fx - 0.5, y: fy - leg - ry * 0.55 + pose.bob };
  const hip = { x: c0.x - rx * 0.7, y: fy - leg };
  const rot = (p) => {
    if (!pose.tilt) return p;
    const cs = Math.cos(pose.tilt), sn = Math.sin(pose.tilt);
    const dx = p.x - hip.x, dy = p.y - hip.y;
    return { x: hip.x + dx * cs - dy * sn, y: hip.y + dx * sn + dy * cs };
  };
  const c = rot(c0);
  const shoulder = rot({ x: c0.x + rx * 0.62, y: c0.y - ry * 0.25 });
  const rump = rot({ x: c0.x - rx * 0.9, y: c0.y - ry * 0.3 });
  let head = pose.graze
    ? { x: shoulder.x + K.neck[0] * s + 1.2, y: fy - K.head[1] * s * hs - 0.4 }
    : { x: shoulder.x + K.neck[0] * s, y: shoulder.y + K.neck[1] * s };
  if (pose.rear) head = { x: head.x - 0.6, y: head.y - 0.6 };
  const hrx = K.head[0] * s * hs, hry = K.head[1] * s * hs;
  const mDir = pose.graze ? [0.35, 0.95] : pose.rear ? [0.9, 0.45] : species === 'horse' ? [0.55, 0.85] : [1, 0.18];
  const mLen = K.muzzle[0] * s * hs, mry = K.muzzle[1] * s * hs;
  const mTip = { x: head.x + mDir[0] * (hrx + mLen * 0.6), y: head.y + mDir[1] * (hrx + mLen * 0.6) };

  // legs: [hind far, hind near, fore far, fore near]
  const legs = [[-0.72, true], [-0.55, false], [0.5, true], [0.68, false]].map(([k, far], i) => {
    const fore = i >= 2;
    const sw = pose.ph === null ? 0 : Math.sin(pose.ph + (far ? Math.PI : 0) + (fore ? Math.PI / 2 : 0)) * 1.4 * s;
    const top = rot({ x: c0.x + rx * k, y: c0.y + ry * 0.3 });
    let foot = { x: c0.x + rx * k + sw, y: fy };
    if (pose.rear && fore) foot = { x: top.x + 2.2 * s + (far ? -0.6 : 0.4), y: top.y + leg * 0.55 }; // paws up
    const lift = pose.ph === null ? 0 : Math.max(0, Math.sin(pose.ph + (far ? Math.PI : 0) + (fore ? Math.PI / 2 : 0))) * 0.9;
    if (!pose.rear || !fore) foot.y -= lift;
    return { top, foot, far, fore };
  });

  const P = K.pal, D = K.dark;
  const out = [];
  const part = (pal, fn) => out.push({ pal, fn });
  const legPart = (l) => part(P, (x, y) => {
    const [d, nx, ny, t] = seg(x, y, l.top.x, l.top.y, l.foot.x, l.foot.y);
    const w = lw * (species === 'bear' ? 1 - t * 0.15 : 1 - t * 0.25);
    if (d > w + 0.15) return null;
    if (t > 0.86 && !(pose.rear && l.fore)) return { pal: species === 'sheep' || species === 'bear' ? D : hoof, step: species === 'bear' ? 1 : 2 };
    if (species === 'sheep') return { pal: D, step: l.far ? 1 : 2 };
    const st = lit(nx, ny) - (l.far ? 1 : 0);
    return Math.max(1, st);
  });

  // front to back: near legs, horns/ears, head and muzzle, neck, body, far legs, tail
  for (const l of legs.filter((l) => !l.far)) legPart(l);

  if (species === 'goat') {
    part(horn, (x, y) => { // two horns sweeping back from the crown
      const [d, , , t] = seg(x, y, head.x - 0.2, head.y - hry * 0.7, head.x - 1.6 * s * hs, head.y - hry - 1.6 * s * hs);
      return d <= 0.55 * (1 - t * 0.4) + 0.1 ? (t < 0.5 ? 3 : 2) : null;
    });
    part(D, (x, y) => { // beard
      const [d] = seg(x, y, mTip.x - 0.6, mTip.y + mry * 0.7, mTip.x - 0.9, mTip.y + mry + 1.2 * s);
      return d <= 0.5 ? 1 : null;
    });
  }
  if (species === 'cow' && !young) {
    part(horn, (x, y) => {
      const [d] = seg(x, y, head.x - 0.3, head.y - hry * 0.8, head.x + 0.6, head.y - hry - 1.3);
      return d <= 0.5 ? 3 : null;
    });
  }
  // ears
  const ear = species === 'bear' || species === 'pig' ? 'round' : 'point';
  part(species === 'sheep' ? D : P, (x, y) => {
    const ex = head.x - hrx * 0.45, ey = head.y - hry * 0.85;
    if (ear === 'round') {
      const u = (x - ex) / (0.9 * s * hs + 0.2), v = (y - ey) / (0.9 * s * hs + 0.2);
      return u * u + v * v <= 1 ? (species === 'bear' ? 2 : 3) : null;
    }
    const [d, , , t] = seg(x, y, ex, ey + 0.5, ex - 0.5, ey - 1.2 * s * hs);
    return d <= 0.55 * (1 - t * 0.5) + 0.05 ? 2 : null;
  });
  // muzzle and nose
  part(species === 'sheep' ? D : P, (x, y) => {
    const [d, nx, ny, t] = seg(x, y, head.x, head.y, mTip.x, mTip.y);
    const r = mry * (1 - t * 0.2);
    if (d > r) return null;
    if (t > 0.82) {
      if (species === 'pig') return { pal: D, step: 2 }; // the flat snout disc
      return { pal: D, step: 1 };
    }
    if (species === 'cow' && t > 0.55) return { pal: D, step: 3 };
    return lit(nx * d / r, ny * d / r);
  });
  // head: eye and lit skull
  part(species === 'sheep' ? D : P, (x, y) => {
    const u = (x - head.x) / hrx, v = (y - head.y) / hry;
    if (u * u + v * v > 1) return null;
    const exy = [head.x + hrx * 0.25, head.y - hry * 0.2];
    if (Math.abs(x - exy[0]) < 0.5 && Math.abs(y - exy[1]) < 0.5 && !pose.graze) return { pal: hoof, step: 0 };
    if (species === 'sheep' && v < -0.2) return { pal: P, step: 3 }; // a woolly crown
    return lit(u, v, 0.1);
  });
  if (species === 'horse') {
    part(D, (x, y) => { // the mane along the top of the neck
      const [d, , , t] = seg(x, y, shoulder.x - 0.8, shoulder.y - 1.1, head.x - hrx * 0.6, head.y - hry * 0.9);
      return d <= 0.85 && t > 0.05 ? (hash(x, y * 3) < 0.35 ? 1 : 2) : null;
    });
  }
  // neck
  part(species === 'sheep' ? P : P, (x, y) => {
    const nr = Math.max(hry, ry * 0.55) * (species === 'horse' || species === 'goat' ? 0.75 : 0.95);
    const [d, nx, ny] = seg(x, y, shoulder.x, shoulder.y, head.x, head.y);
    if (d > nr) return null;
    if (species === 'sheep' && (d > nr * 0.7 && hash(x, y) < 0.3)) return 2;
    return lit(nx * d / nr, ny * d / nr);
  });
  // barrel
  part(P, (x, y) => {
    const cs = Math.cos(-pose.tilt), sn = Math.sin(-pose.tilt);
    const dx = x - c.x, dy = y - c.y;
    const lx = dx * cs - dy * sn, ly = dx * sn + dy * cs;
    let u = lx / rx, v = ly / ry;
    if (species === 'sheep') { // bumpy wool rim
      const ang = Math.atan2(v, u);
      const bump = 1 + 0.09 * Math.cos(ang * 9);
      u /= bump; v /= bump;
    }
    if (species === 'bear') v = ly / (ry * (lx > 0 ? 1.05 : 0.95)); // a shoulder hump
    const r2 = u * u + v * v;
    if (r2 > 1) return null;
    const st = lit(u, v);
    if (species === 'cow' && !young && (Math.hypot(lx + rx * 0.4, ly + ry * 0.25) < 1.7 || Math.hypot(lx - rx * 0.25, ly - ry * 0.3) < 1.3)) return { pal: D, step: st }; // two dark patches
    if (species === 'sheep') return hash(x, y) < 0.18 && st > 1 ? st - 1 : st;
    if (species === 'pig' && v > 0.55) return 1;
    return st;
  });
  for (const l of legs.filter((l) => l.far)) legPart(l);
  // tail
  part(species === 'horse' ? D : P, (x, y) => {
    if (species === 'pig') { // a curl
      const u = x - (rump.x - 0.8), v = y - (rump.y - 0.6);
      const r = Math.hypot(u, v);
      return r > 0.5 && r < 1.3 ? 2 : null;
    }
    const tip = { x: rump.x + K.tail[0] * s, y: rump.y + K.tail[1] * s };
    const [d, , , t] = seg(x, y, rump.x, rump.y, tip.x, tip.y);
    const w = species === 'horse' ? 0.6 + t * 0.5 : 0.45;
    if (d > w) return null;
    if (species === 'cow' && t > 0.8) return { pal: D, step: 1 };
    return species === 'horse' ? (hash(x * 3, y) < 0.3 ? 1 : 2) : 1;
  });
  return { parts: out, cx: c0.x };
}

function outline(rgba, w, h) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] > 200;
  const edge = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (solid(x, y) && (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))) edge.push((y * w + x) * 4);
  for (const i of edge) {
    rgba[i] = (rgba[i] * 0.5) | 0;
    rgba[i + 1] = (rgba[i + 1] * 0.5) | 0;
    rgba[i + 2] = (rgba[i + 2] * 0.5) | 0;
  }
}

export function animalFrame(species, young, col) {
  const { parts: ps, cx } = parts(species, young, col);
  const frame = createFrame(AW, AH);
  const p = painterFor(frame);
  p.place(0, 0);
  const sr = KINDS[species].rx * (young ? 0.65 : 1) + 1;
  p.shade(0, 0, AW - 1e-6, AH - 1e-6, (fx, fy) => {
    const x = Math.floor(fx) + 0.5, y = Math.floor(fy) + 0.5;
    for (const part of ps) {
      const s = part.fn(x, y);
      if (s === null || s === undefined || s === false) continue;
      if (typeof s === 'object') return s.pal[s.step];
      return part.pal[s];
    }
    const u = (x - cx) / sr, v = (y - (AFOOT[1] + 0.3)) / 1.6;
    return u * u + v * v <= 1 ? SHADOW : 0;
  });
  const rgba = composite(frame, new Uint8ClampedArray(AW * AH * 4), null);
  outline(rgba, AW, AH);
  return rgba;
}

function sheet(species, young) {
  const w = AW * ANCOLS, h = AH;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let col = 0; col < ANCOLS; col++) {
    const f = animalFrame(species, young, col);
    for (let y = 0; y < AH; y++) rgba.set(f.subarray(y * AW * 4, (y + 1) * AW * 4), (y * w + col * AW) * 4);
  }
  return { w, h, rgba };
}

/** Every animal sheet: { [animalKey]: { w, h, rgba } }, one row of ANCOLS frames of AW x AH. */
export function makeAnimals() {
  const out = {};
  for (const k of ANIMAL_KINDS) {
    out[animalKey(k)] = sheet(k, false);
    out[animalKey(k, true)] = sheet(k, true);
  }
  return out;
}
