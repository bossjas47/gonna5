// The town hall at each town level, from a timber longhouse to a spired castle: each tier stands taller.
// Painted like buildings.js (per-pixel iso shading), but built from solid parts traced along the view ray:
// boxes with battlements, round turrets, cone, pyramid and gable roofs. For a screen pixel the points it can show
// lie on the line u - v = a, z = s k / 2 - c (s = u + v); a part returns the s where the line meets it, and the
// largest s (nearest the viewer) wins, so parts can overlap in any order.
import { noise2 } from 'pixelfx';
import { dq } from '../terrain/shader.js';

/** Battlement test: alternate 3 px merlons and crenels along a wall. */
const merlon = (t) => Math.floor(t / 3 + 1000) % 2 === 0;

/**
 * Hall textures by level: { hall0 .. hall4 }. kit carries buildings.js's palette and painters
 * ({ C, paint, ashlar, slate, thatch, halfTimber, planks, windowGlow, SHADOW, hall }).
 */
export function makeHalls(kit) {
  const { C, paint, ashlar, slate, thatch, halfTimber, planks, windowGlow, SHADOW } = kit;

  /** A scene of parts painted into w x h with the tile centre at (cx, cy) and k px per half-unit. */
  function render(w, h, cx, cy, k, parts, flags = []) {
    return paint(w, h, cx, cy, (x, y, px, py) => {
      for (const f of flags) {
        const c = f(x, y, px, py);
        if (c) return c;
      }
      const a = (px - cx) / k;
      const c = py - cy;
      let best = -Infinity;
      let col = 0;
      for (const p of parts) {
        const hit = p.hit(a, c, x, y);
        if (hit && hit[0] > best) [best, col] = hit;
      }
      if (col) return col;
      const s = (2 * c) / k; // ground, z = 0
      const u = (s + a) / 2, v = (s - a) / 2;
      for (const p of parts) if (p.shadow?.(u, v)) return SHADOW;
      return 0;
    });
  }

  // ------------------------------------------------------------ parts (k is fixed per tier)

  /** Pixel on the plane v = V, u = U or z = Z: [s, along, z] */
  const atV = (V, a, c, k) => { const s = 2 * V + a; return [s, V + a, (s * k) / 2 - c]; };
  const atU = (U, a, c, k) => { const s = 2 * U - a; return [s, U - a, (s * k) / 2 - c]; };
  const atZ = (Z, c, k) => (2 * (Z + c)) / k;
  /** Plane z = Zr + g (t - tr) along v (uAxis false) or u (uAxis true): s, or NaN */
  const slope = (Zr, g, tr, a, c, k, uAxis) => (Zr + c - g * tr + (uAxis ? g : -g) * a / 2) / ((k - g) / 2);
  const SHADE = 0.034; // shadow length per px of height, toward +u
  const SHADOW_MAX = 1.5;

  /**
   * A box from z0 to z1 over [u0, u1] x [v0, v1]: the two near walls, the top, and with crenel (merlon height)
   * a battlement on all four sides. wall(x, y, t, z, lit, face) paints a wall: t px along it, z px up from z0.
   */
  function box(k, o) {
    const { u0, u1, v0, v1, z0 = 0, z1, wall, crenel = 0 } = o;
    const top = o.top ?? ((x, y, u, v) => dq(C.stone, 0.22 + noise2(u * 6, v * 6, 3) * 0.15, x, y));
    const th = 0.14; // parapet thickness
    return {
      hit(a, c, x, y) {
        let best = null;
        const take = (s, col) => { if (col && (!best || s > best[0])) best = [s, col]; };
        let [s, u, z] = atV(v1, a, c, k);
        if (u >= u0 && u <= u1 && z >= z0 && z <= z1 + (crenel && merlon((u - u0) * k) ? crenel : 0))
          take(s, wall(x, y, (u - u0) * k, z - z0, 0.2, 'l'));
        let v;
        [s, v, z] = atU(u1, a, c, k);
        if (v >= v0 && v <= v1 && z >= z0 && z <= z1 + (crenel && merlon((v1 - v) * k + 1) ? crenel : 0))
          take(s, wall(x, y, (v1 - v) * k, z - z0, -0.35, 'r'));
        s = atZ(z1, c, k);
        u = (s + a) / 2; v = (s - a) / 2;
        if (u >= u0 && u <= u1 && v >= v0 && v <= v1) take(s, top(x, y, u, v));
        if (crenel) { // the far parapets' inner faces, seen across the walkway
          [s, u, z] = atV(v0 + th, a, c, k);
          if (u >= u0 && u <= u1 && z >= z1 && z <= z1 + (merlon((u - u0) * k) ? crenel : 0)) take(s, wall(x, y, (u - u0) * k, z - z0, -0.5, 'b'));
          [s, v, z] = atU(u0 + th, a, c, k);
          if (v >= v0 && v <= v1 && z >= z1 && z <= z1 + (merlon((v1 - v) * k + 1) ? crenel : 0)) take(s, wall(x, y, (v1 - v) * k, z - z0, -0.6, 'b'));
        }
        return best;
      },
      shadow: (u, v) => v >= v0 && v <= v1 && u >= u0 && u <= u1 + Math.min(SHADOW_MAX, z1 * SHADE),
    };
  }

  /** A round turret of radius r from z0 to z1, its walkway, and with crenel a battlement ring. */
  function cyl(k, o) {
    const { uc, vc, r, z0 = 0, z1, wall, crenel = 0 } = o;
    return {
      hit(a, c, x, y) {
        const p = a / 2 - uc, q = -a / 2 - vc;
        const B = p + q;
        const disc = B * B - 2 * (p * p + q * q - r * r);
        let best = null;
        if (disc >= 0) {
          const root = Math.sqrt(disc);
          for (const [s, inner] of [[-B + root, false], [-B - root, true]]) {
            const u = (s + a) / 2, v = (s - a) / 2, z = (s * k) / 2 - c;
            const ang = Math.atan2(v - vc, u - uc);
            const t = (ang + Math.PI) * r * k;
            const lim = inner ? (z >= z1 && crenel && merlon(t) ? z1 + crenel : -1) : z1 + (crenel && merlon(t) ? crenel : 0);
            if (z < (inner ? z1 : z0) || z > lim) continue;
            const nu = (u - uc) / r, nv = (v - vc) / r;
            const lit = inner ? -0.55 : (nv - nu) * 0.2 - 0.07;
            best = [s, wall(x, y, t, z - z0, lit, 'c')];
            break;
          }
        }
        const s = atZ(z1, c, k);
        const u = (s + a) / 2, v = (s - a) / 2;
        if ((!best || s > best[0]) && (u - uc) ** 2 + (v - vc) ** 2 <= r * r) best = [s, dq(C.stone, 0.2 + noise2(u * 9, v * 9, 4) * 0.12, x, y)];
        return best;
      },
      shadow: (u, v) => {
        const dv = v - vc;
        if (Math.abs(dv) > r) return false;
        const half = Math.sqrt(r * r - dv * dv);
        return u >= uc - half && u <= uc + half + Math.min(SHADOW_MAX, z1 * SHADE);
      },
    };
  }

  /** A cone roof of base radius r at zb rising h; tex(x, y, along, down, lit) with down 0 at the tip. */
  function cone(k, o) {
    const { uc, vc, r, zb, h, tex } = o;
    return {
      hit(a, c, x, y) {
        const p = a / 2 - uc, q = -a / 2 - vc;
        const al = r + (r * (c + zb)) / h;
        const be = -(r * k) / (2 * h);
        const A = 0.5 - be * be, B = p + q - 2 * al * be, Cq = p * p + q * q - al * al;
        const disc = B * B - 4 * A * Cq;
        if (disc < 0) return null;
        const root = Math.sqrt(disc);
        const roots = [(-B + root) / (2 * A), (-B - root) / (2 * A)].sort((m, n) => n - m);
        for (const s of roots) {
          const z = (s * k) / 2 - c;
          if (z < zb || z > zb + h) continue;
          const u = (s + a) / 2, v = (s - a) / 2;
          const rho = r * (1 - (z - zb) / h);
          const nu = rho > 1e-6 ? (u - uc) / rho : 0, nv = rho > 1e-6 ? (v - vc) / rho : 0;
          const ang = Math.atan2(v - vc, u - uc);
          return [s, tex(x, y, (ang + Math.PI) * r * 1.6, 1 - (z - zb) / h, (nv - nu) * 0.22 - 0.05)];
        }
        return null;
      },
    };
  }

  /** A four-sided pyramid roof over [u0, u1] x [v0, v1] from zb rising h. */
  function pyramid(k, o) {
    const { u0, u1, v0, v1, zb, h, tex } = o;
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
    const faces = [ // [slope, ridge coordinate, along u?, lit]
      [-h / hv, vc, false, 0.15],
      [h / hv, vc, false, -0.45],
      [-h / hu, uc, true, -0.25],
      [h / hu, uc, true, -0.5],
    ];
    return {
      hit(a, c, x, y) {
        let best = null;
        for (const [g, tr, uAxis, lit] of faces) {
          const s = slope(zb + h, g, tr, a, c, k, uAxis);
          if (!Number.isFinite(s) || (best && s <= best[0])) continue;
          const u = (s + a) / 2, v = (s - a) / 2, z = (s * k) / 2 - c;
          if (z < zb - 0.01 || z > zb + h) continue;
          const du = Math.abs(u - uc) / hu, dv = Math.abs(v - vc) / hv;
          const mine = uAxis ? du >= dv && Math.sign(u - uc) === -Math.sign(g) : dv >= du && Math.sign(v - vc) === -Math.sign(g);
          if (!mine || du > 1 || dv > 1) continue;
          best = [s, tex(x, y, uAxis ? v : u, 1 - (z - zb) / h, lit)];
        }
        return best;
      },
    };
  }

  /**
   * A gable roof with the ridge along u at v = vc: eaves at z = H, ve out from the ridge, ridge R above. The end
   * at u = uEnd is closed by a gable wall up to the roof (half-depth wv). tex(x, y, u, down, lit); end(x, y, t, z).
   */
  function gable(k, o) {
    const { u0, u1, vc, ve, H, R, tex, uEnd, wv, end } = o;
    return {
      hit(a, c, x, y) {
        let best = null;
        for (const [g, lit] of [[-R / ve, 0], [R / ve, -0.3]]) {
          const s = slope(H + R, g, vc, a, c, k, false);
          const u = (s + a) / 2, v = (s - a) / 2;
          const d = Math.abs(v - vc) / ve;
          if (u < u0 || u > u1 || d > 1 || Math.sign(v - vc) !== -Math.sign(g)) continue;
          if (!best || s > best[0]) best = [s, tex(x, y, u, d, lit)];
        }
        const [s, v, z] = atU(uEnd, a, c, k);
        if (Math.abs(v - vc) <= wv && z >= H - 0.5 && z <= H + R * (1 - Math.abs(v - vc) / ve) && (!best || s > best[0]))
          best = [s, end(x, y, (vc + wv - v) * k, z)];
        return best;
      },
    };
  }

  /** A pole with a swallow-tailed flag at (u, v, z) on screen; gold finial on top. */
  function flag(k, cx, cy, u, v, z, len = 7, cloth = C.cloth, big = false) {
    const X = cx + (u - v) * k, Y = cy + ((u + v) * k) / 2 - z;
    const fw = big ? 9 : 6, fh = big ? 4 : 3;
    return (x, y, px, py) => {
      if (Math.abs(px - X) < 0.55 && py <= Y && py > Y - len) return py < Y - len + 1.2 ? dq(C.ochre, 0.9, x, y) : C.iron[2];
      const fx = px - X - 0.5;
      const wave = Math.sin(fx * 0.7) * 0.7;
      const fy = py - (Y - len + 1.5) - wave;
      if (fx > 0 && fx < fw && fy >= 0 && fy < fh) {
        if (fx > fw - 2 && Math.abs(fy - (fh - 1) / 2) < 0.8) return 0; // swallow tail notch
        return dq(cloth, 0.75 - fx * 0.04 - (fy > fh - 1.2 ? 0.2 : 0), x, y);
      }
      return 0;
    };
  }

  // ------------------------------------------------------------ wall dressings

  /** A stone wall painter with openings: items [{ t, z, w, h, kind, face }], kind door/window/slit/banner. */
  const stone = (k, seed, items = [], tone = 0) => (x, y, t, z, lit, face) => {
    for (const it of items) {
      if (it.face && it.face !== face) continue;
      const dt = t - it.t, dz = z - it.z;
      if (it.kind === 'door') {
        const archTop = it.h + Math.sqrt(Math.max(0, 1 - (dt / (it.w / 2)) ** 2)) * (it.w / 2) * 0.7;
        if (Math.abs(dt) < it.w / 2 && z < archTop) {
          if (Math.abs(dt) < 0.5) return C.timber[0];
          if (Math.abs(z - it.h * 0.4) < 0.5) return C.iron[2];
          return planks(x, y, dt / 3, z, seed + 5, lit * 0.6);
        }
        if (Math.abs(dt) < it.w / 2 + 1.2 && z < archTop + 1.2) return dq(C.stone, 0.75 + lit * 0.3, x, y); // voussoirs
      } else if (it.kind === 'window') {
        const top = it.h / 2 + Math.sqrt(Math.max(0, 1 - (dt / (it.w / 2)) ** 2)) * 0.9;
        if (Math.abs(dt) < it.w / 2 && dz > -it.h / 2 && dz < top) return windowGlow(x, y, dt / (it.w / 2), dz / (it.h / 2));
        if (Math.abs(dt) < it.w / 2 + 0.9 && dz > -it.h / 2 - 0.9 && dz < top + 0.9) return dq(C.stone, 0.15, x, y);
      } else if (it.kind === 'slit') {
        if (Math.abs(dt) < 0.6 && Math.abs(dz) < it.h / 2) return C.timber[0];
      } else if (it.kind === 'banner') {
        const point = it.h / 2 - Math.abs(dt) * 1.2; // the swallow point hangs lowest at the middle
        if (Math.abs(dt) < it.w / 2 && dz < it.h / 2 && dz > -it.h / 2 - point * 0.4) {
          if (dz > it.h / 2 - 1) return dq(C.ochre, 0.75 + lit * 0.3, x, y); // the gilded rod it hangs from
          return dq(C.cloth, 0.7 + lit * 0.4 - Math.abs(dt) * 0.06, x, y);
        }
      } else if (it.kind === 'band' && Math.abs(dz) < it.h / 2) {
        return dq(C.ochre, 0.55 + lit * 0.4 + noise2(t, z, seed) * 0.1, x, y);
      }
    }
    if (z < 2.5 && face !== 'b') return dq(C.stone, 0.32 + lit * 0.3 + noise2(t * 0.5, z, seed) * 0.2, x, y); // plinth
    return ashlar(x, y, t / k - 1, z, k, seed, lit + tone);
  };
  const slateTex = (k, seed) => (x, y, along, down, lit) => slate(x, y, along, down, k, seed, lit);

  // ------------------------------------------------------------ tiers

  /** Level 0, village: a timber longhouse with a thatched roof and a little wooden bell-cote. */
  function village(seed) {
    const k = 8, w = 54, h = 50, cx = 27, cy = 36;
    const H = 9, R = 9;
    const L = 2.1 * k;
    const timber = (x, y, t, z, lit, face) => {
      const len = face === 'l' ? L : 1.5 * k;
      if (face === 'l' && Math.abs(t - L * 0.38) < 2.6 && z < 7) { // door
        if (z > 6.2 || Math.abs(Math.abs(t - L * 0.38) - 2.6) < 0.7) return C.timber[0];
        return planks(x, y, (t - L * 0.38) / 3, z, seed + 9, -0.2);
      }
      if (face === 'l' && Math.abs(t - L * 0.78) < 1.6 && z > 3.5 && z < 6.5) return windowGlow(x, y, (t - L * 0.78) / 1.6, (z - 5) / 1.5);
      if (face === 'r' && Math.abs(t - len / 2) < 1.6 && z > 3.5 && z < 6.5) return windowGlow(x, y, (t - len / 2) / 1.6, (z - 5) / 1.5);
      return halfTimber(x, y, ((t % (len / 2)) / (len / 2)) * 2 - 1, z, H, k, seed, lit);
    };
    const parts = [
      box(k, { u0: -1.05, u1: 1.05, v0: -0.75, v1: 0.75, z1: H, wall: timber, top: () => C.timber[0] }),
      gable(k, {
        u0: -1.17, u1: 1.17, vc: 0, ve: 0.97, H: H - 1, R: R + 1, uEnd: 1.05, wv: 0.75,
        tex: (x, y, u, d, lit) => thatch(x, y, u, d, k, seed, lit),
        end: (x, y, t, z) => planks(x, y, t / 3, z, seed + 3, -0.3),
      }),
      // bell-cote astride the ridge: four posts, an open belfry, a small shingled hat
      box(k, {
        u0: -0.82, u1: -0.32, v0: -0.25, v1: 0.25, z0: H + R - 3, z1: H + R + 6,
        wall: (x, y, t, z, lit) => {
          if (t < 0.9 || t > 3.1) return dq(C.timber, 0.45 + lit * 0.4, x, y); // corner posts
          if (z > 4 && z < 8.2) return z < 5.4 && t > 1.4 && t < 2.6 ? dq(C.iron, 0.8, x, y) : C.timber[0]; // the open belfry, a bell in it
          return planks(x, y, t / 2, z, seed + 7, lit);
        },
        top: () => C.timber[1],
      }),
      pyramid(k, {
        u0: -0.92, u1: -0.22, v0: -0.35, v1: 0.35, zb: H + R + 6, h: 6,
        tex: (x, y, along, down, lit) => dq(C.shingle, 0.62 - down * 0.25 + lit + ((down * 4) % 1 < 0.25 ? -0.2 : 0), x, y),
      }),
    ];
    return render(w, h, cx, cy, k, parts);
  }

  /** Level 2, city: a square stone keep with battlements and a round stair turret capped by a cone. */
  function keep(seed) {
    const k = 8.5, w = 62, h = 80, cx = 30, cy = 64;
    const Z = 30;
    const wall = stone(k, seed, [
      { face: 'l', kind: 'door', t: 6.8, z: 0, w: 5, h: 6.5 },
      { face: 'l', kind: 'window', t: 6.8, z: 15, w: 2.6, h: 3 },
      { face: 'l', kind: 'slit', t: 11.5, z: 23, h: 3.5 },
      { face: 'l', kind: 'slit', t: 3, z: 23, h: 3.5 },
      { face: 'r', kind: 'window', t: 4.5, z: 22, w: 2.6, h: 3 },
      { face: 'r', kind: 'window', t: 10.5, z: 13, w: 2.6, h: 3 },
    ]);
    const tower = stone(k, seed + 1, [
      { face: 'c', kind: 'slit', t: 6, z: 14, h: 3.5 },
      { face: 'c', kind: 'window', t: 9, z: 30, w: 2.2, h: 2.6 },
    ], -0.05);
    const parts = [
      box(k, { u0: -0.82, u1: 0.82, v0: -0.82, v1: 0.82, z1: Z, wall, crenel: 2.5 }),
      cyl(k, { uc: 0.82, vc: -0.82, r: 0.33, z1: Z + 8, wall: tower }),
      cone(k, { uc: 0.82, vc: -0.82, r: 0.42, zb: Z + 8, h: 14, tex: slateTex(k, seed + 2) }),
    ];
    const flags = [flag(k, cx, cy, 0.82, -0.82, Z + 22, 7)];
    return render(w, h, cx, cy, k, parts, flags);
  }

  /** Level 3, capital: a battlemented bailey, a tall keep under a slate pyramid, and three corner turrets. */
  function stronghold(seed) {
    const k = 9, w = 72, h = 96, cx = 36, cy = 76;
    const B = 13, Z = 46;
    const base = stone(k, seed, [
      { face: 'l', kind: 'door', t: 9, z: 0, w: 6, h: 6 },
      { face: 'l', kind: 'slit', t: 3.5, z: 7, h: 3 },
      { face: 'l', kind: 'slit', t: 14.5, z: 7, h: 3 },
      { face: 'r', kind: 'slit', t: 6, z: 7, h: 3 },
      { face: 'r', kind: 'slit', t: 12, z: 7, h: 3 },
    ]);
    const keepWall = stone(k, seed + 3, [
      { face: 'l', kind: 'banner', t: 5, z: 37, w: 3.6, h: 8 },
      { face: 'l', kind: 'window', t: 5, z: 24, w: 2.6, h: 3 },
      { face: 'r', kind: 'window', t: 5, z: 33, w: 2.6, h: 3 },
      { face: 'r', kind: 'window', t: 5, z: 21, w: 2.6, h: 3 },
    ], 0.03);
    const turret = stone(k, seed + 1, [
      { face: 'c', kind: 'slit', t: 6.5, z: 12, h: 3 },
      { face: 'c', kind: 'slit', t: 9, z: 22, h: 3 },
    ], -0.05);
    const tex = slateTex(k, seed + 2);
    const T = 28;
    const parts = [
      box(k, { u0: -1, u1: 1, v0: -1, v1: 1, z1: B, wall: base, crenel: 2.5 }),
      box(k, { u0: -0.55, u1: 0.55, v0: -0.55, v1: 0.55, z1: Z, wall: keepWall }),
      pyramid(k, { u0: -0.66, u1: 0.66, v0: -0.66, v1: 0.66, zb: Z, h: 19, tex }),
    ];
    for (const [uc, vc] of [[1, -1], [-1, 1], [-1, -1]]) {
      parts.push(cyl(k, { uc, vc, r: 0.31, z1: T, wall: turret, crenel: 0 }));
      parts.push(cone(k, { uc, vc, r: 0.4, zb: T, h: 13, tex }));
    }
    const flags = [
      flag(k, cx, cy, 0, 0, Z + 19, 8, C.cloth, true),
      flag(k, cx, cy, 1, -1, T + 13, 6),
      flag(k, cx, cy, -1, 1, T + 13, 6),
    ];
    return render(w, h, cx, cy, k, parts, flags);
  }

  /** Level 4, kingdom: four turrets on a high curtain, a great keep and a round tower under a gilded spire. */
  function castle(seed) {
    const k = 9, w = 76, h = 124, cx = 38, cy = 102;
    const B = 15, Z = 50, TT = 68, T = 33;
    const base = stone(k, seed, [
      { face: 'l', kind: 'door', t: 7.5, z: 0, w: 6.5, h: 7 },
      { face: 'l', kind: 'banner', t: 7.5, z: 11, w: 3.4, h: 5 },
      { face: 'l', kind: 'slit', t: 14.5, z: 8, h: 3 },
      { face: 'r', kind: 'slit', t: 5, z: 8, h: 3 },
      { face: 'r', kind: 'slit', t: 12, z: 8, h: 3 },
    ]);
    const keepWall = stone(k, seed + 3, [
      { face: 'l', kind: 'banner', t: 2.8, z: 39, w: 3.2, h: 9 },
      { face: 'l', kind: 'banner', t: 8.4, z: 39, w: 3.2, h: 9 },
      { face: 'l', kind: 'window', t: 5.6, z: 30, w: 2.6, h: 3.2 },
      { face: 'r', kind: 'window', t: 3, z: 38, w: 2.4, h: 3 },
      { face: 'r', kind: 'window', t: 8.2, z: 38, w: 2.4, h: 3 },
      { face: 'r', kind: 'window', t: 5.6, z: 29, w: 2.6, h: 3 },
    ], 0.03);
    const great = stone(k, seed + 5, [
      { face: 'c', kind: 'window', t: 11.5, z: Z + 8, w: 2.2, h: 2.8 },
      { face: 'c', kind: 'window', t: 15.5, z: Z + 8, w: 2.2, h: 2.8 },
      { face: 'c', kind: 'band', t: 0, z: TT - 1.2, h: 1.4 },
    ], 0.05);
    const turret = stone(k, seed + 1, [
      { face: 'c', kind: 'slit', t: 6.5, z: 13, h: 3 },
      { face: 'c', kind: 'slit', t: 9.5, z: 24, h: 3 },
    ], -0.05);
    const tex = slateTex(k, seed + 2);
    const gilt = (x, y, along, down, lit) => down < 0.12 ? dq(C.ochre, 0.8 + lit, x, y) : slate(x, y, along, down, k, seed + 4, lit);
    const parts = [
      box(k, { u0: -1.05, u1: 1.05, v0: -1.05, v1: 1.05, z1: B, wall: base, crenel: 3 }),
      box(k, { u0: -0.62, u1: 0.62, v0: -0.62, v1: 0.62, z1: Z, wall: keepWall, crenel: 3 }),
      cyl(k, { uc: -0.1, vc: -0.1, r: 0.36, z1: TT, wall: (x, y, t, z, lit, f) => great(x, y, t, z + Z, lit, f) }),
      cone(k, { uc: -0.1, vc: -0.1, r: 0.46, zb: TT, h: 24, tex: gilt }),
    ];
    // the front turret stays low, so it doesn't hide the keep's face
    for (const [uc, vc, top, ch] of [[1.05, -1.05, T, 14], [-1.05, 1.05, T, 14], [-1.05, -1.05, T, 14], [1.05, 1.05, B + 6, 9]]) {
      parts.push(cyl(k, { uc, vc, r: 0.34, z1: top, wall: turret, crenel: 0 }));
      parts.push(cone(k, { uc, vc, r: 0.43, zb: top, h: ch, tex }));
    }
    const flags = [
      flag(k, cx, cy, -0.1, -0.1, TT + 24, 9, C.cloth, true),
      flag(k, cx, cy, 1.05, -1.05, T + 14, 6),
      flag(k, cx, cy, -1.05, 1.05, T + 14, 6),
    ];
    return render(w, h, cx, cy, k, parts, flags);
  }

  return { hall0: village(4), hall1: kit.hall(5), hall2: keep(11), hall3: stronghold(19), hall4: castle(23) };
}

export const HALL_TIERS = 5;
