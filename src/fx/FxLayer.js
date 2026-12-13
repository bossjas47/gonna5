// Bridges pixelfx (pixel effects as code) into Phaser.
// One pixelfx frame covering the camera's world view is composited into a CanvasTexture and drawn in world
// space, so it pans and zooms with the camera. Composite runs only while effects are alive.
import { createFrame, clearFrame, createFx, composite } from 'pixelfx';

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

  ensureSize(w, h) {
    if (this.frame && this.frame.w === w && this.frame.h === h) return;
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
    const fx = createFx(mod, opts);
    this.list.add(fx);
    return fx;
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
    const wv = this.scene.cameras.main.worldView;
    this.ensureSize(Math.ceil(wv.width) + 2, Math.ceil(wv.height) + 2);
    const dt = Math.min(deltaMs, 100) / 1000;
    this.frame.ox = Math.floor(wv.x);
    this.frame.oy = Math.floor(wv.y);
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
