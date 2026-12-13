# Roads: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/roads.test.js` (`npm test`)
- [x] Villagers wear dirt paths near their town; dirt and stone are faster than ground (roads.test.js: `roads: villagers wear dirt paths…`)
- [x] Stone road costs stone per tile and stops when the stone runs out; no house on it; no road on another player's town (roads.test.js: `roads: the player lays stone road…`)
- [ ] Playtest: after 10 days the dirt paths read as paths between houses, not a brown blot

## How to check by hand
`npm run dev`, open `/?seed=3&size=128&fog=0`, run at 5x for a few days and look at the ground between houses.
Open the build menu, pick the stone road and drag across town: tiles shade green (red where they can't go), stone drops by the tiles laid.
