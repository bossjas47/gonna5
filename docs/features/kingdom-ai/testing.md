# Kingdom AI and diplomacy — testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/kingdom.test.js` (`npm test`)
- [x] ผู้ว่าการเมือง sim ตั้งทหารและสั่งเรือเอง เมืองผู้เล่นไม่ถูกแตะ (rule 1) (kingdom.test.js: `governor: a sim town keeps an army…`)
- [x] ทหารของเมืองที่รบกันสู้เมื่อเห็น คนตายนับเป็นทหารล้ม ยามสงบไม่สู้กัน (rule 5, [military](../military/design.md)) (kingdom.test.js: `war: soldiers of towns at war fight on sight…`)
- [x] ทัพบุกเดินไปถึง ปล้นศาลากลางที่ไม่มีคนคุม แล้วขนกลับ (rule 8) (kingdom.test.js: `war: an expedition marches on…`)
- [x] ผู้เล่นขอสงบหลังวันแรก ๆ ได้สงบศึก ช่วงห้ามรบ และค่าปฏิกรรม (rule 9, 10) (kingdom.test.js: `peace: offered by the human…`)
- [x] ของขวัญเพิ่ม opinion · sim ประกาศสงครามเฉพาะเมืองที่เกลียดและอ่อนกว่าและเดินถึง (rule 3, 6) (kingdom.test.js: `gifts raise the opinion…`)
- [x] รายชื่อเมืองในแท็บการทูตเฉพาะที่เห็นศาลากลางแล้ว สงครามขึ้นก่อน · เมืองอื่นมีแค่การ์ด (rule 11) (kingdom.test.js: `panel: one's own town lists the towns met…`)
- [ ] ปุ่มในแท็บการทูตและปุ่มบุกเมือง (rule 12) — ดูด้วยตาจาก `ui-diplo-*.png` (Playwright, 1280×720 และ 390×844)
- [ ] จังหวะสงครามบนโลกใหญ่ — bench 30 วัน (seed 7, 2000², 7 เมือง) ด้วยสคริปต์ชั่วคราว: ดูผลใน [design](design.md#open-questions)
