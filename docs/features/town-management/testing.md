# Town management: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/govern.test.js` (`npm test`)
- [x] Tax snaps to a rate on offer; 30% gives more gold and less happiness than 10% (govern.test.js: `tax snaps to a rate on offer…`)
- [x] A stopped group gets nobody; a high one gets more hands (govern.test.js: `a stopped job group gets nobody…`)
- [x] A stopped group stays stopped for villagers whose trait likes it (govern.test.js: `a stopped job stays stopped…`)
- [x] Festival cost, happiness lift and cooldown (govern.test.js: `a festival costs gold…`)
- [x] Commands cannot change another player's town (govern.test.js: `management commands only touch…`)
- [ ] Playtest: the tab reads at a glance on a phone; a festival feels worth its gold

## How to check by hand
`npm run dev`, open `/?seed=3&size=160&cities=3`, tap the town hall, open the bag tab (บริหาร).
Raise the tax and watch the gold and happiness cells; set wood to หยุด and see the woodcutter count drop to 0 in the overview;
hold a festival and look for fireworks over the hall.
