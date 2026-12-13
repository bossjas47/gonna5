import Phaser from 'phaser';
import { showLogin } from '../ui/login.js';

// Every texture is painted in code with pixelfx: terrain and props (src/terrain/), buildings and villagers
// (src/art/). PlayScene builds them as canvas textures. Boot shows the login and room screen, then hands the
// session (offline, or an online room with its rebuilt world) to play. A map in the URL (?seed, ?size, ?cities,
// ?offline) skips the screen and plays offline at once, for tests and screenshots.
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create() {
    const q = new URLSearchParams(location.search);
    if (['seed', 'size', 'cities', 'offline'].some((k) => q.has(k))) return this.scene.start('play', { online: false });
    showLogin().then((session) => this.scene.start('play', session));
  }
}
