# Fog of war — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`city.fog = { state: Uint8Array (0/1/2 ต่อไทล์), lit: [ไทล์ที่สว่างรอบนี้], known: Map(id → ภาพจำอาคาร), all, ver }` สร้างตอนใช้ครั้งแรก
`updateFog()` เปลี่ยนไทล์ใน `lit` กลับเป็น 1 แล้ววาดวงสายตาใหม่ (ทำเฉพาะไทล์ที่สว่าง จึงไม่วนทั้งแผนที่) · `ver` เพิ่มทุกรอบให้ฉากรู้ว่าต้องวาดหมอกใหม่
ฉากวาดหมอกเป็น canvas ความละเอียดต่ำ (1 พิกเซลต่อ 4×4 world px) ครอบมุมกล้อง + ขอบ 96 px · กรอง LINEAR ขอบหมอกจึงนุ่ม · วาดใหม่เมื่อ `ver` เปลี่ยนหรือกล้องออกนอกกรอบ
พื้นดินเป็น chunk ที่ bake ตามกล้อง เฉพาะ chunk ที่มีไทล์สำรวจแล้ว ([terrain-art](../terrain-art/design.md))

## Code map
| File / module | Role in this feature |
|---|---|
| `src/rules/fog.js` | `FOG` · `fogOf`, `fogAt`, `sees`, `updateFog`, `stepFog`, `revealAll`, `knownBuildings`, `explored` · `bindFog` (รับ `radius` จาก city.js) |
| `src/rules/city.js` | เรียก `stepFog` ทุก tick (ทำงานจริงทุก 0.5 วินาที) |
| `src/scenes/FogLayer.js` | canvas หมอกบนกล้อง (depth 9e6) · วาดใหม่เมื่อสายตาเปลี่ยนไม่ถี่กว่าทุก 160 ms (`REDRAW_MS`) หรือทันทีเมื่อกล้องออกนอกส่วนที่วาดไว้ |
| `src/scenes/PlayScene.js` | `?fog=0` · `this.me` · อาคารเมืองอื่นจาก `knownBuildings` · ซ่อนคน สัตว์ เรือ คาราวาน แสงไฟ ข้อความ และเอฟเฟกต์นอกสายตา · แตะเมืองที่ยังไม่เคยเห็นไม่ได้ |
| `src/scenes/DayNight.js` | แสงที่ซ่อน (`visible = false`) ไม่ถูกวาดลง light buffer |
