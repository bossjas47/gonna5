// The hunter system around each king: a rank from E to S, five stats raised with points from levels and daily
// quests, mana and skills the system grants at set levels, and the daily quest (with a penalty zone for a king
// who was out that day and did not finish it). Pure numbers and state on the king; king.js runs combat and
// dungeon.js the penalty zone. No Phaser; deterministic (no Math.random, exactly rounded math only).

export const STATS = ['str', 'agi', 'vit', 'sen', 'int'];
export const STAT_NAME = { str: 'แรง', agi: 'ว่องไว', vit: 'อึด', sen: 'สัมผัส', int: 'ปัญญา' };

export const HUNTER = {
  base: 10, // every stat starts here (plus the race's lean)
  lean: { // a race leans to one stat (or a little of each)
    ice: { int: 2 }, fire: { str: 2 }, dragon: { vit: 2 }, shadow: { agi: 2 }, necro: { int: 2 }, demon: { str: 2 },
    human: { str: 1, vit: 1 },
  },
  perLevel: 5, // stat points a level up gives
  maxLevel: 100,
  // what a point above the base is worth
  hp: 12, hpLevel: 8, // max HP per vit point and per level
  atk: 0.05, atkLevel: 0.6, // +5% of the race's attack per str point, plus a flat 0.6 per level
  armor: 0.3, // per vit point
  rate: 0.02, minRate: 0.35, // swings per second grow 2% per agi point; never faster than one swing per 0.35 s
  speed: 0.01, maxSpeed: 0.5, // +1% walking speed per agi point, at most +50%
  crit: 0.05, critPer: 0.005, critMax: 0.5, critHit: 1.8, // crit chance and the blow it lands
  mana: 40, manaPer: 6, manaLevel: 2, // max mana: 40 + 6 per int point + 2 per level
  manaRegen: 1.5, manaRegenPer: 0.08, // mana per second
  power: 0.02, // skill damage +2% per int point
  sight: 0.05, // extra fog sight per sen point
};

/** Ranks by level; a rank's `level` is the level of the gates (dungeon.js) of that rank. */
export const RANKS = [
  { key: 'E', from: 1, level: 2, color: '#b8c6d4' },
  { key: 'D', from: 10, level: 12, color: '#7fcf7a' },
  { key: 'C', from: 20, level: 24, color: '#e8d25a' },
  { key: 'B', from: 35, level: 38, color: '#f0963c' },
  { key: 'A', from: 50, level: 55, color: '#e85a4a' },
  { key: 'S', from: 70, level: 75, color: '#b07cf0' },
];
export const rankIndex = (level) => RANKS.reduce((r, R, i) => (level >= R.from ? i : r), 0);
export const rankOf = (level) => RANKS[rankIndex(level)].key;

/**
 * Skills the system grants at set levels (a slot each, keys 1-5). mana and cd in seconds; mult times attack (x power);
 * r: reach in tiles. dash: a burst along the facing, unhurt while it lasts. whirl: everything around him. step: behind
 * the nearest foe, a sure crit. rage: a buff. quake: a cone that stuns.
 */
export const SKILLS = [
  { key: 'dash', name: 'พุ่งหลบ', level: 1, mana: 8, cd: 2.5, dist: 3, guard: 0.35, desc: 'พุ่งไปข้างหน้า 3 ไทล์ ไม่โดนโจมตีระหว่างพุ่ง' },
  { key: 'whirl', name: 'ดาบวงเดือน', level: 4, mana: 18, cd: 6, mult: 1.6, r: 1.9, desc: 'หมุนฟันรอบตัว โดนทุกตัวในระยะ 1.9 ไทล์' },
  { key: 'step', name: 'ก้าวเงา', level: 10, mana: 26, cd: 9, mult: 2.6, r: 6, desc: 'หายตัวไปโผล่หลังศัตรูที่ใกล้ที่สุด (6 ไทล์) แล้วแทงคริติคอล' },
  { key: 'rage', name: 'เลือดเดือด', level: 18, mana: 35, cd: 30, time: 8, atk: 0.35, speed: 0.25, desc: '8 วินาที: โจมตีแรงขึ้น 35% เดินและฟันเร็วขึ้น 25%' },
  { key: 'quake', name: 'แผ่นดินแยก', level: 28, mana: 50, cd: 14, mult: 2.8, r: 4, stun: 1.5, desc: 'กระแทกพื้นเป็นรูปกรวย 4 ไทล์ ศัตรูมึน 1.5 วินาที' },
];
export const skillByKey = Object.fromEntries(SKILLS.map((s) => [s.key, s]));

/**
 * The daily quest: a new one every DAYS game days (a game day is two minutes, so this is a quest every six); all three
 * done = the reward. A king who played in that time (took input) and left it unfinished goes to the penalty zone.
 */
export const DAILY = {
  days: 3,
  kills: (level) => 6 + 2 * Math.floor(level / 5), // foes to strike down
  walk: 150, // tiles to walk
  swings: 60, // blows of the sword (hit or miss)
  points: 3, xp: (level) => 30 * level, // the reward
};

/** The king's stat block (made on first use, so kings from older room logs get one too). */
export function statsOf(k) {
  if (!k.stat) {
    const lean = HUNTER.lean[k.race] ?? {};
    k.stat = Object.fromEntries(STATS.map((s) => [s, HUNTER.base + (lean[s] ?? 0)]));
    k.points ??= HUNTER.perLevel * Math.max(0, (k.level ?? 1) - 1); // levels gained before the system came
    k.mana ??= 0;
    k.cds ??= {};
    k.buffs ??= {};
    k.mana = maxMana(k);
  }
  return k.stat;
}

const above = (k, s) => statsOf(k)[s] - HUNTER.base;

export const hpOf = (raceHp, k) => Math.round(raceHp + above(k, 'vit') * HUNTER.hp + (k.level - 1) * HUNTER.hpLevel);
export const atkOf = (raceAtk, k) => raceAtk * (1 + above(k, 'str') * HUNTER.atk) * (1 + (k.buffs?.rage > 0 ? skillByKey.rage.atk : 0)) + (k.level - 1) * HUNTER.atkLevel;
export const armorOf = (raceArmor, k) => raceArmor + above(k, 'vit') * HUNTER.armor;
export const rateOf = (raceRate, k) => Math.max(HUNTER.minRate, raceRate / ((1 + above(k, 'agi') * HUNTER.rate) * (k.buffs?.rage > 0 ? 1 + skillByKey.rage.speed : 1)));
export const speedOf = (raceSpeed, k) => raceSpeed * (1 + Math.min(HUNTER.maxSpeed, above(k, 'agi') * HUNTER.speed)) * (k.buffs?.rage > 0 ? 1 + skillByKey.rage.speed : 1);
export const critOf = (k) => Math.min(HUNTER.critMax, HUNTER.crit + above(k, 'sen') * HUNTER.critPer);
export const maxMana = (k) => Math.round(HUNTER.mana + above(k, 'int') * HUNTER.manaPer + (k.level - 1) * HUNTER.manaLevel);
export const manaRegen = (k) => HUNTER.manaRegen + above(k, 'int') * HUNTER.manaRegenPer;
export const powerOf = (k) => 1 + above(k, 'int') * HUNTER.power;
export const sightBonus = (k) => Math.floor(above(k, 'sen') * HUNTER.sight);

/** Spend one point on a stat; '' or why not. */
export function addStat(k, stat) {
  statsOf(k);
  if (!STATS.includes(stat)) return 'ไม่มีค่าสถานะนี้';
  if (!(k.points > 0)) return 'ไม่มีแต้มเหลือ';
  k.points--;
  k.stat[stat]++;
  return '';
}

/** The skills a king of this level has, in slot order. */
export const skillsAt = (level) => SKILLS.filter((s) => level >= s.level);

/** A new daily quest for king k. */
export function newDaily(k, day) {
  k.daily = { day, until: (Math.floor(day / DAILY.days) + 1) * DAILY.days, kills: 0, walk: 0, swings: 0, goal: { kills: DAILY.kills(k.level), walk: DAILY.walk, swings: DAILY.swings }, done: false, active: false };
  return k.daily;
}
export const dailyDone = (q) => q.kills >= q.goal.kills && q.walk >= q.goal.walk && q.swings >= q.goal.swings;

/** Ticks of the quest: what = 'kills' | 'walk' | 'swings'. Returns true when this finishes the quest. */
export function dailyTick(k, what, n = 1) {
  const q = k.daily;
  if (!q || q.done) return false;
  q[what] = Math.min(q.goal[what], q[what] + n);
  if (!dailyDone(q)) return false;
  q.done = true;
  return true;
}
