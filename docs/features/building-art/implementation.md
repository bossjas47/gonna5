# Building art — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`Geo(cx, cy, k)` แปลงพิกเซลจอกลับไปเป็นพิกัดบนผนัง พื้น และหลังคา (`onV`, `onU`, `ground`, `roofFront`, `roofBack`) · แต่ละอาคารเป็นฟังก์ชันลำดับการเช็กพื้นผิวจากหน้าไปหลัง แล้ววาดผ่าน pixelfx `Painter.shade` + `composite` · พาเลตและ `dq()` (dither) ใช้ร่วมกับพื้นดิน

## Code map
| File / module | Role in this feature |
|---|---|
| `src/art/buildings.js` | `makeBuildings()`: house0–2, hall0–4, market, farm, site0–2 |
| `src/art/castle.js` | `makeHalls(kit)`: the hall at each town level, built from solid parts traced along the view ray (`box` with battlements, `cyl` turret, `cone`, `pyramid`, `gable`, `flag`); the nearest hit wins, so parts overlap freely. hall1 is buildings.js's `hall()` |
| `src/scenes/PlayScene.js` | `makeBuildingTextures()`, `buildingKey()` (แบบบ้าน, ขั้นก่อสร้าง, ศาลากลางตามระดับเมือง `b-hall<level>`), `syncBuildings()` |
| `tools/buildings-render.mjs` | ภาพพรีวิวอาคารบนพื้นดินจริง (`HALLS=1` ศาลากลาง 5 ขั้นเรียงกัน) |

## Deviations from design
ไม่มี

## History
- 2026-12-13: implemented.
