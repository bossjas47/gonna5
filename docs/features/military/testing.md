# Industry and army — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

- [x] ตารางค่าบำรุงรวมค่าจ้างทหาร (rule 5) (`tests/military.test.js` "every building has a daily gold upkeep; soldiers draw wages")
- [x] ทองไม่พอจ่ายแล้วเมืองขาดทุนและไม่วางอาคารใหม่ (rule 5) (`tests/military.test.js` "short of gold for the upkeep…"; ความสุขลดถูกตรวจแบบหลวม ๆ)
- [x] seed 2 สร้างโรงหลอมแร่และโรงตีเหล็ก และมีเครื่องมือภายในวันที่ 14 (rule 1–4) (`tests/military.test.js` "quarried stone brings ore…")
- [x] เกณฑ์ถึง 20 ได้ 2 หมู่ เตียงพอ ไม่เกณฑ์ผู้นำ และทหารมีอาวุธ · ลดเป้าเหลือ 5 แล้วปลดประจำการ (rule 6–8) (`tests/military.test.js` "the draft fills a barracks…"; ไม่ได้ตรวจว่าค่ายขยาย)
- [x] โหมดอาสามีคนมาสมัคร (rule 6) (`tests/military.test.js` "volunteers trickle in over days, with no unrest")
- [x] หมู่ กองร้อย และกองพันได้สมาชิกตามลำดับ (rule 8) (`tests/military.test.js` "units: squad 10, company 50…")
- [x] เฝ้ากำแพงอยู่บนชิ้นกำแพงทั้งกลางวันและกลางคืน · ลาดตระเวนไปถึงจุดต่าง ๆ · กระจายกำลังอยู่ในรัศมี · คำสั่งอื่นเข้านอนตอน 22:00 (rule 9) (`tests/military.test.js` "orders: wall watch day and night…")
- [x] ทหารบนกำแพงเห็นหมีแล้วเตือน และหมีถูกจัดการ (rule 10) (`tests/military.test.js` "a guard on the wall spots a bear…")
- [ ] ทหารหนีทัพหลังขาดทุน 2 วัน — ยังไม่มีเทสต์
- [ ] ค่ายขยายจนถูกล้อมแล้วสร้างค่ายใหม่ — ยังไม่มีเทสต์
- [ ] ลากกรอบเลือกและแถบคำสั่ง — ตรวจด้วยตาจากภาพหน้าจอ (`ui-army.png`, `ui-army-wall.png`, `ui-army-phone.png`) ไม่มีเทสต์อัตโนมัติ
