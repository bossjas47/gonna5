// One multiplayer room, without Cloudflare: who is in it, and the lockstep turns. The Durable Object in worker.js
// wraps it with sockets, a 10 Hz timer and storage; tests drive it directly.
// A turn is 100 ms of real time. Every command a player sends waits for the next turn, gets its player's number
// stamped on it, and goes out to everyone in that turn; each machine applies a turn's commands, then runs
// world.speed sim ticks (rules/commands.js). The log of every turn with commands lets a late joiner rebuild the world.

export const ROOM = {
  turnMs: 100,
  maxPlayers: 7, // the sites a 2000-tile map spaces towns for (city.js WORLD_TOWNS)
  size: 2000, // map side in tiles
  rate: 40, // commands a player may send per second; the rest are dropped
  hashEvery: 50, // turns between world checksums from the clients
};

/** Commands a player may send (rules/commands.js); 'join', 'away' and 'back' are the server's own. Online time runs at 1x: there is no 'speed' command. */
export const PLAYER_COMMANDS = new Set(['kin', 'draft', 'order', 'ships', 'navy', 'build', 'road', 'auto', 'diplo', 'tribute', 'aid']);

/** A room code: 3–20 letters, digits, - or _, upper-cased; else null. */
export function roomCode(s) {
  const c = String(s ?? '').trim().toUpperCase();
  return /^[A-Z0-9_-]{3,20}$/.test(c) ? c : null;
}

/** A player name: 2–20 visible characters, no angle brackets; else null. */
export function playerName(s) {
  const n = String(s ?? '').trim().replace(/\s+/g, ' ');
  return n.length >= 2 && n.length <= 20 && !/[<>"'`&]/.test(n) ? n : null;
}

export class RoomCore {
  /** state: what storage kept (or nothing for a new room); seed: the new room's map seed. */
  constructor(code, state = null, seed = 1) {
    this.code = code;
    this.seed = state?.seed ?? seed;
    this.size = state?.size ?? ROOM.size;
    this.players = state?.players ?? []; // { name, race, p }
    this.turn = state?.turn ?? 0;
    this.log = state?.log ?? []; // [{ n, c: [cmd] }] turns that carried commands
    this.pending = [];
    this.online = new Set(); // names connected now
    this.sent = new Map(); // name -> { t, n } commands this second
    this.hashes = new Map(); // turn -> { h, name }
  }

  get host() {
    return this.players[0]?.name ?? null;
  }

  /** A player comes in (already logged in). Returns { p } or { why }; a new player's town is founded next turn. */
  join(name, race) {
    let me = this.players.find((o) => o.name === name);
    if (!me) {
      if (this.players.length >= ROOM.maxPlayers) return { why: `ห้องเต็มแล้ว (${ROOM.maxPlayers} คน)` };
      me = { name, race, p: this.players.length };
      this.players.push(me);
      this.pending.push({ p: me.p, c: 'join', name, race });
    } else if (!this.online.has(name)) this.pending.push({ p: me.p, c: 'back' }); // the AI hands their towns back
    this.online.add(name);
    return { p: me.p };
  }

  leave(name) {
    const me = this.players.find((o) => o.name === name);
    if (me && this.online.has(name)) this.pending.push({ p: me.p, c: 'away' }); // the town AI takes over
    this.online.delete(name);
  }

  /** A command from a player: stamped with their number, held for the next turn. Returns '' or why it was dropped. */
  command(name, cmd, now = 0) {
    const me = this.players.find((o) => o.name === name);
    if (!me || !this.online.has(name)) return 'ไม่ได้อยู่ในห้อง';
    if (!cmd || typeof cmd !== 'object' || !PLAYER_COMMANDS.has(cmd.c)) return 'คำสั่งไม่ถูกต้อง';
    const s = this.sent.get(name) ?? { t: now, n: 0 };
    if (now - s.t >= 1000) { s.t = now; s.n = 0; }
    if (++s.n > ROOM.rate) return 'ส่งคำสั่งถี่เกินไป';
    this.sent.set(name, s);
    if (JSON.stringify(cmd).length > 20000) return 'คำสั่งใหญ่เกินไป';
    this.pending.push({ ...cmd, p: me.p });
    return '';
  }

  /** Close the turn: the message to send everyone. */
  tick() {
    this.turn += 1;
    const c = this.pending;
    this.pending = [];
    if (c.length) this.log.push({ n: this.turn, c });
    return { t: 'T', n: this.turn, c };
  }

  /** A client's checksum of its world after turn n: 'desync' if another client's differs. */
  hash(name, n, h) {
    const seen = this.hashes.get(n);
    if (!seen) {
      this.hashes.set(n, { h, name });
      for (const k of this.hashes.keys()) if (k < n - ROOM.hashEvery * 10) this.hashes.delete(k);
      return '';
    }
    return seen.h === h ? '' : 'desync';
  }

  /**
   * A client that still holds the world up to turn `since` (a reconnect) needs only the turns after it;
   * 0 means rebuild from the start (a new client, or one that claims a turn this room never reached).
   */
  resumeFrom(since) {
    return Number.isInteger(since) && since > 0 && since <= this.turn ? since : 0;
  }

  /** What a joining client needs: seed, size, players, and from which turn the log that follows starts. */
  welcome(name, since = 0) {
    const me = this.players.find((o) => o.name === name);
    return { t: 'welcome', you: { name, p: me.p, host: name === this.host }, room: this.info(), turn: this.turn, since };
  }

  /** The log after turn `since` in messages under the 1 MiB frame limit: { t: 'log', c: [...] } each, then { t: 'ready', turn }. */
  logMessages(maxBytes = 400000, since = 0) {
    const out = [];
    let part = [], size = 0;
    for (const e of this.log) {
      if (e.n <= since) continue;
      const n = JSON.stringify(e).length + 1;
      if (size + n > maxBytes && part.length) { out.push({ t: 'log', c: part }); part = []; size = 0; }
      part.push(e);
      size += n;
    }
    if (part.length) out.push({ t: 'log', c: part });
    out.push({ t: 'ready', turn: this.turn });
    return out;
  }

  info() {
    return { code: this.code, seed: this.seed, size: this.size, host: this.host, players: this.players.map((o) => ({ ...o, online: this.online.has(o.name) })) };
  }

  /** For storage. */
  state() {
    return { seed: this.seed, size: this.size, players: this.players, turn: this.turn, log: this.log };
  }
}
