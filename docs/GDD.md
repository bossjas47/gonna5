# ชื่อชั่วคราว: Realmforge — Game Design Document

**Version:** 0.42 · **Updated:** 2026-12-14 · [Features](#feature-index) · [Decisions](#decisions) · [Change log](#change-log)

## Summary
ผู้เล่นเป็น "เทพผู้ปกครอง" ที่มองโลกยุคกลางจากมุม isometric: ปั้นแผ่นดิน เรียกฝนหรือภัยพิบัติ และเลือกอาณาจักรหนึ่งให้ดูแล
ชาวบ้านใช้ชีวิตเอง (หาของ สร้างบ้าน ขยายเมือง) ส่วนผู้เล่นบริหารเมืองผ่านคำสั่งระดับสูง เช่น โซนก่อสร้าง ลำดับความสำคัญ ภาษี
ฝั่ง RPG อยู่ที่ "ฮีโร่" ซึ่งเกิดขึ้นจากชาวบ้านเอง มีเลเวล ค่าสถานะ นิสัย และอุปกรณ์ ออกไปปราบสัตว์ประหลาด ปกป้องเมือง หรือนำทัพ
ความสนุกมาจากการดูโลกมีชีวิตแล้วเข้าไปแทรกแซง เป็น sandbox ไม่มีฉากจบบังคับ มีแค่เป้าหมายแบบเลือกเองได้

| | |
|---|---|
| Genre and camera | god-sim sandbox + บริหารเมือง + RPG ของยูนิต · isometric 2.5D มุมคงที่ ซูมได้ |
| Audience | [ASSUMPTION] ผู้เล่นทั่วไปถึงกลาง ชอบ sandbox / colony sim |
| Platforms and input | เว็บบนเดสก์ท็อป (เมาส์ + คีย์บอร์ด) · มือถือแนวตั้งและแนวนอน (แตะ ลาก บีบสองนิ้ว) |
| Session | 20–60 นาทีต่อเซสชัน · โลกเซฟแล้วเล่นต่อได้ |
| Engine | Phaser 4 + Vite (มีอยู่แล้ว) · ศิลป์พื้นดินและเอฟเฟกต์จาก pixelfx |
| Scope | [ASSUMPTION] โปรเจกต์เล็กทำคนเดียว · ส่ง demo บน itch.io ที่ M4 |
| References | WorldBox (มุมเทพ ชาวบ้านมีชีวิตเอง ปั้นโลกด้วยพู่กัน) · RimWorld (ฮีโร่มีนิสัยและเรื่องราว) · Townscaper (ความสุขจากการเห็นเมืองโต) — ใช้แค่แนวคิด ไม่ลอกตัวละคร ภาพ หรือชื่อ |

## Pillars
1. **โลกมีชีวิตแม้ไม่ได้แตะ.** ชาวบ้าน สัตว์ และอาณาจักรต้องทำงานเองได้ ผู้เล่นแค่ชี้ทิศทาง ระบบที่ต้องคลิกสั่งยูนิตทีละตัวจึงตัดทิ้ง
2. **ทุกการแทรกแซงเห็นผลบนแผนที่ทันที.** ยกภูเขา เทน้ำ หรือฟ้าผ่า ต้องเปลี่ยนพื้นดินและพฤติกรรมชาวบ้านให้เห็นภายในไม่กี่วินาที พร้อมเอฟเฟกต์ pixelfx
3. **ฮีโร่คือเรื่องเล่า ไม่ใช่สเปรดชีต.** ตัวเลข RPG มีไว้ให้เกิดเรื่องราว (ฮีโร่ที่รอดจากมังกรได้นิสัย "กล้าหาญ") จึงตัดระบบอุปกรณ์ที่ซับซ้อนเกินจะอ่านเข้าใจในทูลทิปเดียว
4. **พิกเซลที่สร้างด้วยโค้ด.** พื้นดิน น้ำ และเอฟเฟกต์วาดเป็นโปรแกรมด้วย pixelfx จึงสุ่มได้ เปลี่ยนสีได้ และเปลี่ยนสดเมื่อพื้นดินถูกแก้ ไม่ใช้ tileset ที่วาดตายตัว

## Core loop
```
ดูโลก → แทรกแซง (ปั้นดิน / พลังเทพ / สั่งเมือง) → ชาวบ้านตอบสนอง → เมืองโต ฮีโร่เก่งขึ้น
→ ภัยใหม่ (สัตว์ประหลาด อาณาจักรคู่แข่ง ภัยธรรมชาติ) → แทรกแซงอีก
```
- **Seconds:** ใช้พู่กันปั้นดิน ([god-powers](features/god-powers/design.md)) · ดูชาวบ้านทำงาน ([village-sim](features/village-sim/design.md))
- **Minutes:** บ้านใหม่เสร็จ ประชากรเพิ่ม ฮีโร่เลเวลอัป สัตว์ประหลาดบุก เปลี่ยนฤดู
- **Session and between sessions:** เมืองเลื่อนขั้น (หมู่บ้าน → เมือง → นคร → เมืองหลวง → อาณาจักร) · เซฟโลกไว้ หรือสุ่มโลกใหม่จาก seed

## Feature index

| Feature | Status | Scope | Summary | Docs |
|---|---|---|---|---|
| World generation | implemented | MVP | โลกทวีป 2000×2000 ไทล์ (ปรับได้ด้วย `?size`): ทะเลรอบทวีป ภูเขาเป็นแนว ทะเลทราย 10% แม่น้ำหลายสายไหลลงทะเล (เรือแล่นได้) · แผนที่เล็กกว่า 256 ยังเป็นเกาะแบบเดิม | [design](features/world-gen/design.md) |
| Fog of war | implemented | MVP | หมอก 3 ระดับต่อเมือง: ยังไม่สำรวจดำ · เคยสำรวจมืดและจำอาคาร · มองเห็นจากเมือง ทหาร เรือ และชาวบ้าน | [design](features/fog-of-war/design.md) |
| Terrain art (pixelfx) | implemented | MVP | พื้นดินแบบ pixel shader ด้วย pixelfx โทนยุคกลางมืดหม่น · ต้นไม้ หิน และพุ่มไม้วาดด้วยโค้ด · bake เป็น chunk | [design](features/terrain-art/design.md) |
| God powers | designed | MVP | พู่กันยก/ลด/ทาพื้น เรียกฝน ฟ้าผ่า ไฟ และวางชาวบ้าน | [design](features/god-powers/design.md) |
| Building art (pixelfx) | implemented | MVP | อาคารยุคกลางวาดด้วย pixelfx: กระท่อมมุงจาก 3 แบบ ศาลากลางหินพร้อมหอระฆัง ตลาด ไร่ คลังสินค้า โบสถ์หิน กำแพง ประตู หอคอย งานก่อสร้าง 3 ขั้น | [design](features/building-art/design.md) |
| Villager art (pixelfx) | implemented | MVP | ชาวบ้านวาดด้วย pixelfx: ชุดและเครื่องมือตามงาน ผู้นำผ้าคลุมแดง เดิน 4 เฟรม ทำงาน 2 เฟรม แบกของ | [design](features/villager-art/design.md) |
| Day and night | implemented | MVP | รอบวัน 120 วิ: เช้าสว่าง เย็นอุ่น คืนมืดมีไฟหน้าต่างและคบเพลิง · ชาวบ้านทำงาน เดินเล่น นอน · ป่าเดินทะลุได้ ต้นไม้โปร่งให้มองทะลุ | [design](features/day-night/design.md) |
| Village sim | in progress | MVP | ชาวบ้านอัตโนมัติ เก็บไม้ หิน และอาหาร สร้างบ้าน ไร่ ตลาด โบสถ์ และกำแพงเมือง ค้าขายกับกองคาราวาน เพิ่มประชากร และเลื่อนขั้นเมือง 5 ขั้น (หมู่บ้าน เมือง นคร เมืองหลวง อาณาจักร) | [design](features/village-sim/design.md) |
| Animals and pens | implemented | MVP | วัว ม้า แกะ แพะ หมู หมี เดินกินหญ้าและออกลูกเอง · เมืองสร้างคอกขยายได้ ชาวบ้านต้อนสัตว์เข้าคอกหรือล่าเป็นอาหาร · ขี่ม้าไปทำงานไกล · หมีทำร้ายคน ชาวบ้านรวมตัวล่า | [design](features/animals/design.md) |
| Industry and army | implemented | MVP | สายแร่เหล็ก เงิน ทอง (ทองหายาก) · โรงหลอมแร่และโรงตีเหล็ก (เครื่องมือ อาวุธเหล็ก เงินแท่ง) · ค่าบำรุงรายวันเป็นทองทุกอาคาร · ค่ายทหารขยายตามกำลังพล · เกณฑ์หรือรับอาสา · หมู่ 10 กองร้อย 50 กองพัน 200 · สั่งประจำค่าย ลาดตระเวน กระจายกำลัง ล่าสัตว์ เฝ้ากำแพง | [design](features/military/design.md) |
| Navy | implemented | MVP | ท่าเรือ อู่ต่อเรือ · เรือเล็ก เรือประมง เรือสินค้า เรือรบ · ชาวบ้านเป็นลูกเรือ · หาปลา ค้าขายกับเมืองผู้เล่นอื่น (มีท่าจอดท่า ไม่มีจอดเทียบหาด) · เรือรบขนทหารยกพลขึ้นบกทุกชายฝั่ง เสบียงตามจำนวนคน · กองเรือ สั่งเองหรือให้ AI คุม ปกป้องน่านน้ำ · ปืนใหญ่ยิงเฉพาะผู้เล่นที่ทำสงครามกัน | [design](features/navy/design.md) |
| City panel | implemented | MVP | แผงรายละเอียดเมือง 9 แท็บ (ภาพรวม ทรัพยากร สัตว์ กองทัพ กองทัพเรือ บริหาร การทูต ผู้นำ บันทึก) + แถบคำสั่งทหารและเรือ + ข้อความเหตุการณ์ + ปุ่มความเร็ว | [design](features/city-panel/design.md) |
| Camera and map view | implemented | MVP | ลากเพื่อเลื่อน ซูม 0.5x–5x (ล้อเมาส์ทีละขั้น บีบสองนิ้วบนมือถือ) · มือถือแนวนอนเล่นได้ | [city-panel](features/city-panel/design.md) |
| Minimap | implemented | MVP | แผนที่ย่อมุมขวาบน หมอก 3 ระดับ เมือง ทหาร เรือ กรอบกล้อง · แตะหรือลากเพื่อย้ายกล้อง · ซูม 5 ระดับ | [design](features/minimap/design.md) |
| Town management | implemented | MVP | แท็บบริหาร: ภาษี 0–30% (ทองกับความสุข) · ลำดับงาน 5 กลุ่ม หยุด/ต่ำ/ปกติ/สูง · งานเฉลิมฉลองซื้อความสุขด้วยทอง · ผู้เล่นสั่งสร้างอาคารเองจากเมนูสร้าง (ตัววางแผนอัตโนมัติทำงานคู่กัน ปิดได้) | [design](features/town-management/design.md) |
| Heroes (RPG) | idea | MVP | ชาวบ้านบางคนกลายเป็นฮีโร่ มีเลเวล ค่าสถานะ นิสัย และอุปกรณ์ 3 ช่อง | — |
| Monsters and combat | idea | MVP | สัตว์ประหลาดเกิดในป่าและภูเขา ต่อสู้แบบ real-time อัตโนมัติ | — |
| Seasons and weather | implemented | MVP | 4 ฤดู ฤดูละ 6 วัน: ไร่ให้ผลตามฤดู (หนาวเหลือ 25%) บ้านเผาฟืนในฤดูหนาว · อากาศรายเมือง ฝน พายุฟ้าคะนอง หิมะ พายุหิมะ มีผลต่อไฟ ภัยแล้ง น้ำท่วม และการเดิน · พื้นดิน ต้นไม้ และหลังคาเปลี่ยนตามฤดู | [design](features/seasons/design.md) |
| Sound and swimming | implemented | MVP | เสียงสังเคราะห์ (ไม่มีไฟล์): ค้อนและเลื่อยตามภาพช่าง ชาวบ้านคุยกันเป็นภาษาสมมติ เรือ (น้ำกระทบ ไม้ลั่น ใบเรือ ระฆังท่าเรือ ปืนใหญ่) · เสียงตามตำแหน่งบนจอ ปุ่มเปิด/ปิด · คนข้ามแม่น้ำว่ายท่ากบพร้อมวงน้ำ pixelfx | [design](features/sound/design.md) |
| Kingdom AI and diplomacy | implemented | MVP | เมืองของผู้เล่นอื่นบริหารตัวเอง (ทหาร เรือ ซื้อวัสดุด้วยทอง) · ความสัมพันธ์ขึ้นลงตามพรมแดน นิสัยผู้นำ การค้า และของขวัญ · ประกาศสงคราม ทัพบุกปล้น ขอสงบศึก ค่าปฏิกรรม · แท็บการทูตและคำสั่งบุกเมืองให้ผู้เล่น | [design](features/kingdom-ai/design.md) |
| Colonies and revolt | implemented | MVP | นครที่มีประชากร 80 แตกหมู่บ้านลูกของผู้เล่นเดียวกัน · ส่งบรรณาการทองและอาหารทุก 3 วัน (ตั้งอัตราได้) · ความภักดีตามความสุข อัตราบรรณาการ และทหารประจำ · ต่ำกว่า 20 ชาวบ้านลุกฮือสู้ทหาร ปราบได้หรือแยกตัวเป็นผู้เล่นใหม่ | [design](features/colonies/design.md) |
| Multiplayer rooms | in progress | MVP | ล็อกอินชื่อและรหัส เข้าห้องด้วยรหัสห้อง (คนแรกตั้ง) สูงสุด 7 คน คนละเมืองในโลกเดียวกัน ไม่มีเมือง AI · lockstep ผ่าน Cloudflare Worker · คนที่ออก AI ดูแลเมืองให้ (ไม่เริ่มสงคราม) กลับมาเห็นรายงานสิ่งที่เปลี่ยน | [design](features/multiplayer/design.md) |
| Kings (player mode) | in progress | MVP | ราชาของเมืองเป็นตัวละครหลัก 7 เผ่า (Ice Fire Dragon Shadow Necro Demon Human) บังคับแบบ ARPG ฟันดาบ เลเวล ฟื้นที่ศาลากลาง · ยังไม่มีไอเท็ม | [design](features/kings/design.md) |
| Hunter system | implemented | MVP | ระบบฮันเตอร์ของราชา: แรงค์ E–S ค่าสถานะ 5 อย่างลงแต้มเอง สกิล 5 อันใช้มานา เควสรายวันพร้อมโซนลงโทษ · ประตูมิติใกล้เมืองนำไปดันเจียนแผนที่แยก มอนสเตอร์ 7 ชนิด บอส 3 ตัว · ทิ้งไว้นานประตูแตก มอนบุกเมือง | [design](features/hunter-system/design.md) |
| Races | in progress | MVP | 7 เผ่าเป็นอารยธรรม (น้ำแข็ง ไฟ ยักษ์ เงา เนโคร มังกร ปีศาจ): ราชามีคุณสมบัติและสกิลเผ่า 4 อัน · เมืองมีโบนัสและจุดอ่อน อาคารพิเศษ ทหารพิเศษ · ชาวบ้านและอาคารหน้าตาตามเผ่า | [design](features/races/design.md) |
| Roads | implemented | MVP | ทางดินเกิดเองตรงที่ชาวบ้านเดินบ่อย · ถนนหินลากปูจากเมนูสร้าง ไทล์ละหิน 1 · เดินบนถนนเร็วขึ้น | [design](features/roads/design.md) |
| Hard times | implemented | MVP | โจรป่าบุกกลางคืน (เตือนตอนเช้า ปล้นคลัง จุดไฟ) · ไฟไหม้ลามระหว่างอาคารไม้ ชาวบ้านช่วยดับ · โรคระบาดแพร่ตามบ้านใกล้กัน (โบสถ์ช่วย) · ภัยแล้ง · น้ำท่วมเมืองริมแม่น้ำ | [design](features/events/design.md) |
| Save and load | idea | later | เซฟ seed + diff ของพื้นดิน + สถานะ sim ลง IndexedDB | — |

## Milestones
*ลำดับใหม่ตาม D-005: ทำระบบพัฒนาเมืองก่อน*
1. **M1, เมืองที่โตเอง:** village-sim + city-panel + camera (แผนที่ 48×48 ภาพชั่วคราว) · done when: ปล่อยไว้ 10 นาทีที่ 1x แล้วเป็น "เมือง" ได้ทุก seed ที่เทสต์ และดูข้อมูลทุกอย่างได้จากแผงเมือง
2. **M2, เจ้าเมือง:** town management (ภาษี ลำดับงาน ใช้ทอง อาคารใหม่) · done when: การตัดสินใจของผู้เล่นเปลี่ยนความเร็วการเติบโตได้อย่างเห็นชัดในแผงเมือง
3. **M3, โลกที่มองได้:** world-gen 128×128 + terrain-art (pixelfx) · done when: สุ่มโลกได้ใน < 2 วินาที ภาพสวยทั้ง 7 biome และเลื่อนดูได้ที่ 60 fps
4. **M4, ฮีโร่ + มือของเทพ (demo):** heroes + monsters + god-powers · done when: เมืองรอดจากการบุก 3 ระลอกด้วยฮีโร่ที่เลเวลขึ้นเอง · ส่ง itch.io
5. **M5, โลกเต็มรูปแบบ:** rival kingdoms, seasons, save/load

## Direction
- **Art:** ยุคกลางที่สมจริงและมืดหม่น ฟ้าครึ้ม สีอิ่มตัวต่ำ เงาโทนเย็น (ดู [terrain-art](features/terrain-art/design.md)) · pixel art ซูมเป็นจำนวนเต็มแบบ nearest · ไทล์ 32×16 · หนึ่งชั้นความสูง = 8px (เปลี่ยนจาก 16px ในโปรเจกต์ตั้งต้น เพราะโลกใหญ่ต้องเตี้ยลง) · แสงจากซ้ายบน · พาเลตหลักอยู่ใน `src/terrain/palette.js`
- **Game feel:** พลังเทพทุกอย่างมีเอฟเฟกต์ pixelfx + สั่นกล้องเบา ๆ · ชาวบ้านมีเลขเด้งหรือไอคอนเล็ก ๆ บอกว่ากำลังทำอะไร
- **Readability:** ซูมไกลสุดยังต้องแยกออกว่าไทล์ไหนเป็นน้ำ ป่า หรือเมือง (สีต่างกันชัด ไม่ใช่แค่ลาย)

## Decisions

| ID | Date | Decision | Alternatives considered | Why | Affects |
|---|---|---|---|---|---|
| D-001 | 2026-12-13 | ใช้ Phaser 4 + Vite | three.js, PixiJS | sprite iso ที่เป็น pixel art + scene/loader พร้อมใช้ · ใช้กับ pixelfx ได้ตรง ๆ | ทั้งเกม |
| D-002 | 2026-12-13 | ศิลป์พื้นดินสร้างด้วยโค้ดผ่าน pixelfx core แล้ว bake เป็น texture | tileset วาดมือ, shader | สุ่มได้ เปลี่ยนสดตามการปั้นดิน และสไตล์เดียวกับเอฟเฟกต์ | terrain-art |
| D-003 | 2026-12-13 | วาดพื้นดินเป็น chunk 16×16 ไทล์ ลง RenderTexture (ไม่ใช่ sprite ละไทล์) | sprite ต่อไทล์, Tilemap ของ Phaser | 16k ไทล์เป็น sprite จะหนักเกินไป · ไทล์ที่มีความสูงหลายระดับทำใน Tilemap iso ได้ยาก | terrain-art, world-gen |
| D-004 | 2026-12-13 | sim อยู่ใน `src/rules/` แบบ tick คงที่ 10 Hz ไม่มี import ของ Phaser | ใส่ตรรกะใน scene | เทสต์ด้วย node ได้ · ย้ายไป Web Worker ภายหลังได้ | village-sim, god-powers |
| D-005 | 2026-12-13 | ทำระบบพัฒนาเมืองเป็นอย่างแรก (M1) ใช้แผนที่ 48×48 กับภาพชั่วคราวไปก่อน | เริ่มจาก world-gen/terrain | ผู้ใช้ขอโฟกัสระบบเมือง · ตัว sim คือความเสี่ยงหลักด้านความสนุก | milestones, village-sim |
| D-006 | 2026-12-13 | UI (แผงเมือง แถบบน ข้อความเหตุการณ์) เป็น HTML ซ้อนบน canvas | ข้อความใน Phaser | ตัวอักษรไทยคมทุกขนาด และจัดเลย์เอาต์ตามจอมือถือได้ | city-panel |
| D-007 | 2026-12-13 | พื้นดินเป็น pixel shader ต่อพิกเซลด้วย pixelfx core ไม่ใช่ไทล์วาดทีละใบ · ใช้โทนยุคกลางมืดหม่น | painter ต่อ biome ต่อไทล์ (แผนเดิม) | ไม่มีตะเข็บ ขอบ biome กับชายฝั่งเป็นธรรมชาติ แก้ทีละพิกเซลได้ · ผู้ใช้ขอความสมจริงและมืดหม่น | terrain-art |
| D-009 | 2026-12-13 | เมืองของผู้เล่นคนอื่นเป็นเมืองที่ sim เล่นเองในโลกเดียวกัน (`createWorld({ cities })`, `city.player`) จนกว่าจะมี multiplayer · ทะเลนอกขอบแผนที่กว้าง 2 ไทล์ให้เรือแล่นอ้อมเกาะได้ | รอ multiplayer ก่อนทำการค้าทางทะเล · ให้เรือแล่นแค่ในผืนน้ำที่ต่อกันบนแผนที่ | ทดสอบการค้าและการยกพลได้ตั้งแต่ตอนนี้ · แผนที่ seed เดียวมีทะเลหลายผืนที่ขาดกันเพราะแผ่นดินแตะขอบ | navy, village-sim |
| D-010 | 2026-12-13 | โลก 2000×2000 ไทล์เป็นค่าเริ่มต้น: พื้นดิน bake เป็น chunk ตามกล้องเฉพาะที่สำรวจแล้ว (เก็บไม่เกิน 110 chunk) · หมอกแยกต่อเมือง · 7 เมือง เมืองอื่น sim เล่นเอง · ค้นทางด้วย A* บน typed array | แผนที่ 128×128 ตามแผนเดิม · bake ทั้งแผนที่ตอนเริ่ม | ผู้ใช้ขอแผนที่ 2000×2000 พร้อมหมอก · bake ทั้งแผนที่ใช้เวลาหลายนาทีและหน่วยความจำหลาย GB | world-gen, fog-of-war, terrain-art |
| D-011 | 2026-12-13 | เมือง sim มีผู้ว่าการและการทูตของตัวเอง (`kingdom.js`) ผู้เล่นตอบผ่านแท็บการทูต · สงครามเป็นคู่ต่อคู่ระหว่างผู้เล่น ใช้ `world.wars` ร่วมกับปืนใหญ่ · ทหารสู้กันเฉพาะผู้เล่นที่รบกัน | รอ multiplayer · AI ที่วางแผนทั้งอาณาจักรแบบ utility | ผู้ใช้ขอ AI ที่ฉลาดขึ้นทั้ง 4 ข้อ · กฎสั้น ๆ ที่เทสต์ได้ให้พฤติกรรมที่อ่านออก | kingdom-ai, military, navy, village-sim |
| D-012 | 2026-12-13 | ผู้เล่นสั่งสร้างเองคู่กับตัววางแผน (ของที่สั่งได้สร้างก่อน ปิดตัววางแผนได้ต่อเมือง) · หมู่บ้านลูกเป็นเมืองของผู้เล่นเดียวกันที่ sim บริหารเอง ผู้เล่นสร้างในนั้นและตั้งบรรณาการได้ · กบฏลุกฮือในหมู่บ้านแล้วสู้กันจริง | สั่งเองอย่างเดียว · หมู่บ้านลูกเป็น AI ทั้งหมด · กบฏแยกตัวทันที | ผู้ใช้เลือกทั้งสามข้อ | village-sim, colonies, military, city-panel |
| D-013 | 2026-12-13 | ออนไลน์แบบ lockstep: เซิร์ฟเวอร์ Cloudflare (Worker + Durable Objects) จัดคำสั่งเป็นเทิร์น 100 ms ทุกเครื่องรัน sim เอง · ห้องออนไลน์ไม่มีเมือง AI · rules ใช้คณิตที่ปัดเศษแน่นอน | เซิร์ฟเวอร์รัน sim แล้วส่ง state, P2P | sim มีหน่วยหลายพันและโลก 4 ล้านไทล์ ส่ง state ไม่ไหว · คำสั่งเล็กมาก · ต้องแลกกับการเข้าทีหลังที่ต้องย้อนเล่น | multiplayer, kings, ทุกไฟล์ใน rules |
| D-014 | 2026-12-13 | ผู้เล่นมีราชาเป็นตัวละครหลัก บังคับแบบ ARPG สลับกับโหมดเทพได้ · เผ่าต่างกันแค่ตัวราชา | เผ่ามีผลทั้งเมือง, คลิกสั่งเดิน | ทางไป PvP/MMORPG โดยไม่ต้องทำชาวบ้าน 7 ชุด | kings |
| D-015 | 2026-12-13 | คนที่ออกจากห้อง AI ของ kingdom.js ดูแลเมืองให้ แค่บริหารและป้องกัน (ไม่ประกาศสงคราม ไม่บุก ไม่ให้ของขวัญ) · ทุกคนออก โลกหยุด · เซิร์ฟเวอร์ส่ง `away`/`back` เป็นคำสั่งในเทิร์น | โลกเดินต่อบนเซิร์ฟเวอร์, เมืองหยุดนิ่ง, AI เต็มรูปแบบ | ผู้ใช้เลือก · lockstep ต้องให้ทุกเครื่องสลับที่ tick เดียวกัน · เซิร์ฟเวอร์ไม่รัน sim | multiplayer, kingdom-ai |
| D-016 | 2026-12-13 | (แทนที่โดย D-017) เอาสกิล/พลังวิเศษของราชาออก ราชาเหลือเดิน ฟันดาบ เลเวล เผ่าต่างกันที่ค่าสถานะและหน้าตา | สกิลเผ่าละ 2 อัน (D-014 เดิม) | ผู้ใช้ขอ | kings |
| D-017 | 2026-12-14 | ราชามีสกิลอีกครั้ง แต่ได้จากระบบฮันเตอร์ตามเลเวล (เหมือนกันทุกเผ่า ใช้มานา) แทน D-016 · ดันเจียนเป็นแผนที่แยกหลังประตูมิติ วาดในโลกเดียวกันนอกขอบแผนที่ | ไม่มีสกิล (D-016), สกิลตามเผ่า, ดันเจียนบนแผนที่โลก | ผู้ใช้เลือก · สกิลเดียวกันทุกเผ่าบาลานซ์ง่าย · แผนที่แยกไม่ชนเมืองและหมอก | kings, hunter-system |
| D-018 | 2026-12-14 | เผ่ามีผลทั้งอารยธรรม (แทนส่วน "เผ่าต่างกันแค่ตัวราชา" ของ D-014) · ยักษ์แทนมนุษย์ · สกิลช่อง 2–5 เป็นของเผ่า พุ่งหลบเป็นของกลาง | เผ่าแค่ราชา, ราชา + โบนัสเมือง, สกิลเผ่าเพิ่มเป็นช่อง 6–7 | ผู้ใช้เลือก · แต่ละเมืองเล่นต่างกันจริง | races, kings, hunter-system, village-sim, military, villager-art, building-art |
| D-008 | 2026-12-13 | กลางวันกลางคืนใช้ ColorMatrix filter บนกล้องหลัก + กล้องแสงอีกตัวที่วาดเฉพาะแสง | วาดภาพมืดซ้อนแบบ multiply · lighting ของ Phaser (normal map) | filter ทำให้เช้าสว่างกว่าภาพเดิมได้ (multiply ทำได้แค่มืดลง) · แสงไม่ถูกทำให้มืดตาม · ไม่ต้องมี normal map | day-night |

## Open questions
- **Assumptions to confirm:** แนวทางหลัก (เทพ + เมืองเดียว + ฮีโร่ autonomous) · ผู้เล่นทั่วไปถึงกลาง · ทำคนเดียว · ส่ง demo ที่ M4 · ความสูงชั้นละ 8px · ขนาดโลก 2000×2000 (D-010) โหลด ~5 วินาที
- **Risks:**
  - *Tech:* ชาวบ้าน 300–500 ตัวพร้อม pathfinding บนเว็บ → ทำ benchmark ใน M3 (เป้า: 500 agents ที่ 60 fps) · ใช้ flow field หรือ cache path
  - *Art:* ไทล์ที่สร้างด้วยโค้ดอาจดูเป็น noise → ใช้ลูปของ pixelfx (render → ดู → แก้) อย่างน้อย 3 รอบต่อ biome
  - *Design:* "ดูเฉย ๆ" อาจไม่สนุกพอ → playtest M3 ว่าผู้เล่นอยากแทรกแซงเองไหม

## Change log
**0.1 (2026-12-13):** first draft.
**0.42 (2026-12-14):** [races](features/races/design.md): R1 ราชา 7 เผ่าทำแล้ว: สกิลเผ่า 28 อัน คุณสมบัติ ธาตุแพ้ทาง ±15% สถานะ ลากปุ่มเพื่อเล็ง · เนโครเริ่มด้วยโครงกระดูกคู่กาย
**0.41 (2026-12-14):** [races](features/races/design.md): ออกแบบ 7 เผ่าแบบอารยธรรม (D-018)
**0.40 (2026-12-14):** [hunter-system](features/hunter-system/design.md): ระบบฮันเตอร์ แรงค์ ค่าสถานะ สกิล เควสรายวัน ประตูมิติ ดันเจียน มอนสเตอร์และบอส (D-017) · [kings](features/kings/design.md): เลเวลสูงสุด 100 สกิลกลับมา
**0.39 (2026-12-13):** [town-management](features/town-management/design.md): แท็บบริหาร (ภาษี ลำดับงาน งานเฉลิมฉลอง) · [village-sim](features/village-sim/design.md): เมืองจำว่างานไหนไม่มีในระยะ (sim เร็วขึ้น ~2.6 เท่าบนแผนที่ใหญ่) · แปลงไร่ใหม่เริ่มที่แถวที่ต่อได้ยาว · แก้ไฟคบเพลิงไม่ขยับ และบัฟเฟอร์แสงกลางคืนที่สร้างใหม่ทุกเฟรม
**0.38 (2026-12-13):** [military](features/military/design.md), [animals](features/animals/design.md): ค่ายทหารและคอกไม่ทับกำแพงเมืองอีก (วางนอกกำแพงวงนอกสุด 18–24 ไทล์)
**0.37 (2026-12-13):** [military](features/military/design.md): ค่ายทหารและ[คอกสัตว์](features/animals/design.md)ขยายได้ใหญ่ขึ้นตามขั้นเมือง (ถึง 6×6) · ค่ายกลายเป็นป้อมรั้วไม้แล้วป้อมหิน ([building-art](features/building-art/design.md))
**0.36 (2026-12-13):** [village-sim](features/village-sim/design.md): ผังเมืองเป็นระเบียบ บ้านเรียงเป็นตารางมีถนน ไร่นาต่อกันเป็นแปลงตามแถว
**0.35 (2026-12-13):** [building-art](features/building-art/design.md): บ้าน ตลาด คลังสินค้า โบสถ์ ดูดีขึ้นตามระดับเมือง (3 ขั้น)
**0.34 (2026-12-13):** [sound](features/sound/design.md): เสียงก่อสร้าง พูดคุย เรือ และท่าว่ายน้ำ
**0.33 (2026-12-13):** [seasons](features/seasons/design.md): ฤดูกาล 4 ฤดูและสภาพอากาศรายเมือง พื้นดินและต้นไม้เปลี่ยนตามฤดู ฝน หิมะ สายฟ้า

**0.32 (2026-12-13):** [events](features/events/design.md): เหตุร้าย 5 แบบ: โจรป่าบุกกลางคืน ไฟไหม้ลาม โรคระบาด ภัยแล้ง น้ำท่วม · ชิปเตือนในแท็บภาพรวม

**0.31 (2026-12-13):** [building-art](features/building-art/design.md): ไร่และนาข้าวเติบโต 5 ขั้น เอนตามลม เกี่ยวแล้วมีฝุ่นฟาง · [city-panel](features/city-panel/design.md): แผงทุกแท็บเลื่อนได้ (แท็บสัตว์จมบนมือถือ)

**0.30 (2026-12-13):** [city-panel](features/city-panel/design.md): บีบสองนิ้วซูมได้บนมือถือที่ส่ง touch event ก่อน pointer event

**0.29 (2026-12-13):** [multiplayer](features/multiplayer/design.md): เชื่อมต่อใหม่เองเมื่อสายหลุด และเปิดหน้าใหม่กลับเข้าห้องเดิมโดยไม่ต้องใส่รหัส (rule 13)

**0.28 (2026-12-13):** [city-panel](features/city-panel/design.md): มือถือลากนิ้วเดียวเลื่อนจอได้อีกครั้ง (เดิมกลายเป็นซูม)

**0.27 (2026-12-13):** [multiplayer](features/multiplayer/design.md): เวลาในห้องหลายคนเดิน 1x ตลอด ปุ่มความเร็วมีแค่โหมดคนเดียว

**0.26 (2026-12-13):** [village-sim](features/village-sim/design.md): เพิ่มขั้นเมืองหลวงและอาณาจักร (รัศมี 13, 16) ต้องมีที่ว่างให้ขยาย · ค่ายทหาร เรือสินค้า ทหาร sim และหมู่บ้านลูกเพิ่มตามขั้น

**0.25 (2026-12-13):** [kings](features/kings/design.md): เอาสกิลของราชาออก (D-016) · [village-sim](features/village-sim/design.md): ตอนวางอาคารเห็นภาพอาคารบนพื้นที่สีเขียว

**0.24 (2026-12-13):** [multiplayer](features/multiplayer/design.md): คนที่ออก AI ดูแลเมือง กลับมาเห็นรายงาน (D-015) · [roads](features/roads/design.md): ทางดินเกิดเองและถนนหินที่ผู้เล่นปู

**0.23 (2026-12-13):** [multiplayer](features/multiplayer/design.md): หน้าล็อกอินและห้อง ห้องออนไลน์ 7 คนแบบ lockstep บน Cloudflare (D-013) · [kings](features/kings/design.md): ราชา 7 เผ่า โหมดผู้เล่นแบบ ARPG (D-014)
**0.22 (2026-12-13):** [colonies](features/colonies/design.md): หมู่บ้านลูก บรรณาการ ความภักดี กบฏ (D-012) · [village-sim](features/village-sim/design.md): เมนูสร้างของผู้เล่น · [city-panel](features/city-panel/design.md): แถบสร้าง ซูม 0.5 บีบสองนิ้ว มือถือแนวนอน · [military](features/military/design.md): กบฏ การไล่ตามไม่สั่น
**0.21 (2026-12-13):** [kingdom-ai](features/kingdom-ai/design.md): ผู้ว่าการเมือง sim ความสัมพันธ์ สงคราม ทัพบุกปล้น สงบศึก แท็บการทูต (D-011) · [village-sim](features/village-sim/design.md): ลุยข้ามแม่น้ำ ตรวจว่าเดินถึงก่อนวาง ยกเลิกงานที่ค้าง ชานเมือง ซื้อวัสดุด้วยทอง · [military](features/military/design.md): ต่อสู้และบุกเมือง · [navy](features/navy/design.md): ระยะเดินเรือค้าขาย ([city-panel](features/city-panel/design.md))
**0.20 (2026-12-13):** [minimap](features/minimap/design.md): แผนที่ย่อมุมขวาบน หมอก 3 ระดับ เมือง ทหาร เรือ กรอบกล้อง แตะหรือลากเพื่อย้ายกล้อง ซูม 5 ระดับ
**0.19 (2026-12-13):** [world-gen](features/world-gen/design.md): โลกทวีป 2000×2000 แม่น้ำ ทะเลทราย 10% โอเอซิส 7 เมือง (D-010) · [fog-of-war](features/fog-of-war/design.md): หมอก 3 ระดับ · [village-sim](features/village-sim/design.md): นาข้าวริมแม่น้ำ ([navy](features/navy/design.md), [terrain-art](features/terrain-art/design.md), [building-art](features/building-art/design.md))
**0.18 (2026-12-13):** [navy](features/navy/design.md): ท่าเรือ อู่ต่อเรือ เรือ 4 แบบ ลูกเรือจากชาวบ้าน หาปลา ค้าขายทางทะเลกับเมืองผู้เล่นอื่น ยกพลขึ้นบก เสบียง กองเรือ ปืนใหญ่ · โลกมีหลายเมืองได้ (D-009) ([military](features/military/design.md), [village-sim](features/village-sim/design.md), [city-panel](features/city-panel/design.md), [building-art](features/building-art/design.md))
**0.17 (2026-12-13):** [military](features/military/design.md): สายแร่เหล็ก เงิน ทอง บนภูเขา งานขุดแร่ หลอมทองและเงิน เงินใช้ขาย ทำพิธี และชุบหอก · [village-sim](features/village-sim/design.md): ลดรายได้คาราวาน ([world-gen](features/world-gen/design.md), [terrain-art](features/terrain-art/design.md), [city-panel](features/city-panel/design.md))
**0.16 (2026-12-13):** [military](features/military/design.md): โรงหลอมแร่ โรงตีเหล็ก เครื่องมือและอาวุธ (แร่มากับหินชั่วคราว) · ค่าบำรุงทองรายวัน · ค่ายทหาร กองทัพ และคำสั่งหน่วย ([village-sim](features/village-sim/design.md), [city-panel](features/city-panel/design.md), [villager-art](features/villager-art/design.md), [building-art](features/building-art/design.md))
**0.15 (2026-12-13):** [animals](features/animals/design.md): ม้าเดินกลับคอกเองหลังคนลง · ขนแกะได้ทอง 1/ตัว และต้องมีตลาด · [village-sim](features/village-sim/design.md): กำแพงเว้นช่องแทนที่จะขังคนไว้นอกวง
**0.14 (2026-12-13):** [animals](features/animals/design.md): สัตว์ 6 ชนิด คอกขยายได้ งานต้อนสัตว์และล่าสัตว์ การผสมพันธุ์ ขี่ม้า หมีบุก ([villager-art](features/villager-art/design.md), [building-art](features/building-art/design.md), [city-panel](features/city-panel/design.md))
**0.13 (2026-12-13):** ป่างอกใหม่เองและมีงานปลูกป่านอกกำแพง ([village-sim](features/village-sim/design.md), [villager-art](features/villager-art/design.md), [terrain-art](features/terrain-art/design.md))
**0.12 (2026-12-13):** กำแพงเมือง (หอคอยมุม ประตู 4 บาน เดินผ่านได้แค่ประตู สร้างวงใหม่เมื่อเป็นนคร) · โบสถ์หิน · กองคาราวานพ่อค้ามาซื้อวัสดุส่วนเกินแลกทอง ([village-sim](features/village-sim/design.md), [building-art](features/building-art/design.md), [villager-art](features/villager-art/design.md))
**0.11 (2026-12-13):** คลังสินค้า: เมืองสร้างเองเมื่อคลังใกล้เต็ม ([village-sim](features/village-sim/design.md), [building-art](features/building-art/design.md))
**0.10 (2026-12-13):** คนแก่ (อายุ 45 วันขึ้นไป) ผมหงอกและเดินช้าลง ×0.7 ([village-sim](features/village-sim/design.md), [villager-art](features/villager-art/design.md))
**0.9 (2026-12-13):** [village-sim](features/village-sim/design.md): ชาวบ้านแก่ตายที่อายุ 55–75 วัน
**0.8 (2026-12-13):** [village-sim](features/village-sim/design.md): นิสัยมีผลต่อการเลือกงาน · เด็กเล่นรอบศาลากลาง 3 วันก่อนโตมาทำงาน · [villager-art](features/villager-art/design.md) มีสไปรต์เด็ก
**0.7 (2026-12-13):** [city-panel](features/city-panel/design.md) เป็นแผงเตี้ยติดขอบล่าง ไอคอนพิกเซลจาก pixelfx แทน emoji ทั้งหมด
**0.6 (2026-12-13):** [day-night](features/day-night/design.md) implemented (D-008) · [village-sim](features/village-sim/design.md): วันยาว 120 วิ มีกิจวัตร ป่าเดินทะลุได้
**0.5 (2026-12-13):** [villager-art](features/villager-art/design.md) implemented · [village-sim](features/village-sim/design.md): อาคารเป็นสิ่งกีดขวาง ชาวบ้านเดินผ่านหรือยืนในอาคารไม่ได้
**0.4 (2026-12-13):** [building-art](features/building-art/design.md) implemented.
**0.3 (2026-12-13):** [terrain-art](features/terrain-art/design.md) implemented in a dark medieval style (D-007).
**0.2 (2026-12-13):** refocused on city development (D-005, D-006); village-sim in progress, [city-panel](features/city-panel/design.md) implemented.
