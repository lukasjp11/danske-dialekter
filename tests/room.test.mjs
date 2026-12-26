/* Runs the real server on this computer. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';

const PORT = 8799;
let server;
before(async () => { server = await serve(PORT); });
after(() => server.stop());

const key = (n) => `key-${n}`.padEnd(20, '_');

async function connect(code, role, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/rum/${code}`);
  const seen = [];
  const waiting = [];
  ws.onmessage = (e) => {
    seen.push(JSON.parse(e.data));
    for (const w of [...waiting]) if (w.test(seen.at(-1))) { waiting.splice(waiting.indexOf(w), 1); w.done(seen.at(-1)); }
  };
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  const side = {
    ws,
    say: (message) => ws.send(JSON.stringify(message)),
    until: (condition) => new Promise((done, fail) => {
      if (seen.length && condition(seen.at(-1))) return done(seen.at(-1));
      const timer = setTimeout(() => fail(new Error(`No such message. Last: ${JSON.stringify(seen.at(-1))}`)), 3000);
      waiting.push({ test: condition, done: (m) => { clearTimeout(timer); done(m); } });
    })
  };
  side.say({ t: 'hello', role, key: key(name) });
  return side;
}

async function join2(code, name, color) {
  const phone = await connect(code, 'player', name);
  await phone.until((m) => m.t === 'room');
  phone.say({ t: 'join', name, color });
  await phone.until((m) => m.me?.name === name);
  return phone;
}

const guess = (round) => ({ t: 'show', screen: { phase: 'guess', round, level: 'normal' } });

test('a room that no TV has opened is missing', async () => {
  const phone = await connect('AAAA', 'player', 'a');
  assert.equal((await phone.until((m) => m.t === 'refused')).reason, 'missing');
});

test('two TVs cannot have the same code', async () => {
  const first = await connect('BBBB', 'host', 'tv1');
  await first.until((m) => m.t === 'players');
  const second = await connect('BBBB', 'host', 'tv2');
  assert.equal((await second.until((m) => m.t === 'refused')).reason, 'taken');
});

test('a round: pins are secret, a lock holds the pin, a new round is empty', async () => {
  const tv = await connect('CCCC', 'host', 'tv');
  await tv.until((m) => m.t === 'players');
  const [ida, emil] = [await join2('CCCC', 'Ida', 2), await join2('CCCC', 'Emil', 2)];
  const lobby = await tv.until((m) => m.players?.length === 2);
  assert.notEqual(lobby.players[0].color, lobby.players[1].color);
  assert.ok(!('key' in lobby.players[0]));

  tv.say(guess('1'));
  await ida.until((m) => m.screen.phase === 'guess');
  ida.say({ t: 'lock', round: '1', on: true });
  ida.say({ t: 'pin', round: '1', at: [10, 56] });
  const own = await ida.until((m) => m.me.pin);
  assert.equal(own.me.locked, false, 'a lock without a pin does nothing');
  ida.say({ t: 'lock', round: '1', on: true });
  await ida.until((m) => m.me.locked);
  ida.say({ t: 'pin', round: '1', at: [11, 55] });
  const seen = await emil.until((m) => m.screen.phase === 'guess');
  assert.ok(!JSON.stringify(seen).includes('56'), 'another phone does not get the pin');
  const host = await tv.until((m) => m.players.some((p) => p.locked));
  assert.deepEqual(host.players.find((p) => p.name === 'Ida').pin, [10, 56]);

  tv.say(guess('2'));
  const next = await ida.until((m) => m.screen.round === '2');
  assert.equal(next.me.pin, null);
  assert.equal(next.me.locked, false);
  ida.say({ t: 'pin', round: '1', at: [9, 55] });
  ida.say({ t: 'pin', round: '2', at: [12, 55] });
  assert.deepEqual((await ida.until((m) => m.me.pin)).me.pin, [12, 55], 'a late pin does not count');
});

test('a phone and a TV that lose the connection come back to the same place', async () => {
  let tv = await connect('DDDD', 'host', 'tv');
  await tv.until((m) => m.t === 'players');
  let ida = await join2('DDDD', 'Ida', 4);
  tv.say(guess('1'));
  await ida.until((m) => m.screen.phase === 'guess');
  ida.say({ t: 'pin', round: '1', at: [10, 56] });
  await ida.until((m) => m.me.pin);
  ida.ws.close();
  await tv.until((m) => m.players[0]?.online === false);
  ida = await connect('DDDD', 'player', 'Ida');
  const back = await ida.until((m) => m.t === 'room');
  assert.deepEqual([back.me.name, back.me.color, back.me.pin, back.screen.phase], ['Ida', 4, [10, 56], 'guess']);
  tv.ws.close();
  tv = await connect('DDDD', 'host', 'tv');
  assert.deepEqual((await tv.until((m) => m.players?.[0]?.online)).players[0].pin, [10, 56]);
});

test('12 players, not 13', async () => {
  const tv = await connect('EEEE', 'host', 'tv');
  await tv.until((m) => m.t === 'players');
  for (let i = 0; i < 12; i++) await join2('EEEE', `P${i}`, 0);
  const full = await tv.until((m) => m.players?.length === 12);
  assert.equal(new Set(full.players.map((p) => p.color)).size, 12);
  const late = await connect('EEEE', 'player', 'late');
  await late.until((m) => m.t === 'room');
  late.say({ t: 'join', name: 'Sen', color: 0 });
  assert.equal((await late.until((m) => m.full)).me, undefined);
});

test('a player starts again only when the game has ended', async () => {
  const tv = await connect('KKKK', 'host', 'tv');
  await tv.until((m) => m.t === 'players');
  const [ida, stranger] = [await join2('KKKK', 'Ida', 2), await connect('KKKK', 'player', 'x')];
  await stranger.until((m) => m.t === 'room');
  let asked = 0;
  tv.ws.addEventListener('message', (e) => { if (JSON.parse(e.data).t === 'again') asked += 1; });
  tv.say(guess('1'));
  await ida.until((m) => m.screen?.round === '1');
  ida.say({ t: 'again' });
  tv.say({ t: 'show', screen: { phase: 'end', rows: [] } });
  await ida.until((m) => m.screen?.phase === 'end');
  assert.equal(asked, 0);
  stranger.say({ t: 'again' });
  ida.say({ t: 'again' });
  await tv.until((m) => m.t === 'again');
  assert.equal(asked, 1);
});

test('the TV removes a player and closes the room', async () => {
  const tv = await connect('FFFF', 'host', 'tv');
  await tv.until((m) => m.t === 'players');
  const ida = await join2('FFFF', 'Ida', 1);
  const { players } = await tv.until((m) => m.players?.length === 1);
  tv.say({ t: 'remove', id: players[0].id });
  await ida.until((m) => m.t === 'room' && !m.me);
  tv.say({ t: 'close' });
  await ida.until((m) => m.t === 'refused' && m.reason === 'missing');
});

test('bad input does not stop the room', async () => {
  const tv = await connect('GGGG', 'host', 'tv');
  await tv.until((m) => m.t === 'players');
  const ida = await join2('GGGG', 'Ida', 1);
  tv.say(guess('1'));
  await ida.until((m) => m.screen.phase === 'guess');
  for (const at of [null, [1], ['a', 'b'], [null, 2], { x: 1 }]) ida.say({ t: 'pin', round: '1', at });
  ida.say({ t: 'join', name: '   ' });
  ida.say({ t: 'show', screen: { phase: 'end' } });
  ida.say({ t: 'pin', round: '1', at: [10, 56] });
  const state = await ida.until((m) => m.me.pin);
  assert.deepEqual([state.me.name, state.screen.phase, state.me.pin], ['Ida', 'guess', [10, 56]]);
});

test('only the site is public', async () => {
  for (const [path, status] of [['/', 200], ['/js/app.js', 200], ['/README.md', 404], ['/server/index.js', 404], ['/package.json', 404], ['/.gitignore', 404], ['/.git/config', 404], ['/.git/HEAD', 404], ['/node_modules/wrangler/package.json', 404], ['/tests/serve.mjs', 404], ['/wrangler.jsonc', 404], ['/tools/sogne.csv', 404], ['/rum/ABCD', 426], ['/rum/abc', 404]]) {
    assert.equal((await fetch(`http://127.0.0.1:${PORT}${path}`)).status, status, path);
  }
});
