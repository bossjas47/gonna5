// Kingdom AI: towns of other players govern themselves (army, ships, gold), and every pair of towns of different
// players keeps a relation: an opinion that trade raises and crowded borders and fierce leaders lower. A sim town
// declares war on a town it hates when it is clearly stronger and can march there, sends an expedition to plunder
// it, defends its own, and sues for peace when the war drags on or goes badly. The human player sees all of this
// and answers it (declare war, offer peace, accept an offer, send a gift).
// No Phaser; city.js binds the helpers it shares (see bindKingdom).
import { isAway } from './absence.js';
import { dist } from './iso.js';
import { Rng } from './rng.js';
import { ARMY, setDraft, soldiersOf, orderSoldiers } from './military.js';
import { NAVAL, queueShip, atWar, inTradeReach } from './naval.js';
import { fogAt, UNSEEN } from './fog.js';

export const KINGDOM = {
  every: 10, // s between a sim town's thoughts
  army: { share: [0, 0.08, 0.14, 0.16, 0.18], war: 0.35, min: 4, wary: 1.5 }, // of adults; WARY: more when a neighbour is hostile
  ships: { fishing: 2, merchant: [0, 1, 2, 3, 4], warship: 2, foodShare: 0.6 },
  gift: { spare: 500, gold: 100, fear: 1.5, below: -20 },
};

export const DIPLO = {
  contact: 3, // day from which towns know of each other (word travels with the traders)
  decay: 0.97, // opinion drifts back toward 0 each day
  near: [700, 1200], // halls closer than these (tiles) crowd each other: BORDER per day
  border: [-2.5, -1.2],
  temper: 4, // daily pull of the two leaders' tempers (0 meek .. 1 fierce, 0.5 neutral)
  trade: 4, // a merchant ship's sale between them
  gift: 12, // per GIFT.gold gold given
  jitter: 1,
  war: {
    after: 12, // no wars before this day
    opinion: -40, // a sim town only declares on a town it likes this little
    ratio: 1.25, // and only with this much more strength (soldiers, arms count double)
    bold: [0.7, 1], // a leader this fierce goes to war with no more than this much strength
    min: 6, // soldiers at least
    temper: 0.35, // and only a leader at least this fierce
    weary: 12, // days of war after which the attacker wants peace
    minDays: 3, // no peace in the first days
    losses: 0.5, // or once it lost this share of its soldiers
    truce: 12, // days of guaranteed peace after a war
    tribute: 0.2, // share of the loser's gold paid to the winner at peace
  },
  expedition: { keep: 0.3, min: 6, every: 2 }, // garrison share kept home; soldiers needed; days between waves
};

// a leader's trait sets how fierce the town is
const TEMPER = { กล้าหาญ: 0.8, ตระหนี่: 0.6, ฉลาด: 0.5, ขยัน: 0.45, มีเสน่ห์: 0.35, ใจดี: 0.2 };

let K = null;
export function bindKingdom(api) {
  K = api;
}

const rngOf = (world) => (world.kingdomRng ??= new Rng(world.seed * 6151 + 73));
const playerOf = (city) => city.player ?? 0;
export const isHuman = (world, city) => (world.humans ?? [0]).includes(playerOf(city));
const key = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const hallDist = (a, b) => dist(a.hall.x - b.hall.x, a.hall.y - b.hall.y);

/** The relation between the players of towns a and b (made on first use). */
export function relation(world, a, b) {
  world.relations ??= {};
  const k = key(playerOf(a), playerOf(b));
  return (world.relations[k] ??= { opinion: 0, war: null, truceUntil: 0, offer: null, trades: 0 });
}

export function temperOf(world, city) {
  const leader = world.villagers.find((v) => v.id === city.leaderId);
  city.temperJitter ??= new Rng(world.seed * 977 + city.id * 31).next() * 0.2 - 0.1;
  return Math.max(0, Math.min(1, (TEMPER[leader?.trait] ?? 0.5) + city.temperJitter));
}

/** Fighting strength: soldiers, the armed counting double. */
export function strengthOf(world, city) {
  return soldiersOf(world, city).reduce((n, v) => n + (v.arms ? 2 : 1), 0);
}

const known = (world, a, b) => a !== b && playerOf(a) !== playerOf(b) && world.day >= DIPLO.contact;
export const enemiesOf = (world, city) => world.cities.filter((o) => o !== city && atWar(world, playerOf(city), playerOf(o)));

function say(world, cities, type, text, at) {
  for (const c of cities) K.logEvent(world, c, type, text, at.hall.x, at.hall.y);
}

// ---------------------------------------------------------------- the town's own government (sim towns)

export function govern(world, city) {
  if (isHuman(world, city)) return;
  city.governT = (city.governT ?? 0) - 2;
  if (city.governT > 0) return;
  city.governT = KINGDOM.every;
  governArmy(world, city);
  governShips(world, city);
  if (enemiesOf(world, city).length && !isAway(world, city)) campaign(world, city); // standing in for an absent player: defend only
}

function governArmy(world, city) {
  const adults = city.villagers().filter((v) => !K.isChild(v)).length;
  const war = enemiesOf(world, city).length > 0;
  const hostile = world.cities.some((o) => known(world, city, o) && relation(world, city, o).opinion < -20);
  let want = war
    ? Math.floor(adults * KINGDOM.army.war)
    : Math.floor(adults * KINGDOM.army.share[city.level] * (hostile ? KINGDOM.army.wary : 1));
  if (city.level >= 1 && !war) want = Math.max(want, KINGDOM.army.min);
  const now = soldiersOf(world, city).length;
  if (city.broke) want = Math.min(want, Math.max(0, now - 1)); // can't pay: let one go
  else if (want > now && K.goldToSpare(world, city) < (want - now) * ARMY.wage * 5) want = now; // no money for more wages
  setDraft(world, city, { target: want, mode: war ? 'draft' : 'volunteer' });
}

function governShips(world, city) {
  if (city.level < 1 || (city.shipQueue ?? []).length) return;
  if (!city.buildings.some((b) => b.type === 'harbor' && b.done)) return;
  const mine = (world.ships ?? []).filter((s) => s.cityId === city.id);
  const count = (k) => mine.filter((s) => s.kind === k).length;
  let kind = null;
  if (enemiesOf(world, city).length && count('warship') < KINGDOM.ships.warship && (city.res.iron ?? 0) >= NAVAL.ships.warship.cost.iron) kind = 'warship';
  else if (count('fishing') < KINGDOM.ships.fishing && city.res.food < K.storageCap(city) * KINGDOM.ships.foodShare) kind = 'fishing';
  else if (count('merchant') < (KINGDOM.ships.merchant[city.level] ?? 2) && K.countDone(city, 'market') && world.cities.some((o) => known(world, city, o) && !atWar(world, playerOf(city), playerOf(o)) && inTradeReach(world, city, o))) kind = 'merchant';
  if (!kind) return;
  const cost = NAVAL.ships[kind].cost;
  const spare = { ...cost };
  if (cost.gold && K.goldToSpare(world, city) < cost.gold) return;
  delete spare.gold;
  K.buyFor(world, city, spare);
  queueShip(world, city, kind); // refuses (and costs nothing) if still short
}

// ---------------------------------------------------------------- war on land

/** At war: send an expedition (all but a garrison) to plunder the nearest enemy town, every few days. */
function campaign(world, city) {
  const foes = enemiesOf(world, city).sort((p, q) => hallDist(city, p) - hallDist(city, q));
  const foe = foes.find((o) => relation(world, city, o).path !== false);
  if (!foe) return;
  const out = soldiersOf(world, city).filter((v) => v.order?.kind === 'attack' || v.order?.kind === 'return');
  if (out.length) return; // a wave is in the field
  if (world.day < (city.nextWave ?? 0)) return;
  const free = soldiersOf(world, city).filter((v) => !v.aboard && !v.boarding && v.order?.kind !== 'wall' && !v.posse);
  const send = free.slice(0, Math.floor(free.length * (1 - DIPLO.expedition.keep)));
  if (send.length < DIPLO.expedition.min) return;
  const rel = relation(world, city, foe);
  if (rel.path === undefined || !rel.route?.[city.id]) { // can we walk there at all? asked once per war
    const found = K.landPath(world, city.hall.x, city.hall.y + 1, foe.hall.x, foe.hall.y);
    rel.path = !!found;
    if (!found) return;
    (rel.route ??= {})[city.id] = found.path;
  }
  city.nextWave = world.day + DIPLO.expedition.every;
  orderSoldiers(world, city, send.map((v) => v.id), { kind: 'attack', cityId: foe.id, x: foe.hall.x, y: foe.hall.y, route: rel.route[city.id] });
  say(world, [city], 'war', `ส่งทหาร ${send.length} นายบุก${foe.name}`, city);
  say(world, [foe], 'war', `กองทัพ${city.name} ${send.length} นายกำลังเดินทัพมาบุก!`, foe);
}

/** Players start a war: records it, tells both sides. */
export function declareWar(world, a, b) {
  if (a === b || playerOf(a) === playerOf(b) || atWar(world, playerOf(a), playerOf(b))) return 'ทำสงครามกันอยู่แล้ว';
  const rel = relation(world, a, b);
  if (world.day < rel.truceUntil) return `อยู่ในช่วงสงบศึกถึงวันที่ ${rel.truceUntil}`;
  world.wars.push([playerOf(a), playerOf(b)]);
  rel.war = { start: world.day, by: playerOf(a), losses: { [playerOf(a)]: 0, [playerOf(b)]: 0 }, size: { [playerOf(a)]: soldiersOf(world, a).length, [playerOf(b)]: soldiersOf(world, b).length }, plunder: { [playerOf(a)]: 0, [playerOf(b)]: 0 } };
  rel.offer = null;
  rel.opinion = Math.min(rel.opinion, -50);
  say(world, [a, b], 'war', `${a.name} ประกาศสงครามกับ${b.name}!`, b);
  return '';
}

/** End the war between a's and b's players; the side that did worse pays tribute. */
export function makePeace(world, a, b) {
  const pa = playerOf(a), pb = playerOf(b);
  if (!atWar(world, pa, pb)) return;
  world.wars = world.wars.filter(([p, q]) => !((p === pa && q === pb) || (p === pb && q === pa)));
  const rel = relation(world, a, b);
  const w = rel.war;
  const score = (p) => (w ? w.plunder[p] - w.losses[p] * 10 : 0);
  const [loser, winner] = score(pa) < score(pb) ? [a, b] : [b, a];
  const tribute = Math.floor(Math.max(0, loser.res.gold) * DIPLO.war.tribute);
  if (tribute && score(pa) !== score(pb)) {
    K.spend(loser, 'gold', tribute);
    K.gain(winner, 'gold', tribute);
  }
  rel.war = null;
  rel.offer = null;
  rel.route = null;
  rel.path = undefined;
  rel.truceUntil = world.day + DIPLO.war.truce;
  rel.opinion = -10;
  for (const c of [a, b]) {
    const back = soldiersOf(world, c).filter((v) => v.order?.kind === 'attack').map((v) => v.id);
    if (back.length) orderSoldiers(world, c, back, { kind: 'return' });
  }
  say(world, [a, b], 'peace', `${a.name} กับ${b.name} สงบศึกแล้ว${tribute && score(pa) !== score(pb) ? ` ${loser.name} จ่ายทอง ${tribute} ให้${winner.name}` : ''}`, a);
}

/** A soldier of `victim`'s town fell to `killer`'s: counted for the war. */
export function countLoss(world, killer, victim) {
  const w = relation(world, killer, victim).war;
  if (w) w.losses[playerOf(victim)] = (w.losses[playerOf(victim)] ?? 0) + 1;
}
export function countPlunder(world, raider, victim, gold) {
  const w = relation(world, raider, victim).war;
  if (w) w.plunder[playerOf(raider)] = (w.plunder[playerOf(raider)] ?? 0) + gold;
}

/** How a side is doing: it wants out when weary, beaten or bled. */
function wantsPeace(world, city, foe) {
  const w = relation(world, city, foe).war;
  if (!w || world.day - w.start < DIPLO.war.minDays) return false;
  const p = playerOf(city);
  const lost = w.losses[p] / Math.max(1, w.size[p]);
  const weak = strengthOf(world, city) < strengthOf(world, foe) * 0.6;
  return world.day - w.start >= DIPLO.war.weary || lost >= DIPLO.war.losses || weak;
}

// ---------------------------------------------------------------- the human player's answers

/** Human: offer peace. A sim town accepts if it wants peace too, or the war has gone on a while and it is not winning. */
export function offerPeace(world, me, them) {
  const rel = relation(world, me, them);
  if (!rel.war) return 'ไม่ได้ทำสงครามกันอยู่';
  if (rel.offer?.from === playerOf(them)) { makePeace(world, me, them); return ''; } // they asked first: accept
  const days = world.day - rel.war.start;
  const winning = strengthOf(world, them) > strengthOf(world, me) * 1.5 && rel.war.losses[playerOf(them)] < rel.war.losses[playerOf(me)];
  if (days >= DIPLO.war.minDays && (wantsPeace(world, them, me) || !winning)) {
    makePeace(world, me, them);
    return '';
  }
  K.logEvent(world, me, 'war', `${them.name} ปฏิเสธการสงบศึก`, them.hall.x, them.hall.y);
  return `${them.name} ปฏิเสธ`;
}

/** Human (or a sim town): send gold to win a town over. */
export function sendGift(world, from, to, gold = KINGDOM.gift.gold) {
  if (from.res.gold < gold) return 'ทองไม่พอ';
  if (atWar(world, playerOf(from), playerOf(to))) return 'ทำสงครามกันอยู่';
  K.spend(from, 'gold', gold);
  K.gain(to, 'gold', gold);
  const rel = relation(world, from, to);
  rel.opinion = Math.min(100, rel.opinion + (DIPLO.gift * gold) / KINGDOM.gift.gold);
  say(world, [from, to], 'peace', `${from.name} ส่งทอง ${gold} เป็นของขวัญให้${to.name}`, to);
  return '';
}

/** A merchant ship of `from` sold goods at `to`: the two get on better. */
export function noteTrade(world, from, to) {
  if (playerOf(from) === playerOf(to)) return;
  const rel = relation(world, from, to);
  rel.opinion = Math.min(100, rel.opinion + DIPLO.trade);
  rel.trades += 1;
}

// ---------------------------------------------------------------- every day

export function kingdomEndOfDay(world) {
  const rng = rngOf(world);
  const cities = world.cities;
  for (let i = 0; i < cities.length; i++) {
    for (let j = i + 1; j < cities.length; j++) {
      const a = cities[i], b = cities[j];
      if (a.parent || b.parent || !known(world, a, b)) continue; // one relation per pair of players: their capitals keep it
      const rel = relation(world, a, b);
      const d = hallDist(a, b);
      let o = rel.opinion * DIPLO.decay;
      if (d < DIPLO.near[0]) o += DIPLO.border[0];
      else if (d < DIPLO.near[1]) o += DIPLO.border[1];
      o += (0.5 - (temperOf(world, a) + temperOf(world, b)) / 2) * DIPLO.temper;
      o += (rng.next() * 2 - 1) * DIPLO.jitter;
      if (rel.war) o = Math.min(o, -50);
      rel.opinion = Math.max(-100, Math.min(100, o));
    }
  }
  for (const city of cities) if (!isHuman(world, city) && !city.parent) thinkForeign(world, city); // a colony follows its capital
}

/** A sim town's foreign policy for the day: peace when it has had enough, war on a hated weaker town, gifts to a feared one. */
function thinkForeign(world, city) {
  const W = DIPLO.war;
  for (const foe of enemiesOf(world, city)) {
    if (!wantsPeace(world, city, foe)) continue;
    const rel = relation(world, city, foe);
    if (!isHuman(world, foe)) {
      if (wantsPeace(world, foe, city) || strengthOf(world, foe) < strengthOf(world, city) * 2) makePeace(world, city, foe);
    } else if (!rel.offer) {
      rel.offer = { from: playerOf(city), day: world.day };
      K.logEvent(world, foe, 'peace', `${city.name} ขอสงบศึก (เปิดแผงเมืองของเขาเพื่อตอบ)`, city.hall.x, city.hall.y);
    }
  }
  if (enemiesOf(world, city).length || isAway(world, city)) return; // an absent player's town starts no war and buys no favour
  const me = strengthOf(world, city);
  const fierce = temperOf(world, city) >= W.temper;
  let target = null;
  for (const o of world.cities) {
    if (!known(world, city, o) || world.day < W.after) continue;
    const rel = relation(world, city, o);
    if (world.day < rel.truceUntil || rel.opinion > W.opinion || !fierce) continue;
    const need = temperOf(world, city) >= W.bold[0] ? W.bold[1] : W.ratio;
    if (soldiersOf(world, city).length < W.min || me < strengthOf(world, o) * need) continue;
    if (rel.path === false) continue;
    if (!target || hallDist(city, o) < hallDist(city, target)) target = o;
  }
  if (target) {
    const rel = relation(world, city, target);
    const found = K.landPath(world, city.hall.x, city.hall.y + 1, target.hall.x, target.hall.y);
    rel.path = !!found;
    if (found) {
      (rel.route ??= {})[city.id] = found.path;
      return declareWar(world, city, target);
    }
  }
  // afraid of a much stronger neighbour that dislikes us: buy its goodwill with spare gold
  const G = KINGDOM.gift;
  if (K.goldToSpare(world, city) < G.spare) return;
  const feared = world.cities.find((o) => known(world, city, o) && relation(world, city, o).opinion < G.below && strengthOf(world, o) >= Math.max(1, me) * G.fear);
  if (feared) sendGift(world, city, feared, G.gold);
}

/** For the panel of another town: how its player and ours get on. */
export function diplomacyStats(world, viewer, city) {
  if (!viewer || viewer === city || playerOf(viewer) === playerOf(city)) return null;
  const rel = relation(world, viewer, city);
  const war = atWar(world, playerOf(viewer), playerOf(city));
  return {
    opinion: Math.round(rel.opinion),
    status: war ? 'war' : world.day < rel.truceUntil ? 'truce' : 'peace',
    truceUntil: rel.truceUntil,
    offer: rel.offer?.from === playerOf(city),
    warDays: rel.war ? world.day - rel.war.start : 0,
    losses: rel.war ? { mine: rel.war.losses[playerOf(viewer)] ?? 0, theirs: rel.war.losses[playerOf(city)] ?? 0 } : null,
    plunder: rel.war ? { mine: rel.war.plunder[playerOf(viewer)] ?? 0, theirs: rel.war.plunder[playerOf(city)] ?? 0 } : null,
    strength: { mine: strengthOf(world, viewer), theirs: strengthOf(world, city) },
    temper: Math.round(temperOf(world, city) * 100),
    trades: rel.trades,
    known: world.day >= DIPLO.contact,
    gift: KINGDOM.gift.gold,
  };
}


/** For one's own panel: every town of another player whose hall we have seen, with how we get on. */
export function foreignStats(world, city) {
  return world.cities
    .filter((o) => playerOf(o) !== playerOf(city) && fogAt(world, city, o.hall.x, o.hall.y) !== UNSEEN)
    .map((o) => ({ id: o.id, name: o.name, banner: o.banner, ...diplomacyStats(world, city, o) }))
    .sort((a, b) => (a.status === 'war' ? -1 : 0) - (b.status === 'war' ? -1 : 0) || a.opinion - b.opinion);
}
