# Multiplayer rooms: testing

**Updated:** 2026-12-13 · [Design](design.md) · [Implementation](implementation.md)

`tests/room.test.js`, `tests/king.test.js` (`npm test`)
- [x] Room codes and names are checked (room.test.js: `room: codes and names are checked`)
- [x] First player is host; commands are stamped and batched into turns; no one, not even the host, can change the speed (room.test.js: `room: players join in order…`)
- [x] Commands over the rate are dropped; differing hashes are a desync (room.test.js: `room: commands over the rate are dropped…`)
- [x] A late joiner replaying the log gets the same `worldHash` (room.test.js: `room: a late joiner who replays the log…`)
- [x] Two machines applying the same commands stay identical (king.test.js: `lockstep: two machines…`)
- [x] Each joining player gets a town and a king; a second join is a no-op (king.test.js: `join: each player gets a town…`)
- [x] Leaving pushes one `away`, coming back one `back` (roads.test.js: `room: leaving hands the towns to the AI…`)
- [x] Away: the AI takes the towns; back: a report with before/now, births, deaths, builds (roads.test.js: `away: the town AI takes a leaving player’s towns…`)
- [x] The AI never declares war for an absent player, though a sim town in its place would (roads.test.js: `away: the town AI never starts a war…`)
- [x] A client that resumes from its last turn ends with the same `worldHash` (room.test.js: `room: a client that drops and resumes…`)
- [x] Socket closed, 15 s offline, page reload: back in the room, checksums match the other player; cancel and log out work (manual Playwright run against `wrangler dev`, 2026-12-13)
- [ ] Two browsers on a deployed room for 30+ minutes with no desync warning
- [ ] Replay time of a room several hours old

## How to check by hand
`npm run build && npx wrangler dev --port 8787 --local`, open http://localhost:8787 in two windows, log in with different names and
the same room code. Both see each other's towns and kings at the same positions; the third window that joins later replays first.
Close one window, play on in the other for a day, open the first again: the "while you were away" report shows.
