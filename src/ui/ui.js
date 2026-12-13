// HTML overlay UI: top bar, event toasts and the city detail panel.
// HTML instead of Phaser text so Thai renders crisply at any size and the layout reflows on phones.
// Icons are emoji placeholders until UI art exists (see the create-game-assets skill).

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const BANNER_COLORS = ['#3fa7d6', '#e0564f', '#e8c547', '#7bc96f', '#b57edc', '#f08a3c'];
const EVENT_ICONS = { found: '🚩', plan: '📐', built: '🏠', birth: '👶', death: '⚰️', hunger: '🍂', levelup: '⭐', leader: '👑' };
const TOAST_TYPES = new Set(['found', 'built', 'birth', 'death', 'hunger', 'levelup', 'leader']);
const RES = [
  ['food', '🍖', 'อาหาร'],
  ['wood', '🪵', 'ไม้'],
  ['stone', '🪨', 'หิน'],
  ['gold', '🪙', 'ทอง'],
];
const JOB_ROWS = [
  ['wood', '🪓', 'ตัดไม้'],
  ['stone', '⛏️', 'ขุดหิน'],
  ['food', '🧺', 'หาอาหาร'],
  ['build', '🔨', 'ก่อสร้าง'],
  ['idle', '💤', 'ว่าง'],
];
const TABS = [
  ['overview', '🏰', 'ภาพรวม'],
  ['resources', '📦', 'ทรัพยากร'],
  ['leader', '👑', 'ผู้นำ'],
  ['log', '📜', 'บันทึก'],
];

const cell = (icon, value, label, cls = '') =>
  `<div class="stat ${cls}" title="${esc(label)}"><span class="ico">${icon}</span><b>${esc(value)}</b><small>${esc(label)}</small></div>`;

const bar = (value, max, cls = '') =>
  `<div class="bar ${cls}"><i style="width:${max ? Math.min(100, (value / max) * 100) : 0}%"></i><span>${esc(value)} / ${esc(max)}</span></div>`;

function banner(s, big = false) {
  const color = BANNER_COLORS[s.banner];
  return `<div class="banner ${big ? 'big' : ''}" style="--c:${color}"><div class="flag"><span>${['♜', '♛', '⚔', '❖', '☘', '✦'][s.banner]}</span></div><div class="pole"></div></div>`;
}

function overview(s) {
  const next = s.next
    ? `<div class="goal">เป้าเลื่อนเป็น<b>${esc(s.next.name)}</b>: บ้าน ${Math.min(s.houses, s.next.houses)}/${s.next.houses} · ประชากร ${Math.min(s.pop, s.next.pop)}/${s.next.pop}</div>`
    : `<div class="goal">ระดับสูงสุดแล้ว</div>`;
  return `
  <div class="ov">
    <div class="ov-id">
      ${banner(s, true)}
      <div class="lvl">${esc(s.levelName)}</div>
    </div>
    <div class="ov-main">
      <div class="title-row"><span class="crest">${['♜', '♛', '⚔', '❖', '☘', '✦'][s.banner]}</span><h2>${esc(s.name)}</h2><span class="ppl" title="ผู้นำ">👑 ${esc(s.leader?.name ?? '—')}</span></div>
      ${next}
      <div class="grid g3">
        ${cell('👥', `${s.pop}/${s.housing}`, 'ประชากร')}
        ${cell('🏠', s.houses, 'บ้าน')}
        ${cell('🌾', s.farms, 'ไร่')}
        ${cell('🍖', s.res.food, 'อาหาร')}
        ${cell('🪵', s.res.wood, 'ไม้')}
        ${cell('🪨', s.res.stone, 'หิน')}
        ${cell('🪙', s.res.gold, 'ทอง')}
        ${cell(s.happiness >= 60 ? '😊' : s.happiness >= 40 ? '😐' : '😠', `${s.happiness}%`, 'ความสุข', s.happiness < 40 ? 'bad' : '')}
        ${cell('💰', `${Math.round(s.taxRate * 100)}%`, 'ภาษี')}
        ${cell('🗺️', s.territory, 'พื้นที่')}
        ${cell('📅', s.ageDays, 'อายุ (วัน)')}
        ${cell('🔨', s.site ? `${s.site.pct}%` : '—', s.site ? `กำลังสร้าง${s.site.name}` : 'ไม่มีงานก่อสร้าง')}
      </div>
    </div>
    <div class="ov-side grid g2">
      ${JOB_ROWS.map(([k, i, l]) =>
        k === 'idle' && s.sleeping ? cell('🛌', s.sleeping, 'นอนหลับ') : cell(i, k === 'idle' ? s.jobs.idle - s.sleeping : s.jobs[k], l),
      ).join('')}
      ${cell('👶', s.born, 'เกิด')}
      ${cell('⚰️', s.died, 'ตาย')}
      ${cell('🏛️', s.buildings, 'อาคาร')}
    </div>
  </div>`;
}

function resources(s) {
  const delta = (k) => {
    const g = s.yesterday.gain[k] ?? 0;
    const p = s.yesterday.spend[k] ?? 0;
    return `<span class="up">+${g}</span><span class="down">−${p}</span>`;
  };
  return `
  <div class="res">
    <p class="hint">คลังเก็บได้สูงสุด ${s.cap} ต่อชนิด (เพิ่มเมื่อเลื่อนขั้นเมือง) · ตัวเลข +/− คือรายรับรายจ่ายเมื่อวาน</p>
    ${RES.map(
      ([k, i, l]) => `
      <div class="res-row"><span class="ico">${i}</span><span class="name">${l}</span>${k === 'gold' ? `<div class="bar gold-plain"><span>${esc(s.res.gold)} (ไม่จำกัด)</span></div>` : bar(s.res[k], s.cap, k)}<span class="delta">${delta(k)}</span></div>`,
    ).join('')}
    <div class="grid g4 small">
      ${cell('🏠', s.houses, 'บ้าน')}${cell('🌾', s.farms, 'ไร่ (+อาหาร/วัน)')}${cell('🏪', s.markets, 'ตลาด (+ทอง/วัน)')}${cell('👥', s.pop, 'กินอาหาร/วัน')}
    </div>
  </div>`;
}

function leader(s) {
  const L = s.leader;
  if (!L) return '<p class="hint">ยังไม่มีผู้นำ</p>';
  const lo = 5 * (L.level - 1) ** 2;
  const hi = 5 * L.level ** 2;
  return `
  <div class="leader">
    <div class="portrait">${banner(s)}<canvas width="12" height="20" data-portrait></canvas></div>
    <div class="leader-main">
      <div class="title-row"><h2>ผู้นำ ${esc(L.name)}</h2></div>
      <div class="task">🛠️ ${esc(L.job)}</div>
      <div class="kv"><span>❤️ พลังชีวิต</span>${bar(L.hp, L.maxHp, 'hp')}</div>
      <div class="kv"><span>⭐ เลเวล ${L.level}</span>${bar(L.xp - lo, hi - lo, 'xp')}</div>
      <div class="grid g3 small">
        ${cell('🎭', L.trait, 'นิสัย')}${cell('🎂', L.ageDays, 'อายุ (วัน)')}${cell('🏰', s.name, 'เมือง')}
      </div>
    </div>
  </div>`;
}

function log(s) {
  if (!s.log.length) return '<p class="hint">ยังไม่มีเหตุการณ์</p>';
  return `<ul class="log">${s.log
    .map((e) => `<li><span class="ico">${EVENT_ICONS[e.type] ?? '•'}</span><span class="day">วันที่ ${e.day + 1}</span>${esc(e.text)}</li>`)
    .join('')}</ul>`;
}

const RENDER = { overview, resources, leader, log };

function drawPortrait(canvas) {
  if (!canvas) return;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, 12, 20);
  const px = (color, x, y, w = 1, h = 1) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  px('#e8c547', 3, 0, 6, 2); // crown
  px('#f1c9a0', 3, 2, 6, 6); // face
  px('#1b1b2a', 4, 4, 1, 1);
  px('#1b1b2a', 7, 4, 1, 1);
  px('#6a5acd', 2, 8, 8, 9); // robe
  px('#4b3fa0', 2, 14, 8, 3);
  px('#3a2a1e', 3, 17, 2, 3);
  px('#3a2a1e', 7, 17, 2, 3);
}

export function createUi({ onSpeed, onClose, onOpenCity }) {
  const root = document.createElement('div');
  root.className = 'ui';
  root.innerHTML = `
    <div class="topbar">
      <span class="day">📅 วันที่ <b data-day>1</b></span>
      <span class="clock" data-clock title="เวลาในเกม">☀️ 06:00</span>
      <span class="seed" data-seed></span>
      <div class="speed">
        ${[0, 1, 2, 5].map((s) => `<button data-speed="${s}" class="${s === 1 ? 'on' : ''}">${s === 0 ? '⏸' : `${s}x`}</button>`).join('')}
      </div>
      <button class="open-city" title="ดูเมือง">🏰</button>
    </div>
    <ul class="toasts"></ul>
    <section class="panel" hidden>
      <nav class="tabs">
        ${TABS.map(([k, i, l]) => `<button data-tab="${k}" class="${k === 'overview' ? 'on' : ''}">${i}<span>${l}</span></button>`).join('')}
        <button class="close" title="ปิด">✕</button>
      </nav>
      <div class="body"></div>
    </section>`;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const panel = $('.panel');
  const body = $('.body');
  let tab = 'overview';
  let last = null;

  // the panel and bars swallow pointer events so clicks there don't drag the map
  for (const el of [panel, $('.topbar')]) el.addEventListener('pointerdown', (e) => e.stopPropagation());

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
    onClose();
  });
  $('.open-city').addEventListener('click', onOpenCity);

  function render() {
    if (!last || panel.hidden) return;
    body.innerHTML = RENDER[tab](last);
    if (tab === 'leader') drawPortrait(body.querySelector('[data-portrait]'));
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
        const icon = hour >= 21 || hour < 5 ? '🌙' : hour < 7 ? '🌅' : hour < 18 ? '☀️' : '🌇';
        $('[data-clock]').textContent = `${icon} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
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
      li.innerHTML = `<span class="ico">${EVENT_ICONS[e.type]}</span>${esc(e.text)}`;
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
