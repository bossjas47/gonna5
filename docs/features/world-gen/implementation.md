# World generation — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`generateMap()` ส่งต่อไปที่ `generateWorld()` เมื่อด้านแผนที่ ≥ `WORLD.big` · สนามใหญ่ (ทวีป ความชื้น ความแห้ง เทือกเขา) คำนวณบนตารางหยาบ (`coarseField`, ทุก 2–8 ไทล์) แล้วอ่านกลับแบบ bilinear จึงใช้เวลา ≈ 2 วินาทีที่ 4 ล้านไทล์
percentile ใช้ตัวอย่างทุก 7 ไทล์ (`samplePct`) · แม่น้ำทำใน `carveRivers()` บนตาราง 8×8 (Dijkstra ด้วย binary heap) แล้ววาดลงไทล์
การค้นหาบนแผนที่ใหญ่ไม่จองอาเรย์ขนาดแผนที่ต่อครั้ง: `src/rules/path.js` มี scratch ที่ประทับ generation (`scratch(n)`) และ A* บน typed array (`astar`) ใช้ทั้งทางเดิน (`landPath`) และทางเรือ (`seaPath` มี cache เส้นทาง)
ป่างอกเองเฉพาะรอบเมือง (`FOREST.wild` ไทล์นอกเขต) · เช็กกำแพงปิดช่องค้นในกรอบรอบวงกำแพงเท่านั้น

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/mapgen.js` | `WORLD` (ตัวเลข) · `T.DESERT` · `vnoise`/`vfbm` · `generateWorld` · `carveRivers` · แผนที่เล็กใช้ `generateMap` แบบเดิม |
| `src/rules/path.js` | `scratch`, `astar` (heap บน typed array, ประทับ generation) |
| `src/rules/city.js` | `findWorldSite`, `siteScore`, `WORLD_TOWNS` · `bfs` ใช้ scratch · `landPath` · `reachFromHall` แบบกรอบ · `spreadTiles` · `riverDist` |
| `src/rules/naval.js` | `seaPath` ใช้ `astar` + `world.seaRoutes` cache · แม่น้ำนับเป็นทะเลจาก flood fill เดิม |
| `src/rules/military.js` | เดินทัพไกลกว่า `ARMY.far` ใช้ `landPath` |
| `src/rules/animals.js` | ฝูงสัตว์เกิดรอบทุกเมือง (`ANIMAL.wildRange`) บนแผนที่ทวีป |
| `tools/world-render.mjs` | ภาพรวมแผนที่จากบน 1 พิกเซลต่อ 2×2 ไทล์ (+ ที่ตั้งเมือง): `node tools/world-render.mjs <seed> [size] [cities]` |

## Notes
- ทะเลทรายและเทือกเขาตั้งจาก percentile ทุก seed จึงได้สัดส่วนใกล้กัน
- `prepare()` ของ terrain shader เริ่มค้นจากไทล์ชายฝั่งเท่านั้น และเก็บธง `same` (ไทล์ที่เพื่อนบ้านเหมือนกันหมด) ไว้ข้ามการ wobble ขอบ ดู [terrain-art](../terrain-art/design.md)
