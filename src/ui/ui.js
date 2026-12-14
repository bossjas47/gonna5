// HTML overlay UI: top bar, event toasts and the city panel docked at the bottom of the screen.
// HTML instead of Phaser text so Thai renders crisply at any size and the layout reflows on phones.
// Every icon is a 12 x 12 pixel icon painted with pixelfx (src/art/icons.js), shown at 2x, nearest-neighbour.
// Cells show an icon and a number only; tapping (or hovering) one shows its name in a tooltip.
import { makeIcons, ICON } from '../art/icons.js';
import { portrait, FW, FH, LEADER } from '../art/villagers.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const BANNER_COLORS = ['#3fa7d6', '#e0564f', '#e8c547', '#7bc96f', '#b57edc', '#f08a3c'];
const CRESTS = ['castle', 'crown', 'axe', 'star', 'farm', 'heart'];
const EVENT_ICONS = { found: 'flag', plan: 'plan', built: 'house', birth: 'born', death: 'died', grown: 'child', hunger: 'hunger', levelup: 'star', leader: 'crown', wall: 'castle', trade: 'gold', caravan: 'market', bear: 'bear', animal: 'cow', pen: 'pen', army: 'soldier', broke: 'upkeep', alert: 'alert', watch: 'alert', gold: 'goldOre', ship: 'anchor', cannon: 'warship', war: 'war', peace: 'peace', buy: 'market', colony: 'flag', tribute: 'crown', revolt: 'revolt', bandit: 'bandit', fire: 'fire', plague: 'plague', drought: 'drought', flood: 'flood', season: 'leaf', cold: 'snow', festival: 'festival', tax: 'tax', system: 'system', gate: 'gate' };
const WEATHER_ICON = { clear: 'sun', cloudy: 'cloud', rain: 'rain', storm: 'storm', snow: 'snow', blizzard: 'snow' };
const SEASON_TIP = {
  spring: 'ไร่ให้ผลปกติ ชาวเมืองอารมณ์ดี น้ำท่วมง่าย',
  summer: 'ไร่ให้ผลดี ภัยแล้งและพายุฟ้าคะนองบ่อย',
  autumn: 'ฤดูเก็บเกี่ยว ไร่ให้ผลมากที่สุด',
  winter: 'ไร่แทบไม่ให้ผล บ้านเผาฟืนวันละ 1 ไม้ โรคระบาดง่าย หิมะทำให้เดินช้า',
};
const TOAST_TYPES = new Set(['found', 'built', 'birth', 'grown', 'death', 'hunger', 'levelup', 'leader', 'wall', 'trade', 'caravan', 'bear', 'army', 'broke', 'alert', 'gold', 'ship', 'war', 'peace', 'colony', 'tribute', 'revolt', 'bandit', 'fire', 'plague', 'drought', 'flood', 'season', 'cold', 'system', 'gate']);
const BUILD_ICON = { house: 'house', farm: 'farm', paddy: 'paddy', storehouse: 'crate', market: 'market', church: 'church', barracks: 'barracks', smelter: 'smelter', smithy: 'smithy', harbor: 'harbor', shipyard: 'shipyard', road: 'road' };
const RES = [
  ['food', 'อาหาร'],
  ['wood', 'ไม้'],
  ['stone', 'หิน'],
  ['gold', 'ทอง'],
  ['tools', 'เครื่องมือ (โรงตีเหล็ก: เหล็ก 1 → 1 ชิ้น · ทำงานเร็วขึ้น แบกได้มากขึ้น)'],
  ['arms', 'อาวุธเหล็ก (โรงตีเหล็ก: เหล็ก 1 → 1 ชุด · ให้ทหาร)'],
  ['ore', 'แร่เหล็ก (ขุดจากสายแร่สีสนิมบนภูเขา)'],
  ['iron', 'เหล็ก (โรงหลอมแร่: แร่เหล็ก 2 + ไม้ 2 → เหล็ก 1)'],
  ['silverOre', 'แร่เงิน (ขุดจากสายแร่สีขาวบนภูเขา)'],
  ['silver', 'เงินแท่ง (โรงหลอมแร่: แร่เงิน 2 + ไม้ 2 → 1 แท่ง) · ขายให้กองคาราวานแท่งละ 12 ทอง · โบสถ์ใช้วันละ 1 แท่ง ความสุข +5 · ชุบหอกทหารให้แรงขึ้น'],
  ['goldOre', 'แร่ทอง (หายาก: สายแร่สีทองให้แร่ทองแค่บางครั้ง) · โรงหลอมแร่: แร่ทอง 1 + ไม้ 3 → ทอง 30'],
];
const ORDER_ICON = { guard: 'guard', patrol: 'patrol', scatter: 'scatter', hunt: 'hunt', wall: 'wallduty', mixed: 'squad' };
const ORDER_NAME = { guard: 'ประจำค่าย', patrol: 'ลาดตระเวนตามเส้นทาง', scatter: 'กระจายกำลัง', hunt: 'ล่าสัตว์', wall: 'เฝ้ากำแพง', mixed: 'หลายคำสั่ง' };
const JOB_ROWS = [
  ['wood', 'axe', 'ตัดไม้'],
  ['stone', 'pick', 'ขุดหิน'],
  ['food', 'basket', 'หาอาหาร'],
  ['build', 'build', 'ก่อสร้าง'],
  ['plant', 'sapling', 'ปลูกป่า', 'wide'],
  ['herd', 'herd', 'ต้อนสัตว์', 'wide'],
  ['hunt', 'hunt', 'ล่าสัตว์'],
  ['mine', 'mine', 'ขุดแร่'],
  ['craft', 'smithy', 'หลอมแร่และตีเหล็ก'],
  ['soldier', 'soldier', 'ทหาร', 'wide'], // on a phone the army tab has it
  ['idle', 'idle', 'ว่าง'],
];
const JOB_ICON = { wood: 'axe', stone: 'pick', food: 'basket', build: 'build', plant: 'sapling', herd: 'herd', hunt: 'hunt', smelt: 'smelter', smith: 'smithy', mine: 'mine', soldier: 'soldier', idle: 'idle' };
const TABS = [
  ['overview', 'castle', 'ภาพรวม'],
  ['resources', 'crate', 'ทรัพยากร'],
  ['animals', 'pen', 'สัตว์'],
  ['army', 'soldier', 'กองทัพ'],
  ['navy', 'anchor', 'กองทัพเรือ'],
  ['govern', 'tax', 'บริหารเมือง'],
  ['diplo', 'peace', 'การทูตและหมู่บ้านลูก'],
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

/** Hard times now (rules/events.js): a row of warning chips that takes the goal meter's place while any lasts. */
function hazards(e) {
  if (!e) return '';
  const chips = [];
  const chip = (icon, n, tip) => chips.push(`<span class="hz" data-tip="${esc(tip)}">${ico(icon)}${n ? `<b>${n}</b>` : ''}</span>`);
  if (e.bandits) chip('bandit', e.bandits, `โจรป่าบุกเมือง ${e.bandits} คน · ชาวบ้านรวมตัวกันไล่ ทหารเฝ้ากำแพงช่วยได้มาก`);
  else if (e.raidTonight) chip('bandit', 0, 'มีโจรป่าซุ่มอยู่ใกล้เมือง คืนนี้อาจบุก');
  if (e.fires) chip('fire', e.fires, `ไฟไหม้ ${e.fires} หลัง · ชาวบ้านกำลังดับไฟ ไฟลามไปบ้านไม้ที่อยู่ติดกันได้`);
  if (e.sick) chip('plague', e.sick, `ป่วย ${e.sick} คน · เดินและทำงานช้าลง โบสถ์ช่วยลดการแพร่และการตาย`);
  if (e.drought) chip('drought', e.drought, `ภัยแล้งอีก ${e.drought} วัน · ไร่ได้ผลน้อยลง ไฟติดง่ายขึ้น`);
  if (e.flood) chip('flood', e.flood, `น้ำท่วมอีก ${e.flood} วัน · นาข้าวจมน้ำ`);
  if (e.ruins) chip('build', e.ruins, `อาคารเสียหาย ${e.ruins} หลัง รอสร้างใหม่`);
  return chips.length ? `<span class="hazards">${chips.join('')}</span>` : '';
}

function overview(s) {
  const goal = s.next
    ? `เป้าหมาย: เลื่อนเป็น${s.next.name} · ${s.next.needs.length ? `ยังขาด: ${s.next.needs.join(' · ')}` : 'ครบแล้ว เลื่อนขั้นเร็ว ๆ นี้'}`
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
        ${hazards(s.events) || `<span class="goal">${ico('arrow')}<span class="meter"><i style="width:${pct}%"></i></span></span>`}
        <span class="who" data-tip="ผู้นำ ${esc(s.leader?.name ?? '—')}">${ico('crown')}</span>
      </div>
      <div class="grid g4">
        ${cell('pop', s.pop, `ประชากร ${s.pop} (เด็ก ${s.children} เล่นอยู่รอบศาลากลาง ยังไม่ทำงาน) · ที่อยู่ ${s.housing} · เกิดแล้ว ${s.born} · ตายแล้ว ${s.died}`)}
        ${cell('house', s.houses, 'บ้าน')}
        ${cell('farm', s.farms + (s.paddies ?? 0), `ไร่ ${s.farms} · นาข้าว ${s.paddies ?? 0} (ริมแม่น้ำ เก็บเกี่ยวเร็วกว่าไร่ 1.5 เท่า)`)}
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
    <div class="ov-side grid g3">
      ${JOB_ROWS.map(([k, i, l, cls = '']) => {
        if (k === 'idle' && s.sleeping) return cell('sleep', s.sleeping, 'นอนหลับ', cls);
        if (k === 'craft') return cell(i, s.jobs.smelt + s.jobs.smith, `หลอมแร่ ${s.jobs.smelt} · ตีเหล็ก ${s.jobs.smith}${s.smelter ? '' : ' · ยังไม่มีโรงหลอมแร่'}`, cls);
        if (k === 'soldier') return cell(i, s.jobs.soldier, `ทหาร ${s.army.soldiers}/${s.army.target} · ดูแท็บกองทัพ`, cls);
        const tip = k === 'plant' ? `${l} · ต้นไม้รอบเมือง ${s.forest} (เป้า ${s.forestTarget}) · ต้นกล้า ${s.saplings}` : l;
        return cell(i, k === 'idle' ? s.jobs.idle - s.sleeping : s.jobs[k], tip, cls);
      }).join('')}
    </div>
  </div>`;
}

function veinCell(s) {
  const v = s.veins;
  const tip = `สายแร่ที่ยังไม่ได้ขุดใกล้เมือง (30 ไทล์): เหล็ก ${v.iron} · เงิน ${v.silver} · ทอง ${v.gold}`;
  return `
    <div class="rcol" data-tip="${esc(tip)}">
      <div class="rtop">${ico('mine')}<b>${v.iron + v.silver + v.gold}</b></div>
      <div class="veins"><span class="vi">${v.iron}</span><span class="vs">${v.silver}</span><span class="vg">${v.gold}</span></div>
    </div>`;
}

function resources(s) {
  const store = `คลังสินค้า ${s.storehouses}/${s.maxStorehouses} (+100 ที่เก็บต่อชนิด)`;
  const up = s.army.upkeep;
  const col = ([k, l]) => {
    const g = s.yesterday.gain[k] ?? 0;
    const p = s.yesterday.spend[k] ?? 0;
    const capped = k !== 'gold';
    const extra = k === 'gold' ? ` · ค่าบำรุงวันละ ${up.total} (อาคาร ${up.buildings} ค่าจ้างทหาร ${up.wages})${s.army.broke ? ' · ทองไม่พอจ่าย! หยุดสร้างอาคารใหม่' : ''}` : '';
    return `
    <div class="rcol ${k === 'gold' && s.army.broke ? 'bad' : ''}" data-tip="${esc(l)}${capped ? ` · เก็บได้สูงสุด ${s.cap} · ${store}` : ' · ไม่จำกัด'}${esc(extra)} · เมื่อวาน +${g} −${p}">
      <div class="rtop">${ico(k)}<b>${esc(s.res[k])}</b></div>
      ${capped ? bar(s.res[k], s.cap, k) : '<div class="bar none"></div>'}
      <div class="delta"><span class="up">+${g}</span><span class="down">−${p}</span></div>
    </div>`;
  };
  return `
  <div class="res">
    <div class="rcols">${RES.map(col).join('')}${veinCell(s)}</div>
  </div>`;
}

function army(s) {
  const A = s.army;
  const seg = (mode, icon, label, tip) => `<button data-act="mode:${mode}" class="${A.mode === mode ? 'on' : ''}" data-tip="${esc(tip)}">${ico(icon)}<span>${label}</span></button>`;
  const step = (n) => `<button data-act="target:${n}" data-tip="${n > 0 ? 'เพิ่ม' : 'ลด'}เป้าหมาย ${Math.abs(n)} นาย">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`;
  const why = A.target > A.limit
    ? A.beds < A.target ? 'ค่ายยังมีเตียงไม่พอ เมืองกำลังสร้าง/ขยายค่าย' : `เกณฑ์ได้ไม่เกินครึ่งของผู้ใหญ่ (${A.shareLimit} นาย)`
    : '';
  const unit = (level, i, u, label) =>
    `<button class="unit" data-act="unit:${level}:${i}" data-tip="${esc(`${label} ${u.n} · ${u.size} นาย${u.armed !== undefined ? ` · มีอาวุธ ${u.armed}` : ''} · คำสั่ง: ${ORDER_NAME[u.order]} · แตะเพื่อเลือก`)}">${ico(ORDER_ICON[u.order])}<span>${u.n}</span><b>${u.size}</b></button>`;
  const rows = [];
  if (A.squads.length > ARMY_SQUADS_PER.battalion) rows.push(['กองพัน', A.battalions.map((u, i) => unit('battalion', i, u, 'กองพัน')).join('')]);
  if (A.squads.length > 1) rows.push(['กองร้อย', A.companies.map((u, i) => unit('company', i, u, 'กองร้อย')).join('')]);
  rows.push(['หมู่', A.squads.map((u, i) => unit('squad', i, u, 'หมู่')).join('') || '<span class="hint">ยังไม่มีทหาร</span>']);
  return `
  <div class="army">
    <div class="arow">
      <div class="segm">${seg('volunteer', 'volunteer', 'อาสา', 'รับอาสาสมัคร: ทยอยมาเองตามความสุขของเมือง ไม่มีใครไม่พอใจ')}${seg('draft', 'draft', 'เกณฑ์', 'เกณฑ์ทันทีตามเป้า: ได้เร็ว แต่ชาวเมืองไม่พอใจ (ความสุขลดชั่วคราว)')}</div>
      <div class="stepper">${step(-10)}${step(-1)}<b data-tip="${esc(`ทหารตอนนี้ / เป้าหมาย${why ? ` · ${why}` : ''}`)}" class="${why ? 'warn' : ''}">${A.soldiers}/${A.target}</b>${step(1)}${step(10)}</div>
      ${cell('barracks', `${A.beds}`, `เตียงในค่ายทหาร ${A.beds} (กำลังสร้างรวม ${A.plannedBeds}) · ค่าย ${A.barracks.length}/${A.maxBarracks} · ${A.barracks.map((b) => b.size).join(' ')} · ค่ายขยายเองเมื่อเป้าหมายเกินจำนวนเตียง`)}
      ${cell('arms', `${A.armed}/${A.soldiers}`, `มีอาวุธเหล็ก ${A.armed} นาย (ชุบเงิน ${A.silvered} นาย แทงแรงกว่า) · คลังอาวุธ ${s.res.arms} · โรงตีเหล็ก${s.smithy ? 'ตีอาวุธให้ทหารที่ยังไม่มี' : ' (ยังไม่มี)'}`)}
      ${cell('upkeep', `${A.upkeep.total}`, `ค่าบำรุงต่อวัน ${A.upkeep.total} ทอง: อาคาร ${A.upkeep.buildings} + ค่าจ้างทหาร ${A.wages} (นายละ 2) · ทหารกินอาหารวันละ 3`, A.broke ? 'bad' : '')}
      <button class="unit all" data-act="all" data-tip="เลือกทหารทั้งหมด">${ico('squad')}<span>ทั้งหมด</span></button>
    </div>
    ${rows.map(([l, html]) => `<div class="urow"><span class="ul">${l}</span>${html}</div>`).join('')}
  </div>`;
}
const ARMY_SQUADS_PER = { company: 5, battalion: 20 };

const SHIP_ICON = { boat: 'boat', fishing: 'fishing', merchant: 'merchantship', warship: 'warship' };
const SHIP_INFO = {
  boat: 'เรือเล็กอเนกประสงค์: แล่นเร็ว หาปลาได้ ขนทหาร 2 นาย',
  fishing: 'เรือประมง: ออกหาปลาเป็นอาหาร ปลาในทะเลลึกมีมากกว่าริมฝั่ง ปลาค่อย ๆ กลับมาทุกวัน',
  merchant: 'เรือสินค้า: ขนของไปขายที่เมืองของผู้เล่นอื่น (มีท่าเรือก็จอดท่า ไม่มีก็จอดเทียบหาด)',
  warship: 'เรือรบ: ปืนใหญ่ 2 กระบอก ยิงเรือของผู้เล่นที่ทำสงครามด้วย ขนทหาร 20 นาย ยกพลขึ้นบกได้ทุกชายฝั่ง',
};
const STATE_NAME = { crew: 'รอลูกเรือ', moored: 'จอดท่า', sail: 'กำลังแล่น', hold: 'ลอยลำ', fish: 'หาปลา', trade: 'ค้าขาย' };
const SHIP_ORDER_NAME = { auto: 'ให้ AI คุม', moor: 'จอดท่า', stay: 'ลอยลำรอ', move: 'แล่นไปจุดนั้น', patrol: 'ลาดตระเวน', guard: 'ปกป้องน่านน้ำ', land: 'ยกพลขึ้นบก', trade: 'ค้าขาย' };
const costText = (cost) => Object.entries(cost).map(([k, n]) => `${RES_NAME[k] ?? k} ${n}`).join(' ');
const RES_NAME = { wood: 'ไม้', stone: 'หิน', gold: 'ทอง', iron: 'เหล็ก', food: 'อาหาร', tools: 'เครื่องมือ', silver: 'เงินแท่ง' };

function navy(s) {
  const N = s.navy;
  if (!N.coast) return '<p class="hint">เมืองนี้ไม่มีชายฝั่งทะเลให้สร้างท่าเรือ</p>';
  const status = [
    cell('harbor', N.harbor ? '✓' : N.harborPlanned ? '…' : '—', N.harbor ? 'ท่าเรือ: เรือจอด ขนของขึ้นลง เติมเสบียง' : N.harborPlanned ? 'กำลังสร้างท่าเรือ' : 'ยังไม่มีท่าเรือ (สร้างเองเมื่อเป็นเมืองระดับ 1 และอยู่ติดทะเล)'),
    cell('shipyard', N.shipyard ? '✓' : '—', N.shipyard ? `อู่ต่อเรือ · ช่างต่อเรือ ${N.shipwrights} คน` : 'ยังไม่มีอู่ต่อเรือ (สร้างเองเมื่อสั่งต่อเรือลำแรก)'),
    cell('crew', N.sailors, 'ลูกเรือ (ชาวบ้านที่อยู่บนเรือ)'),
    cell('upkeep', N.upkeep, 'ค่าบำรุงเรือต่อวัน (ทอง) · รวมในค่าบำรุงเมือง'),
  ].join('');
  const build = N.kinds.map((k) =>
    `<button data-act="build:${k.kind}" class="${k.ok ? '' : 'off'}" data-tip="${esc(`ต่อ${k.name} · ${costText(k.cost)} · ลูกเรือ ${k.crew} · ${SHIP_INFO[k.kind]}${k.ok ? '' : ` · ${k.why}`}`)}">${ico(SHIP_ICON[k.kind])}<span>${esc(k.name.replace('เรือ', ''))}</span></button>`).join('');
  const queue = N.queue.map((q, i) =>
    `<button class="unit" data-act="cancel:${i}" data-tip="${esc(`${q.name} ${Math.round((q.progress / q.build) * 100)}% · แตะเพื่อยกเลิก (คืนของครึ่งหนึ่งถ้าเริ่มต่อแล้ว)`)}">${ico(SHIP_ICON[q.kind])}${bar(q.progress, q.build)}${ico('close')}</button>`).join('');
  const rows = N.ships.map((sh) => {
    const fleet = N.fleets.find((f) => f.id === sh.fleet);
    const tip = `${sh.kindName} "${sh.name}" · ${STATE_NAME[sh.state] ?? sh.state} · คำสั่ง: ${SHIP_ORDER_NAME[sh.order] ?? sh.order}${fleet ? ` · ${fleet.name}` : ''} · ลูกเรือ ${sh.crew}/${sh.needCrew}${Object.keys(sh.cargo).length ? ` · บรรทุก ${costText(sh.cargo)}` : ''} · แตะเพื่อเลือก`;
    const troops = sh.maxTroops
      ? `<span class="stepper sm"><button data-act="troops:${sh.id}:-1" data-tip="ลดทหารบนเรือ (ลงได้ที่ท่าหรือริมฝั่ง)">−</button><b data-tip="ทหารบนเรือ / ความจุ">${ico('soldier')}${sh.troops}/${sh.maxTroops}</b><button data-act="troops:${sh.id}:1" data-tip="ส่งทหารขึ้นเรือ (ทหารที่ว่างและไม่ได้เฝ้ากำแพง)">+</button></span>`
      : '';
    const sup = `<span class="stepper sm"><button data-act="supply:${sh.id}:-1" data-tip="เสบียงน้อยลง">−</button><b data-tip="${esc(`เสบียงพอ ${sh.daysLeft ?? '—'} วัน · เติมที่ท่าให้พอ ${sh.supplyDays} วัน (คนละ 3 อาหารต่อวัน · ลูกเรือ+ทหาร)`)}">${ico('supplies')}${sh.daysLeft === null ? '—' : sh.daysLeft}/${sh.supplyDays}</b><button data-act="supply:${sh.id}:1" data-tip="เสบียงมากขึ้น">+</button></span>`;
    return `<div class="srow ${sh.picked ? 'on' : ''}">
      <button class="unit sname" data-act="ship:${sh.id}" data-tip="${esc(tip)}">${ico(SHIP_ICON[sh.kind])}<span>${esc(sh.name)}</span>${sh.state === 'crew' ? ico('crew', 'warn') : ''}</button>
      ${bar(sh.hp, sh.maxHp, 'hp')}${troops}${sup}
    </div>`;
  }).join('');
  const fleets = N.fleets.map((f) =>
    `<button class="unit" data-act="fleet:${f.id}" data-tip="${esc(`${f.name} · ${f.ids.length} ลำ · แตะเพื่อเลือกทั้งกอง`)}">${ico('fleet')}<span>${esc(f.name.replace('กองเรือ ', '#'))}</span><b>${f.ids.length}</b></button><button class="x" data-act="disband:${f.id}" data-tip="ยุบ${esc(f.name)}">${ico('close')}</button>`).join('');
  return `
  <div class="army navy">
    <div class="arow">${status}</div>
    <div class="urow"><span class="ul">ต่อเรือ</span>${build}${queue}</div>
    ${rows ? `<div class="ships">${rows}</div>` : '<p class="hint">ยังไม่มีเรือ · กดปุ่มต่อเรือด้านบน (จ่ายของทันที อู่ต่อเรือสร้างเองแล้วต่อตามคิว)</p>'}
    <div class="urow"><span class="ul">กองเรือ</span>${fleets}<button class="unit" data-act="mkfleet" ${N.pickedShips ? '' : 'disabled'} data-tip="รวมเรือที่เลือกไว้เป็นกองเรือ (เลือกเรือ: แตะเรือบนแผนที่ หรือลากกรอบในโหมดเลือก)">${ico('fleet')}<span>+ จากที่เลือก (${N.pickedShips})</span></button></div>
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


const STATUS = { war: ['war', 'สงคราม', 'bad'], truce: ['peace', 'สงบศึก', ''], peace: ['peace', 'สันติ', ''] };
const opinionWord = (o) => (o >= 40 ? 'เป็นมิตร' : o >= 10 ? 'ดี' : o > -10 ? 'เฉย ๆ' : o > -40 ? 'ไม่ชอบ' : 'เกลียดชัง');
const temperWord = (t) => (t >= 70 ? 'ดุดัน' : t >= 45 ? 'กล้า' : t >= 30 ? 'ระวังตัว' : 'รักสงบ');
/** Opinion -100..100 as a bar centred on 0. */
const opinionBar = (o) => `<div class="obar"><i style="${o >= 0 ? `left:50%;width:${o / 2}%` : `left:${50 + o / 2}%;width:${-o / 2}%`}" class="${o >= 0 ? 'good' : 'bad'}"></i></div>`;


/** Loyalty 0..100 with the revolt line marked. */
const loyaltyBar = (l, line) => `<div class="lbar"><i class="${l < line + 10 ? 'bad' : l < 50 ? 'warn' : ''}" style="width:${l}%"></i><b style="left:${line}%"></b></div>`;
const rateButtons = (c, rates) => `<span class="rates">${rates.map((r) => `<button data-act="tribute:${c.id}:${r}" class="${r === c.tribute ? 'on' : ''}" data-tip="บรรณาการ ${Math.round(r * 100)}% ของทองและอาหารที่เหลือ ทุก ๆ ไม่กี่วัน · ยิ่งสูง ชาวบ้านยิ่งไม่พอใจ">${Math.round(r * 100)}%</button>`).join('')}</span>`;

function colonyCard(C) {
  const c = C.me;
  const up = c.uprising
    ? `<div class="kv bad">${ico('revolt')}<span>กบฏ ${c.uprising.rebels} คน! เลือกทหารแล้วกด "บุกเมือง" ไปปราบ ภายใน ${c.uprising.daysLeft} วัน</span></div>`
    : '';
  return `
  <div class="dcard">
    <div class="dhead">${ico('flag')}<b>หมู่บ้านลูกของ ${esc(C.capital.name)}</b></div>
    ${up}
    <div class="kv" data-tip="ความภักดี ${c.loyalty}/100 · ต่ำกว่า ${C.revolt} ชาวบ้านจะลุกฮือ · ขึ้นเมื่อชาวบ้านมีความสุข มีทหารประจำ · ลดเมื่อเก็บบรรณาการสูง">${ico('crown')}${loyaltyBar(c.loyalty, C.revolt)}<b>${c.loyalty}</b></div>
    <div class="kv" data-tip="ความสุขของหมู่บ้าน">${ico(c.happiness >= 60 ? 'happy' : c.happiness >= 40 ? 'neutral' : 'angry')}<span>ความสุข</span><b>${c.happiness}</b></div>
    <div class="kv" data-tip="ทองที่ส่งไปเมืองหลวงทั้งหมด · ส่งครั้งต่อไปอีก ${c.nextTribute} วัน">${ico('gold')}<span>ส่งแล้ว</span><b>${c.paid}</b></div>
    <div class="dact">${rateButtons(c, C.rates)}<button data-act="aid:${c.id}" data-tip="ส่งทอง ${C.aid} จากเมืองหลวงมาช่วย: ความภักดีเพิ่มขึ้น">${ico('gift')}<span>${C.aid}</span></button></div>
  </div>`;
}

function colonyRows(C) {
  return C.colonies.map((c) => `<div class="drow ${c.uprising ? 'bad' : ''}">
    <button class="dname" data-act="open:${c.id}" data-tip="เปิดแผงของหมู่บ้านนี้">${ico(c.uprising ? 'revolt' : 'flag')}<b>${esc(c.name)}</b></button>
    <span class="dstat" data-tip="ความภักดี ${c.loyalty} · ประชากร ${c.pop}${c.uprising ? ` · กบฏ ${c.uprising.rebels} คน เหลือเวลา ${c.uprising.daysLeft} วัน` : ''}">${loyaltyBar(c.loyalty, C.revolt)}<b>${c.loyalty}</b></span>
    <span class="dact">${rateButtons(c, C.rates)}<button data-act="aid:${c.id}" data-tip="ส่งทอง ${C.aid} ไปช่วย: ความภักดีเพิ่มขึ้น">${ico('gift')}</button></span>
  </div>`).join('');
}

/** The buttons for one town: war or peace, and a gift. */
function diploActions(d, id) {
  const out = [];
  if (d.status === 'war') {
    out.push(`<button data-act="diplo:peace:${id}" data-tip="${d.offer ? 'รับข้อเสนอสงบศึก' : 'เสนอสงบศึก: เขาอาจปฏิเสธถ้ากำลังชนะ'}">${ico('peace')}<span>${d.offer ? 'รับสงบศึก' : 'ขอสงบศึก'}</span></button>`);
  } else {
    out.push(`<button data-act="diplo:war:${id}" class="bad" ${d.status === 'truce' ? 'disabled' : ''} data-tip="${d.status === 'truce' ? `สงบศึกถึงวันที่ ${d.truceUntil + 1}` : 'ประกาศสงคราม: ทหารสองฝ่ายสู้กันเมื่อเจอ สั่งบุกเมืองได้จากแถบคำสั่งทหาร'}">${ico('war')}<span>ประกาศสงคราม</span></button>`);
    out.push(`<button data-act="diplo:gift:${id}" data-tip="ส่งทอง ${d.gift} เป็นของขวัญ: ความสัมพันธ์ดีขึ้น">${ico('gift')}<span>${d.gift}</span></button>`);
  }
  return out.join('');
}

function diploCard(d, id, name) {
  const [i, word, cls] = STATUS[d.status];
  const war = d.status === 'war'
    ? `<div class="kv bad" data-tip="ทหารที่เสียไป (เรา / เขา)">${ico('died')}<span>ทหารล้ม</span><b>${d.losses.mine} / ${d.losses.theirs}</b></div>
       <div class="kv" data-tip="ทองที่ปล้นได้ (เรา / เขา)">${ico('gold')}<span>ปล้นได้</span><b>${d.plunder.mine} / ${d.plunder.theirs}</b></div>
       <div class="kv" data-tip="จำนวนวันที่รบกัน">${ico('day')}<span>รบมาแล้ว</span><b>${d.warDays} วัน</b></div>`
    : '';
  return `
  <div class="dcard ${cls}">
    <div class="dhead">${ico(i)}<b>${esc(name)}</b><span class="dstat ${cls}">${word}${d.status === 'truce' ? ` ถึงวัน ${d.truceUntil + 1}` : ''}</span></div>
    ${d.offer ? `<div class="kv good">${ico('peace')}<span>${esc(name)} ขอสงบศึก</span></div>` : ''}
    <div class="kv" data-tip="ความรู้สึกของสองเมืองต่อกัน ${d.opinion} (−100..100) · การค้าทางเรือและของขวัญทำให้ดีขึ้น · พรมแดนที่ใกล้กันและผู้นำที่ดุดันทำให้แย่ลง">${ico(d.opinion >= 0 ? 'happy' : 'angry')}${opinionBar(d.opinion)}<b>${opinionWord(d.opinion)}</b></div>
    <div class="kv" data-tip="กำลังรบ (ทหาร คนที่มีอาวุธเหล็กนับ 2) เรา / เขา">${ico('soldier')}<span>กำลังรบ</span><b class="${d.strength.mine < d.strength.theirs ? 'bad' : ''}">${d.strength.mine} / ${d.strength.theirs}</b></div>
    <div class="kv" data-tip="นิสัยผู้นำของเขา ${d.temper}/100: ยิ่งสูงยิ่งพร้อมรบ">${ico('crown')}<span>ผู้นำ</span><b>${temperWord(d.temper)}</b></div>
    <div class="kv" data-tip="เรือสินค้าที่ขายของระหว่างกัน">${ico('merchantship')}<span>ค้าขาย</span><b>${d.trades} ครั้ง</b></div>
    ${war}
    <div class="dact">${diploActions(d, id)}</div>
  </div>`;
}

function diplo(s) {
  if (s.diplomacy) return `<div class="diplo">${diploCard(s.diplomacy, s.id, s.name)}</div>`;
  const C = s.colony;
  const mine = C?.me ? colonyCard(C) : C?.colonies.length ? `<div class="sub">${ico('flag')}<span>หมู่บ้านลูก</span></div>${colonyRows(C)}` : '';
  const F = s.foreign ?? [];
  const head = F.length && mine ? `<div class="sub">${ico('peace')}<span>เมืองอื่น</span></div>` : '';
  if (!F.length) return `<div class="diplo">${mine}<p class="hint">ยังไม่พบเมืองอื่น · ส่งคนสำรวจหรือเรือออกไปให้เห็นศาลากลางของเมืองอื่นก่อน${C?.me || C?.colonies.length ? '' : ' · เมื่อเป็นนครและมีประชากร 80 คน จะแตกหมู่บ้านลูกออกไปเอง'}</p></div>`;
  return `<div class="diplo">${mine}${head}${F.map((d) => {
    const [i, word, cls] = STATUS[d.status];
    return `<div class="drow ${cls}">
      <button class="dname" data-act="open:${d.id}" data-tip="เปิดแผงของเมืองนี้">${ico(i)}<b>${esc(d.name)}</b></button>
      <span class="dstat ${cls}" data-tip="${word} · ${opinionWord(d.opinion)} (${d.opinion})${d.offer ? ' · เขาขอสงบศึก!' : ''}">${d.offer ? ico('peace') : ''}${opinionBar(d.opinion)}<b>${d.opinion}</b></span>
      <span class="dstr" data-tip="กำลังรบ เรา / เขา">${ico('soldier')}<b class="${d.strength.mine < d.strength.theirs ? 'bad' : ''}">${d.strength.theirs}</b></span>
      <span class="dact">${diploActions(d, d.id)}</span>
    </div>`;
  }).join('')}</div>`;
}

const GROUP = { food: ['basket', 'อาหาร', 'เก็บของป่า ทำไร่ เลี้ยงสัตว์ ล่าสัตว์'], wood: ['axe', 'ไม้', 'ตัดไม้และปลูกต้นไม้'], stone: ['pick', 'หิน', 'ขุดหิน'], ore: ['mine', 'แร่', 'ขุดแร่ หลอม ตีเหล็ก'], build: ['build', 'ก่อสร้าง', 'สร้างอาคารและต่อเรือ'] };
const PRIO = ['หยุด', 'ต่ำ', 'ปกติ', 'สูง'];
const PRIO_TIP = ['ไม่ให้ใครทำงานนี้ (ยกเว้นงานที่จำเป็นจริง ๆ ของอาคาร)', 'คนทำงานนี้น้อยลงครึ่งหนึ่ง', 'ตามที่เมืองเห็นสมควร', 'คนทำงานนี้มากขึ้นเป็นสองเท่า'];

function govern(s) {
  const G = s.govern;
  const taxes = G.taxSteps;
  const i = taxes.indexOf(G.tax);
  const step = (d) => {
    const r = taxes[i + d];
    return `<button data-act="tax:${r ?? G.tax}" ${r === undefined ? 'disabled' : ''} data-tip="${d > 0 ? 'ขึ้น' : 'ลด'}ภาษี">${d > 0 ? '+' : '−'}</button>`;
  };
  const rows = Object.entries(GROUP).map(([g, [icon, name, tip]]) => {
    const lv = G.priority[g];
    return `<span class="gp"><span class="gl" data-tip="${esc(`งาน${name}: ${tip}`)}">${ico(icon)}</span><span class="segm">${PRIO.map((l, k) =>
      `<button data-act="prio:${g}:${k}" class="${k === lv ? 'on' : ''}" data-tip="${esc(`${name}: ${l} · ${PRIO_TIP[k]}`)}">${l}</button>`).join('')}</span></span>`;
  }).join('');
  const F = G.festival;
  const fest = F.days > 0
    ? `<b class="ok" data-tip="${esc(`งานเฉลิมฉลอง: ความสุข +${F.happy} ทุกเย็น อีก ${F.days} วัน`)}">${ico('festival')}<span>ฉลองอีก ${F.days} วัน</span></b>`
    : `<button class="unit" data-act="fest" ${F.block ? 'disabled' : ''} data-tip="${esc(`จัดงานเฉลิมฉลอง: ใช้ทอง ${F.cost} · ความสุข +${F.happy} ทุกเย็น 2 วัน${F.block ? ` · ${F.block}` : ''}`)}">${ico('festival')}<span>จัดงานฉลอง</span><b>${F.cost}</b></button>`;
  return `
  <div class="army govern">
    <div class="arow">
      <div class="stepper">${step(-1)}<b data-tip="${esc(`ภาษี ${Math.round(G.tax * 100)}% · ทองเข้าคลังราววันละ ${G.taxGold} · ความสุขลด ${G.taxMood}`)}">${ico('tax')}${Math.round(G.tax * 100)}%</b>${step(1)}</div>
      ${cell('gold', `+${G.taxGold}`, `ภาษีที่เก็บได้ราววันละ ${G.taxGold} ทอง`)}
      ${cell('happy', `−${G.taxMood}`, `ภาษีทำให้ความสุขลด ${G.taxMood} · ความสุขตอนนี้ ${Math.round(s.happiness)}`, G.taxMood > 20 ? 'bad' : '')}
      ${fest}
    </div>
    <div class="arow prio">${rows}</div>
  </div>`;
}

const RENDER = { overview, resources, animals, army, navy, govern, diplo, leader, log };

export function createUi({ onSpeed, onClose, onOpenCity, onDraft, onPickUnit, onOrder, onSelectMode, onClearSelection, onNavy, onShipOrder, onDiplo, onGovern, onBuild, onKing, onSound, soundOn = true }) {
  installIcons();
  const root = document.createElement('div');
  root.className = 'ui';
  root.innerHTML = `
    <div class="topbar">
      <span class="chip" data-tip="วันที่">${ico('day')}<b data-day>1</b></span>
      <span class="chip clock" data-tip="เวลาในเกม">${ico('sun', 'sky')}<b data-clock>06:00</b></span>
      <span class="chip season" data-tip="ฤดูกาล">${ico('spring', 'season-i')}${ico('sun', 'weather-i')}</span>
      <span class="seed" data-seed></span>
      <div class="speed">
        ${[0, 1, 2, 5].map((s) => `<button data-speed="${s}" class="${s === 1 ? 'on' : ''}" data-tip="${s === 0 ? 'หยุด' : `ความเร็ว ${s}x`}">${s === 0 ? ico('pause') : `${s}x`}</button>`).join('')}
      </div>
      <button class="sel-mode" data-tip="ลากกรอบเลือกทหาร (หรือกด Shift ค้างแล้วลาก)">${ico('select')}</button>
      <button class="build-btn" data-tip="สร้างอาคารเอง (B)">${ico('build')}</button>
      <button class="open-city" data-tip="ดูเมือง">${ico('castle')}</button>
      <button class="king-btn" data-tip="โหมดผู้เล่น: บังคับราชาของเมือง (K)">${ico('crown')}</button>
      <button class="sound-btn" data-tip="เสียง: เปิด/ปิด">${ico('sound')}</button>
      <button class="map-toggle on" data-tip="แผนที่ย่อ (M): แตะหรือลากบนแผนที่เพื่อย้ายกล้อง">${ico('map')}</button>
    </div>
    <div class="minimap"><canvas></canvas><div class="mm-zoom"><button data-mz="1" data-tip="ซูมเข้า">+</button><button data-mz="-1" data-tip="ซูมออก (ทั้งโลก)">−</button></div></div>
    <div class="orders" hidden>
      <div class="o-main">
        <span class="o-n" data-tip="ทหารที่เลือก">${ico('squad')}<b data-sel>0</b></span>
        ${[['guard', 'guard', 'ประจำค่าย: ยืนเวรรอบค่ายทหาร'], ['patrol', 'patrol', 'ลาดตระเวนตามเส้นทาง: แตะแผนที่วางจุด 2–8 จุด แล้วกดเริ่ม'], ['scatter', 'scatter', 'กระจายกำลัง: เลือกรัศมี แล้วแตะจุดศูนย์กลาง'], ['hunt', 'hunt', 'ล่าสัตว์ป่าใกล้เมืองเอาเนื้อกลับมา'], ['wall', 'wallduty', 'ขึ้นเฝ้ากำแพง: ยืนบนหอคอยและกำแพงทั้งวันทั้งคืน แจ้งเมื่อเห็นหมีหรือคนแปลกหน้า'], ['attack', 'war', 'บุกเมือง: เดินทัพไปปล้นเมืองที่ทำสงครามด้วย แล้วขนทองกลับบ้าน']]
          .map(([k, i, t]) => `<button data-order="${k}" data-tip="${t}">${ico(i)}</button>`).join('')}
        <button data-order="clear" data-tip="ยกเลิกการเลือก">${ico('close')}</button>
      </div>
      <div class="o-sub" hidden></div>
    </div>
    <div class="orders sorders" hidden>
      <div class="o-main">
        <span class="o-n" data-tip="เรือที่เลือก">${ico('fleet')}<b data-ssel>0</b></span>
        ${[['auto', 'star', 'ให้ AI คุม: เรือประมงหาปลา เรือสินค้าค้าขาย เรือรบปกป้องน่านน้ำหน้าท่า'], ['moor', 'anchor', 'กลับจอดท่า'], ['stay', 'stay', 'ลอยลำรออยู่ตรงนี้'], ['move', 'arrow', 'แล่นไปจุดที่แตะ'], ['patrol', 'patrol', 'ลาดตระเวน: แตะทะเลวางจุด 2–8 จุด แล้วกดเริ่ม'], ['guard', 'guard', 'ปกป้องน่านน้ำ: แตะจุดศูนย์กลาง เรือวนเฝ้าในรัศมี 8 ไทล์'], ['land', 'ashore', 'ยกพลขึ้นบก: แตะชายฝั่ง ทหารบนเรือขึ้นฝั่งแล้วกระจายกำลัง'], ['trade', 'merchantship', 'ค้าขาย: เลือกเมืองปลายทาง']]
          .map(([k, i, t]) => `<button data-sorder="${k}" data-tip="${t}">${ico(i)}</button>`).join('')}
        <button data-sorder="clear" data-tip="ยกเลิกการเลือก">${ico('close')}</button>
      </div>
      <div class="o-sub" hidden></div>
    </div>
    <div class="orders bbar" hidden>
      <div class="o-main"></div>
      <div class="o-sub" hidden></div>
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
  let skyKey = '';
  let last = null;
  let tipTimer = 0;

  // the panel and bars swallow pointer events so clicks there don't drag the map
  const orders = $('.orders:not(.sorders)');
  const sub = orders.querySelector('.o-sub');
  const sorders = $('.sorders');
  const ssub = sorders.querySelector('.o-sub');
  const bbar = $('.bbar');
  for (const el of [panel, $('.topbar'), orders, sorders, bbar, $('.minimap')]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
  let spending = null; // ship order waiting for taps: 'move', 'patrol', 'guard', 'land' or 'trade' (choosing a town)
  sorders.addEventListener('click', (e) => {
    const el = e.target.closest('[data-sorder], [data-sgo], [data-city]');
    if (!el) return;
    if (el.dataset.city !== undefined) return onShipOrder('trade', { cityId: Number(el.dataset.city) });
    if (el.dataset.sgo) return onShipOrder(el.dataset.sgo === 'start' ? 'patrol-start' : 'cancel');
    const k = el.dataset.sorder;
    if (k === 'clear') return onNavy('pickShips', []);
    onShipOrder(k);
  });
  const renderSsub = (points = 0) => {
    ssub.hidden = !spending;
    const T = { move: 'แตะทะเลจุดที่จะไป', guard: 'แตะจุดศูนย์กลางน่านน้ำที่จะปกป้อง', land: 'แตะชายฝั่งที่จะยกพลขึ้นบก' };
    if (spending === 'patrol') ssub.innerHTML = `${ico('patrol')}<span>แตะทะเลวางจุด (${points}/8)</span><button data-sgo="start" ${points < 2 ? 'disabled' : ''}>เริ่ม</button><button data-sgo="cancel">ยกเลิก</button>`;
    else if (spending === 'trade') {
      const ps = last?.navy?.partners ?? [];
      ssub.innerHTML = `${ico('merchantship')}<span>ไปขายที่</span>${ps.map((p) => `<button data-city="${p.id}" data-tip="${esc(p.harbor ? 'มีท่าเรือ' : 'ยังไม่มีท่าเรือ: จอดเทียบหาด')}">${esc(p.name)}</button>`).join('') || '<span class="hint">ยังไม่มีเมืองอื่น</span>'}<button data-city="0" data-tip="เลือกเมืองที่ขายได้ราคาดีเอง">อัตโนมัติ</button><button data-sgo="cancel">ยกเลิก</button>`;
    } else if (spending) ssub.innerHTML = `${ico({ move: 'arrow', guard: 'guard', land: 'ashore' }[spending])}<span>${T[spending]}</span><button data-sgo="cancel">ยกเลิก</button>`;
  };
  let pending = null; // 'patrol' (placing points), 'scatter' (choosing a centre) or 'attack' (choosing a town)
  let targets = []; // towns we are at war with, for 'attack'
  let radius = 5;

  // panel actions (the body is redrawn 4 times a second, so act on pointerup over whatever is there now)
  body.addEventListener('pointerup', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || !last || el.disabled) return;
    const [act, a, b] = el.dataset.act.split(':');
    const A = last.army;
    if (act === 'mode') onDraft({ mode: a });
    else if (act === 'target') onDraft({ target: Math.max(0, A.target + Number(a)) });
    else if (act === 'unit') onPickUnit(a, Number(b));
    else if (act === 'all') onPickUnit('all', 0);
    else if (act === 'diplo') onDiplo(a, Number(b));
    else if (act === 'open') onDiplo('open', Number(a));
    else if (act === 'tribute') onDiplo('tribute', Number(a), Number(b));
    else if (act === 'aid') onDiplo('aid', Number(a));
    else if (act === 'tax') onGovern({ c: 'tax', rate: Number(a) });
    else if (act === 'prio') onGovern({ c: 'prio', group: a, level: Number(b) });
    else if (act === 'fest') onGovern({ c: 'fest' });
    else if (['build', 'cancel', 'troops', 'supply', 'ship', 'fleet', 'disband', 'mkfleet'].includes(act)) onNavy(act, a, b);
  });
  orders.addEventListener('click', (e) => {
    const el = e.target.closest('[data-order], [data-r], [data-go], [data-atk]');
    if (!el) return;
    if (el.dataset.atk) return onOrder('attack-start', { cityId: Number(el.dataset.atk) });
    if (el.dataset.r) {
      radius = Number(el.dataset.r);
      renderSub();
      onOrder('scatter-radius', { r: radius });
      return;
    }
    if (el.dataset.go === 'start') return onOrder('patrol-start');
    if (el.dataset.go === 'cancel') return onOrder('cancel');
    const k = el.dataset.order;
    if (k === 'clear') return onClearSelection();
    onOrder(k, { r: radius });
  });
  const renderSub = (points = 0) => {
    sub.hidden = !pending;
    if (pending === 'patrol') {
      sub.innerHTML = `${ico('patrol')}<span>แตะแผนที่วางจุดลาดตระเวน (${points}/8)</span><button data-go="start" ${points < 2 ? 'disabled' : ''}>เริ่ม</button><button data-go="cancel">ยกเลิก</button>`;
    } else if (pending === 'scatter') {
      sub.innerHTML = `${ico('scatter')}<span>รัศมี</span>${[3, 5, 8].map((r) => `<button data-r="${r}" class="${r === radius ? 'on' : ''}">${r}</button>`).join('')}<span>แตะจุดศูนย์กลาง</span><button data-go="cancel">ยกเลิก</button>`;
    } else if (pending === 'attack') {
      sub.innerHTML = `${ico('war')}<span>บุก</span>${targets.map((t) => `<button data-atk="${t.id}" data-tip="${esc(`กำลังรบ เรา ${t.strength.mine} / เขา ${t.strength.theirs}`)}">${esc(t.name)}</button>`).join('') || '<span class="hint">ยังไม่มีศัตรู · ประกาศสงครามได้ที่แท็บการทูต</span>'}<button data-go="cancel">ยกเลิก</button>`;
    }
  };
  const placeOrders = () => {
    orders.classList.toggle('docked', !panel.hidden);
    sorders.classList.toggle('docked', !panel.hidden);
    bbar.classList.toggle('docked', !panel.hidden);
  };

  // build bar: the town's build menu; pick one, then tap the map to place it (the scene draws the footprint)
  let build = null; // { town, menu, auto, orders } from cityStats().build, plus the type being placed
  let building = null;
  const renderBuild = () => {
    bbar.hidden = !build;
    $('.build-btn').classList.toggle('on', !!build);
    if (!build) return;
    const main = bbar.querySelector('.o-main'), bsub = bbar.querySelector('.o-sub');
    main.innerHTML = `<span class="o-n" data-tip="สร้างใน ${esc(build.town)}${build.orders ? ` · รอสร้าง ${build.orders}` : ''}">${ico('build')}<b>${build.orders || ''}</b></span>${build.menu
      .map((m) => `<button data-build="${m.type}" class="${m.type === building ? 'on' : ''} ${m.block ? 'off' : m.afford ? '' : 'poor'}" data-tip="${esc(`${m.name} · ${costText(m.cost)}${m.size > 1 ? ` · ${m.size}×${m.size} ไทล์` : ''}${m.block ? ` · ${m.block}` : m.afford ? '' : ' · วัสดุไม่พอ (ซื้อด้วยทองถ้ามี)'}`)}">${ico(BUILD_ICON[m.type] ?? 'house')}</button>`)
      .join('')}<button data-bauto class="${build.auto ? 'on' : ''}" data-tip="${build.auto ? 'เมืองวางแผนสร้างเองด้วย (กดเพื่อปิด: สร้างเฉพาะที่สั่ง)' : 'ปิดการวางแผนอัตโนมัติอยู่ (กดเพื่อเปิด)'}">${ico('plan')}</button><button data-bclose data-tip="ปิด">${ico('close')}</button>`;
    const m = build.menu.find((o) => o.type === building);
    bsub.hidden = !m;
    if (m) bsub.innerHTML = `${ico(BUILD_ICON[m.type])}<span>${m.road ? `ลากบนแผนที่เพื่อปู${esc(m.name)} · ช่องละ ${esc(costText(m.cost))}` : `แตะแผนที่เพื่อวาง${esc(m.name)} · ${esc(costText(m.cost))}`}</span><button data-bdone>เสร็จ</button>`;
  };
  bbar.addEventListener('click', (e) => {
    const el = e.target.closest('[data-build], [data-bauto], [data-bclose], [data-bdone]');
    if (!el) return;
    if (el.dataset.build) {
      const m = build?.menu.find((o) => o.type === el.dataset.build);
      if (m?.block) return showTip(el);
      return onBuild('pick', el.dataset.build === building ? null : el.dataset.build);
    }
    if (el.dataset.bauto !== undefined) return onBuild('auto', !build.auto);
    if (el.dataset.bdone !== undefined) return onBuild('pick', null);
    onBuild('close');
  });
  $('.king-btn').addEventListener('click', () => onKing?.());
  { // sound on/off: the speaker shows the state
    const btn = $('.sound-btn');
    let on = soundOn;
    const show = () => { btn.innerHTML = ico(on ? 'sound' : 'mute'); btn.classList.toggle('on', on); };
    show();
    btn.addEventListener('click', () => { on = !on; show(); onSound?.(on); });
  }
  $('.build-btn').addEventListener('click', () => onBuild(build ? 'close' : 'open'));
  $('.sel-mode').addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('on');
    e.currentTarget.classList.toggle('on', on);
    onSelectMode(on);
  });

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
    placeOrders();
    onClose();
  });
  $('.open-city').addEventListener('click', onOpenCity);
  const mini = $('.minimap');
  const mapBtn = $('.map-toggle');
  const showMap = (on) => {
    mini.hidden = !on;
    mapBtn.classList.toggle('on', on);
    try { localStorage.setItem('gonna5.minimap', on ? '1' : '0'); } catch { /* private mode */ }
  };
  let mapPref = null;
  try { mapPref = localStorage.getItem('gonna5.minimap'); } catch { /* private mode */ }
  showMap(mapPref !== '0');
  mapBtn.addEventListener('click', () => showMap(mini.hidden));
  const onKey = (e) => {
    if (e.target.closest?.('input, textarea')) return;
    if (e.key === 'm' || e.key === 'M') showMap(mini.hidden);
    else if (e.key === 'b' || e.key === 'B') onBuild(build ? 'close' : 'open');
    else if (e.key === 'Escape' && build) onBuild(building ? 'pick' : 'close', null);
  };
  window.addEventListener('keydown', onKey);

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
      placeOrders();
      render();
    },
    /** Soldiers picked on the map or in the menu: show the order bar (hidden when none). */
    setSelection(n) {
      orders.hidden = n === 0;
      $('[data-sel]').textContent = n;
      placeOrders();
      if (!n) { pending = null; renderSub(); }
    },
    /** The build bar: null hides it; else { town, menu, auto, orders } and the type being placed (or null). */
    setBuild(info, type = null) {
      build = info;
      building = type;
      renderBuild();
      placeOrders();
    },
    /** Ships picked: show the ship order bar (hidden when none). */
    setShipSelection(n) {
      sorders.hidden = n === 0;
      $('[data-ssel]').textContent = n;
      placeOrders();
      if (!n) { spending = null; renderSsub(); }
    },
    setShipPending(mode, points = 0) {
      spending = mode;
      renderSsub(points);
      root.querySelectorAll('[data-sorder]').forEach((b) => b.classList.toggle('on', b.dataset.sorder === mode));
    },
    /** The scene is waiting for map taps: 'patrol' (with points placed so far), 'scatter', or null. */
    setPending(mode, points = 0, foes = []) {
      pending = mode;
      targets = foes;
      renderSub(points);
      root.querySelectorAll('[data-order]').forEach((b) => b.classList.toggle('on', b.dataset.order === mode));
    },
    /** Back in an online room after being away: what the town AI did meanwhile (absence.js comeBack's report). */
    showReport(r) {
      root.querySelector('.report')?.remove();
      const diff = (a, b) => {
        const d = b - a;
        return d ? `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</small>` : '';
      };
      const row = (icon, tip, a, b) => `<div class="cell" data-tip="${esc(tip)}">${ico(icon)}<b>${b}</b>${diff(a, b)}</div>`;
      const towns = r.towns.map((t) => {
        const A = t.before ?? { pop: 0, soldiers: 0, ships: 0, buildings: 0, res: {} }, B = t.now;
        const res = ['food', 'wood', 'stone', 'gold'].map((k) => row(k, RES.find(([x]) => x === k)?.[1] ?? k, A.res[k] ?? 0, B.res[k])).join('');
        const notes = t.notes.length ? `<ul>${t.notes.map((n) => `<li>${ico(EVENT_ICONS[n.type] ?? 'scroll')}<span>วันที่ ${n.day + 1} · ${esc(n.text)}</span></li>`).join('')}</ul>` : '';
        return `<div class="rtown"><div class="rname">${esc(t.name)}${t.new ? ' <em>(หมู่บ้านใหม่)</em>' : ''}${B.level > (A.level ?? B.level) ? ' <em>เลื่อนขั้น!</em>' : ''}</div>
          <div class="grid g4">${row('pop', 'ประชากร', A.pop, B.pop)}${row('soldier', 'ทหาร', A.soldiers, B.soldiers)}${row('anchor', 'เรือ', A.ships, B.ships)}${row('house', 'อาคาร', A.buildings, B.buildings)}${res}</div>
          <div class="rcount">${ico('born')} เกิด ${t.births} · ${ico('died')} ตาย ${t.deaths} · ${ico('build')} สร้างเสร็จ ${t.built}</div>${notes}</div>`;
      }).join('');
      const lost = r.lost.length ? `<div class="rlost">${ico('alert')} เสียเมือง: ${r.lost.map(esc).join(', ')}</div>` : '';
      const el = document.createElement('section');
      el.className = 'report';
      el.innerHTML = `<div class="rbody"><h3>${ico('scroll')} ระหว่างที่คุณไม่อยู่ · ${r.hours >= 24 ? `${Math.floor(r.hours / 24)} วัน ${r.hours % 24} ชม.` : `${r.hours} ชม.`} ในเกม</h3>
        <p class="rsub">ผู้ช่วย AI ดูแลเมืองให้: บริหาร สร้างอาคาร และป้องกันเมือง แต่ไม่เริ่มสงคราม ไม่ส่งทัพบุก</p>
        ${lost}${towns}<button class="rok">รับทราบ</button></div>`;
      el.querySelector('.rok').addEventListener('click', () => el.remove());
      root.appendChild(el);
    },
    /** Online the room runs at 1x for everyone: the speed buttons go. */
    hideSpeed() {
      root.querySelector('.speed').hidden = true;
    },
    /** Player mode: the king button lights up and the god-mode bars step aside. */
    setKing(on) {
      root.classList.toggle('king', on);
      $('.king-btn').classList.toggle('on', on);
    },
    setSelectMode(on) {
      $('.sel-mode').classList.toggle('on', on);
    },
    get radius() {
      return radius;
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
    /** Season and the weather where the camera is (rules/seasons.js seasonStats). */
    setSky(s) {
      const key = `${s.seasonKey}:${s.weather}:${s.day}:${s.cold}`;
      if (key === skyKey) return;
      skyKey = key;
      $('.season-i').className = `ico i-${s.seasonKey} season-i`;
      $('.weather-i').className = `ico i-${WEATHER_ICON[s.weather] ?? 'sun'} weather-i`;
      $('.chip.season').dataset.tip = `${s.season} วันที่ ${s.day}/${s.days} · ปีที่ ${s.year} · ${s.weatherName} · ${SEASON_TIP[s.seasonKey]}${s.cold ? ' · ขาดฟืน ชาวเมืองหนาว' : ''}`;
    },
    setSeed(seed) {
      $('[data-seed]').textContent = typeof seed === 'number' ? `seed ${seed}` : seed;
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
    minimap: mini,
    destroy() {
      window.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
