// npm run hunter:balance: a king at each level against one room of a gate of his rank (points 2 str, 2 vit, 1 agi a
// King vs one room of a gate at his rank: time to clear, HP lost, deaths. Points: 2 str, 2 vit, 1 agi a level.
import { createWorld, stepTicks } from '../src/rules/city.js';
import { applyCommand } from '../src/rules/commands.js';
import { kingOf, kingHp, gainXp, xpToNext, kingAtk, kingArmor } from '../src/rules/king.js';
import { openGate } from '../src/rules/dungeon.js';
import { rankIndex, RANKS, skillsAt } from '../src/rules/hunter.js';
const rows = [];
for (const L of [1, 3, 6, 10, 15, 20, 28, 35, 45, 50, 60, 70, 85, 100]) {
  let tot = { t: 0, lost: 0, dead: 0, n: 0, kills: 0, boss: 0 };
  for (const seed of [3, 5, 7, 9]) {
    const w = createWorld({ seed, w: 96, h: 96, cities: 0, ai: false, hard: false });
    applyCommand(w, { p: 0, c: 'join', name: 'A', race: 'human' });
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
      const sk = skillsAt(k.level);
      for (let s = 1; s < sk.length; s++) if (!(k.cds[sk[s].key] > 0) && k.mana >= sk[s].mana && d < 2) { applyCommand(w, { p: 0, c: 'kcast', slot: s }); break; }
      stepTicks(w, 1); t++;
      minHp = Math.min(minHp, k.hp);
    }
    tot.t += t / 10; tot.lost += (hp0 - minHp) / hp0; tot.dead += k.dead ? 1 : 0; tot.n++; tot.kills += n0 - mobs.filter((m) => m.hp > 0).length;
  }
  const r = RANKS[rankIndex(L)];
  rows.push({ L, rank: r.key, gate: r.level, sec: (tot.t / tot.n).toFixed(1), hpLost: Math.round((100 * tot.lost) / tot.n) + '%', deaths: tot.dead + '/4', kills: (tot.kills / tot.n).toFixed(1) });
}
console.table(rows);
