import { DurableObject } from 'cloudflare:workers';

const HOUR = 60 * 60 * 1000;
const MOST_PLAYERS = 12;
const COLORS = 12;
const MOST_PHONES = 36;          // A player can have an old connection that has not ended.
const MOST_CONNECTIONS = 60;
const KEY = /^[\w-]{16,64}$/;

/*
 * One room for each code. The TV owns the game: it sends the screen that the phones show, and it counts the points.
 * The room keeps the last screen, the players and their pins, so each side can lose the connection and come back.
 *
 * TV:    hello {role: 'host', key}, show {screen}, remove {id}, close
 * Phone: hello {role: 'player', key}, join {name, color}, pin {round, at}, lock {round, on}, again
 */
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.room = await ctx.storage.get('room'); });
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    const full = this.ctx.getWebSockets().length >= MOST_CONNECTIONS;
    this.ctx.acceptWebSocket(server);
    if (full) this.refuse(server, 'busy');
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 8192) return ws.close(1009, 'too large');
    let message;
    try { message = JSON.parse(data); } catch { return ws.close(1007, 'not JSON'); }
    if (typeof message?.t !== 'string') return;
    if (message.t === 'hello') return this.hello(ws, message);
    const who = ws.deserializeAttachment();
    if (!who || !this.room) return this.refuse(ws, 'missing');
    if (who.role === 'host') return this.fromHost(message);
    return this.fromPlayer(who.key, message);
  }

  async webSocketClose() { this.tellHost(); }
  async webSocketError() { this.tellHost(); }

  async alarm() { await this.end(); }

  async hello(ws, { role, key }) {
    if (!KEY.test(key)) return this.refuse(ws, 'missing');
    if (role === 'host') {
      if (this.room && this.room.host !== key) return this.refuse(ws, 'taken');
      if (!this.room) {
        this.room = { host: key, screen: { phase: 'lobby' }, players: [] };
        await this.keep(true);
      }
      ws.serializeAttachment({ role: 'host' });
      return this.tellHost();
    }
    if (!this.room) return this.refuse(ws, 'missing');
    if (this.sockets('player').length >= MOST_PHONES) return this.refuse(ws, 'busy');
    ws.serializeAttachment({ role: 'player', key });
    this.tellPhone(ws);
    this.tellHost();
  }

  async fromHost(message) {
    const { room } = this;
    if (message.t === 'show') {
      if (!message.screen?.phase) return;
      if (message.screen.round !== room.screen.round) for (const p of room.players) Object.assign(p, { pin: null, locked: false });
      room.screen = message.screen;
      await this.keep(true);
    } else if (message.t === 'remove') {
      room.players = room.players.filter((p) => p.id !== message.id);
      await this.keep();
    } else if (message.t === 'close') {
      return this.end();
    }
    this.tellAll();
  }

  async fromPlayer(key, message) {
    const { room } = this;
    const me = room.players.find((p) => p.key === key);
    if (message.t === 'join') {
      const name = String(message.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);
      if (!name) return;
      if (!me && room.players.length >= MOST_PLAYERS) return this.tellAll({ full: true });
      const used = room.players.filter((p) => p !== me).map((p) => p.color);
      const free = [message.color, ...Array(COLORS).keys()].find((c) => Number.isInteger(c) && c >= 0 && c < COLORS && !used.includes(c));
      if (me) Object.assign(me, { name, color: free });
      else room.players.push({ id: crypto.randomUUID().slice(0, 8), key, name, color: free, pin: null, locked: false });
    } else if (message.t === 'again') {
      if (me && room.screen.phase === 'end') for (const { ws } of this.sockets('host')) this.send(ws, { t: 'again' });
      return;
    } else {
      if (!me || room.screen.phase !== 'guess' || message.round !== room.screen.round) return this.tellAll();
      if (message.t === 'pin' && !me.locked) {
        const [lon, lat] = Array.isArray(message.at) ? message.at : [];
        if (!(lon > 7 && lon < 16 && lat > 54 && lat < 58.5)) return;
        me.pin = [Number(lon), Number(lat)];
      } else if (message.t === 'lock') {
        me.locked = Boolean(message.on && me.pin);
      }
    }
    await this.keep();
    this.tellAll();
  }

  /* The room deletes itself when the TV has not changed the screen for some hours. */
  async keep(active) {
    await this.ctx.storage.put('room', this.room);
    if (active) await this.ctx.storage.setAlarm(Date.now() + 6 * HOUR);
  }

  async end() {
    this.room = undefined;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'missing');
  }

  sockets(role) {
    return this.ctx.getWebSockets().map((ws) => ({ ws, who: ws.deserializeAttachment() })).filter(({ ws, who }) => who?.role === role && ws.readyState === 1);
  }

  refuse(ws, reason) {
    this.send(ws, { t: 'refused', reason });
    try { ws.close(4000, reason); } catch { /* The other side is already gone. */ }
  }

  send(ws, message) {
    try { ws.send(JSON.stringify(message)); } catch { /* The other side is already gone. */ }
  }

  tellAll(extra) {
    this.tellHost();
    for (const { ws } of this.sockets('player')) this.tellPhone(ws, extra);
  }

  tellHost() {
    if (!this.room) return;
    const online = new Set(this.sockets('player').map(({ who }) => who.key));
    const players = this.room.players.map(({ key, ...p }) => ({ ...p, online: online.has(key) }));
    for (const { ws } of this.sockets('host')) this.send(ws, { t: 'players', round: this.room.screen.round, players });
  }

  /* A phone gets its own pin only. The other pins come with the answer from the TV. */
  tellPhone(ws, extra) {
    const { key } = ws.deserializeAttachment();
    const { players, screen } = this.room;
    const mine = players.find((p) => p.key === key);
    const me = mine && { id: mine.id, name: mine.name, color: mine.color, pin: mine.pin, locked: mine.locked };
    this.send(ws, { t: 'room', me, screen, used: players.filter((p) => p !== mine).map((p) => p.color), ...extra });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const code = /^\/rum\/([A-Z]{4})$/.exec(url.pathname)?.[1];
    if (!code) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('A room needs a WebSocket', { status: 426 });
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== url.host) return new Response('Wrong origin', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  }
};
