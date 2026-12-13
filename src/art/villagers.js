// Villagers painted in code with pixelfx, in the same dark palette as the terrain and buildings.
// A figure is a tiny skeleton (hips, knees, shoulders, hands, tool grip) posed per frame; each body part is a
// capsule or disc lit from the top left in three hard steps, then the frame gets a darkened outline and a
// translucent shadow. Every job has its own outfit and tool, and a leader wears a red cloak and a gold circlet.
//
// One sheet per (job, variant): 2 rows (view: 0 front = walking down-screen, 1 back = walking up-screen)
// x COLS columns (idle, walk 0-3, work 0-1, carry-walk 0-3). Frames face screen-right; flip for screen-left.
import { createFrame, painterFor, composite, ramp, rand } from 'pixelfx';

export const FW = 16;
export const FH = 20;
export const FOOT = [8, 18]; // feet inside a frame, the sprite origin
export const COLS = { idle: 0, walk: 1, work: 5, carry: 7 };
export const NCOLS = 11;
export const JOB_KEYS = ['wood', 'stone', 'food', 'build', 'plant', 'herd', 'hunt', 'smelt', 'smith', 'soldier', 'recruit', 'idle'];
/** Soldiers: 'soldier' is armed (spear, shield, helmet); 'recruit' still waits for arms from the smithy. */
export const SOLDIER = 'soldier', RECRUIT = 'recruit';
export const MERCHANT = 'merchant'; // caravan traders: a dark teal coat, a felt hat, a big pack; variants 0..2
export const CHILD = 'child'; // a smaller body with a big head; sheets for variants 0..2 only
export const VARIANTS = 3; // plus variant 3 = the leader
export const LEADER = 3;

const P = {
  skin: [
    ramp(['#2a1d15', '#5a4232', '#715441', '#8a6a50']),
    ramp(['#21170f', '#47332a', '#5c4434', '#725642']),
    ramp(['#30231a', '#6a5040', '#80634f', '#987a60']),
  ],
  hair: [
    ramp(['#0b0806', '#17110c', '#241a12', '#30241a']),
    ramp(['#08080a', '#111114', '#1b1b1f', '#26262b']),
    ramp(['#140b07', '#2a160d', '#3c2113', '#4d2d1a']),
  ],
  grey: ramp(['#26262a', '#646260', '#86837e', '#aaa69e']), // an elder's hair and beard
  hose: ramp(['#0c0b0b', '#1a1714', '#24201b', '#2e2922']),
  boot: ramp(['#060504', '#0e0b09', '#16110d', '#1e1812']),
  tunic: {
    wood: ramp(['#150e09', '#3a2a1c', '#513a28', '#684c34']),
    stone: ramp(['#121315', '#36373a', '#47474a', '#5b5a59']),
    food: ramp(['#0f130b', '#2e371f', '#3d4729', '#4e5a33']),
    plant: ramp(['#08110d', '#183224', '#21432f', '#2c573c']), // a forester: deep pine green
    herd: ramp(['#160f07', '#4a3418', '#5f4520', '#76572a']), // a herder: a rust smock
    hunt: ramp(['#0d0f09', '#2a2a17', '#38371f', '#474528']), // a hunter: drab leather, hooded
    smelt: ramp(['#0c0a09', '#2b2522', '#38302b', '#463c35']), // a smelter: sooty smock
    smith: ramp(['#120c08', '#3a2618', '#4c3220', '#5e3f29']), // a smith: brown leather
    soldier: ramp(['#0b0e14', '#26324a', '#30405e', '#3d5174']), // a padded steel-blue gambeson
    recruit: ramp(['#0b0e14', '#26324a', '#30405e', '#3d5174']),
    build: ramp(['#101216', '#2c3139', '#3b414b', '#4b525d']),
    idle: ramp(['#111418', '#343a45', '#434a56', '#545c69']),
    merchant: ramp(['#0a1413', '#1d3533', '#284541', '#345753']),
    child: ramp(['#14100a', '#4a3c1c', '#615026', '#7b6732']),
  },
  leaf: ramp(['#0a110a', '#1d2f19', '#2b4523', '#3d5e2c']),
  felt: ramp(['#0b0908', '#1c1612', '#2a211a', '#382c22']),
  pack: ramp(['#18110a', '#463420', '#5c4529', '#755935']),
  mule: ramp(['#100d0b', '#3a322c', '#4d433b', '#61564c']),
  apron: ramp(['#140d07', '#4a321c', '#5f4226', '#765433']),
  straw: ramp(['#1f190e', '#5e5030', '#776640', '#917d50']),
  cloak: ramp(['#170707', '#4a1a18', '#622420', '#7c302a']),
  gold: ramp(['#2a1a0a', '#74491a', '#9a6424', '#c99a45']),
  wood: ramp(['#0f0a07', '#3e2c1c', '#564028', '#6e5234']),
  iron: ramp(['#0e0f11', '#40444a', '#5c6168', '#828891']),
  rock: ramp(['#141213', '#4a423a', '#625849', '#7e735f']),
  basket: ramp(['#1a1208', '#3d2c16', '#52401f', '#66512a']),
  ash: ramp(['#2a2418', '#7a6a48', '#968461', '#b3a07a']), // pale ash wood for long shafts
  meat: ramp(['#1c0b08', '#5a2a1e', '#723828', '#8c4a34']),
  berry: ramp(['#1c0709', '#3e1016', '#5c1a20', '#7a2a2c']),
};
const SHADOW = (100 << 24) >>> 0;

// ---------------------------------------------------------------- shapes (sprite px, y down)

/** Closest point on segment ab to p; returns [distance, nx, ny] with n the unit offset from the axis. */
function seg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  const ox = px - (ax + dx * t), oy = py - (ay + dy * t);
  const d = Math.hypot(ox, oy);
  return [d, d ? ox / d : 0, d ? oy / d : 0];
}

/** Light from the top left in three hard steps: 3 lit, 2 mid, 1 shade. */
function lit(nx, ny, bias = 0) {
  const l = -0.75 * nx - 0.55 * ny + bias;
  return l > 0.38 ? 3 : l < -0.3 ? 1 : 2;
}

// A part is { test(x, y) -> null | step, ramp }. Parts are tested front to back.
const cap = (a, b, r, pal, bias = 0) => ({
  pal,
  test(x, y) {
    const [d, nx, ny] = seg(x, y, a[0], a[1], b[0], b[1]);
    return d <= r ? lit(nx * Math.min(1, d / r), ny * Math.min(1, d / r), bias) : null;
  },
});
const disc = (c, rx, ry, pal, bias = 0) => ({
  pal,
  test(x, y) {
    const ux = (x - c[0]) / rx, uy = (y - c[1]) / ry;
    const d = Math.hypot(ux, uy);
    return d <= 1 ? lit(ux, uy, bias) : null;
  },
});
const custom = (pal, fn) => ({ pal, test: fn });

// ---------------------------------------------------------------- poses
// h = height above the feet; X(x), Y(h) map figure coords to frame px. Facing screen-right.
const X = (x) => FOOT[0] + x;
const Y = (h) => FOOT[1] - h;

function walkPose(i, carry) {
  const ph = (i / 4) * Math.PI * 2;
  const s = Math.sin(ph);
  const bob = Math.abs(Math.cos(ph)) > 0.5 ? 0 : 1; // the body rises on the passing frames
  const lift = (k) => Math.max(0, Math.sin(ph + k)) * 0.9;
  return {
    bob,
    feet: [[-0.9 - s * 1.6, lift(Math.PI)], [0.9 + s * 1.6, lift(0)]], // far, near
    hands: carry ? null : [[-1.9 + s * 0.8, 5.7], [2.1 - s * 0.8, 5.7]],
  };
}

function pose(job, col) {
  const p = basePose(job, col);
  // a soldier's spear stands upright in the near hand when not fighting
  if (job === 'soldier' && !p.tool && !p.carry) p.tool = { grip: p.hands[1], dir: [0.06, 1], held: true };
  return p;
}

function basePose(job, col) {
  if (col === COLS.idle) return { bob: 0, feet: [[-1, 0], [1.1, 0]], hands: [[-2.5, 5.4], [2.6, 5.4]] };
  if (col >= COLS.carry) return { ...walkPose(col - COLS.carry, true), carry: true };
  if (col >= COLS.walk && col < COLS.work) return walkPose(col - COLS.walk, false);
  const f = col - COLS.work;
  const base = { bob: 0, feet: [[-1.6, 0], [1.6, 0]] };
  switch (job) {
    case 'wood': // axe: wound up over the back shoulder, then a blow forward and down
      return f === 0
        ? { ...base, hands: [[-1.6, 11.6], [-0.6, 11.2]], tool: { grip: [-1.1, 11.4], dir: [-0.45, 0.9] } }
        : { ...base, hands: [[3.1, 6.6], [4.2, 7]], tool: { grip: [3.8, 6.8], dir: [0.85, -0.5] } };
    case 'stone': // pick: high over the head, then down into the rock
      return f === 0
        ? { ...base, hands: [[0.2, 13], [1, 12.6]], tool: { grip: [0.6, 12.8], dir: [-0.2, 1] } }
        : { ...base, hands: [[3, 6.4], [3.8, 6.2]], tool: { grip: [3.4, 6.3], dir: [0.8, -0.6] } };
    case 'build': // hammer: short raps
      return f === 0
        ? { ...base, bob: 1, hands: [[-2.2, 5.4], [3, 10.4]], tool: { grip: [3, 10.4], dir: [0.15, 1] } }
        : { ...base, bob: 1, hands: [[-2.2, 5.4], [4.4, 6.4]], tool: { grip: [4.4, 6.4], dir: [0.95, 0.3] } };
    case 'plant': // a spade: lifted, then a foot drives it into the ground
      return f === 0
        ? { ...base, bob: 0, hands: [[1.4, 8.6], [2.6, 6.4]], tool: { grip: [2.4, 7.4], dir: [0.12, -1] } }
        : { ...base, bend: 1, feet: [[-1.6, 0], [2.4, 1.6]], hands: [[1.6, 7.2], [2.8, 5.2]], tool: { grip: [2.6, 6], dir: [0.1, -1] } };
    case 'herd': // a crook: held up to steer, then swept low behind an animal
      return f === 0
        ? { ...base, hands: [[-2.2, 5.6], [3, 7.8]], tool: { grip: [3, 7.8], dir: [0.12, 1] } }
        : { ...base, hands: [[-2.2, 5.6], [3.6, 6.6]], tool: { grip: [3.6, 6.6], dir: [0.75, 0.66] } };
    case 'smelt': // long tongs: lifting a crucible out of the furnace, then tipping it
      return f === 0
        ? { ...base, bend: 1, hands: [[1.2, 5], [3, 4.4]], tool: { grip: [2.2, 4.7], dir: [0.9, -0.42] } }
        : { ...base, hands: [[1, 8], [2.8, 7.4]], tool: { grip: [2, 7.6], dir: [0.95, 0.2] } };
    case 'smith': // a heavy hammer: raised high, then down onto the anvil
      return f === 0
        ? { ...base, hands: [[-2.2, 5.4], [1.2, 12.4]], tool: { grip: [1.2, 12.4], dir: [-0.3, 0.95] } }
        : { ...base, bend: 1, hands: [[-2.2, 5.4], [4, 5.2]], tool: { grip: [4, 5.2], dir: [0.98, 0.15] } };
    case 'recruit': // no arms yet: a cudgel
    case 'soldier':
    case 'hunt': // a spear: drawn back at the shoulder, then thrust forward
      return f === 0
        ? { ...base, feet: [[-2, 0], [1.4, 0]], hands: [[-1.6, 9.6], [0.4, 9]], tool: { grip: [-0.6, 9.3], dir: [0.97, 0.12] } }
        : { ...base, feet: [[-1.4, 0], [2.6, 0]], bend: 1, hands: [[1.6, 7.6], [4, 7.4]], tool: { grip: [2.8, 7.5], dir: [0.99, 0.05] } };
    case 'food': // bending to pick
      return f === 0
        ? { ...base, bend: 2, hands: [[-2, 4.8], [4.4, 1.4]] }
        : { ...base, bend: 1, hands: [[-2, 4.8], [2.8, 4]] };
    default:
      return { bob: 0, feet: [[-1, 0], [1.1, 0]], hands: [[-2.5, 5.4], [2.6, 5.4]] };
  }
}

// ---------------------------------------------------------------- the figure

function figure(job, variant, view, col, elder = false) {
  const child = job === CHILD;
  // a child is about 2/3 as tall with narrower shoulders; the head shrinks less
  const kx = child ? 0.85 : 1, ky = child ? 0.62 : 1;
  const X = (x) => FOOT[0] + x * kx;
  const Y = (h) => FOOT[1] - h * ky;
  const r = rand(job.length * 97 + variant * 13 + 5);
  const leader = variant === LEADER;
  const look = variant % 3;
  const skin = P.skin[look];
  const hair = elder ? P.grey : P.hair[(look + (job.length % 2)) % 3];
  const tunic = P.tunic[job] ?? P.tunic.idle;
  const pz = pose(job, col);
  const back = view === 1;
  const up = pz.bob ? -pz.bob : 0; // screen px the upper body moves (negative = up)
  const bend = pz.bend ?? 0;
  const hip = 5 - bend * 0.5;
  const sh = 9.3 - bend; // shoulder height
  const lean = bend * 0.9; // the bent body leans forward
  const head = [X(0.5 + lean * 1.2), Y(11.7 - bend * 1.2) + up - (child ? 0.8 : 0)]; // a child's big head sits higher on its short body
  const shoulders = [[X(-2 + lean), Y(sh) + up], [X(2.2 + lean), Y(sh) + up]];
  const hands = (pz.hands ?? [[-2.2, 5.6], [2.2, 5.6]]).map(([x, h]) => [X(x + lean * 0.4), Y(h) + up]);
  if (pz.carry && job === 'plant') {
    // a sapling is carried low in front, in both hands
    hands[0] = [X(1.4), Y(5.4) + up];
    hands[1] = [X(3.2), Y(5.6) + up];
  } else if (pz.carry) {
    // both hands up at the near shoulder steadying the load
    hands[0] = [X(0.4), Y(9.6) + up];
    hands[1] = [X(2.9), Y(9) + up];
  }
  const hips = [[X(-0.9), Y(hip) + up], [X(1), Y(hip) + up]];
  const feet = pz.feet.map(([x, h]) => [X(x), Y(h + 0.6)]);
  const parts = [];

  // --- tool and load: in front of the body when walking down-screen, behind when walking away
  const toolParts = [];
  if (pz.tool) {
    const { grip, dir } = pz.tool;
    const g = [X(grip[0] + lean * 0.4), Y(grip[1]) + up];
    const d = [dir[0], -dir[1]]; // dir is in figure coords (y up)
    const at = (t) => [g[0] + d[0] * t, g[1] + d[1] * t];
    const nrm = [-d[1], d[0]];
    if (job === 'wood') {
      toolParts.push(cap(at(-1.5), at(5.5), 0.6, P.wood, 0.3));
      const hd = at(4.6);
      toolParts.push(custom(P.iron, (x, y) => {
        const u = (x - hd[0]) * d[0] + (y - hd[1]) * d[1];
        const v = (x - hd[0]) * nrm[0] + (y - hd[1]) * nrm[1];
        if (u < -1.2 || u > 1.1 || v < -0.6 || v > 2.4 + u * 0.3) return null;
        return v > 1.6 ? 3 : u > 0.3 ? 1 : 2;
      }));
    } else if (job === 'stone') {
      toolParts.push(cap(at(-1.5), at(5.4), 0.6, P.wood, 0.3));
      const hd = at(5.2);
      toolParts.push(cap([hd[0] - nrm[0] * 2.6, hd[1] - nrm[1] * 2.6], [hd[0] + nrm[0] * 2.4, hd[1] + nrm[1] * 2.4], 0.6, P.iron, 0.2));
    } else if (job === 'plant') {
      toolParts.push(cap(at(-1.6), at(4.6), 0.5, P.straw, 0.3)); // a pale ash shaft reads against the green coat
      toolParts.push(cap([at(-1.6)[0] - nrm[0] * 1, at(-1.6)[1] - nrm[1] * 1], [at(-1.6)[0] + nrm[0] * 1, at(-1.6)[1] + nrm[1] * 1], 0.45, P.straw, 0.3));
      toolParts.push(custom(P.iron, (x, y) => { // a flat blade at the foot of the shaft
        const u = (x - g[0]) * d[0] + (y - g[1]) * d[1];
        const v = (x - g[0]) * nrm[0] + (y - g[1]) * nrm[1];
        if (u < 4.4 || u > 6.8 || Math.abs(v) > 1.4 - Math.max(0, u - 6) * 0.8) return null;
        return v < -0.3 ? 3 : v > 0.6 ? 1 : 2;
      }));
    } else if (job === 'herd') {
      toolParts.push(cap(at(-1.4), at(6.6), 0.5, P.ash, 0.3));
      const hc = [at(6.6)[0] - nrm[0] * 1.1, at(6.6)[1] + nrm[1] * 1.1]; // the hook curls over the top
      toolParts.push(custom(P.ash, (x, y) => {
        const r = Math.hypot(x - hc[0], y - hc[1]);
        const up = (x - hc[0]) * d[0] + (y - hc[1]) * d[1];
        return r > 0.5 && r < 1.6 && up > -0.3 ? 2 : null;
      }));
    } else if (job === 'smelt') {
      // iron tongs and a glowing crucible in their jaws
      toolParts.push(cap(at(-0.5), at(5.5), 0.45, P.iron, 0.2));
      const c = at(6.4);
      toolParts.push(custom(P.gold, (x, y) => (Math.hypot(x - c[0], y - c[1]) <= 1.25 ? (y < c[1] ? 3 : 2) : null)));
    } else if (job === 'smith') {
      toolParts.push(cap(at(-0.6), at(3.8), 0.5, P.wood));
      const hd = at(4);
      toolParts.push(cap([hd[0] - nrm[0] * 1.6, hd[1] - nrm[1] * 1.6], [hd[0] + nrm[0] * 1.6, hd[1] + nrm[1] * 1.6], 1.1, P.iron, 0.2));
    } else if (job === 'recruit') {
      toolParts.push(cap(at(-0.5), at(4.5), 0.7, P.wood, 0.3)); // a plain cudgel
    } else if (job === 'hunt' || job === 'soldier') {
      toolParts.push(cap(at(-4), at(6), 0.5, P.ash, 0.3));
      toolParts.push(custom(P.iron, (x, y) => { // a leaf-shaped head
        const u = (x - g[0]) * d[0] + (y - g[1]) * d[1];
        const v = (x - g[0]) * nrm[0] + (y - g[1]) * nrm[1];
        if (u < 5.8 || u > 9) return null;
        const half = Math.sin(((u - 5.8) / 3.2) * Math.PI) * 1.1 + 0.15;
        return Math.abs(v) <= half ? (v < 0 ? 3 : 2) : null;
      }));
    } else if (job === 'build') {
      toolParts.push(cap(at(-0.6), at(3.4), 0.5, P.wood));
      const hd = at(3.6);
      toolParts.push(cap([hd[0] - nrm[0] * 1.3, hd[1] - nrm[1] * 1.3], [hd[0] + nrm[0] * 1.3, hd[1] + nrm[1] * 1.3], 0.9, P.iron, 0.2));
    }
  }
  if (job === 'food' && !pz.carry) {
    // a basket hangs from the far arm
    const hb = hands[0];
    toolParts.push(custom(P.basket, (x, y) => {
      const u = (x - hb[0]) / 2.1, v = (y - (hb[1] + 1.6)) / 1.5;
      if (u * u + v * v > 1 || v < -0.55) return null;
      return (Math.floor(x) + Math.floor(y)) % 2 ? 2 : u < -0.2 ? 3 : 1;
    }));
    toolParts.push(cap([hb[0] - 1.6, hb[1] + 0.8], [hb[0] + 1.6, hb[1] + 0.8], 0.5, P.basket, 0.3));
  }
  const loadParts = [];
  if (pz.carry) {
    const c = [X(1.6), Y(10.8) + up];
    if (job === 'wood') {
      // a log across the shoulder, end grain toward us
      loadParts.push(custom(P.wood, (x, y) => {
        const [d, , ny] = seg(x, y, c[0] - 5.5, c[1] + 1.4, c[0] + 4, c[1] - 1);
        if (d > 1.1) return null;
        return ny < -0.3 ? 3 : ny > 0.4 ? 1 : 2;
      }));
      loadParts.push(disc([c[0] + 4.2, c[1] - 1.1], 1.1, 1.1, P.straw, 0.6));
    } else if (job === 'stone') {
      loadParts.push(custom(P.rock, (x, y) => {
        const u = (x - c[0]) / 2.6, v = (y - (c[1] - 0.6)) / 2;
        const bump = Math.abs(u) + Math.abs(v) * 1.15;
        return bump <= 1.05 ? lit(u, v) : null;
      }));
    } else if (job === 'plant') {
      // a sapling with its root ball held in front of the chest
      const rb = [X(2.6), Y(5) + up];
      loadParts.push(disc(rb, 1.6, 1.2, P.basket, 0.2));
      loadParts.push(custom(P.leaf, (x, y) => {
        const t = (rb[1] - 1 - y) / 5.5; // 0 at the root ball, 1 at the tip
        if (t < 0 || t > 1) return null;
        const half = 0.4 + Math.sin(t * Math.PI) * 1.8 * (1 - t * 0.3);
        const u = x - rb[0];
        if (Math.abs(u) > half) return null;
        return u < -0.3 ? 3 : u > 0.6 ? 1 : 2;
      }));
    } else if (job === 'smelt' || job === 'smith') {
      // an iron bar (or a bundle of finished pieces) on the shoulder
      loadParts.push(cap([c[0] - 3.2, c[1] + 0.6], [c[0] + 3, c[1] - 0.8], job === 'smith' ? 1.2 : 0.9, P.iron, 0.4));
    } else if (job === 'hunt') {
      // a haunch of meat over the shoulder, the bone end toward us
      loadParts.push(custom(P.meat, (x, y) => {
        const u = (x - c[0] + 0.6) / 2.8, v = (y - (c[1] - 0.2)) / 1.7;
        return u * u + v * v <= 1 ? lit(u, v) : null;
      }));
      loadParts.push(cap([c[0] + 2, c[1] - 0.6], [c[0] + 3.6, c[1] - 1.4], 0.55, P.straw, 0.6));
    } else if (job === 'food') {
      loadParts.push(custom(P.berry, (x, y) => {
        const u = (x - c[0]) / 2.4, v = (y - (c[1] - 1.4)) / 1.2;
        if (u * u + v * v > 1 || y > c[1] - 0.6) return null;
        return (Math.floor(x * 1.7) + Math.floor(y)) % 3 ? 2 : 3;
      }));
      loadParts.push(custom(P.basket, (x, y) => {
        const u = (x - c[0]) / 2.6, v = (y - (c[1] + 0.2)) / 1.4;
        if (u * u + v * v > 1 || v < -0.5) return null;
        return (Math.floor(x) + Math.floor(y)) % 2 ? 2 : u < -0.2 ? 3 : 1;
      }));
    }
  }

  // --- front-to-back order
  let packBehind = null;
  if (job === MERCHANT) {
    // a tall pack on the back with a bedroll on top
    const packX = back ? [X(-2.2), X(2.4)] : [X(-4.2), X(-1.4)];
    const top = Y(12) + up, bot = Y(5.2) + up;
    const pack = custom(P.pack, (x, y) => {
      if (x < packX[0] || x > packX[1] || y < top || y > bot) return null;
      if (Math.abs(y - (top + bot) / 2) < 0.5) return 1; // strap
      return x < (packX[0] + packX[1]) / 2 ? 3 : 2;
    });
    const roll = custom(P.straw, (x, y) => (x >= packX[0] - 0.5 && x <= packX[1] + 0.5 && y >= top - 1.6 && y < top ? (x < packX[0] + 1 ? 3 : 1) : null));
    if (back) loadParts.push(roll, pack); // seen from behind: over everything
    else parts.push(roll); // the roll peeks over the shoulder; the pack itself goes behind the body
    if (!back) packBehind = pack;
  }
  if (!back) parts.push(...toolParts, ...loadParts);
  // near arm (screen-right side in front view, the far side when walking away)
  const armR = child ? 0.75 : 0.85;
  const sleeve = leader ? P.cloak : tunic;
  const nearArm = [cap(shoulders[1], hands[1], armR, sleeve), disc(hands[1], 0.85, 0.85, skin, 0.3)];
  const farArm = [cap(shoulders[0], hands[0], armR, sleeve, -0.4), disc(hands[0], 0.8, 0.8, skin, -0.2)];
  if (job === 'soldier' && !leader && !pz.carry) {
    // a round shield on the far arm: red-painted boards, an iron rim and boss
    const sc = [hands[0][0] - (back ? -0.4 : 0.6), hands[0][1] - 1.2];
    farArm.push(custom(P.cloak, (x, y) => {
      const u = (x - sc[0]) / 2.3, v = (y - sc[1]) / 2.9;
      const r = u * u + v * v;
      if (r > 1) return null;
      if (r > 0.7) return { pal: P.iron, step: lit(u, v) };
      if (Math.abs(u) < 0.22 && Math.abs(v) < 0.22) return { pal: P.iron, step: 3 };
      return lit(u, v, -0.2);
    }));
  }
  if (!back) parts.push(...nearArm.reverse());
  else parts.push(...farArm.reverse());

  // head: face toward the camera in front view; hair, hood or hat
  const hr = 2.3; // the same head on a child's small body reads as young
  const headgear = [];
  if (job === MERCHANT) {
    // a broad felt hat
    headgear.push(custom(P.felt, (x, y) => {
      const u = x - head[0], v = y - head[1];
      if (v > -0.9 && v < 0.1 && Math.abs(u) < 3.6) return u < -1 ? 3 : 2; // brim
      if (v <= -0.9 && v > -3 && Math.abs(u + 0.2) < 1.8) return u < 0 ? 3 : 1;
      return null;
    }));
  }
  if (job === 'plant' && !leader) {
    // a close leather cap with a short peak
    headgear.push(custom(P.felt, (x, y) => {
      const u = x - head[0], v = y - head[1];
      if (v > -0.6 && v < 0.2 && u > 0.6 && u < 3.2 && !back) return 2; // peak
      const w = (x - head[0]) / 2.5, h = (y - (head[1] - 0.3)) / 2.4;
      if (w * w + h * h <= 1 && y < head[1] - 0.2) return w < -0.2 ? 3 : 1;
      return null;
    }));
  }
  if (job === 'herd' && !leader) {
    // a soft felt hat with a narrow brim
    headgear.push(custom(P.felt, (x, y) => {
      const u = x - head[0], v = y - head[1];
      if (v > -0.9 && v < 0 && Math.abs(u) < 3) return u < -1 ? 3 : 2;
      if (v <= -0.9 && v > -2.6 && Math.abs(u) < 1.9) return u < 0 ? 3 : 1;
      return null;
    }));
  }
  if ((job === 'soldier' || job === 'recruit') && !leader) {
    // an iron kettle helmet: a round crown and a brim
    headgear.push(custom(P.iron, (x, y) => {
      const u = x - head[0], v = y - head[1];
      if (v > -0.7 && v < 0.1 && Math.abs(u) < 3.1) return u < -1 ? 3 : 2; // brim
      const w2 = u / 2.3, h2 = (v + 0.6) / 2.3;
      if (v <= -0.7 && w2 * w2 + h2 * h2 <= 1) return u < -0.5 ? 3 : u > 0.8 ? 1 : 2;
      return null;
    }));
  }
  if (job === 'smith' && !leader) {
    // a leather headband
    headgear.push(custom(P.felt, (x, y) => {
      const u = x - head[0], v = y - head[1];
      return Math.abs(u) <= hr && v > -1.3 && v <= -0.6 ? (u < 0 ? 3 : 2) : null;
    }));
  }
  if (job === 'food' && !leader) {
    // a wide straw hat
    headgear.push(custom(P.straw, (x, y) => {
      const u = x - head[0], v = y - head[1];
      if (v > -0.4 && v < 0.6 && Math.abs(u) < 3.5) return u < -1 ? 3 : 2; // brim
      if (v <= -0.4 && v > -2.6 && Math.abs(u) < 1.9 + v * 0.25) return u < 0 ? 3 : 1; // crown
      return null;
    }));
  }
  if (leader) {
    headgear.push(custom(P.gold, (x, y) => {
      const u = x - head[0], v = y - head[1];
      if (Math.abs(u) <= hr && v > -1.05 && v <= -0.55) return u < -0.6 ? 3 : u > 1.2 ? 1 : 2;
      if (v > -1.6 && v <= -1.05 && Math.abs(u - 0.6) < 0.5) return 3; // one jewel
      return null;
    }));
  }
  const hooded = (job === 'stone' || job === 'hunt' || job === 'smelt') && !leader && !elder; // an elder miner's hood is down so the grey shows
  const headPart = custom(skin, (x, y) => {
    const u = (x - head[0]) / hr, v = (y - head[1]) / hr;
    if (u * u + v * v > 1) return null;
    return true;
  });
  parts.push(...headgear);
  parts.push({
    pal: null,
    test(x, y) {
      const u = (x - head[0]) / hr, v = (y - head[1]) / (hr * 1.02);
      if (u * u + v * v > 1) return null;
      const step = lit(u, v);
      // hair / hood coverage: the top and back of the head, or the whole head from behind
      let covered;
      if (hooded) covered = back || u < -0.05 || v < -0.35 || v > 0.75;
      else if (elder) covered = back || v < -0.25 + u * 0.2 || (u < -0.3 && v < 0.65); // fuller grey hair
      else covered = back || v < -0.45 + u * 0.25 || (u < -0.45 && v < 0.5);
      if (covered) return { pal: hooded ? tunic : hair, step: hooded ? step : Math.min(step, 2) };
      // an elder's beard: a short grey chin
      if (elder && !back && v > 0.6 && u > -0.2 && u < 0.7) return { pal: P.grey, step: 1 };
      // the face: one dark eye on the facing side, a darker jaw line
      if (!back && Math.floor(x) === Math.floor(head[0] + 1) && Math.floor(y) === Math.floor(head[1])) return { pal: skin, step: 0 };
      return { pal: skin, step: v > 0.55 ? 1 : step };
    },
  });
  void headPart;

  // leader's cloak collar over the shoulders
  if (leader) parts.push(cap([shoulders[0][0], shoulders[0][1] + 0.3], [shoulders[1][0], shoulders[1][1] + 0.3], 1.1, P.cloak, 0.2));

  // torso: a tunic from the shoulders flaring to the knees, an apron for builders
  const top = Y(sh + 0.6) + up, bottom = Y(hip - 2.4) + up;
  const torso = custom(tunic, (x, y) => {
    if (y < top || y > bottom) return null;
    const t = (y - top) / (bottom - top);
    const cx = X(0.1 + lean * (1 - t));
    const half = (2.35 + t * 0.9 - (t < 0.12 ? (0.12 - t) * 6 : 0)) * kx;
    const u = (x - cx) / half;
    if (Math.abs(u) > 1) return null;
    if (t > 0.42 && t < 0.5) return 1; // belt
    return lit(u, (t - 0.4) * 0.6);
  });
  if ((job === 'build' || job === 'smith') && !leader) {
    parts.push(custom(P.apron, (x, y) => {
      if (back) return null;
      const t = (y - top) / (bottom - top);
      if (t < 0.25 || t > 1) return null;
      const cx = X(0.9 + lean * (1 - t));
      const u = (x - cx) / (1.5 + t * 0.6);
      return Math.abs(u) <= 1 ? (u < -0.4 ? 3 : 2) : null;
    }));
  }
  if (leader) {
    // the cloak drapes over the torso and hangs behind
    parts.push(custom(P.cloak, (x, y) => {
      const t = (y - top) / (bottom + 1 - top);
      if (t < 0 || t > 1) return null;
      const cx = X(-0.6 + lean * (1 - t));
      const half = 2.6 + t * 1.3;
      const u = (x - cx) / half;
      if (Math.abs(u) > 1) return null;
      if (!back && u > 0.35 && t > 0.1) return null; // open at the front: the tunic shows
      return lit(u, t - 0.5);
    }));
  }
  parts.push(torso);

  // legs: near leg in front of the far leg; boots at the bottom
  const leg = (h, f, bias) => custom(P.hose, (x, y) => {
    const [d, nx, ny] = seg(x, y, h[0], h[1], f[0], f[1]);
    if (d > 0.95) return null;
    const boot = y > f[1] - 1.4;
    return { pal: boot ? P.boot : P.hose, step: lit(nx, ny, bias) };
  });
  parts.push(leg(hips[1], feet[1], 0), leg(hips[0], feet[0], -0.5));

  if (!back) parts.push(...farArm.reverse());
  else parts.push(...nearArm.reverse());
  if (back) parts.push(...loadParts, ...toolParts);
  if (packBehind) parts.push(packBehind); // behind the body in front view
  // the leader's cloak tail behind everything when seen from the front
  if (leader && !back) {
    parts.push(custom(P.cloak, (x, y) => {
      const t = (y - top) / (bottom + 1.5 - top);
      if (t < 0.2 || t > 1) return null;
      const u = (x - X(-1.6)) / (2 + t);
      return Math.abs(u) <= 1 ? 1 : null;
    }));
  }
  void r;
  return { parts, feet };
}

function paintFrame(job, variant, view, col, elder = false) {
  const { parts, feet } = figure(job, variant, view, col, elder);
  const frame = createFrame(FW, FH);
  const p = painterFor(frame);
  p.place(0, 0);
  p.shade(0, 0, FW - 1e-6, FH - 1e-6, (fx, fy) => {
    const x = Math.floor(fx) + 0.5, y = Math.floor(fy) + 0.5;
    for (const part of parts) {
      const s = part.test(x, y);
      if (s === null || s === false || s === undefined) continue;
      if (typeof s === 'object') return s.pal[s.step];
      return part.pal[s === true ? 2 : s];
    }
    // shadow under the feet
    const mx = (feet[0][0] + feet[1][0]) / 2;
    const u = (x - mx) / 4, v = (y - (FOOT[1] + 0.2)) / 1.4;
    return u * u + v * v <= 1 ? SHADOW : 0;
  });
  const rgba = composite(frame, new Uint8ClampedArray(FW * FH * 4), null);
  outline(rgba, FW, FH);
  return rgba;
}

/** Darken opaque pixels on the silhouette edge, so people read against the dark ground. */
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

/** Sheet name for a job and variant (variant LEADER is the leader's outfit); elders have grey hair and a beard. */
export const sheetKey = (job, variant, elder = false) => `vil-${job}-${variant}${elder ? '-old' : ''}`;

/**
 * Every villager sheet: { [key]: { w, h, rgba } }, each 2 rows (front, back) x NCOLS frames of FW x FH.
 */
export function makeVillagers() {
  const out = {};
  for (const job of JOB_KEYS) {
    for (let variant = 0; variant <= LEADER; variant++) {
      out[sheetKey(job, variant)] = sheet(job, variant);
      out[sheetKey(job, variant, true)] = sheet(job, variant, true);
    }
  }
  for (let variant = 0; variant < VARIANTS; variant++) out[sheetKey(CHILD, variant)] = sheet(CHILD, variant);
  for (let variant = 0; variant < VARIANTS; variant++) out[sheetKey(MERCHANT, variant)] = sheet(MERCHANT, variant);
  out.mule = muleSheet();
  return out;
}

function sheet(job, variant, elder = false) {
  const w = FW * NCOLS, h = FH * 2;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let view = 0; view < 2; view++) {
    for (let col = 0; col < NCOLS; col++) {
      const f = paintFrame(job, variant, view, col, elder);
      for (let y = 0; y < FH; y++) rgba.set(f.subarray(y * FW * 4, (y + 1) * FW * 4), ((view * FH + y) * w + col * FW) * 4);
    }
  }
  return { w, h, rgba };
}

/** Upper-body bob of a frame, in px (walk passing frames rise by one). */
export function frameBob(col) {
  const i = col >= COLS.carry ? col - COLS.carry : col >= COLS.walk && col < COLS.work ? col - COLS.walk : -1;
  return i < 0 ? 0 : Math.abs(Math.cos((i / 4) * Math.PI * 2)) > 0.5 ? 0 : 1;
}

/** One front-facing idle frame (FW x FH RGBA), e.g. for the leader's portrait in the UI. */
export function portrait(job, variant, elder = false) {
  return paintFrame(JOB_KEYS.includes(job) ? job : 'idle', variant, 0, COLS.idle, elder);
}

// ---------------------------------------------------------------- pack mule

export const MULE = { w: 22, h: 18, foot: [11, 16], cols: 5 }; // idle + walk x4, one profile row (flip for left)

function muleFrame(col) {
  const [fx0, fy] = MULE.foot;
  const ph = col === 0 ? null : ((col - 1) / 4) * Math.PI * 2;
  const bob = ph !== null && Math.abs(Math.cos(ph)) < 0.5 ? -1 : 0;
  const body = { x: fx0 - 0.5, y: fy - 7 + bob };
  const legs = [-3.6, -2.2, 2.4, 3.8].map((dx, i) => {
    const sw = ph === null ? 0 : Math.sin(ph + (i % 2 ? Math.PI : 0) + (i < 2 ? 0 : Math.PI / 2)) * 1.3;
    return { top: [body.x + dx, body.y + 1.5], foot: [body.x + dx + sw, fy], far: i % 2 === 0 };
  });
  const head = { x: body.x + 7.2, y: body.y - 3.2 };
  const parts = [];
  const C = P.mule;
  // packs over the back: two sacks and a crossbar
  parts.push(custom(P.pack, (x, y) => {
    const u = (x - body.x) / 3.6, v = (y - (body.y - 3)) / 2.2;
    if (u * u + v * v > 1) return null;
    return Math.abs(y - (body.y - 3)) < 0.5 ? 1 : u < -0.2 ? 3 : 2;
  }));
  parts.push(custom(P.straw, (x, y) => (Math.abs(y - (body.y - 4.8)) < 0.7 && Math.abs(x - body.x) < 3 ? (x < body.x ? 3 : 1) : null)));
  // head and neck, ears
  parts.push(custom(C, (x, y) => {
    const [d, , ny] = seg(x, y, body.x + 4, body.y - 0.5, head.x, head.y);
    if (d <= 1.6) return ny < 0 ? 3 : 2;
    const u = (x - (head.x + 1.2)) / 2.2, v = (y - (head.y + 0.6)) / 1.3;
    if (u * u + v * v <= 1) return x > head.x + 2.6 ? 1 : v < 0 ? 3 : 2; // muzzle darker at the tip
    if (Math.abs(x - (head.x - 0.4)) < 0.6 && y < head.y - 0.4 && y > head.y - 3.4) return 2; // ears
    if (Math.abs(x - (head.x + 0.6)) < 0.5 && y < head.y - 0.4 && y > head.y - 3) return 3;
    return null;
  }));
  // near legs, body, far legs, tail
  const leg = (l) => custom(C, (x, y) => {
    const [d] = seg(x, y, l.top[0], l.top[1], l.foot[0], l.foot[1]);
    if (d > 0.7) return null;
    return y > fy - 1.2 ? 0 : l.far ? 1 : 2;
  });
  parts.push(...legs.filter((l) => !l.far).map(leg));
  parts.push(custom(C, (x, y) => {
    const u = (x - body.x) / 5.6, v = (y - body.y) / 2.9;
    if (u * u + v * v > 1) return null;
    return v < -0.3 ? 3 : v > 0.5 ? 1 : 2;
  }));
  parts.push(...legs.filter((l) => l.far).map(leg));
  parts.push(custom(C, (x, y) => {
    const [d] = seg(x, y, body.x - 5.4, body.y - 1, body.x - 6.6, body.y + 3.5);
    return d <= 0.55 ? 1 : null;
  }));
  return { parts, feetX: body.x };
}

function muleSheet() {
  const { w: FWm, h: FHm, cols } = MULE;
  const w = FWm * cols, h = FHm;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let col = 0; col < cols; col++) {
    const { parts, feetX } = muleFrame(col);
    const frame = createFrame(FWm, FHm);
    const p = painterFor(frame);
    p.place(0, 0);
    p.shade(0, 0, FWm - 1e-6, FHm - 1e-6, (fx, fy) => {
      const x = Math.floor(fx) + 0.5, y = Math.floor(fy) + 0.5;
      for (const part of parts) {
        const s = part.test(x, y);
        if (s === null || s === false || s === undefined) continue;
        if (typeof s === 'object') return s.pal[s.step];
        return part.pal[s === true ? 2 : s];
      }
      const u = (x - feetX) / 7, v = (y - (MULE.foot[1] + 0.3)) / 1.5;
      return u * u + v * v <= 1 ? SHADOW : 0;
    });
    const f = composite(frame, new Uint8ClampedArray(FWm * FHm * 4), null);
    outline(f, FWm, FHm);
    for (let y = 0; y < FHm; y++) rgba.set(f.subarray(y * FWm * 4, (y + 1) * FWm * 4), (y * w + col * FWm) * 4);
  }
  return { w, h, rgba };
}
