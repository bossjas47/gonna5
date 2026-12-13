// Bridges pixelfx (pixel effects as code) into Phaser.
// One pixelfx frame covering the camera's world view is composited into a CanvasTexture and drawn in world
// space, so it pans and zooms with the camera. Composite runs only while effects are alive.
import { createFrame, clearFrame, createFx, composite } from 'pixelfx';

const SKIPPED = { update() {}, draw() {}, stop() {}, done: () => true };

export default class FxLayer {
  /** @param {Phaser.Scene} scene */
  constructor(scene, key = 'pixelfx-layer', depth = 1e7, onView = null) {
    this.onView = onView;
    this.scene = scene;
    this.key = key;
    this.depth = depth;
    this.list = new Set();
    this.view = null;
    this.dirty = false;
    scene.events.once('shutdown', () => {
      this.list.clear();
      if (scene.textures.exists(key)) scene.textures.remove(key);
    });
  }

  /** A frame of at least w x h: grown in 128 px steps, shrunk only when far too big, so it is rarely remade. */
  ensureSize(w, h) {
    const f = this.frame;
    if (f && f.w >= w && f.h >= h && f.w <= w * 2 + 256 && f.h <= h * 2 + 256) return;
    w = Math.ceil(w / 128) * 128;
    h = Math.ceil(h / 128) * 128;
    if (this.view) this.view.destroy();
    if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
    this.frame = createFrame(w, h);
    this.tex = this.scene.textures.createCanvas(this.key, w, h);
    this.img = this.tex.context.createImageData(w, h);
    this.view = this.scene.add.image(0, 0, this.key).setOrigin(0).setDepth(this.depth);
    this.onView?.(this.view);
  }

  /** Spawn an effect module (import * as fx from 'pixelfx/fx/<category>/<name>') at world x, y. */
  spawn(mod, opts = {}) {
    // a one-shot well off screen is never seen: skip it, or the layer composites and uploads a whole frame for
    // nothing (our own town's events fire wherever the camera is). Loops are kept: their owner stops them.
    if (!mod.meta?.loop && !this.near(opts.x ?? 0, opts.y ?? 0)) return SKIPPED;
    const fx = createFx(mod, opts);
    this.list.add(fx);
    return fx;
  }

  near(x, y, pad = 96) {
    const v = this.scene.cameras.main.worldView;
    return x > v.x - pad && x < v.right + pad && y > v.y - pad && y < v.bottom + pad;
  }

  update(deltaMs) {
    if (!this.list.size) {
      if (this.dirty && this.view) {
        this.tex.context.clearRect(0, 0, this.frame.w, this.frame.h);
        this.tex.refresh();
        this.dirty = false;
      }
      return;
    }
    // only the box around the live effects (inside the view) is drawn, composited and uploaded: a whole zoomed-out
    // view is millions of pixels a frame for a ripple or two
    const wv = this.scene.cameras.main.worldView;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const fx of this.list) {
      const o = fx.options, [w, h] = fx.meta.size ?? [64, 64];
      const r = Math.max(w, h, (o.radius ?? 0) * 2, (o.height ?? 0) * 2) + 16; // options can outgrow the stated size
      x0 = Math.min(x0, (o.x ?? 0) - r); x1 = Math.max(x1, (o.x ?? 0) + r);
      y0 = Math.min(y0, (o.y ?? 0) - r); y1 = Math.max(y1, (o.y ?? 0) + r);
    }
    x0 = Math.floor(Math.max(x0, wv.x)); y0 = Math.floor(Math.max(y0, wv.y));
    x1 = Math.ceil(Math.min(x1, wv.right)); y1 = Math.ceil(Math.min(y1, wv.bottom));
    if (x1 <= x0 || y1 <= y0) { // all of them off screen: keep their clocks running, draw nothing
      for (const fx of this.list) { fx.update(Math.min(deltaMs, 100) / 1000); if (fx.done()) this.list.delete(fx); }
      if (this.dirty) { this.tex.context.clearRect(0, 0, this.frame.w, this.frame.h); this.tex.refresh(); this.dirty = false; }
      return;
    }
    this.ensureSize(x1 - x0, y1 - y0);
    const dt = Math.min(deltaMs, 100) / 1000;
    this.frame.ox = x0;
    this.frame.oy = y0;
    this.view.setPosition(this.frame.ox, this.frame.oy);
    clearFrame(this.frame);
    for (const fx of this.list) {
      fx.update(dt);
      if (fx.done()) this.list.delete(fx);
      else fx.draw(this.frame);
    }
    composite(this.frame, this.img.data, null);
    this.tex.context.putImageData(this.img, 0, 0);
    this.tex.refresh();
    this.dirty = true;
  }
}
