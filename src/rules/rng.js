// Seeded RNG (mulberry32). Every random choice in the sim goes through one of these, never Math.random,
// so a seed replays the same world and the same city history.
export class Rng {
  constructor(seed = 1) {
    this.s = seed >>> 0 || 1;
  }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(a, b) {
    return a + Math.floor(this.next() * (b - a + 1));
  }
  chance(p) {
    return this.next() < p;
  }
  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }
  /** A child stream, so one system's extra rolls don't reshuffle another's. */
  child(salt) {
    return new Rng(Math.imul(this.s ^ salt, 2654435761) >>> 0);
  }
}
