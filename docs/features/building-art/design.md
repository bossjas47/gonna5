# Building art (pixelfx)

**Status:** implemented · **Updated:** 2026-12-13 · [GDD](../../GDD.md) · [Implementation](implementation.md) · [Testing](testing.md)

อาคารวาดด้วยโค้ดผ่าน pixelfx ด้วยโทนเดียวกับพื้นดิน ([terrain-art](../terrain-art/design.md)): ยุคกลาง สมจริง มืดหม่น
ความอุ่นมาจากหน้าต่างที่มีแสงไฟกับคบเพลิงเท่านั้น จึงเป็นจุดที่ตาจับก่อนเสมอ (pillar 4)

## Rules
1. แต่ละอาคารเป็น **pixel shader บนรูปทรง iso**: แต่ละพิกเซลถูกแปลงกลับไปหาพื้นผิวที่มันอาจอยู่ แล้วไล่เช็กจากหน้าไปหลัง: หลังคาหน้า → หน้าจั่วหรือผนังขวา → ผนังซ้าย → ปล่องควัน → หลังคาหลัง → เงา · พื้นผิวแรกที่โดนจะใส่ texture ตามพิกัดของพื้นผิวนั้นเอง (u ตามแนวผนัง, z ตามความสูง, s ตามความลาดหลังคา)
2. แสงมาจากซ้ายบนเหมือนพื้นดิน: ผนังซ้ายสว่าง ผนังขวามืด · มีเงาโปร่งแสงทอดไปทางขวาล่าง · ขอบนอกเข้มขึ้น 45% เพื่อให้รูปทรงอ่านออกบนพื้นมืด
3. อาคารที่มี:
   - **บ้าน (3 แบบ):** โครงไม้ฉาบดิน หลังคามุงจากจั่ว ประตูไม้มีกรอบ หน้าต่างแสงไฟอุ่นที่หน้าจั่ว ปล่องหินบนสันหลังคา (70% ของบ้าน) · ขนาด ความสูง และความชันหลังคาสุ่มตาม seed ของแบบ
   - **ศาลากลาง:** เปลี่ยนรูปและสูงขึ้นทุกครั้งที่เมืองเลื่อนระดับ (ความสูงถึงยอดธง):
     หมู่บ้าน: หอประชุมไม้มุงจาก มีหอระฆังไม้หลังคาไม้แผ่นเล็ก ๆ (≈29 px) ·
     เมือง: ศาลาหินหลังคาหินชนวน ประตูโค้งรัดเหล็ก หอระฆังหลังคาแหลม (≈45 px) ·
     นคร: หอปราการหินสี่เหลี่ยมมีเชิงเทิน และหอบันไดกลมหลังคากรวย (≈58 px) ·
     เมืองหลวง: ฐานกำแพงมีเชิงเทิน หอปราการสูงใต้หลังคาพีระมิด ป้อมกลม 3 มุม ธงผืนใหญ่ (≈73 px) ·
     อาณาจักร: ฐานกำแพงสูง ป้อม 4 มุม (มุมหน้าเตี้ยไม่บังหน้าปราสาท) หอปราการใหญ่แขวนธงผ้าแดง หอกลมกลางคาดแถบทอง ยอดแหลมปลายทอง (≈101 px)
   - **คลังสินค้า:** โรงนาไม้กระดานบนฐานหิน หลังคาไม้แผ่นสีน้ำตาลแดงหม่น (ต่างจากหลังคาฟางของบ้าน) ประตูบานคู่ใหญ่มีคานเหล็กขวาง ช่องเก็บฟางใต้จั่ว ลังไม้ข้างผนัง · ไม่มีหน้าต่างเรืองแสง มีคบเพลิงหน้าประตูตอนกลางคืน
   - **โบสถ์หิน:** โถงยาวผนังหินก้อน หลังคาหินชนวน หอระฆังสูงด้านหน้ามียอดแหลม หน้าต่างกุหลาบกลมที่หน้าจั่ว หน้าต่างแสงไฟเรียงข้างโถง · คบเพลิงข้างประตู
   - **กำแพงเมือง:** กำแพงหินหนา 1 ไทล์ มีใบเสมาเป็นฟันบนสัน · วาด 2 แนว (ตามแกน x และแกน y ของไทล์) ต่อกันเป็นแนวยาว
   - **ประตูเมือง:** ชิ้นกำแพงที่สูงกว่า มีซุ้มโค้งมืดให้เดินลอด และคบเพลิงสองข้างทางเข้าตอนกลางคืน
   - **หอคอย:** หอหินสี่เหลี่ยมที่มุมกำแพง สูงกว่ากำแพง มีใบเสมาและช่องธนูที่มีแสงไฟ
   - **ฐานกำแพงที่ยังไม่เสร็จ:** แนวหินเรียงเตี้ย ๆ กับกองหิน (ใช้กับกำแพง ประตู และหอคอยที่กำลังสร้าง)
   - **ตลาด:** ผ้าใบลายแดงสลับเหลืองหม่นบนเสาไม้ เคาน์เตอร์ไม้มีสินค้า และถังไม้
   - **ไร่:** แปลงดินเป็นร่องพร้อมข้าวสาลีสีหม่น และรั้วไม้เตี้ยด้านหน้า · วางราบกับพื้น
   - **คอกสัตว์ (2×2 ถึง 4×4 ไทล์):** พื้นโคลนโรยฟาง รั้วเสาไม้ราวกระดานสองชั้น ประตูไม้กลางรั้วหน้าซ้าย รางน้ำที่รั้วหลังขวา · วาดสองชั้นที่จุดกึ่งกลางเดียวกัน: พื้น+รั้วหลังวางราบกับพื้น · รั้วหน้าตัดเป็นแถบละไทล์ขอบ แต่ละแถบใช้ depth ของไทล์นั้น สัตว์ในคอกจึงอยู่หลังรั้ว คนนอกคอกอยู่หน้ารั้ว · คอกที่ยังสร้างไม่เสร็จมีแต่เสา · ขยายคอกแล้ววาดใหม่ตามขนาด ([animals](../animals/design.md))
   - **โรงหลอมแร่:** อาคารหินเตี้ยหลังคาหินชนวน ปล่องสี่เหลี่ยมสูง ปากเตาเรืองแสง และกองแร่
   - **โรงตีเหล็ก:** เพิงเปิดโล่งหลังคาไม้มุงบนเสา เตาหินเรืองแสงด้านหลัง และทั่งด้านหน้า
   - **ค่ายทหาร (2×2 ถึง 4×4 ไทล์):** ไทล์ละสไปรต์: มุมหน้าเป็นลานฝึก ไทล์อื่นเป็นเต็นท์ลาย 2 แบบ · ระหว่างสร้างใช้งานก่อสร้าง 3 ขั้นทีละไทล์
   - **ท่าเรือ:** โรงเก็บเรือไม้หลังคาไม้มุง ประตูน้ำที่หน้าจั่วมีตาข่ายแขวน หน้าต่างเรืองแสง ถังไม้ และขดเชือก
   - **อู่ต่อเรือ:** ปั้นจั่นไม้มีตะขอ ทางลาดไม้ โครงกงเรือบนหมอนรอง และกองซุง
   - **สะพานท่าเรือ:** พื้นไม้บนเสาบนไทล์น้ำข้างท่าเรือและอู่ (ท่าจอด) มีหลักผูกเรือ วางราบ เรือจอดทับได้
   - **งานก่อสร้าง 3 ขั้น:** ฐานหิน + กองซุง → โครงไม้ → โครงไม้ + ผนังครึ่งหนึ่ง + จันทัน · เปลี่ยนขั้นตามความคืบหน้า (0–33%, 33–66%, 66–100%)
4. บ้านแต่ละหลังเลือกแบบตามตำแหน่งไทล์ จึงไม่เปลี่ยนแบบเมื่อโหลดใหม่
5. **พืชในไร่และนาข้าว:** 5 ขั้น (`CROP_STAGES`): ดินเพิ่งไถ (นาข้าว: น้ำขังเปล่า) → ต้นอ่อน → เขียว → สูง → สุกสีทอง · ต้นสูง 0 1 2 4 5 px (นา 0 1 2 3 4) ·
   วนรอบละ `CROP.days` = 1.5 วันในเกม ขั้น 1–4 เริ่มที่ 12% 30% 55% 75% ของรอบ แต่ละแปลงเหลื่อมกันตามตำแหน่งไทล์ ·
   ขั้นสูงและสุกเอนตามลมเป็นระลอกข้ามเมือง · สุกแล้วเกี่ยว (กลับเป็นดินไถ) มีฝุ่นฟางสีทองพุ่งขึ้น ·
   เป็นภาพอย่างเดียว อาหารที่ได้ยังมาจากการเดินเก็บของชาวนา ([village-sim](../village-sim/design.md)) จึงไม่กระทบโลกออนไลน์

## Numbers
| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| cottage footprint k | 6.5–7.5 | px ต่อครึ่งหน่วย | ใหญ่หรือเล็กไปเมื่อเทียบกับชาวบ้าน |
| cottage wall / roof | 8–9 / 7–8 | px | — |
| hall k / wall / roof / tower (level 1) | 8.5 / 11 / 9 / +10 | px | — |
| hall tiers top (to the flag) | 29 / 45 / 58 / 73 / 101 | px | levels 0–4 |
| art tier by town level | 0 (levels 0–1) / 1 (level 2) / 2 (levels 3–4) | tier | บ้าน ตลาด คลังสินค้า โบสถ์ เปลี่ยนแบบพร้อมกันทั้งเมือง ดูออกไหมว่าเมืองโตขึ้น |
| camp wall height: palisade / stone (+ merlons) | 11 / 8 (+2.5) | px | บังทหารในป้อมมากไปไหม |
| wall k / height / gate height | 8 / 13 / 17 | px | กำแพงบังชาวบ้านที่เดินอยู่ข้างหลังมากไปไหม |
| pen k / post height | 8 / 5 | px | รั้วบังสัตว์ในคอกมากไปไหม |
| outline darken | 0.55 | × | — |
| shadow alpha | ~41% | — | — |

## Open questions
- ควันจากปล่อง: pixelfx ยังไม่มีเอฟเฟกต์ควันปล่องขนาดเล็ก → เขียนเอฟเฟกต์ใหม่ด้วยลูป render → ดู → แก้ ของสกิล pixelfx
- ธงศาลากลางยังไม่เปลี่ยนตามสีประจำเมือง

## History
- 2026-12-13: barracks by town tier: tents (village, town); a palisade of sharpened stakes with timber barrack huts (city); a crenellated stone wall with an arched gate, two-storey stone barracks and a drill yard with a pell and an archery butt (capital, kingdom). Barracks line the back and side walls, the parade ground inside the gate stays open. Fences come from the pen painter (`FENCE` styles pen, palisade, stone); pens and camps are drawn up to 6×6.
- 2026-12-13: houses, market, storehouse and church get finer designs as the town grows (tiers.js, by town level, no cost): tier 1 timber-framed houses with a jettied upper floor and clay tiles, a timber market hall, a barn with a hoist; tier 2 three-storey houses with slate and dormers, a stone arcade market with a cupola, a buttressed warehouse, a church with pinnacles and a rose window. A dust poof marks each rebuild.
- 2026-12-13: rice paddy (flooded basins, bunds, rice rows), drawn flat like a farm; preview on a river with `RIVER=1 npm run buildings:render`.
- 2026-12-13: harbor (boathouse), shipyard (crane, slipway, hull frame) and a pier on the dock tile; ships are in `src/art/ships.js` ([navy](../navy/design.md)).
- 2026-12-13: smelter, smithy, two striped barracks tents and a barracks yard (one sprite per barracks tile; the front corner is the yard).
- 2026-12-13: farm and paddy crops grow in 5 stages, sway in the wind and throw golden chaff at harvest.
- 2026-12-13: animal pens in every size from 2×2 to 4×4, with the near fence split per edge tile for depth.
- 2026-12-13: church, wall (two directions), gate, corner tower and wall site added.
- 2026-12-13: storehouse added; 4 look rounds (lighter boards, taller walls under the eave, smaller crates, a shingled roof because a thatched one read as a house).
- 2026-12-13: the hall gets one design per town level, each taller (castle.js).
- 2026-12-13: designed and implemented; 2 look rounds (warmer hall stone vs cold slate, door frames, chimney through the ridge, torches).
