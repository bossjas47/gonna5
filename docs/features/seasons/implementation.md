# Seasons and weather: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Numbers, `seasonOf`, `wetness` (hashed value noise over days), `weatherOf`, `weatherToday` (cached per town per day), `seasonField`, `weatherWalk`, `seasonEndOfDay` (firewood, mood, season news), `seasonStats` | `src/rules/seasons.js` (`SEASONS`, `WEATHER`) |
| Hooks | `src/rules/city.js`: field food × `seasonField`, walk × `weatherWalk`, happiness + `seasonEndOfDay`, `cityStats().season`; `src/rules/events.js`: plague, drought, flood and lightning chances, rain ends drought, wet days damp fires |
| Ground | `src/terrain/shader.js` `LOOK` / `ctx.look` (`grass`, `forest` by season, snow drifts, shore ice), `src/terrain/palette.js` (`grassSpring`, `grassAutumn`, `leaves`, `flowers`, `snow`, `ice`); `src/scenes/TerrainLayer.js` `setLook` re-bakes chunks in view behind the old picture |
| Props and roofs | `src/terrain/props.js` `makeProps(look)` (oak by season, `bareOak`, `snowCap`); PlayScene `makePropTextures(look)` repaints the same canvases, `snowBuildings(look)` |
| Weather on screen | `src/scenes/WeatherLayer.js` (rain, snow, bolts, flash) → `DayNight.weather` dims the sky grade; PlayScene `seasonLook`, `weatherCity` |
| UI | `src/ui/ui.js` `setSky` (season chip in the top bar), toasts `season` / `cold`; icons `spring`, `summer`, `autumn`, `winter`, `leaf`, `cloud`, `rain`, `storm`, `snow` in `src/art/icons.js` |
| Previews | `LOOK='{"season":3,"snow":0.75}' npm run terrain:render -- 4` · `LOOK=... npm run props:render` |
