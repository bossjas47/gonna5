import Phaser from 'phaser';

// Every texture is painted in code with pixelfx: terrain and props (src/terrain/), buildings and villagers
// (src/art/). PlayScene builds them as canvas textures; boot only hands over to it.
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create() {
    this.scene.start('play');
  }
}
