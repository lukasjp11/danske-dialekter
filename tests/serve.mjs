import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* The site and the rooms, as they run on Cloudflare. */
export async function serve(port) {
  const child = spawn('npx', ['wrangler', 'dev', '--port', port, '--inspector-port', port + 1000, '--persist-to', mkdtempSync(join(tmpdir(), 'rum-'))], { stdio: 'ignore', detached: true, env: { ...process.env, CI: '1', WRANGLER_HIDE_BANNER: 'true' } });
  const stop = () => { try { process.kill(-child.pid); } catch { /* It has stopped. */ } };
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return { stop }; } catch { /* It is not ready. */ }
    await sleep(200);
  }
  stop();
  throw new Error('The server did not start');
}

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/* Chrome with separate profiles, so that each page is a different person. */
export async function browser(port) {
  const child = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'chrome-'))}`, '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  let info;
  for (let i = 0; i < 60 && !info; i++) {
    await sleep(150);
    try { info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { /* It is not ready. */ }
  }
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  const waiting = new Map(), errors = [];
  let id = 0;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
  };
  const call = (method, params = {}, sessionId) => new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`${method} got no answer`)), 8000);
    waiting.set(++id, (m) => { clearTimeout(timer); if (m.error) fail(new Error(`${method}: ${m.error.message}`)); else done(m.result); });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

  async function page(url, { width, height, phone = false, still = true, first }) {
    const { browserContextId } = await call('Target.createBrowserContext');
    const { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => call(method, params, sessionId);
    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
    if (phone) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    if (still) await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const run = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
      return r.result.value;
    };
    const until = async (expression, ms = 5000) => {
      for (const end = Date.now() + ms; ;) {
        const value = await run(`(() => { try { return ${expression}; } catch { return false; } })()`);
        if (value) return value;
        if (Date.now() > end) throw new Error(`Not true after ${ms} ms: ${expression}\nPage: ${(await run('document.body.innerText')).slice(0, 400)}`);
        await sleep(60);
      }
    };
    const click = async (selector) => { await until(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return e && !e.disabled; })()`); await run(`document.querySelector(${JSON.stringify(selector)}).click()`); };
    const touch = (type, points) => cdp('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], n) => ({ x, y, id: n })) });
    const swipe = async (from, to) => {
      await touch('touchStart', from);
      for (let s = 1; s <= 6; s++) await touch('touchMove', from.map(([x, y], n) => [x + (to[n][0] - x) * s / 6, y + (to[n][1] - y) * s / 6]));
      await touch('touchEnd', []);
    };
    const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await touch('touchEnd', []); };
    const shot = async () => Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    if (first) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: first });
    if (url) await cdp('Page.navigate', { url });
    return { cdp, run, until, click, swipe, tap, shot };
  }
  return { page, errors, stop: () => child.kill() };
}
export { sleep };
