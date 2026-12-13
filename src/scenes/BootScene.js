import Phaser from 'phaser';
import { TILE_W, TILE_H } from '../rules/iso.js';

// Placeholder art generated at boot so the project runs with no image files.
// Ground tiles move to pixelfx-painted terrain later (docs/features/terrain-art); keep keys and origins:
//   ground tiles: origin (0.5, 0) at the diamond's top vertex · objects and people: origin (0.5, 1) at the base.
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create() {
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    const make = (key, w, h, fn) => {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      fn(g);
      g.generateTexture(key, w, h);
      g.destroy();
    };
    const diamond = (g, y, color, alpha = 1) => {
      g.fillStyle(color, alpha);
      g.fillPoints([{ x: hw, y }, { x: TILE_W, y: y + hh }, { x: hw, y: y + TILE_H }, { x: 0, y: y + hh }], true);
    };
    const ground = (key, top, side, speckle) =>
      make(key, TILE_W, TILE_H + 3, (g) => {
        g.fillStyle(side);
        g.fillPoints([{ x: 0, y: hh }, { x: hw, y: TILE_H }, { x: TILE_W, y: hh }, { x: TILE_W, y: hh + 3 }, { x: hw, y: TILE_H + 3 }, { x: 0, y: hh + 3 }], true);
        diamond(g, 0, top);
        g.fillStyle(speckle);
        for (const [x, y] of [[10, 6], [20, 9], [15, 4], [22, 6], [12, 10]]) g.fillRect(x, y, 1, 1);
      });

    ground('t-grass', 0x5b9a4e, 0x6b4a35, 0x77b862);
    ground('t-forest', 0x3f7a42, 0x5a3f2e, 0x4f9150);
    ground('t-sand', 0xd8c48a, 0xa88b5a, 0xe9d9a6);
    ground('t-stone', 0x8a8478, 0x5e584f, 0xa39d90);
    make('t-water', TILE_W, TILE_H + 3, (g) => {
      diamond(g, 2, 0x2b5f96);
      g.fillStyle(0x4f86c0);
      g.fillRect(9, 8, 4, 1);
      g.fillRect(19, 11, 3, 1);
    });

    make('tree', 16, 22, (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(8, 20, 12, 4);
      g.fillStyle(0x5a3a22).fillRect(7, 13, 2, 7);
      g.fillStyle(0x1f4d2b).fillCircle(8, 9, 7);
      g.fillStyle(0x2f6e37).fillCircle(7, 8, 5);
      g.fillStyle(0x4c9a4a).fillCircle(6, 6, 2);
    });
    make('rock', 18, 14, (g) => {
      g.fillStyle(0x000000, 0.25).fillEllipse(9, 12, 16, 4);
      g.fillStyle(0x5c5750).fillEllipse(9, 8, 16, 10);
      g.fillStyle(0x8d877c).fillEllipse(8, 6, 12, 7);
      g.fillStyle(0xb4aea2).fillRect(5, 4, 3, 1);
    });
    make('bush', 10, 8, (g) => {
      g.fillStyle(0x2f6e37).fillEllipse(5, 5, 10, 6);
      g.fillStyle(0xd23b4a);
      for (const [x, y] of [[3, 4], [6, 3], [7, 6], [4, 6]]) g.fillRect(x, y, 1, 1);
    });

    // buildings: a box with a lit left wall, a dark right wall and a roof
    const box = (g, w, wall, roof, roofH, ox = 0) => {
      const cx = 16 + ox;
      const base = 30;
      const half = w / 2;
      g.fillStyle(0x000000, 0.25).fillEllipse(cx, base, w + 6, 6);
      g.fillStyle(wall).fillRect(cx - half, base - 12, half, 12);
      g.fillStyle(Phaser.Display.Color.ValueToColor(wall).darken(25).color).fillRect(cx, base - 12, half, 12);
      g.fillStyle(roof).fillTriangle(cx - half - 2, base - 12, cx + half + 2, base - 12, cx, base - 12 - roofH);
      g.fillStyle(0x3a2a1e).fillRect(cx - 2, base - 6, 4, 6);
    };
    make('b-house', 32, 32, (g) => box(g, 16, 0xc9a77c, 0x9c3b2f, 8));
    make('b-hall', 32, 40, (g) => {
      g.translateCanvas(0, 8);
      box(g, 24, 0xd9cdb5, 0x3b5d9c, 12);
      g.fillStyle(0x3a2a1e).fillRect(16, -6, 1, 12);
      g.fillStyle(0xe8c547).fillRect(17, -6, 6, 4);
    });
    make('b-market', 32, 32, (g) => {
      box(g, 20, 0xb08c5b, 0xd9c24a, 5);
      g.fillStyle(0xffffff);
      for (let x = 8; x < 26; x += 4) g.fillRect(x, 13, 2, 2);
    });
    make('b-farm', TILE_W, TILE_H, (g) => {
      diamond(g, 0, 0x8a6a3c);
      g.lineStyle(1, 0xc8b04a);
      for (let i = 4; i < 16; i += 4) g.lineBetween(i, hh + i / 2 - 2, i + 12, hh + i / 2 + 4 - 2);
    });
    make('b-site', 32, 32, (g) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(16, 30, 22, 6);
      g.lineStyle(1, 0x8a6a3c);
      g.strokeRect(8, 16, 16, 14);
      g.lineBetween(8, 16, 24, 30);
      g.lineBetween(24, 16, 8, 30);
    });

    make('villager', 6, 10, (g) => {
      g.fillStyle(0x000000, 0.3).fillEllipse(3, 9, 6, 2);
      g.fillStyle(0x6a5acd).fillRect(1, 4, 4, 5);
      g.fillStyle(0xf1c9a0).fillRect(1, 0, 4, 4);
    });
    make('carry', 3, 3, (g) => g.fillStyle(0xffffff).fillRect(0, 0, 3, 3));

    this.scene.start('play');
  }
}
