// One swimming stroke on a river (a villager or the king crossing a ford): a white fleck where the hands cut in,
// two rings spreading over the dark water at a low angle, and a few beads thrown up that plink back down.
// Built on pixelfx's water recipe (water/_lib.js `ring`), at the scale of a 16 px swimmer. Origin at the waterline.
import { fit, ease, rand } from 'pixelfx';
import { ring } from 'pixelfx/fx/water/_lib';

export const meta = {
  name: 'Swim stroke',
  desc: 'A swimmer\'s stroke: a fleck of foam, two small rings spreading at a low angle and beads that fall back in.',
  tags: ['water', 'swim', 'ripples', 'splash'],
  size: [40, 24],
  origin: [20, 14],
  duration: 0.9,
  loop: false,
  fps: 30,
  bg: 'dark',
  options: {
    palette: ['#08121a', '#0d1d29', '#14303f', '#1f4556', '#335d6d', '#5a8493', '#8fb2bc', '#c4dde2'], // the game's dark river
    radius: 8, // px the first ring reaches
    seed: 1,
  },
};

const D = meta.duration, SY = 0.36;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  // two rings, the second a beat behind, swelling fast then slowing and fading; only their near half, since the
  // effect draws over the swimmer (the sprite's own foam ring carries the far half behind the body)
  for (const [delay, k0] of [[0, 0.9], [0.18, 0.6]]) {
    const a = t - delay, life = D - 0.05 - delay;
    if (a < 0 || a >= life) continue;
    const u = a / life;
    ring(p, 0, 0, 1.5 + (o.radius - 1.5) * ease.outCubic(u), SY, k0 * (1 - u) ** 1.4, C, { n: 1, half: 1, hot: a < 0.08, seed: S + delay * 10, wob: 0.3 + u });
  }
  // the hands cut in: a fleck of foam
  if (t < 0.12) {
    p.px(3, -1, C[7]);
    p.px(2, 0, C[6]);
    p.px(4, 0, C[6]);
    p.glow(3, -1, 4, C[5], 0.25 * (1 - t / 0.12));
  }
  // beads thrown up and back: little parabolas that end in a plink
  for (let i = 0; i < 4; i++) {
    const t0 = rand(i, 1, S) * 0.08, life = 0.3 + rand(i, 2, S) * 0.18;
    const a = t - t0;
    if (a < 0 || a > life + 0.12) continue;
    const vx = (rand(i, 3, S) - 0.3) * 14, up = 4 + rand(i, 4, S) * 4;
    if (a <= life) {
      const q = a / life;
      p.px(3 + vx * a, -up * 4 * q * (1 - q), q < 0.5 ? C[7] : C[6]);
    } else p.px(3 + vx * life, 0, C[5]); // the plink where it lands
  }
}
