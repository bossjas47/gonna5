# Industry and army — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
กติกาอยู่ใน `src/rules/military.js` แยกจาก `city.js` · city.js ส่ง helper ที่ใช้ร่วมกัน (BFS, walk, spend/gain, placeBuilding, wallRing, goToBed ฯลฯ) ผ่าน `bindMilitary()` เพื่อไม่ให้ import วนกัน เหมือนกับ `bindAnimals()`
ใช้ RNG แยก `world.armyRng` (seed × 4801 + 29) จึงไม่เปลี่ยนลำดับสุ่มของเมือง
สถานะกองทัพเก็บอยู่ใน `city.army` = `{ target, mode, squads: [{ ids, order }], unrest, brokeDays }`
ทหารเป็นชาวบ้านที่มี `v.soldier` · `v.order` · `v.arms` · `v.post` · `v.onWall` · เฟสเฉพาะของทหารคือ `march`, `toPost`, `onWall`
ค่ายทหารเป็นอาคารหลายไทล์ (`w`/`h`) แบบเดียวกับคอกสัตว์

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/mapgen.js` | `ORE`, `ORE_KINDS`, `map.ore` (สายแร่ในไทล์หิน) |
| `src/rules/military.js` | `INDUSTRY`, `ARMY`, `ORDERS` · ค่าบำรุง (`upkeepOf`, `payUpkeep`, `armyMood`) · ขุดแร่ (`wantedOres`, `scanVeins`, `isMineTarget`, `digOre`) · อุตสาหกรรม (`industryScores`, `wantIndustry`, `craft` สลับสูตรหลอม, เครื่องมือ) · เงิน (`silverRite`, `silverForSale`, ชุบหอก) · ค่าย (`wantBarracks`, `planBarracks`, `growBarracks`, `barracksFor`) · เกณฑ์ (`setDraft`, `stepArmy`, `discharge`) · คำสั่ง (`orderSoldiers`, `unitMembers`, `soldierThink`, `stepSoldier`, จุดเฝ้ากำแพงและ `watch`) · `armyStats()` |
| `src/rules/city.js` | งาน `mine` (BFS 44 ก้าว, ไม่ให้งาน stone แตะสายแร่) · คาราวานซื้อเงินแท่ง · พิธีเงินตอนสิ้นวัน · `upkeep` ในตาราง `BUILDINGS` · อาคาร smelter/smithy/barracks · งาน smelt/smith/soldier · ทรัพยากร ore/iron/tools/arms · แผนก่อสร้างหยุดเมื่อ `city.broke` · อาหารและค่าบำรุงตอนสิ้นวัน · `cityStats().army` |
| `src/rules/animals.js` | หมีไม่เห็นคนบนกำแพง · กลุ่มล่าหมีเลือกทหารก่อน · `newAnimal` export ให้เทสต์ใช้ |
| `src/art/buildings.js` | โรงหลอมแร่ โรงตีเหล็ก เต็นท์ 2 แบบ ลานค่าย (`ARMY=1 npm run buildings:render`) |
| `src/art/villagers.js` | ชุดคนหลอมแร่ คนตีเหล็ก ทหาร (หมวกเหล็ก หอก โล่กลม) และทหารเกณฑ์ (กระบอง) |
| `src/terrain/props.js` | หินสายแร่ `iron0/1`, `silver0/1`, `gold0/1` (`npm run props:render`) |
| `src/art/icons.js` | ไอคอนแร่เหล็ก แร่เงิน เงินแท่ง แร่ทอง งานขุดแร่ เหล็ก เครื่องมือ อาวุธ อาคาร หน่วย และคำสั่ง |
| `src/scenes/PlayScene.js` | วาดหินสายแร่ตามชนิด · เอฟเฟกต์ `pickups/collect-burst` สีทองเมื่อขุดเจอทอง · คนขุดแร่ใช้ชุดคนขุดหิน · ค่ายวาดเป็นสไปรต์ละไทล์ · ทหารบนกำแพงยกสูงตามความสูงกำแพงหรือหอคอย · ลากกรอบเลือก แตะเลือก วาดวงเลือกและเส้นทางลาดตระเวน |
| `src/ui/ui.js`, `ui.css` | แท็บกองทัพ (อาสาหรือเกณฑ์ ปุ่มปรับจำนวน หน่วย) · แถบคำสั่ง · ปุ่มโหมดเลือก · ทรัพยากร 2×4 · ทองเป็นสีแดงเมื่อขาดทุน |
