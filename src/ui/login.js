// The first screen: log in, pick a room and a race for your king, or play alone offline.
// Login name and password make (or open) an account on the room server; the room code is set by whoever
// enters a room first, and friends type the same code to land in the same world, each with their own town.
import { kingPortrait, FW, FH, KING_RACES } from '../art/villagers.js';
import { RACES, SKILLS } from '../rules/king.js';
import { joinRoom } from '../net/session.js';
import './login.css';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const store = {
  get: (k, d = '') => { try { return localStorage.getItem(`gonna5.${k}`) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(`gonna5.${k}`, v); } catch { /* private mode */ } },
};

function portraitUrl(race) {
  const cv = document.createElement('canvas');
  cv.width = FW;
  cv.height = FH;
  cv.getContext('2d').putImageData(new ImageData(kingPortrait(race), FW, FH), 0, 0);
  return cv.toDataURL();
}

function randomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]; // UI only, not the sim
  return s;
}

/** Show the screen; resolves with { online: false, name, race } or an online session (net/session.js). */
export function showLogin() {
  return new Promise((resolve) => {
    let race = KING_RACES.includes(store.get('race')) ? store.get('race') : 'human';
    const root = document.createElement('div');
    root.className = 'login';
    root.innerHTML = `
      <form class="card" autocomplete="on">
        <h1>gonna5</h1>
        <p class="sub">สร้างเมือง · ปกครองเผ่า · ออกรบในโลกเดียวกับเพื่อน</p>
        <label>ชื่อล็อกอิน<input name="name" maxlength="20" autocomplete="username" required value="${esc(store.get('name'))}" placeholder="2–20 ตัวอักษร"></label>
        <label>รหัสล็อกอิน<input name="pass" type="password" maxlength="64" autocomplete="current-password" placeholder="อย่างน้อย 4 ตัว"></label>
        <label>รหัสห้อง<span class="row"><input name="room" maxlength="20" value="${esc(store.get('room'))}" placeholder="เช่น CASTLE7"><button type="button" class="ghost dice" title="สุ่มรหัสห้องใหม่">สุ่ม</button></span></label>
        <p class="hint">คนแรกที่เข้าห้องเป็นคนตั้งรหัสห้อง · คนถัดไปพิมพ์รหัสเดียวกันเพื่อเข้าโลกเดียวกัน ได้เมืองของตัวเอง (สูงสุด 7 คน) · ชื่อใหม่จะสมัครบัญชีให้เอง</p>
        <div class="races-h">เผ่าของราชา <span class="race-name"></span></div>
        <div class="races">${KING_RACES.map((r) => `<button type="button" class="race" data-race="${r}" title="${esc(RACES[r].th)}"><img src="${portraitUrl(r)}" alt=""><span>${esc(RACES[r].name)}</span></button>`).join('')}</div>
        <div class="race-info"></div>
        <div class="status" hidden><div class="msg"></div><div class="prog"><i></i></div></div>
        <div class="actions">
          <button type="submit" class="go">เข้าห้อง</button>
          <button type="button" class="ghost solo">เล่นคนเดียว (ออฟไลน์)</button>
        </div>
      </form>`;
    document.body.appendChild(root);
    const $ = (s) => root.querySelector(s);
    const form = $('form');

    const showRace = () => {
      root.querySelectorAll('.race').forEach((b) => b.classList.toggle('on', b.dataset.race === race));
      const R = RACES[race];
      $('.race-name').textContent = `· ${R.th}`;
      $('.race-info').innerHTML = `
        <span>พลังชีวิต <b>${R.hp}</b></span><span>โจมตี <b>${R.atk}</b></span><span>เกราะ <b>${R.armor}</b></span><span>ความเร็ว <b>${R.speed}</b></span>
        <div class="skills">${R.skills.map((s, i) => `<span class="sk">${i + 1} · ${esc(SKILLS[s].th)} <small>${SKILLS[s].cd} วิ</small></span>`).join('')}</div>`;
    };
    root.querySelectorAll('.race').forEach((b) => b.addEventListener('click', () => { race = b.dataset.race; showRace(); }));
    showRace();
    $('.dice').addEventListener('click', () => { form.room.value = randomCode(); });

    const status = (text, f = null, bad = false) => {
      $('.status').hidden = false;
      $('.msg').textContent = text;
      $('.msg').classList.toggle('bad', bad);
      $('.prog').hidden = f === null;
      if (f !== null) $('.prog i').style.width = `${Math.round(f * 100)}%`;
    };
    const busy = (on) => form.querySelectorAll('button, input').forEach((el) => (el.disabled = on));
    const done = (value) => {
      store.set('race', race);
      root.remove();
      resolve(value);
    };

    $('.solo').addEventListener('click', () => {
      const name = form.name.value.trim() || 'ราชา';
      store.set('name', form.name.value.trim());
      done({ online: false, name, race });
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = form.name.value.trim(), pass = form.pass.value, room = form.room.value.trim().toUpperCase();
      if (name.length < 2) return status('ชื่อล็อกอินต้องยาว 2–20 ตัวอักษร', null, true);
      if (pass.length < 4) return status('รหัสล็อกอินต้องยาวอย่างน้อย 4 ตัว', null, true);
      if (!/^[A-Z0-9_-]{3,20}$/.test(room)) return status('รหัสห้อง: ตัวอักษรอังกฤษหรือตัวเลข 3–20 ตัว', null, true);
      store.set('name', name);
      store.set('room', room);
      busy(true);
      try {
        const s = await joinRoom({ room, name, pass, race }, (text, f) => status(text, f));
        s.name = name;
        s.race = race;
        done(s);
      } catch (err) {
        busy(false);
        status(err.message || 'เข้าห้องไม่ได้', null, true);
      }
    });
    (form.name.value ? form.pass : form.name).focus();
  });
}
