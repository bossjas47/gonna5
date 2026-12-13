# Roads: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Numbers, wear, decay, stone roads, `roadBlock`, `playerRoad`, `roadSpeed` | `src/rules/roads.js` (`ROADS`, `DIRT`, `STONE`, `map.road` Uint8Array, `world.wear` Map) |
| Hooks | `src/rules/city.js`: `tread` after each step, walk budget × `roadSpeed`, `roadsEndOfDay`, `occupy` clears dirt, `isBuildable` refuses stone, `buildMenu` row `road` |
| Command | `src/rules/commands.js`: `road` (city, tiles ≤ 200); `worldHash` counts `roadN` |
| Ground art | `src/terrain/shader.js`: `roadAt` (disc + strips to neighbours, fbm-ragged edge), `dirt`, `cobbles`; re-baked through `world.tileChanges` |
| Scene | `src/scenes/PlayScene.js`: `paintRoad` (line between pointer samples), `roadPaint` shading in `drawMarks`, sent on pointer up |
| Icon | `src/art/icons.js` `road`; `BUILD_ICON.road` in `src/ui/ui.js` |
