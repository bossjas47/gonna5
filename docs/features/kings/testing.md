# Kings: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/king.test.js` (`npm test`)
- [x] Each joining player gets a king of the chosen race (king.test.js: `join: each player gets a town and a king…`)
- [x] The king walks with input, kills a wild animal for meat and XP; a skill goes on cooldown and refuses a recast (king.test.js: `king: walks with input…`)
- [x] Rebels kill the king; he rises at his hall (king.test.js: `fighting: rebels … a fallen king rises at his hall`)
- [x] A king at war kills enemy soldiers and gains XP (king.test.js: `fighting: a king at war cuts down enemy soldiers…`)
- [ ] Playtest: each race's two skills feel distinct and fair in a 1v1 at equal level

## How to check by hand
`npm run dev`, open `/?seed=3&size=128&fog=0`, press K, walk with WASD, click to swing, 1 and 2 for skills.
