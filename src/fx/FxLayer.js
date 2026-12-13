// Bridges pixelfx (pixel effects as code) into Phaser.
// One pixelfx frame the size of the view is composited into a CanvasTexture each tick and drawn
// over the world. Effects are placed in world coordinates; the frame scrolls with the camera.
import Phaser from 'phaser';
import { createFrame, clearFrame, createFx, composite } from 'pixelfx';

export default class FxLayer {
  /** @param {Phaser.Scene} scene */
  constructor(scene, key = 'pixelfx-layer', depth = 1e7) {
    const { width, height } = scene.scale;
    this.scene = scene;
    this.frame = createFrame(width, height);
    this.tex = scene.textures.createCanvas(key, width, height);
    this.img = this.tex.context.createImageData(width, height);
    this.view = scene.add.image(0, 0, key).setOrigin(0).setScrollFactor(0).setDepth(depth);
    this.list = new Set();
    scene.events.once('shutdown', () => {
      this.list.clear();
      scene.textures.remove(key);
    });
  }

  /** Spawn an effect module (import * as fx from 'pixelfx/fx/<category>/<name>') at world x, y. */
  spawn(mod, opts = {}) {
    const fx = createFx(mod, opts);
    this.list.add(fx);
    return fx;
  }

  remove(fx) {
    this.list.delete(fx);
  }

  update(deltaMs) {
    const cam = this.scene.cameras.main;
    const dt = Math.min(deltaMs, 100) / 1000;
    this.frame.ox = Math.round(cam.scrollX);
    this.frame.oy = Math.round(cam.scrollY);
    clearFrame(this.frame);
    for (const fx of this.list) {
      fx.update(dt);
      if (fx.done()) {
        this.list.delete(fx);
        continue;
      }
      fx.draw(this.frame); // back + front layers
    }
    composite(this.frame, this.img.data, null); // transparent background
    this.tex.context.putImageData(this.img, 0, 0);
    this.tex.refresh();
  }
}
