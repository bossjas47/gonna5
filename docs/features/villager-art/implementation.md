# Villager art — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`pose(job, col)` ให้ตำแหน่งเท้า มือ และด้ามเครื่องมือ · `figure()` สร้างรายการส่วนร่างกายเรียงจากหน้าไปหลัง (มุมหลังย้ายเครื่องมือกับของที่แบกไปอยู่หลังตัว) · `paintFrame()` วาดผ่าน pixelfx `Painter.shade` + `composite` แล้วทำขอบ · หนึ่ง sheet ต่อ (งาน, แบบ) โดยแบบที่ 3 คือผู้นำ

## Code map
| File / module | Role in this feature |
|---|---|
| `src/art/villagers.js` | `makeVillagers()`, `sheetKey()`, ค่าคงที่เฟรม `FW`, `FH`, `FOOT`, `COLS`, `NCOLS` |
| `src/scenes/PlayScene.js` | `makeVillagerTextures()` (frame ชื่อ `${view}-${col}`), `syncPeople(dt)` เลือก sheet มุม เฟรม และการกลับภาพ |
| `tools/villagers-render.mjs` | ภาพพรีวิวทุก sheet บนพื้นหญ้าจริง (`VARIANTS`, `ZOOM`) |

## Deviations from design
ไม่มี

## History
- 2026-12-13: implemented; BootScene placeholders removed.
