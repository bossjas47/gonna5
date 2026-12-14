# Races: testing

**Updated:** 2026-12-14 · [Design](design.md) · [Implementation](implementation.md)

`tests/races.test.js` (`npm test`)
- [x] Every race has dash plus four skills at levels 4, 10, 18, 28 with the slot budget (races.test.js: `races: seven races; every kit is dash plus four…`)
- [x] The element wheel gives ×1.15 one way and ×0.85 the other (races.test.js: `elements: each race beats the next by 15%…`)
- [x] Ice chills, freezes at three stacks and shatters for more (races.test.js: `ice: blows chill and slow; three stacks freeze…`)
- [x] Fire burns over time; the ice lance pierces a line of foes (races.test.js: `fire: blows burn over time; the ice lance pierces…`)
- [x] The giant knocks on his third swing; stomp stuns all around (races.test.js: `giant: every third swing knocks back…`)
- [x] Shadow ambush hits harder after 3 s out of combat; standing still hides him (races.test.js: `shadow: an ambush crit after quiet…`)
- [x] Raise needs corpses; skeleton kills count for the king (races.test.js: `necromancer: raising needs corpses…`)
- [x] Dragon blood triggers under 30% HP; demon leech heals (races.test.js: `dragon: dragon blood surges below 30%; demon: leech…`)
- [x] Every skill of every race replays to the same world hash (races.test.js: `every skill of every race goes off at level 30…`)
- [x] A necromancer's bound skeleton walks with him from the start, follows him through a gate and stands up again after 5 s (races.test.js: `necromancer: a bound skeleton walks with him…`)
- [ ] Balance: every race within ±20% of the average HP lost (`npm run hunter:balance`: necro 23% against 15–20% for the rest, the band's top is about 22.6%)
- [ ] Playtest: drag-to-aim feels right on a phone; each race plays differently

## How to check by hand
`npm run dev`, open `/?seed=7&size=200&cities=2`, press K, open a gate (wait for one or use the console) and press E.
Drag a skill button away from it to aim, release to cast; a tap casts at the nearest foe. Keys 1–5 aim at the mouse.
C shows the race trait and its strong and weak elements.
