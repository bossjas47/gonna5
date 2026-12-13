# Building art — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`Geo(cx, cy, k)` แปลงพิกเซลจอกลับไปเป็นพิกัดบนผนัง พื้น และหลังคา (`onV`, `onU`, `ground`, `roofFront`, `roofBack`) · แต่ละอาคารเป็นฟังก์ชันลำดับการเช็กพื้นผิวจากหน้าไปหลัง แล้ววาดผ่าน pixelfx `Painter.shade` + `composite` · พาเลตและ `dq()` (dither) ใช้ร่วมกับพื้นดิน

## Code map
| File / module | Role in this feature |
|---|---|
| `src/art/buildings.js` | `makeBuildings()`: house0–2, hall, market, farm, site0–2 |
| `src/scenes/PlayScene.js` | `makeBuildingTextures()`, `buildingKey()` (แบบบ้าน, ขั้นก่อสร้าง), `syncBuildings()` |
| `tools/buildings-render.mjs` | ภาพพรีวิวอาคารบนพื้นดินจริง |

## Deviations from design
ไม่มี

## History
- 2026-12-13: implemented.
