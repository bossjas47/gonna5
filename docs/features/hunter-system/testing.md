# Hunter system: testing

**Updated:** 2026-12-14 · [Design](design.md) · [Implementation](implementation.md)

`tests/hunter.test.js` (`npm test`)
- [x] A new king has five stats with his race's lean, rank E, full mana; a point raises HP at once (hunter.test.js: `hunter: a new king has five stats…`)
- [x] Ranks follow level; level-ups past a rank or a skill level post system messages (hunter.test.js: `hunter: ranks by level…`)
- [x] Skills are locked until their level, cost mana, go on cooldown; dash moves him and blocks damage (hunter.test.js: `skills: locked until their level…`)
- [x] A giant's stomp hits every foe around him (hunter.test.js: `skills: a giant stomp strikes every foe around him`)
- [x] Daily quest counts walking, swings and kills; done gives points and a heal; unfinished after playing sends him to the penalty zone, which he cannot leave and leaves after 45 s (hunter.test.js: `daily quest: …`)
- [x] Over 6 ranks × 30 seeds every dungeon room is reachable, the boss is in its room, the exit by the spawn (hunter.test.js: `dungeons: every room is reachable… (sweep)`)
- [x] A gate opens near the town; inside, monsters come at the king; the boss falls, gold goes to the town, he steps out (hunter.test.js: `gates: one opens near the town…`)
- [x] A gate left too long breaks and its monsters march closer to the town (hunter.test.js: `gates: left too long…`)
- [x] Kings in a dungeon with skills and stats replay to the same hash on two machines (hunter.test.js: `lockstep: kings in a dungeon…`)
- [ ] Playtest: rank E at level 1 feels hard but fair; each new rank's first gate is a step up

## How to check by hand
`npm run dev`, open `/?seed=3&size=160&cities=3`, press K. Wait for a midnight (or speed up) until `[ระบบ] ประตูมิติ…` shows,
walk to the portal, press E. Keys 1–5 cast, C opens the status window. `npm run hunter:balance` prints the balance table.
