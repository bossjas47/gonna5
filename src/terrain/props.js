// Trees, rocks and bushes painted in code with pixelfx (frame + painter + composite), in the terrain's
// dark palette. Each prop: { w, h, ox, oy, rgba } with (ox, oy) the base point that sits on the tile centre.
import { createFrame, painterFor, composite, fbm, rand, ramp, clamp } from 'pixelfx';
import { dq } from './shader.js';

const C = {
  pine: ramp(['#060907', '#0b120c', '#101a11', '#162317', '#1d2d1d', '#263826']),
  oak: ramp(['#07080a', '#0d120c', '#131c10', '#1a2514', '#223019', '#2b3b1f']),
  oakSpring: ramp(['#07090a', '#0e140c', '#152011', '#1d2b15', '#26371a', '#314420']),
  oakAutumn: ramp(['#0d0806', '#1e0f08', '#33170b', '#4b220e', '#653112', '#7c4318']),
  blossom: ramp(['#5e4a5c', '#7a6276']),
  snow: ramp(['#5b636d', '#7e858d', '#a3a9af']),
  bark: ramp(['#0c0806', '#17100b', '#221810', '#2e2116']),
  dead: ramp(['#100d0b', '#1c1814', '#29231d', '#363027']),
  rock: ramp(['#0a0b0d', '#121417', '#1a1d20', '#23272a', '#2e3236', '#3a3e42', '#474b4e']),
  moss: ramp(['#1d2416', '#27301c', '#323c22']),
  bush: ramp(['#090c08', '#10160e', '#172014', '#1f2a19']),
  berry: ramp(['#2a0c0e', '#4a1416', '#6a1e1c']),
  shadow: ramp(['#000000']),
  // ore veins: dark rock streaked with the ore's colour (dark to bright)
  iron: ramp(['#1f0f09', '#38190d', '#552613', '#73371a', '#8f4a22']),
  rust: ramp(['#1a1311', '#261a15', '#33211a']),
  silver: ramp(['#262c33', '#46505b', '#6f7d8a', '#a3b2bf', '#d8e3ea']),
  gold: ramp(['#3a2606', '#6b480c', '#a07116', '#d3a128', '#f4d65e']),
  glint: ramp(['#fff6c8', '#f2f8fb']),
  cactus: ramp(['#0b100b', '#121c13', '#1a2819', '#22341f', '#2c4126', '#384f2e']),
  scrub: ramp(['#16120c', '#221b12', '#2e2418', '#3b2f1f']),
};

/** Run fn(x, y) -> { c, a } | color | 0 over a w x h canvas with pixelfx, return RGBA. */
function paint(w, h, fn) {
  const frame = createFrame(w, h);
  const p = painterFor(frame);
  p.place(0, 0);
  p.shade(0, 0, w - 1e-6, h - 1e-6, (x, y, out) => fn(Math.floor(x), Math.floor(y), out));
  return composite(frame, new Uint8ClampedArray(w * h * 4), null);
}

/** Inside test from a list of blobs; returns lighting 0..1 (lit from the upper left) or -1 outside. */
function blobs(list, x, y) {
  let best = -1;
  for (const b of list) {
    const dx = (x + 0.5 - b.x) / b.r;
    const dy = (y + 0.5 - b.y) / (b.ry ?? b.r);
    const d = dx * dx + dy * dy;
    if (d > 1) continue;
    const light = 0.55 - dx * 0.3 - dy * 0.35 + (1 - d) * 0.2;
    best = Math.max(best, light);
  }
  return best;
}

function withOutline(w, h, inside, color) {
  const isIn = (x, y) => x >= 0 && y >= 0 && x < w && y < h && inside(x, y) >= 0;
  return (x, y, out) => {
    if (isIn(x, y)) return color(x, y, inside(x, y));
    if (isIn(x - 1, y) || isIn(x + 1, y) || isIn(x, y - 1) || isIn(x, y + 1)) return color.edge;
    return 0;
  };
}

const SHADOW = (110 << 24) >>> 0; // black at ~43% alpha, pixelfx ABGR

function shadowAt(x, y, cx, cy, rx, ry, out) {
  const dx = (x + 0.5 - cx) / rx;
  const dy = (y + 0.5 - cy) / ry;
  if (dx * dx + dy * dy > 1) return 0;
  return SHADOW; // true translucency (alpha in the colour), not a dithered checkerboard
}

function pine(seed) {
  const w = 20, h = 34;
  const cx = 10 + (rand(seed, 1) - 0.5) * 2;
  const tiers = [];
  for (let i = 0; i < 4; i++) {
    const y0 = 4 + i * 5.5;
    tiers.push({ y0, y1: y0 + 9, half: 3 + i * 2 + rand(seed, i) * 1.5 });
  }
  const inside = (x, y) => {
    let v = -1;
    for (const t of tiers) {
      if (y < t.y0 || y > t.y1) continue;
      const half = ((y - t.y0) / (t.y1 - t.y0)) * t.half + 0.5;
      const dx = x + 0.5 - cx;
      // lit from the left, and each tier's lower rim falls into the shade of the next
      if (Math.abs(dx) <= half) v = Math.max(v, 0.6 - (dx / half) * 0.35 - ((y - t.y0) / 9) * 0.55);
    }
    return v;
  };
  const tree = withOutline(w, h, inside, (x, y, l) => dq(C.pine, l + fbm(x / 2, y / 2, seed, 2) * 0.25, x, y));
  tree.edge = C.pine[0];
  const img = paint(w, h, (x, y, out) => {
    const t = tree(x, y, out);
    if (t) return t;
    if (y >= 27 && y <= 30 && Math.abs(x + 0.5 - cx) < 1.2) return C.bark[1];
    return shadowAt(x, y, cx + 2, 31, 8, 2.6, out);
  });
  return { w, h, ox: Math.round(cx), oy: 31, rgba: img };
}

function oak(seed, season = 1) {
  const w = 24, h = 30;
  if (season === 3) return bareOak(seed, w, h);
  const leaf = season === 0 ? C.oakSpring : season === 2 ? C.oakAutumn : C.oak;
  const list = [];
  for (let i = 0; i < 6; i++) list.push({ x: 7 + rand(seed, i, 1) * 10, y: 6 + rand(seed, i, 2) * 9, r: 4 + rand(seed, i, 3) * 3 });
  const inside = (x, y) => (y < 21 ? blobs(list, x, y) : -1);
  const canopy = withOutline(w, h, inside, (x, y, l) => {
    if (season === 0 && l > 0.45 && rand(x, y, seed + 3) < 0.07) return dq(C.blossom, l, x, y); // a few blossoms
    if (season === 2 && rand(x, y, seed + 3) < 0.1) return dq(C.oakAutumn, l + 0.35, x, y); // leaves turning gold
    return dq(leaf, l + fbm(x / 2.5, y / 2.5, seed, 2) * 0.3, x, y);
  });
  canopy.edge = leaf[0];
  const img = paint(w, h, (x, y, out) => {
    const c = canopy(x, y, out);
    if (c) return c;
    if (y >= 16 && y <= 26 && x >= 11 && x <= 12) return x === 11 ? C.bark[2] : C.bark[0];
    return shadowAt(x, y, 14, 26, 9, 3, out);
  });
  return { w, h, ox: 12, oy: 26, rgba: img };
}

/** An oak in winter: the same trunk with bare limbs spreading where the canopy was. */
function bareOak(seed, w, h) {
  const limbs = [[11.5, 26, 11.5, 9], [11.5, 17, 6, 9], [11.5, 14, 17, 7], [11.5, 19, 17, 14], [6, 10, 4, 6], [17, 8, 19, 4], [11.5, 12, 9, 4], [8, 13, 5, 13]]
    .map(([x0, y0, x1, y1], i) => [x0, y0, x1 + (rand(seed, i) - 0.5) * 2, y1 + (rand(seed, i, 2) - 0.5) * 2]);
  const onLimb = (x, y) =>
    limbs.some(([x0, y0, x1, y1], i) => {
      const t = clamp(((x + 0.5 - x0) * (x1 - x0) + (y + 0.5 - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2));
      return Math.hypot(x + 0.5 - (x0 + (x1 - x0) * t), y + 0.5 - (y0 + (y1 - y0) * t)) < (i === 0 ? 1.2 : 0.6);
    });
  const img = paint(w, h, (x, y, out) => {
    if (onLimb(x, y)) return onLimb(x - 1, y) ? C.bark[1] : C.bark[3];
    return shadowAt(x, y, 14, 26, 7, 2.4, out);
  });
  return { w, h, ox: 12, oy: 26, rgba: img };
}

/**
 * Snow settled on a painted prop: the top pixel of every solid column run gets snow (with chance AMOUNT), the one
 * under it too when the cover is deep. Shadows (translucent) stay bare.
 */
export function snowCap(p, amount, seed) {
  const { w, h, rgba } = p;
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] === 255;
  const out = new Uint8ClampedArray(rgba);
  const put = (x, y, c) => {
    const i = (y * w + x) * 4;
    out[i] = c & 255; out[i + 1] = (c >>> 8) & 255; out[i + 2] = (c >>> 16) & 255; out[i + 3] = 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y) || solid(x, y - 1)) continue;
      if (rand(x, y, seed + 91) >= amount + 0.15) continue;
      const lit = solid(x + 1, y) && !solid(x - 1, y) ? 2 : rand(x, y, seed + 93) < 0.5 ? 2 : 1;
      put(x, y, C.snow[lit]);
      if (solid(x, y + 1) && rand(x, y, seed + 95) < amount - 0.2) put(x, y + 1, C.snow[lit - 1]);
    }
  }
  return { ...p, rgba: out };
}

function deadTree(seed) {
  const w = 18, h = 26;
  const limbs = [
    [9, 22, 9, 6],
    [9, 14, 4, 8],
    [9, 11, 14, 5],
    [9, 17, 13, 13],
    [5, 10, 3, 6],
  ].map(([x0, y0, x1, y1], i) => [x0, y0, x1 + (rand(seed, i) - 0.5) * 2, y1]);
  const onLimb = (x, y) =>
    limbs.some(([x0, y0, x1, y1], i) => {
      const t = clamp(((x + 0.5 - x0) * (x1 - x0) + (y + 0.5 - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2));
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const thick = i === 0 ? 1.1 : 0.6;
      return Math.hypot(x + 0.5 - px, y + 0.5 - py) < thick;
    });
  const img = paint(w, h, (x, y, out) => {
    if (onLimb(x, y)) return onLimb(x - 1, y) ? C.dead[1] : C.dead[3];
    return shadowAt(x, y, 10, 22, 6, 2, out);
  });
  return { w, h, ox: 9, oy: 22, rgba: img };
}

function rock(seed) {
  const w = 22, h = 17;
  const list = [
    { x: 9, y: 8, r: 6, ry: 6 },
    { x: 14 + rand(seed, 1) * 2, y: 10, r: 4.5, ry: 4.5 },
    { x: 6, y: 11, r: 3.5, ry: 3 },
  ];
  const inside = (x, y) => blobs(list, x, y);
  const body = withOutline(w, h, inside, (x, y, l) => {
    if (l > 0.62 && fbm(x / 3, y / 3, seed + 5, 2) > 0.05) return dq(C.moss, l, x, y);
    if (Math.abs(fbm(x / 2, y / 2, seed + 9, 2)) < 0.03) return C.rock[1]; // crack
    return dq(C.rock, l + fbm(x / 2, y / 2, seed, 2) * 0.25, x, y);
  });
  body.edge = C.rock[0];
  const img = paint(w, h, (x, y, out) => body(x, y, out) || shadowAt(x, y, 12, 14, 9, 2.5, out));
  return { w, h, ox: 11, oy: 14, rgba: img };
}

/**
 * A boulder with an ore vein: iron is rust-red streaks in rust-stained rock, silver pale veins with a few
 * glints, gold thin bright threads and a couple of nuggets that catch the light.
 */
function oreRock(seed, kind) {
  const w = 22, h = 17;
  const list = [
    { x: 9, y: 8, r: 6, ry: 6 },
    { x: 14 + rand(seed, 1) * 2, y: 10, r: 4.5, ry: 4.5 },
    { x: 6, y: 11, r: 3.5, ry: 3 },
  ];
  const inside = (x, y) => blobs(list, x, y);
  // veins run as streaks across the boulder: noise stretched along a slant
  const vein = (x, y) => Math.abs(fbm((x * 0.8 + y * 0.6) / 5.5, (y * 0.8 - x * 0.6) / 1.7, seed + 17, 2));
  const width = { iron: 0.1, silver: 0.09, gold: 0.06 }[kind];
  const nuggets = kind === 'gold' ? [[7 + Math.floor(rand(seed, 3) * 4), 7], [13, 10 + Math.floor(rand(seed, 4) * 2)]] : [];
  const body = withOutline(w, h, inside, (x, y, l) => {
    for (const [nx, ny] of nuggets) {
      const dx = x - nx, dy = y - ny;
      if ((dx === 0 || dx === 1) && (dy === 0 || dy === 1)) return dx === 0 && dy === 0 ? C.glint[0] : C.gold[dx + dy >= 2 ? 2 : 4 - dy];
    }
    const v = vein(x, y);
    if (v < width) {
      const c = C[kind];
      if (kind === 'silver' && l > 0.62 && rand(x, y, seed + 5) < 0.12) return C.glint[1]; // glint
      return dq(c, l * 0.9 + 0.1 - (v / width) * 0.25, x, y);
    }
    if (kind === 'iron' && v < width * 1.9 && rand(x, y, seed) < 0.45) return dq(C.rust, l, x, y); // rust stain
    if (Math.abs(fbm(x / 2, y / 2, seed + 9, 2)) < 0.03) return C.rock[1]; // crack
    return dq(C.rock, l + fbm(x / 2, y / 2, seed, 2) * 0.25 - 0.05, x, y);
  });
  body.edge = C.rock[0];
  const img = paint(w, h, (x, y, out) => body(x, y, out) || shadowAt(x, y, 12, 14, 9, 2.5, out));
  return { w, h, ox: 11, oy: 14, rgba: img };
}

function bush(seed) {
  const w = 14, h = 11;
  const list = [{ x: 5, y: 6, r: 3.5 }, { x: 9, y: 5.5, r: 3.5 }, { x: 7, y: 4, r: 3 }];
  const inside = (x, y) => blobs(list, x, y);
  const body = withOutline(w, h, inside, (x, y, l) =>
    rand(x, y, seed) < 0.12 ? dq(C.berry, l, x, y) : dq(C.bush, l + fbm(x / 2, y / 2, seed, 2) * 0.3, x, y),
  );
  body.edge = C.bush[0];
  const img = paint(w, h, (x, y, out) => body(x, y, out) || shadowAt(x, y, 8, 9, 6, 1.6, out));
  return { w, h, ox: 7, oy: 9, rgba: img };
}

/** A young tree: stage 0 a sprout with a stake, stage 1 a knee-high pine. */
function sapling(seed, stage) {
  const w = stage ? 12 : 9, h = stage ? 19 : 11;
  const cx = w / 2;
  const base = h - 3;
  const tiers = stage
    ? [{ y0: 2, y1: 8, half: 2.4 }, { y0: 5, y1: 12, half: 3.8 }, { y0: 9, y1: 15, half: 4.8 }]
    : [{ y0: 2, y1: 6.5, half: 2.6 }];
  const inside = (x, y) => {
    let v = -1;
    for (const t of tiers) {
      if (y < t.y0 || y > t.y1) continue;
      const half = ((y - t.y0) / (t.y1 - t.y0)) * t.half + 0.5;
      const dx = x + 0.5 - cx;
      if (Math.abs(dx) <= half) v = Math.max(v, 0.75 - (dx / half) * 0.35 - ((y - t.y0) / 7) * 0.5);
    }
    return v;
  };
  // a young tree is a fresher green than the old forest, so new planting reads at a glance
  const green = ramp(['#0a110a', '#142113', '#1d2f19', '#273d20', '#324c27']);
  const crown = withOutline(w, h, inside, (x, y, l) => dq(green, l + fbm(x / 2, y / 2, seed, 2) * 0.2, x, y));
  crown.edge = green[0];
  const img = paint(w, h, (x, y, out) => {
    const c = crown(x, y, out);
    if (c) return c;
    if (y > tiers[tiers.length - 1].y1 - 1 && y <= base && Math.abs(x + 0.5 - cx) < 0.8) return C.bark[2];
    if (!stage && x === Math.floor(cx) + 2 && y >= 3 && y <= base) return C.dead[2]; // a stake
    if (y >= base && y <= base + 1 && Math.abs(x + 0.5 - cx) < 2.5) return C.bark[1]; // turned earth
    return shadowAt(x, y, cx + 1, base + 1, stage ? 5 : 3.5, 1.4, out);
  });
  return { w, h, ox: Math.floor(cx), oy: base + 1, rgba: img };
}

/**
 * A desert cactus: a ribbed column with one or two arms bent upwards, lit from the left, a thin needle highlight.
 * Decoration only (no resource).
 */
function cactus(seed, arms) {
  const w = 15, h = 22;
  const cx = 7.5, base = h - 3;
  // a vertical capsule of half-width r from y0 (rounded top) down to y1, lit from the left
  const col = (x, y, x0, y0, y1, r) => {
    const px = x + 0.5, py = y + 0.5;
    if (py > y1) return -1;
    const dx = (px - x0) / r;
    const dy = py < y0 ? (y0 - py) / r : 0;
    if (dx * dx + dy * dy > 1) return -1;
    return 0.62 - dx * 0.4 - dy * 0.25;
  };
  const parts = [(x, y) => col(x, y, cx, 3, base, 2.1)];
  const armAt = (side, elbow, up) => {
    const ax = cx + side * 4.6;
    parts.push((x, y) => {
      const px = x + 0.5, py = y + 0.5;
      const lo = Math.min(ax, cx), hi = Math.max(ax, cx);
      return py >= elbow - 1.1 && py <= elbow + 1.1 && px >= lo && px <= hi ? 0.4 - (py - elbow) * 0.2 : -1;
    });
    parts.push((x, y) => col(x, y, ax, elbow - up, elbow + 1, 1.25));
  };
  armAt(-1, 12, 5);
  if (arms > 1) armAt(1, 9, 4);
  const inside = (x, y) => Math.max(...parts.map((f) => f(x, y)));
  const body = withOutline(w, h, inside, (x, y, l) => {
    const rib = (x + (seed & 1)) % 2 === 0 ? -0.1 : 0; // vertical ribs
    if (rand(x, y, seed) < 0.05) return C.scrub[3]; // a pale needle cluster
    return dq(C.cactus, l + rib, x, y);
  });
  body.edge = C.cactus[0];
  const img = paint(w, h, (x, y, out) => body(x, y, out) || shadowAt(x, y, cx + 2, base + 1, 5, 1.4, out));
  return { w, h, ox: Math.floor(cx), oy: base + 1, rgba: img };
}

/** A low dry desert shrub: a tangle of brown twigs. Decoration only. */
function scrub(seed) {
  const w = 12, h = 8;
  const list = [{ x: 4, y: 5, r: 3, ry: 2.2 }, { x: 7.5, y: 4.5, r: 3, ry: 2.4 }];
  const inside = (x, y) => (rand(x, y, seed) < 0.3 ? -1 : blobs(list, x, y)); // twiggy: holes in it
  const img = paint(w, h, (x, y, out) => {
    const l = inside(x, y);
    if (l >= 0) return dq(C.scrub, l, x, y);
    return shadowAt(x, y, 6.5, 6.5, 5, 1.3, out);
  });
  return { w, h, ox: 6, oy: 6, rgba: img };
}

/**
 * All prop textures by key. Variants of the same kind share a prefix: tree0..tree5, rock0..1, bush0.
 * look (src/terrain/shader.js LOOK): oaks blossom in spring, turn in autumn and stand bare in winter; snow caps
 * everything but the desert plants. Each key keeps its size in every season, so the scene repaints in place.
 */
export function makeProps(look = { season: 1, snow: 0 }) {
  const all = {
    tree0: pine(11), tree1: pine(23), tree2: pine(37), tree3: oak(5, look.season), tree4: oak(19, look.season), tree5: deadTree(3),
    rock0: rock(7), rock1: rock(29),
    iron0: oreRock(7, 'iron'), iron1: oreRock(29, 'iron'),
    silver0: oreRock(7, 'silver'), silver1: oreRock(29, 'silver'),
    gold0: oreRock(7, 'gold'), gold1: oreRock(29, 'gold'),
    bush0: bush(13),
    sapling0: sapling(41, 0), sapling1: sapling(43, 1),
    cactus0: cactus(51, 1), cactus1: cactus(57, 2),
    scrub0: scrub(61), scrub1: scrub(67),
  };
  if (look.snow > 0) {
    let n = 0;
    for (const k of Object.keys(all)) if (!/^(cactus|scrub)/.test(k)) all[k] = snowCap(all[k], look.snow, ++n * 13);
  }
  return all;
}

export const VARIANTS = { tree: 6, rock: 2, bush: 1, sapling: 2, iron: 2, silver: 2, gold: 2, cactus: 2, scrub: 2 };
