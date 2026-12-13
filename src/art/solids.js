// Solid parts for iso buildings, traced along the view ray (used by castle.js and tiers.js): boxes with
// battlements, round turrets, cone, pyramid and gable roofs, flags, and wall painters with openings.
// For a screen pixel the points it can show lie on the line u - v = a, z = s k / 2 - c (s = u + v); a part
// returns the s where the line meets it, and the largest s (nearest the viewer) wins, so parts overlap freely.
// Footprint coords (u, v) as in buildings.js: the near walls are v = max (lit, screen left) and u = max (shaded).
import { noise2, rand } from 'pixelfx';
import { dq } from '../terrain/shader.js';

/** Battlement test: alternate 3 px merlons and crenels along a wall. */
const merlon = (t) => Math.floor(t / 3 + 1000) % 2 === 0;

/**
 * Hall textures by level: { hall0 .. hall4 }. kit carries buildings.js's palette and painters
 * ({ C, paint, ashlar, slate, thatch, halfTimber, planks, windowGlow, SHADOW, hall }).
 */
/** The part kit, over buildings.js's palette and painters ({ C, paint, ashlar, slate, planks, windowGlow, SHADOW }). */
export function solids(kit) {
  const { C, paint, ashlar, slate, planks, windowGlow, SHADOW } = kit;

  /** A scene of parts painted into w x h with the tile centre at (cx, cy) and k px per half-unit. */
  function render(w, h, cx, cy, k, parts, flags = []) {
    return paint(Math.ceil(w), Math.ceil(h), cx, cy, (x, y, px, py) => {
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
    if (o.axis === 'v') return gableV(k, o);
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

  /**
   * The same roof turned: the ridge along v at u = uc, eaves ue out, over v0..v1; the end at v = vEnd (the lit
   * near face) is closed by a gable wall of half-width wu. tex(x, y, v, down, lit); end(x, y, t, z).
   */
  function gableV(k, o) {
    const { v0, v1, uc, ue, H, R, tex, vEnd, wu, end } = o;
    return {
      hit(a, c, x, y) {
        let best = null;
        for (const [g, lit] of [[-R / ue, -0.3], [R / ue, 0.05]]) {
          const s = slope(H + R, g, uc, a, c, k, true);
          const u = (s + a) / 2, v = (s - a) / 2;
          const d = Math.abs(u - uc) / ue;
          if (v < v0 || v > v1 || d > 1 || Math.sign(u - uc) !== -Math.sign(g)) continue;
          if (!best || s > best[0]) best = [s, tex(x, y, v, d, lit)];
        }
        if (end) {
          const [s, u, z] = atV(vEnd, a, c, k);
          if (Math.abs(u - uc) <= wu && z >= H - 0.5 && z <= H + R * (1 - Math.abs(u - uc) / ue) && (!best || s > best[0]))
            best = [s, end(x, y, (u - uc + wu) * k, z)];
        }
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

  /**
   * A wall painter with openings over a plain wall base(x, y, t, z, lit, face): items [{ t, z, w, h, kind, face }],
   * kind door (arched), window (arched, lit), square (a lit casement with shutters), plank (a square-headed door),
   * slit, banner, band (gilt), beam (a timber band of height h), sign (a hanging board on a bracket).
   */
  const dressed = (k, seed, items, base) => (x, y, t, z, lit, face) => {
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
      } else if (it.kind === 'square') {
        const hw = it.w / 2, hh = it.h / 2;
        if (Math.abs(dt) < hw && Math.abs(dz) < hh) return windowGlow(x, y, dt / hw, dz / hh);
        if (Math.abs(dt) < hw + 0.8 && Math.abs(dz) < hh + 0.8) return C.timber[1]; // the frame
        if (it.shutters && Math.abs(dz) < hh + 0.4 && Math.abs(dt) < hw + 2.2) return dq(it.shutters, 0.5 + lit * 0.4 - ((t * 2) % 1 < 0.3 ? 0.2 : 0), x, y);
        if (it.box && dz < -hh - 0.8 && dz > -hh - 2.4 && Math.abs(dt) < hw + 1) // a window box with flowers
          return dz > -hh - 1.4 && rand(Math.floor(t * 2), 3, seed) < 0.6 ? dq(C.cloth, 0.8 + lit * 0.4, x, y) : dq(C.timber, 0.5 + lit * 0.4, x, y);
      } else if (it.kind === 'plank') {
        if (Math.abs(dt) < it.w / 2 && z < it.h) {
          if (Math.abs(dt) > it.w / 2 - 0.7 || z > it.h - 0.7) return C.timber[0];
          if (Math.abs(z - it.h * 0.5) < 0.45) return C.iron[2];
          return planks(x, y, dt / 2.5, z, seed + 5, lit * 0.6);
        }
      } else if (it.kind === 'beam' && Math.abs(dz) < it.h / 2) {
        return dq(C.timber, 0.45 + lit * 0.4 + noise2(t * 0.7, z, seed) * 0.12, x, y);
      } else if (it.kind === 'arch') { // an open arcade arch: goods low in the shade, a lantern under the crown
        const top = it.h + Math.sqrt(Math.max(0, 1 - (dt / (it.w / 2)) ** 2)) * (it.w / 2) * 0.8;
        if (Math.abs(dt) < it.w / 2 && z < top) {
          if (Math.abs(dt) < 0.6 && z > top - 2.2 && z < top - 0.8) return windowGlow(x, y, 0, (z - top + 1.5) / 0.7);
          if (z < 2.2) return dq(rand(Math.floor(t), 1, seed) < 0.5 ? C.crop : C.cloth, 0.35 + rand(Math.floor(t * 2), Math.floor(z), seed) * 0.3, x, y);
          return dq(C.timber, 0.15, x, y);
        }
        if (Math.abs(dt) < it.w / 2 + 1 && z < top + 1) return dq(C.stone, 0.72 + lit * 0.3, x, y);
      } else if (it.kind === 'rose') { // a round window with stone tracery
        const r = Math.hypot(dt, dz), R = it.w / 2;
        if (r < R) {
          const ang = Math.atan2(dz, dt);
          if (r < 0.7 || Math.abs(Math.sin(ang * 4)) * r < 0.45) return dq(C.stone, 0.5 + lit * 0.3, x, y);
          return windowGlow(x, y, dt / R, dz / R);
        }
        if (r < R + 0.9) return dq(C.stone, 0.72 + lit * 0.3, x, y);
      } else if (it.kind === 'sign') { // a board hanging from an iron bracket
        if (Math.abs(dz - it.h / 2 - 0.6) < 0.45 && dt > -0.5 && dt < it.w) return C.iron[2];
        if (dt > 0.6 && dt < it.w - 0.4 && dz < it.h / 2 && dz > -it.h / 2) return Math.abs(dz) < 0.6 && Math.abs(dt - it.w / 2) < 1 ? dq(C.ochre, 0.85, x, y) : dq(C.board ?? C.timber, 0.6 + lit * 0.3, x, y);
      }
    }
    return base(x, y, t, z, lit, face);
  };
  /** A stone wall with openings (dressed ashlar on a plinth). */
  const stone = (k, seed, items = [], tone = 0) => dressed(k, seed, items, (x, y, t, z, lit, face) => {
    if (z < 2.5 && face !== 'b') return dq(C.stone, 0.32 + lit * 0.3 + noise2(t * 0.5, z, seed) * 0.2, x, y); // plinth
    return ashlar(x, y, t / k - 1, z, k, seed, lit + tone);
  });
  const slateTex = (k, seed) => (x, y, along, down, lit) => slate(x, y, along, down, k, seed, lit);

  return { render, box, cyl, cone, pyramid, gable, flag, stone, dressed, slateTex, atU, atV, atZ, slope };
}
