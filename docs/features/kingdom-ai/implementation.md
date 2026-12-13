# Kingdom AI and diplomacy — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`src/rules/kingdom.js` ไม่มี Phaser · city.js ผูก helper ที่ใช้ร่วมผ่าน `bindKingdom({ landPath, logEvent, gain, spend, isChild, storageCap, countDone, goldToSpare, buyFor })`
ความสัมพันธ์อยู่ใน `world.relations["pa:pb"]` (ผู้เล่นน้อยกว่าก่อน): `{ opinion, truceUntil, trades, offer, war, path, route }` · `war = { start, by, losses, size, plunder }` ต่อผู้เล่น · สงครามจริงอยู่ใน `world.wars` (ใช้ร่วมกับปืนใหญ่ใน naval.js, `atWar`)
`world.humans = [0]` คือผู้เล่นที่ AI ไม่บริหารแทน · `createWorld({ ai: false })` ปิดผู้ว่าการและการทูตของ sim (ใช้ในเทสต์เรือ)
`govern(world, city)` เรียกใน planTimer ของ tick · `kingdomEndOfDay(world)` ตอนเปลี่ยนวัน (opinion ทุกคู่ แล้ว `thinkForeign` ของเมือง sim)
ทัพบุกใช้คำสั่ง `attack` / `return` ของ military.js: A* หนึ่งครั้งต่อทัพ (cache ใน `rel.route[cityId]`) แล้วทหารเดินตามทีละช่วงสั้น

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/kingdom.js` | `KINGDOM`, `DIPLO`, `govern`, `kingdomEndOfDay`, `declareWar`, `makePeace`, `offerPeace`, `sendGift`, `noteTrade`, `countLoss`, `countPlunder`, `diplomacyStats`, `foreignStats` |
| `src/rules/city.js` | เรียก `govern` และ `kingdomEndOfDay` · `cityStats(world, city, viewer)` ใส่ `diplomacy` (เมืองอื่น) และ `foreign` (เมืองตัวเอง) |
| `src/rules/military.js` | คำสั่ง attack / return, `engage` (ต่อสู้), `plunder` · นับทหารล้มและทองที่ปล้นผ่าน kingdom |
| `src/rules/naval.js` | เรือสินค้าขายของแล้วเรียก `noteTrade` · ไม่ค้าขายกับเมืองที่รบกัน |
| `src/ui/ui.js`, `ui.css` | แท็บ `diplo` (แถวต่อเมือง หรือการ์ดของเมืองอื่น) · ปุ่มบุกเมืองในแถบคำสั่งทหาร · toast `war`, `peace` |
| `src/scenes/PlayScene.js` | `diplo(act, id)` เรียกฟังก์ชันของ kingdom · `order('attack')` เลือกเมือง · ทหารที่ `phase === 'fight'` ใช้เฟรมทำงานและหันหาศัตรู |
| `src/art/icons.js` | ไอคอน `war`, `peace`, `gift` |
