// Better-built versions of the town's buildings as the town grows (tier 1 from level 2 "city", tier 2 from
// level 3 "capital"); tier 0 is buildings.js's own art. Built from solids.js parts:
//   house:      tier 1 a townhouse, stone ground floor and a jettied timber storey under clay tiles or shingles;
//               tier 2 two jettied storeys, window boxes, a dormer, sometimes a shop sign.
//   market:     tier 1 a timber market hall on posts over the stalls; tier 2 a stone arcade, an upper floor, a hip
//               roof and a bell cupola.
//   storehouse: tier 1 a bigger barn on a stone footing with a loft hoist; tier 2 a buttressed stone warehouse.
//   church:     tier 1 a nave and a west tower with a spire; tier 2 taller, buttressed, a rose window, pinnacles.
import { noise2, rand, ramp } from 'pixelfx';
import { dq } from '../terrain/shader.js';
import { solids } from './solids.js';

const TILE = ramp(['#1b0d09', '#2a130e', '#3a1a12', '#4b2217', '#5c2b1d', '#6d3524', '#7e402b']); // fired clay roof tiles
const PLASTER = ramp(['#302c25', '#3d382f', '#4b453a', '#595244', '#675f4f', '#756c5a']); // limewash gone grey with soot

/** Upgraded building textures: { 'house0-1', 'house0-2', ..., 'market-1', 'market-2', 'storehouse-1', ... }. */
export function makeTiers(kit) {
  const { C, halfTimber, slate, shingles, planks } = kit;
  const S = solids(kit);
  const { render, box, cyl, cone, pyramid, gable, flag, stone, dressed } = S;

  // ------------------------------------------------------------ textures

  /** Clay tiles: curved rows, each tile lit on its crown. */
  const tiles = (k, seed) => (x, y, along, down, lit) => {
    const row = Math.floor(down * 8);
    const off = row % 2 ? 0.5 : 0;
    const ph = ((along * k) / 2.2 + off) % 1;
    let v = 0.62 - down * 0.25 + lit + Math.sin(ph * Math.PI) * 0.22 - 0.1 + noise2(row, Math.floor((along * k) / 2.2 + off), seed) * 0.15;
    if ((down * 8) % 1 > 0.78) v -= 0.3; // the shadow under each row
    if (down < 0.06) v -= 0.25; // ridge tiles
    return dq(TILE, v, x, y);
  };
  const slates = (k, seed) => (x, y, along, down, lit) => slate(x, y, along, down, k, seed, lit);
  const shingle = (k, seed) => (x, y, along, down, lit) => shingles(x, y, along, down, k, seed, lit);
  const roofOf = (kind, k, seed) => (kind === 'tile' ? tiles : kind === 'slate' ? slates : shingle)(k, seed);

  /** A timber-framed storey of height H over limewash: posts, rails, braces in alternate bays. */
  const frame = (k, seed, H) => (x, y, t, z, lit) => {
    const bay = 4.4;
    const b = Math.floor(t / bay), tb = t - b * bay;
    const post = tb < 0.9;
    const rail = z < 1 || z > H - 1 || Math.abs(z - H * 0.5) < 0.45;
    const brace = b % 2 === 0 && Math.abs(tb - (z / H) * bay) < 0.7 && z < H - 1;
    if (post || rail || brace) return dq(C.timber, 0.5 + lit * 0.45 + noise2(t, z, seed) * 0.12, x, y);
    return dq(PLASTER, 0.55 + lit * 0.45 + noise2(t / 3, z / 3, seed + 2) * 0.18 - (z < 1.8 ? 0.15 : 0), x, y);
  };
  /** Weathered boards (a barn), seams every 3 px. */
  const boards = (seed) => (x, y, t, z, lit) => {
    const seam = (t / 3) % 1 < 0.22;
    return dq(C.board, 0.5 + lit * 0.45 - (seam ? 0.28 : 0) + noise2(Math.floor(t / 3), z * 0.4, seed) * 0.25, x, y);
  };
  /** A gable end in limewash with a king post and a little lit window. */
  const gableEnd = (k, seed, H, w) => (x, y, t, z) => {
    if (Math.abs(t - w) < 0.6) return dq(C.timber, 0.4, x, y);
    if (Math.abs(t - w) < 1.6 && Math.abs(z - H - 3.2) < 1.2 && z < H + 5) return kit.windowGlow(x, y, (t - w) / 1.6, (z - H - 3.2) / 1.2);
    return dq(PLASTER, 0.4 + noise2(t / 3, z / 3, seed) * 0.15, x, y);
  };
  const timberTop = (x, y) => dq(C.timber, 0.3, x, y);

  /** A gold cross on a pole, on screen at (u, v, z). */
  const cross = (k, cx, cy, u, v, z, h = 6) => {
    const X = cx + (u - v) * k, Y = cy + ((u + v) * k) / 2 - z;
    return (x, y, px, py) => {
      if (Math.abs(px - X) < 0.55 && py <= Y && py > Y - h) return dq(C.ochre, 0.8, x, y);
      if (Math.abs(py - (Y - h + 2)) < 0.5 && Math.abs(px - X) < 2) return dq(C.ochre, 0.9, x, y);
      return 0;
    };
  };

  // ------------------------------------------------------------ houses

  function house(seed, tier) {
    const k = 7.2;
    const r = (i) => rand(seed, i * 7 + tier);
    const alongV = r(1) < 0.5; // the gable faces the lane (front left) or the side
    const roofKind = tier === 2 ? (r(2) < 0.5 ? 'slate' : 'tile') : r(2) < 0.7 ? 'tile' : 'shingle';
    const G = tier === 1 ? 7 : 8, SH = 7, storeys = tier;
    const R = 9 + Math.floor(r(3) * 3);
    const e0 = 0.78;
    const len = (e) => 2 * e * k;
    const roof = roofOf(roofKind, k, seed + 3);
    const doorT = len(e0) * (0.28 + r(4) * 0.12);
    const parts = [
      box(k, {
        u0: -e0, u1: e0, v0: -e0, v1: e0, z1: G,
        wall: stone(k, seed, [
          tier === 2 ? { face: 'l', kind: 'door', t: doorT, z: 0, w: 3.4, h: 4.6 } : { face: 'l', kind: 'plank', t: doorT, z: 0, w: 3, h: 5.4 },
          { face: 'l', kind: 'square', t: len(e0) * 0.75, z: 4, w: 2, h: 2.2 },
          { face: 'r', kind: 'square', t: len(e0) * 0.5, z: 4, w: 2, h: 2.2 },
          ...(tier === 2 && r(5) < 0.6 ? [{ face: 'l', kind: 'sign', t: len(e0) * 0.55, z: 6.4, w: 4, h: 2.4 }] : []),
        ], 0.05),
      }),
    ];
    let e = e0;
    for (let i = 0; i < storeys; i++) { // each storey jetties out over the one below
      e += 0.08;
      const z0 = G + i * SH;
      const L = len(e);
      const flowers = tier === 2 && r(6 + i) < 0.7;
      const win = (face, t) => ({ face, kind: 'square', t, z: SH * 0.52, w: 2, h: 2.4, shutters: C.board, box: flowers });
      parts.push(box(k, {
        u0: -e, u1: e, v0: -e, v1: e, z0, z1: z0 + SH,
        wall: dressed(k, seed + i, [win('l', L * 0.3), win('l', L * 0.72), win('r', L * 0.5)], frame(k, seed + i, SH)),
        top: timberTop,
      }));
    }
    const top = G + storeys * SH;
    const ov = e + 0.14; // eaves overhang
    const end = gableEnd(k, seed, top, e * k);
    parts.push(alongV
      ? gable(k, { axis: 'v', v0: -ov, v1: ov, uc: 0, ue: ov, H: top - 0.6, R, tex: roof, vEnd: e, wu: e, end })
      : gable(k, { u0: -ov, u1: ov, vc: 0, ve: ov, H: top - 0.6, R, tex: roof, uEnd: e, wv: e, end }));
    // a stone chimney through the back of the roof
    const cu = alongV ? -0.35 : -0.45, cv = alongV ? -0.45 : -0.35;
    parts.push(box(k, { u0: cu - 0.14, u1: cu + 0.14, v0: cv - 0.14, v1: cv + 0.14, z0: top, z1: top + R + 3, wall: stone(k, seed + 9), top: () => C.timber[0] }));
    if (tier === 2) { // a dormer on the near slope, its window lit
      const D = 5;
      const dwall = dressed(k, seed + 4, [{ kind: 'square', t: 0.32 * k, z: 2.6, w: 1.8, h: 2 }], frame(k, seed + 4, D));
      if (alongV) {
        parts.push(box(k, { u0: 0.15, u1: 0.62, v0: -0.2, v1: 0.2, z0: top + 1, z1: top + D, wall: dwall }));
        parts.push(gable(k, { u0: 0.1, u1: 0.7, vc: 0, ve: 0.3, H: top + D - 0.4, R: 2.6, tex: roof, uEnd: 0.62, wv: 0.2, end: gableEnd(k, seed, top + D, 0.2 * k) }));
      } else {
        parts.push(box(k, { u0: -0.2, u1: 0.2, v0: 0.15, v1: 0.62, z0: top + 1, z1: top + D, wall: dwall }));
        parts.push(gable(k, { axis: 'v', v0: 0.1, v1: 0.7, uc: 0, ue: 0.3, H: top + D - 0.4, R: 2.6, tex: roof, vEnd: 0.62, wu: 0.2, end: gableEnd(k, seed, top + D, 0.2 * k) }));
      }
    }
    const H = top + R + 4;
    return render(50, H + 16, 22, H + 4, k, parts);
  }

  // ------------------------------------------------------------ market

  function marketHall(seed) { // tier 1: a timber hall on posts over the stalls
    const k = 7.5, G = 6, U = 6.5, R = 9;
    const post = (u, v) => box(k, { u0: u - 0.07, u1: u + 0.07, v0: v - 0.07, v1: v + 0.07, z1: G, wall: (x, y, t, z, lit) => dq(C.timber, 0.45 + lit * 0.5, x, y) });
    const goods = (x, y, u, v) => {
      const lump = noise2(u * 6, v * 6, seed + 3);
      return lump > 0.1 ? dq(rand(Math.floor(u * 5), Math.floor(v * 5), seed) < 0.5 ? C.crop : C.cloth, 0.45 + lump, x, y) : planks(x, y, u * 2, v, seed, 0.3);
    };
    const parts = [
      // the dark back of the hall seen between the posts
      box(k, { u0: -0.9, u1: 0.9, v0: -0.9, v1: -0.8, z1: G, wall: (x, y, t, z) => planks(x, y, t / 3, z, seed, -0.55) }),
      box(k, { u0: -0.9, u1: -0.8, v0: -0.9, v1: 0.9, z1: G, wall: (x, y, t, z) => planks(x, y, t / 3, z, seed, -0.65) }),
      // stalls with goods, and barrels
      box(k, { u0: -0.55, u1: 0.45, v0: 0.05, v1: 0.45, z1: 2.6, wall: (x, y, t, z, lit) => planks(x, y, t / 3, z, seed + 1, lit * 0.5), top: goods }),
      box(k, { u0: 0.05, u1: 0.45, v0: -0.6, v1: -0.1, z1: 2.6, wall: (x, y, t, z, lit) => planks(x, y, t / 3, z, seed + 2, lit * 0.5), top: goods }),
      cyl(k, { uc: 0.62, vc: 0.62, r: 0.13, z1: 2.8, wall: (x, y, t, z, lit) => (Math.abs(z - 0.8) < 0.4 || Math.abs(z - 2.2) < 0.4 ? C.iron[1] : dq(C.timber, 0.55 + lit, x, y)) }),
      ...[[0.88, 0.88], [0.88, 0], [0.88, -0.88], [0, 0.88], [-0.88, 0.88]].map(([u, v]) => post(u, v)),
      box(k, {
        u0: -0.95, u1: 0.95, v0: -0.95, v1: 0.95, z0: G, z1: G + U, top: timberTop,
        wall: dressed(k, seed, [
          { face: 'l', kind: 'square', t: 4, z: 3.4, w: 2, h: 2.2, shutters: C.board },
          { face: 'l', kind: 'square', t: 10, z: 3.4, w: 2, h: 2.2, shutters: C.board },
          { face: 'r', kind: 'square', t: 7, z: 3.4, w: 2, h: 2.2, shutters: C.board },
        ], frame(k, seed, U)),
      }),
      gable(k, { u0: -1.08, u1: 1.08, vc: 0, ve: 1.1, H: G + U - 0.6, R, tex: tiles(k, seed), uEnd: 0.95, wv: 0.95, end: gableEnd(k, seed, G + U, 0.95 * k) }),
    ];
    // the open hall floor in shadow
    const top = G + U + R;
    return render(52, top + 20, 25, top + 6, k, parts);
  }

  function marketArcade(seed) { // tier 2: a stone arcade, an upper floor, a hip roof and a bell cupola
    const k = 7.8, G = 8, U = 7, R = 9;
    const arches = (L) => [L * 0.2, L * 0.5, L * 0.8];
    const L = 1.8 * k;
    const ground = stone(k, seed, [
      ...arches(L).map((t) => ({ face: 'l', kind: 'arch', t, z: 0, w: 3.2, h: 4.6 })),
      ...arches(L).map((t) => ({ face: 'r', kind: 'arch', t, z: 0, w: 3.2, h: 4.6 })),
    ], 0.05);
    const parts = [
      box(k, { u0: -0.9, u1: 0.9, v0: -0.9, v1: 0.9, z1: G, wall: ground }),
      box(k, {
        u0: -0.9, u1: 0.9, v0: -0.9, v1: 0.9, z0: G, z1: G + U, top: timberTop,
        wall: dressed(k, seed, [
          { kind: 'beam', z: 0.5, h: 1 },
          ...arches(L).map((t) => ({ kind: 'square', t, z: 3.6, w: 1.8, h: 2.6, shutters: C.cloth })),
        ], (x, y, t, z, lit) => dq(PLASTER, 0.55 + lit * 0.45 + noise2(t / 3, z / 3, seed) * 0.15, x, y)),
      }),
      pyramid(k, { u0: -1.04, u1: 1.04, v0: -1.04, v1: 1.04, zb: G + U - 0.5, h: R, tex: tiles(k, seed + 1) }),
      box(k, {
        u0: -0.2, u1: 0.2, v0: -0.2, v1: 0.2, z0: G + U + R - 3, z1: G + U + R + 3,
        wall: (x, y, t, z, lit) => (z > 2 && z < 5 && t > 0.8 && t < 2.4 ? (z < 3 ? dq(C.ochre, 0.7, x, y) : C.timber[0]) : planks(x, y, t / 2, z, seed + 2, lit)),
      }),
      cone(k, { uc: 0, vc: 0, r: 0.3, zb: G + U + R + 3, h: 6, tex: slates(k, seed + 3) }),
    ];
    const top = G + U + R + 9;
    return render(54, top + 22, 26, top + 8, k, parts, [flag(k, 26, top + 8, 0, 0, top, 6)]);
  }

  // ------------------------------------------------------------ storehouse

  function barn(seed) { // tier 1: a big barn on a stone footing, shingled, a hoist at the loft door
    const k = 7.6, F = 3, W = 10, R = 8;
    const wall = dressed(k, seed, [
      { face: 'l', kind: 'plank', t: 7.5, z: -F, w: 6, h: 8 }, // z is from the box floor: the doors reach the ground
      { face: 'r', kind: 'plank', t: 5.7, z: W - 4.2 - F + 3, w: 2.6, h: 3.4 },
    ], boards(seed));
    const parts = [
      box(k, { u0: -1, u1: 1, v0: -0.75, v1: 0.75, z1: F, wall: stone(k, seed + 1) }),
      box(k, { u0: -1, u1: 1, v0: -0.75, v1: 0.75, z0: F, z1: F + W, wall, top: timberTop }),
      gable(k, { u0: -1.12, u1: 1.12, vc: 0, ve: 0.92, H: F + W - 0.6, R, tex: shingle(k, seed + 2), uEnd: 1, wv: 0.75, end: (x, y, t, z) => boards(seed + 3)(x, y, t, z, -0.3) }),
      box(k, { u0: 1, u1: 1.42, v0: -0.06, v1: 0.06, z0: F + W + 1.4, z1: F + W + 2.4, wall: (x, y, t, z, lit) => dq(C.timber, 0.4 + lit, x, y) }), // hoist beam
      box(k, { u0: 1.08, u1: 1.42, v0: 0.32, v1: 0.72, z1: 3.2, wall: boards(seed + 4) }), // crates
      box(k, { u0: 1.12, u1: 1.36, v0: 0.4, v1: 0.64, z0: 3.2, z1: 5.4, wall: boards(seed + 5) }),
    ];
    const cx = 22, top = F + W + R;
    const cy = top + 6;
    // the rope from the beam's end and a sack on it
    const X = cx + (1.36 - 0) * k, Y = cy + ((1.36 + 0) * k) / 2;
    const rope = (x, y, px, py) => {
      if (Math.abs(px - X) < 0.5 && py > Y - (F + W + 1.4) && py < Y - 8) return C.ochre[1];
      const dx = px - X, dy = py - (Y - 7);
      if (dx * dx / 2.6 + dy * dy / 2.2 < 1) return dq(C.ochre, 0.55 - dy * 0.1, x, y);
      return 0;
    };
    return render(56, top + 20, cx, cy, k, parts, [rope]);
  }

  function warehouse(seed) { // tier 2: a buttressed stone warehouse, two floors, a slate roof and a loft hoist
    const k = 7.8, W = 16, R = 9;
    const wall = stone(k, seed, [
      { face: 'l', kind: 'door', t: 8, z: 0, w: 5.4, h: 5.5 },
      { face: 'l', kind: 'slit', t: 3, z: 11, h: 3 },
      { face: 'l', kind: 'slit', t: 13, z: 11, h: 3 },
      { face: 'l', kind: 'beam', z: 8, h: 0.9 },
      { face: 'r', kind: 'plank', t: 5.7, z: W - 5.5, w: 2.8, h: 4 },
      { face: 'r', kind: 'slit', t: 5.7, z: 5, h: 3 },
    ], 0.02);
    const parts = [box(k, { u0: -1, u1: 1, v0: -0.75, v1: 0.75, z1: W, wall })];
    for (const u of [-0.45, 0.45]) // buttresses on the long wall
      parts.push(box(k, { u0: u - 0.09, u1: u + 0.09, v0: 0.75, v1: 0.95, z1: W - 5, wall: stone(k, seed + 2, [], -0.05), top: (x, y) => dq(C.stone, 0.5, x, y) }));
    parts.push(
      gable(k, { u0: -1.1, u1: 1.1, vc: 0, ve: 0.9, H: W - 0.6, R, tex: slates(k, seed + 3), uEnd: 1, wv: 0.75, end: (x, y, t, z) => kit.ashlar(x, y, t / k - 1, z, k, seed, -0.35) }),
      box(k, { u0: 1, u1: 1.4, v0: -0.06, v1: 0.06, z0: W + 2, z1: W + 3, wall: (x, y, t, z, lit) => dq(C.timber, 0.4 + lit, x, y) }),
    );
    const cx = 22, top = W + R, cy = top + 6;
    const X = cx + 1.34 * k, Y = cy + (1.34 * k) / 2;
    const rope = (x, y, px, py) => {
      if (Math.abs(px - X) < 0.5 && py > Y - (W + 2) && py < Y - 9) return C.ochre[1];
      const dx = px - X, dy = py - (Y - 8);
      if (dx * dx / 2.6 + dy * dy / 2.2 < 1) return dq(C.ochre, 0.55 - dy * 0.1, x, y);
      return 0;
    };
    return render(56, top + 20, cx, cy, k, parts, [rope]);
  }

  // ------------------------------------------------------------ church

  function church(seed, tier) {
    const big = tier === 2;
    const k = big ? 8.4 : 8;
    const N = big ? 15 : 12, R = big ? 10 : 9, TH = big ? 36 : 30, SP = big ? 22 : 16;
    const lancets = (face, ts, z) => ts.map((t) => ({ face, kind: 'window', t, z, w: 1.6, h: big ? 5 : 4 }));
    const nave = stone(k, seed, [...lancets('l', [3.5, 7.5, 11.5], N * 0.55), ...lancets('r', [4.5], N * 0.55)]);
    const tw = stone(k, seed + 1, [
      { face: 'r', kind: 'door', t: 4.5, z: 0, w: 3.6, h: 5 },
      big ? { face: 'r', kind: 'rose', t: 4.5, z: 13, w: 3.4 } : { face: 'r', kind: 'window', t: 4.5, z: 12, w: 1.8, h: 4 },
      { face: 'r', kind: 'slit', t: 3, z: TH - 5, h: 3.4 },
      { face: 'r', kind: 'slit', t: 6, z: TH - 5, h: 3.4 },
      { face: 'l', kind: 'slit', t: 4.5, z: TH - 5, h: 3.4 },
      { face: 'l', kind: 'window', t: 4.5, z: 15, w: 1.6, h: 3.4 },
    ]);
    const parts = [
      box(k, { u0: -1, u1: 0.5, v0: -0.55, v1: 0.55, z1: N, wall: nave }),
      gable(k, { u0: -1.1, u1: 0.5, vc: 0, ve: 0.7, H: N - 0.6, R, tex: slates(k, seed + 2) }),
      box(k, { u0: 0.42, u1: 1, v0: -0.29, v1: 0.29, z1: TH, wall: tw, crenel: big ? 2 : 0 }),
      pyramid(k, big ? { u0: 0.5, u1: 0.92, v0: -0.21, v1: 0.21, zb: TH, h: SP, tex: slates(k, seed + 3) } : { u0: 0.38, u1: 1.04, v0: -0.33, v1: 0.33, zb: TH, h: SP, tex: slates(k, seed + 3) }),
    ];
    if (big) {
      for (const u of [-0.6, -0.15]) // buttresses along the nave
        parts.push(box(k, { u0: u - 0.08, u1: u + 0.08, v0: 0.55, v1: 0.75, z1: N - 4, wall: stone(k, seed + 4, [], -0.05) }));
      for (const [u, v] of [[0.46, 0.25], [0.96, 0.25], [0.96, -0.25]]) // pinnacles at the tower's corners
        parts.push(cone(k, { uc: u, vc: v, r: 0.08, zb: TH + 2, h: 5, tex: slates(k, seed + 5) }));
    }
    const cx = 28, top = TH + SP, cy = top + 10;
    return render(60, top + 26, cx, cy, k, parts, [cross(k, cx, cy, big ? 0.71 : 0.71, 0, top, 6)]);
  }

  // ------------------------------------------------------------ barracks (one tile each, inside the camp wall)

  function hut(seed, alongV) { // tier 1: a timber barrack hut on a stone footing, shingled, a shuttered window
    const k = 7, F = 2, W = 7, R = 7, e = 0.62, L = 0.82;
    const wall = dressed(k, seed, [
      { face: 'l', kind: 'plank', t: alongV ? 4.2 : 6.5, z: -F, w: 2.8, h: 6 },
      { face: alongV ? 'r' : 'l', kind: 'square', t: alongV ? 6 : 2.6, z: 3.2, w: 1.8, h: 2, shutters: C.board },
      { face: 'r', kind: 'square', t: 2.8, z: 3.2, w: 1.8, h: 2, shutters: C.board },
    ], boards(seed));
    const [u0, u1, v0, v1] = alongV ? [-e, e, -L, L] : [-L, L, -e, e];
    const parts = [
      box(k, { u0, u1, v0, v1, z1: F, wall: stone(k, seed + 1) }),
      box(k, { u0, u1, v0, v1, z0: F, z1: F + W, wall, top: timberTop }),
      alongV
        ? gable(k, { axis: 'v', v0: v0 - 0.1, v1: v1 + 0.1, uc: 0, ue: e + 0.14, H: F + W - 0.5, R, tex: shingle(k, seed + 2), vEnd: v1, wu: e, end: (x, y, t, z) => boards(seed + 3)(x, y, t, z, -0.3) })
        : gable(k, { u0: u0 - 0.1, u1: u1 + 0.1, vc: 0, ve: e + 0.14, H: F + W - 0.5, R, tex: shingle(k, seed + 2), uEnd: u1, wv: e, end: (x, y, t, z) => boards(seed + 3)(x, y, t, z, -0.3) }),
      cyl(k, { uc: alongV ? 0.8 : 0.35, vc: alongV ? 0.35 : 0.8, r: 0.12, z1: 2.6, wall: (x, y, t, z, lit) => (Math.abs(z - 0.7) < 0.35 || Math.abs(z - 2) < 0.35 ? C.iron[1] : dq(C.timber, 0.55 + lit, x, y)) }), // a water butt
    ];
    const top = F + W + R;
    return render(40, top + 16, 19, top + 5, k, parts);
  }

  function keep(seed, alongV) { // tier 2: a two-storey stone barrack, slit windows, a slate roof, a lit door
    const k = 7, W = 13, R = 7, e = 0.64, L = 0.84;
    const wall = stone(k, seed, [
      { face: 'l', kind: 'door', t: alongV ? 4.4 : 7, z: 0, w: 3, h: 4.8 },
      { face: 'l', kind: 'slit', t: alongV ? 2 : 3, z: 8, h: 2.6 },
      { face: 'l', kind: 'slit', t: alongV ? 7 : 10.5, z: 8, h: 2.6 },
      { face: 'r', kind: 'slit', t: alongV ? 6 : 4.4, z: 8, h: 2.6 },
      { face: 'r', kind: 'window', t: alongV ? 6 : 4.4, z: 2.6, w: 1.8, h: 2.6 },
      { face: 'l', kind: 'beam', z: 6.2, h: 0.7 },
      { face: 'r', kind: 'beam', z: 6.2, h: 0.7 },
    ], 0.02);
    const [u0, u1, v0, v1] = alongV ? [-e, e, -L, L] : [-L, L, -e, e];
    const end = (x, y, t, z) => kit.ashlar(x, y, t / k - 1, z, k, seed, -0.35);
    const parts = [
      box(k, { u0, u1, v0, v1, z1: W, wall }),
      alongV
        ? gable(k, { axis: 'v', v0: v0 - 0.08, v1: v1 + 0.08, uc: 0, ue: e + 0.12, H: W - 0.5, R, tex: slates(k, seed + 2), vEnd: v1, wu: e, end })
        : gable(k, { u0: u0 - 0.08, u1: u1 + 0.08, vc: 0, ve: e + 0.12, H: W - 0.5, R, tex: slates(k, seed + 2), uEnd: u1, wv: e, end }),
    ];
    const top = W + R;
    return render(40, top + 16, 19, top + 5, k, parts);
  }

  /** The drill yard of a fort: a straw-man pell and an archery butt beside the flag. */
  function drill(seed) {
    const k = 7;
    const post = (u, v, h) => box(k, { u0: u - 0.06, u1: u + 0.06, v0: v - 0.06, v1: v + 0.06, z1: h, wall: (x, y, t, z, lit) => dq(C.timber, 0.45 + lit * 0.5, x, y) });
    const straw = (x, y, t, z, lit) => dq(C.thatch, 0.55 + lit * 0.4 + noise2(t, z * 2, seed) * 0.2, x, y);
    const parts = [
      post(0.35, -0.3, 6), box(k, { u0: 0.22, u1: 0.48, v0: -0.4, v1: -0.2, z0: 3, z1: 6.5, wall: straw }), // a pell
      box(k, { u0: 0.12, u1: 0.58, v0: -0.33, v1: -0.27, z0: 5, z1: 5.6, wall: straw }),
      cyl(k, { uc: -0.3, vc: 0.45, r: 0.3, z0: 0, z1: 0.5, wall: (x, y, t, z) => dq(C.board, 0.4, x, y) }),
      box(k, { u0: -0.5, u1: -0.1, v0: 0.35, v1: 0.5, z1: 5, wall: (x, y, t, z, lit) => { // an archery butt
        const d = Math.hypot(t - 1.4, z - 3);
        return d < 0.7 ? dq(C.cloth, 0.8, x, y) : d < 1.4 ? dq(C.daub, 0.8, x, y) : d < 2 ? dq(C.cloth, 0.55, x, y) : straw(x, y, t, z, lit);
      } }),
    ];
    return render(40, 36, 19, 26, k, parts, [flag(k, 19, 26, -0.4, -0.4, 0, 19, C.cloth, true)]);
  }

  const out = {};
  for (let v = 0; v < 3; v++) for (const t of [1, 2]) out[`house${v}-${t}`] = house([3, 17, 41][v] + t * 101, t);
  out['market-1'] = marketHall(9);
  out['market-2'] = marketArcade(9);
  out['storehouse-1'] = barn(29);
  out['storehouse-2'] = warehouse(29);
  out['church-1'] = church(31, 1);
  out['church-2'] = church(31, 2);
  for (const v of [0, 1]) {
    out[`hut${v}`] = hut(53 + v * 5, !!v);
    out[`keep${v}`] = keep(59 + v * 5, !!v);
  }
  out.drill = drill(71);
  return out;
}

/** The art tier of a building in a town of this level: 0 village and town, 1 city, 2 capital and kingdom. */
export const tierOf = (level) => (level >= 3 ? 2 : level >= 2 ? 1 : 0);
/** Building types that have tiered art. */
export const TIERED = new Set(['house', 'market', 'storehouse', 'church']);
