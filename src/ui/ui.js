// HTML overlay UI: top bar, event toasts and the city panel docked at the bottom of the screen.
// HTML instead of Phaser text so Thai renders crisply at any size and the layout reflows on phones.
// Every icon is a 12 x 12 pixel icon painted with pixelfx (src/art/icons.js), shown at 2x, nearest-neighbour.
// Cells show an icon and a number only; tapping (or hovering) one shows its name in a tooltip.
import { makeIcons, ICON } from '../art/icons.js';
import { portrait, FW, FH, LEADER } from '../art/villagers.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const BANNER_COLORS = ['#3fa7d6', '#e0564f', '#e8c547', '#7bc96f', '#b57edc', '#f08a3c'];
const CRESTS = ['castle', 'crown', 'axe', 'star', 'farm', 'heart'];
const EVENT_ICONS = { found: 'flag', plan: 'plan', built: 'house', birth: 'born', death: 'died', grown: 'child', hunger: 'hunger', levelup: 'star', leader: 'crown', wall: 'castle', trade: 'gold', caravan: 'market', bear: 'bear', animal: 'cow', pen: 'pen' };
const TOAST_TYPES = new Set(['found', 'built', 'birth', 'grown', 'death', 'hunger', 'levelup', 'leader', 'wall', 'trade', 'caravan', 'bear']);
const RES = [
  ['food', 'อาหาร'],
  ['wood', 'ไม้'],
  ['stone', 'หิน'],
  ['gold', 'ทอง'],
];
const JOB_ROWS = [
  ['wood', 'axe', 'ตัดไม้'],
  ['stone', 'pick', 'ขุดหิน'],
  ['food', 'basket', 'หาอาหาร'],
  ['build', 'build', 'ก่อสร้าง'],
  ['plant', 'sapling', 'ปลูกป่า'],
  ['herd', 'herd', 'ต้อนสัตว์'],
  ['hunt', 'hunt', 'ล่าสัตว์'],
  ['idle', 'idle', 'ว่าง'],
];
const JOB_ICON = { wood: 'axe', stone: 'pick', food: 'basket', build: 'build', plant: 'sapling', herd: 'herd', hunt: 'hunt', idle: 'idle' };
const TABS = [
  ['overview', 'castle', 'ภาพรวม'],
  ['resources', 'crate', 'ทรัพยากร'],
  ['animals', 'pen', 'สัตว์'],
  ['leader', 'crown', 'ผู้นำ'],
  ['log', 'scroll', 'บันทึก'],
];

/** CSS classes .i-<name> carrying each icon as a data URL; injected once. */
function installIcons() {
  if (document.getElementById('pixel-icons')) return;
  const cv = document.createElement('canvas');
  cv.width = cv.height = ICON;
  const ctx = cv.getContext('2d');
  const rules = [];
  for (const [name, rgba] of Object.entries(makeIcons())) {
    ctx.clearRect(0, 0, ICON, ICON);
    ctx.putImageData(new ImageData(rgba, ICON, ICON), 0, 0);
    rules.push(`.i-${name}{background-image:url(${cv.toDataURL()})}`);
  }
  const style = document.createElement('style');
  style.id = 'pixel-icons';
  style.textContent = rules.join('\n');
  document.head.appendChild(style);
}

const ico = (name, cls = '') => `<i class="ico i-${name} ${cls}"></i>`;
const cell = (icon, value, tip, cls = '') => `<div class="cell ${cls}" data-tip="${esc(tip)}">${ico(icon)}<b>${esc(value)}</b></div>`;
const bar = (value, max, cls = '') => `<div class="bar ${cls}"><i style="width:${max ? Math.min(100, (value / max) * 100) : 0}%"></i></div>`;

function banner(s) {
  return `<div class="banner" style="--c:${BANNER_COLORS[s.banner]}"><div class="flag">${ico(CRESTS[s.banner])}</div><div class="pole"></div></div>`;
}

function caravanTip(s) {
  if (s.caravan === 'trade') return 'กองคาราวานกำลังซื้อของอยู่ที่ตลาด';
  if (s.caravan) return 'กองคาราวานกำลังเดินทาง';
  if (s.nextCaravan === null) return 'ยังไม่มีกองคาราวาน (ต้องมีตลาดก่อน)';
  return s.nextCaravan ? `กองคาราวานมาอีก ${s.nextCaravan} วัน` : 'กองคาราวานมาวันนี้';
}

function overview(s) {
  const goal = s.next
    ? `เป้าหมาย: เลื่อนเป็น${s.next.name} · บ้าน ${Math.min(s.houses, s.next.houses)}/${s.next.houses} · ประชากร ${Math.min(s.pop, s.next.pop)}/${s.next.pop}`
    : 'ระดับสูงสุดแล้ว';
  const pct = s.next ? Math.round(((Math.min(s.houses, s.next.houses) / s.next.houses + Math.min(s.pop, s.next.pop) / s.next.pop) / 2) * 100) : 100;
  const mood = s.happiness >= 60 ? 'happy' : s.happiness >= 40 ? 'neutral' : 'angry';
  return `
  <div class="ov">
    <div class="ov-id" data-tip="${esc(goal)}">
      ${banner(s)}
      <div class="lvl">${esc(s.levelName)}</div>
    </div>
    <div class="ov-main">
      <div class="namebar" data-tip="${esc(goal)}">
        <span class="name">${esc(s.name)}</span>
        <span class="goal">${ico('arrow')}<span class="meter"><i style="width:${pct}%"></i></span></span>
        <span class="who" data-tip="ผู้นำ ${esc(s.leader?.name ?? '—')}">${ico('crown')}</span>
      </div>
      <div class="grid g4">
        ${cell('pop', s.pop, `ประชากร ${s.pop} (เด็ก ${s.children} เล่นอยู่รอบศาลากลาง ยังไม่ทำงาน) · ที่อยู่ ${s.housing} · เกิดแล้ว ${s.born} · ตายแล้ว ${s.died}`)}
        ${cell('house', s.houses, 'บ้าน')}
        ${cell('farm', s.farms, 'ไร่')}
        ${cell('market', s.markets, `ตลาด · ${caravanTip(s)}`)}
        ${cell('food', s.res.food, 'อาหาร')}
        ${cell('wood', s.res.wood, 'ไม้')}
        ${cell('stone', s.res.stone, 'หิน')}
        ${cell('gold', s.res.gold, 'ทอง')}
        ${cell(mood, `${s.happiness}%`, `ความสุข${s.church ? ' · โบสถ์หิน +10' : ''}`, s.happiness < 40 ? 'bad' : '')}
        ${cell('tax', `${Math.round(s.taxRate * 100)}%`, 'ภาษี')}
        ${cell('land', s.territory, `พื้นที่ (ไทล์)${s.wall ? ` · กำแพงเมือง ${s.wall.done}/${s.wall.total}` : ''}`)}
        ${cell('build', s.site ? `${s.site.pct}%` : '—', s.site ? `กำลังสร้าง${s.site.name}` : 'ไม่มีงานก่อสร้าง')}
      </div>
    </div>
    <div class="ov-side grid g2">
      ${JOB_ROWS.map(([k, i, l]) =>
        k === 'idle' && s.sleeping ? cell('sleep', s.sleeping, 'นอนหลับ') : cell(i, k === 'idle' ? s.jobs.idle - s.sleeping : s.jobs[k], k === 'plant' ? `${l} · ต้นไม้รอบเมือง ${s.forest} (เป้า ${s.forestTarget}) · ต้นกล้า ${s.saplings}` : l),
      ).join('')}
    </div>
  </div>`;
}

function resources(s) {
  const col = ([k, l]) => {
    const g = s.yesterday.gain[k] ?? 0;
    const p = s.yesterday.spend[k] ?? 0;
    const capped = k !== 'gold';
    return `
    <div class="rcol" data-tip="${esc(l)}${capped ? ` · เก็บได้สูงสุด ${s.cap}` : ' · ไม่จำกัด'} · เมื่อวาน +${g} −${p}">
      <div class="rtop">${ico(k)}<b>${esc(s.res[k])}</b></div>
      ${capped ? bar(s.res[k], s.cap, k) : '<div class="bar none"></div>'}
      <div class="delta"><span class="up">+${g}</span><span class="down">−${p}</span></div>
    </div>`;
  };
  return `
  <div class="res">
    <div class="rcols">${RES.map(col).join('')}</div>
    <div class="grid g4">
      ${cell('house', s.houses, 'บ้าน')}${cell('farm', s.farms, 'ไร่ (ให้อาหารทุกวัน)')}${cell('market', s.markets, 'ตลาด (ให้ทองทุกวัน)')}${cell('crate', `${s.storehouses}/${s.maxStorehouses}`, `คลังสินค้า (+100 ที่เก็บต่อชนิด) · เมืองสร้างเองเมื่อคลังใกล้เต็ม · อาคารทั้งหมด ${s.buildings}`)}
    </div>
  </div>`;
}

const portraits = new Map();
function portraitUrl(jobKey, elder) {
  const key = `${jobKey}${elder ? '-old' : ''}`;
  if (!portraits.has(key)) {
    const cv = document.createElement('canvas');
    cv.width = FW;
    cv.height = FH;
    cv.getContext('2d').putImageData(new ImageData(portrait(jobKey, LEADER, elder), FW, FH), 0, 0);
    portraits.set(key, cv.toDataURL());
  }
  return portraits.get(key);
}

function leader(s) {
  const L = s.leader;
  if (!L) return '<p class="hint">ยังไม่มีผู้นำ</p>';
  const lo = 5 * (L.level - 1) ** 2;
  const hi = 5 * L.level ** 2;
  return `
  <div class="leader">
    <div class="portrait" style="--c:${BANNER_COLORS[s.banner]}" data-tip="ผู้นำของ ${esc(s.name)}"><img alt="" src="${portraitUrl(L.jobKey, L.elder)}"></div>
    <div class="leader-main">
      <div class="namebar"><span class="name">${esc(L.name)}</span><span class="who">${ico('crown')}</span></div>
      <div class="kv" data-tip="งานที่ทำอยู่">${ico(JOB_ICON[L.jobKey] ?? 'job')}<span>${esc(L.job)}</span></div>
      <div class="kv" data-tip="พลังชีวิต ${L.hp}/${L.maxHp}">${ico('heart')}${bar(L.hp, L.maxHp, 'hp')}<b>${L.hp}/${L.maxHp}</b></div>
      <div class="kv" data-tip="เลเวล ${L.level} · XP ${L.xp}">${ico('star')}${bar(L.xp - lo, hi - lo, 'xp')}<b>Lv ${L.level}</b></div>
    </div>
    <div class="leader-side grid g1">
      ${cell('trait', L.trait, `นิสัย: ${L.traitDesc}`)}${cell('day', L.ageDays, 'อายุ (วัน) · ชาวบ้านแก่ตายราว 55–75 วัน')}${cell('castle', s.name, 'เมือง')}
    </div>
  </div>`;
}

const KINDS = [
  ['cow', 'วัว', 'ให้นมเป็นอาหารทุกวัน'],
  ['horse', 'ม้า', 'ให้ชาวบ้านขี่ไปทำงานไกล'],
  ['sheep', 'แกะ', 'ให้ขนแกะ ขายที่ตลาดได้ทองทุกวัน'],
  ['goat', 'แพะ', 'ให้นมเป็นอาหารทุกวัน'],
  ['pig', 'หมู', 'ออกลูกครอกละ 2 ตัว'],
  ['bear', 'หมี', 'ดุร้าย ทำร้ายคนที่เข้าใกล้'],
];
const KIND = Object.fromEntries(KINDS.map(([k, n, d]) => [k, { n, d }]));

function animals(s) {
  const A = s.animals;
  const pens = A.pens.length
    ? A.pens
        .map((p) =>
          cell(
            p.species,
            p.done ? `${p.adults + p.young}/${p.cap}` : '—',
            p.done
              ? `${p.name} ${p.size} · โต ${p.adults} · ลูก ${p.young}${p.ridden ? ` · ออกไปข้างนอก ${p.ridden}` : ''} · ${KIND[p.species].d}`
              : `${p.name} (กำลังสร้าง)`,
          ),
        )
        .join('')
    : '';
  return `
  <div class="ani">
    <div class="sub">${ico('pen')}<span>คอกสัตว์</span></div>
    ${pens ? `<div class="grid g6">${pens}</div>` : '<p class="hint">ยังไม่มีคอก · เมืองสร้างคอกเมื่อมีประชากร 8 คนและเจอฝูงสัตว์ใกล้ ๆ</p>'}
    <div class="sub">${ico('land')}<span>สัตว์ป่ารอบเมือง</span></div>
    <div class="grid g6">
      ${KINDS.map(([k, n, d]) => cell(k, A.wild[k] ?? 0, `${n}ป่าใกล้เมือง · ${d}`, k === 'bear' && A.wild[k] ? 'bad' : '')).join('')}
    </div>
  </div>`;
}

function log(s) {
  if (!s.log.length) return '<p class="hint">ยังไม่มีเหตุการณ์</p>';
  return `<ul class="log">${s.log
    .map((e) => `<li>${ico(EVENT_ICONS[e.type] ?? 'scroll')}<span class="d">วัน ${e.day + 1}</span><span class="t">${esc(e.text)}</span></li>`)
    .join('')}</ul>`;
}

const RENDER = { overview, resources, animals, leader, log };

export function createUi({ onSpeed, onClose, onOpenCity }) {
  installIcons();
  const root = document.createElement('div');
  root.className = 'ui';
  root.innerHTML = `
    <div class="topbar">
      <span class="chip" data-tip="วันที่">${ico('day')}<b data-day>1</b></span>
      <span class="chip clock" data-tip="เวลาในเกม">${ico('sun', 'sky')}<b data-clock>06:00</b></span>
      <span class="seed" data-seed></span>
      <div class="speed">
        ${[0, 1, 2, 5].map((s) => `<button data-speed="${s}" class="${s === 1 ? 'on' : ''}" data-tip="${s === 0 ? 'หยุด' : `ความเร็ว ${s}x`}">${s === 0 ? ico('pause') : `${s}x`}</button>`).join('')}
      </div>
      <button class="open-city" data-tip="ดูเมือง">${ico('castle')}</button>
    </div>
    <ul class="toasts"></ul>
    <section class="panel" hidden>
      <nav class="tabs">
        ${TABS.map(([k, i, l]) => `<button data-tab="${k}" class="${k === 'overview' ? 'on' : ''}" data-tip="${l}">${ico(i)}</button>`).join('')}
        <button class="close" data-tip="ปิด">${ico('close')}</button>
      </nav>
      <div class="body"></div>
    </section>
    <div class="tip" hidden></div>`;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const panel = $('.panel');
  const body = $('.body');
  const tipEl = $('.tip');
  let tab = 'overview';
  let last = null;
  let tipTimer = 0;

  // the panel and bars swallow pointer events so clicks there don't drag the map
  for (const el of [panel, $('.topbar')]) el.addEventListener('pointerdown', (e) => e.stopPropagation());

  // tooltips: tap or hover anything with data-tip
  const showTip = (el) => {
    const text = el.dataset.tip;
    if (!text) return;
    tipEl.textContent = text;
    tipEl.hidden = false;
    const r = el.getBoundingClientRect();
    const w = tipEl.offsetWidth;
    tipEl.style.left = `${Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2))}px`;
    const above = r.top - tipEl.offsetHeight - 6;
    tipEl.style.top = `${above > 4 ? above : r.bottom + 6}px`;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => (tipEl.hidden = true), 1800);
  };
  root.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-tip]');
    if (el && !el.matches('button')) showTip(el);
  });
  root.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-tip]');
    if (el) showTip(el);
  });

  root.querySelectorAll('[data-speed]').forEach((b) =>
    b.addEventListener('click', () => {
      root.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
      onSpeed(Number(b.dataset.speed));
    }),
  );
  root.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset.tab;
      root.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
      render();
    }),
  );
  $('.close').addEventListener('click', () => {
    panel.hidden = true;
    tipEl.hidden = true;
    onClose();
  });
  $('.open-city').addEventListener('click', onOpenCity);

  function render() {
    if (!last || panel.hidden) return;
    const scroll = body.scrollTop;
    body.innerHTML = RENDER[tab](last);
    body.scrollTop = scroll;
  }

  return {
    openCity(stats) {
      last = stats;
      panel.hidden = false;
      render();
    },
    updateCity(stats) {
      last = stats;
      render();
    },
    setDay(day, hour) {
      $('[data-day]').textContent = day + 1;
      if (hour !== undefined) {
        const h = Math.floor(hour), m = Math.floor((hour - h) * 6) * 10; // 10-minute steps
        const sky = hour >= 21 || hour < 5 ? 'moon' : hour < 7 ? 'dawn' : hour < 18 ? 'sun' : 'dusk';
        $('.sky').className = `ico i-${sky} sky`;
        $('[data-clock]').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
    },
    setSeed(seed) {
      $('[data-seed]').textContent = `seed ${seed}`;
    },
    toast(e) {
      if (!TOAST_TYPES.has(e.type)) return;
      const list = $('.toasts');
      const li = document.createElement('li');
      li.className = `t-${e.type}`;
      li.innerHTML = `${ico(EVENT_ICONS[e.type])}<span>${esc(e.text)}</span>`;
      list.prepend(li);
      while (list.children.length > 4) list.lastChild.remove();
      setTimeout(() => li.classList.add('fade'), 4500);
      setTimeout(() => li.remove(), 5200);
    },
    destroy() {
      root.remove();
    },
  };
}
