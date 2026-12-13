# Building art — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`Geo(cx, cy, k)` แปลงพิกเซลจอกลับไปเป็นพิกัดบนผนัง พื้น และหลังคา (`onV`, `onU`, `ground`, `roofFront`, `roofBack`) · แต่ละอาคารเป็นฟังก์ชันลำดับการเช็กพื้นผิวจากหน้าไปหลัง แล้ววาดผ่าน pixelfx `Painter.shade` + `composite` · พาเลตและ `dq()` (dither) ใช้ร่วมกับพื้นดิน

## Code map
| File / module | Role in this feature |
|---|---|
| `src/art/buildings.js` | `makeBuildings()`: house0–2, hall0–4, market, farm, site0–2 |
| `src/art/solids.js` | `solids(kit)`: ชิ้นส่วนทึบที่ไล่ตามเส้นสายตา (`box`, `cyl`, `cone`, `pyramid`, `gable` ทั้งสองแกน, `flag`) และ `dressed()` ผนังที่มีช่องเปิด (ประตู หน้าต่าง บานเกล็ด กระถางดอกไม้ ซุ้มโค้ง หน้าต่างกุหลาบ ป้าย) ใช้ร่วมกันโดย castle.js และ tiers.js |
| `src/art/tiers.js` | `makeTiers(kit)`: `house<v>-<t>`, `market-<t>`, `storehouse-<t>`, `church-<t>` สำหรับขั้น 1–2; `hut0/1`, `keep0/1`, `drill` (ค่ายทหารขั้น 1–2); `tierOf(level)`, `TIERED` |
| `src/art/castle.js` | `makeHalls(kit)`: the hall at each town level, built from solid parts traced along the view ray (`box` with battlements, `cyl` turret, `cone`, `pyramid`, `gable`, `flag`); the nearest hit wins, so parts overlap freely. hall1 is buildings.js's `hall()` |
| `src/scenes/PlayScene.js` | `makeBuildingTextures()`, `buildingKey()` (แบบบ้าน, ขั้นก่อสร้าง, ศาลากลางตามระดับเมือง `b-hall<level>`, อาคารใน `TIERED` ใช้ `tierOf` ของเมืองเจ้าของ เปลี่ยนแล้วมีฝุ่น poof), `syncBuildings()` |
| `tools/buildings-render.mjs` | ภาพพรีวิวอาคารบนพื้นดินจริง (`HALLS=1` ศาลากลาง 5 ขั้นเรียงกัน, `TIERS=1` บ้าน ตลาด คลัง โบสถ์ 3 ขั้นเป็นแถว, `CAMP=1` ค่ายทหาร 4×4 ทั้ง 3 ขั้น) |

## Deviations from design
ไม่มี

## History
- 2026-12-13: implemented.
