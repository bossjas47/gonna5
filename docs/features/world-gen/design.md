# World generation

**Status:** designed · **Updated:** 2026-12-13 · [GDD](../../GDD.md)

สุ่มโลกใหม่จาก seed ได้ในไม่กี่วินาที เป็นทวีปที่มีทะเล ชายหาด ทุ่งหญ้า ป่า เขา และหิมะ ให้ผู้เล่นมีเวทีไว้เล่นทันที
seed เดิมต้องได้โลกเดิมทุกครั้ง เพื่อแชร์ seed และเล่นบั๊กซ้ำได้ (pillar 1 และ 2)

## Rules
1. RNG มีเพียงตัวเดียวคือ `rng(seed)` ของ pixelfx core (hash แบบกำหนดผลได้) · แต่ละระบบได้ seed ลูกของตัวเอง: height = `seed*31+1`, moisture = `seed*31+2`, scatter = `seed*31+3`
2. ความสูง: `fbm` 5 octave หารด้วยผลรวมแอมพลิจูด แล้วคูณ island mask (ขอบแผนที่ต้องเป็นทะเลเสมอ) แล้วยกกำลัง `redistribution` ให้มีที่ราบมากกว่าภูเขา
3. ความชื้น: `fbm` 3 octave ใช้ seed แยกและ offset แยก (ไม่ให้แถบ biome เรียงตรงกับความสูง)
4. Biome ได้จากตาราง (ความสูง, ความชื้น): deep water · shallow water · sand · grass · forest · hill · mountain · snow
5. ระดับความสูง `z` ∈ {0,1,2,3}: น้ำและทรายเป็น 0, grass/forest เป็น 0–1 ตาม noise, hill เป็น 2, mountain/snow เป็น 3 · ไทล์ที่อยู่ติดกันห้ามต่างกันเกิน 1 ระดับ (ทำ pass ปรับให้เรียบ) เพื่อให้เดินได้และหน้าผาไม่สูงเกินไป
6. ผลลัพธ์เป็นข้อมูลล้วน: `{ w, h, seed, biome: Uint8Array, z: Uint8Array }` ไม่มี Phaser
7. ตรวจสอบ: มีพื้นดินที่เดินถึงกันได้ (flood fill) ≥ 35% ของแผนที่ ถ้าไม่ถึงให้ใช้ seed ลูกถัดไป (ลองได้สูงสุด 5 ครั้ง)
8. **สายแร่:** ไทล์ภูเขาบางส่วนเป็นสายแร่เหล็ก เงิน หรือทอง (กติกาและสัดส่วนอยู่ที่ [military](../military/design.md) rule 1) · ใช้ noise แยกต่อชนิด seed `seed*31+10+k` · โค้ดตอนนี้อยู่ใน `src/rules/mapgen.js` ของแผนที่ 48×48

## Numbers
| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| map size | 128×128 | tiles | ใหญ่พอให้มี 3–4 อาณาจักรไหม · บน iso ใช้ 4096×2048 px |
| height frequency | 1/40 | per tile | ทวีปเป็นก้อนเดียวหรือแตกเป็นเกาะเล็ก ๆ |
| redistribution | 1.6 | exponent | สัดส่วนที่ราบต่อภูเขา |
| sea level | 0.38 | height 0–1 | สัดส่วนน้ำ ≈ 40% |
| min land ratio | 0.35 | fraction | โลกที่เล็กจนไม่มีที่สร้างเมือง |
| gen time budget | < 2 | s | วัดบนแล็ปท็อประดับกลาง |

## Edge cases
- seed เป็น 0 หรือติดลบ → แปลงเป็น uint32 ก่อนใช้
- ผู้เล่นปั้นดินจนน้ำหายหมด → ไม่ใช่หน้าที่ของ world-gen (god-powers เป็นคนจัดการ)

## Open questions
- [ASSUMPTION] ขนาด 128×128 · ทีหลังอาจมี 64 (เล็ก) และ 256 (ใหญ่)
- [ASSUMPTION] มีแม่น้ำไหม (ต้องมี pass ไล่จากภูเขาลงทะเล) → เลื่อนไปหลัง M2

## Check
- seed sweep 200 seed: ผลซ้ำได้ทุกครั้ง · distinct maps ≈ 200 · ล้มเหลว 0 · พิมพ์สัดส่วนของแต่ละ biome (min/median/max)

## History
- 2026-12-13: ore veins (iron, silver, gold) through the mountains, already in the 48×48 mapgen.
- 2026-12-13: designed.
