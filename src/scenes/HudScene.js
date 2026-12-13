import Phaser from 'phaser';

export default class HudScene extends Phaser.Scene {
  constructor() {
    super('hud');
  }

  create() {
    const style = { fontFamily: 'monospace', fontSize: '10px', color: '#ffffff' };
    this.scoreText = this.add.text(6, 6, `Coins: ${this.registry.get('score') ?? 0}`, style);
    this.add.text(6, this.scale.height - 14, 'WASD / Arrows: move', { ...style, color: '#9c93ad' });

    const onScore = (_parent, value) => this.scoreText.setText(`Coins: ${value}`);
    this.registry.events.on('changedata-score', onScore);
    this.events.once('shutdown', () => this.registry.events.off('changedata-score', onScore));
  }
}
