// Medieval buildings painted in code with pixelfx, in the terrain's dark palette.
// Each building is a per-pixel shader over iso geometry: a pixel is mapped back onto the faces it could lie on
// (front roof, gable, walls, back roof, shadow) in front-to-back order, and the first face it hits is shaded
// with that face's own texture coordinates (u along the wall, z up the wall, s down the roof slope).
import { createFrame, painterFor, composite, fbm, noise2, rand, ramp, clamp } from 'pixelfx';
import { dq } from '../terrain/shader.js';
import { makeHalls } from './castle.js';
import { makeTiers } from './tiers.js';

const C = {
  daub: ramp(['#2e2a23', '#3a352c', '#463f34', '#524a3d', '#5e5546']),
  timber: ramp(['#0f0a07', '#17100b', '#21170f', '#2b1f15', '#36281b']),
  thatch: ramp(['#16130d', '#1f1b12', '#2a2418', '#352e1e', '#413824', '#4d432b', '#5a4e32']),
  stone: ramp(['#18161a', '#211e1f', '#2b2726', '#36312e', '#423b36', '#4e463f', '#5b5249']),
  slate: ramp(['#0c0e12', '#12161b', '#191e24', '#20262d', '#283038', '#313a43']),
  glow: ramp(['#2a1a0a', '#4e3112', '#74491a', '#9a6424', '#bf8432']),
  cloth: ramp(['#2a0f0f', '#3b1615', '#4d1e1b', '#5f2622']),
  ochre: ramp(['#2e2512', '#3e3218', '#4f401f', '#605027']),
  soil: ramp(['#120e0a', '#19130e', '#211912', '#2a2017', '#33271c']),
  crop: ramp(['#252916', '#30341c', '#3c3f22', '#4a4a29', '#585430']),
  rice: ramp(['#14200f', '#1c2c14', '#25391a', '#2f4720', '#3a5527']),
  sprout: ramp(['#16220e', '#1f3013', '#2a4119', '#36521f', '#456527']), // young shoots, a fresher green
  ripe: ramp(['#2c220d', '#433413', '#5c4819', '#765d20', '#917329', '#ad8a35']), // wheat and rice ready to cut
  paddyWater: ramp(['#0b1418', '#101d22', '#16262c', '#1d3136', '#2a4146']),
  iron: ramp(['#0e0f11', '#1a1c1f', '#272a2e']),
  shingle: ramp(['#170c09', '#24130e', '#321b13', '#402318', '#4e2c1e', '#5c3524']), // storehouse roof
  board: ramp(['#1c140d', '#2a1e14', '#382819', '#46331f', '#543d25', '#624a2d']), // weathered barn boards
};
const SHADOW = (105 << 24) >>> 0; // black, ~41% alpha: real translucency
const EDGE = C.timber[0];

/** Paint w x h with fn(x, y) -> color | 0 through a pixelfx frame; returns { w, h, ox, oy, rgba }. */
function paint(w, h, ox, oy, fn) {
  const frame = createFrame(w, h);
  const p = painterFor(frame);
  p.place(0, 0);
  p.shade(0, 0, w - 1e-6, h - 1e-6, (x, y) => fn(Math.floor(x), Math.floor(y), x, y));
  const rgba = composite(frame, new Uint8ClampedArray(w * h * 4), null);
  outline(rgba, w, h);
  return { w, h, ox, oy, rgba };
}

/** Darken opaque pixels that touch transparency, so silhouettes read on dark ground. */
function outline(rgba, w, h) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] > 200;
  const edge = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (solid(x, y) && (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1))) edge.push((y * w + x) * 4);
  for (const i of edge) {
    rgba[i] = (rgba[i] * 0.55) | 0;
    rgba[i + 1] = (rgba[i + 1] * 0.55) | 0;
    rgba[i + 2] = (rgba[i + 2] * 0.55) | 0;
  }
}

// ---------------------------------------------------------------- iso geometry
// Footprint coords (u, v) in [-1, 1] on the ground; k = px per half-unit. Screen: x = cx + (u - v) k,
// y = cy + (u + v) k / 2 - z. The visible walls are the front-left (v = +1) and front-right (u = +1).

function Geo(cx, cy, k) {
  return {
    cx, cy, k,
    /** pixel on the plane v = v1: returns { u, z } */
    onV(px, py, v1) {
      const u = (px - cx) / k + v1;
      return { u, z: cy + ((u + v1) * k) / 2 - py };
    },
    /** pixel on the plane u = u1: returns { v, z } */
    onU(px, py, u1) {
      const v = u1 - (px - cx) / k;
      return { v, z: cy + ((u1 + v) * k) / 2 - py };
    },
    /** pixel on the ground (z = z0): returns { u, v } */
    ground(px, py, z0 = 0) {
      const a = (px - cx) / k;
      const b = (2 * (py + z0 - cy)) / k;
      return { u: (a + b) / 2, v: (b - a) / 2 };
    },
    /**
     * Gable roof with the ridge along u at v = vr. The front plane runs from the ridge (s = 0, height H + R)
     * down to the eave at v = ve (s = 1, height H). Returns { u, s } for the front plane.
     */
    roofFront(px, py, H, R, vr, ve) {
      const dv = ve - vr;
      const s = (py - cy - (px - cx) / 2 + H + R - vr * k) / (dv * k + R);
      const v = vr + s * dv;
      return { u: (px - cx) / k + v, s };
    },
    roofBack(px, py, H, R, vr, vb) {
      return this.roofFront(px, py, H, R, vr, vb); // the same plane maths, sloping the other way
    },
  };
}

// ---------------------------------------------------------------- textures

function thatch(x, y, u, s, k, seed, shade = 0) {
  const streak = noise2(u * k * 0.9, s * 3, seed) * 0.25;
  let v = 0.55 - s * 0.25 + streak + fbm(u * 3, s * 3, seed + 1, 2) * 0.15 + shade;
  if (s > 0.86) v -= 0.3; // ragged eave in shadow
  if (s < 0.08) v -= 0.15; // ridge cap
  if (rand(x, y, seed + 3) < 0.05) v -= 0.2;
  return dq(C.thatch, v, x, y);
}

function slate(x, y, u, s, k, seed, shade = 0) {
  const row = Math.floor(s * 7);
  const off = row % 2 ? 0.5 : 0;
  const joint = Math.abs(((u * k) / 3 + off) % 1) < 0.18 || (s * 7) % 1 < 0.14;
  let v = 0.55 - s * 0.2 + shade + noise2(row, Math.floor((u * k) / 3 + off), seed) * 0.15;
  if (joint) v -= 0.3;
  if (s < 0.06) v -= 0.2;
  return dq(C.slate, v, x, y);
}

/** Timber-framed daub wall. u in [-1, 1] along the wall, z up, H wall height, lit: + for the bright face. */
function halfTimber(x, y, u, z, H, k, seed, lit) {
  const pu = (u + 1) * k; // px along the wall
  const W = 2 * k;
  const beam =
    pu < 1.2 || pu > W - 1.2 || z > H - 1.4 || z < 1.2 || Math.abs(pu - W / 2) < 0.7 || Math.abs(z - H * 0.55) < 0.6;
  const brace = Math.abs(pu - z * 0.9 - 1) < 0.7 && pu < W / 2 && z < H * 0.55;
  if (beam || brace) return dq(C.timber, 0.55 + lit * 0.4 + noise2(pu, z, seed) * 0.15, x, y);
  let v = 0.55 + lit * 0.45 + fbm(pu / 3, z / 3, seed + 2, 2) * 0.3 - (z < 3 ? 0.25 : 0); // dirt splash low
  return dq(C.daub, v, x, y);
}

function ashlar(x, y, u, z, k, seed, lit) {
  const pu = (u + 1) * k;
  const row = Math.floor(z / 3);
  const off = row % 2 ? 2 : 0;
  const joint = z % 3 < 0.8 || (pu + off) % 4 < 0.8;
  let v = 0.5 + lit * 0.4 + noise2(row, Math.floor((pu + off) / 4), seed) * 0.2 - (z < 2 ? 0.15 : 0);
  if (joint) v -= 0.35;
  return dq(C.stone, v, x, y);
}

function planks(x, y, a, b, seed, lit = 0) {
  const line = (a * 3) % 1 < 0.25;
  return dq(C.timber, 0.5 + lit * 0.3 - (line ? 0.3 : 0) + noise2(a * 6, b, seed) * 0.1, x, y);
}

function windowGlow(x, y, a, b) {
  const mullion = Math.abs(a) < 0.12 || Math.abs(b) < 0.12;
  if (mullion) return C.timber[1];
  return dq(C.glow, 0.55 - b * 0.25, x, y); // warmer at the bottom, like a hearth inside
}

// ---------------------------------------------------------------- buildings

/** Cottage: half-timbered walls, thatched gable roof, door, lit window, optional chimney. */
function cottage(seed) {
  const w = 44, h = 46, cx = 22, cy = 34;
  const k = 6.5 + rand(seed, 1) * 1;
  const H = 8 + Math.floor(rand(seed, 2) * 2);
  const R = 7 + Math.floor(rand(seed, 3) * 2);
  const g = Geo(cx, cy, k);
  const chimney = rand(seed, 4) < 0.7;
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // chimney: a stone stack through the ridge, drawn only above the roof surface
    if (chimney) {
      const roofZ = (v) => H + R * (1 - Math.abs(v) / 1.25);
      const cl = g.onV(px, py, 0.15);
      if (cl.u > -0.65 && cl.u < -0.3 && cl.z > roofZ(0.15) - 0.5 && cl.z < H + R + 4) {
        if (cl.z > H + R + 3) return C.stone[1];
        return ashlar(x, y, cl.u, cl.z, k, seed, 0.15);
      }
      const cr = g.onU(px, py, -0.3);
      if (cr.v > -0.2 && cr.v < 0.15 && cr.z > roofZ(cr.v) - 0.5 && cr.z < H + R + 4) return ashlar(x, y, cr.v, cr.z, k, seed, -0.3);
    }
    // front roof plane (overhangs the walls)
    const f = g.roofFront(px, py, H, R, 0, 1.25);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.2 && f.u <= 1.2) return thatch(x, y, f.u, f.s, k, seed);
    // right gable end and wall (u = 1, the shaded face)
    const r = g.onU(px, py, 1);
    if (r.v >= -1 && r.v <= 1 && r.z >= 0) {
      const top = H + R * (1 - Math.abs(r.v)) * 0.8;
      if (r.z <= top) {
        if (Math.abs(r.v) < 0.28 && r.z > 3.5 && r.z < 6.5) return windowGlow(x, y, r.v / 0.28, (r.z - 5) / 1.5);
        if (r.z > H) return planks(x, y, r.v, r.z, seed, -0.3); // boarded gable
        return halfTimber(x, y, -r.v, r.z, H, k, seed, -0.35);
      }
    }
    // left wall (v = 1, the lit face) with the door
    const l = g.onV(px, py, 1);
    if (l.u >= -1 && l.u <= 1 && l.z >= 0 && l.z <= H) {
      if (l.u > -0.55 && l.u < -0.12 && l.z < 6) {
        if (l.z > 5.2 || l.u < -0.5 || l.u > -0.17) return C.timber[0]; // door frame
        return planks(x, y, l.u * 2, l.z, seed + 9, -0.25);
      }
      return halfTimber(x, y, l.u, l.z, H, k, seed, 0.15);
    }
    const b = g.roofBack(px, py, H, R, 0, -1.25);
    if (b.s >= 0 && b.s <= 1 && b.u >= -1.2 && b.u <= 1.2) return thatch(x, y, b.u, b.s, k, seed, -0.25);
    const gr = g.ground(px, py);
    if (gr.v > -1.1 && gr.v < 1.15 && gr.u > -1.1 && gr.u < 1.9) return SHADOW;
    return 0;
  });
}

/** Town hall: a stone longhouse with a slate roof, arched double door, and a bell tower at the back. */
function hall(seed) {
  const w = 56, h = 72, cx = 28, cy = 58;
  const k = 8.5, H = 11, R = 9;
  const g = Geo(cx, cy, k);
  const T = { u0: 0.3, u1: 1, v0: -1, v1: -0.35, H: H + R + 10, R: 9 }; // tower box and its pyramid roof
  const tg = Geo(cx, cy, k);
  return paint(w, h, cx, cy, (x, y, px, py) => {
    const f = g.roofFront(px, py, H, R, 0, 1.2);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.15 && f.u <= 1.15) return slate(x, y, f.u, f.s, k, seed);
    const r = g.onU(px, py, 1);
    if (r.v >= -1 && r.v <= 1 && r.z >= 0) {
      const top = H + R * (1 - Math.abs(r.v)) * 0.85;
      if (r.z <= top) {
        if (Math.abs(r.v - 0.45) < 0.08 && r.z > 4 && r.z < 8) return windowGlow(x, y, 0.5, (r.z - 6) / 2);
        if (Math.abs(r.v + 0.2) < 0.08 && r.z > 4 && r.z < 8) return windowGlow(x, y, 0.5, (r.z - 6) / 2);
        return ashlar(x, y, -r.v, r.z, k, seed, -0.35);
      }
    }
    const l = g.onV(px, py, 1);
    if (l.u >= -1 && l.u <= 1 && l.z >= 0 && l.z <= H) {
      const du = l.u + 0.15;
      const arch = 7 + Math.sqrt(Math.max(0, 1 - (du / 0.32) ** 2)) * 2.5;
      if (Math.abs(du) < 0.32 && l.z < arch) {
        if (Math.abs(du) < 0.03) return C.timber[0];
        if (Math.abs(l.z - 3.5) < 0.5) return C.iron[2]; // iron strap
        return planks(x, y, du * 3, l.z, seed + 5, 0.15);
      }
      if (Math.abs(du) < 0.4 && l.z < arch + 1) return C.stone[1]; // arch stones
      if (Math.abs(Math.abs(du) - 0.55) < 0.07 && l.z > 6 && l.z < 8) return l.z > 7 ? C.glow[4] : C.glow[2]; // wall torches
      return ashlar(x, y, l.u, l.z, k, seed, 0.2);
    }
    // bell tower
    const tr = tg.onU(px, py, T.u1);
    if (tr.v >= T.v0 && tr.v <= T.v1 && tr.z >= H && tr.z <= T.H) {
      if (tr.z > T.H - 6 && tr.z < T.H - 1.5 && Math.abs(tr.v - (T.v0 + T.v1) / 2) < 0.18) return C.timber[0]; // belfry opening
      return ashlar(x, y, -tr.v, tr.z, k, seed + 1, -0.35);
    }
    const tl = tg.onV(px, py, T.v1);
    if (tl.u >= T.u0 && tl.u <= T.u1 && tl.z >= H && tl.z <= T.H) {
      if (tl.z > T.H - 6 && tl.z < T.H - 1.5 && Math.abs(tl.u - (T.u0 + T.u1) / 2) < 0.15) return C.timber[0];
      return ashlar(x, y, tl.u, tl.z, k, seed + 1, 0.2);
    }
    // tower's pyramid roof: two visible faces meeting at the apex
    const ax = cx + (((T.u0 + T.u1) / 2) - ((T.v0 + T.v1) / 2)) * k;
    const ay = cy + (((T.u0 + T.u1) / 2 + (T.v0 + T.v1) / 2) * k) / 2 - T.H - T.R;
    const baseY = cy + ((T.u1 + T.v1) * k) / 2 - T.H; // front corner of the tower top
    const halfW = ((T.u1 - T.u0) * k) + 1.5;
    if (py >= ay && py <= baseY + 1 && Math.abs(px - ax) <= ((py - ay) / (baseY - ay)) * halfW) {
      const lit = px < ax ? 0.15 : -0.25;
      return slate(x, y, px - ax, (py - ay) / (baseY - ay + 1), 2, seed + 2, lit);
    }
    // a pennant on the tower spire
    if (Math.abs(px - ax) < 0.6 && py < ay && py > ay - 6) return C.iron[1];
    if (px > ax && px < ax + 6 - (ay - 5 - py) * 0 && py > ay - 6 && py < ay - 3 && px - ax < 6 - Math.abs(py - (ay - 4.5)) * 2)
      return dq(C.cloth, 0.6, x, y);
    const b = g.roofBack(px, py, H, R, 0, -1.2);
    if (b.s >= 0 && b.s <= 1 && b.u >= -1.15 && b.u <= 1.15) return slate(x, y, b.u, b.s, k, seed, -0.25);
    const gr = g.ground(px, py);
    if (gr.v > -1.1 && gr.v < 1.1 && gr.u > -1.1 && gr.u < 2.1) return SHADOW;
    return 0;
  });
}

/** Market: a striped cloth awning on four posts over a plank counter with goods. */
function market(seed) {
  const w = 48, h = 44, cx = 24, cy = 32;
  const k = 7.5, H = 10, R = 5;
  const g = Geo(cx, cy, k);
  const posts = [[-1, 1], [1, 1], [1, -1]];
  return paint(w, h, cx, cy, (x, y, px, py) => {
    const f = g.roofFront(px, py, H, R, 0, 1.2);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.15 && f.u <= 1.15) {
      const stripe = Math.floor((f.u + 2) * 2.5) % 2;
      const v = 0.6 - f.s * 0.3 + (f.s > 0.9 ? -0.2 : 0) + noise2(f.u * 8, f.s * 4, seed) * 0.1;
      return dq(stripe ? C.cloth : C.ochre, v, x, y);
    }
    const r = g.onU(px, py, 1.15);
    if (r.v >= -1.2 && r.v <= 1.2 && r.z > H - 0.5 && r.z <= H + R * (1 - Math.abs(r.v) / 1.2)) return dq(C.cloth, 0.2, x, y);
    // counter (a low plank box) with goods on top
    const cl = g.onV(px, py, 0.9);
    if (cl.u >= -0.85 && cl.u <= 0.85 && cl.z >= 0 && cl.z <= 4) return planks(x, y, cl.u * 2, cl.z, seed, 0.15);
    const cr = g.onU(px, py, 0.85);
    if (cr.v >= 0.2 && cr.v <= 0.9 && cr.z >= 0 && cr.z <= 4) return planks(x, y, cr.v * 2, cr.z, seed, -0.25);
    const top = g.ground(px, py, 4);
    if (top.u >= -0.85 && top.u <= 0.85 && top.v >= 0.2 && top.v <= 0.9) {
      const lump = noise2(top.u * 5, top.v * 5, seed + 3);
      if (lump > 0.15) return dq(rand(Math.floor(top.u * 4), 1, seed) < 0.5 ? C.crop : C.ochre, 0.4 + lump, x, y);
      return planks(x, y, top.u * 2, top.v, seed, 0.3);
    }
    for (const [pu, pv] of posts) {
      const p = g.onV(px, py, pv);
      if (Math.abs(p.u - pu) < 0.09 && p.z >= 0 && p.z <= H) return C.timber[pu > 0 && pv < 0 ? 1 : 2];
    }
    // barrels by the counter
    const gr = g.ground(px, py);
    const bx = cx + (-1.05 - 0.35) * k;
    const by = cy + ((-1.05 + 0.35) * k) / 2;
    if (Math.abs(px - bx) < 2.6 && py > by - 6 && py < by + 1) {
      const band = Math.abs(py - (by - 2)) < 0.5 || Math.abs(py - (by - 5)) < 0.5;
      return band ? C.iron[1] : dq(C.timber, 0.6 - (px - bx) * 0.12, x, y);
    }
    if (gr.v > -1.1 && gr.v < 1.25 && gr.u > -1.2 && gr.u < 1.8) return SHADOW;
    return 0;
  });
}

/** Storehouse: a plank barn on a stone footing, a shingled roof, wide double doors and crates by the wall. */
/** Wooden shingles in staggered rows, reddish brown, so a storehouse reads apart from the thatched houses. */
function shingles(x, y, u, s2, k, seed, shade = 0) {
  const row = Math.floor(s2 * 6);
  const off = row % 2 ? 0.5 : 0;
  const joint = Math.abs(((u * k) / 2.5 + off) % 1) < 0.16 || (s2 * 6) % 1 < 0.2;
  let v = 0.6 - s2 * 0.25 + shade + noise2(row, Math.floor((u * k) / 2.5 + off), seed) * 0.2;
  if (joint) v -= 0.3;
  if (s2 < 0.07) v -= 0.25; // ridge board
  return dq(C.shingle, v, x, y);
}

function storehouse(seed) {
  const w = 48, h = 50, cx = 24, cy = 37;
  const k = 7.6, H = 11, R = 8;
  const g = Geo(cx, cy, k);
  const crates = [[1.3, 0.6, 3.4], [1.3, 0.05, 3.4]]; // (u, v, top z) beside the right wall
  const boards = (x, y, a, z, sd, lit) => {
    const seam = (a * 3) % 1 < 0.22;
    return dq(C.board, 0.5 + lit * 0.45 - (seam ? 0.28 : 0) + noise2(Math.floor(a * 3), z * 0.4, sd) * 0.25, x, y);
  };
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // crates: small boxes stacked against the shaded wall
    for (const [cu, cv, top] of crates) {
      const half = 0.28;
      const fl = g.onV(px, py, cv + half);
      if (fl.u >= cu - half && fl.u <= cu + half && fl.z >= top - 3.6 && fl.z <= top) {
        const edge = Math.abs(fl.u - cu) > half - 0.06 || fl.z > top - 0.6 || fl.z < top - 3.1;
        return edge ? C.timber[2] : boards(x, y, fl.u * 3, fl.z, seed + 7, 0.1);
      }
      const fr = g.onU(px, py, cu + half);
      if (fr.v >= cv - half && fr.v <= cv + half && fr.z >= top - 3.6 && fr.z <= top) {
        const edge = Math.abs(fr.v - cv) > half - 0.06 || fr.z > top - 0.6 || fr.z < top - 3.1;
        return edge ? C.timber[1] : boards(x, y, fr.v * 3, fr.z, seed + 8, -0.35);
      }
      const tp = g.ground(px, py, top);
      if (Math.abs(tp.u - cu) <= half && Math.abs(tp.v - cv) <= half) return dq(C.board, 0.65, x, y);
    }
    const f = g.roofFront(px, py, H, R, 0, 1.25);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.2 && f.u <= 1.2) return shingles(x, y, f.u, f.s, k, seed);
    // right gable end (shaded): planks, a hay loft hatch under the ridge
    const r = g.onU(px, py, 1);
    if (r.v >= -1 && r.v <= 1 && r.z >= 0) {
      const top = H + R * (1 - Math.abs(r.v)) * 0.8;
      if (r.z <= top) {
        if (r.z < 1.6) return ashlar(x, y, -r.v, r.z + 1, k, seed, -0.35);
        if (Math.abs(r.v) < 0.22 && r.z > H + 0.8 && r.z < H + 4) return Math.abs(r.v) > 0.16 || r.z > H + 3.4 ? C.timber[1] : C.timber[0];
        return boards(x, y, r.v * 2, r.z, seed, -0.3);
      }
    }
    // left wall (lit): planks over a stone footing, wide double doors barred with iron
    const l = g.onV(px, py, 1);
    if (l.u >= -1 && l.u <= 1 && l.z >= 0 && l.z <= H) {
      if (l.z < 1.6) return ashlar(x, y, l.u, l.z + 1, k, seed, 0.2);
      const du = l.u + 0.05;
      if (Math.abs(du) < 0.5 && l.z < 8.5) {
        if (Math.abs(du) > 0.44 || l.z > 7.9) return C.timber[0]; // door frame
        if (Math.abs(du) < 0.03) return C.timber[1]; // the gap between the leaves
        if (Math.abs(l.z - 5) < 0.45) return C.iron[2]; // the bar
        const brace = Math.abs(Math.abs(du) * 12 - (l.z - 1.6)) < 0.7;
        return brace ? dq(C.board, 0.85, x, y) : boards(x, y, du * 4, l.z, seed + 5, -0.15);
      }
      const beam = Math.abs(l.z - H + 0.6) < 0.6 || Math.abs(Math.abs(l.u) - 0.97) < 0.04;
      return beam ? dq(C.timber, 0.7, x, y) : boards(x, y, l.u * 2.5, l.z, seed, 0.25);
    }
    const b = g.roofBack(px, py, H, R, 0, -1.25);
    if (b.s >= 0 && b.s <= 1 && b.u >= -1.2 && b.u <= 1.2) return shingles(x, y, b.u, b.s, k, seed, -0.25);
    const gr = g.ground(px, py);
    if (gr.v > -1.1 && gr.v < 1.15 && gr.u > -1.1 && gr.u < 2.1) return SHADOW;
    return 0;
  });
}

// ---------------------------------------------------------------- town wall
// Pieces fill a whole tile along their run (k = 8: u or v from -1 to 1 is one tile), so neighbours join up.
const WALL = { k: 8, H: 13, T: 0.42, merlon: 3 }; // height, half thickness, merlon height

/** Stone on the wall's faces: big ashlar blocks, darker low down where the damp gets in. */
function wallStone(x, y, a, z, seed, lit) {
  const row = Math.floor(z / 3.2);
  const off = row % 2 ? 2.5 : 0;
  const joint = z % 3.2 < 0.75 || (a + off) % 5 < 0.75;
  let v = 0.56 + lit * 0.42 + noise2(row, Math.floor((a + off) / 5), seed) * 0.22 - (z < 2.5 ? 0.18 : 0);
  if (joint) v -= 0.32;
  if (rand(x, y, seed + 4) < 0.04) v -= 0.2; // a chipped block
  return dq(C.stone, v, x, y);
}

/**
 * A straight wall block one tile long. dir 'x' runs along u (tile x), 'y' along v (tile y).
 * opts.arch: a gateway through the middle; opts.H: height.
 */
function wallPiece(dir, seed, opts = {}) {
  const { k, T: t, merlon } = WALL;
  const H = opts.H ?? WALL.H;
  const w = 36, h = 48, cx = 18, cy = 39;
  const g = Geo(cx, cy, k);
  const along = dir === 'x';
  // footprint: [u0, u1] x [v0, v1]
  const u0 = along ? -1 : -t, u1 = along ? 1 : t, v0 = along ? -t : -1, v1 = along ? t : 1;
  const crenel = (a) => Math.floor((a + 8) / 3) % 2 === 0; // merlon or gap, by px along the run
  const arch = (a, z) => {
    if (!opts.arch) return false;
    const d = a / (k * 0.5); // -1..1 across the opening
    return Math.abs(d) < 1 && z < 7.5 + Math.sqrt(Math.max(0, 1 - d * d)) * 3;
  };
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // front faces first (they hide what is behind them), then the top and the merlons
    // the long face toward the camera
    if (along) {
      const f = g.onV(px, py, v1);
      const a = f.u * k;
      if (f.u >= u0 && f.u <= u1 && f.z >= 0 && f.z <= H + (crenel(a) ? merlon : 0)) {
        if (arch(a, f.z)) return f.z > 8 && Math.abs(a) > k * 0.35 ? C.timber[1] : C.timber[0]; // dark passage, gate leaves at the sides
        if (opts.arch && arch(a * 0.82, f.z - 1)) return C.stone[2]; // voussoirs
        return wallStone(x, y, a, f.z, seed, 0.2);
      }
      const e = g.onU(px, py, u1); // the end face (hidden by the next piece when there is one)
      if (e.v >= v0 && e.v <= v1 && e.z >= 0 && e.z <= H) return wallStone(x, y, e.v * k, e.z, seed + 1, -0.35);
    } else {
      const f = g.onU(px, py, u1);
      const a = -f.v * k;
      if (f.v >= v0 && f.v <= v1 && f.z >= 0 && f.z <= H + (crenel(a) ? merlon : 0)) {
        if (arch(a, f.z)) return f.z > 8 && Math.abs(a) > k * 0.35 ? C.timber[1] : C.timber[0];
        if (opts.arch && arch(a * 0.82, f.z - 1)) return C.stone[1];
        return wallStone(x, y, a, f.z, seed, -0.35);
      }
      const e = g.onV(px, py, v1);
      if (e.u >= u0 && e.u <= u1 && e.z >= 0 && e.z <= H) return wallStone(x, y, e.u * k, e.z, seed + 1, 0.2);
    }
    // the walkway on top, and the back parapet's merlons rising behind it
    const top = g.ground(px, py, H);
    if (top.u >= u0 && top.u <= u1 && top.v >= v0 && top.v <= v1) return dq(C.stone, 0.42 + noise2(top.u * 4, top.v * 4, seed) * 0.15, x, y);
    const back = along ? g.onV(px, py, v0) : g.onU(px, py, u0);
    const ba = along ? back.u * k : -back.v * k;
    const inRun = along ? back.u >= u0 && back.u <= u1 : back.v >= v0 && back.v <= v1;
    if (inRun && back.z > H && back.z <= H + merlon && crenel(ba)) return wallStone(x, y, ba, back.z, seed, along ? -0.1 : -0.2);
    const gr = g.ground(px, py);
    if (gr.u >= u0 - 0.1 && gr.u <= u1 + 0.6 && gr.v >= v0 - 0.1 && gr.v <= v1 + 0.25) return SHADOW;
    return 0;
  });
}

/** Corner tower: a square stone tower taller than the wall, crenellated, with arrow slits (one lit at night). */
function tower(seed) {
  const k = WALL.k, H = 24, t = 0.62, merlon = 3;
  const w = 36, h = 56, cx = 18, cy = 46;
  const g = Geo(cx, cy, k);
  const crenel = (a) => Math.floor((a + 8) / 3) % 2 === 0;
  return paint(w, h, cx, cy, (x, y, px, py) => {
    const l = g.onV(px, py, t);
    if (l.u >= -t && l.u <= t && l.z >= 0 && l.z <= H + (crenel(l.u * k) ? merlon : 0)) {
      if (Math.abs(l.u) < 0.06 && l.z > 13 && l.z < 18) return dq(C.glow, 0.6, x, y); // lit slit
      return wallStone(x, y, l.u * k, l.z, seed, 0.2);
    }
    const r = g.onU(px, py, t);
    if (r.v >= -t && r.v <= t && r.z >= 0 && r.z <= H + (crenel(-r.v * k) ? merlon : 0)) {
      if (Math.abs(r.v) < 0.06 && r.z > 13 && r.z < 18) return C.timber[0]; // dark slit
      return wallStone(x, y, -r.v * k, r.z, seed + 1, -0.35);
    }
    const top = g.ground(px, py, H);
    if (Math.abs(top.u) <= t && Math.abs(top.v) <= t) return dq(C.stone, 0.4, x, y);
    for (const [plane, fixed] of [['v', -t], ['u', -t]]) {
      const b = plane === 'v' ? g.onV(px, py, fixed) : g.onU(px, py, fixed);
      const a = plane === 'v' ? b.u : -b.v;
      if (Math.abs(a) <= t && b.z > H && b.z <= H + merlon && crenel(a * k)) return wallStone(x, y, a * k, b.z, seed, -0.15);
    }
    const gr = g.ground(px, py);
    if (gr.u >= -t - 0.1 && gr.u <= t + 1.2 && gr.v >= -t - 0.1 && gr.v <= t + 0.4) return SHADOW;
    return 0;
  });
}

/** A wall piece under construction: the footing course, a few loose blocks and a pole. */
function wallSite(dir, seed) {
  const k = WALL.k, t = WALL.T;
  const w = 36, h = 30, cx = 18, cy = 21;
  const g = Geo(cx, cy, k);
  const along = dir === 'x';
  return paint(w, h, cx, cy, (x, y, px, py) => {
    if (Math.abs(px - (cx - 6)) < 0.6 && py > cy - 12 && py < cy + 1) return C.timber[2]; // a pole
    const f = along ? g.onV(px, py, t) : g.onU(px, py, t);
    const a = along ? f.u : -f.v;
    const lim = (Math.floor((a + 1) * 3) % 2 ? 4.5 : 2.5); // a ragged, unfinished course
    if (Math.abs(a) <= 1 && f.z >= 0 && f.z <= lim) return wallStone(x, y, a * k, f.z, seed, along ? 0.2 : -0.35);
    const top = g.ground(px, py, 2.5);
    if (along ? Math.abs(top.u) <= 1 && Math.abs(top.v) <= t : Math.abs(top.v) <= 1 && Math.abs(top.u) <= t) return dq(C.stone, 0.4, x, y);
    const gr = g.ground(px, py);
    if (Math.abs(gr.u) <= 1 && Math.abs(gr.v) <= 1) return dq(C.soil, 0.45 + fbm(gr.u * 5, gr.v * 5, seed, 2) * 0.4, x, y);
    return 0;
  });
}

/** Stone church: a long nave with a slate roof, tall lit windows, an arched door in the gable, a bell tower and spire. */
function church(seed) {
  const w = 60, h = 92, cx = 30, cy = 76;
  const k = 8.5, H = 13, R = 10, nv = 0.62; // nave half width in v
  const g = Geo(cx, cy, k);
  const T = { u0: 0.35, u1: 1, v0: -0.35, v1: 0.3, H: H + R + 6 }; // tower at the front end, rising above the ridge
  const spire = 16;
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // bell tower (in front of the nave's front end), then its spire
    const tl = g.onV(px, py, T.v1);
    if (tl.u >= T.u0 && tl.u <= T.u1 && tl.z >= 0 && tl.z <= T.H) {
      if (Math.abs(tl.u - (T.u0 + T.u1) / 2) < 0.08 && tl.z > T.H - 6 && tl.z < T.H - 1.5) return C.timber[0]; // belfry
      return ashlar(x, y, tl.u, tl.z, k, seed + 1, 0.2);
    }
    const tr = g.onU(px, py, T.u1);
    if (tr.v >= T.v0 && tr.v <= T.v1 && tr.z >= 0 && tr.z <= T.H) {
      const dv = tr.v - (T.v0 + T.v1) / 2;
      const arch = 6.5 + Math.sqrt(Math.max(0, 1 - (dv / 0.18) ** 2)) * 1.5;
      if (Math.abs(dv) < 0.18 && tr.z < arch) return Math.abs(dv) < 0.02 ? C.timber[0] : planks(x, y, dv * 6, tr.z, seed + 3, -0.1); // door
      if (Math.abs(dv) < 0.22 && tr.z < arch + 1) return C.stone[1];
      if (Math.abs(dv) < 0.06 && tr.z > T.H - 6 && tr.z < T.H - 1.5) return C.timber[0];
      return ashlar(x, y, -tr.v, tr.z, k, seed + 1, -0.35);
    }
    // spire: a slate pyramid on the tower
    const mu = (T.u0 + T.u1) / 2, mv = (T.v0 + T.v1) / 2;
    const ax = cx + (mu - mv) * k, ay = cy + ((mu + mv) * k) / 2 - T.H - spire;
    const baseY = cy + ((T.u1 + T.v1) * k) / 2 - T.H;
    const halfW = (T.u1 - T.u0) * k * 0.95;
    if (py >= ay && py <= baseY && Math.abs(px - ax) <= ((py - ay) / (baseY - ay)) * halfW) {
      return slate(x, y, px - ax, (py - ay) / (baseY - ay + 1), 2, seed + 2, px < ax ? 0.15 : -0.25);
    }
    if (Math.abs(px - ax) < 0.6 && py < ay && py > ay - 4) return C.iron[2]; // finial
    // nave roof (front plane), gable end and side wall
    const f = g.roofFront(px, py, H, R, 0, nv + 0.15);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.1 && f.u <= 1.05) return slate(x, y, f.u, f.s, k, seed);
    const r = g.onU(px, py, 1);
    if (r.v >= -nv && r.v <= nv && r.z >= 0 && r.z <= H + R * (1 - Math.abs(r.v) / nv) * 0.95) {
      const rv = r.v / 0.16, rz = (r.z - (H + 3)) / 2.2;
      if (rv * rv + rz * rz < 1) return windowGlow(x, y, rv, rz); // rose window
      return ashlar(x, y, -r.v, r.z, k, seed, -0.35);
    }
    const l = g.onV(px, py, nv);
    if (l.u >= -1 && l.u <= 1 && l.z >= 0 && l.z <= H) {
      for (const wu of [-0.6, -0.05]) {
        if (Math.abs(l.u - wu) < 0.09 && l.z > 4 && l.z < 10.5) return windowGlow(x, y, (l.u - wu) / 0.09, (l.z - 7.5) / 3);
      }
      if (Math.abs(((l.u + 1) * k) % 7) < 1.2 && l.z < H - 1) return ashlar(x, y, l.u, l.z, k, seed, 0.35); // buttresses
      return ashlar(x, y, l.u, l.z, k, seed, 0.2);
    }
    const b = g.roofBack(px, py, H, R, 0, -nv - 0.15);
    if (b.s >= 0 && b.s <= 1 && b.u >= -1.1 && b.u <= 1.05) return slate(x, y, b.u, b.s, k, seed, -0.25);
    const gr = g.ground(px, py);
    if (gr.v > -0.8 && gr.v < 0.9 && gr.u > -1.1 && gr.u < 2.2) return SHADOW;
    return 0;
  });
}

/**
 * Crops in growth stages 0..4 (CROP_STAGES): 0 freshly tilled or flooded, 1 sprouts, 2 young, 3 tall, 4 ripe.
 * Plants are short upright stalks rooted on the field's rows: a pixel looks down the screen for the nearest root
 * whose stalk reaches it (nearer roots sit lower and hide the ones behind). sway leans the tops a pixel.
 */
export const CROP_STAGES = 5;
const STALK = { farm: [0, 1, 2, 4, 5], paddy: [0, 1, 2, 3, 4] }; // px tall at each stage
const DENSE = { farm: [0, 0.3, 0.55, 0.65, 0.7], paddy: [0, 0.35, 0.55, 0.65, 0.7] };

function stalk(x, y, g, seed, kind, stage, sway, inRow) {
  const H = STALK[kind][stage];
  if (!H) return null;
  for (let dz = H; dz >= 0; dz--) {
    const rx = x - (dz >= 2 ? sway : 0), ry = y + dz;
    const gr = g.ground(rx + 0.5, ry + 0.5);
    if (!inRow(gr) || rand(rx, ry, seed + 7) >= DENSE[kind][stage]) continue;
    const h = Math.max(1, Math.round(H * (0.6 + rand(rx, ry, seed + 8) * 0.5)));
    if (dz > h) continue;
    const top = h - dz; // 0 at the tip
    const lit = (gr.u < 0 ? 0.1 : 0) + rand(rx, ry, seed + 9) * 0.15;
    if (stage === 4) return top <= 1 ? dq(C.ripe, 0.55 + lit + (top ? 0 : 0.25), x, y) : dq(C.ripe, 0.2 + lit * 0.5, x, y); // heavy heads, dry stems
    if (stage === 3) return dq(kind === 'farm' ? C.crop : C.rice, 0.45 + lit + (top ? 0 : 0.2), x, y);
    return dq(C.sprout, 0.35 + lit + (top ? 0 : 0.25) + stage * 0.08, x, y);
  }
  return null;
}

/** Farm: a flat field of furrows with a low wattle fence on the two front edges; the crop at `stage`. */
function farm(seed, stage = 3, sway = 0) {
  const w = 34, h = 28, cx = 17, cy = 16; // room above the field for tall stalks
  const k = 8;
  const g = Geo(cx, cy, k);
  const inRow = (gr) => Math.abs(gr.u) < 0.92 && Math.abs(gr.v) < 0.92 && ((gr.v + 1) * k * 0.75) % 2 < 1;
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // fence posts and rail along the front edges
    const fl = g.onV(px, py, 0.95);
    if (fl.u >= -0.95 && fl.u <= 0.95 && fl.z >= 0 && fl.z <= 3) {
      const post = ((fl.u + 1) * k) % 4 < 1;
      if (post || Math.abs(fl.z - 2) < 0.5) return dq(C.timber, post ? 0.7 : 0.5, x, y);
    }
    const fr = g.onU(px, py, 0.95);
    if (fr.v >= -0.95 && fr.v <= 0.95 && fr.z >= 0 && fr.z <= 3) {
      const post = ((fr.v + 1) * k) % 4 < 1;
      if (post || Math.abs(fr.z - 2) < 0.5) return dq(C.timber, post ? 0.4 : 0.3, x, y);
    }
    const plant = stalk(x, y, g, seed, 'farm', stage, sway, inRow);
    if (plant) return plant;
    const gr = g.ground(px, py);
    if (Math.abs(gr.u) > 0.95 || Math.abs(gr.v) > 0.95) return 0;
    const furrow = ((gr.v + 1) * k * 0.75) % 2;
    const n = fbm(gr.u * 6, gr.v * 6, seed + 2, 2) * 0.3;
    if (stage === 0) return dq(C.soil, furrow < 1 ? 0.6 + n : 0.15 + n, x, y); // fresh ridges, dark wet troughs
    if (furrow < 1) return dq(C.soil, 0.5 + n * 0.5, x, y);
    if (stage === 4 && rand(x, y, seed + 4) < 0.08) return dq(C.ripe, 0.15, x, y); // straw on the ground
    return dq(C.soil, 0.3 + n, x, y);
  });
}

/**
 * Rice paddy: a tile of flooded field split by low earth bunds into four basins, rows of rice standing in the
 * water (the sky glints between them). Flat, drawn at floor depth like a farm; the rice at `stage`.
 */
function paddy(seed, stage = 3, sway = 0) {
  const w = 34, h = 25, cx = 17, cy = 14;
  const k = 8;
  const g = Geo(cx, cy, k);
  const inRow = (gr) => {
    const au = Math.abs(gr.u), av = Math.abs(gr.v);
    return au < 0.82 && av < 0.82 && au > 0.09 && av > 0.09 && ((gr.v + 1) * k * 0.7) % 1.6 < 0.75;
  };
  return paint(w, h, cx, cy, (x, y, px, py) => {
    const plant = stalk(x, y, g, seed + 3, 'paddy', stage, sway, inRow);
    if (plant) return plant;
    // the outer bund: a raised earth rim, lit on the top face
    const gr = g.ground(px, py);
    const au = Math.abs(gr.u), av = Math.abs(gr.v);
    if (au > 0.98 || av > 0.98) return 0;
    if (au > 0.84 || av > 0.84) return dq(C.soil, 0.55 + (gr.u < 0 || gr.v < 0 ? 0.2 : -0.1) + rand(x, y, seed) * 0.15, x, y);
    // inner bunds split it into basins
    if (Math.abs(gr.u) < 0.07 || Math.abs(gr.v) < 0.07) return dq(C.soil, 0.45, x, y);
    const glint = rand(x, y, seed + 9) < (stage === 0 ? 0.08 : 0.04) ? 0.5 : 0; // a bare flooded field mirrors more sky
    return dq(C.paddyWater, 0.45 + fbm(gr.u * 3, gr.v * 3, seed + 5, 2) * 0.3 + glint, x, y);
  });
}

/** Every crop stage of a farm or paddy: key0..key4, plus key3s and key4s (the tall crop leaning in the wind). */
function cropSet(name, fn, seed) {
  const out = {};
  for (let st = 0; st < CROP_STAGES; st++) out[`${name}${st}`] = fn(seed, st);
  out[`${name}3s`] = fn(seed, 3, 1);
  out[`${name}4s`] = fn(seed, 4, 1);
  return out;
}

// ---------------------------------------------------------------- animal pens
// A pen is w x h tiles (2..4 each). Its sprite origin is the centre of the rect. It comes in two layers with the
// same origin: 'back' (the trodden floor, a trough and the two far fences) drawn at floor depth, and 'front'
// (the two near fences and the gate) drawn just in front of the pen's animals. site: posts only, no rails yet.
const PEN = { k: 8, post: 5 };

/** Fence heights per style: a pen's rails, a camp's palisade of stakes, a fort's stone wall (merlons above). */
const FENCE = { pen: 5, palisade: 11, stone: 8 };

function penLayer(tw, th, layer, site, seed, style = 'pen') {
  const { k } = PEN;
  const post = FENCE[style] + (style === 'stone' ? 2.5 : 0);
  const U = tw, V = th; // u in [-U, U], v in [-V, V]: two units per tile
  const w = (tw + th) * 16 + 4, h = Math.ceil((tw + th) * 8 + post + 6);
  const cx = 2 + th * 16, cy = post + 3 + (tw + th) * 4;
  const g = Geo(cx, cy, k);
  const rail = (a, z) => !site && (Math.abs(z - 2) < 0.55 || Math.abs(z - 4.2) < 0.55);
  const isPost = (a) => ((a + 64) % 6) < 1.05;
  const gateAt = (u) => Math.abs(u) < 0.9; // a gate in the middle of the front-left fence
  // one fence run: plane, coordinate along it, range, light
  const penFence = (f, a, lo, hi, lit, gate) => {
    if (a < lo - 0.05 || a > hi + 0.05 || f.z < 0 || f.z > post + 0.6) return 0;
    const pa = a * k;
    const end = a < lo + 0.1 || a > hi - 0.1;
    if (isPost(pa) || end) return f.z <= post + 0.6 ? dq(C.timber, 0.55 + lit, Math.floor(pa), Math.floor(f.z)) : 0;
    if (gate && gateAt(a)) return !site && f.z > 0.6 && f.z < 4.8 && (Math.abs(f.z - 1.2) < 0.6 || Math.abs(f.z - 4.2) < 0.6 || Math.abs(pa - f.z * 1.6) % 7 < 0.9) ? dq(C.board, 0.6 + lit, Math.floor(pa), Math.floor(f.z)) : 0;
    return rail(pa, f.z) ? dq(C.board, 0.45 + lit, Math.floor(pa), Math.floor(f.z)) : 0;
  };
  // a palisade: sharpened stakes side by side, bound by a rail, a gap for the gate between two taller posts
  const palisade = (f, a, lo, hi, lit, gate) => {
    const H = FENCE.palisade;
    if (a < lo - 0.05 || a > hi + 0.05 || f.z < 0) return 0;
    const pa = a * k + 64;
    if (gate && Math.abs(a) < 0.75) return 0; // the open gate
    const gatePost = gate && Math.abs(a) < 1.05;
    const si = Math.floor(pa / 1.7), sp = (pa % 1.7) / 1.7;
    const top = (gatePost ? H + 2 : H - 1 + rand(si, 1, seed) * 1.6) - Math.abs(sp - 0.5) * 2.4; // the point
    if (f.z > top) return 0;
    let v = 0.42 + lit + (sp < 0.22 ? -0.22 : sp > 0.7 ? 0.08 : 0) + noise2(si, f.z * 0.3, seed) * 0.12;
    if (Math.abs(f.z - H * 0.62) < 0.5 || Math.abs(f.z - 2) < 0.45) v -= 0.25; // the binding
    return dq(gatePost ? C.timber : C.board, v, Math.floor(pa), Math.floor(f.z));
  };
  // a stone curtain wall with merlons, a dark arched gate
  const curtain = (f, a, lo, hi, lit, gate) => {
    const H = FENCE.stone;
    if (a < lo - 0.05 || a > hi + 0.05 || f.z < 0) return 0;
    const pa = a * k;
    if (f.z > H) {
      if (f.z > H + 2.5 || Math.floor((pa + 64) / 3) % 2) return 0;
      return ashlar(f.z | 0, pa | 0, a / 2, f.z, k, seed, lit + 0.12);
    }
    if (gate && Math.abs(a) < 0.7) {
      const arch = 5.2 - (a * a) / 0.49 * 1.6;
      if (f.z < arch) return f.z < 0.6 ? dq(C.soil, 0.3, pa | 0, 0) : dq(C.timber, 0.25 + (Math.abs((pa + 64) % 2.2) < 0.4 ? -0.2 : 0), pa | 0, f.z | 0);
      if (f.z < arch + 1) return dq(C.stone, 0.75 + lit, pa | 0, f.z | 0); // voussoirs
    }
    return ashlar(f.z | 0, pa | 0, a / 2, f.z, k, seed, lit - (f.z > H - 0.8 ? -0.1 : 0));
  };
  const fence = style === 'palisade' ? palisade : style === 'stone' ? curtain : penFence;
  return paint(w, h, cx, cy, (x, y, px, py) => {
    if (layer === 'front') {
      const fl = g.onV(px, py, V); // front-left run
      const a = fence(fl, fl.u, -U, U, 0.15, true);
      if (a) return a;
      const fr = g.onU(px, py, U); // front-right run
      return fence(fr, -fr.v, -V, V, -0.2, false) || 0;
    }
    const bl = g.onV(px, py, -V); // back runs, seen from inside
    const b1 = fence(bl, bl.u, -U, U, -0.05, false);
    if (b1) return b1;
    const br = g.onU(px, py, -U);
    const b2 = fence(br, -br.v, -V, V, 0.05, false);
    if (b2) return b2;
    const gr = g.ground(px, py);
    if (style !== 'pen') { // a camp: trodden earth and gravel, a worn track from the gate
      if (Math.abs(gr.u) > U || Math.abs(gr.v) > V) return 0;
      const n = fbm(gr.u * 1.6, gr.v * 1.6, seed, 3);
      if (rand(x, y, seed + 7) < 0.08) return dq(C.stone, 0.4 + rand(x, y, seed + 8) * 0.3, x, y);
      const track = Math.abs(gr.u) < 0.7 && gr.v > 0;
      return dq(style === 'stone' && (Math.floor(gr.u * 2) + Math.floor(gr.v * 2)) % 2 === 0 && n > 0.35 ? C.stone : C.soil, 0.36 + n * 0.4 + (track ? 0.12 : 0), x, y);
    }
    // a trough against the back-right fence
    const tr = g.ground(px, py, 1.5);
    if (!site && tr.u > U - 2.2 && tr.u < U - 0.6 && tr.v > -V + 0.35 && tr.v < -V + 1.05) return Math.abs(tr.v - (-V + 0.7)) < 0.2 ? dq(C.slate, 0.5, x, y) : dq(C.board, 0.65, x, y);
    const ts = g.onV(px, py, -V + 1.05);
    if (!site && ts.u > U - 2.2 && ts.u < U - 0.6 && ts.z >= 0 && ts.z <= 1.5) return dq(C.board, 0.35, x, y);
    if (Math.abs(gr.u) > U || Math.abs(gr.v) > V) return 0;
    // trodden mud with straw scattered over it, darker near the fences and the gate
    const n = fbm(gr.u * 1.3, gr.v * 1.3, seed, 3);
    const edge = Math.min(U - Math.abs(gr.u), V - Math.abs(gr.v));
    if (!site && rand(x, y, seed + 3) < 0.16 + n * 0.12) return dq(C.thatch, 0.5 + rand(x, y, seed + 5) * 0.4, x, y);
    return dq(C.soil, 0.38 + n * 0.45 - (edge < 0.4 ? 0.18 : 0), x, y);
  });
}

/** Pen textures for every size: { 'pen-WxH-back': art, 'pen-WxH-front': art, 'pen-WxH-site-back', ... }; and the
 *  walls of a barracks camp, palisade (tier 1) and stone (tier 2): 'camp-WxH-palisade-back', ... */
export function makePens() {
  const out = {};
  for (let tw = 2; tw <= PEN_MAX; tw++) for (let th = 2; th <= PEN_MAX; th++) {
    for (const site of [false, true]) {
      for (const layer of ['back', 'front']) out[penKey(tw, th, site, layer)] = penLayer(tw, th, layer, site, 61 + tw * 7 + th);
    }
    for (const style of ['palisade', 'stone']) {
      for (const layer of ['back', 'front']) out[campKey(tw, th, style, layer)] = penLayer(tw, th, layer, false, 67 + tw * 5 + th, style);
    }
  }
  return out;
}
/** The largest pen or barracks drawn (ANIMAL.pen and ARMY.barracks maxByLevel). */
export const PEN_MAX = 6;
export const campKey = (tw, th, style, layer) => `camp-${tw}x${th}-${style}-${layer}`;
export const penKey = (tw, th, site, layer) => `pen-${tw}x${th}${site ? '-site' : ''}-${layer}`;

/** Construction site in three stages: 0 foundation and logs, 1 timber frame, 2 frame with half the walls. */
function site(stage, seed) {
  const w = 44, h = 46, cx = 22, cy = 34;
  const k = 7, H = 9;
  const g = Geo(cx, cy, k);
  const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  return paint(w, h, cx, cy, (x, y, px, py) => {
    if (stage >= 1) {
      for (const [pu, pv] of corners) {
        const p = g.onV(px, py, pv);
        if (Math.abs(p.u - pu) < 0.09 && p.z >= 0 && p.z <= H) return C.timber[pu > 0 ? 1 : 3];
      }
      const tl = g.onV(px, py, 1);
      if (tl.u >= -1 && tl.u <= 1 && Math.abs(tl.z - H) < 0.6) return C.timber[3];
      const tr = g.onU(px, py, 1);
      if (tr.v >= -1 && tr.v <= 1 && Math.abs(tr.z - H) < 0.6) return C.timber[1];
      const bl = g.onV(px, py, -1);
      if (bl.u >= -1 && bl.u <= 1 && Math.abs(bl.z - H) < 0.6) return C.timber[1];
      if (stage >= 2) {
        if (tl.u >= -1 && tl.u <= 1 && tl.z >= 0 && tl.z <= H * 0.5) return halfTimber(x, y, tl.u, tl.z, H, k, seed, 0.15);
        if (tr.v >= -1 && tr.v <= 1 && tr.z >= 0 && tr.z <= H * 0.35) return halfTimber(x, y, -tr.v, tr.z, H, k, seed, -0.35);
        // a diagonal rafter pair
        const rr = g.onV(px, py, 0);
        if (Math.abs(rr.z - (H + (1 - Math.abs(rr.u)) * 6)) < 0.7 && Math.abs(rr.u) < 1) return C.timber[2];
      }
    }
    // stone foundation course
    const fl = g.onV(px, py, 1);
    if (fl.u >= -1 && fl.u <= 1 && fl.z >= 0 && fl.z <= 1.5) return ashlar(x, y, fl.u, fl.z + 1, k, seed, 0.2);
    const fr = g.onU(px, py, 1);
    if (fr.v >= -1 && fr.v <= 1 && fr.z >= 0 && fr.z <= 1.5) return ashlar(x, y, -fr.v, fr.z + 1, k, seed, -0.3);
    // log pile beside it
    const lx = cx - 2.15 * k + 4;
    const ly = cy + 3;
    for (let i = 0; i < 3; i++) {
      const ry = ly - i * 2 - (i === 2 ? 0 : 0);
      const rx = lx + (i === 2 ? 2 : i * 4);
      if (py > ry - 2 && py <= ry && px > rx - 3 && px < rx + (i === 2 ? 3 : 3)) {
        return Math.abs(px - (rx - 2.5)) < 0.8 ? dq(C.ochre, 0.7, x, y) : dq(C.timber, 0.6, x, y);
      }
    }
    const gr = g.ground(px, py);
    if (Math.abs(gr.u) <= 1 && Math.abs(gr.v) <= 1) return dq(C.soil, 0.45 + fbm(gr.u * 5, gr.v * 5, seed, 2) * 0.4, x, y);
    return 0;
  });
}


// ---------------------------------------------------------------- industry and the army

/** Smelter: a squat stone furnace house with a slate roof, a tall square stack, a glowing furnace mouth and an ore heap. */
function smelter(seed) {
  const w = 48, h = 64, cx = 24, cy = 46;
  const k = 7.5, H = 8, R = 6;
  const g = Geo(cx, cy, k);
  const heap = [cx + (-0.35 - 1.55) * k, cy + ((-0.35 + 1.55) * k) / 2]; // screen centre of the ore heap
  const roofZ = (v) => H + R * (1 - Math.abs(v) / 1.2);
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // the ore heap by the furnace door: rusty lumps
    const hu = (px - heap[0]) / 7, hv = (py - heap[1]) / 4.2;
    if (hv < 0.35 && hu * hu + hv * hv <= 1) {
      const lump = noise2(Math.floor(px / 2), Math.floor(py / 2), seed + 4);
      return dq(lump > 0.1 ? C.cloth : C.stone, 0.35 + (-hv) * 0.4 + lump * 0.3 - hu * 0.15, x, y);
    }
    const f = g.roofFront(px, py, H, R, 0, 1.2);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.15 && f.u <= 1.15) return slate(x, y, f.u, f.s, k, seed);
    const r = g.onU(px, py, 1);
    if (r.v >= -1 && r.v <= 1 && r.z >= 0 && r.z <= H + R * (1 - Math.abs(r.v)) * 0.8) return ashlar(x, y, -r.v, r.z, k, seed, -0.35);
    const l = g.onV(px, py, 1);
    if (l.u >= -1 && l.u <= 1 && l.z >= 0 && l.z <= H) {
      // the furnace mouth: a round-topped opening full of fire
      const du = (l.u + 0.35) * k;
      if (Math.abs(du) < 2.6 && l.z < 4 + Math.sqrt(Math.max(0, 6.8 - du * du)) * 0.6) {
        if (Math.abs(du) > 2 || l.z > 4.9) return C.stone[0];
        return dq(C.glow, 0.95 - l.z * 0.12, x, y);
      }
      return ashlar(x, y, l.u, l.z, k, seed, 0.2);
    }
    // the stack: square, rising through the back of the roof, blackened at the top
    const sl = g.onV(px, py, -0.15);
    if (sl.u > 0.25 && sl.u < 0.8 && sl.z > roofZ(-0.15) - 1 && sl.z < 30) return sl.z > 27 ? C.stone[0] : ashlar(x, y, sl.u, sl.z, k, seed + 2, 0.15 - (sl.z > 24 ? 0.4 : 0));
    const sr = g.onU(px, py, 0.8);
    if (sr.v > -0.7 && sr.v < -0.15 && sr.z > roofZ(sr.v) - 1 && sr.z < 30) return sr.z > 27 ? C.stone[0] : ashlar(x, y, sr.v, sr.z, k, seed + 3, -0.35 - (sr.z > 24 ? 0.3 : 0));
    const top = g.ground(px, py, 30);
    if (top.u > 0.25 && top.u < 0.8 && top.v > -0.7 && top.v < -0.15) return dq(C.glow, 0.35, x, y); // embers deep in the flue
    const b = g.roofBack(px, py, H, R, 0, -1.2);
    if (b.s >= 0 && b.s <= 1 && b.u >= -1.15 && b.u <= 1.15) return slate(x, y, b.u, b.s, k, seed, -0.25);
    const gr = g.ground(px, py);
    if (gr.v > -1.1 && gr.v < 1.2 && gr.u > -1.1 && gr.u < 1.9) return SHADOW;
    return 0;
  });
}

/** Smithy: an open shed with a shingle roof on posts, a stone forge glowing at the back and an anvil out front. */
function smithy(seed) {
  const w = 48, h = 48, cx = 24, cy = 34;
  const k = 7.5, H = 9, R = 6;
  const g = Geo(cx, cy, k);
  const posts = [[-1, 1], [1, 1], [1, -1]];
  return paint(w, h, cx, cy, (x, y, px, py) => {
    const f = g.roofFront(px, py, H, R, 0, 1.2);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.15 && f.u <= 1.15) return shingles(x, y, f.u, f.s, k, seed);
    const rg = g.onU(px, py, 1.1);
    if (rg.v >= -1.2 && rg.v <= 1.2 && rg.z > H - 0.4 && rg.z <= H + R * (1 - Math.abs(rg.v) / 1.2)) return planks(x, y, rg.v * 2, rg.z, seed, -0.35);
    for (const [pu, pv] of posts) {
      const p = g.onV(px, py, pv);
      if (Math.abs(p.u - pu) < 0.1 && p.z >= 0 && p.z <= H) return C.timber[pu > 0 && pv < 0 ? 1 : 3];
    }
    // the anvil on a stump
    const ax = cx + (0.45 - 0.55) * k, ay = cy + ((0.45 + 0.55) * k) / 2;
    if (Math.abs(px - ax) < 3.2 && py > ay - 6 && py <= ay - 4) return dq(C.iron, py < ay - 5 ? 0.9 : 0.5, x, y);
    if (Math.abs(px - ax) < 1.6 && py > ay - 4 && py <= ay) return dq(C.timber, 0.6 - (px - ax) * 0.1, x, y);
    // the forge: a stone hearth with coals on top and a hood
    const fl = g.onV(px, py, -0.15);
    if (fl.u > -0.9 && fl.u < -0.15 && fl.z >= 0 && fl.z <= 4) return ashlar(x, y, fl.u, fl.z, k, seed + 1, 0.15);
    const fr = g.onU(px, py, -0.15);
    if (fr.v > -0.9 && fr.v < -0.15 && fr.z >= 0 && fr.z <= 4) return ashlar(x, y, fr.v, fr.z, k, seed + 2, -0.35);
    const ft = g.ground(px, py, 4);
    if (ft.u > -0.9 && ft.u < -0.15 && ft.v > -0.9 && ft.v < -0.15) return dq(C.glow, 0.5 + rand(x, y, seed) * 0.5, x, y);
    const hood = g.onV(px, py, -0.2);
    if (hood.u > -0.95 && hood.u < -0.1 && hood.z > 6 && hood.z < H + R) return ashlar(x, y, hood.u, hood.z, k, seed + 5, 0);
    // back wall and the far side: boards, tools hanging on them
    const bw = g.onV(px, py, -1);
    if (bw.u >= -1 && bw.u <= 1 && bw.z >= 0 && bw.z <= H) {
      if (bw.u > 0.3 && bw.u < 0.8 && bw.z > 4 && bw.z < 7 && Math.floor(bw.u * k * 1.3) % 2 === 0) return C.iron[2];
      return planks(x, y, bw.u * 2, bw.z, seed, -0.2);
    }
    const sw = g.onU(px, py, -1);
    if (sw.v >= -1 && sw.v <= 1 && sw.z >= 0 && sw.z <= H) return planks(x, y, sw.v * 2, sw.z, seed + 3, 0.05);
    const b = g.roofBack(px, py, H, R, 0, -1.2);
    if (b.s >= 0 && b.s <= 1 && b.u >= -1.15 && b.u <= 1.15) return shingles(x, y, b.u, b.s, k, seed, -0.25);
    const gr = g.ground(px, py);
    if (Math.abs(gr.u) <= 1 && Math.abs(gr.v) <= 1) return dq(C.soil, 0.25 + fbm(gr.u * 5, gr.v * 5, seed, 2) * 0.3, x, y);
    if (gr.v > -1.1 && gr.v < 1.2 && gr.u > -1.1 && gr.u < 1.9) return SHADOW;
    return 0;
  });
}

/** A barracks tent (one tile of a barracks): a ridged canvas tent with its flap tied back, a pennant on the pole. */
function tent(seed, striped) {
  const w = 36, h = 38, cx = 18, cy = 26;
  const k = 7, R = 12;
  const g = Geo(cx, cy, k);
  const canvas = (x, y, u, s2, shade) => {
    const band = striped && Math.floor((u + 2) * 2.5) % 2 === 0;
    const v = 0.48 - s2 * 0.3 + shade + noise2(u * 6, s2 * 3, seed) * 0.12 - (s2 > 0.9 ? 0.2 : 0);
    return dq(band ? C.cloth : C.ochre, v, x, y);
  };
  const pole = [cx + (0.95 - 0) * k, cy + ((0.95 + 0) * k) / 2];
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // the front pole with a pennant
    if (Math.abs(px - pole[0]) < 0.6 && py < pole[1] && py > pole[1] - R - 6) return C.timber[2];
    if (px > pole[0] && px < pole[0] + 6 - (pole[1] - R - 5 - py) * 0 && py > pole[1] - R - 6 && py < pole[1] - R - 3 && px - pole[0] < 6 - Math.abs(py - (pole[1] - R - 4.5)) * 2) return dq(C.cloth, 0.8, x, y);
    const f = g.roofFront(px, py, 0, R, 0, 1);
    if (f.s >= 0 && f.s <= 1 && f.u >= -0.95 && f.u <= 0.95) return canvas(x, y, f.u, f.s, 0.1);
    const r = g.onU(px, py, 0.95);
    if (r.v >= -1 && r.v <= 1 && r.z >= 0 && r.z <= R * (1 - Math.abs(r.v))) {
      if (Math.abs(r.v + 0.05) < 0.3 - r.z * 0.02 && r.z < 7) return C.timber[0]; // the open flap
      return canvas(x, y, -r.v, 1 - r.z / R, -0.35);
    }
    const b = g.roofBack(px, py, 0, R, 0, -1);
    if (b.s >= 0 && b.s <= 1 && b.u >= -0.95 && b.u <= 0.95) return canvas(x, y, b.u, b.s, -0.25);
    const gr = g.ground(px, py);
    if (gr.v > -1.05 && gr.v < 1.1 && gr.u > -1.05 && gr.u < 1.6) return SHADOW;
    return 0;
  });
}

/** The barracks yard (its front tile): trodden ground, a tall flag and a rack of spears and shields. */
function barracksYard(seed) {
  const w = 36, h = 48, cx = 18, cy = 36;
  const k = 7;
  const g = Geo(cx, cy, k);
  const fp = [cx + (-0.4 - -0.4) * k, cy + ((-0.4 + -0.4) * k) / 2]; // the flagpole foot
  return paint(w, h, cx, cy, (x, y, px, py) => {
    if (Math.abs(px - fp[0]) < 0.7 && py < fp[1] && py > fp[1] - 30) return C.timber[py < fp[1] - 29 ? 3 : 2];
    const fx = px - fp[0], fy = py - (fp[1] - 29);
    const wave = Math.sin(fx * 0.5 + seed) * 0.8;
    if (fx > 0.7 && fx < 11 && fy > wave && fy < 6 + wave) return dq(C.cloth, 0.75 - fx * 0.02 + (fy - wave < 1 ? 0.15 : 0), x, y);
    // the rack: two posts and a bar, spears leaning on it, shields hung below
    const rl = g.onV(px, py, 0.55);
    if (rl.u > -0.2 && rl.u < 0.9 && rl.z >= 0 && rl.z <= 7) {
      const pu = rl.u * k;
      if (Math.abs(rl.u + 0.1) < 0.08 || Math.abs(rl.u - 0.8) < 0.08 || Math.abs(rl.z - 5) < 0.5) return C.timber[3];
      if (Math.abs((pu + rl.z * 0.25) % 2.2) < 0.55 && rl.z > 1) return dq(C.daub, 0.85, x, y); // spear shafts
      if (rl.z > 7 - 1.2 && Math.abs((pu + 7 * 0.25) % 2.2) < 0.8) return C.iron[2];
      const sc = Math.abs(rl.u - 0.35) * k;
      if (Math.hypot(sc, rl.z - 2.4) < 2.1) return Math.hypot(sc, rl.z - 2.4) > 1.6 ? C.iron[1] : dq(C.cloth, 0.6, x, y);
    }
    const gr = g.ground(px, py);
    if (Math.abs(gr.u) <= 1 && Math.abs(gr.v) <= 1) return dq(C.soil, 0.4 + fbm(gr.u * 4, gr.v * 4, seed, 2) * 0.35, x, y);
    return 0;
  });
}

// ---------------------------------------------------------------- harbor and shipyard
// The land tile holds the building; its dock (the sea tile beside it) gets a pier: a plank deck on posts.

const boardsOf = (x, y, a, z, sd, lit) => {
  const seam = (a * 3) % 1 < 0.22;
  return dq(C.board, 0.5 + lit * 0.45 - (seam ? 0.28 : 0) + noise2(Math.floor(a * 3), z * 0.4, sd) * 0.25, x, y);
};

/** A barrel standing at screen point (bx, by) (its foot): staves, two iron hoops, a lit left side. */
function barrelAt(px, py, bx, by, x, y) {
  const dx = px - bx, dy = by - py;
  if (Math.abs(dx) > 2.6 || dy < 0 || dy > 6.5) return null;
  const top = dy > 5.4;
  if (top) return Math.abs(dx) < 2.2 ? dq(C.board, 0.8, x, y) : null;
  const bulge = 2.2 + Math.sin((dy / 6) * Math.PI) * 0.4;
  if (Math.abs(dx) > bulge) return null;
  if (Math.abs(dy - 1.4) < 0.5 || Math.abs(dy - 4.4) < 0.5) return C.iron[2];
  return dq(C.board, 0.55 - dx * 0.12 - (Math.abs(dx) > bulge - 0.6 ? 0.25 : 0), x, y);
}

/** Harbor: a plank boathouse with a shingle roof and a wide water door, barrels and a coil of rope outside. */
function harbor(seed) {
  const w = 44, h = 48, cx = 22, cy = 34;
  const k = 7, H = 9, R = 7;
  const g = Geo(cx, cy, k);
  const barrels = [[cx + 12, cy + 2], [cx + 15, cy - 1]];
  const rope = [cx - 13, cy + 4];
  return paint(w, h, cx, cy, (x, y, px, py) => {
    for (const [bx, by] of barrels) {
      const b = barrelAt(px, py, bx, by, x, y);
      if (b) return b;
    }
    const ru = (px - rope[0]) / 3.6, rv = (py - rope[1]) / 1.9;
    const rr = ru * ru + rv * rv;
    if (rr <= 1 && rr > 0.12) return dq(C.ochre, 0.7 - rv * 0.3 - ((rr * 5) % 1 < 0.3 ? 0.3 : 0), x, y);
    const f = g.roofFront(px, py, H, R, 0, 1.2);
    if (f.s >= 0 && f.s <= 1 && f.u >= -1.15 && f.u <= 1.15) return shingles(x, y, f.u, f.s, k, seed);
    const r = g.onU(px, py, 1);
    if (r.v >= -1 && r.v <= 1 && r.z >= 0 && r.z <= H + R * (1 - Math.abs(r.v)) * 0.8) {
      // the water door in the gable end: a dark opening with a rope-hung net
      if (Math.abs(r.v) < 0.55 && r.z < H - 0.5) {
        if (Math.abs(r.v) > 0.48 || r.z > H - 1.1) return C.timber[0];
        const net = ((r.v * 9 + r.z * 0.5) % 1 + 1) % 1 < 0.18 || ((r.v * 9 - r.z * 0.5) % 1 + 1) % 1 < 0.18;
        return net && r.z > 2 ? dq(C.ochre, 0.35, x, y) : C.timber[0];
      }
      return boardsOf(x, y, r.v * 2, r.z, seed, -0.3);
    }
    const l = g.onV(px, py, 1);
    if (l.u >= -1 && l.u <= 1 && l.z >= 0 && l.z <= H) {
      if (Math.abs(l.u + 0.35) < 0.2 && l.z < 6.5) return Math.abs(l.u + 0.35) > 0.15 || l.z > 6 ? C.timber[0] : boardsOf(x, y, l.u * 6, l.z, seed + 4, -0.1);
      if (Math.abs(l.u - 0.45) < 0.17 && Math.abs(l.z - 5.5) < 1.3) return windowGlow(x, y, (l.u - 0.45) / 0.17, (l.z - 5.5) / 1.3);
      const beam = Math.abs(l.z - H + 0.6) < 0.6 || Math.abs(Math.abs(l.u) - 0.97) < 0.04 || l.z < 1;
      return beam ? dq(C.timber, 0.7, x, y) : boardsOf(x, y, l.u * 2.5, l.z, seed, 0.25);
    }
    const b = g.roofBack(px, py, H, R, 0, -1.2);
    if (b.s >= 0 && b.s <= 1 && b.u >= -1.15 && b.u <= 1.15) return shingles(x, y, b.u, b.s, k, seed, -0.25);
    const gr = g.ground(px, py);
    if (gr.v > -1.1 && gr.v < 1.15 && gr.u > -1.1 && gr.u < 2) return SHADOW;
    return 0;
  });
}

/** Shipyard: a timber crane over a slipway with the ribs of a hull on blocks, a stack of logs behind. */
function shipyard(seed) {
  const w = 48, h = 60, cx = 24, cy = 44;
  const k = 7.5;
  const g = Geo(cx, cy, k);
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // the crane: two legs leaning together to a head, a jib out to the right with a rope and hook
    const head = [cx - 4, cy - 34];
    for (const foot of [[cx - 12, cy - 3], [cx + 3, cy + 2]]) {
      const [d] = segD(px, py, foot[0], foot[1], head[0], head[1]);
      if (d < 0.9) return dq(C.timber, 0.6 - (foot[0] > cx ? 0.15 : 0), x, y);
    }
    const jib = [cx + 14, cy - 31];
    if (segD(px, py, head[0] - 3, head[1] + 1, jib[0], jib[1])[0] < 0.8) return dq(C.timber, 0.75, x, y);
    if (Math.abs(px - jib[0] + 0.5) < 0.45 && py > jib[1] && py < cy - 14) return dq(C.ochre, 0.5, x, y);
    if (Math.abs(px - jib[0] + 1) < 1.3 && py >= cy - 14 && py < cy - 12) return C.iron[2];
    // the hull on the slip: ribs (bent frames) along a keel, running u from -0.9 to 0.9
    const keel = g.onV(px, py, 0);
    if (keel.u > -0.95 && keel.u < 0.95 && keel.z >= 1 && keel.z <= 2.2) return dq(C.board, 0.6, x, y);
    for (let i = 0; i < 6; i++) {
      const u0 = -0.75 + i * 0.3;
      const rib = g.onU(px, py, u0);
      const half = 0.85 * Math.cos(u0 * 0.9);
      if (Math.abs(rib.v) <= half + 0.12) {
        const zc = 2 + 10 * Math.sqrt(Math.max(0, 1 - Math.min(1, (rib.v / half) ** 2)));
        if (Math.abs(rib.z - zc) < 1.1 && rib.z > 1.5) return dq(C.board, 0.85 - rib.v * 0.25, x, y);
      }
    }
    // planks laid on the first few ribs (the near side, lit)
    const side = g.onV(px, py, 0.6);
    if (side.u > -0.8 && side.u < 0.1 && side.z > 2 && side.z < 6) return boardsOf(x, y, side.z / 3, side.u * 9, seed, 0.2);
    // blocks under the keel
    for (const bu of [-0.6, 0, 0.6]) {
      const bl = g.onV(px, py, 0.18);
      if (Math.abs(bl.u - bu) < 0.12 && bl.z >= 0 && bl.z < 1.2) return C.timber[2];
    }
    // a stack of logs at the back left
    const logs = g.onU(px, py, -0.4);
    if (logs.v > -1 && logs.v < -0.45 && logs.z >= 0 && logs.z < 5) {
      const row = Math.floor(logs.z / 1.7);
      const cxv = ((logs.v + 1) * k) % 1.7;
      const ring = Math.hypot(cxv - 0.85, (logs.z % 1.7) - 0.85);
      if (row <= 2 - Math.floor((logs.v + 1) * 2)) return ring < 0.4 ? dq(C.ochre, 0.8, x, y) : dq(C.board, 0.45, x, y);
    }
    const gr = g.ground(px, py);
    if (Math.abs(gr.u) <= 1 && Math.abs(gr.v) <= 1) {
      const slip = Math.abs(gr.v) < 0.5;
      if (slip) return boardsOf(x, y, gr.v * 4, gr.u * 3, seed + 3, -0.1); // the slipway's runners
      return dq(C.soil, 0.45 + fbm(gr.u * 4, gr.v * 4, seed, 2) * 0.3 + (rand(x, y, seed) < 0.08 ? 0.3 : 0), x, y); // sawdust
    }
    return 0;
  });
}
function segD(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return [Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t];
}

/** A pier over one water tile: a plank deck a little above the water on posts, with a bollard. */
function pier(seed) {
  const w = 34, h = 26, cx = 17, cy = 9;
  const k = 8, Z = 3;
  const g = Geo(cx, cy, k);
  return paint(w, h, cx, cy, (x, y, px, py) => {
    // the bollard on the near corner
    const bo = [cx + 6, cy + 4 - Z];
    if (Math.abs(px - bo[0]) < 1.6 && py < bo[1] + 0.5 && py > bo[1] - 3.5) return py < bo[1] - 2.6 ? C.timber[3] : C.timber[2];
    const d = g.ground(px, py, Z);
    if (Math.abs(d.u) <= 0.92 && Math.abs(d.v) <= 0.92) {
      const edge = Math.abs(d.u) > 0.84 || Math.abs(d.v) > 0.84;
      return edge ? dq(C.board, 0.3, x, y) : boardsOf(x, y, d.u * 2.4, d.v * 7, seed, 0.25 + noise2(Math.floor(d.u * 7), 1, seed) * 0.1);
    }
    // the deck's edges (thickness) and the posts below on the two near sides
    const fl = g.onV(px, py, 0.92);
    if (Math.abs(fl.u) <= 0.92 && fl.z >= Z - 1.2 && fl.z <= Z) return C.board[1];
    const fr = g.onU(px, py, 0.92);
    if (Math.abs(fr.v) <= 0.92 && fr.z >= Z - 1.2 && fr.z <= Z) return C.board[0];
    for (const pu of [-0.85, 0, 0.85]) {
      if (Math.abs(fl.u - pu) < 0.1 && fl.z > -3 && fl.z < Z) return fl.z < -0.5 ? dq(C.timber, 0.2, x, y) : C.timber[2];
      if (Math.abs(fr.v - pu) < 0.1 && fr.z > -3 && fr.z < Z) return fr.z < -0.5 ? dq(C.timber, 0.15, x, y) : C.timber[1];
    }
    return 0;
  });
}

/**
 * Night glow of a painted building: { emit, lights }. emit is an RGBA layer holding only the lit window and
 * torch pixels (brightened), drawn unshaded at night; lights are the glowing clusters' centres relative to
 * the sprite origin, with their pixel count, for halos.
 */
function glowOf(art) {
  const { w, h, ox, oy, rgba } = art;
  const glow = new Set(C.glow.slice(1).map((c) => `${c & 255},${(c >>> 8) & 255},${(c >>> 16) & 255}`));
  const emit = new Uint8ClampedArray(w * h * 4);
  const hot = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    if (rgba[j + 3] < 200 || !glow.has(`${rgba[j]},${rgba[j + 1]},${rgba[j + 2]}`)) continue;
    hot[i] = 1;
    emit[j] = Math.min(255, rgba[j] * 1.45);
    emit[j + 1] = Math.min(255, rgba[j + 1] * 1.4);
    emit[j + 2] = Math.min(255, rgba[j + 2] * 1.2);
    emit[j + 3] = 255;
  }
  const lights = [];
  for (let i = 0; i < w * h; i++) {
    if (hot[i] !== 1) continue;
    let sx = 0, sy = 0, n = 0;
    const stack = [i];
    hot[i] = 2;
    while (stack.length) {
      const k = stack.pop();
      const x = k % w, y = (k / w) | 0;
      sx += x; sy += y; n++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (hot[q] === 1) { hot[q] = 2; stack.push(q); }
      }
    }
    lights.push({ x: sx / n + 0.5 - ox, y: sy / n + 0.5 - oy, n });
  }
  return { emit, lights };
}

/** All building textures by key, each with its night glow (emit, lights). */
export function makeBuildings() {
  const all = {
    house0: cottage(3),
    house1: cottage(17),
    house2: cottage(41),
    ...makeHalls({ C, paint, ashlar, slate, thatch, halfTimber, planks, windowGlow, SHADOW, hall }),
    ...makeTiers({ C, paint, ashlar, slate, thatch, halfTimber, planks, windowGlow, SHADOW, shingles }),
    market: market(9),
    farm: farm(13), // the build preview and render tools: a field in tall crop
    paddy: paddy(17),
    ...cropSet('farm', farm, 13),
    ...cropSet('paddy', paddy, 17),
    storehouse: storehouse(29),
    church: church(31),
    wallx: wallPiece('x', 37),
    wally: wallPiece('y', 37),
    gatex: wallPiece('x', 43, { arch: true, H: 17 }),
    gatey: wallPiece('y', 43, { arch: true, H: 17 }),
    tower: tower(47),
    wallsitex: wallSite('x', 53),
    wallsitey: wallSite('y', 53),
    site0: site(0, 21),
    site1: site(1, 21),
    site2: site(2, 21),
    smelter: smelter(67),
    smithy: smithy(71),
    tent0: tent(73, false),
    tent1: tent(79, true),
    yard: barracksYard(83),
    harbor: harbor(89),
    shipyard: shipyard(97),
    pier: pier(101),
  };
  for (const art of Object.values(all)) Object.assign(art, glowOf(art));
  return all;
}

export const HOUSE_VARIANTS = 3;
export { EDGE };
