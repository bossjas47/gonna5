# Colonies: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Numbers, founding, tribute, loyalty, uprising, break-away, panel data | `src/rules/colony.js` (`COLONY`, `foundColony`, `colonyEndOfDay`, `stepUprising`, `setTribute`, `aidColony`, `colonyStats`) |
| Hooks into the town sim | `src/rules/city.js`: `bindColony(...)`, `colonyEndOfDay` after `kingdomEndOfDay`, `stepUprising` in the plan step, `tributeMood` in happiness, `planConstruction` skips a town in revolt, `cityStats().colony` |
| Rebels | `src/rules/military.js`: `rise()` (villager → rebel soldier), `foeOf()` (rebels vs loyal soldiers of the same player), `world.unrest` lets `engage` run outside wars, attack order on a colony in revolt marches and fights instead of raiding |
| Shared fog | `src/rules/fog.js`: `fog.owner`; `updateFog` lights from every town sharing the fog object; only the owner steps it |
| Diplomacy | `src/rules/kingdom.js`: towns with a `parent` have no governor or relations of their own |
| UI | `src/ui/ui.js`: `colonyCard`, `colonyRows`, `loyaltyBar`, `rateButtons`; actions `tribute:id:rate`, `aid:id` → `onDiplo` |
| Scene | `src/scenes/PlayScene.js`: `diplo('tribute'|'aid')`, the attack picker lists our colonies in revolt |

State on a colony: `parent` (capital id), `loyalty`, `tribute`, `nextTribute`, `paid`, `uprising { start, until, rebels }`.
State on a rebel: `v.rebel = colony.id`, `v.soldier = true`, scatter order around the hall.
