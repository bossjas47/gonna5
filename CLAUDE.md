# gonna5: เกม 2.5D isometric บนเว็บ

Phaser 4 (`phaser@^4.3`) + Vite, pixel art 480x270 scaled with `pixelArt: true`.
Effects come from pixelfx (`pixelfx` dependency, installed from github:patch-gg/pixelfx).

Design: [docs/GDD.md](docs/GDD.md) (RPG + medieval town-management god-sim). Feature notes in `docs/features/<slug>/design.md` own the numbers; keep them in sync after code changes (`gamedev:game-docs` skill).

## Skills (plugins in `.claude/settings.json`)

Start any game task with the `gamedev:router` skill, then load only what the task needs. The usual set here:

| Task | Skill |
|------|-------|
| scenes, loader, cameras, Phaser 3→4 traps | `gamedev:phaser-core` (always for engine code) |
| bodies, colliders, groups (if we move off the custom tile collision) | `gamedev:phaser-arcade-physics` |
| camera follow / deadzone | `gamedev:camera-systems` |
| juice: shake, hit-stop, tweens | `gamedev:game-feel` |
| HUD and menus | `gamedev:game-ui-ux` |
| sprites, tiles, art style | `gamedev:create-game-assets` |
| pixel VFX, sprite sheets | `pixelfx:pixelfx` |
| enemies / pathfinding on the grid | `gamedev:game-ai` |
| level layout, generation | `gamedev:level-design`, `gamedev:procedural-gen` |
| genre design (rpg, roguelike, tower-defense, …) | the matching `gamedev:<genre>` skill |
| save/load | `gamedev:save-systems` |
| FPS drops | `gamedev:performance-optimization` |
| ship to itch.io | `gamedev:itch-publish` |

Note: `phaser-core` was verified against Phaser 4.2.1; we run 4.3.x. Check any API it names against the
Phaser 4.3 changelog before relying on it.

## Layout

- `src/rules/` — game state and rules, **no Phaser import** (tested with `node --test`).
  - `iso.js`: `tileToWorld`, `worldToTile`, `isoDepth`. Tiles are 32x16, one z level = 8px.
  - `mapgen.js`: seeded map, tiles water/sand/grass/forest/stone/desert, trees, rocks, berry bushes, ore veins
    (`map.ore`: iron, silver, gold in stone tiles; `ORE_KINDS` is the table to extend). Maps of 256+ tiles are a continent
    (`generateWorld`, numbers in `WORLD`): ridge belts, 10% desert with oases, rivers in `map.river` (water, navigable).
    Smaller maps keep the old island (pixelfx `fbm`).
  - `path.js`: `astar()` on typed arrays with stamped `scratch(n)` buffers; never allocate map-sized arrays per search.
  - `fog.js`: per-town fog (`city.fog`, unseen/explored/visible), sight radii in `FOG`, remembered buildings (`knownBuildings`).
  - `city.js`: the city-development sim (villagers, jobs, construction, daily economy, levels) and `cityStats()` for UI;
    town management (`GOVERN`: tax, job-group priorities, festivals; commands `tax`, `prio`, `fest`). A town remembers work with
    nothing in reach (`NO_WORK_WAIT`): failed searches walk the whole radius, so never search again every tick.
  - `animals.js`: wild herds, pens (multi-tile buildings `w`/`h`), herding, hunting, riding, bears; bound to city.js via `bindAnimals()`.
  - `military.js`: smelter/smithy (ore → iron → tools or arms), daily gold upkeep, barracks that grow, draft/volunteers,
    units (squad 10, company 50, battalion 200) and orders (guard, patrol, scatter, hunt, wall watch); bound via `bindMilitary()`.
  - `naval.js`: sea (edge-connected water plus a 2-tile offshore ring), harbor and shipyard, the player's ship queue,
    villager crews, supplies, fishing, sea trade with other players' towns, troop landings, fleets and orders, cannons
    (only between players in `world.wars`); bound via `bindNaval()`. `createWorld({ cities })` founds several player towns.
  - `kingdom.js`: AI for other players' towns (army, ships, buying with gold), relations between players, war and peace,
    expeditions that plunder, tribute; the diplomacy tab's data (`diplomacyStats`, `foreignStats`); bound via `bindKingdom()`.
    `createWorld({ ai: false })` turns it off.
  - `colony.js`: colonies (a capital of level 2 with 80 people founds a village of the same player), tribute, loyalty,
    uprising (rebels fight loyal soldiers; unchecked, the village breaks away as a new player); bound via `bindColony()`.
    The player's build menu (`playerBuild`, `placeBlock`, `buildMenu`, `setAutoBuild`) is in city.js.
  - `king.js`: each player's king (7 races in `RACES`, numbers in `KING`), ARPG sword combat, skills, levels, respawn; `kingStats()` for the HUD.
  - `races.js`: race numbers: skill slots (`SLOTS`), traits (`TRAITS`), the element wheel ±15% (`ELEMENTS`), statuses (`STATUS`), the four-skill kit per race (`KITS`, `kitOf`); `human` is now `giant`.
  - `skills.js`: what race skills do: aimed casts, bolts (`world.kshots`), zones (`world.kzones`), channels, statuses (`o.st`), corpses, allies (skeletons, clones), bursts for the scene (`world.booms`).
  - `hunter.js`: the hunter system around a king: ranks E–S (`RANKS`), five stats and points (`HUNTER`), mana, buff sums (`bsum`), the daily quest (`DAILY`).
  - `dungeon.js`: gates (`world.portals`; `world.gates` is the city-gate tile set) leading to dungeons on their own grids (`world.dungeons`, `k.dg`),
    the daily quest's penalty zone, gates that break and send monsters (species `mob` in `world.animals`) at the town; numbers in `GATE`, `PENALTY`.
  - `monsters.js`: monster kinds and bosses (`MOBS`, growth per level in `MOB`, `POOL` and `BOSS` per rank).
  - `roads.js`: dirt paths worn by villagers' steps and stone roads the player drags (`map.road`, numbers in `ROADS`), faster walking; bound via `bindRoads()`.
  - `events.js`: hard times (numbers in `EVENTS`): bandit raids at night (species `bandit` in `world.animals`), fires that spread between wooden
    buildings (the `fire` job douses them), plague, drought, flood; `eventStats()` for the UI. `createWorld({ hard: false })` turns them off.
  - `seasons.js`: 4 seasons of `SEASONS.days` days and per-town weather, both pure functions of (seed, day, town) (no state, no world RNG);
    field food, winter firewood, walking in snow, and the season's odds for events.js.
  - `absence.js`: a player who leaves an online room (`away`) hands their towns to the kingdom AI (no wars), and on `back` gets a report of what changed.
  - `commands.js`: every world-changing action as a command (`applyCommand`) with ownership checks, and `worldHash`. Online it is the only way
    to change the world (lockstep): rules must stay deterministic and use only exactly-rounded math (`dist` from iso.js; no hypot, sin, cos, pow).
  - `rng.js`, `names.js`: deterministic RNG and generated names. Never use `Math.random` in rules.
- `src/terrain/` — pixelfx-painted ground (per-pixel shader `shader.js`, `bake.js`, dark `palette.js`, `fastnoise.js` = bit-identical faster copies of the pixelfx noise) and props
  (`props.js`: trees, rocks, ore-vein boulders, bushes). Pure JS: preview with `npm run terrain:render -- <seed>` / `npm run props:render`
  (PNGs in `records/terrain/`), then look and refine before touching the game.
- `src/art/buildings.js` — buildings painted with pixelfx as iso pixel shaders (faces mapped back to u/v/z,
  per-face textures); the town hall per town level (5 tiers, each taller) is `src/art/castle.js`. Houses, market, storehouse and church get finer art with town level (`src/art/tiers.js`, `tierOf`; shared ray-traced parts in `src/art/solids.js`).
  Preview on terrain: `npm run buildings:render` (`HALLS=1` for the hall tiers; `TIERS=1` for the building tiers; `CAMP=1` for the barracks tiers (tents, palisade fort, stone fort); `ARMY=1` for smelter, smithy and barracks; `CROP='{"x":-90,"y":120,"w":150,"h":110}' ZOOM=6`).
- `src/art/villagers.js` — villagers painted with pixelfx: posed skeleton per frame, outfit and tool per job, leader cloak.
  Sheets of 2 views x 15 frames (idle, walk x4, work x2, carry x4, swim x4), 16x20, feet at (8, 18). Preview: `npm run villagers:render`
  (`VARIANTS='0,3' ZOOM=8`; `KINGS=1` for the 7 race kings: `makeKings`, `kingPortrait`). Gate monsters are the same skeleton (`MOB_LOOK`, `makeMobs`); preview `npm run monsters:render`.
- `src/art/dungeon.js` — dungeon floor and wall blocks, portal palettes by rank.
- `src/art/animals.js` — cow, horse, sheep, goat, pig, bear painted as one parametric quadruped, 26x22, feet at (13, 20),
  columns idle, walk x4, graze, rear; young at 0.65. Pens are `makePens()` in buildings.js. Preview: `npm run animals:render`.
- `src/art/ships.js` — boat, fishing boat, merchant ship and warship painted as one parametric hull with masts and sails,
  2 columns (flag and sails stir), facing right (flip for left), origin at the waterline. Preview: `npm run ships:render`.
  Harbor, shipyard and the pier on their dock tile are in buildings.js (`NAVY=1 npm run buildings:render`); the rice paddy on a river: `RIVER=1`.
- `src/art/lights.js`, `src/art/torches.js` — night lights (torch post, flame, halo) and the sky grade by hour; preview
  `npm run daynight:render` (`HOURS='6,9,13,18.5,21,0'`).
- `src/scenes/` — `WeatherLayer` (rain, snow, lightning over the view; dims `DayNight.weather`), `DayNight` (graded main camera + unfiltered light camera; create it first, pass lights to
  `dayNight.light(go)`), `TerrainLayer` (streams chunks of explored land around the camera within a frame budget, partial re-bake on tile change), `FogLayer` (low-res fog canvas over the view), `DungeonView` (portals, the dungeon a king is in drawn past the map's edge, monsters, damage numbers, skill fx), `Minimap` (draws the fogged world into the UI's minimap canvas; tap/drag jumps the camera, 5 zooms), `BootScene` (hands over to play), `PlayScene` (map, buildings, villagers, territory, camera
  drag/zoom, pixelfx effects on sim events).
- `src/art/icons.js` — UI icons: 10x10 pixel maps painted with pixelfx into 12x12 icons with an outline, shown at 2x
  as CSS classes `.i-<name>`. No emoji in the UI. Preview: `npm run icons:render`.
- `src/audio/sfx.js` — every sound synthesized with WebAudio (no sound files): buses, hammer, saw, chatter babble, water lapping, creak, bell, cannon,
  splash. `src/scenes/SoundScape.js` picks sounds from what is on screen (level and pan from the camera); sounds fire on animation frames.
- `src/net/session.js` — the online room on the client: WebSocket, replay of the room log, live turns, hashes.
- `server/` — the room server: `room-core.js` (turns, players, log; no Cloudflare), `worker.js` (Cloudflare Worker + Room and Accounts Durable Objects).
- `src/ui/` — login and room screen (`login.js`), king HUD (`kinghud.js`), and the HTML overlay: top bar (day, clock, speed), event toasts, city panel docked at the bottom (icon tabs:
  overview, resources, leader, log; cells are icon + number, names in tap/hover tooltips).
- `src/fx/FxLayer.js` — runs pixelfx effects in world space (pans/zooms with the camera).
  `this.fx.spawn(mod, { x, y, ...options })` with `import * as mod from 'pixelfx/fx/<category>/<name>'`.
  Game-made effects in the same format sit beside it (`src/fx/house-fire.js`, a burning roof on pixelfx's fire recipe; `src/fx/swim-stroke.js`, rings and beads of a swimmer's stroke).

## Rules of thumb

- Every grid object sets `setDepth(isoDepth(tx, ty, z))`; floors sit below everything.
- Keep logic in `src/rules/`; scenes only read state, draw it and pass input. UI reads `cityStats()` only.
- All art is painted in code with pixelfx (`src/terrain/`, `src/art/`); there are no image files. Origins: tiles at the
  diamond's top vertex, buildings and props at their tile centre, actors at the feet.
- Buildings block movement (`world.occ`); never place one under a villager, and re-path anyone whose route crosses it.

## Commands

- `npm run dev` — dev server (http://localhost:5173)
- `npm test` — rules tests
- `npm run build` — production build to `dist/`
- `npm run smoke -- <url>` — headless Playwright check of a running server; writes `smoke.png`
  (`SMOKE_SIZE=390x844` for a phone, `SMOKE_WAIT=ms`, `SMOKE_OUT=path`). `?seed=N` in the URL fixes the map; `?size=N` the map size (default 2000; under 256 the old island);
  `?cities=N` the player towns (default 7 on big maps, else 2); `?fog=0` turns fog off.
- `npx wrangler dev --port 8787 --local` — the room server locally (after `npm run build`; serves `dist` too). `npm run dev` proxies `/api` to it.
- `npm run deploy` — build and deploy the game and room server to Cloudflare (Worker `gonna5`; game files inlined, see docs/features/multiplayer/implementation.md).
  A URL with `?seed`, `?size`, `?cities` or `?offline` skips the login screen and plays offline.
- `npm run world:render -- <seed> [size] [towns]` — top-down PNG of a whole world in `records/terrain/world-<seed>.png`
- `npm run hunter:balance` — a king at each level against a room of a gate of his rank (HP lost, deaths)
- `npm run fx:list -- <words>` — search pixelfx effects
- `npm run fx:render -- <category/name> [--opts '{...}']` — render a contact sheet to
  `node_modules/pixelfx/records/<category>/<name>/contact.png` (open the PNG to look at it).
  For new or heavily edited effects, follow the pixelfx skill's draft → render → look → refine loop
  in a separate checkout (`git clone https://github.com/patch-gg/pixelfx`).
