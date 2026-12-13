// The town hall at each town level, from a timber longhouse to a spired castle: each tier stands taller.
// Painted like buildings.js (per-pixel iso shading), but built from solid parts traced along the view ray:
// boxes with battlements, round turrets, cone, pyramid and gable roofs. For a screen pixel the points it can show
// lie on the line u - v = a, z = s k / 2 - c (s = u + v); a part returns the s where the line meets it, and the
// largest s (nearest the viewer) wins, so parts can overlap in any order.
import { dq } from '../terrain/shader.js';
import { solids } from './solids.js';

/**
 * Hall textures by level: { hall0 .. hall4 }. kit carries buildings.js's palette and painters
 * ({ C, paint, ashlar, slate, thatch, halfTimber, planks, windowGlow, SHADOW, hall }).
 */
export function makeHalls(kit) {
  const { C, thatch, halfTimber, planks, windowGlow, slate } = kit;
  const { render, box, cyl, cone, pyramid, gable, flag, stone, slateTex } = solids(kit);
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
