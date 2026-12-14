// The king's HUD in player mode: portrait, rank, level, health, mana and experience bars, the system's skill bar
// (keys 1-5), the status window (C: stats and points, the daily quest), the gate button (E), a dungeon banner with
// the boss's health, and on touch screens a joystick on the left and an attack button on the right.
// Reads kingStats() only; input goes back through the handlers (the scene turns it into commands).
import { kingPortrait, FW, FH } from '../art/villagers.js';
import './kinghud.css';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const portraits = new Map();
function portraitUrl(race) {
  if (!portraits.has(race)) {
    const cv = document.createElement('canvas');
    cv.width = FW;
    cv.height = FH;
    cv.getContext('2d').putImageData(new ImageData(kingPortrait(race), FW, FH), 0, 0);
    portraits.set(race, cv.toDataURL());
  }
  return portraits.get(race);
}

/** handlers: stick(x, y) screen direction -1..1 (0, 0 = stop), attack(on), cast(slot), stat(key), gate(). */
export function createKingHud({ stick, attack, cast = () => {}, stat = () => {}, gate = () => {} }) {
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const root = document.createElement('div');
  root.className = `khud${touch ? ' touch' : ''}`;
  root.hidden = true;
  root.innerHTML = `
    <div class="kcard">
      <img class="kface" alt="">
      <div class="kinfo">
        <div class="kname"><b class="krank" data-krank></b><b data-kname></b> <span data-klv></span></div>
        <div class="kbar hp"><i></i><span data-khp></span></div>
        <div class="kbar mp"><i></i><span data-kmp></span></div>
        <div class="kbar xp"><i></i></div>
      </div>
      <button class="kstatbtn" title="หน้าต่างสถานะ (C)"><i class="ico i-system"></i><b data-kpts hidden></b></button>
    </div>
    <div class="kdead" hidden></div>
    <div class="kquest" data-kquest></div>
    <div class="kdg" hidden><div class="kdgt" data-kdgt></div><div class="kboss" hidden><span data-kbossn></span><div class="kbar boss"><i></i></div></div></div>
    <button class="kgate" hidden></button>
    <div class="kkeys">${touch ? '' : 'WASD เดิน · คลิกหรือ Space โจมตี · 1-5 สกิล · E ประตูมิติ · C สถานะ · K กลับโหมดเทพ'}</div>
    <div class="kact">
      <div class="kskills">${[0, 1, 2, 3, 4].map((i) => `<button class="ksk" data-slot="${i}"><i class="ico"></i><em></em><s></s><u>${touch ? '' : i + 1}</u></button>`).join('')}</div>
      ${touch ? '<button class="katk">โจมตี</button>' : ''}
    </div>
    <div class="kwin" hidden>
      <div class="kwhead">[ ระบบ ] สถานะ <button class="kwx">×</button></div>
      <div class="kwbody">
        <div class="kwtop" data-kwtop></div>
        <div class="kwstats" data-kwstats></div>
        <div class="kwmore" data-kwmore></div>
        <div class="kwq" data-kwq></div>
        <div class="kwsk" data-kwsk></div>
      </div>
    </div>
    ${touch ? '<div class="kstick"><i></i></div>' : ''}`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);

  const atk = $('.katk');
  if (atk) {
    atk.addEventListener('pointerdown', (e) => { e.preventDefault(); atk.setPointerCapture(e.pointerId); attack(true); });
    const up = () => attack(false);
    atk.addEventListener('pointerup', up);
    atk.addEventListener('pointercancel', up);
  }
  const pad = $('.kstick');
  if (pad) {
    const knob = pad.querySelector('i');
    let id = null;
    const move = (e) => {
      const r = pad.getBoundingClientRect();
      const R = r.width / 2;
      let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
      const n = Math.hypot(x, y);
      if (n > 1) { x /= n; y /= n; }
      knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
      stick(n < 0.25 ? 0 : x, n < 0.25 ? 0 : y);
    };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; pad.setPointerCapture(id); move(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      knob.style.transform = '';
      stick(0, 0);
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
  }

  for (const b of root.querySelectorAll('.ksk')) {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); cast(Number(b.dataset.slot)); });
  }
  const win = $('.kwin');
  const toggle = () => { win.hidden = !win.hidden; if (!win.hidden && last) paintWin(last); };
  $('.kstatbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); toggle(); });
  $('.kwx').addEventListener('pointerdown', (e) => { e.preventDefault(); win.hidden = true; });
  $('.kgate').addEventListener('pointerdown', (e) => { e.preventDefault(); gate(); });
  win.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-stat]');
    if (!b) return;
    e.preventDefault();
    stat(b.dataset.stat);
  });

  const STAT_TIP = { str: 'พลังโจมตี +5% ต่อแต้ม', agi: 'ฟันเร็วขึ้น 2% และเดินเร็วขึ้น 1% ต่อแต้ม', vit: 'เลือด +12 และเกราะ +0.3 ต่อแต้ม', sen: 'คริติคอล +0.5% ต่อแต้ม มองเห็นไกลขึ้น', int: 'มานา +6 ฟื้นมานาเร็วขึ้น สกิลแรงขึ้น 2% ต่อแต้ม' };
  let last = null;
  function paintWin(k) {
    $('[data-kwtop]').innerHTML = `<b style="color:${k.rankColor}">ฮันเตอร์แรงค์ ${k.rank}</b> · เลเวล ${k.level}${k.nextRank ? ` <span>(แรงค์ถัดไปที่เลเวล ${k.nextRank})</span>` : ''}<br>แต้มเหลือ <b class="kwpts">${k.points}</b>`;
    $('[data-kwstats]').innerHTML = k.stats.map((s) => `<div class="kws" title="${esc(STAT_TIP[s.key])}"><span>${esc(s.name)}</span><b>${s.value}</b><button data-stat="${s.key}" ${k.points > 0 ? '' : 'disabled'}>+</button></div>`).join('');
    $('[data-kwmore]').innerHTML = `โจมตี <b>${k.atk}</b> · เกราะ <b>${k.armor}</b> · คริ <b>${k.crit}%</b><br>ฟัน <b>${k.rate}</b>/วิ · เดิน <b>${k.speed}</b> · มานา <b>${k.maxMana}</b>`;
    const q = k.daily;
    if (q) {
      const row = (name, a, b) => `<div class="kqr${a >= b ? ' ok' : ''}"><span>${name}</span><b>${a}/${b}</b></div>`;
      $('[data-kwq]').innerHTML = `<div class="kqh">เควสรายวัน ${q.done ? '<b class="ok">สำเร็จ</b>' : `<span>เหลือ ${q.hours} ชม.</span>`}</div>`
        + row('ปราบศัตรู', q.kills, q.goal.kills) + row('เดิน (ไทล์)', q.walk, q.goal.walk) + row('ฟันดาบ', q.swings, q.goal.swings)
        + `<div class="kqn">${q.done ? 'รางวัล: แต้มสถานะ +3, XP, ฟื้นเต็ม' : 'ไม่ทำให้ครบหลังเล่นวันนี้ = ถูกส่งไปโซนลงโทษ'}</div>`;
    }
    $('[data-kwsk]').innerHTML = k.skills.map((s) => `<div class="kwsr${s.have ? '' : ' off'}"><i class="ico i-${s.key}"></i><div><b>${esc(s.name)}</b> <span>${s.have ? `มานา ${s.mana} · ${s.cd} วิ` : `ได้ที่เลเวล ${s.level}`}</span><br><small>${esc(s.desc)}</small></div></div>`).join('');
  }

  let race = null;
  return {
    show(on) {
      root.hidden = !on;
    },
    toggleStats: toggle,
    /** kingStats(world, player) */
    update(k) {
      if (!k) return;
      if (k.race !== race) {
        race = k.race;
        $('.kface').src = portraitUrl(race);
      }
      last = k;
      $('[data-kname]').textContent = k.name;
      $('[data-klv]').textContent = `${k.raceName} · เลเวล ${k.level}`;
      const rk = $('[data-krank]');
      rk.textContent = k.rank;
      rk.style.background = k.rankColor;
      $('.mp i').style.width = `${(k.mana / Math.max(1, k.maxMana)) * 100}%`;
      $('[data-kmp]').textContent = `${k.mana}/${k.maxMana}`;
      const pts = $('[data-kpts]');
      pts.hidden = !k.points;
      pts.textContent = k.points;
      k.skills.forEach((s, i) => {
        const b = root.querySelector(`.ksk[data-slot="${i}"]`);
        b.querySelector('.ico').className = `ico i-${s.key}`;
        b.classList.toggle('off', !s.have);
        b.classList.toggle('dry', s.have && s.left <= 0 && !s.ready); // no mana
        b.querySelector('em').textContent = s.have ? (s.left > 0 ? Math.ceil(s.left) : '') : `Lv${s.level}`;
        b.querySelector('s').style.height = `${s.have && s.left > 0 ? (s.left / s.cd) * 100 : 0}%`;
        b.title = `${s.name} · มานา ${s.mana} · คูลดาวน์ ${s.cd} วิ\n${s.desc}`;
      });
      const q = k.daily;
      $('[data-kquest]').innerHTML = q ? (q.done ? '<b class="ok">เควสรายวันสำเร็จ</b>' : `เควสรายวัน · ปราบ ${q.kills}/${q.goal.kills} · เดิน ${q.walk}/${q.goal.walk} · ฟัน ${q.swings}/${q.goal.swings} · เหลือ ${q.hours} ชม.`) : '';
      const dg = k.dungeon, kd = $('.kdg');
      kd.hidden = !dg;
      if (dg) {
        $('[data-kdgt]').innerHTML = dg.kind === 'penalty'
          ? `<b class="pen">โซนลงโทษ</b> · รอดอีก ${dg.time} วินาที · ระลอก ${dg.wave}`
          : `<b style="color:${dg.color}">ดันเจียนแรงค์ ${dg.rank}</b> · มอนสเตอร์ ${dg.left} ตัว${dg.cleared ? ` · <b class="ok">เคลียร์แล้ว!</b> ออกใน ${dg.close} วิ` : ''}`;
        const bs = $('.kboss');
        bs.hidden = !dg.boss;
        if (dg.boss) {
          $('[data-kbossn]').textContent = `${dg.boss.name} ${dg.boss.hp}/${dg.boss.maxHp}`;
          $('.boss i').style.width = `${(dg.boss.hp / dg.boss.maxHp) * 100}%`;
        }
      }
      const gb = $('.kgate');
      const canExit = dg && dg.kind !== 'penalty' && dg.atExit;
      gb.hidden = !(k.gate || canExit);
      if (k.gate) gb.innerHTML = `<i class="ico i-gate"></i> เข้าประตูมิติ <b style="color:${k.gate.color}">${k.gate.rank}</b> <span>เลเวล ~${k.gate.level} · แตกใน ${k.gate.breakIn} วัน</span>${touch ? '' : ' (E)'}`;
      else if (canExit) gb.innerHTML = `<i class="ico i-gate"></i> ออกจากดันเจียน${touch ? '' : ' (E)'}`;
      if (!win.hidden) paintWin(k);
      $('.hp i').style.width = `${(k.hp / k.maxHp) * 100}%`;
      $('[data-khp]').textContent = `${k.hp}/${k.maxHp}`;
      $('.xp i').style.width = `${Math.min(100, (k.xp / k.next) * 100)}%`;
      $('.xp').title = `ค่าประสบการณ์ ${k.xp}/${k.next} · ฆ่าแล้ว ${k.kills}`;
      const dead = $('.kdead');
      dead.hidden = !k.dead;
      if (k.dead) dead.textContent = `ราชาสิ้นพระชนม์ · ฟื้นที่ศาลากลางใน ${k.respawn} วินาที`;
    },
    destroy() {
      root.remove();
    },
  };
}

export { esc };
