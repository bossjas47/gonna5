import Phaser from 'phaser';
import { VIEW_W, VIEW_H } from './rules/iso.js';
import BootScene from './scenes/BootScene.js';
import PlayScene from './scenes/PlayScene.js';
import HudScene from './scenes/HudScene.js';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: '#14121c',
  pixelArt: true, // crisp pixels + roundPixels
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, PlayScene, HudScene], // later = drawn on top
});

Object.assign(window, { game }); // smoke test + console debugging
