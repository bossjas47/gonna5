import Phaser from 'phaser';
import { tileToWorld, worldToTile, isoDepth, TILE_W, TILE_H } from '../rules/iso.js';
import { T, idx } from '../rules/mapgen.js';
import { createWorld, stepWorld, drainEvents, territory, cityStats, BUILDINGS } from '../rules/city.js';
import FxLayer from '../fx/FxLayer.js';
import TerrainLayer from './TerrainLayer.js';
import { makeProps, VARIANTS } from '../terrain/props.js';
import { makeBuildings, HOUSE_VARIANTS } from '../art/buildings.js';
import { BG } from '../terrain/palette.js';
import { createUi } from '../ui/ui.js';
import { PAL } from 'pixelfx';
import * as poof from 'pixelfx/fx/spawn/poof';
import * as heal from 'pixelfx/fx/holy/heal';
import * as sunburst from 'pixelfx/fx/holy/sunburst';
import * as soulRise from 'pixelfx/fx/spawn/soul-rise';

const GROUND_DEPTH = -1e6;
const BANNER_COLORS = [0x3fa7d6, 0xe0564f, 0xe8c547, 0x7bc96f, 0xb57edc, 0xf08a3c];
const JOB_COLORS = { wood: 0x8b5a2b, stone: 0xa0a0a0, food: 0xd23b4a, build: 0xe8c547, idle: 0x6a5acd };
// effects toned for the dark scene: smoke-grey dust instead of white puffs, dimmer glows
const EVENT_FX = {
  built: [poof, { palette: PAL.smoke, light: 0.2 }],
  birth: [heal, { light: 0.4 }],
  levelup: [sunburst, { light: 0.6 }],
  death: [soulRise, { light: 0.4 }],
};

export default class PlayScene extends Phaser.Scene {
  constructor() {
    super('play');
  }

  init() {
    const q = new URLSearchParams(location.search);
    this.seed = Number(q.get('seed')) || (Date.now() % 100000);
    this.world = createWorld({ seed: this.seed });
    this.speed = 1;
    this.selected = null;
  }

  create() {
    const { map } = this.world;
    this.cameras.main.setBackgroundColor(BG);
    this.terrain = new TerrainLayer(this, map, GROUND_DEPTH);
    this.makePropTextures();
    this.makeBuildingTextures();
    this.props = new Map(); // tile index -> [tree / rock / bush sprites]
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) this.drawProps(x, y);
    }

    this.zone = this.add.graphics().setDepth(GROUND_DEPTH + 1e5);
    this.zoneLevel = -1;
    this.buildingSprites = new Map();
    this.people = new Map();
    this.fx = new FxLayer(this);

    this.ui = createUi({
      onSpeed: (s) => (this.speed = s),
      onClose: () => (this.selected = null),
      onOpenCity: () => this.selectCity(this.world.cities[0]),
    });
    this.ui.setSeed(this.seed);

    this.setupCamera();
    this.selectCity(this.world.cities[0]);
    this.uiTimer = 0;
    this.events.once('shutdown', () => this.ui.destroy());
  }

  // ---------------------------------------------------------------- map drawing

  makePropTextures() {
    for (const [key, p] of Object.entries(makeProps())) {
      const k = `p-${key}`;
      if (this.textures.exists(k)) this.textures.remove(k);
      this.textures.createCanvas(k, p.w, p.h).context.putImageData(new ImageData(p.rgba, p.w, p.h), 0, 0);
      this.textures.get(k).refresh();
      this.propOrigin ??= {};
      this.propOrigin[k] = [p.ox / p.w, p.oy / p.h];
    }
  }

  makeBuildingTextures() {
    this.artOrigin ??= {};
    for (const [key, b] of Object.entries(makeBuildings())) {
      const k = `b-${key}`;
      if (this.textures.exists(k)) this.textures.remove(k);
      this.textures.createCanvas(k, b.w, b.h).context.putImageData(new ImageData(b.rgba, b.w, b.h), 0, 0);
      this.textures.get(k).refresh();
      this.artOrigin[k] = [b.ox / b.w, b.oy / b.h];
    }
  }

  /** Texture key for a building: a house picks one of its variants, a site shows its build stage. */
  buildingKey(b) {
    if (!b.done) return `b-site${Math.min(2, Math.floor((b.progress / BUILDINGS[b.type].buildTime) * 3))}`;
    if (b.type === 'house') return `b-house${((b.x * 31 + b.y * 17) >>> 0) % HOUSE_VARIANTS}`;
    return `b-${b.type}`;
  }

  /** Trees, rocks and berry bushes standing on tile (x, y). Forest tiles get one or two trees. */
  drawProps(x, y) {
    const { map } = this.world;
    const i = idx(map, x, y);
    for (const s of this.props.get(i) ?? []) s.destroy();
    this.props.delete(i);
    const t = map.tile[i];
    const h = (n) => ((x * 73856093) ^ (y * 19349663) ^ (n * 83492791)) >>> 0;
    const spots = [];
    if (t === T.FOREST && map.amount[i] > 0) {
      spots.push(['tree', -4, 1, 0]);
      if (h(9) % 3) spots.push(['tree', 5, -2, 1]);
    } else if (t === T.STONE && map.amount[i] > 0) spots.push(['rock', 0, 0, 0]);
    else if (map.berries[i] > 0) spots.push(['bush', 0, 0, 0]);
    if (!spots.length) return;
    const c = tileToWorld(x + 0.5, y + 0.5);
    const list = spots.map(([kind, dx, dy, n]) => {
      const key = `p-${kind}${h(n) % VARIANTS[kind]}`;
      const [ox, oy] = this.propOrigin[key];
      // jitter and mirror each prop so fields of trees and boulders don't read as a grid
      const jx = (h(n + 3) % 7) - 3;
      const jy = (h(n + 5) % 3) - 1;
      return this.add
        .image(c.x + dx + jx, c.y + dy + jy + 2, key)
        .setOrigin(ox, oy)
        .setFlipX(h(n + 7) % 2 === 0)
        .setDepth(isoDepth(x + 0.5, y + 0.5) + (dy + jy) * 0.1);
    });
    this.props.set(i, list);
  }

  drawZone(city) {
    const color = BANNER_COLORS[city.banner];
    const tiles = territory(this.world, city);
    const inside = new Set(tiles.map(({ x, y }) => `${x},${y}`));
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    this.zone.clear();
    this.zone.fillStyle(color, 0.1);
    this.zone.lineStyle(1, color, 0.5);
    for (const { x, y } of tiles) {
      const p = tileToWorld(x, y);
      const top = { x: p.x, y: p.y };
      const right = { x: p.x + hw, y: p.y + hh };
      const bottom = { x: p.x, y: p.y + TILE_H };
      const left = { x: p.x - hw, y: p.y + hh };
      this.zone.fillPoints([top, right, bottom, left], true);
      // border where the neighbour is outside the territory
      if (!inside.has(`${x},${y - 1}`)) this.zone.lineBetween(top.x, top.y, right.x, right.y);
      if (!inside.has(`${x + 1},${y}`)) this.zone.lineBetween(right.x, right.y, bottom.x, bottom.y);
      if (!inside.has(`${x},${y + 1}`)) this.zone.lineBetween(bottom.x, bottom.y, left.x, left.y);
      if (!inside.has(`${x - 1},${y}`)) this.zone.lineBetween(left.x, left.y, top.x, top.y);
    }
    this.zoneLevel = city.level;
  }

  syncBuildings() {
    for (const city of this.world.cities) {
      for (const b of city.buildings) {
        const key = this.buildingKey(b);
        let s = this.buildingSprites.get(b.id);
        if (s && s.texture.key === key) continue;
        if (s) s.destroy();
        const p = tileToWorld(b.x + 0.5, b.y + 0.5);
        const [ox, oy] = this.artOrigin[key];
        const flat = b.type === 'farm' && b.done;
        s = this.add
          .image(p.x, p.y, key)
          .setOrigin(ox, oy)
          .setDepth(flat ? GROUND_DEPTH + 2e5 : isoDepth(b.x + 0.5, b.y + 0.5));
        this.buildingSprites.set(b.id, s);
      }
    }
  }

  syncPeople() {
    const seen = new Set();
    for (const v of this.world.villagers) {
      seen.add(v.id);
      let s = this.people.get(v.id);
      if (!s) {
        s = { body: this.add.image(0, 0, 'villager').setOrigin(0.5, 1), load: this.add.image(0, 0, 'carry').setOrigin(0.5, 1) };
        this.people.set(v.id, s);
      }
      const p = tileToWorld(v.x, v.y);
      const d = isoDepth(v.x, v.y) + 1;
      s.body.setPosition(p.x, p.y).setDepth(d);
      s.load.setVisible(!!v.carry).setPosition(p.x, p.y - 10).setDepth(d);
      if (v.carry) s.load.setTint(JOB_COLORS[v.carry.kind]);
    }
    for (const [id, s] of this.people) {
      if (seen.has(id)) continue;
      s.body.destroy();
      s.load.destroy();
      this.people.delete(id);
    }
  }

  // ---------------------------------------------------------------- camera and input

  setupCamera() {
    const cam = this.cameras.main;
    const hall = this.world.cities[0].hall;
    const p = tileToWorld(hall.x + 0.5, hall.y + 0.5);
    cam.setZoom(this.scale.width < 700 ? 2 : 3);
    cam.centerOn(p.x, p.y);

    let drag = null;
    this.input.on('pointerdown', (ptr) => {
      drag = { x: ptr.x, y: ptr.y, sx: cam.scrollX, sy: cam.scrollY, moved: false };
    });
    this.input.on('pointermove', (ptr) => {
      if (!drag || !ptr.isDown) return;
      const dx = ptr.x - drag.x;
      const dy = ptr.y - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      cam.setScroll(drag.sx - dx / cam.zoom, drag.sy - dy / cam.zoom);
    });
    this.input.on('pointerup', (ptr) => {
      if (drag && !drag.moved) this.clickAt(ptr.worldX, ptr.worldY);
      drag = null;
    });
    this.input.on('wheel', (_p, _o, _dx, dy) => {
      const z = Phaser.Math.Clamp(cam.zoom + (dy > 0 ? -1 : 1), 1, 5);
      cam.setZoom(z);
    });
  }

  clickAt(wx, wy) {
    const { tx, ty } = worldToTile(wx, wy);
    const x = Math.floor(tx);
    const y = Math.floor(ty);
    for (const city of this.world.cities) {
      const inside = territory(this.world, city).some((t) => t.x === x && t.y === y);
      if (inside) return this.selectCity(city);
    }
  }

  selectCity(city) {
    this.selected = city;
    this.ui.openCity(cityStats(this.world, city));
  }

  // ---------------------------------------------------------------- loop

  update(_time, delta) {
    stepWorld(this.world, (delta / 1000) * this.speed);

    for (const { x, y } of this.world.tileChanges.splice(0)) {
      this.terrain.updateTile(x, y);
      this.drawProps(x, y);
    }
    const city = this.world.cities[0];
    if (city.level !== this.zoneLevel) this.drawZone(city);
    this.syncBuildings();
    this.syncPeople();

    for (const e of drainEvents(this.world)) {
      this.ui.toast(e);
      const fx = EVENT_FX[e.type];
      if (fx) {
        const p = tileToWorld(e.x + 0.5, e.y + 0.5);
        this.fx.spawn(fx[0], { x: p.x, y: p.y, ...fx[1] });
      }
      if (e.type === 'levelup') this.cameras.main.shake(200, 0.004);
    }
    this.fx.update(delta);

    // the sim changes every tick (jobs, carried loads), so the panel refreshes at a fixed 4 Hz
    this.uiTimer -= delta;
    if (this.uiTimer <= 0) {
      this.uiTimer = 250;
      this.ui.setDay(this.world.day);
      if (this.selected) this.ui.updateCity(cityStats(this.world, this.selected));
    }
  }
}
