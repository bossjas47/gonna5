// The fog of war over the world, for the local player's town: one low-resolution canvas (a pixel per SCALE x SCALE
// world px) covering the camera view, black where nothing is explored, dark where it was seen before, clear where
// the town sees now. Drawn smooth (linear filtering), so the fog has soft edges over the crisp pixel art.
import Phaser from 'phaser';
import { TILE_W, TILE_H } from '../rules/iso.js';
import { fogOf, UNSEEN, VISIBLE } from '../rules/fog.js';

const SCALE = 4;
const MARGIN = 96; // world px drawn past the view, so a small pan needs no redraw
const REDRAW_MS = 160; // sight changes nearly every frame while villagers walk: redraw for it at most this often
const SHADE = { unseen: [7, 13, 16, 255], explored: [4, 7, 9, 165] };

export default class FogLayer {
  constructor(scene, world, city, depth) {
    this.scene = scene;
    this.world = world;
    this.city = city;
    this.depth = depth;
    this.key = 'fog-of-war';
    this.rect = null;
    this.ver = -1;
    this.drawn = -1e9;
    this.img = null;
  }

  /** Redraw when the town's sight changed or the view left the drawn area. */
  update(view) {
    const f = fogOf(this.world, this.city);
    if (f.all) {
      this.img?.setVisible(false);
      return;
    }
    const r = this.rect;
    const inside = r && view.x >= r.x && view.y >= r.y && view.x + view.width <= r.x + r.w && view.y + view.height <= r.y + r.h;
    if (inside && (f.ver === this.ver || this.scene.time.now - this.drawn < REDRAW_MS)) return;
    this.drawn = this.scene.time.now;
    this.draw(view, f);
  }

  draw(view, f) {
    const { scene, world } = this;
    const m = world.map;
    const x = Math.floor((view.x - MARGIN) / SCALE) * SCALE, y = Math.floor((view.y - MARGIN) / SCALE) * SCALE;
    const W = Math.ceil((view.width + 2 * MARGIN) / SCALE) + 1, H = Math.ceil((view.height + 2 * MARGIN) / SCALE) + 1;
    if (!this.img || this.tw !== W || this.th !== H) {
      this.img?.destroy();
      if (scene.textures.exists(this.key)) scene.textures.remove(this.key);
      this.tex = scene.textures.createCanvas(this.key, W, H);
      this.img = scene.add.image(0, 0, this.key).setOrigin(0).setScale(SCALE).setDepth(this.depth);
      this.tw = W;
      this.th = H;
      this.data = new ImageData(W, H);
    }
    const px = this.data.data;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const a = (x + i * SCALE + SCALE / 2) / (TILE_W / 2), b = (y + j * SCALE + SCALE / 2) / (TILE_H / 2); // iso.js worldToTile, inlined
        const fx = Math.floor((a + b) / 2), fy = Math.floor((b - a) / 2);
        const s = fx < 0 || fy < 0 || fx >= m.w || fy >= m.h ? UNSEEN : f.state[fy * m.w + fx];
        const c = s === VISIBLE ? null : s === UNSEEN ? SHADE.unseen : SHADE.explored;
        const k = (j * W + i) * 4;
        if (!c) {
          px[k + 3] = 0;
          continue;
        }
        px[k] = c[0];
        px[k + 1] = c[1];
        px[k + 2] = c[2];
        px[k + 3] = c[3];
      }
    }
    this.tex.context.putImageData(this.data, 0, 0);
    this.tex.refresh();
    this.tex.setFilter(Phaser.Textures.FilterMode.LINEAR); // after the upload, or the game's pixelArt nearest wins
    this.img.setPosition(x, y).setVisible(true);
    this.rect = { x, y, w: W * SCALE - SCALE, h: H * SCALE - SCALE };
    this.ver = f.ver;
  }
}
