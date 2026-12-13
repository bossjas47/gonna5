# Seasons and weather: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/seasons.test.js` (`npm test`)
- [x] Seasons cycle spring → winter and into the next year; winter fields give the winter share (seasons.test.js: `seasons: spring, summer, autumn, winter…`)
- [x] Weather comes in spells, differs between towns, snows only in winter, rains never in winter, same for the same seed (seasons.test.js: `weather: comes in spells…`)
- [x] Snow slows walkers; houses burn firewood, a town without it is cold (seasons.test.js: `weather: snow slows walkers…`)
- [x] Same world hash on two runs into the first winter (seasons.test.js: `seasons and weather keep a room in step…`)
- [x] A flood needs a season that allows it (events.test.js: `drought: fields give less…`, on a spring day)
- [ ] Playtest: the first winter (day 18) is a worry but not a wipe-out; players see the autumn warning and stock up
- [ ] Playtest: rain and snow don't hide villagers on a phone

## How to check by hand
`npm run dev`, open `/?seed=3&size=160&cities=3&fog=0` and run at 5x: the top bar shows the season and weather; by day 18 the ground turns white.
To jump in the console: `const sc = game.scene.getScene('play'); sc.world.day = 20;` (winter) and watch the chunks re-bake.
