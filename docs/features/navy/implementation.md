# Navy, harbor and shipyard — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
กติกาอยู่ใน `src/rules/naval.js` · city.js ส่ง helper ให้ผ่าน `bindNaval()` (เหมือน `bindMilitary()`) เพื่อไม่ให้ import วนกัน
เรืออยู่ใน `world.ships` แยกจากชาวบ้าน · `world.wars` เก็บคู่ผู้เล่นที่ทำสงครามกัน (ตอนนี้ว่าง)
ชาวบ้านบนเรือมี `v.aboard = shipId` (คนที่กำลังเดินไปขึ้นมี `v.boarding`) · `stepVillager` ข้ามคนบนเรือ · `stepShips` ลากตำแหน่งของคนบนเรือไปกับเรือ
`map.sea` เป็น flood fill จากขอบแผนที่ (สร้างตอนใช้ครั้งแรก) · `map.fish` / `map.fishMax` เก็บปลาต่อไทล์ · `seaPath` เป็น A* 8 ทิศ ใช้ key ที่รวมวงทะเลนอกแผนที่ (`OFFSHORE` = 2)
เรือมี phase `moored`, `sail`, `hold`, `fish`, `trade` · เรือที่ว่างเรียก `think()` ซึ่งทำตามคำสั่ง (`s.order.kind`) · เรือสินค้าใช้ `tradePhase` `out` → `back`
`createWorld({ cities })` ตั้งเมืองหลายเมืองแล้วใส่ `city.player` ให้ (เมืองแรกคือผู้เล่น)

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/naval.js` | `NAVAL` (ตัวเลขทั้งหมด) · ทะเล (`isSea`, `seaRegion`, `seaPath`, `nearestSea`) · ท่าเรือและอู่ (`wantNaval`, `planNaval`, ท่าจอด) · คิวต่อเรือ (`whyNotShip`, `queueShip`, `cancelShip`, `navalScores`, `shipwrightWork`) · ลูกเรือและทหาร (`stepBoarding`, `leaveShip`, `setTroops`, `embarkSoldiers`) · เสบียง (`setSupplyDays`, `feedAtSea`) · คำสั่งและกองเรือ (`orderShips`, `createFleet`, `disbandFleet`) · หาปลา ค้าขาย ยกพลขึ้นบก ปืนใหญ่ (`atWar`, `sink`) · `stepShips`, `stepNavy`, `navalEndOfDay`, `shipUpkeep`, `navalStats` |
| `src/rules/city.js` | อาคาร harbor/shipyard · งาน shipwright/sailor · `createWorld({ cities })` และ `CITY_GAP` · เรียก `stepShips` ทุก tick, `stepNavy` ทุก 2 วินาที, `navalEndOfDay` ตอนสิ้นวัน · มื้ออาหารนับเฉพาะคนบนบก · `cityStats().navy` · `RES_NAME` |
| `src/rules/military.js` | ค่าบำรุงรวมค่าบำรุงเรือ (`upkeepOf().ships`) · ไม่เกณฑ์หรือสั่งคนบนเรือ · ปลดทหารบนบกก่อน |
| `src/art/ships.js` | เรือ 4 แบบวาดด้วย pixelfx: ลำเรือ ดาดฟ้า หอท้าย เสากับใบสี่เหลี่ยมหรือใบสามเหลี่ยม ช่องปืน ตาข่าย ลังสินค้า ธง · 2 เฟรม (`npm run ships:render`) |
| `src/art/buildings.js` | `harbor` (โรงเก็บเรือไม้) · `shipyard` (ปั้นจั่น ทางลาด โครงเรือ) · `pier` (สะพานไม้บนไทล์น้ำ) (`NAVY=1 npm run buildings:render`) |
| `src/art/icons.js` | anchor, harbor, shipyard, boat, fishing, merchantship, warship, fleet, sea, ashore, supplies, crew, stay |
| `src/scenes/PlayScene.js` | `?cities=N` · สไปรต์เรือ (โคลง หันตามทาง) · สะพานไม้ที่ท่า · ซ่อนคนบนเรือ · แตะหรือลากกรอบเพื่อเลือกเรือ · แตะแผนที่ตามคำสั่ง · ควันปืนใหญ่และน้ำกระเซ็น · `stats()` เพิ่มเรือที่เลือกลงใน cityStats |
| `src/ui/ui.js`, `ui.css` | แท็บกองทัพเรือ (สถานะ ปุ่มต่อเรือ คิว แถวเรือ ทหาร เสบียง กองเรือ) · แถบคำสั่งเรือ (`.sorders`) |
