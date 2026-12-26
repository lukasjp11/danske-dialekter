/* The connection of a TV or a phone to a room. It opens again by itself. */
(function () {
  'use strict';

  const ALPHABET = 'ABCDEFGHJKLMNPRSTVXZ';     // No letters that look like others.
  const PING = 40000, ANSWER = 8000;

  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  const newCode = () => [...crypto.getRandomValues(new Uint32Array(4))].map((n) => ALPHABET[n % ALPHABET.length]).join('');
  const newKey = () => [...random(16)].map((n) => n.toString(16).padStart(2, '0')).join('');

  /* onMessage(message), onStatus(online). A refused side does not try again. */
  function connect({ code, key, role, onMessage, onStatus }) {
    let ws, retry, beat, deadline, wait = 500, closed = false;

    function open() {
      clearTimeout(retry);
      try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/rum/${code}`); } catch { return lost(); }
      const mine = ws;
      deadline = setTimeout(() => lost(mine), ANSWER);
      ws.onopen = () => {
        clearTimeout(deadline);
        wait = 500;
        ws.send(JSON.stringify({ t: 'hello', role, key }));
        clearInterval(beat);
        beat = setInterval(ping, PING);
        onStatus(true);
      };
      ws.onmessage = ({ data }) => {
        if (mine !== ws) return;
        if (data === 'pong') return clearTimeout(deadline);
        const message = JSON.parse(data);
        if (message.t === 'refused') close();
        onMessage(message);
      };
      ws.onclose = () => lost(mine);
    }

    function ping() {
      if (ws?.readyState !== 1) return;
      const mine = ws;
      clearTimeout(deadline);
      deadline = setTimeout(() => lost(mine), ANSWER);
      ws.send('ping');
    }

    function lost(mine) {
      if (closed || mine !== ws) return;
      clearTimeout(deadline);
      clearInterval(beat);
      ws = undefined;
      mine?.close();
      onStatus(false);
      clearTimeout(retry);
      retry = setTimeout(open, wait);
      wait = Math.min(wait * 1.7, 5000);
    }

    // A phone that wakes up can have a dead connection that still looks open.
    function wake() {
      if (closed || document.visibilityState !== 'visible') return;
      if (ws) ping(); else open();
    }

    // The browser can keep a page that you leave, with an open connection. The room must see that the player is gone.
    function hide() {
      if (!closed && ws) lost(ws);
      clearTimeout(retry);
    }
    function show(e) { if (e.persisted && !closed && !ws) open(); }

    function close() {
      closed = true;
      clearTimeout(retry);
      clearTimeout(deadline);
      clearInterval(beat);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      ws?.close();
    }

    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    open();
    return {
      send(message) {
        if (ws?.readyState !== 1) return false;
        ws.send(JSON.stringify(message));
        return true;
      },
      close
    };
  }

  /* The screen must not go dark during a game. */
  let awake = false;
  async function keepAwake(on = awake) {
    awake = on;
    if (!on || document.visibilityState !== 'visible') return;
    try { await navigator.wakeLock.request('screen'); } catch { /* The game works without it. */ }
  }
  document.addEventListener('visibilitychange', () => keepAwake());

  window.Room = { connect, newCode, newKey, keepAwake };
})();
