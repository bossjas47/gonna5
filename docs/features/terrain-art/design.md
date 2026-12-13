# Terrain art (pixelfx)

**Status:** designed · **Updated:** 2026-12-13 · [GDD](../../GDD.md)

พื้นดินทุกไทล์วาดด้วยโค้ดผ่าน pixelfx core (`Painter`, `fbm`/`tileFbm`, ramp สี `PAL`, dither แบบ Bayer) แทนการใช้ tileset วาดมือ
ข้อดีคือสุ่มลายได้ไม่ซ้ำ เปลี่ยนสีตามฤดูได้ และวาดใหม่สดเมื่อผู้เล่นปั้นดิน (pillar 4)
pixelfx ยังไม่มีไทล์พื้นดิน เราจึงเขียน "terrain painters" ของเราเองตามแบบที่ `docs/AUTHORING.md` ของ pixelfx กำหนด

## Rules
1. ไทล์มีสองส่วน: หน้าบนเป็นข้าวหลามตัด 32×16 และ**หน้าข้าง** (ซ้ายและขวา) สูง 8px ต่อระดับความต่างกับไทล์หน้า · หน้าข้างใช้ ramp เดียวกันแต่มืดกว่า 1–2 ขั้น (แสงจากซ้ายบน: หน้าซ้ายสว่างกว่าหน้าขวา)
2. แต่ละ biome เป็น painter หนึ่งไฟล์ใน `src/terrain/biomes/<name>.js` ที่ export `meta` (ชื่อ ramp จำนวน variant) และ `draw(p, o)` ใช้พิกัดท้องถิ่นแบบ pixelfx และใช้แค่ `rand/hash` ที่ seed ด้วย `(seed, tx, ty)` ห้ามใช้ `Math.random`
3. ลายต้องต่อกันข้ามไทล์: สุ่ม noise ด้วย**พิกัดโลก** (`fbm(worldX/8, worldY/8)`) ไม่ใช้พิกัดในไทล์ จึงไม่เห็นตะเข็บเป็นตาราง
4. ขอบ biome: ไทล์ที่ติด biome อื่นได้ขอบ dither 2–3px (เช่น ทรายแทรกเข้าไปในหญ้า) โดยดูเพื่อนบ้านทั้ง 4 ทิศ
5. ของประดับ (ต้นไม้ หิน ดอกไม้ หิมะบนยอดเขา) วาดด้วย painter เหมือนกัน แต่เป็น sprite แยก จัดลำดับด้วย `isoDepth` เพื่อให้บังยูนิตได้
6. **Bake:** วาดไทล์ลง pixelfx frame ทีละ chunk 16×16 แล้ว composite ลง `CanvasTexture` แล้วแสดงเป็น image หนึ่งรูปต่อ chunk · เมื่อพื้นดินเปลี่ยน ให้ bake ใหม่เฉพาะ chunk ที่โดน (และ chunk ข้างเคียงถ้าอยู่ตรงขอบ)
7. **น้ำเคลื่อนไหว:** ไทล์น้ำวาดเป็นลูป 8 เฟรมด้วย `tileFbm` และ `loopNoise` (วนได้ไม่มีรอยต่อ) · bake เป็น texture 8 เฟรมแล้วสลับเฟรมแบบ global ไม่ต้อง bake chunk ใหม่
8. **พรีวิว:** `npm run terrain:render -- <biome>` เขียน contact sheet PNG ของทุก variant และของแผนที่ตัวอย่าง 16×16 เพื่อใช้ลูป render → ดู → แก้ ของ pixelfx (อย่างน้อย 3 รอบต่อ biome)

## Numbers
| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| tile top | 32×16 | px | — |
| step height | 8 | px ต่อระดับ | หน้าผาอ่านออกไหมตอนซูมไกล |
| colors per biome | 4–6 | ramp steps | ถ้าดูเป็น noise ให้ลดสี |
| chunk size | 16×16 | tiles | เวลา bake ใหม่ตอนปั้นดิน |
| chunk re-bake budget | < 4 | ms | ต้องไม่กระตุกตอนลากพู่กัน |
| water frames | 8 @ 6 fps | frames | น้ำดูไหลแต่ไม่ลายตา |

## Biome palettes (เริ่มต้น)
| Biome | Ramp | ลักษณะ |
|---|---|---|
| deep / shallow water | `PAL.water` (ลึกใช้ครึ่งมืด) | ลูป · ระยิบเล็ก ๆ ตรงตื้น |
| sand | `PAL.dust` | dither เม็ดทราย |
| grass | `PAL.leaf` | กอหญ้า 1–2px · ดอกไม้สุ่ม |
| forest | `PAL.leaf` มืดลง 1 ขั้น + ต้นไม้เป็น sprite | ทรงพุ่มกลมมีขอบมืด |
| hill | `PAL.earth` | ร่องดิน |
| mountain | `PAL.stone` | รอยแตกแนวทแยง |
| snow | `PAL.ice` | ขาวอมฟ้า เงาฟ้า |

## Edge cases
- ซูม 1x–4x ต้องคมทุกระดับ (ซูมเป็นจำนวนเต็มเท่านั้น)
- ทาพื้นซ้ำเร็ว ๆ → รวบรวม chunk ที่สกปรกแล้ว bake ไม่เกิน 2 chunk ต่อเฟรม

## Open questions
- [ASSUMPTION] สูง 8px ต่อระดับ (โปรเจกต์ตั้งต้นใช้ 16px) → ต้องแก้ `BLOCK_H` ใน `src/rules/iso.js`
- ฤดูกาลใช้วิธีสลับ ramp แล้ว bake ใหม่ทั้งแผนที่ (128 chunk) → วัดเวลาก่อนตัดสินใจ

## History
- 2026-12-13: designed.
