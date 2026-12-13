# Terrain art — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

- [x] ทุก chunk แสดงผลครบที่ซูม 1x และ 3x ไม่มี console error (2026-12-13 ตรวจภาพหน้าจอจาก Playwright ของ seed 4)
- [x] ตัดต้นไม้แล้วพื้นป่ากลายเป็นหญ้าเฉพาะจุด (2026-12-13 ตรวจภาพหน้าจอรอบเมืองหลังจำลองที่ 5x)
- [x] เวลา bake เต็มแผนที่ 48×48 ประมาณ 0.9 วินาที (2026-12-13 `terrain.bakeMs` ใน headless Chromium)
- [x] ผลซ้ำได้จาก seed: bake สองครั้งได้ RGBA เดียวกัน (`tests/terrain.test.js` "terrain bake is deterministic and covers the land")
