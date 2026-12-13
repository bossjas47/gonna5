import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomCore, ROOM, roomCode, playerName } from '../server/room-core.js';
import { createWorld, stepTicks } from '../src/rules/city.js';
import { applyCommand, worldHash } from '../src/rules/commands.js';

test('room: codes and names are checked', () => {
  assert.equal(roomCode(' abc-12 '), 'ABC-12');
  assert.equal(roomCode('ab'), null);
  assert.equal(roomCode('a b c'), null);
  assert.equal(playerName('  Aria  '), 'Aria');
  assert.equal(playerName('<b>'), null);
});

test('room: players join in order, the first is the host, commands are stamped and batched into turns', () => {
  const r = new RoomCore('ABC', null, 42);
  assert.deepEqual(r.join('Aria', 'ice'), { p: 0 });
  assert.deepEqual(r.join('Bram', 'fire'), { p: 1 });
  assert.deepEqual(r.join('Aria', 'ice'), { p: 0 }, 'coming back keeps the number');
  assert.equal(r.host, 'Aria');
  const t1 = r.tick();
  assert.deepEqual(t1.c.map((c) => [c.c, c.p]), [['join', 0], ['join', 1]]);
  assert.equal(r.command('Aria', { c: 'speed', s: 5 }), 'คำสั่งไม่ถูกต้อง', 'no speed online, not even for the host');
  assert.equal(r.command('Bram', { c: 'kin', mx: 1, my: 0, p: 0 }), '');
  assert.equal(r.command('Bram', { c: 'join' }), 'คำสั่งไม่ถูกต้อง');
  const t2 = r.tick();
  assert.deepEqual(t2.c, [{ c: 'kin', mx: 1, my: 0, p: 1 }], 'the player number is the sender’s, whatever they claim');
  r.tick();
  assert.deepEqual(r.log.map((e) => e.n), [1, 2], 'only turns with commands are logged');
  for (let i = 0; i < ROOM.maxPlayers - 2; i++) r.join(`P${i}`, 'human');
  assert.match(r.join('Late', 'human').why, /เต็ม/);
});

test('room: commands over the rate are dropped; hashes from two clients catch a desync', () => {
  const r = new RoomCore('ABC', null, 1);
  r.join('A', 'ice');
  let dropped = 0;
  for (let i = 0; i < ROOM.rate + 5; i++) if (r.command('A', { c: 'kin', mx: 0, my: 0 }, 1000)) dropped++;
  assert.equal(dropped, 5);
  assert.equal(r.hash('A', 50, 123), '');
  assert.equal(r.hash('B', 50, 123), '');
  assert.equal(r.hash('A', 100, 1), '');
  assert.equal(r.hash('B', 100, 2), 'desync');
});

test('room: a late joiner who replays the log gets the same world as one who played along', () => {
  const r = new RoomCore('ABC', null, 7);
  const live = createWorld({ seed: r.seed, w: 96, h: 96, cities: 0, ai: false });
  live.speed = 1;
  const play = (w, msg) => { for (const c of msg.c) applyCommand(w, c); stepTicks(w, w.speed); };
  r.join('A', 'dragon');
  for (let t = 0; t < 300; t++) {
    if (t === 100) r.join('B', 'necro');
    if (t === 150) r.command('A', { c: 'kin', mx: 0, my: 1, atk: true }, t * 100);
    play(live, r.tick());
  }
  // B reconnects: welcome, the log, ready
  const late = createWorld({ seed: r.seed, w: 96, h: 96, cities: 0, ai: false });
  late.speed = 1;
  const msgs = r.logMessages(100);
  assert.ok(msgs.length > 2, 'the log came in parts');
  const byTurn = new Map(msgs.filter((m) => m.t === 'log').flatMap((m) => m.c).map((e) => [e.n, e.c]));
  const { turn } = msgs.at(-1);
  for (let n = 1; n <= turn; n++) play(late, { c: byTurn.get(n) ?? [] });
  assert.equal(worldHash(late), worldHash(live));
  assert.equal(late.cities.length, 2);
});

test('room: a client that drops and resumes from its last turn ends up with the same world', () => {
  const r = new RoomCore('ABC', null, 9);
  const mk = () => { const w = createWorld({ seed: r.seed, w: 96, h: 96, cities: 0, ai: false }); w.speed = 1; return w; };
  const live = mk(), b = mk();
  const play = (w, msg) => { for (const c of msg.c) applyCommand(w, c); stepTicks(w, w.speed); };
  r.join('A', 'dragon');
  r.join('B', 'fire');
  let bTurn = 0;
  for (let t = 0; t < 200; t++) {
    if (t === 120) r.leave('B'); // B's line drops: it keeps its world at turn 120
    if (t === 150) r.command('A', { c: 'kin', mx: 1, my: 0, atk: false }, t * 100);
    if (t === 180) r.join('B', 'fire');
    const m = r.tick();
    play(live, m);
    if (t < 120) { play(b, m); bTurn = m.n; }
  }
  const since = r.resumeFrom(bTurn);
  assert.equal(since, 120);
  assert.equal(r.resumeFrom(r.turn + 5), 0, 'a turn the room never reached means a full rebuild');
  assert.equal(r.resumeFrom(0), 0);
  assert.equal(r.welcome('B', since).since, 120);
  const msgs = r.logMessages(undefined, since);
  const entries = msgs.filter((m) => m.t === 'log').flatMap((m) => m.c);
  assert.ok(entries.every((e) => e.n > since), 'only the turns after since');
  assert.ok(entries.some((e) => e.c.some((c) => c.c === 'away')) && entries.some((e) => e.c.some((c) => c.c === 'back')));
  const byTurn = new Map(entries.map((e) => [e.n, e.c]));
  for (let n = since + 1; n <= msgs.at(-1).turn; n++) play(b, { c: byTurn.get(n) ?? [] });
  assert.equal(worldHash(b), worldHash(live));
});
