// What the player hears: picks sounds from what is on screen and places them with the camera. A sound's level falls
// off from the middle of the view to past its edge and drops when zoomed out (a town from afar is a murmur), and it
// pans left or right with its screen position. Uses the synth in audio/sfx.js; reads the scene, never the rules.
import { T, idx } from '../rules/mapgen.js';
import { isChild, isElder } from '../rules/city.js';

const REACH = 1.35; // past the view's half-size, in half-sizes, where a sound fades out
const HITS_PER_SEC = 7; // hammer blows heard at once at most, so a big site doesn't turn into a roll

export default class SoundScape {
  constructor(scene, sfx) {
    this.scene = scene;
    this.sfx = sfx;
    this.talkIn = 1.5; // s to the next conversation
    this.bellIn = 8 + Math.random() * 10; // s to the next harbour bell
    this.hits = 0; // hammer blows in the last second
  }

  /** { gain, pan } of a world point, or null when it is too far off screen to hear. */
  at(x, y) {
    const cam = this.scene.cameras.main;
    const v = cam.worldView;
    const dx = (x - v.centerX) / (v.width / 2), dy = (y - v.centerY) / (v.height / 2);
    const d = Math.hypot(dx, dy * 0.85);
    if (d > REACH) return null;
    const zoom = Math.max(0.12, Math.min(1, (cam.zoom - 0.3) / 1.7)); // 0.5x ~ 0.12, 2x and closer ~ 1
    return { gain: (1 - d / REACH) ** 1.5 * zoom, pan: Math.max(-1, Math.min(1, dx)) * 0.7 };
  }

  /** A builder's hammer comes down (the strike frame): a blow, sometimes a saw stroke instead. */
  work(x, y) {
    if (!this.sfx.ready || this.hits >= HITS_PER_SEC) return;
    const p = this.at(x, y);
    if (!p || p.gain < 0.03) return;
    this.hits++;
    if (Math.random() < 0.16) this.sfx.saw(p);
    else this.sfx.hammer(p);
  }

  /** A swimmer's stroke. */
  splash(x, y) {
    const p = this.sfx.ready && this.at(x, y);
    if (p && p.gain > 0.03) this.sfx.splash(p);
  }

  /** A sim event worth a sound: a building finished, a cannon fired. */
  event(e, x, y) {
    const p = this.sfx.ready && this.at(x, y);
    if (!p) return;
    if (e.type === 'built') this.sfx.built(p);
    else if (e.type === 'cannon') this.sfx.cannon({ ...p, gain: Math.max(0.25, p.gain) }); // guns carry
  }

  update(dt) {
    this.hits = Math.max(0, this.hits - dt * HITS_PER_SEC);
    if (!this.sfx.ready) return;
    this.ships(dt);
    this.talkIn -= dt;
    if (this.talkIn <= 0) this.talk();
  }

  /** Water lapping under the ships in view, hulls creaking, sails flapping, a bell from the harbour now and then. */
  ships(dt) {
    const { scene, sfx } = this;
    let lap = 0, pan = 0;
    for (const [id, s] of scene.shipSprites) {
      if (!s.img.visible) continue;
      const p = this.at(s.img.x, s.img.y);
      if (!p) continue;
      lap += p.gain;
      pan += p.pan * p.gain;
      const sh = s.ship ?? (s.ship = scene.world.ships.find((o) => o.id === id));
      const big = sh && sh.kind !== 'boat' && sh.kind !== 'fishing';
      if (Math.random() < dt * (big ? 0.32 : 0.18)) sfx.creak({ ...p, big });
      if (big && Math.random() < dt * 0.09) sfx.flap(p);
    }
    sfx.setLap(lap * 0.8, lap ? pan / lap : 0);
    this.bellIn -= dt;
    if (this.bellIn <= 0) {
      this.bellIn = 25 + Math.random() * 25;
      for (const c of scene.world.cities) {
        const h = c.buildings.find((b) => b.type === 'harbor' && b.done);
        if (!h) continue;
        const s = scene.buildingSprites.get(h.id);
        const p = s?.visible && this.at(s.x, s.y);
        if (p && p.gain > 0.05) { sfx.bell(p); break; }
      }
    }
  }

  /**
   * Villagers in view chat: one who stands or walks near another says something, the other answers. More people in
   * view, more talk; nobody talks in their sleep, at sea or in a fight.
   */
  talk() {
    const { scene, sfx } = this;
    const near = [];
    const map = scene.world.map;
    for (const v of scene.world.villagers) {
      if (v.phase === 'sleep' || v.phase === 'fight' || v.aboard) continue;
      const s = scene.people.get(v.id);
      if (!s?.body.visible) continue;
      if (map.tile[idx(map, Math.floor(v.x), Math.floor(v.y))] === T.WATER) continue; // swimmers save their breath
      const p = this.at(s.body.x, s.body.y);
      if (p && p.gain > 0.08) near.push({ v, s, p });
    }
    this.talkIn = near.length ? 1.1 + Math.random() * (6 / Math.sqrt(near.length)) : 2;
    if (!near.length) return;
    const a = near[Math.floor(Math.random() * near.length)];
    const b = near.find((o) => o !== a && Math.abs(o.v.x - a.v.x) + Math.abs(o.v.y - a.v.y) < 2.5);
    if (!b && Math.random() < 0.6) return; // talking to oneself is rarer
    const len = sfx.chatter({ ...a.p, pitch: voice(a.v), ask: !!b && Math.random() < 0.5 });
    if (b) scene.time.delayedCall((len + 0.2 + Math.random() * 0.3) * 1000, () => {
      const p = b.s.body.visible && this.at(b.s.body.x, b.s.body.y);
      if (p) sfx.chatter({ ...p, pitch: voice(b.v) });
    });
  }
}

/** A villager's voice pitch in Hz: children high, elders lower, the rest spread by person. */
function voice(v) {
  if (isChild(v)) return 280 + (v.id % 5) * 12;
  const base = v.id % 2 ? 112 + (v.id % 7) * 5 : 188 + (v.id % 7) * 6;
  return isElder(v) ? base * 0.86 : base;
}
