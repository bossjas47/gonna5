# Village sim — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

- [x] seed เดิมได้ประวัติเมืองเดิม (`tests/city.test.js` "same seed, same city history")
- [x] ศาลากลางอยู่บนบกและเดินถึงได้ (`tests/city.test.js` "the founding site is on land and the hall is reachable")
- [x] 5 seed กลายเป็นเมือง (rule 8) ภายใน 12 นาที ไม่มีคนตาย คลังไม่ติดลบและไม่เกิน cap (rule 4, 8) (`tests/city.test.js` "seed N: grows to a town within 12 minutes…")
- [x] อาคารเป็นสิ่งกีดขวาง: 5 seed × 10 นาที ไม่มีชาวบ้านยืนหรือมีเส้นทางผ่านไทล์อาคาร (rule 3) (`tests/city.test.js` "buildings are solid…")
- [x] กลางคืนไม่มีใครทำงาน และ 01:00–04:00 ทุกคนนอนหรือกำลังเดินไปนอน (rule 10) (`tests/city.test.js` "day and night…")
- [x] เดินใต้ต้นไม้ได้ แต่ไม่เดินทะลุหิน (rule 3) (`tests/city.test.js` "people walk under the trees…")
- [ ] การอดอาหารทำให้มีคนตาย (rule 7) — ยังไม่มีเทสต์
- [ ] ประสิทธิภาพที่ 100+ คน — ยังไม่วัด
