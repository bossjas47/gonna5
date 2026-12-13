# Terrain art — implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

## Approach
`shadeAt(ctx, wx, wy)` คืนค่าสีของหนึ่งพิกเซลโลก · `bakeRect` รันผ่าน pixelfx `Painter.shade()` บน frame แล้ว `composite()` เป็น RGBA · ใน Phaser แต่ละ chunk เป็น `CanvasTexture` หนึ่งรูป · ฝั่ง JS ล้วน (shader, bake, props) รันใน node ได้ จึงพรีวิวเป็น PNG โดยไม่ต้องเปิดเบราว์เซอร์

## Code map
| File / module | Role in this feature |
|---|---|
| `src/terrain/palette.js` | ramp สีมืดหม่น, หมอก, สีพื้นหลัง |
| `src/terrain/shader.js` | `prepare(map)` (ระยะจากฝั่ง), `shadeAt()`, biome shaders, `dq()` dither |
| `src/terrain/bake.js` | `tileBounds`, `bakeRect`, `tileDirtyRect`, `CHUNK` |
| `src/terrain/props.js` | ต้นไม้ หิน และพุ่มไม้ที่วาดด้วย pixelfx |
| `src/scenes/TerrainLayer.js` | chunk textures และการ bake ใหม่บางส่วน |
| `tools/terrain-render.mjs`, `tools/props-render.mjs` | ภาพพรีวิว PNG |

## Deviations from design
ไม่มี (design.md อัปเดตตามแนวทาง pixel shader แล้ว D-007)

## History
- 2026-12-13: implemented.
