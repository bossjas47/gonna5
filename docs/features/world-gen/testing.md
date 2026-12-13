# World generation — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

- [x] seed เดิมได้แผนที่เดิม (ไทล์และแม่น้ำ) · seed ต่างได้แผนที่ต่าง · ทะเลทราย 10% ± 2.5% · มีภูเขา · น้ำ 30–50% · มีแม่น้ำ · แผนที่เล็กไม่มีทะเลทรายหรือแม่น้ำ (rule 1–7) (`tests/world.test.js` "continent map…"; ตรวจ 2 seed ไม่ใช่ seed sweep 200)
- [x] น้ำแม่น้ำทุกไทล์เป็นทะเล · เรือแล่นจากมุมแผนที่ขึ้นไปถึงจุดแม่น้ำที่ลึกที่สุด (> 60 ไทล์จากขอบ) · ไม่มีทะเลทรายริมแม่น้ำ (rule 5, 8) (`tests/world.test.js` "rivers are water joined to the sea…")
- [x] เมืองบนแผนที่ทวีปอยู่บนทุ่งหญ้า ห่างกัน > 200 ไทล์ (บนแผนที่ 800) · เดินไกลด้วย A* ถึงปลายทาง (rule 10) (`tests/world.test.js` "player towns on a continent map…"; ปลายทางอาจไปไม่ถึงถ้ามีน้ำขวาง เทสต์จึงตรวจเฉพาะเมื่อหาเส้นทางได้)
- [ ] seed sweep 200 seed บน 2000×2000 — ยังไม่ได้ทำ (ใช้ `tools/world-render.mjs` ดูด้วยตา seed 1 และ 7)
- [ ] เวลาสร้างแผนที่ < 3 วินาทีบนเว็บ — วัดด้วยตาจากภาพหน้าจอ (โหลดหน้า ≈ 5 วินาทีรวม sim และ texture)
