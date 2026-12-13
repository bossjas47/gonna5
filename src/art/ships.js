// Ships painted in code with pixelfx: one parametric hull seen from the side with the deck tipped towards the camera
// (the map's iso view), lit from the top left in hard ramp steps like the buildings. Per kind: hull length and
// freeboard, a raised stern castle, masts with square or lateen sails, gun ports with cannon muzzles (warship), a
// net on a boom (fishing boat), crates and barrels on deck (merchant). Sheets face screen-right (flip for left);
// two columns let the flag and the sails stir and the bow wave change. The origin is the waterline at mid-hull.
import { createFrame, painterFor, composite, ramp, noise2 } from 'pixelfx';
import { dq } from '../terrain/shader.js';

export const SHIP_KINDS_ART = ['boat', 'fishing', 'merchant', 'warship'];
export const SHIP_COLS = 2;
export const shipKey = (kind) => `ship-${kind}`;

const C = {
  hull: ramp(['#0e0906', '#1a110b', '#271a10', '#352416', '#43301d', '#523c25']),
  deck: ramp(['#251a10', '#33251a', '#433222', '#54402c', '#654e36']),
  sail: ramp(['#2a271f', '#3f3a2e', '#575040', '#706853', '#8a8068', '#a39880']),
  red: ramp(['#2a0f0f', '#43191a', '#5d2322', '#772e2a']),
  iron: ramp(['#0b0c0e', '#17191c', '#25282c', '#33373c']),
  rope: ramp(['#2e2512', '#4a3c1e', '#605027']),
  glow: ramp(['#4e3112', '#9a6424', '#bf8432']),
  foam: ramp(['#3d5560', '#5f7a84', '#8aa1a6']),
};
const SHADOW = (90 << 24) >>> 0;

// L: hull length; D: freeboard at mid-hull; deck: how much deck shows (px at mid-hull); bow/stern: sheer rise;
// castle: [height, length share] of a raised stern; masts: [u along the hull (-1 stern .. 1 bow), height, sail];
// sail: { type: 'square' | 'lateen', w, h, stripe }
const KINDS = {
  boat: {
    w: 26, h: 24, L: 15, D: 2.6, deck: 2.2, bow: 2.2, stern: 1.2, castle: null,
    masts: [[0.1, 13, { type: 'lateen', w: 9, h: 10 }]],
  },
  fishing: {
    w: 34, h: 30, L: 21, D: 3.4, deck: 2.6, bow: 3, stern: 1.6, castle: null, net: true,
    masts: [[0.2, 18, { type: 'square', w: 10, h: 10 }]],
  },
  merchant: {
    w: 44, h: 38, L: 30, D: 4.6, deck: 3.2, bow: 3.4, stern: 2, castle: [4, 0.32], cargo: true,
    masts: [[0.38, 23, { type: 'square', w: 12, h: 12 }], [-0.25, 20, { type: 'square', w: 11, h: 10 }]],
  },
  warship: {
    w: 52, h: 46, L: 37, D: 6.4, deck: 3.6, bow: 4, stern: 2.4, castle: [5, 0.34], ports: 5, flag: true,
    masts: [[0.45, 25, { type: 'square', w: 13, h: 12, stripe: true }], [-0.05, 30, { type: 'square', w: 15, h: 14, stripe: true }], [-0.55, 21, { type: 'lateen', w: 9, h: 11 }]],
  },
};

function outline(rgba, w, h) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] > 200;
  const edge = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (solid(x, y) && (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1))) edge.push((y * w + x) * 4);
  for (const i of edge) {
    rgba[i] = (rgba[i] * 0.5) | 0;
    rgba[i + 1] = (rgba[i + 1] * 0.5) | 0;
    rgba[i + 2] = (rgba[i + 2] * 0.5) | 0;
  }
}

/** Sprite origin inside a frame: the waterline under mid-hull. */
export const shipOrigin = (kind) => [Math.floor(KINDS[kind].w / 2), KINDS[kind].h - 5];
export const shipSize = (kind) => [KINDS[kind].w, KINDS[kind].h];

function shipFrame(kind, col) {
  const K = KINDS[kind];
  const { w, h } = K;
  const [ox, oy] = shipOrigin(kind);
  const half = K.L / 2;
  const phase = col * Math.PI;
  // height of the gunwale at u (-1 stern .. 1 bow)
  const sheer = (u) => K.D + K.bow * Math.max(0, u - 0.45) ** 2 * 3.3 + K.stern * Math.max(0, -u - 0.5) ** 2 * 4;
  const castleH = (u) => (K.castle && u < -1 + K.castle[1] * 2 ? K.castle[0] : 0);
  // how far the hull reaches at height z: the bow rakes forward, the stern is a near-vertical transom
  const bowAt = (z) => 0.8 + 0.2 * Math.min(1, Math.max(0, z / (K.D + K.bow)));
  const deckTop = K.masts.map(([mu]) => sheer(mu));
  const frame = createFrame(w, h);
  const p = painterFor(frame);
  p.place(0, 0);
  p.shade(0, 0, w - 1e-6, h - 1e-6, (fx, fy) => {
    const x = Math.floor(fx), y = Math.floor(fy);
    const lx = x + 0.5 - ox, z = oy - (y + 0.5); // z: up from the waterline
    const u = lx / half;

    // flag: a pennant from the main masthead, stirring between columns
    if (K.flag) {
      const [mu, mh] = K.masts[1];
      const fx0 = mu * half, fz = mh + 1;
      const t = lx - fx0;
      const wave = Math.sin(t * 0.7 + phase) * 0.7;
      if (t > 0.5 && t < 9 && Math.abs(z - fz + wave + t * 0.08) < 1.6 - t * 0.12) return dq(C.red, 0.75 - t * 0.04, x, y);
    }
    // sails and masts
    for (let i = 0; i < K.masts.length; i++) {
      const [mu, mh, sl] = K.masts[i];
      const mx = mu * half;
      const base = deckTop[i];
      if (sl.type === 'square') {
        const top = mh - 1.5, bot = top - sl.h;
        if (z <= top && z >= bot) {
          const s = (top - z) / sl.h; // 0 at the yard, 1 at the foot
          const belly = Math.sin(s * Math.PI) * (1.6 + 0.4 * Math.cos(phase)); // the wind fills it toward the bow
          const l = mx - sl.w / 2 + belly * 0.5, r = mx + sl.w / 2 + belly;
          if (lx >= l && lx <= r) {
            const a = (lx - l) / (r - l);
            const seam = Math.abs(((a * 4) % 1) - 0.5) > 0.44;
            let v = 0.7 - s * 0.35 + (a < 0.3 ? 0.1 : 0) - (seam ? 0.12 : 0) + noise2(Math.floor(a * 8), Math.floor(s * 6), 3) * 0.06;
            if (s > 0.92 || z > top - 0.7) v -= 0.25;
            if (sl.stripe && Math.abs(a - 0.5) < 0.13) return dq(C.red, v + 0.1, x, y);
            return dq(C.sail, v, x, y);
          }
        }
        if (Math.abs(z - top - 0.3) < 0.6 && Math.abs(lx - mx) < sl.w / 2 + 1.5) return C.hull[2]; // the yard
      } else {
        // lateen: a triangle from a slanting yard, its foot along the deck
        const top = mh, bot = base + 2;
        if (z <= top && z >= bot) {
          const s = (top - z) / (top - bot);
          const l = mx - sl.w * 0.15 * (1 - s) - 0.5, r = mx + sl.w * s * 0.9 + Math.sin(s * Math.PI) * (1 + 0.4 * Math.cos(phase));
          if (lx >= l && lx <= r && lx >= mx - 0.5) return dq(C.sail, 0.72 - s * 0.3 - ((lx - l) / Math.max(1, r - l)) * 0.1, x, y);
        }
      }
      if (Math.abs(lx - mx) < 0.75 && z > base - 1 && z < mh + 1) return dq(C.hull, z > mh - 0.5 ? 0.8 : 0.6, x, y);
    }
    // the warship's cannon muzzles poking from the ports
    // hull side (the near side), with planks, a lit rail and wet planks at the waterline
    const top = sheer(u) + castleH(u);
    const inHull = u >= -0.97 && u <= bowAt(z) && z >= -0.6 && z <= top;
    if (inHull) {
      const rail = z > top - 0.9;
      const lit = 0.15 - Math.max(0, u - 0.5) * 0.2;
      if (K.ports && z > K.D * 0.35 && z < K.D * 0.35 + 2.2 && u > -0.55 && u < 0.6) {
        const pi = Math.floor((u + 0.55) / (1.15 / K.ports));
        const cu = -0.55 + (pi + 0.5) * (1.15 / K.ports);
        if (Math.abs(lx - cu * half) < 1.2) return z > K.D * 0.35 + 1.4 ? C.red[1] : C.iron[0]; // port lid shadow, dark mouth
      }
      if (K.castle && castleH(u) && z > sheer(u) + 0.8 && z < top - 1.2) {
        // stern castle: a lit window or two
        const cu = (u + 1) / (K.castle[1] * 2);
        if (Math.abs(((cu * 2) % 1) - 0.5) < 0.18 && Math.abs(z - (sheer(u) + top) / 2) < 0.9) return dq(C.glow, 0.5, x, y);
        return dq(C.hull, 0.6 + lit, x, y);
      }
      if (rail) return dq(C.hull, 0.85 + lit, x, y);
      if (z < 0.4) return dq(C.hull, 0.3, x, y); // wet planks at the waterline
      const plank = (z * 0.55) % 1 < 0.22;
      const v = 0.5 + lit - (plank ? 0.22 : 0) - (z < 1.6 ? 0.15 : 0) + noise2(Math.floor(lx / 3), Math.floor(z * 0.55), 7) * 0.12;
      return dq(C.hull, v, x, y);
    }
    // the cannon muzzles (only out from the ports)
    if (K.ports && z > K.D * 0.35 + 0.4 && z < K.D * 0.35 + 1.4 && u > -0.55 && u < 0.6) {
      const pi = Math.floor((u + 0.55) / (1.15 / K.ports));
      const cu = -0.55 + (pi + 0.5) * (1.15 / K.ports);
      if (Math.abs(lx - cu * half) < 0.9) return C.iron[2];
    }
    // the deck: tipped towards us above the near rail, the far rail at its top
    const wd = Math.sqrt(Math.max(0, 1 - u * u)) * K.deck;
    const g = sheer(u) + castleH(u);
    if (u >= -0.95 && u <= 0.95 && z > g && z <= g + wd) {
      if (z > g + wd - 0.9) return dq(C.hull, 0.7, x, y); // far rail
      // cargo and gear on deck
      if (K.cargo && Math.abs(u - 0.06) < 0.2 && z < g + wd + 3) return dq(C.deck, 0.8 - Math.abs(u - 0.06) * 2 - ((lx | 0) % 3 === 0 ? 0.25 : 0), x, y);
      const plank = Math.floor(lx * 0.5) % 2 === 0;
      return dq(C.deck, 0.55 + (plank ? 0.06 : -0.06) - (z - g) / wd * 0.15, x, y);
    }
    // crates on the merchant's deck stand up past the rail
    if (K.cargo) {
      for (const [cu, cw, ch] of [[0.06, 3.2, 3.5], [-0.25, 2.4, 2.6]]) {
        const g2 = sheer(cu) + 1;
        if (Math.abs(lx - cu * half) < cw && z > g2 && z < g2 + ch) {
          const edge = Math.abs(lx - cu * half) > cw - 0.8 || z > g2 + ch - 0.8;
          return edge ? dq(C.deck, 0.3, x, y) : dq(C.deck, 0.75 - (lx - cu * half) * 0.04, x, y);
        }
      }
    }
    // fishing: a boom out over the stern with the net hanging from it, dripping
    if (K.net) {
      const bz = K.D + 6, bu0 = -0.1 * half, bu1 = -1.25 * half;
      if (lx < bu0 && lx > bu1 && Math.abs(z - (bz - (bu0 - lx) * 0.25)) < 0.6) return C.hull[3];
      const nl = bu1 + 1, nr = bu1 + 5;
      if (lx > nl && lx < nr && z < bz - 3 && z > 1 + Math.sin(phase + lx) * 0.4) {
        const mesh = ((lx + z) % 2 + 2) % 2 < 0.7 || ((lx - z) % 2 + 2) % 2 < 0.7;
        if (mesh) return dq(C.rope, 0.6 - (bz - z) * 0.03, x, y);
      }
    }
    // a bow wave and a wake line at the waterline
    if (z > -1.8 && z < 0) {
      const tip = bowAt(0) * half;
      if (lx > tip - 3 + col && lx < tip + 2.5 && (x + y + col) % 2 === 0) return dq(C.foam, 0.5, x, y);
      if (lx < -half && lx > -half - 4 - col * 2 && (x + col) % 3 === 0) return dq(C.foam, 0.2, x, y);
    }
    // a soft shadow on the water under the hull
    if (z > -1.6 && z < -0.6 && Math.abs(u) < 0.9) return SHADOW;
    return 0;
  });
  const rgba = composite(frame, new Uint8ClampedArray(w * h * 4), null);
  outline(rgba, w, h);
  return rgba;
}

/** Every ship sheet: { [shipKey]: { w, h, fw, fh, ox, oy, rgba } }, one row of SHIP_COLS frames. */
export function makeShips() {
  const out = {};
  for (const kind of SHIP_KINDS_ART) {
    const [fw, fh] = shipSize(kind);
    const [ox, oy] = shipOrigin(kind);
    const w = fw * SHIP_COLS;
    const rgba = new Uint8ClampedArray(w * fh * 4);
    for (let col = 0; col < SHIP_COLS; col++) {
      const f = shipFrame(kind, col);
      for (let y = 0; y < fh; y++) rgba.set(f.subarray(y * fw * 4, (y + 1) * fw * 4), (y * w + col * fw) * 4);
    }
    out[shipKey(kind)] = { w, h: fh, fw, fh, ox, oy, rgba };
  }
  return out;
}
