// npm run hunter:balance: a king at each level against one room of a gate of his rank (points 2 str, 2 vit, 1 agi a
// King vs one room of a gate at his rank: time to clear, HP lost, deaths. Points: 2 str, 2 vit, 1 agi a level.
import { createWorld, stepTicks } from '../src/rules/city.js';
import { applyCommand } from '../src/rules/commands.js';
import { kingOf, kingHp, gainXp, xpToNext, kingAtk, kingArmor } from '../src/rules/king.js';
import { openGate } from '../src/rules/dungeon.js';
import { rankIndex, RANKS, skillsAt } from '../src/rules/hunter.js';
import { RACE_ORDER } from '../src/rules/races.js';
// RACES='ice,fire' to pick; LEVELS='1,10' to pick
const races = (process.env.RACES ?? RACE_ORDER.join(',')).split(',');
const levels = (process.env.LEVELS ?? '1,3,6,10,15,20,28,35,45,50,60,70,85,100').split(',').map(Number);
const rows = [];
const sum = Object.fromEntries(races.map((r) => [r, { lost: 0, dead: 0, n: 0 }]));
for (const L of levels) {
 const row = { L, rank: RANKS[rankIndex(L)].key };
 for (const race of races) {
  let tot = { t: 0, lost: 0, dead: 0, n: 0, kills: 0, boss: 0 };
  for (const seed of [3, 5, 7, 9]) {
    const w = createWorld({ seed, w: 96, h: 96, cities: 0, ai: false, hard: false });
    applyCommand(w, { p: 0, c: 'join', name: 'A', race });
    const k = kingOf(w, 0);
    while (k.level < L) gainXp(w, k, xpToNext(k.level) - k.xp);
    for (let i = 0; k.points > 0; i++) applyCommand(w, { p: 0, c: 'kstat', stat: ['str', 'vit', 'str', 'vit', 'agi'][i % 5] });
    k.hp = kingHp(k);
    const rank = rankIndex(L);
    const g = openGate(w, w.cities[0], k, rank);
    k.x = g.x + 0.5; k.y = g.y + 1.2;
    applyCommand(w, { p: 0, c: 'kgate' });
    const dg = w.dungeons[g.id];
    // the biggest non-boss room
    const room = dg.rooms.map((r, i) => ({ r, i })).filter(({ i }) => i !== 0 && i !== dg.entry)[0].r;
    const mobs = dg.mobs.filter((m) => m.x >= room.x && m.x < room.x + room.w && m.y >= room.y && m.y < room.y + room.h);
    k.x = room.x + 0.5; k.y = room.y + 0.5;
    const n0 = mobs.length, hp0 = k.hp;
    let t = 0, minHp = k.hp;
    while (t < 600 && !k.dead && mobs.some((m) => m.hp > 0)) {
      const tgt = mobs.filter((m) => m.hp > 0).sort((a, b) => (a.x - k.x) ** 2 + (a.y - k.y) ** 2 - (b.x - k.x) ** 2 - (b.y - k.y) ** 2)[0];
      const dx = tgt.x - k.x, dy = tgt.y - k.y, d = Math.hypot(dx, dy);
      applyCommand(w, { p: 0, c: 'kin', mx: d > 1.2 ? dx : 0, my: d > 1.2 ? dy : 0, atk: true, fx: dx, fy: dy });
      const sk = skillsAt(k.level, k.race);
      for (let s = 1; s < sk.length; s++) {
        const S = sk[s], reach = S.aim === 'self' ? (S.r || 2) : Math.min(S.range || 2, 6);
        if (!(k.cds[S.key] > 0) && k.mana >= S.mana && d < reach) { applyCommand(w, { p: 0, c: 'kcast', slot: s, ax: tgt.x, ay: tgt.y }); break; }
      }
      stepTicks(w, 1); t++;
      minHp = Math.min(minHp, k.hp);
    }
    tot.t += t / 10; tot.lost += (hp0 - minHp) / hp0; tot.dead += k.dead ? 1 : 0; tot.n++; tot.kills += n0 - mobs.filter((m) => m.hp > 0).length;
  }
  row[race] = `${Math.round((100 * tot.lost) / tot.n)}% ${tot.dead}d ${(tot.t / tot.n).toFixed(0)}s`;
  sum[race].lost += tot.lost / tot.n; sum[race].dead += tot.dead; sum[race].n++;
 }
 rows.push(row);
}
console.log('% HP lost (lowest point), deaths of 4, seconds to clear the room');
console.table(rows);
const avg = Object.fromEntries(races.map((r) => [r, `${Math.round((100 * sum[r].lost) / sum[r].n)}% ${sum[r].dead}d`]));
console.table([{ L: 'avg', ...avg }]);
