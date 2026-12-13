# Hard times: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Numbers, daily rolls, raid, bandit AI, fire, plague, drought, flood, `eventStats` | `src/rules/events.js` (`EVENTS`, `eventsEndOfDay`, `stepEvents`, `banditStep`, `banditFell`, `startFire`, `douse`, `fieldYield`, `sickSpeed`) |
| Hooks | `src/rules/city.js`: `createWorld({ hard })`, `bindEvents`, job `fire` (`sendFirefighter`, `harvest` → `douse`), walk and work × `sickSpeed`, field food × `fieldYield`, `finishBuilding` clears `ruinedBy`, `cityStats().events` |
| Bandits as a species | `src/rules/animals.js`: `SPECIES.bandit` (`raider`), `rallyPosse` for raiders, `stepAnimals` → `banditStep`, kill → `banditFell`; `src/rules/military.js` `watch()` shoots raiders; `src/rules/king.js` `kill()` |
| Away report | `src/rules/absence.js` `NOTE` keeps the five event types |
| Art | `src/art/villagers.js` `BANDIT` sheets (hunter build, black and oxblood tunic); `src/fx/house-fire.js` (pixelfx fire recipe `fire/_lib` `burn`); `src/art/icons.js` `fire`, `bandit`, `plague`, `drought`, `flood` |
| Scene | `src/scenes/PlayScene.js`: `syncBandit` (sheet, torch and halo in the DayNight light buffer), `syncHard` (tints `HARD_TINT`, one `house-fire` effect per burning building in sight), sick tint and fire job outfit in `syncPeople` |
| UI | `src/ui/ui.js` `hazards()` chips in the overview, `EVENT_ICONS` / `TOAST_TYPES`; `.hazards`, `.hz` in `src/ui/ui.css` |
