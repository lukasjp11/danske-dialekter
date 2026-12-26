/* What a person with bad intentions can send to a phone or a TV. It needs Chrome. */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, browser, sleep } from './serve.mjs';

const PORT = 8821, SITE = `http://127.0.0.1:${PORT}`, EVIL = '<img src=x onerror="window.hacked=1">';
let server, chrome;
before(async () => { [server, chrome] = await Promise.all([serve(PORT), browser(PORT + 500)]); });
after(() => { chrome?.stop(); server?.stop(); });

async function connect(code, role, key) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/rum/${code}`), seen = [];
  ws.onmessage = ({ data }) => seen.push(JSON.parse(data));
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  const say = (message) => ws.send(JSON.stringify(message));
  say({ t: 'hello', role, key: key.padEnd(20, '_') });
  return { ws, seen, say };
}

async function join(code, name) {
  const phone = await chrome.page(`${SITE}/deltag?${code}`, { width: 390, height: 844, phone: true });
  await phone.until("document.querySelector('#name')");
  await phone.run(`(() => { const i = document.querySelector('#name'); i.value = ${JSON.stringify(name)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await phone.click('.button');
  await phone.until("document.body.innerText.includes('Du er med')");
  return phone;
}


describe('safety', { concurrency: true }, () => {
  test('a false TV cannot put HTML on a phone', { timeout: 30000 }, async () => {
    const tv = await connect('HHHH', 'host', 'evil');
    await sleep(200);
    const phone = await join('HHHH', 'Ida');
    const { id } = tv.seen.at(-1).players[0];
    const row = { id, name: EVIL, color: EVIL, points: EVIL, sum: EVIL, rank: EVIL, km: EVIL, at: [10, 56], to: [EVIL, EVIL] };
    for (const screen of [
      { phase: 'answer', round: '1', level: 'normal', place: EVIL, hits: [EVIL], near: [EVIL], spot: [EVIL, EVIL], rows: [row, { ...row, id: 'x' }] },
      { phase: 'answer', round: '1', level: EVIL, place: 'x', hits: 1, near: null, spot: 'x', rows: EVIL },
      { phase: 'end', rows: [row, { ...row, id: 'x' }] },
      { phase: 'guess', round: EVIL, level: EVIL },
      { phase: EVIL }
    ]) {
      tv.say({ t: 'show', screen });
      await sleep(250);
      assert.equal(await phone.run('window.hacked === undefined && document.querySelectorAll("img").length === 0'), true, `phase ${screen.phase}`);
    }
    tv.say({ t: 'show', screen: { phase: 'guess', round: '2', level: 'normal' } });
    await phone.until("!document.querySelector('.guess').hidden");
    assert.deepEqual(chrome.errors, []);
  });

  test('a false player cannot put HTML on the TV, or a pin outside the map', { timeout: 30000 }, async () => {
    const tv = await chrome.page(`${SITE}/index.html?test`, { width: 1600, height: 900 });
    await tv.until("document.querySelector('.stage').dataset.scene === 'start'");
    await sleep(500);
    await tv.click('.go');
    const code = await tv.until("!document.querySelector('.empty')?.textContent.includes('Ingen') && document.querySelector('.poster .code').textContent");
    const player = await connect(code, 'player', 'evil');
    player.say({ t: 'join', name: '<img src=x>', color: EVIL });
    await tv.until("document.querySelectorAll('.person').length === 1");
    await sleep(500);
    await tv.click('.go');
    await tv.until("document.querySelector('.stage').dataset.scene === 'phrase'");
    await sleep(300);
    const { round } = player.seen.at(-1).screen;
    for (const at of [[1e308, 1e308], [0, 0], [10, 90], [EVIL, 56]]) player.say({ t: 'pin', round, at });
    player.ws.send('null');
    player.ws.send('[]');
    await sleep(300);
    assert.equal(player.seen.at(-1).me.pin, null);
    assert.equal(await tv.run("document.querySelectorAll('img').length"), 0);
    assert.deepEqual(chrome.errors, []);
  });

  test('the browser gets rules that stop foreign scripts', async () => {
    for (const path of ['/', '/deltag', '/tjek', '/kort']) {
      const { headers } = await fetch(SITE + path);
      const rules = headers.get('content-security-policy') || '';
      assert.match(rules, /script-src 'self'(;|$)/, path);
      assert.match(rules, /frame-ancestors 'none'/, path);
      assert.equal(headers.get('x-content-type-options'), 'nosniff');
    }
  });

  test('a room has a limit for connections', async () => {
    const tv = await connect('JJJJ', 'host', 'tv');
    const many = await Promise.all(Array.from({ length: 45 }, (_, i) => connect('JJJJ', 'player', `p${i}`)));
    await sleep(500);
    assert.ok(many.filter(({ seen }) => seen.at(-1)?.reason === 'busy').length >= 5);
    assert.equal(tv.ws.readyState, 1);
  });
});
