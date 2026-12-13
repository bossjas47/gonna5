# Hard times: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/events.test.js` (`npm test`)
- [x] A raid comes the night after the warning; the posse fights it off and a fallen bandit's loot goes back (events.test.js: `bandits: come the night after a warning…`)
- [x] No warning before the grace days; the morning roll warns afterwards (events.test.js: `bandits: the morning roll warns…`)
- [x] Townsfolk douse a fire; a fire left alone guts the building, which builders raise again (events.test.js: `fire: townsfolk run with buckets…`)
- [x] Fire jumps a one-tile alley (events.test.js: `fire: jumps the one-tile alley…`)
- [x] Plague spreads between nearby houses, slows the sick, ends with immunity (events.test.js: `plague: spreads…`)
- [x] Drought cuts field food; a flood drowns paddies and damages riverside buildings (events.test.js: `drought: fields give less…`)
- [x] Same hash on two runs of the same seed (events.test.js: `hard times are the same on every machine`)
- [ ] Playtest: a raid at night is seen in time (torches) and feels winnable with a few soldiers on the wall
- [ ] Playtest: after 40 days towns are still growing, not wiped out

## How to check by hand
`npm run dev`, open `/?seed=3&size=160&cities=3&fog=0`, run at 5x past day 4 and watch the toasts and the overview chips.
To force one in the console: `const E = await import('/src/rules/events.js'); const sc = game.scene.getScene('play');`
then `sc.me.raidTonight = true` (bandits at 22:00) or `E.startFire(sc.world, sc.me, sc.me.buildings.find((b) => b.type === 'house'))`.
