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
import * as smallBoom from 'pixelfx/fx/explosions/small-explosion';
import * as darkBoom from 'pixelfx/fx/shadow/dark-explosion';
import * as iceShatter from 'pixelfx/fx/ice/ice-shatter';
import * as smokeBomb from 'pixelfx/fx/explosions/smoke-bomb';
import { PAL } from 'pixelfx';
import { tileToWorld, isoDepth } from '../rules/iso.js';
import { MOBS } from '../rules/monsters.js';
import { RACES } from '../rules/king.js';
import { bsum } from '../rules/hunter.js';
import { makeMobs, mobSheetKey, kingSheetKey, FW, FH, FOOT, NCOLS, COLS } from '../art/villagers.js';
import { animalKey, AW, AH, AFOOT, ACOLS } from '../art/animals.js';
import { floorTile, wallBlock, FLOOR_VARIANTS, WALL_VARIANTS, WALL_H, PORTAL_PAL, EXIT_PAL } from '../art/dungeon.js';

const SHADOW_PAL = ['#05040a', '#120c22', '#20163a', '#342456', '#4c3878', '#6c56a0', '#a08ad0', '#ffffff'];
const RAGE_PAL = ['#1a0404', '#3c0808', '#6a1010', '#a01c14', '#d83a1c', '#ff7a2a', '#ffc860', '#ffffff'];
const DUST_PAL = ['#0e0c0a', '#2a2622', '#4a4440', '#6e665e', '#968c80', '#bcb2a4', '#e0d8cc'];
const NECRO_PAL = ['#04080a', '#0a1a16', '#123228', '#1e5a3e', '#38905a', '#6ad080', '#b0f0b8', '#ffffff'];
// each race's colour (zones, bolts, aim) and the pixelfx ramp of its bursts
export const RACE_FX = {
  ice: { c: 0x7ad0ff, hi: 0xe8f8ff, pal: PAL.ice },
  fire: { c: 0xff7a2a, hi: 0xffe08a, pal: PAL.fire },
  giant: { c: 0xb89060, hi: 0xf0dcb0, pal: DUST_PAL },
  shadow: { c: 0x8a6ad0, hi: 0xe0d0ff, pal: SHADOW_PAL },
  necro: { c: 0x6ad080, hi: 0xd0ffd8, pal: NECRO_PAL },
  dragon: { c: 0xffb040, hi: 0xfff0b0, pal: PAL.gold },
  demon: { c: 0xd83a3a, hi: 0xffb0a0, pal: RAGE_PAL },
};
const fxOf = (race) => RACE_FX[race] ?? RACE_FX.giant;

/** Tint of anything with statuses (o.st; monsters' stun is o.stunT), or -1. */
export function statusTint(o) {
  const st = o.st;
  if (st) {
    if (st.frozenT > 0) return 0xd8f4ff;
    if (st.burnT > 0) return 0xffa060;
    if (st.curseT > 0) return 0xc890ff;
    if (st.chillT > 0 && st.chill > 0) return 0x9ad8ff;
    if (st.blindT > 0) return 0x8080a0;
    if (st.stunT > 0) return 0x9090c0;
  }
  if (o.stunT > 0) return 0x9090c0;
  return -1;
}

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
    this.allies = new Map(); // ally id -> sprite record
    this.ground = scene.add.graphics().setDepth(-4e4); // zones, corpses, aim (on the floor)
    this.air = scene.add.graphics().setDepth(8.5e6); // bolts, breath, beams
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
    this.syncSkills(mine, dt);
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
    const st = statusTint(m);
    if (m.hurtT > 0) s.img.setTint(0xff9090);
    else if (st >= 0) s.img.setTint(st);
    else if (windup) s.img.setTint(0xffe0c0);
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

  // ---------------------------------------------------------------- race skills

  /** Visible here: in my dungeon, or in the world where I see. */
  shows(x, y, dg, mine) {
    return (dg ?? 0) === mine && (dg || this.scene.sees(x, y));
  }

  /** Zones, corpses, bolts, channels, allies and bursts of the race skills (rules/skills.js). */
  syncSkills(mine, dt) {
    const sc = this.scene, world = sc.world, G = this.ground, A = this.air;
    const now = sc.time.now / 1000;
    G.clear();
    A.clear();
    const kings = new Map(world.kings.map((k) => [k.id, k]));
    const ell = (g, x, y, r) => g.fillEllipse(x, y, r * 45.2, r * 22.6);
    for (const c of world.corpses ?? []) { // bones on the floor (a necromancer raises them)
      if (!this.shows(c.x, c.y, c.dg, mine)) continue;
      const p = this.at(c.x, c.y, c.dg);
      const a = Math.min(1, c.t / 2) * 0.8;
      G.fillStyle(0x1a1612, 0.45 * a).fillEllipse(p.x, p.y, 12, 5);
      G.fillStyle(0xd8d0bc, a).fillRect(p.x - 4, p.y - 1, 3, 1).fillRect(p.x + 1, p.y, 4, 1).fillRect(p.x - 1, p.y - 2, 2, 2);
    }
    for (const z of world.kzones ?? []) {
      if (!this.shows(z.x, z.y, z.dg, mine)) continue;
      const k = kings.get(z.by), F = fxOf(k?.race);
      const p = this.at(z.x, z.y, z.dg);
      if (z.delay > 0) { // a meteor on its way: the ring fills
        const f = 1 - z.delay / (k?.kit?.find((o) => o.key === z.key)?.delay ?? 1);
        G.fillStyle(F.c, 0.12 + 0.2 * f); ell(G, p.x, p.y, z.r * Math.max(0.1, f));
        G.lineStyle(1, F.hi, 0.9).strokeEllipse(p.x, p.y, z.r * 45.2, z.r * 22.6);
        continue;
      }
      const pulse = 0.5 + 0.5 * Math.sin(now * 5 + z.id);
      const fade = Math.min(1, z.t / 0.6);
      G.fillStyle(F.c, (0.12 + 0.06 * pulse) * fade); ell(G, p.x, p.y, z.r);
      G.lineStyle(1, F.c, 0.55 * fade).strokeEllipse(p.x, p.y, z.r * 45.2, z.r * 22.6);
      const n = Math.min(14, Math.ceil(z.r * 4)); // motes drifting in it
      for (let i = 0; i < n; i++) {
        const u = ((i * 0.618 + z.id * 0.13) % 1) * Math.PI * 2, rr = z.r * (0.25 + ((i * 0.37) % 0.7));
        const ph = (now * 0.8 + i * 0.29) % 1;
        const x = p.x + Math.cos(u + now * 0.3) * rr * 22.6, y = p.y + Math.sin(u + now * 0.3) * rr * 11.3;
        A.fillStyle(i % 3 ? F.c : F.hi, (1 - ph) * 0.9 * fade).fillRect(Math.round(x), Math.round(y - ph * 10), 1, i % 4 ? 1 : 2);
      }
    }
    for (const b of world.kshots ?? []) {
      if (!this.shows(b.x, b.y, b.dg, mine)) continue;
      const k = kings.get(b.by), F = fxOf(k?.race);
      const p = this.at(b.x, b.y, b.dg);
      const m = Math.hypot(b.vx, b.vy) || 1;
      const tx = (b.vx - b.vy) / m, ty = (b.vx + b.vy) / m / 2; // screen direction of travel
      const big = b.key === 'boulder' ? 3 : b.key === 'fireball' ? 2.4 : b.key === 'knives' ? 1 : 1.8;
      const y = p.y - 8;
      A.lineStyle(big, F.c, 0.45).lineBetween(p.x, y, p.x - tx * 9, y - ty * 9);
      if (b.key === 'boulder') A.fillStyle(0x6e5a44, 1).fillCircle(p.x, y, 3).fillStyle(0xbca88a, 1).fillRect(p.x - 2, y - 2, 2, 1);
      else if (b.key === 'knives') A.lineStyle(1, F.hi, 1).lineBetween(p.x + tx * 2, y + ty * 2, p.x - tx * 3, y - ty * 3);
      else A.fillStyle(F.c, 0.35).fillCircle(p.x, y, big + 1.5).fillStyle(F.hi, 1).fillCircle(p.x, y, big * 0.6);
    }
    for (const k of world.kings) { // a running buff: a ring of his colour at his feet and motes rising round him
      if (k.dead || !k.buffs || !this.shows(k.x, k.y, k.dg, mine)) continue;
      const on = Object.keys(k.buffs).filter((b) => k.buffs[b] > 0 && b !== 'fury');
      if (!on.length) continue;
      const F = fxOf(k.race), p = this.at(k.x, k.y, k.dg), sc2 = RACE_SCALE(k);
      const pulse = 0.5 + 0.5 * Math.sin(now * 6);
      G.fillStyle(F.c, 0.16 + 0.1 * pulse).fillEllipse(p.x, p.y, 30 * sc2, 15 * sc2);
      G.lineStyle(1, F.hi, 0.7).strokeEllipse(p.x, p.y, (26 + 4 * pulse) * sc2, (13 + 2 * pulse) * sc2);
      for (let i = 0; i < 8; i++) {
        const ph = (now * 0.9 + i / 8) % 1, u = i * 0.785 + now * 1.5;
        A.fillStyle(i % 2 ? F.c : F.hi, 1 - ph).fillRect(Math.round(p.x + Math.cos(u) * 9 * sc2), Math.round(p.y - 2 + Math.sin(u) * 4 * sc2 - ph * 22 * sc2), 1, 2);
      }
    }
    for (const k of world.kings) { // channels: a cone of breath, or a beam to the foe being drained
      if (!k.chan || k.dead || !this.shows(k.x, k.y, k.dg, mine)) continue;
      const s = k.kit?.find((o) => o.key === k.chan.key);
      if (!s) continue;
      const F = fxOf(k.race), p = this.at(k.x, k.y, k.dg);
      if (s.cone) this.fan(A, k, s.range, 0.5, F, now, true);
      else {
        const t = this.findFoe(k.chan.target, k.dg ?? 0);
        if (!t) continue;
        const q = this.at(t.x, t.y, k.dg);
        A.lineStyle(3, F.c, 0.35).lineBetween(p.x, p.y - 10, q.x, q.y - 8);
        A.lineStyle(1, F.hi, 0.9).lineBetween(p.x, p.y - 10, q.x, q.y - 8);
        for (let i = 0; i < 4; i++) {
          const f = (now * 1.6 + i / 4) % 1; // motes flow back to him
          A.fillStyle(F.hi, 1).fillRect(Math.round(q.x + (p.x - q.x) * f), Math.round(q.y - 8 + (p.y - q.y - 2) * f), 2, 2);
        }
      }
    }
    for (const b of (world.booms ?? []).splice(0)) {
      if (!this.shows(b.x, b.y, b.dg, mine)) continue;
      this.boom(b);
    }
    this.syncAllies(mine, dt, kings);
  }

  findFoe(id, dg) {
    const w = this.scene.world;
    if (dg) return w.dungeons?.[dg]?.mobs.find((m) => m.id === id) ?? w.kings.find((k) => k.id === id);
    return w.animals.find((a) => a.id === id) ?? w.kings.find((k) => k.id === id) ?? null;
  }

  /** A cone of fire ahead of king k, `dot` = how wide (as in rules ahead()). */
  fan(g, k, r, dot, F, now, flames) {
    const p = this.at(k.x, k.y, k.dg);
    const a0 = Math.atan2(k.fy, k.fx), half = Math.acos(dot);
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const a = a0 - half + (2 * half * i) / 8;
      const q = this.at(k.x + Math.cos(a) * r, k.y + Math.sin(a) * r, k.dg);
      pts.push({ x: q.x, y: q.y });
    }
    g.fillStyle(F.c, flames ? 0.22 : 0.12).beginPath().moveTo(p.x, p.y);
    for (const q of pts) g.lineTo(q.x, q.y);
    g.closePath().fillPath();
    if (!flames) return;
    for (let i = 0; i < 18; i++) { // tongues of flame racing out
      const f = (now * 2.2 + i * 0.137) % 1, a = a0 + (((i * 0.61) % 1) * 2 - 1) * half * 0.9;
      const q = this.at(k.x + Math.cos(a) * r * f, k.y + Math.sin(a) * r * f, k.dg);
      g.fillStyle(f < 0.3 ? F.hi : F.c, 1 - f * 0.8).fillRect(Math.round(q.x), Math.round(q.y - 8 + f * 4), f < 0.5 ? 2 : 3, 2);
    }
  }

  /** A burst (rules push world.booms): a bolt or a meteor landing, a curse, an ice skin breaking, a fire foe going up. */
  boom(b) {
    const sc = this.scene, fx = sc.fx;
    const p = this.at(b.x, b.y, b.dg);
    const seed = Math.floor(b.x * 7 + b.y * 13) % 97;
    const k = b.key;
    if (k === 'iceskin' || k === 'icelance') fx.spawn(iceShatter, { x: p.x, y: p.y, palette: PAL.ice, light: 0.4, seed });
    else if (k === 'boulder' || k === 'landslide') {
      fx.spawn(groundSlam, { x: p.x, y: p.y, reach: 20 + b.r * 18, palette: DUST_PAL, light: 0.2, seed });
      sc.cameras.main.shake(120, 0.004);
    } else if (k === 'meteor') {
      fx.spawn(smallBoom, { x: p.x, y: p.y, palette: PAL.fire, light: 0.7, seed });
      fx.spawn(groundSlam, { x: p.x, y: p.y, reach: b.r * 22, palette: PAL.ember, light: 0.4, seed });
      sc.cameras.main.shake(260, 0.01);
    } else if (k === 'fireball' || k === 'burst') fx.spawn(smallBoom, { x: p.x, y: p.y - 4, palette: PAL.fire, light: 0.6, seed });
    else if (k === 'curse') fx.spawn(darkBoom, { x: p.x, y: p.y - 4, palette: NECRO_PAL, light: 0.4, seed });
    else if (k === 'wings') fx.spawn(groundSlam, { x: p.x, y: p.y, reach: b.r * 22, palette: PAL.gold, light: 0.3, seed });
    else fx.spawn(darkBoom, { x: p.x, y: p.y - 4, palette: RAGE_PAL, light: 0.4, seed });
  }

  /** A necromancer's skeletons (the monster skeleton) and a shadow's clones (his own figure, dark and see-through). */
  syncAllies(mine, dt, kings) {
    const sc = this.scene;
    const seen = new Set();
    for (const a of sc.world.allies ?? []) {
      seen.add(a.id);
      let s = this.allies.get(a.id);
      const k = kings.get(a.by);
      const key = a.kind === 'clone' ? kingSheetKey(k?.race ?? 'shadow') : mobSheetKey('skeleton');
      if (!s) {
        const img = sc.add.image(0, 0, key, '0-0').setOrigin(FOOT[0] / FW, FOOT[1] / FH);
        s = { img, x: a.x, y: a.y, dist: 0, view: 0, flip: false };
        this.allies.set(a.id, s);
      }
      s.dist += Math.hypot(a.x - s.x, a.y - s.y);
      s.x = a.x; s.y = a.y;
      const sx = a.fx - a.fy, sy = a.fx + a.fy;
      if (Math.abs(sy) > 0.05) s.view = sy > 0 ? 0 : 1;
      if (Math.abs(sx) > 0.05) s.flip = sx < 0;
      let col = COLS.idle;
      if (a.swingT > 0) col = COLS.work + (a.swingT > 0.15 ? 0 : 1);
      else if (a.moving) col = COLS.walk + (Math.floor(s.dist / 0.2) % 4);
      const p = this.at(a.x, a.y, a.dg);
      const fade = Math.min(1, a.life / 1.5);
      s.img.setTexture(key, `${s.view}-${col}`).setFlipX(s.flip).setPosition(p.x, p.y).setDepth(p.d + 1)
        .setVisible(this.shows(a.x, a.y, a.dg, mine))
        .setScale(a.kind === 'clone' ? RACE_SCALE(k) : 0.95);
      if (a.kind === 'clone') s.img.setTint(0x40305a).setAlpha(0.6 * fade);
      else s.img.setTint(0xb8f0c0).setAlpha(fade);
    }
    for (const [id, s] of this.allies) if (!seen.has(id)) {
      const p = this.at(s.x, s.y, this.myDungeon());
      if (s.img.visible) sc.fx.spawn(critHit, { x: p.x, y: p.y - 6, height: 8, light: 0.2, seed: id % 97 }); // a small flash as it goes
      s.img.destroy();
      this.allies.delete(id);
    }
  }

  /** King k just used skill `key` (the scene sees k.castN change); p is where he stands now. */
  skillFx(k, key, p) {
    const fx = this.scene.fx, F = fxOf(k.race);
    const seed = (k.castN ?? 0) % 97;
    const front = (d) => ({ x: p.x + (k.fx - k.fy) * d, y: p.y + (k.fx + k.fy) * d * 0.5 });
    switch (key) {
      case 'dash': case 'flamewalk': case 'step': case 'wings':
        fx.spawn(poof, { x: p.x, y: p.y, palette: key === 'dash' ? DUST_PAL : F.pal, light: 0.3, seed });
        if (key === 'step') { const f = front(10); fx.spawn(critHit, { x: f.x, y: f.y - 8, height: 14, light: 0.4, seed }); }
        break;
      case 'stomp':
        fx.spawn(groundSlam, { x: p.x, y: p.y, reach: 50, palette: PAL.earth, light: 0.5, seed });
        this.scene.cameras.main.shake(180, 0.006);
        break;
      case 'landslide': {
        for (let i = 1; i <= 3; i++) { const f = front(i * 22); fx.spawn(groundSlam, { x: f.x, y: f.y, reach: 26 + i * 6, palette: DUST_PAL, light: 0.2, seed: seed + i }); }
        this.scene.cameras.main.shake(260, 0.009);
        break;
      }
      case 'claws':
        for (let i = 0; i < 3; i++) {
          const ang = Math.atan2((k.fx + k.fy) * 8, (k.fx - k.fy) * 16) + (i - 1) * 0.5;
          fx.spawn(swordSlash, { x: p.x + Math.cos(ang) * 8, y: p.y - 7 + Math.sin(ang) * 5, angle: ang, radius: 14, palette: RAGE_PAL, light: 0.4, seed: seed + i });
        }
        break;
      case 'smoke': case 'clones':
        fx.spawn(smokeBomb, { x: p.x, y: p.y, palette: SHADOW_PAL, light: 0.1, seed });
        break;
      case 'chain': { const f = front(16); fx.spawn(critHit, { x: f.x, y: f.y - 8, height: 12, light: 0.4, seed }); break; }
      case 'raise': {
        const at = k.castAt ? this.at(k.castAt.x, k.castAt.y, k.dg) : p;
        fx.spawn(darkBoom, { x: at.x, y: at.y - 4, palette: NECRO_PAL, light: 0.4, seed });
        break;
      }
      case 'icelance': case 'fireball': case 'boulder': case 'knives': case 'soulbolt': case 'breath': case 'drain':
      case 'icefield': case 'blizzard': case 'meteor': case 'curse': case 'hellgate':
        break; // the bolt, the beam or the zone shows it
      default: // buffs: a burst of his colour
        fx.spawn(sunburst, { x: p.x, y: p.y - 8, palette: F.pal, light: 0.5, seed });
    }
  }
}

/** How big a king stands: his race (a giant is bigger) and a buff that grows him (the wyrm form). */
export const RACE_SCALE = (k) => (k ? (RACES[k.race]?.scale ?? 1) * (1 + bsum(k, 'size')) : 1);
