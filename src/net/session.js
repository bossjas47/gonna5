// The online room on this machine: a WebSocket to the room server (server/worker.js) and the lockstep world.
// The server only orders commands into 100 ms turns; every machine runs the same deterministic sim, so here we
// rebuild the world from the room's seed and log (replay), then apply each live turn as it arrives:
// its commands first, then world.speed sim ticks. A checksum every ROOM.hashEvery turns catches any drift.
import { createWorld, stepTicks, drainEvents } from '../rules/city.js';
import { applyCommand, worldHash } from '../rules/commands.js';

const HASH_EVERY = 50; // server/room-core.js ROOM.hashEvery

/** ws:// or wss:// URL of a room on this site (or ?server=host:port for a server elsewhere). */
export function roomUrl(code) {
  const q = new URLSearchParams(location.search);
  const host = q.get('server') || location.host;
  const secure = q.get('server') ? !/^localhost|^127\./.test(host) : location.protocol === 'https:';
  return `${secure ? 'wss' : 'ws'}://${host}/api/ws?room=${encodeURIComponent(code)}`;
}

/**
 * Join a room. Resolves with the session once the world is rebuilt and this player's town stands;
 * progress(text, fraction) reports the steps. Rejects with a Thai reason.
 */
export function joinRoom({ room, name, pass, race }, progress = () => {}) {
  return new Promise((resolve, reject) => {
    let ws;
    try {
      ws = new WebSocket(roomUrl(room));
    } catch {
      return reject(new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'));
    }
    const s = new Session(ws);
    let settled = false;
    const fail = (why) => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch { /* closed */ }
      reject(new Error(why));
    };
    const log = [];
    let readyTurn = -1;
    progress('กำลังเชื่อมต่อ…', 0);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name, pass, race }));
    ws.onerror = () => fail('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    ws.onclose = () => {
      s.closed = true;
      s.handlers.close?.();
      fail('การเชื่อมต่อถูกตัด');
    };
    ws.onmessage = async (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'err') {
        if (!settled && !m.soft) return fail(m.why);
        return s.handlers.error?.(m.why);
      }
      if (m.t === 'welcome') {
        s.you = m.you;
        s.room = m.room;
        s.players = m.room.players;
        progress('กำลังสร้างโลก…', 0.02);
      } else if (m.t === 'log') log.push(...m.c);
      else if (m.t === 'ready') {
        readyTurn = m.turn;
        try {
          await s.replay(log, readyTurn, (f) => progress(`กำลังย้อนเล่นประวัติห้อง ${Math.round(f * 100)}%`, 0.05 + f * 0.9));
        } catch {
          return fail('สร้างโลกไม่สำเร็จ');
        }
        progress('รอที่ตั้งเมือง…', 0.96);
        s.pump(Infinity); // turns that came in during the replay
        s.whenTown(() => {
          settled = true;
          resolve(s);
        });
      } else if (m.t === 'T') {
        s.queue.push(m);
        if (s.ready && !settled) s.pump(Infinity); // before the scene runs, apply as they come
      } else if (m.t === 'players') {
        s.players = m.players;
        s.handlers.players?.(m.players);
      } else if (m.t === 'desync') s.handlers.desync?.(m.n);
    };
  });
}

class Session {
  constructor(ws) {
    this.ws = ws;
    this.world = null;
    this.turn = 0; // the last turn applied
    this.queue = []; // live turns not applied yet
    this.ready = false;
    this.closed = false;
    this.handlers = {}; // result(cmd, r), players(list), desync(n), error(why), close()
    this.waiting = null;
    this.unclaimed = [];
  }

  get online() {
    return true;
  }

  /** This player's own number, and their first town once founded. */
  get p() {
    return this.you.p;
  }

  myTown() {
    return this.world?.cities.find((c) => (c.player ?? 0) === this.you.p && !c.parent) ?? null;
  }

  whenTown(fn) {
    if (this.myTown()) return fn();
    this.waiting = fn;
  }

  /** Rebuild the world from the seed and every turn that carried commands, in slices so the page stays alive. */
  async replay(log, upTo, progress) {
    const { seed, size } = this.room;
    this.world = createWorld({ seed, w: size, h: size, cities: 0 }) // the town AI runs only for players who are away;
    this.world.speed = 1;
    let i = 0;
    const slice = 400; // turns between yields
    while (this.turn < upTo) {
      const stop = Math.min(upTo, this.turn + slice);
      while (this.turn < stop) {
        const n = this.turn + 1;
        let cmds = null;
        if (i < log.length && log[i].n === n) cmds = log[i++].c;
        this.applyTurn(n, cmds, false);
      }
      progress(upTo ? this.turn / upTo : 1);
      await new Promise((r) => setTimeout(r, 0));
    }
    drainEvents(this.world); // the past's toasts and effects are old news
    this.ready = true;
  }

  applyTurn(n, cmds, live) {
    const w = this.world;
    for (const cmd of cmds ?? []) {
      const r = applyCommand(w, cmd);
      if (live && cmd.p === this.you.p) {
        if (this.handlers.result) this.handlers.result(cmd, r);
        else this.unclaimed.push([cmd, r]); // before the scene listens (the 'back' report)
      }
    }
    stepTicks(w, w.speed ?? 1);
    this.turn = n;
    if (live && n % HASH_EVERY === 0) this.sendRaw({ t: 'hash', n, h: worldHash(w) });
    if (this.waiting && this.myTown()) {
      const fn = this.waiting;
      this.waiting = null;
      fn();
    }
  }

  /** Apply the turns that have arrived, at most max; returns how many sim ticks ran. */
  pump(max = 8) {
    let ticks = 0, n = 0;
    while (this.queue.length && n < max) {
      const m = this.queue.shift();
      if (m.n <= this.turn) continue; // already in the replay
      ticks += this.world.speed ?? 1;
      this.applyTurn(m.n, m.c, true);
      n++;
    }
    return ticks;
  }

  /** How many turns wait: more than a few means this machine fell behind and should catch up. */
  get backlog() {
    return this.queue.length;
  }

  send(cmd) {
    this.sendRaw({ t: 'cmd', cmd });
  }

  sendRaw(m) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  close() {
    try { this.ws.close(); } catch { /* closed */ }
  }
}
