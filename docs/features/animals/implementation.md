# Animals and pens — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
กติกาสัตว์อยู่ใน `src/rules/animals.js` แยกจาก `city.js` · city.js ส่ง helper ที่ใช้ร่วมกัน (BFS, logEvent, gain/spend, occupy, killVillager, flee, sendHunter ฯลฯ) ผ่าน `bindAnimals()` เพื่อไม่ให้ import วนกัน
สัตว์อยู่ใน `world.animals` (state: `wild`, `led`, `penned`, `ridden`) ใช้ RNG แยก `world.animalRng` (seed × 7333 + 91) จึงไม่รบกวนลำดับสุ่มของเมือง
คอกเป็นอาคารหลายไทล์ตัวแรก: อาคารมี `w`/`h` (ค่าเริ่ม 1) · `covers()` และ `occupy()` ใน city.js ใช้กับทุกอาคาร

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/animals.js` | ชนิดสัตว์ (`SPECIES`), ค่าคงที่ (`ANIMAL`), สัตว์ป่า, คอก (`wantPen`, `findPenSpot`, `growPens`), ต้อน/ล่า (`findAnimalWork`, `arriveAtAnimal`, `workOnAnimal`, `penAnimal`), ม้า (`maybeRide`, `dismount`), หมี (`bearStep`, `rallyPosse`, `hurt`), สิ้นวัน, `animalStats()` |
| `src/rules/city.js` | งาน `herd`/`hunt`, อาคาร `pen` (`w`/`h`), เฟส `toPen`, ความเร็วขี่ม้า, เรียก `stepAnimals`/`growPens`/`animalsEndOfDay` ใน tick, `cityStats().animals` |
| `src/art/animals.js` | สไปรต์สัตว์ 26×22 (ยืน เดิน 4 กิน ยืนสองขา) ตัวโตและลูก |
| `src/art/buildings.js` | `makePens()`: คอกทุกขนาด 2..4 × 2..4 แยกชั้นพื้น+รั้วหลัง กับรั้วหน้า |
| `src/art/villagers.js` | ชุดคนต้อน (ไม้เท้าขอ) และคนล่า (หอก ฮู้ด แบกเนื้อ) |
| `src/scenes/PlayScene.js` | `syncAnimals()`, `penSprites()` (รั้วหน้าตัดเป็นแถบละไทล์ ให้ depth ถูก), คนขี่ม้ายกสูง 5 px |
| `src/ui/ui.js` | แท็บสัตว์ ไอคอนงานใหม่ ข้อความหมี |
| `tools/animals-render.mjs` | `npm run animals:render` → `records/terrain/animals.png` และ `pens.png` |

## Data and config
- **Config constants:** `SPECIES`, `ANIMAL` ใน `animals.js` · `JOBS.herd`, `JOBS.hunt`, `BUILDINGS.pen` ใน `city.js`
- **Persistence:** none

## Deviations from design
- sim ขยับม้าก่อนคนขี่ในแต่ละ tick ฉากจึงวางม้าที่ตำแหน่งคนขี่เอง

## History
- 2026-12-13: implemented.
