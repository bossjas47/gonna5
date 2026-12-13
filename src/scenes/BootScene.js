import Phaser from 'phaser';
import { TILE_W, TILE_H } from '../rules/iso.js';

// Placeholder art for buildings and people, generated at boot, in muted colours that sit on the dark
// pixelfx terrain (src/terrain/). Keep keys and origins when replacing: origin (0.5, 1) at the base;
// flat tiles such as the farm: origin (0.5, 0) at the diamond's top vertex.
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
    // ground, trees, rocks and bushes are painted with pixelfx (src/terrain/)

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
    make('b-house', 32, 32, (g) => box(g, 16, 0x7a6a55, 0x4e2620, 8));
    make('b-hall', 32, 40, (g) => {
      g.translateCanvas(0, 8);
      box(g, 24, 0x8c8474, 0x2c3a52, 12);
      g.fillStyle(0x3a2a1e).fillRect(16, -6, 1, 12);
      g.fillStyle(0xb89a3a).fillRect(17, -6, 6, 4);
    });
    make('b-market', 32, 32, (g) => {
      box(g, 20, 0x6e5a40, 0x6e5f2c, 5);
      g.fillStyle(0x9a9078);
      for (let x = 8; x < 26; x += 4) g.fillRect(x, 13, 2, 2);
    });
    make('b-farm', TILE_W, TILE_H, (g) => {
      diamond(g, 0, 0x2e2418);
      g.lineStyle(1, 0x55502c);
      for (let i = 4; i < 16; i += 4) g.lineBetween(i, hh + i / 2 - 2, i + 12, hh + i / 2 + 4 - 2);
    });
    make('b-site', 32, 32, (g) => {
      g.fillStyle(0x000000, 0.2).fillEllipse(16, 30, 22, 6);
      g.lineStyle(1, 0x5a4630);
      g.strokeRect(8, 16, 16, 14);
      g.lineBetween(8, 16, 24, 30);
      g.lineBetween(24, 16, 8, 30);
    });

    make('villager', 6, 10, (g) => {
      g.fillStyle(0x000000, 0.3).fillEllipse(3, 9, 6, 2);
      g.fillStyle(0x4a4258).fillRect(1, 4, 4, 5);
      g.fillStyle(0xb8977a).fillRect(1, 0, 4, 4);
    });
    make('carry', 3, 3, (g) => g.fillStyle(0xffffff).fillRect(0, 0, 3, 3));

    this.scene.start('play');
  }
}
