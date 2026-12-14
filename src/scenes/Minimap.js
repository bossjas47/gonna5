// The minimap: the whole world as a small diamond (the same iso projection as the view), in the local player's fog:
// black where nothing is explored, dimmed where it was seen before. Our town, the towns we have seen, our soldiers
// and ships, anyone else's in sight, and the camera's view on top. Tap or drag on it to move the camera.
// Zoom 1 shows the whole world; closer zooms show a window that follows the camera (+/- buttons, mouse wheel).
// Draws into a canvas the HTML UI owns; reads the world like the other scene layers (no Phaser here).
import { T } from '../rules/mapgen.js';
import { tileToWorld, worldToTile, TILE_W, TILE_H } from '../rules/iso.js';
import { fogOf, sees, knownBuildings, UNSEEN, VISIBLE } from '../rules/fog.js';

export const MINIMAP = {
  every: 0.5, // s between fog redraws (the fog itself updates every 0.5 s)
  marks: 0.15, // s between redraws of units and the view box
  rebuild: 30, // s between re-reads of the ground (cut forests, new fields) under the fog
  explored: 0.5, // brightness of explored-but-unseen ground
  zooms: [1, 2, 4, 8, 16],
  across: 400, // tiles the default zoom shows corner to corner (the whole world on small maps)
};

const HEX = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
// the world's dark palette, a step brighter so a few pixels still read
const GROUND = {
  [T.WATER]: HEX('#14262e'),
  [T.SAND]: HEX('#6a5b3e'),
  [T.GRASS]: HEX('#46522f'),
  [T.FOREST]: HEX('#24331d'),
  [T.STONE]: HEX('#55585a'),
  [T.DESERT]: HEX('#7d6942'),
};
const RIVER = HEX('#3d6a76');
const UNSEEN_RGB = HEX('#07090b');
const INK = '#0b0c10';
const OURS = { town: '#e8c25a', unit: '#fff1a8', ship: '#efe3c6' };
const THEIRS = { town: '#c0463a', unit: '#ff8a7a', ship: '#e4a098' };

const GATE_COLORS = ['#b8c6d4', '#7fcf7a', '#e8d25a', '#f0963c', '#e85a4a', '#b07cf0']; // hunter.js RANKS

export default class Minimap {
  /** el: the UI's minimap frame (a canvas, zoom buttons) · onJump(worldX, worldY): centre the camera there. */
  constructor(el, world, city, onJump) {
    const canvas = el.querySelector('canvas');
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.city = city;
    this.onJump = onJump;
    this.fogVer = -1;
    this.tFog = this.tMarks = 0;
    this.tBase = MINIMAP.rebuild;
    this.lastView = '';
    const m = world.map;
    const want = (m.w + m.h) / MINIMAP.across;
    this.zoom = MINIMAP.zooms.filter((z) => z <= Math.max(1, want)).pop();
    this.center = null;
    this.resize();
    const zoomBy = (d) => {
      const i = MINIMAP.zooms.indexOf(this.zoom) + d;
      if (i < 0 || i >= MINIMAP.zooms.length) return;
      this.zoom = MINIMAP.zooms[i];
      this.base = null; // rebuild at the new zoom
    };
    for (const b of el.querySelectorAll('[data-mz]')) {
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', () => zoomBy(Number(b.dataset.mz)));
    }
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      zoomBy(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    const jump = (e) => {
      const r = canvas.getBoundingClientRect();
      const i = ((e.clientX - r.left) / r.width) * this.W, j = ((e.clientY - r.top) / r.height) * this.H;
      this.onJump(this.x0 + i / this.s, this.y0 + j / this.s);
    };
    canvas.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      canvas.setPointerCapture(e.pointerId);
      this.dragging = true;
      jump(e);
    });
    canvas.addEventListener('pointermove', (e) => this.dragging && jump(e));
    const stop = () => (this.dragging = false);
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
  }

  /** Match the canvas to its size on screen (one canvas pixel per CSS pixel) and re-read the ground. */
  resize() {
    const W = Math.max(16, Math.round(this.canvas.clientWidth || 192));
    const H = Math.round(W / 2);
    if (W === this.W && H === this.H) return;
    this.W = this.canvas.width = W;
    this.H = this.canvas.height = H;
    this.img = this.ctx.createImageData(W, H);
    this.base = null;
    this.fogVer = -1;
  }

  /** The window the minimap shows: the whole map at zoom 1, else around (cx, cy), snapped so small pans keep it. */
  frame(cx, cy) {
    const m = this.world.map;
    const s = Math.min(this.W / ((m.w + m.h) * (TILE_W / 2)), this.H / ((m.w + m.h) * (TILE_H / 2))) * this.zoom;
    const ww = this.W / s, wh = this.H / s;
    let mx = ((m.w - m.h) * (TILE_W / 2)) / 2, my = ((m.w + m.h) * (TILE_H / 2)) / 2; // the map's centre
    if (this.zoom > 1) {
      const step = ww / 4;
      mx = Math.round(cx / step) * step;
      my = Math.round(cy / (step / 2)) * (step / 2);
    }
    return { s, x0: mx - ww / 2, y0: my - wh / 2 };
  }

  /** The ground under the fog: each pixel the mean colour of the tiles it covers, rivers drawn over. */
  build() {
    const { W, H, s, x0, y0 } = this;
    const m = this.world.map;
    const n = W * H;
    const base = new Uint8ClampedArray(n * 3);
    const corners = new Int32Array(n * 4).fill(-1); // tiles under each pixel's centre and corners, for the fog
    const span = 1 / s; // world px per canvas px
    const K = Math.max(1, Math.min(4, Math.ceil(span / TILE_W)));
    const tileAt = (wx, wy) => {
      const { tx, ty } = worldToTile(wx, wy);
      const x = Math.floor(tx), y = Math.floor(ty);
      return x < 0 || y < 0 || x >= m.w || y >= m.h ? -1 : y * m.w + x;
    };
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const p = j * W + i;
        let r = 0, g = 0, b = 0, c = 0;
        for (let v = 0; v < K; v++) {
          for (let u = 0; u < K; u++) {
            const t = tileAt(x0 + (i + (u + 0.5) / K) * span, y0 + (j + (v + 0.5) / K) * span);
            if (t < 0) continue;
            const col = GROUND[m.tile[t]] ?? GROUND[T.GRASS];
            r += col[0]; g += col[1]; b += col[2]; c++;
          }
        }
        if (c) {
          base[p * 3] = r / c;
          base[p * 3 + 1] = g / c;
          base[p * 3 + 2] = b / c;
        }
        corners[p * 4] = tileAt(x0 + (i + 0.5) * span, y0 + (j + 0.5) * span);
        corners[p * 4 + 1] = tileAt(x0 + (i + 0.15) * span, y0 + (j + 0.15) * span);
        corners[p * 4 + 2] = tileAt(x0 + (i + 0.85) * span, y0 + (j + 0.15) * span);
        corners[p * 4 + 3] = tileAt(x0 + (i + 0.5) * span, y0 + (j + 0.85) * span);
      }
    }
    // rivers are a few tiles wide, so a pixel's samples miss them: plot every river tile instead
    if (m.river) {
      const cs = [worldToTile(x0, y0), worldToTile(x0 + W * span, y0), worldToTile(x0, y0 + H * span), worldToTile(x0 + W * span, y0 + H * span)];
      const tx0 = Math.max(0, Math.floor(Math.min(...cs.map((c) => c.tx)))), tx1 = Math.min(m.w, Math.ceil(Math.max(...cs.map((c) => c.tx))));
      const ty0 = Math.max(0, Math.floor(Math.min(...cs.map((c) => c.ty)))), ty1 = Math.min(m.h, Math.ceil(Math.max(...cs.map((c) => c.ty))));
      for (let ty = ty0; ty < ty1; ty++) {
        for (let tx = tx0; tx < tx1; tx++) {
          if (!m.river[ty * m.w + tx]) continue;
          const w = tileToWorld(tx + 0.5, ty + 0.5);
          const i = Math.floor((w.x - x0) * s), j = Math.floor((w.y - y0) * s);
          if (i < 0 || j < 0 || i >= W || j >= H) continue;
          const p = (j * W + i) * 3;
          base[p] = RIVER[0];
          base[p + 1] = RIVER[1];
          base[p + 2] = RIVER[2];
        }
      }
    }
    this.base = base;
    this.corners = corners;
  }

  /** The ground in the fog, into this.img (alpha 0 outside the map diamond). */
  shade(f) {
    const { base, corners, img } = this;
    const px = img.data;
    const n = this.W * this.H;
    for (let p = 0; p < n; p++) {
      let st = -1;
      for (let k = 0; k < 4; k++) {
        const t = corners[p * 4 + k];
        if (t < 0) continue;
        const v = f.all ? VISIBLE : f.state[t];
        if (v > st) st = v;
      }
      const o = p * 4;
      if (st < 0) {
        px[o + 3] = 0;
        continue;
      }
      if (st === UNSEEN) {
        px[o] = UNSEEN_RGB[0];
        px[o + 1] = UNSEEN_RGB[1];
        px[o + 2] = UNSEEN_RGB[2];
      } else {
        const k = st === VISIBLE ? 1 : MINIMAP.explored;
        px[o] = base[p * 3] * k;
        px[o + 1] = base[p * 3 + 1] * k;
        px[o + 2] = base[p * 3 + 2] * k;
      }
      px[o + 3] = 255;
    }
  }

  /** Tile point to canvas point. */
  at(tx, ty) {
    const w = tileToWorld(tx, ty);
    return [(w.x - this.x0) * this.s, (w.y - this.y0) * this.s];
  }

  dot(tx, ty, color, size) {
    const [x, y] = this.at(tx, ty);
    const h = Math.floor(size / 2);
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.floor(x) - h, Math.floor(y) - h, size, size);
  }

  town(tx, ty, color) {
    this.dot(tx, ty, INK, 5);
    this.dot(tx, ty, color, 3);
  }

  /** dt in real seconds; view: the camera's world rect. Hidden minimaps cost nothing. */
  update(dt, view) {
    if (!this.canvas.offsetParent) return; // hidden
    if (this.canvas.clientWidth && Math.round(this.canvas.clientWidth) !== this.W) this.resize();
    const f = fogOf(this.world, this.city);
    this.tBase += dt;
    this.tFog += dt;
    this.tMarks += dt;
    const fr = this.frame(view.x + view.width / 2, view.y + view.height / 2);
    if ((!this.dragging || fr.s !== this.s) && (fr.x0 !== this.x0 || fr.y0 !== this.y0 || fr.s !== this.s)) { // held still under a drag
      Object.assign(this, fr);
      this.base = null;
    }
    if (!this.base || this.tBase >= MINIMAP.rebuild) {
      this.build();
      this.tBase = 0;
      this.fogVer = -1;
    }
    let dirty = false;
    if (this.fogVer !== f.ver && this.tFog >= MINIMAP.every) {
      this.shade(f);
      this.fogVer = f.ver;
      this.tFog = 0;
      dirty = true;
    }
    const vk = `${Math.round(view.x)},${Math.round(view.y)},${Math.round(view.width)}`;
    if (vk !== this.lastView || this.tMarks >= MINIMAP.marks) dirty = true;
    if (!dirty) return;
    this.lastView = vk;
    this.tMarks = 0;
    this.draw(view);
  }

  draw(view) {
    const { ctx, world, city } = this;
    ctx.putImageData(this.img, 0, 0);
    // units: ours always, anyone else's only in sight
    for (const v of world.villagers) {
      if (!v.soldier || v.aboard) continue;
      const ours = v.cityId === city.id;
      if (!ours && !sees(world, city, v.x, v.y)) continue;
      this.dot(v.x, v.y, ours ? OURS.unit : THEIRS.unit, 1);
    }
    for (const sh of world.ships ?? []) {
      const ours = sh.cityId === city.id;
      if (!ours && !sees(world, city, sh.x, sh.y)) continue;
      this.dot(sh.x, sh.y, ours ? OURS.ship : THEIRS.ship, 2);
    }
    // gates (rules/dungeon.js): the system shows them, fog or not; broken-out monsters in sight
    for (const g of world.portals ?? []) if (!g.cleared) { this.dot(g.x + 0.5, g.y + 0.5, INK, 5); this.dot(g.x + 0.5, g.y + 0.5, GATE_COLORS[g.rank], 3); }
    for (const a of world.animals) if (a.mob && sees(world, city, a.x, a.y)) this.dot(a.x, a.y, '#e0564f', 2);
    // the camera's view
    const s = this.s;
    const x = (view.x - this.x0) * s, y = (view.y - this.y0) * s;
    const w = Math.max(3, view.width * s), h = Math.max(2, view.height * s);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x) - 0.5, Math.round(y) - 0.5, Math.round(w) + 2, Math.round(h) + 2);
    ctx.strokeStyle = '#efe6cf';
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h));
    // towns on top: ours, and every hall we have seen (as we remember it)
    for (const b of knownBuildings(world, city)) if (b.type === 'hall') this.town(b.x + 0.5, b.y + 0.5, THEIRS.town);
    this.town(city.hall.x + 0.5, city.hall.y + 0.5, OURS.town);
  }
}
