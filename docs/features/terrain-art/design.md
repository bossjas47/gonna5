# Terrain art (pixelfx)

**Status:** implemented · **Updated:** 2026-12-13 · [GDD](../../GDD.md) · [Implementation](implementation.md) · [Testing](testing.md)

พื้นดินวาดด้วยโค้ดผ่าน pixelfx core (`Painter.shade`, `fbm`, `noise2`, `rand`, `composite`) ไม่ใช้ tileset วาดมือ (pillar 4)
โทนเป็น **ยุคกลางที่สมจริงและมืดหม่น**: ฟ้าครึ้ม สีหม่นอิ่มตัวต่ำ เงาโทนเย็น มีความอุ่นแค่ในโคลน ใบไม้แห้ง และไม้

## Rules
1. พื้นดินเป็น **pixel shader** ไม่ใช่ไทล์ที่วาดทีละใบ: แต่ละพิกเซลของโลกคำนวณสีจากข้อมูลแผนที่และ noise จึงไม่มีตะเข็บตาราง
   - noise สุ่มใน "ground space" (พิกัดไทล์ ×16) ทำให้ลายถูกบีบตามมุม iso เหมือนพื้นจริงที่ทอดไกลออกไป
   - dither แบบ Bayer 4×4 ใช้พิกัดจอ จึงได้ ramp เป็นขั้นพิกเซลคม
2. ขอบระหว่าง biome และชายฝั่ง "โย้" ด้วย noise สองสเกล (ก้อนใหญ่ + รอยแหว่งเล็ก) ไม่เดินตามรูปข้าวหลามตัด · ไทล์ที่เดินได้ยังคงเป็นข้อมูลเดิม เปลี่ยนแค่ภาพ
3. ลักษณะของแต่ละ biome:
   - **หญ้า:** หญ้าหม่นเป็นกอ (พิกเซลสว่างมีเงาใต้) · หย่อมหญ้าแห้งสีเหลืองซีด · หย่อมโคลน · ดอกไม้ป่าซีด ๆ ประปราย
   - **พื้นป่า:** มอสมืด · ใบไม้ร่วงจับกลุ่มเป็นหย่อม · รากไม้เป็นเส้นมืด
   - **ชายฝั่ง (silt):** โคลนหินเทาเย็น มีกรวด · ไทล์ที่ติดน้ำจะเปียกเข้ม
   - **หินชนวน:** รอยแตก และไลเคนเขียวหม่น
   - **น้ำ:** เข้มขึ้นตามระยะห่างจากฝั่ง (4 ขั้น) · ฟองคลื่นริมฝั่ง · ระลอกยาวแนวนอน · มีประกายแสงห่าง ๆ
4. **หน้าผาดิน** สูง 3px ตรงที่บกพบน้ำ · หน้าซ้ายสว่างกว่าหน้าขวา (แสงจากซ้ายบน) · มีชั้นดิน
5. **บรรยากาศ:** เงาเมฆช้า ๆ คูณทับทั้งแผนที่ (ความสว่าง 0.86–1.08) แล้วผสมหมอกเย็น `#1a1e24` 10%
6. **ของประดับ** วาดด้วย pixelfx เช่นกัน มีเงาโปร่งแสงจริง (ไม่ใช่ลายตาหมากรุก) · เยื้องตำแหน่งและกลับซ้ายขวาแบบสุ่มตาม seed ของไทล์ เพื่อไม่ให้ดูเป็นตาราง
   - ต้นไม้ 6 แบบ: สน 3 · โอ๊ก 2 · ต้นไม้ตาย 1 · ไทล์ป่ามี 1–2 ต้น
   - หิน 2 แบบ มีมอสและรอยแตก
   - หินสายแร่ (อย่างละ 2 แบบ): **เหล็ก** ลายสนิมแดงเฉียงพร้อมคราบสนิม · **เงิน** ลายเทาอมฟ้าสว่างมีประกายขาวด้านที่โดนแสง · **ทอง** เส้นทองบาง ๆ กับก้อนทอง 2 ก้อนที่มีจุดประกาย · ลายวิ่งเฉียงตาม noise ที่ยืดออก
   - พุ่มไม้ผลสีแดงหม่น
   - ต้นกล้า 2 ขั้น: หน่ออ่อนมีไม้ค้ำ และต้นสนเล็กสูงครึ่งเข่า · สีเขียวสดกว่าป่าเก่าเล็กน้อยให้เห็นแนวที่ปลูกใหม่ · ดินที่เพิ่งพรวนที่โคน
7. **Bake:** chunk ละ 16×16 ไทล์ ลง `CanvasTexture` · เมื่อตัดไม้หรือขุดหินจนหมด จะ bake ใหม่เฉพาะพิกเซลรอบไทล์นั้น (±1 ไทล์)
8. ทุกอย่างกำหนดผลได้จาก seed ของแผนที่ (ไม่ใช้ `Math.random`)
9. **พรีวิว:** `npm run terrain:render -- <seed>` และ `npm run props:render` เขียน PNG ลง `records/terrain/` สำหรับลูป render → ดู → แก้

## Numbers
| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| ground space scale | 16 | px ต่อไทล์ | — |
| biome wobble | 0.7 (ใหญ่) + 0.25 (เล็ก) | tiles | ขอบ biome กลืนกันเกินไปไหม |
| cliff height | 3 | px | — |
| fog mix | 0.1 | ratio | มืดเกินอ่านออกตอนซูมไกล |
| cloud shade | 0.86–1.08 | multiplier | — |
| full bake (48×48) | ~0.9 | s ในเบราว์เซอร์ (headless Chromium) | ต้องทำให้เร็วขึ้นก่อนใช้แผนที่ 128×128 |

## Edge cases
- ไทล์ป่าหรือหินที่หมดแล้ว → กลายเป็นหญ้า bake ใหม่เฉพาะจุด และลบต้นไม้หรือหิน
- ซูมได้ 1x–5x เป็นจำนวนเต็มเท่านั้น จึงคมทุกระดับ

## Open questions
- น้ำยังนิ่ง → ทำ 4–8 เฟรมด้วย `loopNoise` เฉพาะ chunk ที่เห็น
- ฤดูกาล: สลับ ramp แล้ว bake ใหม่ (วัดเวลาก่อน)
- อาคารและชาวบ้านยังเป็นภาพชั่วคราว (ปรับสีให้หม่นเข้ากันแล้ว)
- [ASSUMPTION] ไม่มีไฟส่องสว่างกลางคืนใน MVP · คบเพลิงจาก pixelfx `fire/torch` น่าจะทำให้เมืองดูอบอุ่นท่ามกลางความมืด

## History
- 2026-12-13: desert with wind dunes, cactus (two arm shapes, 2 look rounds: arms merged into the trunk until spaced out) and dry scrub; big maps bake chunks as the camera reaches explored land (strips within 6 ms a frame, at most 110 chunks kept); noise copied into `src/terrain/fastnoise.js` (same values, 2× faster); one chunk went from 309 to ~95 ms.
- 2026-12-13: ore vein boulders (iron, silver, gold; 3 look rounds: the silver glints first read as snow, veins were too speckled until the noise was stretched along a slant).
- 2026-12-13: saplings (two growth stages).
- 2026-12-13: designed.
- 2026-12-13: implemented as a per-pixel shader instead of per-biome tile painters (D-007); dark medieval palette; 3 look rounds for ground, 2 for props.
