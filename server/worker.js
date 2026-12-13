// Cloudflare Worker: serves the built game (dist/, via the ASSETS binding) and the multiplayer API.
//   GET /api/ws?room=CODE  → WebSocket into that room's Durable Object (Room)
// Accounts live in one Durable Object (Accounts): a name and a PBKDF2 hash of its password.
// Protocol (JSON text frames):
//   client → { t: 'hello', name, pass | token, race, since? } first (since: the last turn it holds, on a reconnect); then { t: 'cmd', cmd } · { t: 'hash', n, h } · { t: 'ping' }
//   server → { t: 'err', why, relogin?, kicked? } · { t: 'welcome', you, room, turn, since, token? } · { t: 'log', c } … · { t: 'ready', turn }
//            · { t: 'T', n, c } every 100 ms
//            · { t: 'players', players } · { t: 'desync', n } · { t: 'pong' }
import { DurableObject } from 'cloudflare:workers';
import { RoomCore, ROOM, roomCode, playerName } from './room-core.js';

const RACES = ['ice', 'fire', 'dragon', 'shadow', 'necro', 'demon', 'human'];
const CHUNK = 1000; // log entries per storage key
const TOKEN_DAYS = 30; // a device stays logged in this long after its last login

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected a websocket', { status: 426 });
      const code = roomCode(url.searchParams.get('room'));
      if (!code) return new Response('bad room code', { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }
    if (url.pathname.startsWith('/api/')) return new Response('not found', { status: 404 });
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return serveInline(url.pathname); // built without the assets binding: files inlined by tools/inline-dist.mjs
  },
};

let inline = null;
async function serveInline(path) {
  inline ??= (await import('./dist-inline.gen.js')).default;
  const f = inline[path === '/' ? '/index.html' : path] ?? (path.startsWith('/assets/') ? null : inline['/index.html']);
  if (!f) return new Response('not found', { status: 404 });
  const long = path.startsWith('/assets/'); // hashed names never change
  return new Response(f.body, { headers: { 'content-type': f.type, 'cache-control': long ? 'public, max-age=31536000, immutable' : 'no-cache' } });
}

// ---------------------------------------------------------------- accounts

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hashPass(pass, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 60000 }, key, 256));
}

/** Constant-time string compare. */
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

export class Accounts extends DurableObject {
  /**
   * POST /auth { name, pass }: logs in, or signs up a name nobody has → { ok, created, name, token } or { ok: false, why }.
   * POST /token { token }: a device that logged in before → { ok, name } or { ok: false }. Only a hash of each token is stored.
   */
  async fetch(request) {
    const body = await request.json();
    if (new URL(request.url).pathname === '/token') return Response.json(await this.byToken(body.token));
    const r = await this.auth(body);
    if (!r.ok) return Response.json(r);
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    await this.ctx.storage.put(`k:${await sha(token)}`, { name: r.name, exp: Date.now() + TOKEN_DAYS * 864e5 });
    return Response.json({ ...r, token });
  }

  async byToken(token) {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return { ok: false };
    const key = `k:${await sha(token)}`;
    const t = await this.ctx.storage.get(key);
    if (!t) return { ok: false };
    if (t.exp < Date.now()) { await this.ctx.storage.delete(key); return { ok: false }; }
    return { ok: true, name: t.name };
  }

  async auth({ name, pass }) {
    const key = `u:${name.toLowerCase()}`;
    const user = await this.ctx.storage.get(key);
    if (!user) {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      await this.ctx.storage.put(key, { name, salt, hash: await hashPass(pass, salt), created: Date.now() });
      return { ok: true, created: true, name };
    }
    const wait = user.lockUntil && user.lockUntil > Date.now();
    if (wait) return { ok: false, why: 'ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่' };
    if (!same(await hashPass(pass, user.salt), user.hash)) {
      user.fails = (user.fails ?? 0) + 1;
      if (user.fails >= 5) { user.fails = 0; user.lockUntil = Date.now() + 60000; }
      await this.ctx.storage.put(key, user);
      return { ok: false, why: 'ชื่อนี้มีคนใช้แล้ว หรือรหัสผ่านไม่ถูกต้อง' };
    }
    if (user.fails) { user.fails = 0; await this.ctx.storage.put(key, user); }
    return { ok: true, created: false, name: user.name };
  }
}

// ---------------------------------------------------------------- rooms

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.core = null; // loaded on first use
    this.sockets = new Map(); // ws -> name (null until hello)
    this.timer = null;
    this.saved = { turn: 0, chunks: 0 };
  }

  async load(code) {
    if (this.core) return;
    const meta = await this.ctx.storage.get('meta');
    let log = [];
    if (meta) {
      const keys = [...Array(meta.chunks).keys()].map((i) => `log:${i}`);
      const got = keys.length ? await this.ctx.storage.get(keys) : new Map();
      for (const k of keys) log = log.concat(got.get(k) ?? []);
    }
    const seed = (crypto.getRandomValues(new Uint32Array(1))[0] % 99999) + 1;
    this.core = new RoomCore(code, meta ? { ...meta, log } : null, seed);
    this.saved = { turn: this.core.turn, chunks: meta?.chunks ?? 0 };
  }

  async save() {
    const c = this.core;
    if (!c || c.turn === this.saved.turn) return;
    const chunks = Math.ceil(c.log.length / CHUNK);
    const puts = {};
    for (let i = Math.max(0, this.saved.chunks - 1); i < chunks; i++) puts[`log:${i}`] = c.log.slice(i * CHUNK, (i + 1) * CHUNK);
    puts.meta = { seed: c.seed, size: c.size, players: c.players, turn: c.turn, chunks, code: c.code };
    await this.ctx.storage.put(puts);
    this.saved = { turn: c.turn, chunks };
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this.load(roomCode(url.searchParams.get('room')));
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.sockets.set(server, null);
    server.addEventListener('message', (e) => this.onMessage(server, e.data).catch(() => this.send(server, { t: 'err', why: 'เซิร์ฟเวอร์ขัดข้อง' })));
    const bye = () => this.onClose(server);
    server.addEventListener('close', bye);
    server.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }

  send(ws, msg) {
    try { ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); } catch { this.onClose(ws); }
  }

  broadcast(msg) {
    const s = JSON.stringify(msg);
    for (const [ws, name] of this.sockets) if (name) this.send(ws, s);
  }

  async onMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 30000) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    const name = this.sockets.get(ws);
    if (!name) {
      if (m.t !== 'hello') return;
      return this.hello(ws, m);
    }
    if (m.t === 'cmd') {
      const why = this.core.command(name, m.cmd, Date.now());
      if (why) this.send(ws, { t: 'err', why, soft: true });
    } else if (m.t === 'hash') {
      if (this.core.hash(name, Number(m.n), Number(m.h)) === 'desync') this.broadcast({ t: 'desync', n: Number(m.n) });
    } else if (m.t === 'ping') this.send(ws, { t: 'pong' });
  }

  async hello(ws, m) {
    const name = playerName(m.name);
    if (!name) return this.send(ws, { t: 'err', why: 'ชื่อต้องยาว 2–20 ตัวอักษร' });
    const acc = this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName('accounts'));
    const ask = (path, body) => acc.fetch(`https://accounts/${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
    let auth;
    if (m.token) {
      auth = await ask('token', { token: m.token });
      if (!auth.ok || auth.name.toLowerCase() !== name.toLowerCase()) return this.send(ws, { t: 'err', why: 'การเข้าสู่ระบบหมดอายุ ใส่รหัสล็อกอินอีกครั้ง', relogin: true });
    } else {
      if (typeof m.pass !== 'string' || m.pass.length < 4 || m.pass.length > 64) return this.send(ws, { t: 'err', why: 'รหัสผ่านต้องยาว 4–64 ตัวอักษร' });
      auth = await ask('auth', { name, pass: m.pass });
      if (!auth.ok) return this.send(ws, { t: 'err', why: auth.why });
    }
    if (ws.readyState > 1) return; // gave up while we checked
    for (const [other, n] of this.sockets) if (n === auth.name && other !== ws) { this.send(other, { t: 'err', why: 'บัญชีนี้เข้าจากที่อื่น', kicked: true }); this.drop(other); }
    const r = this.core.join(auth.name, RACES.includes(m.race) ? m.race : 'human');
    if (r.why) return this.send(ws, { t: 'err', why: r.why });
    this.sockets.set(ws, auth.name);
    const since = this.core.resumeFrom(Number(m.since));
    this.send(ws, { ...this.core.welcome(auth.name, since), token: auth.token });
    for (const msg of this.core.logMessages(undefined, since)) this.send(ws, msg); // then every turn after `since`, in order
    this.broadcast({ t: 'players', players: this.core.info().players });
    this.start();
  }

  drop(ws) {
    this.sockets.delete(ws);
    try { ws.close(1000, 'bye'); } catch { /* gone */ }
  }

  onClose(ws) {
    const name = this.sockets.get(ws);
    if (!this.sockets.has(ws)) return;
    this.sockets.delete(ws);
    if (name && ![...this.sockets.values()].includes(name)) {
      this.core.leave(name);
      this.broadcast({ t: 'players', players: this.core.info().players });
    }
    if (![...this.sockets.values()].some(Boolean)) this.stop(); // nobody left: the world waits for them
  }

  start() {
    if (this.timer) return;
    let last = 0;
    this.timer = setInterval(() => {
      this.broadcast(this.core.tick());
      if (Date.now() - last > 2000) { last = Date.now(); this.save().catch(() => {}); }
    }, ROOM.turnMs);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.save().catch(() => {});
  }
}
