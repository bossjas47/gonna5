// A burning roof for the map (rules/events.js fires): a row of flame tongues along the ridge, licks and puffs torn off
// them, a smoke plume leaning with the draught and embers, built on pixelfx's fire recipe (fire/_lib.js, as its
// torch and campfire are). No logs or bracket: the building sprite under it is what burns. Origin at the roof's foot.
import { fit } from 'pixelfx';
import { noiseFor, hotFirst, burn } from 'pixelfx/fx/fire/_lib';

export const meta = {
  name: 'House fire',
  desc: 'Flames along a burning roof, licks and puffs, a leaning smoke plume, embers and a warm light.',
  tags: ['fire', 'building', 'smoke', 'loop'],
  size: [112, 144],
  origin: [56, 120],
  duration: 2.4,
  loop: true,
  fps: 30,
  bg: 'dark',
  options: {
    palette: ['#4a1712', '#8a1f17', '#c9281f', '#f2561d', '#ff8a2a', '#ffc23d', '#ffe26b', '#fff3a6', '#ffffff'],
    height: 20, // px: how tall the middle tongue stands
    seed: 5,
  },
};

const D = meta.duration, NL = noiseFor(D);
// [x, y from the origin, height share, half-width, back row?]: back row first, then outer to inner
const TONGUES = [
  [-9, -13, 0.55, 2.2, 1],
  [8, -14, 0.6, 2.2, 1],
  [-15, -6, 0.32, 2, 0],
  [15, -7, 0.36, 2, 0],
  [-11, -9, 0.5, 2.4, 0],
  [11, -10, 0.54, 2.4, 0],
  [-5, -12, 0.78, 3, 0],
  [5, -13, 0.84, 3, 0],
  [0, -15, 1, 3.4, 0],
];

export function draw(p, t, o) {
  const H = hotFirst(fit(o.palette, 9));
  burn(p, t, TONGUES, {
    H, D, NL, S: o.seed, x: 0, y: 0, height: o.height, lean: 0.16, spread: 12,
    puffs: 10, licks: 5, smoke: 16, smokeSize: 4.2, smokeLife: [2, 3], embers: 9, glowR: 48, glow: 0.8, wind: 4,
  });
}
