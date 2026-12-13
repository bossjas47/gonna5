// Seasons and weather. Both are pure functions of the world's seed, the day and the town, so they cost no state,
// never touch the world RNG (other systems roll exactly as before) and agree on every machine of an online room.
// Only exactly-rounded arithmetic: +, -, *, /, floor.

export const SEASONS = {
  days: 6, // days per season: a year is 4 x DAYS
  names: ['ฤดูใบไม้ผลิ', 'ฤดูร้อน', 'ฤดูใบไม้ร่วง', 'ฤดูหนาว'],
  keys: ['spring', 'summer', 'autumn', 'winter'],
  field: [1, 1.1, 1.3, 0.25], // food from fields: the autumn harvest, a fallow winter
  happy: [5, 0, 0, 0], // the town's mood in spring
  firewood: 1, // wood each finished house burns a winter's day; without it the town is cold
  cold: 15, // happiness lost on a cold day
  plague: [1, 1, 1, 2], // the daily plague chance x this
  drought: [0.5, 2, 1, 0], // the daily drought chance x this
  flood: [2, 0.5, 1, 0], // the daily flood chance x this (snowmelt in spring)
};

/**
 * Weather: a slow "wetness" (smooth noise over the days, a few days per spell) crossing each season's lines.
 * In winter rain falls as snow. Storms bring lightning; wet days damp fires; snow and storms slow walkers.
 */
export const WEATHER = {
  spell: 2.5, // days the wetness takes to change
  rain: [0.55, 0.7, 0.52, 0.5], // wetness at which it rains (snows in winter), per season
  cloud: 0.14, // overcast this far below the rain line
  storm: [0.33, 0.2, 0.33, 0.34], // a storm (a blizzard in winter) this far above it
  walk: { snow: 0.85, storm: 0.9 }, // walking speed x this
  lightning: 6, // a storm day's lightning-fire chance x this
  damp: 0.3, // a wet day's fire spread x this, and fires stop growing
  names: { clear: 'ฟ้าใส', cloudy: 'ครึ้มฟ้า', rain: 'ฝนตก', storm: 'พายุฝนฟ้าคะนอง', snow: 'หิมะตก', blizzard: 'พายุหิมะ' },
};

/** The season of day `day` (default today): { index, key, name, day (1-based in the season), year (1-based) }. */
export function seasonOf(world, day = world.day) {
  const n = Math.floor(day / SEASONS.days);
  const index = n % 4;
  return { index, key: SEASONS.keys[index], name: SEASONS.names[index], day: day - n * SEASONS.days + 1, year: Math.floor(n / 4) + 1 };
}

// an integer hash to [0, 1)
function hash01(a, b, c) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** How wet the sky is over a town on a day, 0..1: value noise over the days, eased between knots. */
export function wetness(world, cityId, day = world.day) {
  const seed = world.map.seed | 0;
  const x = day / WEATHER.spell + cityId * 7.31;
  const i = Math.floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash01(seed, i, cityId), b = hash01(seed, i + 1, cityId);
  return a + (b - a) * u;
}

/** Today's weather over a town: 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'blizzard'. */
export function weatherOf(world, city, day = world.day) {
  if (!city) return 'clear';
  const s = seasonOf(world, day).index;
  const w = wetness(world, city.id, day), line = WEATHER.rain[s];
  if (w >= line + WEATHER.storm[s]) return s === 3 ? 'blizzard' : 'storm';
  if (w >= line) return s === 3 ? 'snow' : 'rain';
  if (w >= line - WEATHER.cloud) return 'cloudy';
  return 'clear';
}

export const isWet = (kind) => kind === 'rain' || kind === 'storm' || kind === 'snow' || kind === 'blizzard';
export const isStorm = (kind) => kind === 'storm' || kind === 'blizzard';

/** Food from fields x this, for the season. */
export const seasonField = (world) => SEASONS.field[seasonOf(world).index];

const today = new WeakMap(); // city -> { day, seed, kind }: the weather is asked for every walker every tick

/** Today's weather over a town, remembered for the day. */
export function weatherToday(world, city) {
  let c = today.get(city);
  if (!c || c.day !== world.day || c.seed !== world.map.seed) today.set(city, (c = { day: world.day, seed: world.map.seed, kind: weatherOf(world, city) }));
  return c.kind;
}

/** A walker in this town's weather moves at this speed. */
export function weatherWalk(world, city) {
  if (!city) return 1;
  const k = weatherToday(world, city);
  if (k === 'snow') return WEATHER.walk.snow;
  if (k === 'blizzard') return WEATHER.walk.snow * WEATHER.walk.storm;
  if (k === 'storm') return WEATHER.walk.storm;
  return 1;
}

const SEASON_NEWS = [
  'ฤดูใบไม้ผลิมาแล้ว หิมะละลาย ไร่กลับมาให้ผล (ระวังน้ำท่วม)',
  'เข้าสู่ฤดูร้อน ไร่ให้ผลดี แต่ระวังภัยแล้งและพายุฟ้าคะนอง',
  'ฤดูใบไม้ร่วงมาแล้ว ฤดูเก็บเกี่ยว ไร่ให้ผลมากที่สุด ตุนอาหารและฟืนไว้ก่อนหนาว',
  'ฤดูหนาวมาแล้ว ไร่แทบไม่ให้ผล บ้านทุกหลังเผาฟืนวันละ 1 ไม้',
];

/**
 * The morning's winter firewood: each finished house burns SEASONS.firewood wood. Returns the happiness change
 * for the day (the spring bonus, or the cold when the wood runs short). `spend` and `countDone` from city.js.
 */
export function seasonEndOfDay(world, city, { spend, countDone, logEvent }) {
  const s = seasonOf(world);
  if (s.day === 1 && world.day > 0) logEvent(world, city, 'season', SEASON_NEWS[s.index], city.hall.x, city.hall.y);
  if (s.index !== 3) return SEASONS.happy[s.index];
  const need = countDone(city, 'house') * SEASONS.firewood;
  const have = Math.floor(city.res.wood ?? 0);
  if (need <= have) {
    if (need) spend(city, 'wood', need);
    city.cold = 0;
    return 0;
  }
  if (have) spend(city, 'wood', have);
  if (!city.cold) logEvent(world, city, 'cold', `${city.name}ไม่มีฟืนพอให้ความอบอุ่น ชาวเมืองหนาวสั่น`, city.hall.x, city.hall.y);
  city.cold = (city.cold ?? 0) + 1;
  return -SEASONS.cold;
}

/** For the UI: { season, seasonKey, day, days, year, weather, weatherName }. */
export function seasonStats(world, city) {
  const s = seasonOf(world);
  const w = weatherOf(world, city);
  return { season: s.name, seasonKey: s.key, day: s.day, days: SEASONS.days, year: s.year, weather: w, weatherName: WEATHER.names[w], cold: city?.cold ?? 0 };
}
