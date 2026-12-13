# Town management: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Numbers, `setTax`, `setPriority`, `festivalCost`, `festivalBlock`, `holdFestival`, `festivalMood` | `src/rules/city.js` (`GOVERN`; state on the town: `taxRate`, `priority`, `festivalDays`, `festivalReady`) |
| Priorities in job choice | `src/rules/city.js`: `jobScores` = `baseJobScores` × `priorityOf`; `chooseJob` drops stopped groups before the trait bonus |
| Stats | `cityStats().govern`: `tax`, `taxSteps`, `taxGold`, `taxMood`, `priority`, `festival` |
| Commands | `src/rules/commands.js`: `tax` (rate), `prio` (group, level), `fest` |
| Tab | `src/ui/ui.js` `govern()` in `RENDER`, `TABS` entry `govern`; `data-act` `tax:`, `prio:`, `fest` → `onGovern`; CSS `.govern` in `src/ui/ui.css` |
| Scene | `src/scenes/PlayScene.js`: `onGovern` → `exec({ ...cmd, city })`; `EVENT_FX.festival` (pixelfx `explosions/firework-burst`) |
| Icons | `src/art/icons.js` `festival`, `priority`; the tab uses `tax` |
