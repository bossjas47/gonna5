# Multiplayer rooms: implementation

**Updated:** 2026-12-13 · [Design](design.md) · [Testing](testing.md)

| Piece | Where |
|---|---|
| Commands, ownership checks, `worldHash` | `src/rules/commands.js` (`applyCommand`, `worldHash`) |
| Town founded on join, exact sim steps | `src/rules/city.js`: `foundPlayerTown`, `stepTicks` |
| Room core: players, host, turns, rate limit, log, hashes | `server/room-core.js` (`ROOM`, `RoomCore`, `roomCode`, `playerName`) |
| Cloudflare Worker: assets, `/api/ws?room=`, Room and Accounts Durable Objects | `server/worker.js`, `wrangler.jsonc` |
| Client session: WebSocket, replay, live turns, hashes, reconnect | `src/net/session.js` (`joinRoom`, `Session.connect`, `dropped`, `pump`) |
| Login and room screen | `src/ui/login.js`, `src/ui/login.css`; `src/scenes/BootScene.js` shows it unless the URL names a map |
| Away and back: AI hand-over, report | `src/rules/absence.js` (`goAway`, `comeBack`, `isAway`); `kingdom.js` skips `campaign` and new wars/gifts when away; `room-core.js` `leave`/`join` push `away`/`back`; report card `showReport` in `src/ui/ui.js` |
| Scene | `src/scenes/PlayScene.js`: `exec(cmd)` (offline applies at once, online sends), `result()`, `bindNet()`, `update()` pumps turns |

Protocol: client `{t:'hello', name, pass | token, race, since}`, then `{t:'cmd', cmd}`, `{t:'hash', n, h}`; server `{t:'welcome', since, token?}` (log after `since`; `RoomCore.resumeFrom`), `{t:'log', c}` parts
(under 1 MiB each), `{t:'ready', turn}`, `{t:'T', n, c}` every turn, `{t:'players'}`, `{t:'desync'}`, `{t:'err', why, soft?, relogin?, kicked?}`.
Accounts DO: `POST /auth` (password, issues a token) and `POST /token`; tokens stored as `k:<sha256>`.
Room storage: `meta` plus the log in chunks `log:i` of 1000 turns.

Run locally: `npm run build && npx wrangler dev --port 8787 --local`, open http://localhost:8787. `npm run dev` proxies `/api` to 8787.
`?server=host:port` points the client at another server.

Deploy: `npm run deploy` (build, inline `dist/` into the Worker with `tools/inline-dist.mjs`, `wrangler deploy -c wrangler.inline.jsonc`).
The inlined build exists because the asset upload's own token does not pass through every proxy; where it does,
`npx wrangler deploy` with `wrangler.jsonc` serves `dist/` through the assets binding instead. Live: https://gonna5.babkoral1.workers.dev
