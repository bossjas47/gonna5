// The king's HUD in player mode: portrait, level, health and experience bars, two skill buttons with their
// cooldowns, and on touch screens a joystick on the left and attack / skill buttons on the right.
// Reads kingStats() only; input goes back through the handlers (the scene turns it into 'kin' / 'ksk' commands).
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

/** handlers: stick(x, y) screen direction -1..1 (0, 0 = stop), attack(on), skill(i). */
export function createKingHud({ stick, attack, skill }) {
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const root = document.createElement('div');
  root.className = `khud${touch ? ' touch' : ''}`;
  root.hidden = true;
  root.innerHTML = `
    <div class="kcard">
      <img class="kface" alt="">
      <div class="kinfo">
        <div class="kname"><b data-kname></b> <span data-klv></span></div>
        <div class="kbar hp"><i></i><span data-khp></span></div>
        <div class="kbar xp"><i></i></div>
      </div>
    </div>
    <div class="kdead" hidden></div>
    <div class="kkeys">${touch ? '' : 'WASD เดิน · คลิกหรือ Space โจมตี · 1 2 สกิล · K กลับโหมดเทพ'}</div>
    <div class="kact">
      <button class="kskill" data-sk="0"><span class="n">1</span><b></b><i class="cd"></i></button>
      <button class="kskill" data-sk="1"><span class="n">2</span><b></b><i class="cd"></i></button>
      ${touch ? '<button class="katk">โจมตี</button>' : ''}
    </div>
    ${touch ? '<div class="kstick"><i></i></div>' : ''}`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);

  root.querySelectorAll('.kskill').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    skill(Number(b.dataset.sk));
  }));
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

  let race = null;
  return {
    show(on) {
      root.hidden = !on;
    },
    /** kingStats(world, player) */
    update(k) {
      if (!k) return;
      if (k.race !== race) {
        race = k.race;
        $('.kface').src = portraitUrl(race);
      }
      $('[data-kname]').textContent = k.name;
      $('[data-klv]').textContent = `${k.raceName} · เลเวล ${k.level}`;
      $('.hp i').style.width = `${(k.hp / k.maxHp) * 100}%`;
      $('[data-khp]').textContent = `${k.hp}/${k.maxHp}`;
      $('.xp i').style.width = `${Math.min(100, (k.xp / k.next) * 100)}%`;
      $('.xp').title = `ค่าประสบการณ์ ${k.xp}/${k.next} · ฆ่าแล้ว ${k.kills}`;
      const dead = $('.kdead');
      dead.hidden = !k.dead;
      if (k.dead) dead.textContent = `ราชาสิ้นพระชนม์ · ฟื้นที่ศาลากลางใน ${k.respawn} วินาที`;
      k.skills.forEach((s, i) => {
        const b = root.querySelector(`[data-sk="${i}"]`);
        b.querySelector('b').textContent = s.name;
        b.title = `${s.name} · คูลดาวน์ ${s.max} วินาที`;
        b.querySelector('.cd').style.height = `${s.cd > 0 ? (s.cd / s.max) * 100 : 0}%`;
        b.classList.toggle('wait', s.cd > 0);
      });
      root.classList.toggle('rage', !!k.buffs.rage);
      root.classList.toggle('veil', !!k.buffs.veil);
    },
    destroy() {
      root.remove();
    },
  };
}

export { esc };
