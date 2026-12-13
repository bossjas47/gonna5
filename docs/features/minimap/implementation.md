# Minimap — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
กรอบและ canvas เป็น HTML ใน UI (`.minimap`) · ฉากสร้าง `Minimap` ที่วาดลง canvas นั้นเหมือนชั้นอื่นของฉาก (อ่าน world และหมอกเอง ไม่ผ่าน `cityStats`)
`frame()` หา window ในพิกัด world ของซูมปัจจุบัน (ซูม 1 คือทั้งแผนที่ ซูมอื่นตามกล้องแบบ snap) · `build()` อ่านพื้นดินของ window ลงสีต่อพิกเซล (เฉลี่ย K×K ไทล์ แล้ววาดไทล์แม่น้ำทับ) และจำไทล์ 4 จุดต่อพิกเซลไว้ทำหมอก · `shade()` คูณความสว่างตามหมอกเมื่อ `fog.ver` เปลี่ยน · `draw()` วางภาพแล้ววาดจุดทหาร เรือ กรอบกล้อง และเมือง
บนโลก 2000²: build ~12–27 ms (ตอนเปลี่ยน window หรือทุก 30 s) · shade ~3 ms

## Code map
| File / module | Role in this feature |
|---|---|
| `src/scenes/Minimap.js` | `MINIMAP` · `Minimap` (frame, build, shade, draw, คลิก ลาก ซูม) |
| `src/scenes/PlayScene.js` | สร้าง `Minimap` หลัง `setupCamera` และเรียก `update(dt, view)` ทุกเฟรม · แตะแล้ว `centerOn` |
| `src/ui/ui.js`, `ui.css` | กรอบ `.minimap` ปุ่มซูม ปุ่ม `.map-toggle` ปุ่ม M · `ui.minimap` |
| `src/art/icons.js` | ไอคอน `map` |
