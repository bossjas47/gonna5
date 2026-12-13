import Phaser from 'phaser';

// Placeholder art for people, generated at boot in muted colours. Terrain, props and buildings are painted
// with pixelfx (src/terrain/, src/art/). Keep keys and origins when replacing: origin (0.5, 1) at the feet.
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create() {
    const make = (key, w, h, fn) => {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      fn(g);
      g.generateTexture(key, w, h);
      g.destroy();
    };
    // ground, trees, rocks and bushes are painted with pixelfx (src/terrain/)

    // buildings are painted with pixelfx (src/art/buildings.js)

    make('villager', 6, 10, (g) => {
      g.fillStyle(0x000000, 0.3).fillEllipse(3, 9, 6, 2);
      g.fillStyle(0x4a4258).fillRect(1, 4, 4, 5);
      g.fillStyle(0xb8977a).fillRect(1, 0, 4, 4);
    });
    make('carry', 3, 3, (g) => g.fillStyle(0xffffff).fillRect(0, 0, 3, 3));

    this.scene.start('play');
  }
}
