# Colonies: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/colony.test.js` (`npm test`)
- [x] A big enough capital founds a colony of the same player, 30–90 tiles out, sharing its fog (colony.test.js: `colony: settlers found a village of the same player…`)
- [x] Tribute takes the rate's share of the surplus; the rate is settable; aid raises loyalty (colony.test.js: `colony: settlers found a village…`)
- [x] Low loyalty with no troops ends in a break-away as a new player (colony.test.js: `uprising: unhappy colonists rise up…`)
- [x] Capital soldiers sent with the attack order crush the revolt; loyalty resets to 50 (colony.test.js: `uprising: soldiers sent from the capital put it down…`)
- [ ] Playtest: a colony appears by day ~20 on the default map and its loyalty reads clearly in the diplomacy tab

## How to check by hand
`npm run dev`, then in the console: `const C = await import('/src/rules/colony.js'); const sc = game.scene.getScene('play'); sc.world.cities[0].level = 2; C.foundColony(sc.world, sc.world.cities[0])` and open the diplomacy tab.
