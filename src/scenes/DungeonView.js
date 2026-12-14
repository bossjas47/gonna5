// The hunter system on screen (rules/dungeon.js, hunter.js): gates glowing in the world (pixelfx arcane/portal tinted
// by rank), the dungeon the local king is in (a flagstone floor texture, wall blocks with their iso depth, torches,
// the exit portal) drawn far east of the map at DX tiles, its monsters, bolts and boss tells, monsters broken out
// into the world, damage numbers and the skills' effects. Reads the world only; the scene asks it where things go.
import * as portalFx from 'pixelfx/fx/arcane/portal';
import * as poof from 'pixelfx/fx/spawn/poof';
import * as swordSlash from 'pixelfx/fx/melee/sword-slash';
import * as sunburst from 'pixelfx/fx/holy/sunburst';
import * as groundSlam from 'pixelfx/fx/impacts/ground-slam';
import * as critHit from 'pixelfx/fx/impacts/crit-hit';
import { PAL } from 'pixelfx';
import { tileToWorld, isoDepth } from '../rules/iso.js';
import { MOBS } from '../rules/monsters.js';
import { makeMobs, mobSheetKey, FW, FH, FOOT, NCOLS, COLS } from '../art/villagers.js';
import { animalKey, AW, AH, AFOOT, ACOLS } from '../art/animals.js';
import { floorTile, wallBlock, FLOOR_VARIANTS, WALL_VARIANTS, WALL_H, PORTAL_PAL, EXIT_PAL } from '../art/dungeon.js';

const SHADOW_PAL = ['#05040a', '#120c22', '#20163a', '#342456', '#4c3878', '#6c56a0', '#a08ad0', '#ffffff'];
const RAGE_PAL = ['#1a0404', '#3c0808', '#6a1010', '#a01c14', '#d83a1c', '#ff7a2a', '#ffc860', '#ffffff'];
const DUST_PAL = ['#0e0c0a', '#2a2622', '#4a4440', '#6e665e', '#968c80', '#bcb2a4', '#e0d8cc'];

export default class DungeonView {
  constructor(scene) {
    this.scene = scene;
    this.DX = scene.world.map.w + 96; // the dungeon's tile (0, 0) sits at world tile (DX, 0): east of the map
    this.gates = new Map(); // gate id -> fx
    this.mobs = new Map(); // mob id -> sprite record (in my dungeon)
    this.outside = new Map(); // animal id -> sprite record (broken out)
    this.layer = null; // { id, objs: [], fxs: [], tele, shots }
    this.numbers = [];
    this.slams = 0;
    this.makeTextures();
  }

  makeTextures() {
    const tx = this.scene.textures;
    for (const [key, sh] of Object.entries(makeMobs())) {
      if (tx.exists(key)) tx.remove(key);
      const t = tx.createCanvas(key, sh.w, sh.h);
      t.context.putImageData(new ImageData(sh.rgba, sh.w, sh.h), 0, 0);
      for (let view = 0; view < 2; view++) for (let col = 0; col < NCOLS; col++) t.add(`${view}-${col}`, 0, col * FW, view * FH, FW, FH);
      t.refresh();
    }
    const put = (key, s) => {
      if (tx.exists(key)) tx.remove(key);
      const t = tx.createCanvas(key, s.w, s.h);
      t.context.putImageData(new ImageData(s.rgba, s.w, s.h), 0, 0);
      t.refresh();
    };
    this.floors = [...Array(FLOOR_VARIANTS)].map((_, i) => floorTile(i));
    for (let i = 0; i < WALL_VARIANTS; i++) put(`dg-wall-${i}`, wallBlock(i));
  }

  /** The dungeon id the local king is in (0 = the world). */
  myDungeon() {
    const k = this.scene.world.kings.find((o) => o.player === this.scene.myP);
    return k?.dg ?? 0;
  }

  /** World pixel position and depth of tile-space point (x, y) in dungeon dg (0 = the world). */
  at(x, y, dg) {
    const tx = dg ? this.DX + x : x;
    return { ...tileToWorld(tx, y), d: isoDepth(tx, y) };
  }

  update(dt) {
    const world = this.scene.world;
    const mine = this.myDungeon();
    this.syncGates();
    if ((this.layer?.id ?? 0) !== mine) this.build(mine);
    if (this.layer) this.syncInside(dt);
    this.syncNumbers(mine);
    if (!world.dungeons || !mine) this.slams = 0;
  }

  // ---------------------------------------------------------------- gates in the world

  syncGates() {
    const { world } = this.scene;
    const seen = new Set();
    for (const g of world.portals ?? []) {
      if (g.cleared) continue; // the system shows a gate even in unexplored land (the rift glows over the fog)
      seen.add(g.id);
      if (this.gates.has(g.id)) continue;
      const p = tileToWorld(g.x + 0.5, g.y + 0.5);
      const fx = this.scene.fx.spawn(portalFx, { x: p.x, y: p.y + 3, palette: PORTAL_PAL[g.rank], width: 8, height: 13, light: 0.6, seed: g.id % 97 });
      const halo = this.scene.dayNight.addHalo(p.x, p.y - 8, 0.4, 0.9, isoDepth(g.x, g.y));
      this.gates.set(g.id, { fx, halo });
    }
    for (const [id, o] of this.gates) {
      if (seen.has(id)) continue;
      o.fx.stop();
      o.halo.destroy();
      this.gates.delete(id);
    }
  }

  // ---------------------------------------------------------------- the dungeon I am in

  build(id) {
    this.teardown();
    if (!id) return;
    const dg = this.scene.world.dungeons?.[id];
    if (!dg) return;
    const sc = this.scene;
    const { w, h, tiles } = dg;
    const objs = [], fxs = [];
    // the floor, one canvas
    const W = (w + h) * 16 + 32, H = (w + h) * 8 + 32;
    const key = `dg-floor-${id}`;
    if (sc.textures.exists(key)) sc.textures.remove(key);
    const tex = sc.textures.createCanvas(key, W, H);
    const img = tex.context.createImageData(W, H);
    const ox = h * 16 + 16, oy = 16;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!tiles[y * w + x]) continue;
      const f = this.floors[(x * 7 + y * 13) % FLOOR_VARIANTS];
      const bx = ox + (x - y) * 16 - f.ox, by = oy + (x + y) * 8 - f.oy;
      for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
        const s = (j * f.w + i) * 4;
        if (!f.rgba[s + 3]) continue;
        img.data.set(f.rgba.subarray(s, s + 4), ((by + j) * W + bx + i) * 4);
      }
    }
    tex.context.putImageData(img, 0, 0);
    tex.refresh();
    const o = tileToWorld(this.DX, 0);
    objs.push(sc.add.image(o.x - ox, o.y - oy, key).setOrigin(0).setDepth(-1e5));
    // walls next to the floor
    const open = (x, y) => x >= 0 && y >= 0 && x < w && y < h && tiles[y * w + x];
    for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
      if (open(x, y)) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (open(x + dx, y + dy)) { near = true; break; }
      if (!near) continue;
      const p = this.at(x + 0.5, y + 0.5, id);
      objs.push(sc.add.image(p.x, p.y, `dg-wall-${(x * 5 + y * 3 + 99) % WALL_VARIANTS}`).setOrigin(0.5, (WALL_H + 8) / (16 + WALL_H)).setDepth(p.d));
    }
    // torches at the top corner of each room, and the exit
    for (const r of dg.rooms) {
      const p = this.at(r.x + 0.6, r.y + 0.6, id);
      objs.push(...sc.dayNight.addTorch(p.x, p.y, p.d));
      if (dg.kind === 'penalty') break;
    }
    if (dg.exit) {
      const p = this.at(dg.exit.x + 0.5, dg.exit.y + 0.5, id);
      fxs.push(sc.fx.spawn(portalFx, { x: p.x, y: p.y + 3, palette: EXIT_PAL, width: 8, height: 13, light: 0.6, seed: 3 }));
      objs.push(sc.dayNight.addHalo(p.x, p.y - 8, 0.45, 1, p.d));
    }
    const tele = sc.add.graphics().setDepth(-5e4);
    const shots = sc.add.graphics().setDepth(9e6);
    objs.push(tele, shots);
    const glow = sc.dayNight.addHalo(0, 0, 0.7, 2.4, 0); // the king carries light
    objs.push(glow);
    this.layer = { id, objs, fxs, tele, shots, glow, texKey: key };
    this.slams = dg.slams;
  }

  teardown() {
    if (!this.layer) return;
    for (const o of this.layer.objs) o.destroy();
    for (const f of this.layer.fxs) f.stop();
    if (this.scene.textures.exists(this.layer.texKey)) this.scene.textures.remove(this.layer.texKey);
    for (const s of this.mobs.values()) s.destroy();
    this.mobs.clear();
    this.layer = null;
  }

  syncInside(dt) {
    const sc = this.scene, L = this.layer;
    const dg = sc.world.dungeons?.[L.id];
    if (!dg) return this.teardown();
    const seen = new Set();
    L.tele.clear();
    for (const m of dg.mobs) {
      seen.add(m.id);
      let s = this.mobs.get(m.id);
      if (!s) {
        s = this.mobSprite(m);
        this.mobs.set(m.id, s);
      }
      this.pose(s, m, m.x, m.y, L.id, dt);
      const M = MOBS[m.mob];
      if (m.state === 'slam') { // the boss's tell: a red ring on the floor that fills as it winds up
        const p = this.at(m.x, m.y, L.id);
        const r = M.slam.r, k = 1 - Math.max(0, m.t) / M.slam.windup;
        L.tele.fillStyle(0xd8402c, 0.18 + 0.25 * k).fillEllipse(p.x, p.y, r * 45 * k, r * 22.6 * k);
        L.tele.lineStyle(1, 0xff6a4a, 0.9).strokeEllipse(p.x, p.y, r * 45, r * 22.6);
      }
    }
    for (const [id, s] of this.mobs) if (!seen.has(id)) {
      const p = this.at(s.x, s.y, L.id);
      sc.fx.spawn(poof, { x: p.x, y: p.y, palette: PAL.smoke, light: 0.2 });
      s.destroy();
      this.mobs.delete(id);
    }
    L.shots.clear();
    for (const b of dg.shots) {
      const p = this.at(b.x, b.y, L.id);
      L.shots.fillStyle(0x4ae080, 0.35).fillCircle(p.x, p.y - 8, 3).fillStyle(0xc0ffd0, 1).fillCircle(p.x, p.y - 8, 1.2);
    }
    const k = sc.world.kings.find((o) => o.player === sc.myP);
    if (k) {
      const p = this.at(k.x, k.y, L.id);
      L.glow.setPosition(p.x, p.y - 4).setDepth(p.d - 0.5);
    }
    if (dg.slams !== this.slams) { // the boss's slam landed
      this.slams = dg.slams;
      const b = dg.mobs.find((m) => m.id === dg.bossId);
      if (b) {
        const p = this.at(b.x, b.y, L.id);
        sc.fx.spawn(groundSlam, { x: p.x, y: p.y, reach: 46, palette: DUST_PAL, light: 0.3, seed: dg.slams % 31 });
      }
      sc.cameras.main.shake(250, 0.008);
    }
  }

  /** A monster's sprite: a figure (humanoids) or the wolf, with a health bar. */
  mobSprite(m) {
    const sc = this.scene;
    const M = MOBS[m.mob];
    const beast = !!M.beast;
    const img = beast
      ? sc.add.image(0, 0, animalKey('wolf'), '0').setOrigin(AFOOT[0] / AW, AFOOT[1] / AH)
      : sc.add.image(0, 0, mobSheetKey(m.mob), '0-0').setOrigin(FOOT[0] / FW, FOOT[1] / FH);
    const scale = M.scale ?? (m.mob === 'goblin' || m.mob === 'shaman' ? 0.85 : 1);
    img.setScale(scale);
    const bar = sc.add.graphics().setDepth(9e6);
    const s = { img, bar, beast, scale, x: m.x, y: m.y, dist: 0, view: 0, flip: false, t: 0 };
    s.destroy = () => { img.destroy(); bar.destroy(); };
    return s;
  }

  /** Frame, place and health bar of monster sprite s at (x, y) in dungeon dg (0 = the world). */
  pose(s, m, x, y, dg, dt) {
    const dx = x - s.x, dy = y - s.y;
    const moved = Math.hypot(dx, dy);
    const sx = (m.fx ?? dx) - (m.fy ?? dy), sy = (m.fx ?? dx) + (m.fy ?? dy);
    if (Math.abs(sy) > 0.05) s.view = sy > 0 ? 0 : 1;
    if (Math.abs(sx) > 0.05) s.flip = sx < 0;
    s.x = x; s.y = y; s.dist += moved; s.t += dt;
    const windup = m.state === 'windup' || m.state === 'slam' || m.act === 'windup';
    const p = this.at(x, y, dg);
    if (s.beast) {
      let col = ACOLS.idle;
      if (windup) col = ACOLS.rear;
      else if (moved > 1e-4) col = ACOLS.walk + (Math.floor(s.dist / 0.25) % 4);
      s.img.setTexture(animalKey('wolf'), `${col}`);
    } else {
      let col = COLS.idle;
      if (windup) col = COLS.work;
      else if (m.swingT > 0) col = COLS.work + 1;
      else if (moved > 1e-4) col = COLS.walk + (Math.floor(s.dist / 0.2) % 4);
      s.img.setTexture(mobSheetKey(m.mob), `${s.view}-${col}`);
    }
    s.img.setFlipX(s.flip).setPosition(p.x, p.y).setDepth(p.d + 1);
    if (m.hurtT > 0) s.img.setTint(0xff9090);
    else if (windup) s.img.setTint(0xffe0c0);
    else if (m.stunT > 0) s.img.setTint(0x9090c0);
    else s.img.clearTint();
    s.bar.clear();
    if (m.hp < m.maxHp && s.img.visible) {
      const f = Math.max(0, m.hp / m.maxHp), wd = MOBS[m.mob].boss ? 20 : 12, top = p.y - 22 * s.scale - 2;
      s.bar.fillStyle(0x0b0c0f, 0.85).fillRect(p.x - wd / 2 - 1, top, wd + 2, 3);
      s.bar.fillStyle(MOBS[m.mob].boss ? 0xb07cf0 : 0xe0564f, 1).fillRect(p.x - wd / 2, top + 1, Math.round(wd * f), 1);
    }
  }

  /** A monster broken out into the world (an animal record with a.mob), drawn like one inside. */
  syncOutside(a, dt, visible) {
    let s = this.outside.get(a.id);
    if (!s) {
      s = this.mobSprite(a);
      this.outside.set(a.id, s);
    }
    const ox = s.x, oy = s.y;
    this.pose(s, { ...a, fx: a.x - ox || undefined, fy: a.y - oy || undefined, state: '' }, a.x, a.y, 0, dt);
    s.img.setVisible(visible);
    if (!visible) s.bar.clear();
  }

  /** Drop the sprites of broken-out monsters that are gone. */
  pruneOutside(alive) {
    for (const [id, s] of this.outside) if (!alive.has(id)) { s.destroy(); this.outside.delete(id); }
  }

  // ---------------------------------------------------------------- damage numbers and skill effects

  syncNumbers(mine) {
    const sc = this.scene;
    for (const b of (sc.world.blows ?? []).splice(0)) {
      if (b.dg !== mine) continue;
      if (!b.dg && !sc.sees(b.x, b.y)) continue;
      const p = this.at(b.x, b.y, b.dg);
      if (b.crit) sc.fx.spawn(critHit, { x: p.x, y: p.y - 6, height: 10, light: 0.3, seed: b.n % 37 });
      if (this.numbers.length > 40) this.numbers.shift().destroy();
      const t = sc.add.text(p.x + ((b.n * 7) % 9) - 4, p.y - 18, String(b.n), {
        fontFamily: 'monospace', fontSize: b.crit ? '10px' : '7px', color: b.onKing ? '#ff6a5a' : b.crit ? '#ffe27a' : '#f0f0f0',
        stroke: '#0b0c0f', strokeThickness: 2, resolution: 3,
      }).setOrigin(0.5).setDepth(9.6e6);
      this.numbers.push(t);
      sc.tweens.add({ targets: t, y: t.y - 12, alpha: 0, duration: 700, ease: 'Cubic.easeOut', onComplete: () => { t.destroy(); this.numbers = this.numbers.filter((o) => o !== t); } });
    }
  }

  /** King k just used skill `key` (the scene sees k.castN change); p is where he stands now. */
  skillFx(k, key, p) {
    const fx = this.scene.fx;
    const seed = (k.castN ?? 0) % 97;
    if (key === 'dash') fx.spawn(poof, { x: p.x - k.fx * 20 + k.fy * 20, y: p.y - (k.fx + k.fy) * 10, palette: DUST_PAL, light: 0.1, seed });
    else if (key === 'whirl') for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      fx.spawn(swordSlash, { x: p.x + Math.cos(ang) * 10, y: p.y - 7 + Math.sin(ang) * 6, angle: ang + 1.2, radius: 16, palette: PAL.metal, light: 0.3, seed: seed + i });
    } else if (key === 'step') {
      fx.spawn(poof, { x: p.x, y: p.y, palette: SHADOW_PAL, light: 0.3, seed });
      fx.spawn(critHit, { x: p.x + (k.fx - k.fy) * 10, y: p.y - 8, height: 14, light: 0.4, seed });
    } else if (key === 'rage') fx.spawn(sunburst, { x: p.x, y: p.y - 8, palette: RAGE_PAL, light: 0.5, seed });
    else if (key === 'quake') {
      fx.spawn(groundSlam, { x: p.x + (k.fx - k.fy) * 24, y: p.y + (k.fx + k.fy) * 12, reach: 56, palette: DUST_PAL, light: 0.3, seed });
      this.scene.cameras.main.shake(200, 0.006);
    }
  }
}
