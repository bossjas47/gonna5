import Phaser from 'phaser';
import { tileToWorld, worldToTile, isoDepth } from '../rules/iso.js';
import { createWorld, stepWorld, tileAt } from '../rules/world.js';
import FxLayer from '../fx/FxLayer.js';
import * as coinSpin from 'pixelfx/fx/pickups/coin-spin';
import * as collectBurst from 'pixelfx/fx/pickups/collect-burst';

export default class PlayScene extends Phaser.Scene {
  constructor() {
    super('play');
  }

  init() {
    this.world = createWorld(); // fresh state on every (re)start
    this.registry.set('score', 0);
  }

  create() {
    const { map } = this.world;

    for (const t of map.tiles) {
      const p = tileToWorld(t.tx, t.ty, t.z);
      const key = t.kind === 'water' ? 'water' : t.z > 0 ? `block${t.z}` : 'floor';
      this.add.image(p.x, p.y, key).setOrigin(0.5, 0).setDepth(isoDepth(t.tx + 0.5, t.ty + 0.5, t.z) - 1000 * (t.z === 0));
    }

    this.player = this.add.image(0, 0, 'player').setOrigin(0.5, 1);
    this.cursorTile = this.add.image(0, 0, 'cursor').setOrigin(0.5, 0).setVisible(false).setDepth(-500);

    this.fx = new FxLayer(this);
    this.coinFx = new Map();
    for (const c of map.coins) {
      const p = tileToWorld(c.tx, c.ty);
      this.coinFx.set(c.id, this.fx.spawn(coinSpin, { x: p.x, y: p.y, seed: c.id + 1 }));
    }

    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT');
    this.input.on('pointermove', (ptr) => this.hover(ptr));

    const cam = this.cameras.main;
    const start = tileToWorld(this.world.player.tx, this.world.player.ty);
    cam.centerOn(start.x, start.y);
    cam.startFollow(this.player, true, 0.12, 0.12);

    if (!this.scene.isActive('hud')) this.scene.launch('hud');
  }

  hover(ptr) {
    const { tx, ty } = worldToTile(ptr.worldX, ptr.worldY);
    const t = tileAt(this.world.map, tx, ty);
    this.cursorTile.setVisible(!!t && t.kind === 'floor');
    if (t) {
      const p = tileToWorld(t.tx, t.ty);
      this.cursorTile.setPosition(p.x, p.y);
    }
  }

  update(_time, delta) {
    const k = this.keys;
    const dx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const dy = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);

    for (const e of stepWorld(this.world, { dx, dy }, delta / 1000)) {
      if (e.type === 'coin') {
        this.fx.remove(this.coinFx.get(e.coin.id));
        const p = tileToWorld(e.coin.tx, e.coin.ty);
        this.fx.spawn(collectBurst, { x: p.x, y: p.y });
        this.cameras.main.shake(80, 0.004);
      }
    }

    const pl = this.world.player;
    const p = tileToWorld(pl.tx, pl.ty);
    this.player.setPosition(p.x, p.y).setFlipX(pl.facing < 0).setDepth(isoDepth(pl.tx, pl.ty, 0.5));

    if (this.registry.get('score') !== this.world.score) this.registry.set('score', this.world.score);
    this.fx.update(delta);
  }
}
