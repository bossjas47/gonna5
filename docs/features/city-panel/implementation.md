# City panel — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
ใช้ HTML ซ้อนบน canvas (D-006) · `createUi()` สร้าง DOM ครั้งเดียว แล้ว render แท็บที่เปิดอยู่ใหม่ทั้งหมดจาก `cityStats()` ทุก 250 ms · sim เปลี่ยนทุก tick (งาน ของที่แบก) จึงใช้การรีเฟรชตามรอบเวลาแทน event

## Code map
| File / module | Role in this feature |
|---|---|
| `src/ui/ui.js` | แถบบน ข้อความเหตุการณ์ แผงเมือง 4 แท็บ |
| `src/ui/ui.css` | กรอบพิกเซล แผงติดขอบล่าง และเลย์เอาต์มือถือ (`max-width: 480px`) |
| `src/art/icons.js` | ไอคอนพิกเซล → คลาส CSS `.i-<name>` (data URL) ที่ `installIcons()` ใส่ครั้งเดียว |
| `src/art/villagers.js` `portrait()` | รูปผู้นำในแท็บผู้นำ |
| `tools/icons-render.mjs` | ภาพพรีวิวไอคอนทั้งหมด |
| `src/scenes/PlayScene.js` | เปิดแผงเมื่อคลิกในอาณาเขต · ส่ง stats และ events ให้ UI |
| `src/rules/city.js` `cityStats()` | ข้อมูลที่แผงแสดง (ห้ามคำนวณซ้ำใน UI) |

## Deviations from design
ไม่มี

## History
- 2026-12-13: bottom dock, pixel icons, tooltips.
- 2026-12-13: implemented.
