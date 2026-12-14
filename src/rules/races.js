// The seven races of the kings (docs/features/races): each has a trait (a passive on every blow or on the king) and a
// kit of four skills in slots 2-5; slot 1 (dash) is the same for all. Slots cost the same mana and cooldown in every
// race (SLOTS), so races differ in what a skill does, not in how much. Elements: each race beats the next one in
// ELEMENTS by ELEMENT.edge (and loses to the one before), between kings and soldiers of towns of those races.
// Plain data and pure helpers; skills.js runs them. No Phaser, no Math.random.

export const RACE_ORDER = ['ice', 'fire', 'giant', 'shadow', 'necro', 'dragon', 'demon'];

/** Mana, cooldown (s) and level by slot (0 = dash). */
export const SLOTS = [
  { level: 1, mana: 8, cd: 2.5 },
  { level: 4, mana: 18, cd: 6 },
  { level: 10, mana: 26, cd: 9 },
  { level: 18, mana: 35, cd: 30 },
  { level: 28, mana: 50, cd: 14 },
];

/**
 * Traits. ice: blows chill (slow per stack; at max the foe freezes; a blow on a frozen foe shatters it for more).
 * fire: blows burn (dps × attack for time s); a burning foe that falls bursts. giant: every `every`-th swing knocks
 * back and stuns; into a wall: a longer stun and a bonus blow. shadow: the first blow after `ambush` s out of a fight
 * is a crit of `hit`; standing still `hide` s hides him from foes farther than `seen` tiles. necro: kills leave
 * corpses for `corpse` s (raised by his skills) and give `soul` mana; one bound skeleton always walks with him (`bound`:
 * its attack; `back` s after he rises or it is lost, a new one stands up; it goes through gates with him and is not in allyCap). dragon: below `below` of his HP, armour and
 * regeneration surge for `time` s (once per `cd` s). demon: leech of the damage dealt; a kill heals and stacks fury.
 */
export const TRAITS = {
  ice: { name: 'เยือกแข็ง', per: 0.15, max: 3, time: 2, freeze: 1.2, shatter: 0.5, desc: 'ฟันแล้วศัตรูช้าลง ซ้อน 3 ครั้งแช่แข็ง ตีตัวที่แข็งอยู่แตกแรงขึ้น 50%' },
  fire: { name: 'เผาไหม้', dps: 0.2, time: 3, boom: 1.5, boomMult: 0.5, desc: 'ฟันแล้วติดไฟ 3 วิ ศัตรูที่ตายตอนติดไฟระเบิดใส่ตัวข้าง ๆ' },
  giant: { name: 'กระแทก', every: 3, knock: 1.5, stun: 0.5, wallStun: 1, wallMult: 0.5, desc: 'ฟันครั้งที่ 3 ผลักศัตรู 1.5 ไทล์ ชนกำแพงมึนนานขึ้นและเจ็บเพิ่ม' },
  shadow: { name: 'ซุ่มโจมตี', ambush: 3, hit: 2.2, hide: 1.5, seen: 2, desc: 'ไม่ได้สู้ 3 วิ ตีแรกคริติคอล ×2.2 · ยืนนิ่ง 1.5 วิ ศัตรูมองไม่เห็น' },
  necro: { name: 'เก็บวิญญาณ', corpse: 15, soul: 6, bound: { atk: 0.9, back: 5 }, desc: 'มีโครงกระดูกคู่กาย 1 ตัวเสมอ (ตายแล้วลุกใหม่ใน 5 วิ) · ศัตรูที่ล้มทิ้งศพไว้ 15 วิ ให้ปลุกได้ และได้มานา 6' },
  dragon: { name: 'เลือดมังกร', below: 0.3, time: 6, armor: 0.4, regen: 3, cd: 60, desc: 'HP ต่ำกว่า 30% เกราะ +40% ฟื้น HP ×3 นาน 6 วิ (ทุก 60 วิ)' },
  demon: { name: 'กระหายเลือด', leech: 0.1, heal: 0.08, fury: 0.05, furyMax: 5, furyTime: 10, desc: 'ดูดเลือด 10% ฆ่าแล้วฟื้น 8% และโจมตี +5% (ซ้อน 5 ครั้ง)' },
};

/** Elements: each beats the next (the last beats the first). */
export const ELEMENTS = ['fire', 'ice', 'dragon', 'giant', 'necro', 'shadow', 'demon'];
export const ELEMENT = { edge: 0.15 };
/** Damage from a fighter of race a on one of race b. */
export function elementMult(a, b) {
  const i = ELEMENTS.indexOf(a), j = ELEMENTS.indexOf(b);
  if (i < 0 || j < 0 || i === j) return 1;
  if ((i + 1) % ELEMENTS.length === j) return 1 + ELEMENT.edge;
  if ((j + 1) % ELEMENTS.length === i) return 1 - ELEMENT.edge;
  return 1;
}

/** Statuses (skills.js): a boss takes them for half as long and is knocked half as far. */
export const STATUS = { boss: 0.5, curse: 0.3, blind: 0.5 };

/**
 * Skill kinds (skills.js `cast`): bolt (projectile toward the aim: range, speed, pierce, boom radius, count/spread,
 * homing), nova (around him), zone (on the ground at the aim or on him: r, time, every, mult per tick, delay + burst),
 * buff (fx while it lasts), dash (toward the aim, a trail of zones), step, cone, leap (to the aim, a nova on landing),
 * channel (cone or beam every `every` s for `time` s), summon (from corpses or clones), pull, combo.
 * mult: × attack × power (int). st: statuses each hit gives: chill (stacks), burn, stun (s), knock (tiles), slow,
 * blind, curse (s). aim: how the HUD aims it (line, circle, cone, self, target).
 */
export const DASH = { key: 'dash', name: 'พุ่งหลบ', kind: 'dash', aim: 'line', dist: 3, guard: 0.35, desc: 'พุ่งไป 3 ไทล์ ไม่โดนโจมตีระหว่างพุ่ง' };

export const KITS = {
  ice: [
    { key: 'icelance', name: 'หอกน้ำแข็ง', kind: 'bolt', aim: 'line', range: 7, speed: 12, mult: 1.3, pierce: true, st: { chill: 2 }, desc: 'หอกพุ่งทะลุ 7 ไทล์ เยือก 2 ชั้น' },
    { key: 'icefield', name: 'ลานน้ำแข็ง', kind: 'zone', aim: 'circle', range: 6, r: 2.5, time: 4, every: 1, mult: 0.3, st: { chill: 1, slow: 0.4 }, haste: 0.2, desc: 'ลานน้ำแข็ง 4 วิ ศัตรูช้า 40% เยือกทุกวิ ราชาบนลานเร็วขึ้น' },
    { key: 'iceskin', name: 'เกราะน้ำแข็ง', kind: 'buff', aim: 'self', time: 8, fx: { armor: 0.6, thorns: 1 }, end: { r: 2, mult: 1, st: { chill: 2 } }, desc: '8 วิ เกราะ +60% คนตีโดนเยือก หมดแล้วแตกใส่รอบตัว' },
    { key: 'blizzard', name: 'พายุหิมะ', kind: 'zone', aim: 'circle', range: 7, r: 4, time: 5, every: 0.5, mult: 0.25, st: { chill: 1 }, desc: 'พายุ 5 วิ วง 4 ไทล์ เยือกต่อเนื่องจนแข็ง' },
  ],
  fire: [
    { key: 'fireball', name: 'ลูกไฟ', kind: 'bolt', aim: 'line', range: 8, speed: 11, mult: 1.5, boom: 1.5, st: { burn: 1 }, desc: 'ลูกไฟ 8 ไทล์ ระเบิดวง 1.5 ติดไฟ' },
    { key: 'flamewalk', name: 'ทางเพลิง', kind: 'dash', aim: 'line', dist: 4, guard: 0.2, trail: { r: 0.9, time: 3, every: 0.5, mult: 0.25, st: { burn: 1 } }, desc: 'พุ่ง 4 ไทล์ ทิ้งรอยไฟ 3 วิ' },
    { key: 'blaze', name: 'ร่างเพลิง', kind: 'buff', aim: 'self', time: 8, fx: { atk: 0.25, burn: 1 }, aura: { r: 1.5, every: 0.5, mult: 0.15, st: { burn: 1 } }, desc: '8 วิ ไฟรอบตัว โจมตี +25% ไฟแรงขึ้น 2 เท่า' },
    { key: 'meteor', name: 'อุกกาบาต', kind: 'zone', aim: 'circle', range: 8, r: 3, delay: 1, burst: 3.2, time: 3, every: 0.5, mult: 0.2, st: { burn: 1 }, desc: 'ตกหลัง 1 วิ วง 3 ไทล์ แรง ×3.2 ทิ้งพื้นไฟ' },
  ],
  giant: [
    { key: 'stomp', name: 'กระทืบพื้น', kind: 'nova', aim: 'self', r: 2.2, mult: 1.4, st: { stun: 1 }, desc: 'รอบตัว 2.2 ไทล์ มึน 1 วิ' },
    { key: 'boulder', name: 'ขว้างหิน', kind: 'bolt', aim: 'line', range: 8, speed: 9, mult: 2.2, boom: 1, st: { knock: 1 }, desc: 'หินก้อนโต 8 ไทล์ แรง ×2.2 แตกกระจาย' },
    { key: 'mountain', name: 'ร่างภูผา', kind: 'buff', aim: 'self', time: 8, fx: { taken: -0.5, steady: 1, knockAll: 1 }, desc: '8 วิ รับดาเมจครึ่งเดียว ไม่ติดมึน ทุกการฟันผลัก' },
    { key: 'landslide', name: 'แผ่นดินถล่ม', kind: 'cone', aim: 'cone', range: 5, r: 5, mult: 3, st: { knock: 2 }, desc: 'กรวย 5 ไทล์ แรง ×3 ผลัก 2 ไทล์' },
  ],
  shadow: [
    { key: 'knives', name: 'มีดเงา', kind: 'bolt', aim: 'line', range: 6, speed: 13, mult: 0.8, count: 3, spread: 0.3, desc: 'มีด 3 เล่มเป็นพัด 6 ไทล์' },
    { key: 'step', name: 'ก้าวเงา', kind: 'step', aim: 'target', range: 6, mult: 2.6, reset: true, desc: 'โผล่หลังศัตรู (6 ไทล์) แทงคริติคอล ฆ่าได้คูลดาวน์รีเซ็ต' },
    { key: 'smoke', name: 'ม่านควัน', kind: 'zone', aim: 'self', r: 3, time: 5, every: 0.5, mult: 0, st: { blind: 1 }, hide: true, desc: 'ควัน 5 วิ ศัตรูข้างในตีพลาดครึ่งหนึ่ง ราชาล่องหน' },
    { key: 'clones', name: 'ร่างแยก', kind: 'summon', aim: 'self', ally: 'clone', count: 2, life: 8, atk: 0.4, desc: 'เงา 2 ร่าง 8 วิ ตีแรง 40%' },
  ],
  necro: [
    { key: 'soulbolt', name: 'ลูกศรวิญญาณ', kind: 'bolt', aim: 'line', range: 7, speed: 8, mult: 1.2, count: 2, spread: 0.25, homing: true, st: { slow: 0.35 }, desc: 'ลูกศรวิญญาณ 2 ดอกไล่เป้า 7 ไทล์ ศัตรูช้าลง' },
    { key: 'raise', name: 'ปลุกศพ', kind: 'summon', aim: 'circle', range: 6, r: 4, ally: 'skeleton', life: 30, atk: 0.75, corpses: true, desc: 'ศพในวง 4 ไทล์ลุกเป็นโครงกระดูก 30 วิ' },
    { key: 'drain', name: 'ดูดชีวิต', kind: 'channel', aim: 'target', range: 7, time: 3, every: 0.25, mult: 0.22, heal: 1, desc: 'ลำแสง 3 วิ ดูด HP ศัตรูมาเป็นของตัวเอง' },
    { key: 'curse', name: 'คำสาปมรณะ', kind: 'zone', aim: 'circle', range: 7, r: 4, burst: 0.8, time: 0, st: { curse: 8 }, desc: 'วง 4 ไทล์ ศัตรูรับดาเมจ +30% 8 วิ ตายแล้วลุกเป็นของเรา' },
  ],
  dragon: [
    { key: 'breath', name: 'ลมหายใจไฟ', kind: 'channel', aim: 'cone', range: 3.5, cone: true, time: 1.5, every: 0.25, mult: 0.4, st: { burn: 1 }, desc: 'พ่นไฟเป็นกรวย 3.5 ไทล์ 1.5 วิ' },
    { key: 'wings', name: 'กางปีก', kind: 'leap', aim: 'circle', range: 5, r: 1.8, mult: 1.8, st: { knock: 1 }, desc: 'บินข้ามไป 5 ไทล์ ลงกระแทกวง 1.8' },
    { key: 'scales', name: 'เกล็ดเหล็ก', kind: 'buff', aim: 'self', time: 8, fx: { armor: 0.4, reflect: 0.3 }, desc: '8 วิ เกราะ +40% สะท้อนดาเมจ 30%' },
    { key: 'wyrm', name: 'ร่างมังกร', kind: 'buff', aim: 'self', time: 10, fx: { atk: 0.5, breathe: 1, regen: 2, size: 0.4 }, desc: '10 วิ ร่างใหญ่ ทุกการฟันพ่นไฟ โจมตี +50%' },
  ],
  demon: [
    { key: 'claws', name: 'กรงเล็บนรก', kind: 'combo', aim: 'line', dist: 2, hits: 3, r: 1.6, mult: 0.7, desc: 'พุ่ง 2 ไทล์ ข่วน 3 ครั้ง' },
    { key: 'chain', name: 'โซ่นรก', kind: 'pull', aim: 'line', range: 6, mult: 1.2, st: { stun: 1 }, desc: 'โซ่ดึงศัตรูตัวแรกในแนวมาหาตัว มึน 1 วิ' },
    { key: 'bloodrite', name: 'พิธีเลือด', kind: 'buff', aim: 'self', mana: 15, hp: 0.15, time: 8, fx: { atk: 0.5, leech: 0.1 }, desc: 'จ่าย HP 15% (มานา 15) 8 วิ โจมตี +50% ดูดเลือด +10%' },
    { key: 'hellgate', name: 'ประตูนรก', kind: 'zone', aim: 'circle', range: 7, r: 3, time: 6, every: 0.5, mult: 0.3, pull: 0.8, st: { burn: 1 }, desc: 'บ่อไฟ 6 วิ ดูดศัตรูเข้ากลาง' },
  ],
};

/** A race's five skills in slot order, with level, mana and cooldown filled in from SLOTS. */
const kitCache = {};
export function kitOf(race) {
  if (kitCache[race]) return kitCache[race];
  const kit = [DASH, ...(KITS[race] ?? KITS.giant)].map((s, i) => ({ ...s, slot: i, level: SLOTS[i].level, mana: s.mana ?? SLOTS[i].mana, cd: SLOTS[i].cd }));
  return (kitCache[race] = kit);
}
export const skillOf = (race, key) => kitOf(race).find((s) => s.key === key) ?? null;
/** Every skill of every race (for icons and the scene). */
export const ALL_SKILLS = [DASH, ...RACE_ORDER.flatMap((r) => KITS[r])];

/** How much of its speed a foe (or king) keeps under chill and slow (o.st), never below 0.3. */
export function slowMul(o) {
  const s = o?.st;
  if (!s) return 1;
  let m = 1;
  if (s.chillT > 0) m -= (s.chill ?? 0) * TRAITS.ice.per;
  if (s.slowT > 0) m -= s.slowAmt ?? 0;
  return Math.max(0.3, m);
}
