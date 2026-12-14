# Hunter system: implementation

**Updated:** 2026-12-14 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Stats, ranks, skills, daily quest numbers | `src/rules/hunter.js` (`HUNTER`, `RANKS`, `DAILY`, `skillsAt`, `bsum`, `statsOf`, `addStat`, `newDaily`, `dailyTick`) |
| Combat with stats, crits, skills, levels, quest reward, penalty at midnight | `src/rules/king.js` (`hit`, `blow` → `world.blows`, `gainXp`, `castSkill`/`useSkill`, `spendPoint`, `kingsEndOfDay`, `kingStats`) |
| Race skills | see [races implementation](../races/implementation.md) |
| Monsters | `src/rules/monsters.js` (`MOB`, `MOBS`, `POOL`, `BOSS`, `makeMob`) |
| Gates, dungeons, penalty zone, break-outs | `src/rules/dungeon.js` (`world.portals`, `world.dungeons`; `dungeonEndOfDay`, `openGate`, `makeDungeon`, `makeArena`, `useGate`, `stepDungeons`, `outsideStep`) |
| Hooks | `city.js` (`stepDungeons` after kings, midnight hooks, `bindDungeon`); `animals.js` (species `mob` → `K.mobStep`, `K.mobFell`); `military.js` (`onKing`); `fog.js` (no light from kings inside, `sightBonus`) |
| Commands | `commands.js`: `kcast` {slot, ax, ay}, `kstat` {stat}, `kgate`; `worldHash` covers mana, points, dungeons and their monsters |
| Art | `src/art/villagers.js` (`MOB_LOOK`, `makeMobs`, `mobSheetKey`), `src/art/animals.js` (wolf), `src/art/dungeon.js` (floor, walls, portal palettes), `src/art/icons.js` (skill icons); preview `npm run monsters:render` |
| Scene | `src/scenes/DungeonView.js` (portals, the dungeon drawn at x + `map.w` + 96 tiles, monsters, telegraphs, shots, damage numbers, skill fx); `PlayScene.js` (keys 1–5, E, C; night and no fog inside); `Minimap.js` (gate dots) |
| HUD | `src/ui/kinghud.js`, `src/ui/kinghud.css`; `[ระบบ]` toasts in `ui.js`/`ui.css` |
| Balance | `tools/hunter-balance.mjs` (`npm run hunter:balance`) |

A king inside a dungeon has `k.dg` set and dungeon-local `x`/`y`; `k.out` is where he comes back. Only dungeons with a king
inside are simulated. The dungeon layout comes from the gate's own seed, so every machine builds the same one.
