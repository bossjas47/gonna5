# Industry and army — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

- [x] ค่ายทหารและคอกขยายได้ใหญ่ขึ้นตามขั้นเมือง 3/4/5/6/6 (`tests/military.test.js` "pens and barracks may grow bigger as the town grows": ตรวจตาราง; หน้าตาป้อมตรวจจากภาพ Playwright seed 3 ระดับ 2 และ 4)
- [x] ตารางค่าบำรุงรวมค่าจ้างทหาร (rule 7) (`tests/military.test.js` "every building has a daily gold upkeep; soldiers draw wages")
- [x] ทองไม่พอจ่ายแล้วเมืองขาดทุนและไม่วางอาคารใหม่ (rule 7) (`tests/military.test.js` "short of gold for the upkeep…"; ความสุขลดถูกตรวจแบบหลวม ๆ)
- [x] seed 2 สร้างโรงหลอมแร่และโรงตีเหล็ก และมีเครื่องมือภายในวันที่ 14 (rule 3–5) (`tests/military.test.js` "miners dig ore from the veins…")
- [x] เกณฑ์ถึง 20 ได้ 2 หมู่ เตียงพอ ไม่เกณฑ์ผู้นำ และทหารมีอาวุธ · ลดเป้าเหลือ 5 แล้วปลดประจำการ (rule 8–10) (`tests/military.test.js` "the draft fills a barracks…"; ไม่ได้ตรวจว่าค่ายขยาย)
- [x] โหมดอาสามีคนมาสมัคร (rule 8) (`tests/military.test.js` "volunteers trickle in over days, with no unrest")
- [x] หมู่ กองร้อย และกองพันได้สมาชิกตามลำดับ (rule 10) (`tests/military.test.js` "units: squad 10, company 50…")
- [x] เฝ้ากำแพงอยู่บนชิ้นกำแพงทั้งกลางวันและกลางคืน · ลาดตระเวนไปถึงจุดต่าง ๆ · กระจายกำลังอยู่ในรัศมี · คำสั่งอื่นเข้านอนตอน 22:00 (rule 11) (`tests/military.test.js` "orders: wall watch day and night…")
- [x] ทหารบนกำแพงเห็นหมีแล้วเตือน และหมีถูกจัดการ (rule 12) (`tests/military.test.js` "a guard on the wall spots a bear…")
- [x] สายแร่อยู่บนไทล์หินเท่านั้น เหล็กมากกว่าเงิน เงินมากกว่าทอง seed เดิมได้สายแร่เดิม (rule 1) (`tests/ore.test.js` "ore veins…")
- [x] คนขุดแร่ได้แร่เหล็กและแร่เงิน · คนขุดหินไม่ทำงานบนสายแร่ (rule 1, 2) (`tests/ore.test.js` "miners dig iron and silver…"; การตรวจคนขุดหินดูแค่เป้าหมายตอนจบ)
- [x] ขุดสายทองส่วนใหญ่ได้เศษหิน บางครั้งได้แร่ทอง 1 และมีข้อความเตือน · เมืองต้องการทองเสมอ (rule 1, 2) (`tests/ore.test.js` "gold is hard to find…")
- [x] โรงหลอมหลอมทองก่อน แล้วสลับเหล็กกับเงิน หยุดหลอมเหล็กที่ 40 (rule 3) (`tests/ore.test.js` "the smelter turns gold ore…")
- [x] พิธีเงินที่โบสถ์ คาราวานซื้อเงินส่วนเกิน หอกชุบเงินแทงแรงกว่า (rule 6) (`tests/ore.test.js` "silver: …")
- [x] คาราวานจ่ายไม่เกิน 300 ทองต่อครั้ง (`tests/ore.test.js` "caravans pay less…")
- [ ] ทหารหนีทัพหลังขาดทุน 2 วัน — ยังไม่มีเทสต์
- [ ] ค่ายขยายจนถูกล้อมแล้วสร้างค่ายใหม่ — ยังไม่มีเทสต์
- [ ] ลากกรอบเลือกและแถบคำสั่ง — ตรวจด้วยตาจากภาพหน้าจอ (`ui-army.png`, `ui-army-wall.png`, `ui-army-phone.png`) ไม่มีเทสต์อัตโนมัติ
