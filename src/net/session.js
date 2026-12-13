// The online room on this machine: a WebSocket to the room server (server/worker.js) and the lockstep world.
// The server only orders commands into 100 ms turns; every machine runs the same deterministic sim, so here we
// rebuild the world from the room's seed and log (replay), then apply each live turn as it arrives:
// its commands first, then world.speed sim ticks. A checksum every ROOM.hashEvery turns catches any drift.
// A dropped line reconnects by itself with the device token the server gave at login, keeps the world and
// asks only for the turns after the last one it applied (hello.since).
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

const RETRY_MS = [500, 1000, 2000, 3000, 5000, 8000, 12000, 15000]; // then 15 s each, until GIVE_UP_MS
const GIVE_UP_MS = 5 * 60000;
const SILENT_MS = 8000; // no turn for this long while live: the line is dead even if the socket says open

/**
 * Join a room with a password or a device token (from an earlier login). Resolves with the session once the
 * world is rebuilt and this player's town stands; progress(text, fraction) reports the steps. Rejects with a
 * Thai reason (err.relogin when the token was refused). signal (an AbortSignal) cancels; onToken(token) saves
 * the device token the server hands out after a password login.
 */
export function joinRoom({ room, name, pass, token, race, onToken }, progress = () => {}, signal = null) {
  return new Promise((resolve, reject) => {
    const s = new Session({ room, name, pass, token, race });
    s.onToken = onToken; // keep it on this device, to come back without the password
    let settled = false;
    const fail = (why, extra = {}) => {
      if (settled) return;
      settled = true;
      s.shut();
      reject(Object.assign(new Error(why), extra));
    };
    signal?.addEventListener('abort', () => fail('ยกเลิกแล้ว'));
    s.joining = {
      progress,
      fail,
      done: () => {
        if (settled) return;
        settled = true;
        s.joining = null;
        resolve(s);
      },
    };
    progress('กำลังเชื่อมต่อ…', 0);
    s.connect();
  });
}

class Session {
  constructor({ room, name, pass, token, race }) {
    this.code = room;
    this.login = { name, pass, token, race };
    this.ws = null;
    this.world = null;
    this.turn = 0; // the last turn applied
    this.queue = []; // live turns not applied yet
    this.ready = false; // false while the world is being built or caught up: pump() waits
    this.closed = false; // gave up for good
    this.resuming = false; // reconnecting after a drop
    this.handlers = {}; // result(cmd, r), players(list), desync(n), error(why), close(why), token(t), reconnecting(), reconnected()
    this.waiting = null;
    this.unclaimed = [];
    this.joining = null; // the first join's callbacks, until it resolves
    this.lost = 0; // when the line dropped (ms), for giving up
    this.tries = 0;
    this.retry = null;
    this.lastMsg = 0;
    this.watch = null;
  }

  /** Open the socket and say hello: with the turn we hold when resuming, so only what we missed comes back. */
  connect() {
    let ws;
    try {
      ws = new WebSocket(roomUrl(this.code));
    } catch {
      return this.dropped(null, 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    }
    this.ws = ws;
    const log = [];
    const { name, pass, token, race } = this.login;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name, race, ...(token ? { token } : { pass }), since: this.world ? this.turn : 0 }));
    ws.onerror = () => {};
    ws.onclose = () => this.dropped(ws, 'การเชื่อมต่อถูกตัด');
    ws.onmessage = async (e) => {
      if (ws !== this.ws) return;
      this.lastMsg = Date.now();
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'err') {
        if (m.soft) return this.handlers.error?.(m.why);
        if (m.kicked) return this.giveUp(m.why); // the account came in from another device: do not fight it
        if (m.relogin) this.login.token = null;
        if (this.joining) return this.joining.fail(m.why, { relogin: !!m.relogin });
        if (m.relogin) return this.giveUp(m.why);
        return this.handlers.error?.(m.why);
      }
      if (m.t === 'welcome') {
        if (this.world && m.since !== this.turn) return this.giveUp('ห้องย้อนเวลาไปจากที่เครื่องนี้มี · รีเฟรชหน้าเพื่อเข้าใหม่', true);
        this.you = m.you;
        this.room = m.room;
        this.players = m.room.players;
        if (m.token) {
          this.login.token = m.token;
          this.login.pass = null; // the token is enough from now on
          this.handlers.token?.(m.token);
          this.onToken?.(m.token);
        }
        this.joining?.progress('กำลังสร้างโลก…', 0.02);
      } else if (m.t === 'log') log.push(...m.c);
      else if (m.t === 'ready') {
        const first = !this.world;
        try {
          await this.replay(log, m.turn, (f) => first && this.joining?.progress(`กำลังย้อนเล่นประวัติห้อง ${Math.round(f * 100)}%`, 0.05 + f * 0.9), ws);
        } catch {
          if (ws !== this.ws) return; // a newer connection took over
          return this.joining ? this.joining.fail('สร้างโลกไม่สำเร็จ') : this.giveUp('สร้างโลกไม่สำเร็จ');
        }
        this.tries = 0;
        this.lost = 0;
        this.startWatch();
        if (this.resuming) {
          this.resuming = false;
          this.handlers.reconnected?.();
          return;
        }
        this.joining?.progress('รอที่ตั้งเมือง…', 0.96);
        this.pump(Infinity); // turns that came in during the replay
        this.whenTown(() => this.joining?.done());
      } else if (m.t === 'T') {
        this.queue.push(m);
        if (this.ready && this.joining) this.pump(Infinity); // before the scene runs, apply as they come
      } else if (m.t === 'players') {
        this.players = m.players;
        this.handlers.players?.(m.players);
      } else if (m.t === 'desync') this.handlers.desync?.(m.n);
    };
  }

  /** The socket closed (or went silent). During the first join that fails it; once in, try again with back-off. */
  dropped(ws, why) {
    if (ws && ws !== this.ws) return; // an old socket
    if (this.closed) return;
    this.ws = null;
    this.ready = false;
    if (ws) { ws.onclose = ws.onmessage = ws.onopen = null; try { ws.close(); } catch { /* closed */ } }
    if (this.joining) return this.joining.fail(this.you ? why : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    if (!this.lost) this.lost = Date.now();
    if (Date.now() - this.lost > GIVE_UP_MS) return this.giveUp('เชื่อมต่อใหม่ไม่สำเร็จ · รีเฟรชหน้าเพื่อเข้าใหม่');
    if (!this.resuming) {
      this.resuming = true;
      this.handlers.reconnecting?.();
    }
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.connect(), RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)]);
  }

  /** Come back now rather than at the next back-off step (the page became visible, the network came back). */
  nudge() {
    if (!this.resuming || this.closed || this.ws) return;
    clearTimeout(this.retry);
    this.connect();
  }

  startWatch() {
    if (this.watch) return;
    this.watch = setInterval(() => {
      if (this.ws && this.ready && Date.now() - this.lastMsg > SILENT_MS) this.dropped(this.ws, 'เซิร์ฟเวอร์เงียบไป');
    }, 2000);
    this.wake = () => { if (document.visibilityState === 'visible') this.nudge(); };
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.wake);
  }

  giveUp(why, reload = false) {
    if (this.closed) return;
    this.shut();
    this.handlers.close?.(why, reload);
  }

  /** Close for good: no more retries. */
  shut() {
    this.closed = true;
    this.ready = false;
    clearTimeout(this.retry);
    clearInterval(this.watch);
    if (this.wake) {
      document.removeEventListener('visibilitychange', this.wake);
      window.removeEventListener('online', this.wake);
    }
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onclose = ws.onmessage = null; try { ws.close(); } catch { /* closed */ } }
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

  /**
   * Bring the world up to turn upTo from the log of turns that carried commands: from the seed on the first join,
   * from the turn we hold on a resume. In slices so the page stays alive; throws if ws is no longer the line.
   */
  async replay(log, upTo, progress, ws = this.ws) {
    if (!this.world) {
      const { seed, size } = this.room;
      this.world = createWorld({ seed, w: size, h: size, cities: 0 }); // the town AI runs only for players who are away
      this.world.speed = 1;
    }
    let i = 0;
    const slice = 400; // turns between yields
    while (this.turn < upTo) {
      const stop = Math.min(upTo, this.turn + slice);
      while (this.turn < stop) {
        const n = this.turn + 1;
        let cmds = null;
        if (i < log.length && log[i].n === n) cmds = log[i++].c;
        this.applyTurn(n, cmds, false, this.resuming); // on a resume our own results still count (the 'back' report)
      }
      progress(upTo ? this.turn / upTo : 1);
      await new Promise((r) => setTimeout(r, 0));
      if (ws !== this.ws || this.closed) throw new Error('gone');
    }
    drainEvents(this.world); // the past's toasts and effects are old news
    this.ready = true;
  }

  applyTurn(n, cmds, live, own = live) {
    const w = this.world;
    for (const cmd of cmds ?? []) {
      const r = applyCommand(w, cmd);
      if (own && cmd.p === this.you.p) {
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
    if (!this.ready) return 0; // building or catching up: the order of turns matters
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
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  close() {
    this.shut();
  }
}
