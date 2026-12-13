# Village sim — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
sim ทั้งหมดเป็น JS ล้วนใน `src/rules/` ไม่มี import ของ Phaser · scene อ่าน state แล้ววาด · BFS แทน A* เพราะกริด 48×48 เล็ก และ BFS ทำให้ "หาเป้าหมายที่ใกล้ที่สุด" กับ "หาทาง" จบในขั้นตอนเดียว

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/city.js` | world state, ชาวบ้าน, การวางแผนก่อสร้าง, เศรษฐกิจรายวัน, `cityStats()` สำหรับ UI |
| `src/rules/mapgen.js` | แผนที่จาก seed (pixelfx `fbm`), ไม้/หิน/พุ่มไม้ |
| `src/rules/rng.js`, `names.js` | RNG ที่กำหนดผลได้, ชื่อเมืองและชื่อคน |
| `src/scenes/PlayScene.js` | วาดแผนที่ อาคาร ชาวบ้าน อาณาเขต · เอฟเฟกต์ pixelfx ตามเหตุการณ์ |

## Data and config
- **Config constants:** `TICK`, `DAY`, `WALK_SPEED`, `CARRY`, `SEARCH_RADIUS`, `BIRTH_TIME`, `storageCap`, `LEVELS`, `BUILDINGS` ใน `city.js`
- **Persistence:** none

## Deviations from design
- ยังไม่มี flow field หรือ cache ของเส้นทาง (BFS ทุกครั้งที่ว่าง) → ต้องวัดเมื่อประชากรเกิน 100

## History
- 2026-12-13: implemented first slice.
