// Weather over the view (rules/seasons.js decides it, per town): rain streaks, snowflakes, lightning bolts and
// flashes, and an overcast dimming of the sky grade (DayNight.weather). Pixel-sized marks drawn in world space,
// so they scale with the zoom like the rest of the pixel art, and the hour grades them like the ground.

const LOOKS = { // what each weather settles to: rain and snow density 0..1, sky dimming and desaturation, wind
  clear: { rain: 0, snow: 0, dim: 0, desat: 0, wind: 0.2 },
  cloudy: { rain: 0, snow: 0, dim: 0.16, desat: 0.18, wind: 0.3 },
  rain: { rain: 0.55, snow: 0, dim: 0.28, desat: 0.3, wind: 0.35 },
  storm: { rain: 1, snow: 0, dim: 0.42, desat: 0.36, wind: 0.7 },
  snow: { rain: 0, snow: 0.55, dim: 0.12, desat: 0.3, wind: 0.25 },
  blizzard: { rain: 0, snow: 1, dim: 0.26, desat: 0.45, wind: 1 },
};
const KEYS = ['rain', 'snow', 'dim', 'desat', 'wind'];
const RAIN_AREA = 230; // world px^2 per drop at full rain
const SNOW_AREA = 200;
const EASE = 0.35; // how fast the weather turns, per second

// a fixed scatter of marks: [x 0..1, y 0..1, speed 0..1, size 0..1]
const MARKS = Array.from({ length: 900 }, (_, i) => {
  const h = (n) => {
    let x = Math.imul(i * 2654435761 + n * 40503, 0x9e3779b1);
    x ^= x >>> 15;
    x = Math.imul(x, 0x85ebca6b);
    return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
  };
  return [h(1), h(2), h(3), h(4)];
});

export default class WeatherLayer {
  constructor(scene, dayNight, depth) {
    this.scene = scene;
    this.dayNight = dayNight;
    this.g = scene.add.graphics().setDepth(depth);
    this.bolt = scene.add.graphics().setDepth(depth + 1);
    this.now = { ...LOOKS.clear };
    this.kind = 'clear';
    this.t = 0;
    this.flash = 0;
    this.boltT = 0;
    this.nextBolt = 3;
  }

  /** kind: today's weather where the camera is; view: the camera's world view; dt real seconds. */
  update(kind, view, dt) {
    this.kind = kind;
    const want = LOOKS[kind] ?? LOOKS.clear;
    const k = Math.min(1, dt * EASE);
    for (const key of KEYS) this.now[key] += (want[key] - this.now[key]) * k;
    this.t += dt;
    this.draw(view);
    this.storm(view, dt, kind === 'storm' && this.now.rain > 0.6);
    this.dayNight.weather = { dim: this.now.dim, desat: this.now.desat, flash: this.flash };
  }

  draw(view) {
    const g = this.g.clear();
    const { rain, snow, wind } = this.now;
    if (rain < 0.02 && snow < 0.02) return;
    const W = view.width + 8, H = view.height + 12, x0 = view.x - 4, y0 = view.y - 8, t = this.t;
    const wrap = (v, m) => ((v % m) + m) % m;
    if (rain >= 0.02) {
      const n = Math.min(MARKS.length, Math.round((W * H) / RAIN_AREA * rain));
      for (let i = 0; i < n; i++) {
        const [rx, ry, sp, sz] = MARKS[i];
        const v = 150 + sp * 90, len = 3 + Math.round(sz * 3); // world px per second, streak length
        const near = sz > 0.7;
        const y = y0 + wrap(ry * H + t * v, H);
        const x = x0 + wrap(rx * W - t * v * wind * 0.35 - (y - y0) * wind * 0.35, W);
        g.fillStyle(near ? 0x9fb4c4 : 0x7a8e9e, near ? 0.6 : 0.4);
        g.fillRect(Math.round(x), Math.round(y), 1, Math.ceil(len / 2));
        g.fillRect(Math.round(x - wind), Math.round(y - Math.floor(len / 2)), 1, Math.floor(len / 2)); // slanted with the wind
      }
    }
    if (snow >= 0.02) {
      const n = Math.min(MARKS.length, Math.round((W * H) / SNOW_AREA * snow));
      for (let i = 0; i < n; i++) {
        const [rx, ry, sp, sz] = MARKS[i];
        const v = 14 + sp * 16 + wind * 22; // flakes drift down slowly, faster in a blizzard
        const big = sz > 0.82;
        const y = y0 + wrap(ry * H + t * v, H);
        const sway = Math.sin(t * (0.8 + sp) + rx * 40) * 2.5;
        const x = x0 + wrap(rx * W + sway - t * wind * 40 * (0.5 + sp), W);
        g.fillStyle(big ? 0xe6ebf0 : 0xb9c2cb, big ? 0.95 : 0.75);
        g.fillRect(Math.round(x), Math.round(y), big ? 2 : 1, big ? 2 : 1);
      }
    }
  }

  /** Now and then a forked bolt cracks down somewhere in view, with a double flash of the whole sky. */
  storm(view, dt, on) {
    this.flash = Math.max(0, this.flash - dt * 3.5);
    if (this.boltT > 0) {
      this.boltT -= dt;
      if (this.boltT <= 0.08 && this.boltT + dt > 0.08) this.flash = Math.max(this.flash, 0.35); // the second flicker
      if (this.boltT <= 0) this.bolt.clear();
    }
    if (!on) return;
    this.nextBolt -= dt;
    if (this.nextBolt > 0) return;
    this.nextBolt = 4 + Math.random() * 7;
    this.flash = 0.6;
    this.boltT = 0.22;
    const b = this.bolt.clear();
    let x = view.x + view.width * (0.15 + Math.random() * 0.7), y = view.y;
    const ground = view.y + view.height * (0.45 + Math.random() * 0.35);
    const pts = [[x, y]];
    while (y < ground) {
      y += 4 + Math.random() * 7;
      x += (Math.random() - 0.5) * 8;
      pts.push([x, Math.min(y, ground)]);
    }
    const line = (list, w, c, a) => {
      b.lineStyle(w, c, a);
      for (let i = 1; i < list.length; i++) b.lineBetween(Math.round(list[i - 1][0]), Math.round(list[i - 1][1]), Math.round(list[i][0]), Math.round(list[i][1]));
    };
    line(pts, 3, 0x8fa8ff, 0.35); // glow
    line(pts, 1, 0xf4f8ff, 1);
    const fork = pts.slice(Math.floor(pts.length / 3), Math.floor(pts.length / 3) + 5).map(([px, py], i) => [px + i * (Math.random() * 3 + 1), py + i * 2]);
    line(fork, 1, 0xd8e4ff, 0.9);
  }

  destroy() {
    this.g.destroy();
    this.bolt.destroy();
  }
}
