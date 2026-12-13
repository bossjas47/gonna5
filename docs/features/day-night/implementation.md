# Day and night — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`clock(world)` ใน sim ให้ชั่วโมง · `DayNight` ใน scene ใส่ ColorMatrix filter ให้กล้องหลัก และสร้างกล้องแสง (`cameras.add`) ที่ซูมและเลื่อนตามกล้องหลักทุกเฟรม · ฟัง `addedtoscene` เพื่อซ่อนทุก object ใหม่จากกล้องแสง ยกเว้นที่ส่งผ่าน `light(go)` ซึ่งกลับกัน (กล้องหลักไม่เห็น) · แหล่งแสง (`source()`) ไม่มีกล้องไหนเห็นโดยตรง: ทุกเฟรมตอนกลางคืน `drawLights()` เรียงแสงกับ sprite อาคารตามความลึก แล้ว `draw` แสง / `erase` ด้วยอาคาร ลง RenderTexture อย่างน้อยเท่ามุมกล้อง (ปัดขึ้นทีละ 32 px สร้างใหม่เฉพาะเมื่อเล็กไปหรือใหญ่เกินมาก: texture ปัดความกว้างเอง ถ้าเทียบขนาดตรงตัวจะสร้างใหม่ทุกเฟรม) ซึ่งกล้องแสงแสดงแบบ ADD · `FxLayer` composite เฉพาะกรอบรอบเอฟเฟกต์ที่ยังเล่นอยู่ และข้าม one-shot ที่เกิดนอกจอ · หน้าต่างได้จาก `glowOf()` ใน buildings.js ที่แยกพิกเซลสี glow ออกเป็นชั้น emit และจุดแสง

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/city.js` | `DAY`, `HOURS`, `clock()`, `stroll()`, `goToBed()`, `homeOf()`, phases `stroll` `toBed` `sleep` |
| `src/art/lights.js` | `torchPost()`, `flameSheet()`, `halo()`, `skyAt(hour)`, `skyMatrix()` |
| `src/art/torches.js` | `torchSpots(type, x, y)`: ตำแหน่งเสาคบเพลิง |
| `src/art/buildings.js` | `glowOf()`: `emit` และ `lights` ของแต่ละอาคาร |
| `src/scenes/DayNight.js` | กล้องแสง, filter, `addEmit`, `addHalo`, `addTorch`, `drawLights(occluders)`, `update(hour, dt, occluders)` |
| `src/scenes/PlayScene.js` | `syncNight()` ต่ออาคาร, `seeThroughTrees()`, ซ่อนคนที่นอน, ส่งเวลาให้ UI |
| `tools/daynight-render.mjs` | ภาพพรีวิวฉากเดียวกันหลายเวลา (`HOURS`, `ZOOM`, `CROP`) |

## Deviations from design
ไม่มี

## History
- 2026-12-13: implemented.
