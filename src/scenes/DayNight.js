import Phaser from 'phaser';
import { torchPost, flameSheet, halo, skyAt, skyMatrix, FLAME_W, FLAME_H, FLAME_FRAMES } from '../art/lights.js';

// Day and night for PlayScene. Two cameras see the same world:
// - the main camera draws the world through a ColorMatrix filter graded by the hour (skyAt);
// - a light camera, on top and unfiltered, draws only what gives light: lit windows, halos, torch flames and
//   the pixelfx effects layer, so they stay bright when the world goes dark.
// Every new game object is hidden from the light camera unless it is passed to light().
export default class DayNight {
  /** @param {Phaser.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.main = scene.cameras.main;
    this.cam = scene.cameras.add(0, 0, scene.scale.width, scene.scale.height).setName('lights');
    this.grade = this.main.filters.internal.addColorMatrix();
    this.glows = new Set(); // { obj, k, kind: 'emit' | 'halo' | 'flame' }
    this.t = 0;
    this.night = 0;
    const onAdd = (go) => {
      if (!go.isLight) this.cam.ignore(go);
    };
    scene.events.on('addedtoscene', onAdd);
    const onResize = (size) => this.cam.setSize(size.width, size.height);
    scene.scale.on('resize', onResize);
    scene.events.once('shutdown', () => {
      scene.events.off('addedtoscene', onAdd);
      scene.scale.off('resize', onResize);
    });
    this.makeTextures();
  }

  makeTextures() {
    const tex = (key, art) => {
      const s = this.scene;
      if (s.textures.exists(key)) s.textures.remove(key);
      const t = s.textures.createCanvas(key, art.w, art.h);
      t.context.putImageData(new ImageData(art.rgba, art.w, art.h), 0, 0);
      return t;
    };
    const post = torchPost();
    tex('torch-post', post).refresh();
    this.postOrigin = [post.ox / post.w, post.oy / post.h];
    const flames = tex('torch-flame', flameSheet());
    for (let f = 0; f < FLAME_FRAMES; f++) flames.add(`f${f}`, 0, f * FLAME_W, 0, FLAME_W, FLAME_H);
    flames.refresh();
    tex('halo', halo(64)).refresh();
  }

  /** Draw this object with the light camera only (unshaded by the hour). */
  light(go) {
    go.isLight = true;
    go.cameraFilter &= ~this.cam.id;
    this.main.ignore(go);
    return go;
  }

  /**
   * A light source: seen by neither camera, it is drawn into the light buffer in depth order, where the
   * buildings in front of it erase it (see update). Its depth places it among the buildings.
   */
  source(go, depth) {
    this.main.ignore(go);
    return go.setDepth(depth);
  }

  /** An emissive layer (lit windows) over a building sprite at depth d; shown by night. */
  addEmit(key, x, y, ox, oy, d) {
    const obj = this.source(this.scene.add.image(x, y, key).setOrigin(ox, oy).setAlpha(0), d + 0.5);
    this.glows.add({ obj, k: 1, kind: 'emit' });
    return obj;
  }

  /** A warm halo on the ground at depth d; k is its strength at full night. */
  addHalo(x, y, k, scale, d) {
    const obj = this.source(this.scene.add.image(x, y, 'halo').setScale(scale).setAlpha(0), d);
    this.glows.add({ obj, k, kind: 'halo' });
    return obj;
  }

  /** A torch post at world x, y (feet) with depth d: the post is world art, the flame and halo are lights. */
  addTorch(x, y, d) {
    const post = this.scene.add.image(x, y, 'torch-post').setOrigin(...this.postOrigin).setDepth(d);
    const flame = this.source(this.scene.add.image(x, y - 11, 'torch-flame', 'f0').setOrigin(3 / FLAME_W, (FLAME_H - 1) / FLAME_H), d + 0.1);
    this.glows.add({ obj: flame, k: 1, kind: 'flame', phase: ((Math.floor(x * 7 + y * 13) % FLAME_FRAMES) + FLAME_FRAMES) % FLAME_FRAMES });
    return [post, flame, this.addHalo(x, y, 0.34, 1, d - 0.1)];
  }

  /** The light buffer covers the camera's view; it is shown additively by the light camera. */
  ensureBuffer(w, h) {
    // keep a buffer at least this big: the texture may round its size (429 -> 430), so an exact match would rebuild
    // it (two framebuffers and a texture) on every frame; grow with headroom, shrink only when far too big
    if (this.buf && this.buf.width >= w && this.buf.height >= h && this.buf.width <= w * 1.5 + 64 && this.buf.height <= h * 1.5 + 64) return;
    this.buf?.destroy();
    w = Math.ceil(w / 32) * 32;
    h = Math.ceil(h / 32) * 32;
    this.buf = this.light(this.scene.add.renderTexture(0, 0, w, h).setOrigin(0).setBlendMode(Phaser.BlendModes.ADD));
  }

  /**
   * Redraw the light buffer: lights and occluders sorted by depth, painter's style. A light is drawn, an
   * occluder (a building sprite) erases whatever light it covers so far, so a torch or window behind a
   * building is hidden by it while lights in front of it are drawn later and stay.
   */
  drawLights(occluders) {
    const wv = this.main.worldView;
    this.ensureBuffer(Math.ceil(wv.width) + 2, Math.ceil(wv.height) + 2);
    const ox = Math.floor(wv.x), oy = Math.floor(wv.y);
    const pad = 80; // lights and buildings just off screen can still reach into the view
    const inView = (o) => o.x > ox - pad && o.x < ox + wv.width + pad && o.y > oy - pad && o.y < oy + wv.height + pad * 2;
    const items = [];
    for (const g of this.glows) if (g.obj.alpha > 0 && g.obj.visible && inView(g.obj)) items.push([g.obj.depth, 1, g.obj]); // hidden: in the fog
    for (const o of occluders) if (inView(o)) items.push([o.depth, 0, o]);
    items.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const buf = this.buf.setPosition(ox, oy).setVisible(true);
    buf.clear();
    for (const [, light, o] of items) {
      if (light) buf.draw([o], -ox, -oy);
      else buf.erase([o], -ox, -oy);
    }
    buf.render();
  }

  /** Grade the world for this hour; dt in real seconds for the flame flicker. */
  update(hour, dt, occluders = []) {
    const sky = skyAt(hour);
    this.night = sky.night;
    const w = this.weather; // { dim, desat, flash } from WeatherLayer: overcast skies, a lightning flash
    if (w) {
      sky.r = sky.r * (1 - w.dim) + w.flash;
      sky.g = sky.g * (1 - w.dim * 0.92) + w.flash;
      sky.b = sky.b * (1 - w.dim * 0.75) + w.flash * 1.1;
      sky.desat = Math.min(1, sky.desat + w.desat);
    }
    this.grade.colorMatrix.set(skyMatrix(sky));
    this.cam.setZoom(this.main.zoom);
    this.cam.setScroll(this.main.scrollX, this.main.scrollY);
    this.t += dt;
    const lit = Math.max(0, Math.min(1, (sky.night - 0.1) * 4)); // torches burn from dusk to dawn
    for (const g of this.glows) {
      if (!g.obj.scene) {
        this.glows.delete(g);
        continue;
      }
      if (g.kind === 'flame') {
        g.obj.setAlpha(lit);
        if (lit > 0) g.obj.setFrame(`f${(Math.floor(this.t * 10) + g.phase) % FLAME_FRAMES}`);
      } else if (g.kind === 'halo') g.obj.setAlpha(sky.night > 0.02 ? g.k * sky.night : 0);
      else g.obj.setAlpha(sky.night > 0.02 ? sky.night : 0);
    }
    if (sky.night > 0.02) this.drawLights(occluders);
    else this.buf?.setVisible(false);
  }
}
