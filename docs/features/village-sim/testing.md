# Village sim — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

- [x] ตัววางแผนวางบ้านบนตาราง 2 ไทล์และไร่เป็นแปลงตามแถว (2026-12-13 `tests/city.test.js` "the planner lays the town out": ทุกเมืองของ seed 3 วันที่ 30 บ้านบนตาราง ≥ 80% ไร่อยู่ในแปลง ≥ ครึ่ง)
- [x] เมืองที่ไม่มีหินในระยะเลิกหาหินชั่วคราว และไม่มีใครรับงานหิน (rule 21) (`tests/city.test.js` "a town with no stone in reach stops searching…")
- [ ] ความเร็ว sim แผนที่ใหญ่: วัด `node <bench>` seed 3/7 ขนาด 2000 7 เมือง 22–25 วัน · ไม่มีคนค้างหรือไซต์หยุดนิ่ง วันที่ 24 ≈ 5.4 วินาที CPU ต่อวันเกม (ยังไม่มีเทสต์อัตโนมัติ)
- [x] seed เดิมได้ประวัติเมืองเดิม (`tests/city.test.js` "same seed, same city history")
- [x] 5 ขั้น รัศมีและเงื่อนไขเพิ่มขึ้นทุกขั้น ตารางรายขั้นครบ (rule 8) (`tests/levels.test.js` "levels: five steps…")
- [x] นครเป็นเมืองหลวงเมื่อมีตลาดและโบสถ์ อาณาจักรต้องมีหมู่บ้านลูก (rule 8) (`tests/levels.test.js` "levels: a city becomes a capital…")
- [x] เมืองที่ติดเพื่อนบ้านไม่ขยายทับ (rule 8) (`tests/levels.test.js` "levels: a town hemmed in…")
- [x] ศาลากลางอยู่บนบกและเดินถึงได้ (`tests/city.test.js` "the founding site is on land and the hall is reachable")
- [x] 5 seed กลายเป็นเมือง (rule 8) ภายใน 12 นาที ไม่มีใครอดตาย (หมีฆ่าคนได้) คลังไม่ติดลบและไม่เกิน cap (rule 4, 8) (`tests/city.test.js` "seed N: grows to a town within 12 minutes…")
- [x] อาคารเป็นสิ่งกีดขวาง: 5 seed × 10 นาที ไม่มีชาวบ้านยืนหรือมีเส้นทางผ่านไทล์อาคาร (rule 3) (`tests/city.test.js` "buildings are solid…")
- [x] กลางคืนไม่มีใครทำงาน และ 01:00–04:00 ทุกคนนอนหรือกำลังเดินไปนอน (rule 10) (`tests/city.test.js` "day and night…")
- [x] เดินใต้ต้นไม้ได้ แต่ไม่เดินทะลุหิน (rule 3) (`tests/city.test.js` "people walk under the trees…")
- [x] เด็กไม่ทำงานจนโต มีคนโตเป็นผู้ใหญ่แล้วรับงาน และเด็กไม่เป็นผู้นำ (rule 9, 11) (`tests/city.test.js` "children play until they grow up, then work")
- [x] นิสัยเปลี่ยนการเลือกงาน: ใจดีหาอาหาร กล้าหาญขุดหิน ตระหนี่ตัดไม้ ฉลาดก่อสร้าง มากกว่านิสัยอื่นทุกนิสัย (rule 2) (`tests/city.test.js` "traits steer job choice")
- [ ] ผลของนิสัยต่อความเร็ว การแบกเพิ่ม และเสน่ห์ตอนเลือกผู้นำ — ยังไม่มีเทสต์แยก
- [x] แก่ตายเมื่อครบอายุขัย ผู้นำตายแล้วมีผู้นำใหม่ทันที และคนสุดท้ายไม่ตาย (rule 7, 9) (`tests/city.test.js` "people die of old age…")
- [x] คนแก่เดินเส้นทางเดียวกันช้ากว่าคนหนุ่มเกิน 1.3 เท่า (rule 3) (`tests/city.test.js` "the old walk slower")
- [x] คลังเต็มแล้วเมืองวางแผนและสร้างคลังสินค้าเสร็จภายใน 2 วัน และ cap เพิ่ม 100 ต่อหลัง (rule 5, 8) (`tests/city.test.js` "a full store makes the city build a storehouse…")
- [x] จำนวนคลังสินค้าไม่เกินสูงสุดของระดับ ตลอด 20 วัน (rule 8) (`tests/city.test.js` "storehouses stop at the per-level limit")
- [x] กำแพงเมือง seed 1: วงเมืองสร้างครบ มีประตู 4 บาน หอคอยเฉพาะที่มุม ไม่มีใครยืนในกำแพงตลอด 30 วัน เลื่อนเป็นนครแล้ววงเก่าหายไป วงใหม่ที่รัศมี 10 มีเฉพาะประตูที่เดินผ่านได้ (rule 12) (`tests/city.test.js` "the town walls itself in…")
- [x] กำแพงไม่ขังใคร: seed 5 (มีช่องระหว่างหินกับวงกำแพง) 20 วัน ทุกคนเดินกลับศาลากลางได้ (rule 12) (`tests/city.test.js` "the wall never shuts people off…")
- [x] ประตูและอาคารที่เดินผ่านได้: เทสต์ "buildings are solid…" ยอมให้ยืนบนประตูเท่านั้น (rule 3) (`tests/city.test.js` "buildings are solid…")
- [x] โบสถ์หินสร้างแค่ 1 แห่งภายในวันที่ 16 (rule 13) (`tests/city.test.js` "a stone church goes up…")
- [ ] ผลความสุข +10 ของโบสถ์ — ยังไม่มีเทสต์แยก
- [x] กองคาราวานมา ซื้อไม้ส่วนเกิน (≤ 200) ได้ทองตามราคา แล้วออกไป (rule 14) (`tests/city.test.js` "a merchant caravan walks in…")
- [x] ป่าที่ถูกตัดงอกกลับ: ต้นกล้าไม่งอกในเมือง และโตเป็นต้นไม้ภายใน 8 วัน (rule 15) (`tests/city.test.js` "felled forest grows back…")
- [x] คนปลูกป่าปลูกเฉพาะแถบนอกอาณาเขต จำนวนคนไม่เกินเพดาน และต้นกล้าไม่ถูกนับเป็นทรัพยากร (rule 2, 15) (`tests/city.test.js` "foresters plant just outside…")
- [ ] การอดอาหารทำให้มีคนตาย (rule 7) — ยังไม่มีเทสต์
- [ ] ประสิทธิภาพที่ 100+ คน — ยังไม่วัด
