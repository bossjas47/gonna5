import Phaser from 'phaser';
import { TILE_W, TILE_H, BLOCK_H } from '../rules/iso.js';

// Generates placeholder iso textures so the project runs with no art files.
// Replace with real sprites later (see the create-game-assets skill); keep the same keys and origins.
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create() {
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    const diamond = (g, y, color) => {
      g.fillStyle(color);
      g.fillPoints([{ x: hw, y }, { x: TILE_W, y: y + hh }, { x: hw, y: y + TILE_H }, { x: 0, y: y + hh }], true);
    };

    const make = (key, fn, w, h) => {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      fn(g);
      g.generateTexture(key, w, h);
      g.destroy();
    };

    // floor: diamond with a 4px dirt edge
    make('floor', (g) => {
      g.fillStyle(0x5a3f33);
      g.fillPoints([{ x: 0, y: hh }, { x: hw, y: TILE_H }, { x: TILE_W, y: hh }, { x: TILE_W, y: hh + 4 }, { x: hw, y: TILE_H + 4 }, { x: 0, y: hh + 4 }], true);
      diamond(g, 0, 0x4f8a4b);
    }, TILE_W, TILE_H + 4);

    make('water', (g) => diamond(g, 2, 0x2f6fa8), TILE_W, TILE_H + 4);

    // blocks of 1 and 2 levels: lit top, two shaded sides
    for (const z of [1, 2]) {
      const sh = z * BLOCK_H;
      make(`block${z}`, (g) => {
        g.fillStyle(0x6b6478);
        g.fillPoints([{ x: 0, y: hh }, { x: hw, y: TILE_H }, { x: hw, y: TILE_H + sh }, { x: 0, y: hh + sh }], true);
        g.fillStyle(0x4b4558);
        g.fillPoints([{ x: hw, y: TILE_H }, { x: TILE_W, y: hh }, { x: TILE_W, y: hh + sh }, { x: hw, y: TILE_H + sh }], true);
        diamond(g, 0, 0x9c93ad);
      }, TILE_W, TILE_H + sh);
    }

    // player placeholder: 12x20 figure, origin at the feet
    make('player', (g) => {
      g.fillStyle(0x000000, 0.35).fillEllipse(6, 18, 12, 4);
      g.fillStyle(0x3b5dc9).fillRect(2, 7, 8, 10);
      g.fillStyle(0xf4d1a6).fillRect(3, 1, 6, 6);
      g.fillStyle(0x1b1b2a).fillRect(6, 3, 2, 2);
    }, 12, 20);

    // tile cursor
    make('cursor', (g) => {
      g.lineStyle(1, 0xffffff, 0.9);
      g.strokePoints([{ x: hw, y: 0 }, { x: TILE_W - 1, y: hh }, { x: hw, y: TILE_H - 1 }, { x: 0, y: hh }], true);
    }, TILE_W, TILE_H);

    this.scene.start('play');
  }
}
