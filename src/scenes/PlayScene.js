import Phaser from 'phaser';
import { tileToWorld, worldToTile, isoDepth, TILE_W, TILE_H } from '../rules/iso.js';
import { T, idx, ORE_KINDS } from '../rules/mapgen.js';
import { createWorld, stepWorld, drainEvents, territory, cityStats, clock, isChild, isElder, BUILDINGS, FOREST, DAY, placeBlock, footprint, buildMenu } from '../rules/city.js';
import { applyCommand } from '../rules/commands.js';
import { roadBlock } from '../rules/roads.js';
import { crownKing, kingOf, kingStats, kingHp } from '../rules/king.js';
import { kitOf } from '../rules/races.js';
import { createKingHud } from '../ui/kinghud.js';
import FxLayer from '../fx/FxLayer.js';
import DungeonView, { RACE_FX, RACE_SCALE, statusTint } from './DungeonView.js';

// a running buff shows on the king (the first that matches)
const BUFF_TINT = [['wyrm', 0xffb070], ['bloodrite', 0xff6a6a], ['blaze', 0xffa860], ['iceskin', 0xb8e8ff], ['mountain', 0xc8b8a0], ['scales', 0xffe090], ['fury', 0xff9a8a]];
import TerrainLayer from './TerrainLayer.js';
import FogLayer from './FogLayer.js';
import Minimap from './Minimap.js';
import { fogOf, fogAt, revealAll, knownBuildings, explored, VISIBLE, UNSEEN } from '../rules/fog.js';
import { CHUNK } from '../terrain/bake.js';
import DayNight from './DayNight.js';
import WeatherLayer from './WeatherLayer.js';
import { seasonOf, weatherToday, seasonStats } from '../rules/seasons.js';
import { lookKey } from '../terrain/shader.js';
import { torchSpots } from '../art/torches.js';
import { makeProps, VARIANTS, snowCap } from '../terrain/props.js';
import { makeBuildings, makePens, penKey, campKey, HOUSE_VARIANTS, CROP_STAGES } from '../art/buildings.js';
import { tierOf, TIERED } from '../art/tiers.js';
import { makeAnimals, animalKey, AW, AH, AFOOT, ACOLS } from '../art/animals.js';
import { isYoungAnimal } from '../rules/animals.js';
import { unitMembers, soldiersOf } from '../rules/military.js';
import { makeVillagers, makeKings, kingSheetKey, sheetKey, FW, FH, FOOT, NCOLS, COLS, JOB_KEYS, CHILD, MERCHANT, MULE, BANDIT, VARIANTS as PERSON_VARIANTS, LEADER } from '../art/villagers.js';
import { BG } from '../terrain/palette.js';
import { createUi } from '../ui/ui.js';
import { PAL } from 'pixelfx';
import * as poof from 'pixelfx/fx/spawn/poof';
import * as heal from 'pixelfx/fx/holy/heal';
import * as sunburst from 'pixelfx/fx/holy/sunburst';
import * as fireworkBurst from 'pixelfx/fx/explosions/firework-burst';
import * as soulRise from 'pixelfx/fx/spawn/soul-rise';
import * as coinDrop from 'pixelfx/fx/spawn/coin-drop';
import * as collectBurst from 'pixelfx/fx/pickups/collect-burst';
import * as muzzle from 'pixelfx/fx/projectiles/muzzle-pistol';
import { makeShips, shipKey, SHIP_COLS } from '../art/ships.js';
import * as swordSlash from 'pixelfx/fx/melee/sword-slash';
import * as houseFire from '../fx/house-fire.js';
import * as swimStroke from '../fx/swim-stroke.js';
import { Sfx } from '../audio/sfx.js';
import SoundScape from './SoundScape.js';
import { FLAME_FRAMES } from '../art/lights.js';

/** Camera zoom steps (wheel, and pinch snaps to the nearest on release); 0.5 shows a wide area. */
const ZOOMS = [0.5, 1, 2, 3, 4, 5];
const GROUND_DEPTH = -1e6;
const TICK = 0.1; // rules/city.js: one sim step
const WALL_TOP = { wall: 13, tower: 24 }; // px a guard stands above the ground on each piece (buildings.js heights)
const BANNER_COLORS = [0x3fa7d6, 0xe0564f, 0xe8c547, 0x7bc96f, 0xb57edc, 0xf08a3c];
// effects toned for the dark scene: smoke-grey dust instead of white puffs, dimmer glows
const CROP = { days: 1.5, at: [0.12, 0.3, 0.55, 0.75] }; // a field's growth cycle in in-game days; where stages 1..4 begin
const CHAFF = ['#1d1506', '#33270c', '#4f3c13', '#6e561c', '#8f7228', '#b2913a', '#d2b256', '#efd98a'];

const EVENT_FX = {
  built: [poof, { palette: PAL.smoke, light: 0.2 }],
  birth: [heal, { light: 0.4 }],
  levelup: [sunburst, { light: 0.6 }],
  festival: [fireworkBurst, { light: 0.3 }], // fireworks over the hall
  death: [soulRise, { light: 0.4 }],
  trade: [coinDrop, { light: 0.4 }],
  gold: [collectBurst, { palette: ['#1f1404', '#3a2606', '#6b480c', '#a07116', '#d3a128', '#f4d65e', '#fff2b0', '#ffffff'], light: 0.5 }], // a miner strikes gold
};

// hard times (rules/events.js)
const SICK_TINT = 0x8cc068;
const HARD_TINT = { burning: 0xe0a080, fire: 0x5a4a44, flood: 0x7a90b8, flooded: 0x8aa8d8, parched: 0xd8c088 };

export default class PlayScene extends Phaser.Scene {
  constructor() {
    super('play');
  }

  init(data = {}) {
    const q = new URLSearchParams(location.search);
    this.net = data.online ? data : null; // an online room (net/session.js), or null offline
    this.kingMode = false;
    this.seed = Number(q.get('seed')) || (Date.now() % 100000);
    // ?size=N: map side in tiles (2000 by default; under 256 it is the old single island)
    // ?cities=N: player towns on the map (the others stand in for other players until multiplayer); 7 by default
    // ?fog=0: no fog of war
    const size = Math.max(32, Math.min(2000, Number(q.get('size')) || 2000));
    const cities = Math.max(1, Math.min(7, Number(q.get('cities')) || (size >= 256 ? 7 : 2)));
    if (this.net) {
      this.world = this.net.world;
      this.seed = this.world.seed;
      this.me = this.net.myTown();
    } else {
      this.world = createWorld({ seed: this.seed, w: size, h: size, cities });
      this.me = this.world.cities[0];
      crownKing(this.world, this.me, data.name ?? 'ราชา', data.race ?? 'giant'); // offline: the first town's king is ours
    }
    this.myP = this.me.player ?? 0;
    fogOf(this.world, this.me);
    if (q.get('fog') === '0') revealAll(this.world, this.me);
    this.speed = 1;
    this.selected = null;
    this.picked = new Set(); // soldier ids picked for orders
    this.pickedShips = new Set(); // ship ids picked for orders
    this.shipPending = null; // a ship order waiting for map taps: 'move', 'patrol', 'guard', 'land'
    this.shipRoute = [];
    this.selectMode = false; // drag boxes pick soldiers instead of panning
    this.buildCity = null; // the town the build bar builds in (null: closed)
    this.buildType = null; // the building being placed
    this.ghost = null; // { x, y, why } the footprint under the pointer
    this.pending = null; // waiting for map taps: 'patrol' or 'scatter'
    this.route = [];
    this.radius = 5;
  }

  create() {
    const { map } = this.world;
    this.cameras.main.setBackgroundColor(BG);
    this.dayNight = new DayNight(this); // first: it hides every later object from the light camera
    this.props = new Map(); // tile index -> [tree / rock / bush sprites], only on baked chunks
    this.terrain = new TerrainLayer(this, map, GROUND_DEPTH, (x0, y0, x1, y1) => explored(this.world, this.me, x0, y0, x1, y1), {
      ready: (c) => this.eachTile(c, (x, y) => this.drawProps(x, y)), // props come with their ground
      drop: (c) => this.eachTile(c, (x, y) => this.clearProps(x, y)),
    });
    this.fog = new FogLayer(this, this.world, this.me, 9e6);
    this.look = this.seasonLook();
    this.terrain.setLook(this.look);
    this.makePropTextures(this.look);
    this.weather = new WeatherLayer(this, this.dayNight, 8.9e6); // under the fog
    this.makeBuildingTextures();
    if (this.look.snow) this.snowBuildings(this.look); // a game that starts in winter
    this.makeVillagerTextures();
    this.makeAnimalTextures();
    this.makeShipTextures();
    this.shipSprites = new Map(); // ship id -> { img, t }

    this.zone = this.add.graphics().setDepth(GROUND_DEPTH + 1e5);
    this.zoneLevel = -1;
    this.buildingSprites = new Map();
    this.people = new Map();
    this.beasts = new Map(); // animal id -> sprite
    this.faded = new Set(); // trees made see-through
    this.fx = new FxLayer(this, undefined, undefined, (view) => this.dayNight.light(view)); // effects glow at night
    this.nightBits = new Map(); // building id -> lit windows, halos and torches

    this.marks = this.add.graphics().setDepth(GROUND_DEPTH + 3e5); // selection rings and patrol points, on the ground
    this.box = this.add.graphics().setDepth(1e7); // the drag box, over everything
    this.sfx = new Sfx(); // synthesized sounds: the browser lets them start on the first tap or key
    this.audio = new SoundScape(this, this.sfx);
    const unlock = () => this.sfx.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    this.events.once('shutdown', () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); });
    this.ui = createUi({
      soundOn: this.sfx.on,
      onSound: (on) => this.sfx.setOn(on),
      onSpeed: (s) => { if (!this.net) this.speed = s; }, // offline only: online time is fixed at 1x
      onClose: () => (this.selected = null),
      onOpenCity: () => this.selectCity(this.me),
      onDraft: (d) => this.exec({ c: 'draft', city: this.me.id, ...d }),
      onPickUnit: (level, i) => {
        const city = this.me;
        this.pick(level === 'all' ? soldiersOf(this.world, city).map((v) => v.id) : unitMembers(city, level, i));
      },
      onOrder: (kind, opts) => this.order(kind, opts),
      onSelectMode: (on) => (this.selectMode = on),
      onClearSelection: () => this.pick([]),
      onNavy: (act, a, b) => this.navyAction(act, a, b),
      onShipOrder: (kind, opts) => this.shipOrder(kind, opts),
      onDiplo: (act, id, arg) => this.diplo(act, id, arg),
      onGovern: (cmd) => this.exec({ ...cmd, city: this.me.id }),
      onBuild: (act, arg) => this.buildAction(act, arg),
      onKing: () => this.setKingMode(!this.kingMode),
    });
    this.ui.setSeed(this.seed);
    this.makeKingTextures();
    this.kingSprites = new Map(); // king id -> { body, bar, x, y, swing }
    this.dview = new DungeonView(this); // gates, dungeons, monsters (rules/dungeon.js)
    this.aimG = this.add.graphics().setDepth(-3e4); // a dragged skill's aim, on the floor
    this.aiming = null;
    this.hud = createKingHud({
      stick: (x, y) => { this.stick = [x, y]; },
      attack: (on) => { this.touchAtk = on; },
      cast: (slot, d) => this.castAt(slot, d),
      aim: (slot, d) => { this.aiming = slot < 0 ? null : { slot, d }; },
      stat: (stat) => this.exec({ c: 'kstat', stat }),
      gate: () => this.exec({ c: 'kgate' }),
    });
    this.keys = new Set();
    this.stick = [0, 0];
    this.touchAtk = false;
    this.mouseAtk = false;
    this.kinSent = '';
    const down = (e) => {
      if (e.target.closest?.('input, textarea')) return;
      const k = e.key.toLowerCase();
      if (k === 'k') return this.setKingMode(!this.kingMode);
      if (!this.kingMode) return;
      if (k >= '1' && k <= '5') return this.castAt(Number(k) - 1, 'mouse');
      if (k === 'e') return this.exec({ c: 'kgate' });
      if (k === 'c') return this.hud.toggleStats();
      this.keys.add(k === ' ' ? 'space' : k);
    };
    const up = (e) => this.keys.delete(e.key === ' ' ? 'space' : e.key.toLowerCase());
    const blur = () => this.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    if (this.net) this.bindNet();
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      this.hud.destroy();
    });

    this.setupCamera();
    this.minimap = new Minimap(this.ui.minimap, this.world, this.me, (x, y) => this.cameras.main.centerOn(x, y));
    this.terrain.update(this.view(), Infinity); // the home ground, all at once before the first frame
    this.selectCity(this.me);
    this.uiTimer = 0;
    this.events.once('shutdown', () => this.ui.destroy());
  }

  // ---------------------------------------------------------------- map drawing

  /**
   * The land's look for the season (terrain/shader.js LOOK): which season, and how deep the snow lies. Snow
   * settles over the first days of winter and is gone by the second day of spring.
   */
  seasonLook() {
    const s = seasonOf(this.world);
    const snow = s.index === 3 ? [0.35, 0.55, 0.75][Math.min(2, s.day - 1)] : s.index === 0 && s.day === 1 ? 0.3 : 0;
    return { season: s.index, snow };
  }

  /** Prop textures for a season: drawn into the same canvases, so every tree on the map changes with them. */
  makePropTextures(look) {
    for (const [key, p] of Object.entries(makeProps(look))) {
      const k = `p-${key}`;
      const tex = this.textures.exists(k) ? this.textures.get(k) : this.textures.createCanvas(k, p.w, p.h);
      tex.context.clearRect(0, 0, p.w, p.h);
      tex.context.putImageData(new ImageData(p.rgba, p.w, p.h), 0, 0);
      tex.refresh();
      this.propOrigin ??= {};
      this.propOrigin[k] = [p.ox / p.w, p.oy / p.h];
    }
  }

  makeBuildingTextures() {
    this.artOrigin ??= {};
    this.buildingArt = makeBuildings();
    for (const [key, b] of Object.entries(this.buildingArt)) {
      const k = `b-${key}`;
      if (this.textures.exists(k)) this.textures.remove(k);
      this.textures.createCanvas(k, b.w, b.h).context.putImageData(new ImageData(b.rgba, b.w, b.h), 0, 0);
      this.textures.get(k).refresh();
      this.artOrigin[k] = [b.ox / b.w, b.oy / b.h];
      this.artLights ??= {};
      this.artLights[k] = b.lights;
      if (b.lights.length) {
        if (this.textures.exists(`${k}-emit`)) this.textures.remove(`${k}-emit`);
        this.textures.createCanvas(`${k}-emit`, b.w, b.h).context.putImageData(new ImageData(b.emit, b.w, b.h), 0, 0);
        this.textures.get(`${k}-emit`).refresh();
      }
    }
  }

  /** Snow on the roofs (and every other top edge) in winter; the plain art again when it melts. */
  snowBuildings(look) {
    let n = 0;
    for (const [key, b] of Object.entries(this.buildingArt)) {
      const art = look.snow > 0 ? snowCap(b, look.snow, ++n * 7) : b;
      const tex = this.textures.get(`b-${key}`);
      tex.context.clearRect(0, 0, b.w, b.h);
      tex.context.putImageData(new ImageData(art.rgba, b.w, b.h), 0, 0);
      tex.refresh();
    }
  }

  /** Animal sheets (frames named by column) and pen layers (b-pen-WxH[-site]-back/front). */
  makeAnimalTextures() {
    for (const [key, sh] of Object.entries(makeAnimals())) {
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, sh.w, sh.h);
      tex.context.putImageData(new ImageData(sh.rgba, sh.w, sh.h), 0, 0);
      for (let col = 0; col < sh.w / AW; col++) tex.add(`${col}`, 0, col * AW, 0, AW, AH);
      tex.refresh();
    }
    for (const [key, b] of Object.entries(makePens())) {
      const k = `b-${key}`;
      if (this.textures.exists(k)) this.textures.remove(k);
      this.textures.createCanvas(k, b.w, b.h).context.putImageData(new ImageData(b.rgba, b.w, b.h), 0, 0);
      this.textures.get(k).refresh();
      this.artOrigin[k] = [b.ox / b.w, b.oy / b.h];
    }
  }

  /** Ship sheets: frames named by column; origin at the waterline under mid-hull. */
  makeShipTextures() {
    this.shipOrigin = {};
    for (const [key, sh] of Object.entries(makeShips())) {
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, sh.w, sh.h);
      tex.context.putImageData(new ImageData(sh.rgba, sh.w, sh.h), 0, 0);
      for (let col = 0; col < SHIP_COLS; col++) tex.add(`${col}`, 0, col * sh.fw, 0, sh.fw, sh.fh);
      tex.refresh();
      this.shipOrigin[key] = [sh.ox / sh.fw, sh.oy / sh.fh];
    }
  }

  /** One canvas texture per villager sheet, with frames named `${view}-${col}`. */
  makeVillagerTextures() {
    for (const [key, sh] of Object.entries(makeVillagers())) {
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, sh.w, sh.h);
      tex.context.putImageData(new ImageData(sh.rgba, sh.w, sh.h), 0, 0);
      if (key === 'mule') {
        for (let col = 0; col < MULE.cols; col++) tex.add(`${col}`, 0, col * MULE.w, 0, MULE.w, MULE.h);
        tex.refresh();
        continue;
      }
      for (let view = 0; view < 2; view++) {
        for (let col = 0; col < NCOLS; col++) tex.add(`${view}-${col}`, 0, col * FW, view * FH, FW, FH);
      }
      tex.refresh();
    }
  }

  /** The art tier of the town that owns building b (the player's own have no cityId). */
  tierOfOwner(b) {
    return tierOf((b.cityId != null ? this.world.cities.find((c) => c.id === b.cityId) : this.me)?.level ?? 0);
  }

  /** Texture key for a building: a house picks one of its variants, a site shows its build stage. */
  buildingKey(b) {
    const def = BUILDINGS[b.type];
    if (b.type === 'pen') return `b-${penKey(b.w, b.h, !b.done, 'back')}`;
    if (b.type === 'barracks') return `barracks-${b.x},${b.y},${b.w}x${b.h}-${b.done ? 'done' : this.siteStage(b)}-t${this.tierOfOwner(b)}`; // tents, a palisade, a stone fort
    if (def.wall) {
      if (!b.done) return `b-wallsite${b.dir ?? 'x'}`;
      return b.type === 'tower' ? 'b-tower' : `b-${b.type}${b.dir ?? 'x'}`;
    }
    if (!b.done) return `b-site${this.siteStage(b)}`;
    const tier = TIERED.has(b.type) ? this.tierOfOwner(b) : 0; // finer with the town's level
    if (b.type === 'house') return `b-house${((b.x * 31 + b.y * 17) >>> 0) % HOUSE_VARIANTS}${tier ? `-${tier}` : ''}`;
    if (tier) return `b-${b.type}-${tier}`;
    if (b.type === 'farm' || b.type === 'paddy') return `b-${b.type}${this.cropStage(b)}`;
    if (b.type === 'hall') return `b-hall${this.world.cities.find((c) => c.hall.x === b.x && c.hall.y === b.y)?.level ?? 0}`; // taller with each town level
    return `b-${b.type}`;
  }

  /**
   * How far a field's crop has grown, 0..CROP_STAGES-1, from the clock: a cycle of CROP.days in-game days, each field
   * offset by its tile so a town's fields ripen at different times. Only drawn: the harvest the sim counts is the
   * farmers' trips (rules/city.js).
   */
  cropStage(b) {
    const phase = (((b.x * 73 + b.y * 151) >>> 0) % 97) / 97;
    const f = (this.world.time / DAY / CROP.days + phase) % 1;
    let st = 0;
    while (st < CROP.at.length && f >= CROP.at[st]) st++;
    return st;
  }

  /** Tall and ripe crops lean in gusts that roll across the town (a wave by tile position). */
  swayCrops(now) {
    for (const s of this.buildingSprites.values()) {
      if (!s.crop || s.crop.stage < 3 || !s.visible) continue;
      const wave = Math.sin(now / 700 + s.x / 40 + s.y / 60) + Math.sin(now / 1900 + s.crop.phase) * 0.6;
      const key = wave > 0.7 ? `${s.tag}s` : s.tag;
      if (s.texture.key !== key) s.setTexture(key);
    }
  }

  /** Harvest: a puff of golden chaff over the field. */
  harvestFx(b) {
    const p = tileToWorld(b.x + 0.5, b.y + 0.5);
    this.fx.spawn(collectBurst, { x: p.x, y: p.y - 2, palette: CHAFF, light: 0.25, seed: (b.x * 7 + b.y * 13) % 97 });
  }

  siteStage(b) {
    return Math.min(2, Math.floor((b.progress / BUILDINGS[b.type].buildTime) * 3));
  }

  /** A barracks: one sprite per tile (tents, and the yard with the flag on the front tile), each at its own depth. */
  barracksSprites(b, tag) {
    const tier = +tag.at(-1);
    const style = b.done && tier ? ['', 'palisade', 'stone'][tier] : '';
    const first = style ? this.fenceSprites(b, `b-${campKey(b.w, b.h, style, 'back')}`) : null; // the camp wall
    const list = [];
    for (let j = 0; j < b.h; j++) {
      for (let i = 0; i < b.w; i++) {
        const x = b.x + i, y = b.y + j;
        let key;
        if (!b.done) key = `b-site${this.siteStage(b)}`;
        else if (!tier) key = i === b.w - 1 && j === b.h - 1 ? 'b-yard' : `b-tent${(x + y) % 2}`;
        else { // a fort: barracks along the back and side walls, an open parade ground inside the gate, the drill yard in its middle
          const mid = i === Math.floor(b.w / 2) && j === Math.floor(b.h / 2);
          const wall = j === 0 || i === 0 || i === b.w - 1;
          if (mid) key = tier === 2 ? 'b-drill' : 'b-yard';
          else if (wall && j < b.h - 1) key = `b-${tier === 1 ? 'hut' : 'keep'}${(x + y) % 2}`;
          else if (tier === 2 && i === b.w - 1 && j === b.h - 1) key = 'b-yard'; // the rack and the banner by the gate
          else continue;
        }
        const p = tileToWorld(x + 0.5, y + 0.5);
        const [ox, oy] = this.artOrigin[key];
        list.push(this.add.image(p.x, p.y, key).setOrigin(ox, oy).setDepth(isoDepth(x + 0.5, y + 0.5)));
      }
    }
    const head = first ?? list.shift();
    head.fronts = [...(head.fronts ?? []), ...list];
    head.tag = tag;
    return head;
  }

  /** Trees, rocks and berry bushes standing on tile (x, y). Forest tiles get one or two trees. */
  /** Run fn(x, y) on every tile of a terrain chunk. */
  eachTile(c, fn) {
    for (let y = c.y0; y < c.y1; y++) for (let x = c.x0; x < c.x1; x++) fn(x, y);
  }

  clearProps(x, y) {
    const i = idx(this.world.map, x, y);
    for (const s of this.props.get(i) ?? []) {
      this.faded.delete(s);
      s.destroy();
    }
    this.props.delete(i);
  }

  drawProps(x, y) {
    const { map } = this.world;
    const i = idx(map, x, y);
    this.clearProps(x, y);
    const t = map.tile[i];
    const h = (n) => ((x * 73856093) ^ (y * 19349663) ^ (n * 83492791)) >>> 0;
    const spots = [];
    if (t === T.FOREST && map.amount[i] > 0) {
      spots.push(['tree', -4, 1, 0]);
      if (h(9) % 3) spots.push(['tree', 5, -2, 1]);
    } else if (t === T.STONE && map.amount[i] > 0) spots.push([map.ore[i] ? ORE_KINDS[map.ore[i]].key : 'rock', 0, 0, 0]); // ore veins show their colour
    else if (map.berries[i] > 0) spots.push(['bush', 0, 0, 0]);
    else if (this.world.saplings.has(i)) spots.push(['sapling', 0, 0, 0]);
    else if (t === T.DESERT && !this.world.occ[i]) { // a cactus or a dry shrub here and there (decoration only)
      const r = h(21) % 100;
      if (r < 3) spots.push(['cactus', 0, 0, 0]);
      else if (r < 7) spots.push(['scrub', 0, 0, 0]);
    }
    if (!spots.length) return;
    const c = tileToWorld(x + 0.5, y + 0.5);
    const list = spots.map(([kind, dx, dy, n]) => {
      const stage = kind === 'sapling' ? (this.world.saplings.get(i) > Math.ceil(FOREST.saplingDays / 2) ? 0 : 1) : 0;
      const key = kind === 'sapling' ? `p-sapling${stage}` : `p-${kind}${h(n) % VARIANTS[kind]}`;
      const [ox, oy] = this.propOrigin[key];
      // jitter and mirror each prop so fields of trees and boulders don't read as a grid
      const jx = (h(n + 3) % 7) - 3;
      const jy = (h(n + 5) % 3) - 1;
      const img = this.add
        .image(c.x + dx + jx, c.y + dy + jy + 2, key)
        .setOrigin(ox, oy)
        .setFlipX(h(n + 7) % 2 === 0);
      // a tree covers anyone walking inside its tile (people walk under the canopy); rocks and bushes sort
      // by their tile centre
      if (kind === 'tree') {
        img.isTree = true;
        img.setDepth(isoDepth(x + 1, y + 1) - 2 + (dy + jy) * 0.1);
      } else img.setDepth(isoDepth(x + 0.5, y + 0.5) + (dy + jy) * 0.1);
      return img;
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

  /** Buildings this player knows: its own as they are, other towns' as last seen through the fog. */
  shownBuildings() {
    return [...this.me.buildings, ...knownBuildings(this.world, this.me)];
  }

  syncBuildings() {
    const alive = new Set();
    {
      for (const b of this.shownBuildings()) {
        alive.add(b.id);
        const key = this.buildingKey(b);
        let s = this.buildingSprites.get(b.id);
        if (s && (s.tag ?? s.texture.key) === key) continue;
        if (s?.crop && key.endsWith('0') && s.tag?.endsWith(`${CROP_STAGES - 1}`)) this.harvestFx(b); // cut: ripe to bare
        if (s && b.done && TIERED.has(b.type) && !s.texture.key.startsWith('b-site')) { // the town grew: the building is rebuilt finer
          const p = tileToWorld(b.x + 0.5, b.y + 0.5);
          this.fx.spawn(poof, { x: p.x, y: p.y - 6, palette: PAL.dust, light: 0.2 });
        }
        if (s) {
          s.destroy();
          for (const f of s.fronts ?? []) f.destroy();
        }
        if (b.type === 'pen') {
          this.buildingSprites.set(b.id, this.penSprites(b, key));
          continue;
        }
        if (b.type === 'barracks') {
          this.buildingSprites.set(b.id, this.barracksSprites(b, key));
          continue;
        }
        const p = tileToWorld(b.x + 0.5, b.y + 0.5);
        const [ox, oy] = this.artOrigin[key];
        const flat = (b.type === 'farm' || b.type === 'paddy') && b.done;
        s = this.add
          .image(p.x, p.y, key)
          .setOrigin(ox, oy)
          .setDepth(flat ? GROUND_DEPTH + 2e5 : isoDepth(b.x + 0.5, b.y + 0.5));
        if ((b.type === 'harbor' || b.type === 'shipyard') && b.done && b.dock) { // a pier on the water tile beside it
          const d = tileToWorld(b.dock.x + 0.5, b.dock.y + 0.5);
          const [px, py] = this.artOrigin['b-pier'];
          s.fronts = [this.add.image(d.x, d.y, 'b-pier').setOrigin(px, py).setDepth(GROUND_DEPTH + 2e5)];
        }
        if (flat) {
          s.tag = key; // the texture itself swaps to a wind-leaning frame (swayCrops)
          s.crop = { stage: +key.at(-1), phase: ((b.x * 37 + b.y * 91) >>> 0) % 1000 };
        }
        this.buildingSprites.set(b.id, s);
        this.syncNight(b, key, p, ox, oy);
      }
    }
    // pulled down (the old wall ring when the town becomes a city)
    for (const [id, s] of this.buildingSprites) {
      if (alive.has(id)) continue;
      s.destroy();
      for (const f of s.fronts ?? []) f.destroy();
      this.buildingSprites.delete(id);
      for (const o of this.nightBits.get(id) ?? []) o.destroy();
      this.nightBits.delete(id);
    }
  }

  /**
   * A pen: the floor and far fences flat on the ground, and the near fences cut into one strip per edge tile,
   * each drawn at that tile's depth so animals inside stand behind it and people outside in front of it.
   */
  penSprites(b, key) {
    return this.fenceSprites(b, key);
  }

  /** A fenced w x h area: the back layer flat under everything, the front fence cut into one strip per edge tile for depth. */
  fenceSprites(b, key) {
    const c = tileToWorld(b.x + b.w / 2, b.y + b.h / 2);
    const [ox, oy] = this.artOrigin[key];
    const back = this.add.image(c.x, c.y, key).setOrigin(ox, oy).setDepth(GROUND_DEPTH + 2e5);
    const fkey = key.replace(/-back$/, '-front');
    const tex = this.textures.get(fkey).getSourceImage();
    const vx = ox * tex.width + (b.w - b.h) * 8; // the pen's bottom corner, in texture px
    back.fronts = [];
    const strip = (x0, x1, tx, ty) => {
      const f = this.add.image(c.x, c.y, fkey).setOrigin(ox, oy).setDepth(isoDepth(tx + 0.5, ty + 0.5) + 75);
      f.setCrop(Math.max(0, Math.round(x0)), 0, Math.round(x1) - Math.max(0, Math.round(x0)), tex.height);
      back.fronts.push(f);
    };
    for (let i = 0; i < b.w; i++) strip(i === 0 ? 0 : vx - (b.w - i) * 16, vx - (b.w - i - 1) * 16, b.x + i, b.y + b.h - 1);
    for (let j = 0; j < b.h; j++) strip(vx + (b.h - j - 1) * 16, j === 0 ? tex.width : vx + (b.h - j) * 16, b.x + b.w - 1, b.y + j);
    return back;
  }

  /** Animals: walk, graze and rear frames by what they do; a ridden horse goes under its rider. */
  syncAnimals(dt) {
    const seen = new Set();
    const riders = new Map(this.world.villagers.filter((v) => v.horse).map((v) => [v.horse, v]));
    for (const a of this.world.animals) {
      seen.add(a.id);
      const rider = a.state === 'ridden' ? riders.get(a.id) : null;
      const ax = rider ? rider.x : a.x, ay = rider ? rider.y : a.y; // the sim moves horses before riders
      if (a.mob) { // broken out of a gate
        this.dview.syncOutside(a, dt, !this.dview.myDungeon() && this.sees(a.x, a.y));
        continue;
      }
      if (a.species === 'bandit') {
        this.syncBandit(a, dt);
        continue;
      }
      let s = this.beasts.get(a.id);
      if (!s) {
        s = { img: this.add.image(0, 0, animalKey(a.species), '0').setOrigin(AFOOT[0] / AW, AFOOT[1] / AH), x: a.x, y: a.y, dist: 0, t: (a.id * 0.37) % 5, flip: (a.id & 1) === 1 };
        this.beasts.set(a.id, s);
      }
      const dx = ax - s.x, dy = ay - s.y;
      const moved = Math.hypot(dx, dy);
      const sx = dx - dy;
      if (Math.abs(sx) > 1e-3) s.flip = sx < 0;
      s.x = ax;
      s.y = ay;
      s.dist += moved;
      s.t += dt;
      let col = ACOLS.idle;
      if (a.swingT > 0) col = ACOLS.rear;
      else if (moved > 1e-4 && dt > 0) col = ACOLS.walk + (Math.floor(s.dist / 0.25) % 4);
      else if (a.state !== 'ridden' && Math.floor(s.t / 2.5) % 3 === 1) col = ACOLS.eat; // grazing now and then
      const p = tileToWorld(ax, ay);
      s.img
        .setTexture(animalKey(a.species, isYoungAnimal(a)), `${col}`)
        .setFlipX(s.flip)
        .setPosition(p.x, p.y)
        .setDepth(isoDepth(ax, ay) + (rider ? 0.5 : 0.8))
        .setVisible(this.sees(ax, ay));
    }
    this.dview.pruneOutside(seen);
    for (const [id, s] of this.beasts) {
      if (seen.has(id)) continue;
      s.img.destroy();
      this.beasts.delete(id);
    }
  }

  /** A raider (rules/events.js): a villager figure in black and oxblood that walks, strikes and runs off with the loot. */
  syncBandit(a, dt) {
    let s = this.beasts.get(a.id);
    if (!s) {
      s = { img: this.add.image(0, 0, sheetKey(BANDIT, a.id % PERSON_VARIANTS), '0-0').setOrigin(FOOT[0] / FW, FOOT[1] / FH), x: a.x, y: a.y, dist: 0, t: 0, view: 0, flip: false };
      this.beasts.set(a.id, s);
      // they come by night with torches lit: a flame and a warm pool in the light buffer (DayNight), hidden behind buildings
      s.torch = this.dayNight.source(this.add.image(0, 0, 'torch-flame', 'f0').setOrigin(0.5, 1), 0);
      this.dayNight.glows.add({ obj: s.torch, k: 1, kind: 'flame', phase: Math.floor(a.id) % FLAME_FRAMES });
      s.glow = this.dayNight.addHalo(0, 0, 0.5, 0.7, 0);
      const kill = s.img.destroy.bind(s.img);
      s.img.destroy = () => { s.torch.destroy(); s.glow.destroy(); kill(); };
    }
    const dx = a.x - s.x, dy = a.y - s.y;
    const moved = Math.hypot(dx, dy);
    const sx = dx - dy, sy = dx + dy;
    if (Math.abs(sy) > 1e-4) s.view = sy > 0 ? 0 : 1;
    if (Math.abs(sx) > 1e-4) s.flip = sx < 0;
    s.x = a.x;
    s.y = a.y;
    s.dist += moved;
    s.t += dt;
    let col = COLS.idle;
    if (a.swingT > 0) col = COLS.work + (Math.floor(s.t / 0.2) % 2);
    else if (moved > 1e-4 && dt > 0) col = (a.raid?.loot ? COLS.carry : COLS.walk) + (Math.floor(s.dist / 0.2) % 4);
    const p = tileToWorld(a.x, a.y);
    s.img
      .setTexture(sheetKey(BANDIT, a.id % PERSON_VARIANTS), `${s.view}-${col}`)
      .setFlipX(s.flip)
      .setPosition(p.x, p.y)
      .setDepth(isoDepth(a.x, a.y) + 1)
      .setVisible(this.sees(a.x, a.y));
    const d = isoDepth(a.x, a.y) + 1;
    s.torch.setPosition(p.x + (s.flip ? -5 : 5), p.y - 13).setDepth(d + 0.1).setVisible(s.img.visible);
    s.glow.setPosition(p.x, p.y - 2).setDepth(d - 0.1).setVisible(s.img.visible);
  }

  /**
   * Hard times on the map (rules/events.js): flames and smoke over burning buildings, charred and flooded ruins,
   * fields gone pale in a drought, paddies under water.
   */
  syncHard() {
    this.fires ??= new Map();
    const seen = new Set();
    for (const city of this.world.cities) {
      for (const b of city.buildings) {
        const img = this.buildingSprites.get(b.id);
        if (img && !Array.isArray(img)) {
          const tint = b.fire ? HARD_TINT.burning
            : !b.done && b.ruinedBy ? HARD_TINT[b.ruinedBy]
            : img.crop && b.type === 'paddy' && city.flood ? HARD_TINT.flooded
            : img.crop && city.drought ? HARD_TINT.parched : 0;
          if (img.hardTint !== tint) {
            img.hardTint = tint;
            if (tint) img.setTint(tint);
            else img.clearTint();
          }
        }
        if (!b.fire) continue;
        seen.add(b.id);
        const shown = this.sees(b.x + 0.5, b.y + 0.5);
        let f = this.fires.get(b.id);
        if (f && f.shown !== shown) { // out of sight: let it go, and light it again when seen
          f.fx.stop();
          this.fires.delete(b.id);
          f = null;
        }
        if (!f && shown) {
          const p = tileToWorld(b.x + 0.5, b.y + 0.5);
          f = { shown, fx: this.fx.spawn(houseFire, { x: p.x, y: p.y - 2, seed: b.id % 97, height: 16 + Math.min(10, b.fire.hp * 0.5) }) };
          this.fires.set(b.id, f);
        }
      }
    }
    for (const [id, f] of this.fires) {
      if (seen.has(id)) continue;
      f.fx.stop(); // put out or burned down: the flames die away
      this.fires.delete(id);
    }
  }

  /** Ships: bob on the swell, face the way they sail, the flag and sails stir. */
  syncShips(dt) {
    const seen = new Set();
    for (const sh of this.world.ships) {
      seen.add(sh.id);
      const key = shipKey(sh.kind);
      let s = this.shipSprites.get(sh.id);
      if (!s) {
        s = { img: this.add.image(0, 0, key, '0').setOrigin(...this.shipOrigin[key]), t: (sh.id * 0.61) % 7 };
        this.shipSprites.set(sh.id, s);
      }
      s.t += dt;
      const p = tileToWorld(sh.x, sh.y);
      const bob = Math.round(Math.sin(s.t * 1.7) * 0.8);
      s.img
        .setFrame(`${Math.floor(s.t / 0.6) % SHIP_COLS}`)
        .setFlipX((sh.dir ?? 1) < 0)
        .setPosition(Math.round(p.x), Math.round(p.y) + 4 + bob)
        .setDepth(isoDepth(sh.x, sh.y) + 2)
        .setVisible(sh.cityId === this.me.id || this.sees(sh.x, sh.y));
    }
    for (const [id, s] of this.shipSprites) {
      if (seen.has(id)) continue;
      s.img.destroy();
      this.shipSprites.delete(id);
    }
    if ([...this.pickedShips].some((id) => !seen.has(id))) this.pickShips([...this.pickedShips]); // sunk
  }

  /** A cannonball lands: a small white spout and a ring spreading on the water. */
  splashAt(x, y) {
    const d = isoDepth(...Object.values(worldToTile(x, y))) + 3;
    const spout = this.add.rectangle(x, y, 2, 2, 0xc9dde0).setOrigin(0.5, 1).setDepth(d);
    const ring = this.add.ellipse(x, y, 4, 2).setStrokeStyle(1, 0x7fa6b0, 0.9).setDepth(d - 1);
    this.tweens.add({ targets: spout, scaleY: 4.5, duration: 140, yoyo: true, ease: 'Quad.easeOut', onComplete: () => spout.destroy() });
    this.tweens.add({ targets: ring, scaleX: 4, scaleY: 4, alpha: 0, duration: 700, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
  }

  /** Merchant caravans: a trader in front, a pack mule and a second trader behind, along the road walked. */
  syncCaravans(dt) {
    this.caravanSprites ??= new Map();
    const seen = new Set();
    for (const c of this.world.caravans) {
      seen.add(c.id);
      let s = this.caravanSprites.get(c.id);
      if (!s) {
        const person = () => this.add.image(0, 0, sheetKey(MERCHANT, 0), '0-0').setOrigin(FOOT[0] / FW, FOOT[1] / FH);
        s = {
          lead: person(),
          mule: this.add.image(0, 0, 'mule', '0').setOrigin(MULE.foot[0] / MULE.w, MULE.foot[1] / MULE.h),
          tail: person(),
          dist: 0, t: 0, x: c.x, y: c.y,
        };
        this.caravanSprites.set(c.id, s);
      }
      const moved = Math.hypot(c.x - s.x, c.y - s.y);
      s.dist += moved;
      s.t += dt;
      s.x = c.x;
      s.y = c.y;
      const walking = c.phase !== 'trade' && moved > 1e-4;
      const at = (back) => trailPoint(c.trail, back);
      const members = [
        [s.lead, 0, (c.id) % PERSON_VARIANTS],
        [s.mule, 0.8, -1],
        [s.tail, 1.6, (c.id + 1) % PERSON_VARIANTS],
      ];
      for (const [img, back, variant] of members) {
        const { x, y, dx, dy } = at(back);
        const sx = dx - dy, sy = dx + dy;
        const p = tileToWorld(x, y);
        const step = walking ? Math.floor((s.dist + back) / 0.2) % 4 : -1;
        img.setPosition(p.x, p.y).setDepth(isoDepth(x, y) + 1).setVisible(this.sees(x, y));
        if (Math.abs(sx) > 1e-4) img.setFlipX(sx < 0);
        if (variant < 0) img.setFrame(`${step < 0 ? 0 : 1 + step}`);
        else {
          if (Math.abs(sy) > 1e-4) img.view = sy > 0 ? 0 : 1;
          img.setTexture(sheetKey(MERCHANT, variant), `${img.view ?? 0}-${step < 0 ? COLS.idle : COLS.walk + step}`);
        }
      }
    }
    for (const [id, s] of this.caravanSprites) {
      if (seen.has(id)) continue;
      s.lead.destroy();
      s.mule.destroy();
      s.tail.destroy();
      this.caravanSprites.delete(id);
    }
  }

  /** Lit windows, their halos and the torch posts of a building, rebuilt when its sprite changes. */
  syncNight(b, key, p, ox, oy) {
    for (const o of this.nightBits.get(b.id) ?? []) o.destroy();
    const bits = [];
    const lights = this.artLights[key] ?? [];
    const d = isoDepth(b.x + 0.5, b.y + 0.5);
    if (lights.length) bits.push(this.dayNight.addEmit(`${key}-emit`, p.x, p.y, ox, oy, d));
    for (const l of lights) bits.push(this.dayNight.addHalo(p.x + l.x, p.y + l.y + 6, Math.min(0.22, 0.05 * l.n), 0.7, d + 0.5));
    if (b.done) {
      for (const [tx, ty] of torchSpots(b.type, b.x, b.y, b.dir)) {
        const t = tileToWorld(tx, ty);
        bits.push(...this.dayNight.addTorch(t.x, t.y, isoDepth(tx, ty)));
      }
    }
    bits.tile = [b.x + 0.5, b.y + 0.5];
    bits.own = this.me.buildings.includes(b);
    this.nightBits.set(b.id, bits);
    this.fogVer = -1; // show or hide the new lights on the next fog pass
  }

  /** Trees in front of a villager fade so you can see who walks beneath them. */
  seeThroughTrees(dt) {
    const { map } = this.world;
    const fade = new Set();
    for (const v of this.world.villagers) {
      const s = this.people.get(v.id);
      if (!s || !s.body.visible) continue;
      const { x: px, y: py } = s.body;
      const d = s.body.depth;
      const vx = Math.floor(v.x), vy = Math.floor(v.y);
      for (let ty = vy - 1; ty <= vy + 3; ty++) {
        for (let tx = vx - 1; tx <= vx + 3; tx++) {
          if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) continue;
          for (const t of this.props.get(idx(map, tx, ty)) ?? []) {
            if (!t.isTree || t.depth <= d) continue;
            const left = t.x - t.displayOriginX, top = t.y - t.displayOriginY;
            // the villager's body (about 8 x 15 px above the feet) against the tree's box
            if (px + 4 > left + 2 && px - 4 < left + t.width - 2 && py > top + 2 && py - 15 < top + t.height - 4) fade.add(t);
          }
        }
      }
    }
    const k = Math.min(1, dt * 8);
    for (const t of fade) {
      t.setAlpha(t.alpha + (0.38 - t.alpha) * k);
      this.faded.add(t);
    }
    for (const t of this.faded) {
      if (fade.has(t)) continue;
      if (!t.scene || t.alpha > 0.98) {
        if (t.scene) t.setAlpha(1);
        this.faded.delete(t);
      } else t.setAlpha(t.alpha + (1 - t.alpha) * k);
    }
  }

  syncPeople(dt) {
    const seen = new Set();
    let byId = null; // villagers by id, built only when someone is fighting
    const leaders = new Set(this.world.cities.map((c) => c.leaderId));
    for (const v of this.world.villagers) {
      seen.add(v.id);
      let s = this.people.get(v.id);
      if (!s) {
        s = { body: this.add.image(0, 0, sheetKey('idle', 0), '0-0').setOrigin(FOOT[0] / FW, FOOT[1] / FH), x: v.x, y: v.y, view: 0, flip: false, dist: 0, t: 0 };
        this.people.set(v.id, s);
      }
      // facing: screen direction of the last step (iso: screen x ~ dx - dy, screen y ~ dx + dy)
      let dx = v.x - s.x, dy = v.y - s.y;
      const moved = Math.hypot(dx, dy);
      if (v.phase === 'working' && v.target) {
        dx = v.target.x + 0.5 - v.x;
        dy = v.target.y + 0.5 - v.y;
      } else if (v.phase === 'fight' && v.foe) { // face the foe
        byId ??= new Map(this.world.villagers.map((u) => [u.id, u]));
        const f = byId.get(v.foe);
        if (f) { dx = f.x - v.x; dy = f.y - v.y; }
      }
      const sx = dx - dy, sy = dx + dy;
      if (Math.abs(sx) + Math.abs(sy) > 1e-4) {
        if (Math.abs(sy) > 1e-4) s.view = sy > 0 ? 0 : 1;
        if (Math.abs(sx) > 1e-4) s.flip = sx < 0;
      }
      s.x = v.x;
      s.y = v.y;
      s.dist += moved;
      s.t += dt;

      const carry = v.carry?.kind;
      const child = isChild(v);
      const job = child ? CHILD : v.soldier ? (v.arms ? 'soldier' : 'recruit') : v.job === 'hunt' ? 'hunt' : v.job === 'mine' ? 'stone' : v.job === 'fire' ? 'build' : carry && JOB_KEYS.includes(carry) ? carry : JOB_KEYS.includes(v.job) ? v.job : 'idle';
      const variant = leaders.has(v.id) && !child ? LEADER : v.id % PERSON_VARIANTS;
      let col = COLS.idle;
      if ((v.phase === 'working' || v.phase === 'fight') && job !== 'idle' && !child) col = COLS.work + (Math.floor(s.t / 0.3) % 2);
      else if (moved > 1e-4 || (v.path.length && v.phase !== 'idle')) {
        const step = Math.floor(s.dist / 0.2) % 4; // a stride of 4 frames every 0.8 tiles
        col = (carry ? COLS.carry : COLS.walk) + step;
      }
      if (v.horse) col = COLS.idle; // seated
      const wet = !v.horse && !v.aboard && this.inWater(v.x, v.y);
      if (wet) col = COLS.swim + (moved > 1e-4 || v.path.length ? Math.floor(s.dist / 0.11) % 4 : Math.floor(s.t / 0.45) % 4); // crossing a ford: breaststroke
      const p = tileToWorld(v.x, v.y);
      if (v.horse) p.y -= 5; // up in the saddle
      if (v.onWall) p.y -= this.wallTop(v); // up on the wall walk
      s.body
        .setTexture(sheetKey(job, variant, !child && isElder(v)), `${s.view}-${col}`)
        .setFlipX(s.flip)
        .setPosition(p.x, p.y)
        .setDepth(isoDepth(v.x, v.y) + 1)
        .setVisible(v.phase !== 'sleep' && !v.aboard && (v.cityId === this.me.id || this.sees(v.x, v.y))); // asleep indoors, at sea, or in the fog
      if (col !== s.col) { // sounds and splashes on the frame that makes them
        if (s.body.visible && col === COLS.swim) this.stroke(p.x, p.y, s.flip);
        else if (s.body.visible && col === COLS.work + 1 && v.job === 'build' && v.phase === 'working') this.audio.work(p.x, p.y);
        s.col = col;
      }
      if (!!v.sick !== !!s.sick) { // plague: a sickly green
        s.sick = !!v.sick;
        if (s.sick) s.body.setTint(SICK_TINT);
        else s.body.clearTint();
      }
    }
    for (const [id, s] of this.people) {
      if (seen.has(id)) continue;
      s.body.destroy();
      this.people.delete(id);
    }
  }

  /** On a water tile (a river ford): people there swim. */
  inWater(x, y) {
    const m = this.world.map;
    const tx = Math.floor(x), ty = Math.floor(y);
    return tx >= 0 && ty >= 0 && tx < m.w && ty < m.h && m.tile[idx(m, tx, ty)] === T.WATER;
  }

  /** A swimming stroke: rings and beads on the water (pixelfx) and a splash. */
  stroke(x, y, flip) {
    this.fx.spawn(swimStroke, { x: x + (flip ? -2 : 2), y: y - 1.5, flip, seed: Math.floor(Math.random() * 97) });
    this.audio.splash(x, y);
  }

  /** Height of the wall piece a guard stands on. */
  wallTop(v) {
    const { map } = this.world;
    const id = this.world.occ[idx(map, Math.floor(v.x), Math.floor(v.y))];
    for (const c of this.world.cities) {
      const b = c.buildings.find((o) => o.id === id);
      if (b) return WALL_TOP[b.type] ?? 0;
    }
    return 0;
  }

  // ---------------------------------------------------------------- soldiers: picking and orders

  /** Pick soldiers (ids); the order bar shows while any are picked. */
  pick(ids) {
    const city = this.me;
    const ok = new Set(soldiersOf(this.world, city).map((v) => v.id));
    this.picked = new Set(ids.filter((id) => ok.has(id)));
    if (this.picked.size && this.pickedShips.size) this.pickShips([]);
    if (this.picked.size && this.buildCity) this.buildAction('close');
    if (!this.picked.size) this.setPending(null);
    this.ui.setSelection(this.picked.size);
  }

  setPending(mode) {
    this.pending = mode;
    this.route = [];
    this.ui.setPending(mode, 0);
  }

  order(kind, opts = {}) {
    const city = this.me;
    const ids = [...this.picked];
    if (kind === 'cancel') return this.setPending(null);
    if (kind === 'scatter-radius') return void (this.radius = opts.r);
    if (kind === 'patrol') return this.setPending('patrol');
    if (kind === 'scatter') {
      this.radius = opts.r ?? this.radius;
      return this.setPending('scatter');
    }
    if (kind === 'attack') {
      const st = cityStats(this.world, this.me);
      const foes = (st.foreign ?? []).filter((d) => d.status === 'war');
      for (const c of st.colony?.colonies ?? []) { // our own villages in revolt: march there and put it down
        if (c.uprising) foes.unshift({ id: c.id, name: `${c.name} (กบฏ)`, strength: { mine: soldiersOf(this.world, this.me).length, theirs: c.uprising.rebels } });
      }
      this.pending = 'attack';
      return this.ui.setPending('attack', 0, foes);
    }
    if (kind === 'attack-start') {
      this.exec({ c: 'order', city: city.id, ids, o: { kind: 'attack', cityId: opts.cityId } });
      return this.setPending(null);
    }
    if (kind === 'patrol-start') {
      this.exec({ c: 'order', city: city.id, ids, o: { kind: 'patrol', route: this.route.map((p) => [...p]) } });
      this.lastRoute = this.route;
      return this.setPending(null);
    }
    this.setPending(null);
    this.exec({ c: 'order', city: city.id, ids, o: { kind } });
  }

  /** A tap on the map while an order waits for one. Returns true if it was used. */
  tapForOrder(x, y) {
    if (this.shipPending) {
      const city = this.me;
      const ids = [...this.pickedShips];
      if (this.shipPending === 'patrol') {
        if (this.shipRoute.length < 8) this.shipRoute.push([x, y]);
        this.ui.setShipPending('patrol', this.shipRoute.length);
        return true;
      }
      if (this.shipPending === 'trade') return true;
      this.exec({ c: 'ships', city: city.id, ids, o: { kind: this.shipPending, x, y } });
      this.setShipPending(null);
      return true;
    }
    if (!this.pending) return false;
    if (this.pending === 'attack') return true; // choosing a town in the bar
    const city = this.me;
    if (this.pending === 'patrol') {
      if (this.route.length < 8) this.route.push([x, y]);
      this.ui.setPending('patrol', this.route.length);
      return true;
    }
    this.exec({ c: 'order', city: city.id, ids: [...this.picked], o: { kind: 'scatter', x, y, r: this.radius } });
    this.setPending(null);
    return true;
  }

  // ---------------------------------------------------------------- ships: picking, orders and the navy tab

  pickShips(ids) {
    const own = new Set(this.world.ships.filter((s) => s.cityId === this.me.id).map((s) => s.id));
    this.pickedShips = new Set(ids.filter((id) => own.has(id)));
    if (this.pickedShips.size && this.picked.size) this.pick([]); // one kind of selection at a time
    if (this.pickedShips.size && this.buildCity) this.buildAction('close');
    if (!this.pickedShips.size) this.setShipPending(null);
    this.ui.setShipSelection(this.pickedShips.size);
  }

  setShipPending(mode) {
    this.shipPending = mode;
    this.shipRoute = [];
    this.ui.setShipPending(mode, 0);
  }

  shipOrder(kind, opts = {}) {
    const city = this.me;
    const ids = [...this.pickedShips];
    if (kind === 'cancel') return this.setShipPending(null);
    if (['move', 'patrol', 'guard', 'land'].includes(kind) || (kind === 'trade' && opts.cityId === undefined)) return this.setShipPending(kind);
    if (kind === 'patrol-start') {
      this.exec({ c: 'ships', city: city.id, ids, o: { kind: 'patrol', route: this.shipRoute.map((p) => [...p]) } });
      return this.setShipPending(null);
    }
    this.setShipPending(null);
    this.exec({ c: 'ships', city: city.id, ids, o: kind === 'trade' ? { kind, cityId: opts.cityId } : { kind } });
  }

  navyAction(act, a, b) {
    const w = this.world;
    const city = this.me;
    if (['build', 'cancel', 'troops', 'supply', 'disband'].includes(act)) this.exec({ c: 'navy', city: city.id, act, a, b });
    else if (act === 'ship') this.pickShips([Number(a)]);
    else if (act === 'pickShips') this.pickShips(a);
    else if (act === 'fleet') this.pickShips(city.fleets?.find((f) => f.id === Number(a))?.ids ?? []);
    else if (act === 'mkfleet') this.exec({ c: 'navy', city: city.id, act, ids: [...this.pickedShips] });
    void w;
    if (this.selected) this.ui.updateCity(this.stats(this.selected));
  }

  // ---------------------------------------------------------------- the build menu

  /** Build bar actions: open (in the town shown, if ours, else the home town), pick a type, auto planner, close. */
  buildAction(act, arg) {
    if (act === 'open') {
      const s = this.selected;
      this.buildCity = s && (s.player ?? 0) === (this.me.player ?? 0) ? s : this.me;
      this.buildType = null;
      this.pick([]);
      this.pickShips([]);
    } else if (act === 'pick') this.buildType = arg;
    else if (act === 'auto' && this.buildCity) this.exec({ c: 'auto', city: this.buildCity.id, on: !!arg });
    else if (act === 'close') {
      this.buildCity = null;
      this.buildType = null;
    }
    this.ghost = null;
    this.buildKey = null;
    this.refreshBuild();
  }

  /** Push the build menu to the bar when it changed (costs, blocks, the orders waiting). */
  refreshBuild() {
    const c = this.buildCity;
    if (c && !this.world.cities.includes(c)) return this.buildAction('close');
    if (!c) return this.ui.setBuild(null);
    const info = { town: c.name, menu: buildMenu(this.world, c), auto: c.autoBuild !== false, orders: c.buildings.filter((b) => !b.done && b.byPlayer).length };
    const key = JSON.stringify(info) + this.buildType;
    if (key === this.buildKey) return;
    this.buildKey = key;
    this.ui.setBuild(info, this.buildType);
  }

  /** The footprint under the pointer: where it would go and why it can't ('' = it can). */
  aimBuild(wx, wy, force = false) {
    if (!this.buildType) return void (this.ghost = null);
    const { tx, ty } = worldToTile(wx, wy);
    const x = Math.floor(tx), y = Math.floor(ty);
    if (!force && this.ghost && this.ghost.x === x && this.ghost.y === y && this.ghost.type === this.buildType) return;
    this.ghost = { x, y, type: this.buildType, why: this.buildType === 'road' ? roadBlock(this.world, this.buildCity, x, y) : placeBlock(this.world, this.buildCity, this.buildType, x, y) };
  }

  /** The building being placed, finished and see-through, standing on its green (or red) footprint. */
  drawGhostArt() {
    const g = this.ghost && this.ghost.type !== 'road' ? this.ghost : null;
    const tag = g ? `${g.type}@${g.x},${g.y}` : '';
    if (tag !== this.ghostTag) {
      for (const o of this.ghostArt ?? []) o.destroy();
      this.ghostArt = [];
      this.ghostTag = tag;
      if (g) {
        const n = footprint(g.type);
        const top = 8e6; // over villagers and props, under the marks' own HUD bits
        const put = (key, x, y) => {
          if (!this.textures.exists(key) || !this.artOrigin[key]) return;
          const p = tileToWorld(x + 0.5, y + 0.5);
          const [ox, oy] = this.artOrigin[key];
          this.ghostArt.push(this.add.image(p.x, p.y, key).setOrigin(ox, oy).setDepth(top + isoDepth(x + 0.5, y + 0.5) / 1e3));
        };
        if (g.type === 'barracks') {
          for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(i === n - 1 && j === n - 1 ? 'b-yard' : `b-tent${(g.x + i + g.y + j) % 2}`, g.x + i, g.y + j);
        } else put(this.buildingKey({ type: g.type, x: g.x, y: g.y, done: true }), g.x, g.y);
      }
    }
    if (!g) return;
    const pulse = 0.55 + 0.15 * Math.sin(this.time.now / 180);
    for (const o of this.ghostArt) {
      o.setAlpha(pulse);
      if (g.why) o.setTint(0xff7060);
      else o.clearTint();
    }
  }

  /** Road tool: add the tile under the pointer, and the tiles between it and the last one (a drag paints a line). */
  paintRoad(wx, wy) {
    const { tx, ty } = worldToTile(wx, wy);
    const x = Math.floor(tx), y = Math.floor(ty);
    const P = this.roadPaint;
    const last = P[P.length - 1];
    const add = (a, b) => { if (P.length < 120 && !P.some(([p, q]) => p === a && q === b)) P.push([a, b]); };
    if (!last) return add(x, y);
    let [cx, cy] = last;
    while (cx !== x || cy !== y) { // one tile at a time, so the road stays joined
      if (Math.abs(x - cx) >= Math.abs(y - cy)) cx += Math.sign(x - cx);
      else cy += Math.sign(y - cy);
      add(cx, cy);
    }
  }

  /** A tap while placing: order the building there. */
  placeBuild(x, y) {
    const type = this.buildType;
    this.exec({ c: 'build', city: this.buildCity.id, type, x, y });
    this.ghost = null;
    this.buildKey = null;
    this.refreshBuild();
    if (this.selected) this.ui.updateCity(this.stats(this.selected));
  }

  /** Diplomacy buttons: declare war, offer or accept peace, send a gift, or open another town's panel. */
  diplo(act, id, arg) {
    const other = this.world.cities.find((c) => c.id === id);
    if (!other) return;
    let why = '';
    if (act === 'tribute' || act === 'aid') { // our colonies: the tribute rate, or gold sent to help
      if (other.parent !== this.me.id) return;
      this.exec(act === 'tribute' ? { c: 'tribute', colony: other.id, rate: Number(arg) } : { c: 'aid', colony: other.id });
      return;
    }
    if (other === this.me) return;
    if (act === 'open') {
      const p = tileToWorld(other.hall.x + 0.5, other.hall.y + 0.5);
      this.cameras.main.centerOn(p.x, p.y);
      return this.selectCity(other);
    }
    if (act === 'war' || act === 'peace' || act === 'gift') this.exec({ c: 'diplo', act, city: this.me.id, target: other.id });
    void why;
  }

  /** cityStats (as our town sees it) plus what only the scene knows (the ships picked), for the panel. */
  stats(city) {
    const st = cityStats(this.world, city, this.me);
    st.navy.pickedShips = this.pickedShips.size;
    for (const sh of st.navy.ships) sh.picked = this.pickedShips.has(sh.id);
    return st;
  }

  /** The player's ships whose sprite lies inside a world-space rectangle. */
  shipsIn(x0, y0, x1, y1) {
    const out = [];
    for (const sh of this.world.ships) {
      if (sh.cityId !== this.me.id) continue;
      const s = this.shipSprites.get(sh.id);
      if (!s) continue;
      const { x, y } = s.img;
      if (x >= x0 - 8 && x <= x1 + 8 && y - 18 <= y1 && y + 2 >= y0) out.push(sh.id);
    }
    return out;
  }

  /** Soldiers whose sprite stands inside a world-space rectangle (or, for a click, the nearest one under it). */
  soldiersIn(x0, y0, x1, y1) {
    const city = this.me;
    const out = [];
    for (const v of soldiersOf(this.world, city)) {
      const s = this.people.get(v.id);
      if (!s || !s.body.visible) continue;
      const { x, y } = s.body;
      if (x >= x0 && x <= x1 && y - 14 <= y1 && y >= y0) out.push(v.id);
    }
    return out;
  }

  /** Rings under picked soldiers; the patrol points being placed (and lines between them). */
  drawMarks() {
    const g = this.marks;
    g.clear();
    const color = 0xe8c25a;
    for (const id of this.picked) {
      const s = this.people.get(id);
      if (!s || !s.body.visible) continue;
      g.lineStyle(1, color, 0.9);
      g.strokeEllipse(s.body.x, s.body.y, 12, 6);
    }
    for (const id of this.pickedShips) {
      const s = this.shipSprites.get(id);
      if (!s) continue;
      g.lineStyle(1, color, 0.9);
      g.strokeEllipse(s.img.x, s.img.y - 1, 26, 10);
    }
    for (const [x, y] of this.roadPaint ?? []) { // road tiles being painted
      const pts = [tileToWorld(x, y), tileToWorld(x + 1, y), tileToWorld(x + 1, y + 1), tileToWorld(x, y + 1)];
      g.fillStyle(roadBlock(this.world, this.buildCity, x, y) ? 0xe0564f : 0xb8ad96, 0.35);
      g.fillPoints(pts, true);
    }
    if (this.ghost) { // the footprint being placed: green where it can go, red where not
      const { x, y, type, why } = this.ghost;
      const n = footprint(type);
      const pts = [tileToWorld(x, y), tileToWorld(x + n, y), tileToWorld(x + n, y + n), tileToWorld(x, y + n)];
      const col = why ? 0xe0564f : 0x8fcf6f;
      g.fillStyle(col, 0.3);
      g.fillPoints(pts, true);
      g.lineStyle(1, col, 0.95);
      g.strokePoints(pts, true);
    }
    this.drawGhostArt();
    const route = this.pending === 'patrol' ? this.route : this.shipPending === 'patrol' ? this.shipRoute : [];
    if (route.length) {
      const pts = route.map(([x, y]) => tileToWorld(x + 0.5, y + 0.5));
      g.lineStyle(1, color, 0.6);
      for (let i = 1; i < pts.length; i++) g.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
      if (pts.length > 2) g.lineBetween(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y);
      pts.forEach((p, i) => {
        g.fillStyle(i === 0 ? 0xe0564f : color, 0.95);
        g.fillRect(p.x - 2, p.y - 2, 4, 4);
      });
    }
  }

  // ---------------------------------------------------------------- camera and input

  setupCamera() {
    const cam = this.cameras.main;
    const hall = this.me.hall;
    const p = tileToWorld(hall.x + 0.5, hall.y + 0.5);
    cam.setZoom(Math.min(this.scale.width, this.scale.height) < 600 ? 2 : 3); // phones (either way up) start one step wider
    cam.centerOn(p.x, p.y);

    // drag pans the map; in select mode (or with Shift held) it draws a box that picks soldiers;
    // two fingers pinch-zoom (free while pinching, snapped to a ZOOMS step on release)
    let drag = null;
    let pinch = null;
    this.input.addPointer(1);
    // fingers on the map, counted from the browser's own pointer events: a touch that began on the HTML UI, or one
    // whose end Phaser never saw, can leave Phaser's pointer stuck "down", and a lone drag then reads as a pinch
    const canvas = this.game.canvas;
    const fingers = new Map(); // pointerId -> { x, y } in game px
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * this.scale.width, y: ((e.clientY - r.top) / r.height) * this.scale.height };
    };
    const touching = () => [...fingers.values()].slice(0, 2);
    const endPinch = () => {
      pinch = null;
      const z = ZOOMS.reduce((a, b) => (Math.abs(b - cam.zoom) < Math.abs(a - cam.zoom) ? b : a));
      const c = this.screenToWorld(cam.width / 2, cam.height / 2);
      this.zoomAt(z, c.wx, c.wy, cam.width / 2, cam.height / 2);
      drag = null;
    };
    // the pinch runs on these native events alone: browsers differ on whether Phaser's touch events come before
    // or after them, so Phaser's handlers only stand aside while two fingers are down
    const beginPinch = () => {
      const [a, b] = touching();
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom: cam.zoom, ...this.screenToWorld(mx, my) };
      this.roadPaint = null;
      this.mouseAtk = false;
      drag = null;
      this.box.clear();
    };
    const onDown = (e) => {
      if (e.pointerType !== 'touch') return;
      fingers.set(e.pointerId, at(e));
      if (fingers.size === 2) beginPinch();
    };
    const onMove = (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, at(e));
      if (!pinch || fingers.size < 2) return;
      const [a, b] = touching();
      const z = Phaser.Math.Clamp(pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, ZOOMS[0], ZOOMS[ZOOMS.length - 1]);
      this.zoomAt(z, pinch.wx, pinch.wy, (a.x + b.x) / 2, (a.y + b.y) / 2);
    };
    canvas.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    const lift = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      if (pinch && !fingers.size) endPinch();
    };
    window.addEventListener('pointerup', lift, true);
    window.addEventListener('pointercancel', lift, true);
    const reset = () => { fingers.clear(); if (pinch) endPinch(); };
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    this.events.once('shutdown', () => {
      canvas.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', lift, true);
      window.removeEventListener('pointercancel', lift, true);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    });
    this.input.on('pointerdown', (ptr) => {
      if (pinch || fingers.size >= 2) return;
      if (this.buildType === 'road' && this.buildCity) { // the road tool paints instead of panning
        this.roadPaint = [];
        this.paintRoad(ptr.worldX, ptr.worldY);
        drag = null;
        return;
      }
      if (this.kingMode) { // player mode: a click or tap swings at what is there
        this.aim = { wx: ptr.worldX, wy: ptr.worldY };
        this.mouseAtk = true;
        drag = null;
        return;
      }
      const boxing = this.selectMode || ptr.event?.shiftKey;
      drag = { x: ptr.x, y: ptr.y, wx: ptr.worldX, wy: ptr.worldY, sx: cam.scrollX, sy: cam.scrollY, moved: false, boxing };
    });
    this.input.on('pointermove', (ptr) => {
      if (pinch) return; // the native listeners zoom
      if (this.kingMode) {
        if (ptr.isDown) this.aim = { wx: ptr.worldX, wy: ptr.worldY };
        return;
      }
      if (this.roadPaint && ptr.isDown) return this.paintRoad(ptr.worldX, ptr.worldY);
      if (this.buildType && !ptr.isDown) this.aimBuild(ptr.worldX, ptr.worldY); // hover shows the footprint
      if (!drag || !ptr.isDown) return;
      const dx = ptr.x - drag.x;
      const dy = ptr.y - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      if (drag.boxing) {
        this.box.clear().lineStyle(1, 0xe8c25a, 1).fillStyle(0xe8c25a, 0.12);
        const x0 = Math.min(drag.wx, ptr.worldX), y0 = Math.min(drag.wy, ptr.worldY);
        const w = Math.abs(ptr.worldX - drag.wx), h = Math.abs(ptr.worldY - drag.wy);
        this.box.fillRect(x0, y0, w, h).strokeRect(x0, y0, w, h);
        return;
      }
      cam.setScroll(drag.sx - dx / cam.zoom, drag.sy - dy / cam.zoom);
    });
    this.input.on('pointerup', (ptr) => {
      if (pinch) {
        if (fingers.size) return; // the last finger to lift ends it (see lift)
        endPinch();
        return;
      }
      if (this.kingMode) {
        this.mouseAtk = false;
        drag = null;
        return;
      }
      if (this.roadPaint) {
        const tiles = this.roadPaint;
        this.roadPaint = null;
        drag = null;
        if (tiles.length && this.buildCity) this.exec({ c: 'road', city: this.buildCity.id, tiles });
        return;
      }
      if (drag && drag.boxing && drag.moved) {
        this.box.clear();
        const r = [Math.min(drag.wx, ptr.worldX), Math.min(drag.wy, ptr.worldY), Math.max(drag.wx, ptr.worldX), Math.max(drag.wy, ptr.worldY)];
        const ids = this.soldiersIn(...r);
        const ships = ids.length ? [] : this.shipsIn(...r); // a box over water picks ships
        if (ships.length) this.pickShips(ptr.event?.shiftKey && !this.selectMode ? [...this.pickedShips, ...ships] : ships);
        else this.pick(ptr.event?.shiftKey && !this.selectMode ? [...this.picked, ...ids] : ids);
      } else if (drag && !drag.moved) this.clickAt(ptr.worldX, ptr.worldY);
      drag = null;
    });
    this.input.on('wheel', (ptr, _o, _dx, dy) => { // one ZOOMS step, keeping the point under the cursor still
      const i = ZOOMS.findIndex((z) => z >= cam.zoom - 0.01);
      const z = ZOOMS[Phaser.Math.Clamp(i + (dy > 0 ? -1 : 1), 0, ZOOMS.length - 1)];
      const w = this.screenToWorld(ptr.x, ptr.y);
      this.zoomAt(z, w.wx, w.wy, ptr.x, ptr.y);
    });
  }

  /** The world point at screen point (sx, sy), from the camera's scroll and zoom (worldView lags a frame). */
  screenToWorld(sx, sy) {
    const cam = this.cameras.main;
    const v = this.view();
    return { wx: v.x + sx / cam.zoom, wy: v.y + sy / cam.zoom };
  }

  /** Zoom to z so that world point (wx, wy) stays under screen point (sx, sy). */
  zoomAt(z, wx, wy, sx, sy) {
    const cam = this.cameras.main;
    cam.setZoom(z);
    const w = cam.width / z, h = cam.height / z;
    const vx = wx - sx / z, vy = wy - sy / z; // the view's left/top that keeps the point still
    cam.setScroll(vx + w / 2 - cam.width / 2, vy + h / 2 - cam.height / 2);
  }

  clickAt(wx, wy) {
    const { tx, ty } = worldToTile(wx, wy);
    const x = Math.floor(tx);
    const y = Math.floor(ty);
    if (this.buildType && this.buildCity) return this.placeBuild(x, y);
    if (this.tapForOrder(x, y)) return;
    const hit = this.soldiersIn(wx - 5, wy - 2, wx + 5, wy + 16)[0]; // tapping a soldier picks them
    if (hit) return this.pick([hit]);
    const boat = this.shipsIn(wx, wy, wx, wy)[0]; // tapping a ship picks it
    if (boat) return this.pickShips([boat]);
    if (this.selectMode && this.picked.size) return this.pick([]);
    if (this.pickedShips.size) return this.pickShips([]);
    for (const city of this.world.cities) {
      if (city !== this.me && fogAt(this.world, this.me, city.hall.x, city.hall.y) === UNSEEN) continue; // not found yet
      const inside = territory(this.world, city).some((t) => t.x === x && t.y === y);
      if (inside) return this.selectCity(city);
    }
  }

  selectCity(city) {
    this.selected = city;
    if (this.buildCity && city !== this.buildCity && (city.player ?? 0) === (this.me.player ?? 0)) {
      this.buildCity = city;
      this.ghost = null;
      this.refreshBuild();
    }
    this.ui.openCity(this.stats(city));
  }

  // ---------------------------------------------------------------- commands: offline at once, online through the room

  /** Every action that changes the world: applied here offline, sent to the room online (and applied in its turn). */
  exec(cmd) {
    if (this.net) return void this.net.send(cmd);
    this.result(cmd, applyCommand(this.world, { ...cmd, p: this.myP }));
  }

  /** What our own command did, once applied: toasts, a puff where a building was ordered, panels refreshed. */
  result(cmd, r = {}) {
    const why = r.why;
    if (cmd.c === 'kin' || cmd.c === 'speed' || cmd.c === 'away') return;
    if (cmd.c === 'back') {
      const rep = r.report;
      if (rep && (rep.hours > 0 || rep.lost.length)) this.ui.showReport(rep);
      else this.ui.toast({ type: 'peace', text: 'ยินดีต้อนรับกลับ' });
      return;
    }
    const type = { build: 'hunger', road: 'hunger', navy: 'ship', ships: 'ship', diplo: 'war', tribute: 'colony', aid: 'colony', fest: 'festival', tax: 'tax', prio: 'tax' }[cmd.c] ?? 'alert';
    if (why) this.ui.toast({ type, text: why });
    else if (cmd.c === 'build') {
      const p = tileToWorld(cmd.x + footprint(cmd.type) / 2, cmd.y + footprint(cmd.type) / 2);
      this.fx.spawn(poof, { x: p.x, y: p.y, palette: PAL.smoke, light: 0.2 });
    }
    if (cmd.c === 'order' && cmd.o?.kind === 'attack' && r.n) this.ui.toast({ type: 'war', text: `ทหาร ${r.n} คนออกเดินทัพ` });
    if (cmd.c === 'ships' && cmd.o?.kind === 'land' && !r.n) this.ui.toast({ type: 'ship', text: 'ไม่มีทหารบนเรือที่เลือก' });
    if (r.fleet) this.ui.toast({ type: 'ship', text: `ตั้ง${r.fleet.name} · ${r.fleet.n} ลำ` });
    this.buildKey = null;
    if (this.buildCity) this.refreshBuild();
    if (this.selected) this.ui.updateCity(this.stats(this.selected));
  }

  bindNet() {
    const n = this.net;
    n.handlers.result = (cmd, r) => this.result(cmd, r);
    for (const [cmd, r] of n.unclaimed.splice(0)) this.result(cmd, r); // what came before the scene listened
    this.ui.hideSpeed();
    n.handlers.players = () => this.showRoom();
    n.handlers.desync = () => this.ui.toast({ type: 'alert', text: 'โลกของคุณไม่ตรงกับผู้เล่นอื่น (desync) · ออกแล้วเข้าห้องใหม่เพื่อซิงก์' });
    n.handlers.error = (why) => this.ui.toast({ type: 'alert', text: why });
    n.handlers.reconnecting = () => this.ui.toast({ type: 'alert', text: 'หลุดจากห้อง · กำลังเชื่อมต่อใหม่…' });
    n.handlers.reconnected = () => {
      this.ui.toast({ type: 'peace', text: 'เชื่อมต่อกลับแล้ว' });
      this.showRoom();
    };
    n.handlers.close = (why, reload) => {
      this.ui.toast({ type: 'alert', text: why || 'หลุดจากห้อง · รีเฟรชหน้าเพื่อเข้าใหม่' });
      if (reload) this.time.delayedCall(2500, () => location.reload()); // the saved login brings us straight back
    };
    this.showRoom();
  }

  showRoom() {
    const pl = this.net.players ?? [];
    this.ui.setSeed(`ห้อง ${this.net.room.code} · ออนไลน์ ${pl.filter((o) => o.online).length}/${pl.length} คน`);
  }

  // ---------------------------------------------------------------- player mode: the king

  makeKingTextures() {
    for (const [key, sh] of Object.entries(makeKings())) {
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, sh.w, sh.h);
      tex.context.putImageData(new ImageData(sh.rgba, sh.w, sh.h), 0, 0);
      for (let view = 0; view < 2; view++) for (let col = 0; col < NCOLS; col++) tex.add(`${view}-${col}`, 0, col * FW, view * FH, FW, FH);
      tex.refresh();
    }
  }

  /** Switch between god mode (the town and its armies) and player mode (you are the king; the camera follows him). */
  setKingMode(on) {
    if (on && !kingOf(this.world, this.myP)) return this.ui.toast({ type: 'alert', text: 'ยังไม่มีราชา' });
    this.kingMode = on;
    this.ui.setKing(on);
    this.hud.show(on);
    this.keys.clear();
    this.stick = [0, 0];
    this.mouseAtk = this.touchAtk = false;
    if (on) {
      this.pick([]);
      this.pickShips([]);
      this.setPending(null);
      if (this.buildCity) this.buildAction('close');
      const cam = this.cameras.main;
      if (cam.zoom < 2) {
        const c = this.screenToWorld(cam.width / 2, cam.height / 2);
        this.zoomAt(3, c.wx, c.wy, cam.width / 2, cam.height / 2);
      }
      this.hud.update(kingStats(this.world, this.myP));
    } else {
      this.kinSent = '';
      this.exec({ c: 'kin', mx: 0, my: 0, atk: false }); // he stops where he is
    }
  }

  /** Keys, joystick and mouse to a 'kin' command, sent only when the input changes. */
  kingInput() {
    if (!this.kingMode) return;
    const k = kingOf(this.world, this.myP);
    if (!k) return;
    const K = this.keys;
    let sx = (K.has('d') || K.has('arrowright') ? 1 : 0) - (K.has('a') || K.has('arrowleft') ? 1 : 0);
    let sy = (K.has('s') || K.has('arrowdown') ? 1 : 0) - (K.has('w') || K.has('arrowup') ? 1 : 0);
    if (!sx && !sy) [sx, sy] = this.stick;
    // a screen direction to tiles: screen x = (tx - ty) * 16, screen y = (tx + ty) * 8
    const dir = (ax, ay) => {
      let mx = ax / 32 + ay / 16, my = ay / 16 - ax / 32;
      const n = Math.hypot(mx, my);
      if (!n) return [0, 0];
      const a = Math.round(Math.atan2(my, mx) / (Math.PI / 8)) * (Math.PI / 8); // 16 directions: few commands
      mx = Math.round(Math.cos(a) * 100) / 100;
      my = Math.round(Math.sin(a) * 100) / 100;
      return [mx, my];
    };
    const [mx, my] = dir(sx, sy);
    const atk = K.has('space') || this.mouseAtk || this.touchAtk;
    let fx = 0, fy = 0;
    if (this.mouseAtk && this.aim) {
      const p = this.dview.at(k.x, k.y, k.dg);
      [fx, fy] = dir(this.aim.wx - p.x, this.aim.wy - p.y + 8);
    }
    const key = `${mx},${my},${atk},${fx},${fy}`;
    if (key === this.kinSent) return;
    this.kinSent = key;
    this.exec({ c: 'kin', mx, my, atk, fx, fy });
  }

  /** Skill `slot` of my king: from the button's drag (d = { x, y, f } screen direction and reach), from the mouse
   * (d = 'mouse': keys 1-5) or auto-aimed (d = null). */
  castAt(slot, d) {
    const k = kingOf(this.world, this.myP);
    if (!k) return;
    const t = this.aimTile(k, slot, d);
    this.exec(t ? { c: 'kcast', slot, ax: t.x, ay: t.y } : { c: 'kcast', slot });
  }

  /** The tile point skill `slot` would be aimed at (dungeon-local inside one), or null for self and auto aim. */
  aimTile(k, slot, d) {
    const s = kitOf(k.race)[slot];
    if (!s || s.aim === 'self' || !d) return null;
    const range = s.range ?? s.dist ?? 0;
    let x, y;
    if (d === 'mouse') {
      const ptr = this.input.activePointer;
      const t = worldToTile(ptr.worldX, ptr.worldY + 6); // the pointer is on a body; its feet are a little below
      x = t.tx - (k.dg ? this.dview.DX : 0);
      y = t.ty;
      const n = Math.hypot(x - k.x, y - k.y);
      if (n > range && n > 0) { x = k.x + ((x - k.x) / n) * range; y = k.y + ((y - k.y) / n) * range; }
    } else {
      let mx = d.x / 32 + d.y / 16, my = d.y / 16 - d.x / 32; // a screen direction to tiles
      const n = Math.hypot(mx, my) || 1;
      const r = Math.max(1, range * d.f);
      x = k.x + (mx / n) * r;
      y = k.y + (my / n) * r;
    }
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
  }

  /** While a skill button is dragged: its range around the king and where it will land (a line, a circle or a cone). */
  drawAim() {
    const g = this.aimG;
    g.clear();
    if (!this.aiming || !this.kingMode) return;
    const k = kingOf(this.world, this.myP);
    const s = k && !k.dead && kitOf(k.race)[this.aiming.slot];
    if (!s) return;
    const F = RACE_FX[k.race] ?? RACE_FX.giant;
    const at = (x, y) => this.dview.at(x, y, k.dg);
    const p = at(k.x, k.y);
    const range = s.range ?? s.dist ?? s.r ?? 1;
    g.lineStyle(1, F.c, 0.5).strokeEllipse(p.x, p.y, range * 45.2, range * 22.6);
    if (s.aim === 'self') {
      g.fillStyle(F.c, 0.18).fillEllipse(p.x, p.y, (s.r || range) * 45.2, (s.r || range) * 22.6);
      return;
    }
    const t = this.aimTile(k, this.aiming.slot, this.aiming.d);
    if (!t) return; // a tap: the nearest foe
    const q = at(t.x, t.y);
    if (s.aim === 'circle') {
      g.lineStyle(1, F.c, 0.6).lineBetween(p.x, p.y, q.x, q.y);
      g.fillStyle(F.c, 0.25).fillEllipse(q.x, q.y, (s.r || 1) * 45.2, (s.r || 1) * 22.6);
      g.lineStyle(1, F.hi, 0.9).strokeEllipse(q.x, q.y, (s.r || 1) * 45.2, (s.r || 1) * 22.6);
    } else if (s.aim === 'cone') {
      const a0 = Math.atan2(t.y - k.y, t.x - k.x), half = s.kind === 'channel' ? 1.05 : 1.37;
      g.fillStyle(F.c, 0.22).beginPath().moveTo(p.x, p.y);
      for (let i = 0; i <= 10; i++) {
        const a = a0 - half + (2 * half * i) / 10, e = at(k.x + Math.cos(a) * range, k.y + Math.sin(a) * range);
        g.lineTo(e.x, e.y);
      }
      g.closePath().fillPath();
    } else { // line or target: an arrow to the point
      g.lineStyle(3, F.c, 0.35).lineBetween(p.x, p.y, q.x, q.y);
      g.lineStyle(1, F.hi, 0.9).lineBetween(p.x, p.y, q.x, q.y);
      g.fillStyle(F.hi, 0.9).fillEllipse(q.x, q.y, 8, 4);
    }
  }

  /** Kings on the map: smoothed between sim ticks, a walk / swing / idle frame, a health bar; ours leads the camera. */
  syncKings(dt) {
    const seen = new Set();
    for (const k of this.world.kings) {
      seen.add(k.id);
      let s = this.kingSprites.get(k.id);
      if (!s) {
        s = { body: this.add.image(0, 0, kingSheetKey(k.race), '0-0').setOrigin(FOOT[0] / FW, FOOT[1] / FH), bar: this.add.graphics().setDepth(9e6), x: k.x, y: k.y, dist: 0, view: 0, flip: false, swing: 0 };
        this.kingSprites.set(k.id, s);
      }
      const ox = s.x, oy = s.y;
      if (Math.hypot(k.x - s.x, k.y - s.y) > 3) { s.x = k.x; s.y = k.y; } // respawned: no slide
      else {
        const a = Math.min(1, dt * 14);
        s.x += (k.x - s.x) * a;
        s.y += (k.y - s.y) * a;
      }
      s.dist += Math.hypot(s.x - ox, s.y - oy);
      const sx = k.fx - k.fy, sy = k.fx + k.fy;
      if (Math.abs(sy) > 0.05) s.view = sy > 0 ? 0 : 1;
      if (Math.abs(sx) > 0.05) s.flip = sx < 0;
      let col = COLS.idle;
      if (k.swingT > 0) col = COLS.work + (k.swingT > 0.15 ? 0 : 1);
      else if (k.moving) col = COLS.walk + (Math.floor(s.dist / 0.2) % 4);
      const myDg = this.dview.myDungeon();
      if ((s.dg ?? 0) !== (k.dg ?? 0)) { s.dg = k.dg ?? 0; s.x = k.x; s.y = k.y; } // stepped through a gate: no slide
      const at = this.dview.at(s.x, s.y, k.dg);
      const p = { x: at.x, y: at.y };
      const mine = k.player === this.myP;
      const vis = !k.dead && (k.dg ?? 0) === myDg && (mine || k.dg || this.sees(k.x, k.y));
      if ((k.castN ?? 0) !== (s.castN ?? 0)) { // a skill went off
        if (vis && s.castN !== undefined) this.dview.skillFx(k, k.castKey, p);
        s.castN = k.castN ?? 0;
      }
      if (!k.dg && k.swingT <= 0 && this.inWater(s.x, s.y)) { // a king swims a ford too
        col = COLS.swim + (k.moving ? Math.floor(s.dist / 0.11) % 4 : Math.floor(this.time.now / 450) % 4);
        if (vis && col === COLS.swim && s.col !== col) this.stroke(p.x, p.y, s.flip);
      }
      s.col = col;
      if (vis && k.swingT > s.swing + 0.05) { // a new swing: a slash in front of him
        const ang = Math.atan2((k.fx + k.fy) * 8, (k.fx - k.fy) * 16);
        this.fx.spawn(swordSlash, { x: p.x + Math.cos(ang) * 6, y: p.y - 7 + Math.sin(ang) * 4, angle: ang, radius: 12, palette: PAL.metal, light: 0.2, seed: k.id + Math.floor(this.world.time * 10) });
      }
      s.swing = k.swingT;
      s.body
        .setTexture(kingSheetKey(k.race), `${s.view}-${col}`)
        .setFlipX(s.flip)
        .setPosition(p.x, p.y)
        .setDepth(at.d + 1)
        .setVisible(vis);
      const scale = RACE_SCALE(k);
      s.body.setScale(scale).setAlpha(k.guardT > 0 ? 0.6 : k.hidden ? (mine ? 0.45 : 0.18) : 1);
      const st = statusTint(k), buff = BUFF_TINT.find(([b]) => k.buffs?.[b] > 0);
      if (k.hurtT > 0) s.body.setTint(0xff9090);
      else if (st >= 0) s.body.setTint(st);
      else if (k.guardT > 0) s.body.setTint(0x9ad0ff);
      else if (buff) s.body.setTint(buff[1]);
      else s.body.clearTint();
      s.bar.clear();
      if (vis) {
        const f = Math.max(0, Math.min(1, k.hp / kingHp(k)));
        const top = p.y - Math.round(24 * scale);
        s.bar.fillStyle(0x0b0c0f, 0.85).fillRect(p.x - 7, top, 14, 3);
        s.bar.fillStyle(mine ? 0x8fcf6f : 0xe0564f, 1).fillRect(p.x - 6, top + 1, Math.round(12 * f), 1);
        if (mine) s.bar.fillStyle(0xe8c25a, 1).fillTriangle(p.x - 2, top - 5, p.x + 2, top - 5, p.x, top - 2); // ours
      }
      if (mine && this.kingMode) { // the camera leads toward him (or his hall while he waits to rise)
        const cam = this.cameras.main;
        const c = this.screenToWorld(cam.width / 2, cam.height / 2);
        const t = k.dead ? tileToWorld(this.me.hall.x + 0.5, this.me.hall.y + 0.5) : { x: p.x, y: p.y - 8 };
        const a = Math.min(1, dt * 8);
        cam.centerOn(c.wx + (t.x - c.wx) * a, c.wy + (t.y - c.wy) * a);
      }
    }
    for (const [id, s] of this.kingSprites) {
      if (seen.has(id)) continue;
      s.body.destroy();
      s.bar.destroy();
      this.kingSprites.delete(id);
    }
  }

  // ---------------------------------------------------------------- loop

  /** The world rect the main camera shows now (worldView lags a frame after a scroll or zoom). */
  view() {
    const cam = this.cameras.main;
    const w = cam.width / cam.zoom, h = cam.height / cam.zoom;
    return { x: cam.scrollX + cam.width / 2 - w / 2, y: cam.scrollY + cam.height / 2 - h / 2, width: w, height: h };
  }

  /** The town whose weather shows: the one whose hall is nearest the middle of the view. */
  weatherCity(view) {
    const { tx, ty } = worldToTile(view.x + view.width / 2, view.y + view.height / 2);
    let best = null, bd = Infinity;
    for (const c of this.world.cities) {
      const d = Math.max(Math.abs(c.hall.x - tx), Math.abs(c.hall.y - ty));
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** The player sees tile-space point (x, y) now (not just remembers it). */
  sees(x, y) {
    return fogAt(this.world, this.me, Math.floor(x), Math.floor(y)) === VISIBLE;
  }

  update(_time, delta) {
    if (this.net) this.net.pump(this.net.backlog > 6 ? Infinity : 2); // lockstep: the turns the room has sent
    else stepWorld(this.world, (delta / 1000) * this.speed);
    const simRate = this.net ? this.world.speed ?? 1 : this.speed; // sim seconds per real second, for animation
    this.kingInput();

    for (const { x, y } of this.world.tileChanges.splice(0)) {
      this.terrain.updateTile(x, y);
      if (this.terrain.chunkAt(x, y)) this.drawProps(x, y);
    }
    const view = this.view();
    const look = this.seasonLook();
    if (lookKey(look) !== lookKey(this.look)) { // a new season, or more snow: the ground and the trees change
      if (look.snow !== this.look.snow) this.snowBuildings(look);
      this.look = look;
      this.terrain.setLook(look);
      this.makePropTextures(look);
    }
    const inDg = this.dview.myDungeon();
    this.weather.update(inDg ? 'clear' : weatherToday(this.world, this.weatherCity(view)), view, delta / 1000);
    if (!inDg) this.terrain.update(view, this.cameras.main.zoom < 1 ? 12 : 6); // zoomed out: four times the ground, bake faster
    if (inDg) this.fog.img?.setVisible(false); // underground: no fog, the dungeon is all lit by what he carries
    else this.fog.update(view);
    if (!inDg && this.wasInDg) this.fog.ver = -1; // back outside: redraw the fog at once
    this.wasInDg = inDg;
    this.minimap.update(delta / 1000, view);
    const ver = fogOf(this.world, this.me).ver;
    if (ver !== this.fogVer) { // lights of other towns shine only while someone of ours sees them
      this.fogVer = ver;
      for (const bits of this.nightBits.values()) {
        const on = bits.own || this.sees(...bits.tile);
        for (const o of bits) if (o.texture?.key !== 'torch-post') o.setVisible(on);
      }
    }
    const city = this.me;
    if (city.level !== this.zoneLevel) this.drawZone(city);
    this.syncBuildings();
    this.swayCrops(_time);
    this.syncHard();
    this.syncPeople((delta / 1000) * simRate);
    this.syncCaravans((delta / 1000) * simRate);
    this.syncAnimals((delta / 1000) * simRate);
    this.syncShips((delta / 1000) * simRate);
    this.syncKings(delta / 1000);
    this.dview.update(delta / 1000);
    this.drawAim();
    this.seeThroughTrees(delta / 1000);
    if (this.picked.size) { // the dead and the discharged drop out
      const alive = new Set(soldiersOf(this.world, this.me).map((v) => v.id));
      if ([...this.picked].some((id) => !alive.has(id))) this.pick([...this.picked]);
    }
    this.drawMarks();
    this.dayNight.update(inDg ? 20 : clock(this.world).hour, delta / 1000, this.buildingSprites.values()); // a dungeon is always night // buildings hide lights behind them

    for (const e of drainEvents(this.world)) {
      if (e.cityId !== this.me.id && !this.sees(e.x + 0.5, e.y + 0.5)) continue; // out of sight, out of mind
      if (e.type === 'system' || e.type === 'gate') { this.ui.toast(e); continue; } // the system speaks: no effect on the map
      if (e.cityId !== this.me.id && (e.type === 'war' || e.type === 'peace')) continue; // both sides log these: ours is enough
      this.ui.toast(e);
      const fx = EVENT_FX[e.type];
      if (fx) {
        const p = tileToWorld(e.x + 0.5, e.y + 0.5);
        this.fx.spawn(fx[0], { x: p.x, y: p.y, ...fx[1] });
      }
      if (e.type === 'levelup') this.cameras.main.shake(200, 0.004);
      if (e.type === 'system' && /เลเวลอัป|เลื่อนขั้น/.test(e.text) && this.kingMode) {
        const k = kingOf(this.world, this.myP);
        if (k) { const p = this.dview.at(k.x, k.y, k.dg); this.fx.spawn(sunburst, { x: p.x, y: p.y - 8, light: 0.6 }); }
      }
      if (e.type === 'built' || e.type === 'cannon') this.audio.event(e, ...Object.values(tileToWorld(e.x + 0.5, e.y + 0.5)));
      if (e.type === 'cannon') { // a broadside: smoke at the gun, a splash by the target
        const p = tileToWorld(e.x + 0.5, e.y + 0.5), t = tileToWorld(e.tx, e.ty);
        this.fx.spawn(muzzle, { x: p.x, y: p.y + 2, height: 5, flip: t.x < p.x, seed: (e.x * 7 + e.y) % 97, light: 0.4 });
        this.time.delayedCall(300, () => this.splashAt(t.x, t.y + 4));
      }
    }
    this.fx.update(delta);
    this.audio.update(delta / 1000);

    // the sim changes every tick (jobs, carried loads), so the panel refreshes at a fixed 4 Hz
    this.uiTimer -= delta;
    if (this.uiTimer <= 0) {
      this.uiTimer = 250;
      const c = clock(this.world);
      this.ui.setDay(this.world.day, c.hour);
      this.ui.setSky({ ...seasonStats(this.world, this.weatherCity(this.view())), cold: this.me.cold ?? 0 });
      if (this.buildCity) {
        this.refreshBuild();
        if (this.ghost) this.aimBuild(...Object.values(tileToWorld(this.ghost.x + 0.5, this.ghost.y + 0.5)), true);
      }
      if (this.selected) this.ui.updateCity(this.stats(this.selected));
      if (this.kingMode) this.hud.update(kingStats(this.world, this.myP));
    }
  }
}

/** The point `back` tiles behind the head of a trail, and the direction of travel there. */
function trailPoint(trail, back) {
  let i = trail.length - 1;
  let [x, y] = trail[i];
  let left = back;
  while (i > 0) {
    const [px, py] = trail[i - 1];
    const d = Math.hypot(x - px, y - py);
    if (d >= left) {
      const k = left / d;
      const nx = x + (px - x) * k, ny = y + (py - y) * k;
      return { x: nx, y: ny, dx: x - px, dy: y - py };
    }
    left -= d;
    x = px;
    y = py;
    i--;
  }
  const [hx, hy] = trail[trail.length - 1];
  const [qx, qy] = trail[Math.max(0, trail.length - 2)];
  return { x, y, dx: hx - qx, dy: hy - qy };
}
