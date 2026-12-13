# Animals and pens — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

- [x] สัตว์ป่าครบ 6 ชนิด เกิดห่างเมือง หมีอยู่ในป่า seed เดิมได้ฝูงเดิม (rule 1, 2) (`tests/animals.test.js` "wild herds of every kind…")
- [x] คนต้อนจูงสัตว์เข้าคอกที่อยู่ในวงแหวน 12–18 · ไม่เกินความจุ · สัตว์ในคอกอยู่ในรั้ว · คอกขยาย · มีลูกเกิด · ไม่มีใครยืนในคอก · เด็กไม่ต้อนไม่ล่า (rule 3, 4, 5, 9, 10) (`tests/animals.test.js` "herders lead wild animals into a pen…")
- [x] สิ้นวันตัวโตให้นม/ขนตามจำนวน ขนแกะได้ทองเฉพาะเมืองที่มีตลาด และคู่ในคอกได้ลูก (rule 9) (`tests/animals.test.js` "at day end grown animals…")
- [x] คนล่าแบกเนื้อ ≥ 10 กลับ และเหลือสัตว์ป่าแต่ละชนิดไว้อย่างน้อย 3 (rule 6) (`tests/animals.test.js` "hunters bring meat home…")
- [x] หมีใกล้เมือง: เตือน มีคนไปล่า 2–3 คน หมีถูกล้ม เมืองรอด (rule 8) (`tests/animals.test.js` "a bear mauls whoever comes close…")
- [x] คนเดินไกลขี่ม้าโตจากคอกม้า เร็วกว่า 2.4 ไทล์/วินาที ลงจากหลังแล้วม้าเดินกลับคอกเอง ไม่กระโดดเกิน 1.2 ไทล์/วินาที (rule 7) (`tests/animals.test.js` "a villager with a long way to go rides a horse…")
- [x] `cityStats().animals` มีคอกและงานใหม่ (`tests/animals.test.js` "cityStats reports pens…")
- [x] 5 seed ยังเป็นเมืองได้และไม่มีใครอดตาย (การตายจากหมียอมรับได้) (`tests/city.test.js` "seed N: grows to a town…")
- [ ] การฟื้น HP และการหนีกลับบ้านหลังโดนตะปบ — ยังไม่มีเทสต์แยก
- [ ] สัตว์ป่าที่สูญพันธุ์กลับมา (15% ต่อวัน) — ยังไม่มีเทสต์
