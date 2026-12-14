# Kings: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Races, numbers, combat, levels, respawn, `kingStats` | `src/rules/king.js` (`RACES`, `KING`, `crownKing`, `steerKing`, `stepKings`, `hurtKing`) |
| Hooks | `src/rules/city.js` (`world.kings`, `stepKings` after animals), `military.js` (soldiers target kings), `fog.js` (`FOG.king`) |
| Commands | `src/rules/commands.js`: `kin` (mx, my, atk, fx, fy); `ksk` (the old race skills) answers with a reason and changes nothing; skills, stats and gates (`kcast`, `kstat`, `kgate`) are in [hunter-system](../hunter-system/implementation.md) |
| Art | `src/art/villagers.js`: `KING_LOOK`, `kingHead`, `wings`, `makeKings`, `kingSheetKey`, `kingPortrait`; preview `KINGS=1 npm run villagers:render` |
| Scene | `src/scenes/PlayScene.js`: `setKingMode`, `kingInput`, `syncKings` (smoothing, frames, HP bar, camera, sword slash) |
| HUD | `src/ui/kinghud.js`, `src/ui/kinghud.css`; the crown button `onKing` in `src/ui/ui.js` |

Offline, `PlayScene.init` crowns the first town's king with the login screen's name and race.
