# Races: implementation

**Updated:** 2026-12-14 · [Design](design.md) · [Testing](testing.md)

R1 (the kings) is built. R2 (city bonuses, special buildings and soldiers) and R3 (looks) are not.

| Piece | Where |
|---|---|
| Numbers: slots, traits, elements, statuses, kits | `src/rules/races.js` (`RACE_ORDER`, `SLOTS`, `TRAITS`, `ELEMENTS`, `elementMult`, `STATUS`, `DASH`, `KITS`, `kitOf`, `slowMul`) |
| What skills do: aimed casts, bolts (`world.kshots`), zones (`world.kzones`), channels, statuses (`o.st`), corpses (`world.corpses`), allies (`world.allies`), bursts for the scene (`world.booms`) | `src/rules/skills.js` (`cast`, `afflict`, `chill`, `stun`, `knock`, `stepShots`, `stepZones`, `stepStatuses`, `stepCorpses`, `stepAllies`) |
| Damage pipeline (crit or ambush → element → curse → shatter; then leech and the trait on hit; on a kill corpse, soul mana, rise, demon heal and fury, fire burst) | `src/rules/king.js` `damage`; `hurtKing` (taken, reflect, thorns, dragon blood); `castSkill(k, slot, ax, ay)`; `stepKing` (buffs, auras, end bursts, channels, stun, hiding, giant third swing, wyrm breath) |
| Buff sums | `src/rules/hunter.js` `bsum(k, field)`; `k.buffs[key]` time left, `k.bfx[key]` what it gives |
| Tick order | `city.js`: kings → shots → zones → allies → dungeons → statuses → corpses → fog |
| Elsewhere | `dungeon.js` (hidden kings, blind misses, slowed monsters); `animals.js` (slow and stun on animals); `military.js` (element multipliers for soldiers) |
| Commands | `commands.js`: `kcast {slot, ax, ay}`; `join` maps `human` to `giant` (`raceKey`); `worldHash` covers allies, zones and shots |
| HUD | `src/ui/kinghud.js`: drag a skill button to aim (`aim`, `cast(slot, dir)`), buff row, trait and elements in the status window |
| Scene | `PlayScene.js`: `castAt`, `aimTile` (screen drag or mouse to a tile point), `drawAim`, king scale and status/buff tints; `DungeonView.js`: `syncSkills` (zones, corpses, bolts, channels, bursts), `syncAllies`, `skillFx`, `statusTint`, `RACE_FX`, `RACE_SCALE` |
| Art | `src/art/icons.js` (27 race skill icons); `src/art/villagers.js` (`giant` king look) |
| Balance | `tools/hunter-balance.mjs` (`RACES=`, `LEVELS=`) |
