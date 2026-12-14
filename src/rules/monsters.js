// Monsters of the gates (dungeon.js): what each kind is and how one fights, inside a dungeon or broken out into the
// world. A monster's numbers grow with its level (MOB): a gate of rank E holds level ~3 monsters, one of rank S
// level ~75 (hunter.js RANKS). Plain data and pure helpers; no Phaser, no Math.random.

/** Growth per level above 1: hp and attack scale by (1 + per × (level − 1)); armour adds; XP scales. */
export const MOB = { hpPer: 0.16, atkPer: 0.2, armorPer: 0.12, xpPer: 0.2, villagerHit: 0.25 };

/**
 * tier: the lowest gate rank (0 = E .. 5 = S) a kind appears in. hp, atk, armor at level 1; speed in tiles per
 * second; reach in tiles (a ranged kind shoots from there); rate: seconds between blows; windup: the tell before a
 * blow lands (a king can dash out of it); sense: tiles it notices a king from; scale: drawn size. A boss has a slam
 * (every `every` s, a `windup` s tell, everything within `r` takes atk × mult) and calls `adds` once at half HP.
 */
export const MOBS = {
  goblin: { name: 'ก็อบลินถ้ำ', tier: 0, hp: 26, atk: 6, armor: 1, speed: 2.1, reach: 1.1, rate: 1.3, windup: 0.4, sense: 7, xp: 8 },
  wolf: { name: 'หมาป่าเขี้ยวเหล็ก', tier: 0, hp: 30, atk: 7, armor: 1, speed: 3.0, reach: 1.1, rate: 1.1, windup: 0.3, sense: 9, xp: 10, beast: true },
  shaman: { name: 'ก็อบลินหมอผี', tier: 1, hp: 22, atk: 8, armor: 0, speed: 1.9, reach: 5, rate: 2.4, windup: 0.6, sense: 8, xp: 12, ranged: true },
  skeleton: { name: 'ทหารโครงกระดูก', tier: 2, hp: 34, atk: 9, armor: 4, speed: 1.9, reach: 1.2, rate: 1.4, windup: 0.45, sense: 7, xp: 16 },
  orc: { name: 'ออร์กขวานหนัก', tier: 3, hp: 52, atk: 13, armor: 6, speed: 1.8, reach: 1.4, rate: 1.9, windup: 0.6, sense: 7, xp: 26, scale: 1.25 },
  wraith: { name: 'วิญญาณเงา', tier: 4, hp: 40, atk: 9, armor: 3, speed: 2.7, reach: 1.3, rate: 1.2, windup: 0.35, sense: 9, xp: 30 },
  golem: { name: 'โกเลมหินผา', tier: 5, hp: 90, atk: 13, armor: 12, speed: 1.4, reach: 1.6, rate: 2.4, windup: 0.8, sense: 6, xp: 60, scale: 1.45 },
  // bosses
  chief: { name: 'หัวหน้าเผ่าก็อบลิน', tier: 0, boss: true, hp: 200, atk: 9, armor: 3, speed: 1.9, reach: 1.5, rate: 1.6, windup: 0.5, sense: 8, xp: 70, scale: 1.45, slam: { every: 7, windup: 1, r: 2.5, mult: 1.8 }, adds: 'goblin' },
  knight: { name: 'อัศวินกระดูกดำ', tier: 2, boss: true, hp: 260, atk: 11, armor: 7, speed: 1.9, reach: 1.6, rate: 1.6, windup: 0.5, sense: 8, xp: 110, scale: 1.45, slam: { every: 6.5, windup: 1, r: 2.8, mult: 1.9 }, adds: 'skeleton' },
  lord: { name: 'จ้าวหินดำ', tier: 4, boss: true, hp: 400, atk: 14, armor: 12, speed: 1.6, reach: 1.8, rate: 1.8, windup: 0.6, sense: 8, xp: 180, scale: 1.7, slam: { every: 6, windup: 1.1, r: 3.2, mult: 2 }, adds: 'wraith' },
};

/** The kinds a gate of rank r (0..5) holds, and its boss. */
export const POOL = [['goblin', 'wolf'], ['goblin', 'wolf', 'shaman'], ['skeleton', 'wolf', 'shaman'], ['orc', 'skeleton', 'shaman'], ['wraith', 'orc', 'skeleton'], ['golem', 'wraith', 'orc']];
export const BOSS = ['chief', 'chief', 'knight', 'knight', 'lord', 'lord'];

export const mobHp = (key, level) => Math.round(MOBS[key].hp * (1 + MOB.hpPer * (level - 1)));
export const mobAtk = (key, level) => MOBS[key].atk * (1 + MOB.atkPer * (level - 1));
export const mobArmor = (key, level) => MOBS[key].armor + MOB.armorPer * (level - 1);
export const mobXpOf = (key, level) => Math.round(MOBS[key].xp * (1 + MOB.xpPer * (level - 1)));

/** A new monster (plain data; the caller puts it in a dungeon's list or the world's animals). */
export function makeMob(id, key, level, x, y) {
  const hp = mobHp(key, level);
  return {
    id, mob: key, level, x, y, hp, maxHp: hp, atk: mobAtk(key, level), armor: mobArmor(key, level),
    state: 'idle', t: 0, stunT: 0, hurtT: 0, swingT: 0, fx: 0, fy: 1, targetId: 0, path: [],
    slamT: MOBS[key].slam ? MOBS[key].slam.every * 0.6 : 0, called: false,
  };
}
