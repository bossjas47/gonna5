import Phaser from 'phaser';
import BootScene from './scenes/BootScene.js';
import PlayScene from './scenes/PlayScene.js';
import './ui/ui.css';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#10223a',
  pixelArt: true, // crisp pixels + roundPixels; the camera zooms in whole steps
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [BootScene, PlayScene],
});

Object.assign(window, { game }); // smoke test + console debugging
