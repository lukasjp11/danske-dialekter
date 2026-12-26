(function () {
  'use strict';

  const { project, unproject, width: WIDTH, height: HEIGHT } = window.DKMap;
  const { COLORS, INK, esc, initial, marker } = window.Pins;
  const STORE = 'danske-dialekter-telefon';
  const CODE = /^[A-Z]{4}$/;
  const FINGER = 34;         // px. The tip of a pin that you drag is this far above the finger.
  const MOST_ZOOM = 7;
  const FULL = 'Spillet er fuldt. Der er plads til 12.';

  const app = document.getElementById('app');
  const saved = load();
  // Chat programs add their own text after the code, for example "&fbclid=".
  let code = (/^\?([a-z]{4})(?![a-z])/i.exec(location.search)?.[1] || '').toUpperCase();
  let room = null;           // The connection.
  let last = null;           // The last message from the room.
  let me = null;
  let used = [];
  let form = { name: saved.name || '', color: saved.color ?? -1, error: '', open: false };
  let guess = { round: null, at: null, locked: false };
  let waiting = false;       // The room has not confirmed the last change of the pin.
  let shown = '';

  function load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* A damaged state starts again. */ }
    return { ...s, key: s.key || window.Room.newKey() };
  }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* The game works, but a reload needs a new name. */ }
  }
  save();

  const style = (color) => `--c:${COLORS[color]};--i:${INK[color]}`;
  const badge = (p) => `<span class="badge" style="${style(p.color)}">${esc(initial(p.name))}</span>`;
  const points = (n) => `${n} point`;

  /* ---------- The room ---------- */

  /* Anybody can open a room, so a phone uses only the parts of a screen that have the correct type. */
  function check(screen) {
    const number = (n) => (Number.isFinite(n) ? n : 0);
    const list = (l) => (Array.isArray(l) ? l : []);
    const point = (p) => (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? p : null);
    const phase = ['lobby', 'guess', 'answer', 'end'].includes(screen?.phase) ? screen.phase : 'lobby';
    return {
      phase,
      round: String(screen?.round),
      level: Object.hasOwn(window.DKMap.LEVELS, screen?.level) ? screen.level : window.DKMap.STANDARD,
      place: String(screen?.place ?? ''),
      hits: list(screen?.hits).filter(Number.isInteger),
      near: list(screen?.near).filter(Number.isInteger),
      spot: point(screen?.spot),
      rows: list(screen?.rows).slice(0, 40).map((r) => ({
        id: String(r?.id), name: String(r?.name), color: COLORS[r?.color] ? Number(r.color) : 0,
        points: number(r?.points), sum: number(r?.sum), rank: number(r?.rank),
        at: point(r?.at), to: point(r?.to), km: r?.km === null ? null : Number.isFinite(r?.km) ? r.km : undefined
      }))
    };
  }

  function join() {
    room?.close();
    last = null;
    me = null;
    room = window.Room.connect({ code, key: saved.key, role: 'player', onMessage: receive, onStatus: status });
  }

  function status(online) {
    offline.hidden = online || !me;
    if (!online && !me && !form.error) {
      form.error = 'Der er ingen forbindelse. Vi prøver igen.';
      render();
    }
  }

  function receive(message) {
    if (message.t === 'refused') {
      form = { ...form, open: false, error: message.reason === 'busy' ? 'Der er for mange telefoner i spillet.' : me ? 'Spillet er slut.' : `Spillet ${code} findes ikke. Tjek koden på skærmen.` };
      room = last = me = null;
      code = '';
      offline.hidden = true;
      window.Room.keepAwake(false);
      return render();
    }
    const first = !last || !offline.hidden;
    last = { ...message, screen: check(message.screen) };
    used = message.used;
    me = message.me || null;
    form.error = message.full ? FULL : '';
    if (used.includes(form.color) || form.color < 0) form.color = COLORS.findIndex((_, i) => !used.includes(i));

    const { phase, round } = last.screen;
    // The game does not wait for an open form. The text in it is saved.
    if (me && form.open && phase !== 'lobby') sendForm();
    if (!me || phase !== 'guess' || round !== guess.round) waiting = false;
    if (waiting && String(me.pin) === String(guess.at) && me.locked === guess.locked) waiting = false;
    if (waiting) {
      if (first) sendGuess();
    } else if (me) {
      guess = { round, at: me.pin, locked: me.locked };
    }
    render();
  }

  function sendGuess() {
    waiting = true;
    const { round, at, locked } = guess;
    if (last?.me?.locked) room.send({ t: 'lock', round, on: false });
    room.send({ t: 'pin', round, at });
    if (locked) room.send({ t: 'lock', round, on: true });
  }

  /* ---------- Views ---------- */

  function joinView() {
    const known = code && last;
    const full = known && !me && used.length >= COLORS.length;
    return `<form class="sheet" data-form="join">
      <h1><img src="logo/logo-on-dark.svg" width="300" height="105" alt="Dialektspillet"></h1>
      ${known ? `<p class="room">Spil <b>${code}</b></p>` : `<label for="code">Koden på skærmen</label>
      <input class="code" type="text" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="4 bogstaver" value="${code}">`}
      ${known && !full ? `<label for="name">Hvad hedder du?</label>
      <input type="text" id="name" maxlength="14" autocomplete="off" spellcheck="false" placeholder="Skriv dit navn" value="${esc(form.name)}">
      <fieldset class="pick"><legend>Vælg din farve</legend><div class="heads">${COLORS.map((_, i) => `<button type="button" style="${style(i)}" data-action="color" data-n="${i}" aria-label="Farve ${i + 1}" aria-pressed="${i === form.color}"${used.includes(i) ? ' disabled' : ''}></button>`).join('')}</div></fieldset>` : ''}
      <p class="error" role="alert">${full ? FULL : esc(form.error)}</p>
      <div class="push"></div>
      ${known ? `${full ? '' : `<button class="button"${form.name.trim() ? '' : ' disabled'}>${me ? 'Gem' : 'Deltag'}</button>`}<button type="button" class="link" data-action="leave">Et andet spil</button>` : '<a class="link" href="index.html?tv">Vær vært for et spil</a>'}
    </form>`;
  }

  function lobbyView() {
    return `<div class="sheet">
      <h1>Du er med</h1>
      <p class="hello">${badge(me)}${esc(me.name)}</p>
      <div class="push"></div>
      <p class="soon">Spillet starter snart<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>
      <div class="push"></div>
      <button type="button" class="link" data-action="rename">Ret navn eller farve</button>
    </div>`;
  }

  function answerView({ place, rows }) {
    const mine = rows.find((r) => r.id === me.id);
    const far = !mine ? 'Du er med fra næste klip' : mine.km === undefined ? 'Du satte ingen nål' : mine.km === null ? 'Inden for området' : `${mine.km.toLocaleString('da-DK')} km væk`;
    return `<div class="answer">
      <div class="result"><div><h1>${esc(place)}</h1><p class="far">${far}</p></div>${mine ? `<p class="points">${mine.points ? '+' : ''}${points(mine.points)}</p>` : ''}</div>
      <div class="small-map"></div>
    </div>`;
  }

  function endView({ rows }) {
    const mine = rows.find((r) => r.id === me.id);
    return `<div class="sheet">
      <h1>${!mine ? 'Spillet er slut' : mine.rank === 1 ? 'Du vandt!' : `Du blev nr. ${mine.rank}`}</h1>
      <ol class="ranks">${rows.map((r) => `<li${r.id === me.id ? ' class="mine"' : ''}>${badge(r)}<span>${esc(r.name)}</span><b>${points(r.sum)}</b></li>`).join('')}</ol>
      <div class="push"></div>
      <div class="again"><button type="button" class="button" data-action="again">Spil igen</button></div>
    </div>`;
  }

  app.innerHTML = '<div class="panel"></div><div class="ledge" aria-hidden="true"><i></i><i></i><i></i></div><div class="guess" hidden><button type="button" class="lock" data-action="lock" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M4.5 13.2l5 5.6L19.8 5.2"/></svg></button></div><p class="offline" role="status" hidden>Forbinder igen …</p>';
  const panel = app.querySelector('.panel'), board = app.querySelector('.guess'), lock = app.querySelector('.lock'), offline = app.querySelector('.offline');

  function render() {
    const screen = last?.screen;
    const view = !me || form.open ? 'join' : screen.phase;
    const guessing = view === 'guess';
    panel.hidden = guessing;
    panel.style.display = guessing ? 'none' : '';
    board.hidden = !guessing;
    app.classList.toggle('framed', !guessing && view !== 'answer');
    if (me) window.Room.keepAwake(true);
    if (guessing) {
      shown = view;
      return drawGuess(screen.level);
    }
    const key = view === 'join' ? `join ${code} ${Boolean(last)} ${used} ${form.color} ${form.error}` : JSON.stringify([view, screen, me.id, me.name, me.color]);
    if (key === shown) return;
    const field = document.activeElement?.id, at = document.activeElement?.selectionStart;
    if (!shown.startsWith(view)) panel.scrollTop = 0;
    shown = key;
    panel.innerHTML = view === 'join' ? joinView() : view === 'lobby' ? lobbyView() : view === 'answer' ? answerView(screen) : endView(screen);
    if (view === 'answer') drawAnswer(screen);
    const again = field && panel.querySelector(`#${field}`);
    if (again) { again.focus(); again.setSelectionRange(at, at); }
  }

  /* ---------- A map that you can zoom and move ---------- */

  /*
   * paint(u): the content on top of the map. u is the number of map units for each px, so that pins keep their size.
   * tap(point): a short touch, in map units.
   * grab(x, y), drag(point), drop(): for something on the map that you can move with one finger.
   */
  function zoomMap(holder, { paint, tap, grab, drag, drop }) {
    let map = null, frame = 0, act = null;
    let size = { w: 1, h: 1 }, base = 1;                             // base: map units for each px without zoom.
    let eye = { x: WIDTH / 2, y: HEIGHT / 2, zoom: 1 };
    const fingers = new Map();
    const unit = () => base / eye.zoom;
    const toMap = (x, y) => {
      const r = holder.getBoundingClientRect();
      return [eye.x + (x - r.left - size.w / 2) * unit(), eye.y + (y - r.top - size.h / 2) * unit()];
    };
    const toScreen = ([x, y]) => {
      const r = holder.getBoundingClientRect();
      return [(x - eye.x) / unit() + size.w / 2 + r.left, (y - eye.y) / unit() + size.h / 2 + r.top];
    };

    /* Puts a point of the map under a point of the screen. */
    function hold([x, y], sx, sy) {
      const now = toMap(sx, sy);
      eye.x += x - now[0];
      eye.y += y - now[1];
    }

    /* The map stops a little outside its edge, so that a button does not cover the corner. */
    function limit(v, length, view) {
      const extra = 90 * unit();
      return view >= length + 2 * extra || eye.zoom <= 1.01 ? length / 2 : Math.min(length + extra - view / 2, Math.max(view / 2 - extra, v));
    }

    function draw() {
      if (!map) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const u = unit(), w = size.w * u, h = size.h * u;
        eye.x = limit(eye.x, WIDTH, w);
        eye.y = limit(eye.y, HEIGHT, h);
        map.setAttribute('viewBox', `${eye.x - w / 2} ${eye.y - h / 2} ${w} ${h}`);
        map.style.setProperty('--u', u);
        map.style.setProperty('--label', `${Math.min(14, Math.min(12, Math.max(8.5, size.w / 46)) + (eye.zoom - 1) * 2.2)}px`);
        holder.classList.toggle('zoomed', eye.zoom > 1.6);
        map.querySelector('.overlay').innerHTML = paint(u);
      });
    }

    function measure() {
      if (!holder.clientWidth || !map) return;
      size = { w: holder.clientWidth, h: holder.clientHeight };
      base = Math.max(WIDTH / size.w, HEIGHT / size.h);
      draw();
    }

    function show(level, label) {
      map?.remove();
      holder.insertAdjacentHTML('afterbegin', window.DKMap.level(level).svg({ around: true }));
      map = holder.querySelector('.map');
      map.setAttribute('preserveAspectRatio', 'none');
      map.setAttribute('aria-label', label);
      measure();
      return map;
    }

    function reset() {
      eye = { x: WIDTH / 2, y: HEIGHT / 2, zoom: 1 };
      fingers.clear();
      act = null;
      measure();
    }

    function zoomTo(zoom, point, x, y) {
      eye.zoom = Math.min(MOST_ZOOM, Math.max(1, zoom));
      hold(point, x, y);
      draw();
    }

    function pinch() {
      const [a, b] = [...fingers.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
    }

    function begin() {
      const p = pinch();
      act = { type: 'pinch', d: p.d, zoom: eye.zoom, point: toMap(p.x, p.y) };
    }

    holder.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || !map || e.button) return;
      e.preventDefault();
      try { holder.setPointerCapture(e.pointerId); } catch { /* A pointer that has already ended. */ }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) act = { type: grab?.(e.clientX, e.clientY) ? 'thing' : 'map', x: e.clientX, y: e.clientY, point: toMap(e.clientX, e.clientY), moved: false };
      else if (fingers.size === 2) {
        if (act?.type === 'thing') drop(false);
        begin();
      }
    });

    holder.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId) || !act) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (act.type === 'pinch') {
        if (fingers.size < 2) return;
        const p = pinch();
        return zoomTo(act.zoom * p.d / act.d, act.point, p.x, p.y);
      }
      if (!act.moved && Math.hypot(e.clientX - act.x, e.clientY - act.y) < 9) return;
      act.moved = true;
      if (act.type === 'thing') drag(toMap(e.clientX, e.clientY - (e.pointerType === 'mouse' ? 0 : FINGER)));
      else hold(act.point, e.clientX, e.clientY);
      draw();
    });

    /* One finger: tap, drag a thing, or move the map. Two fingers: zoom. */
    function finish(e) {
      if (!fingers.delete(e.pointerId) || !act) return;
      const done = act;
      if (fingers.size === 1) {
        // The other finger continues to move the map, and is not a tap.
        const [f] = fingers.values();
        act = { type: 'map', x: f.x, y: f.y, point: toMap(f.x, f.y), moved: true };
        return;
      }
      if (fingers.size) return begin();
      act = null;
      const up = e.type === 'pointerup';
      if (done.type === 'thing') drop(up && done.moved);
      else if (done.type === 'map' && !done.moved && up) tap(done.point, done.x, done.y);
      draw();
    }
    holder.addEventListener('pointerup', finish);
    holder.addEventListener('pointercancel', finish);
    holder.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoomTo(eye.zoom * Math.exp(-e.deltaY / 300), toMap(e.clientX, e.clientY), e.clientX, e.clientY);
    }, { passive: false });
    new ResizeObserver(measure).observe(holder);

    return { show, reset, measure, draw, toScreen, zoomTo, zoom: () => eye.zoom };
  }

  // Safari zooms the page with this event, also when touch-action is none.
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  /* ---------- The answer ---------- */

  function drawAnswer({ level, hits, near, spot, rows }) {
    // Your own pin comes last, so that it is on top.
    const list = rows.filter((r) => r.at).sort((a, b) => (a.id === me.id) - (b.id === me.id)).map((r) => ({ ...r, xy: project(r.at) }));
    let before = 0;
    const view = zoomMap(panel.querySelector('.small-map'), {
      paint: (u) =>
        list.filter((r) => r.to).map((r) => `<line class="ray${r.id === me.id ? ' mine' : ''}" x1="${r.xy[0]}" y1="${r.xy[1]}" x2="${r.to[0]}" y2="${r.to[1]}"/>`).join('') +
        (spot ? `<g transform="translate(${spot[0]} ${spot[1]}) scale(${u * 1.9})"><g class="target"><circle class="ring" r="8"/><circle class="core" r="4.4"/><circle class="dot" r="1.6"/></g></g>` : '') +
        list.map((r) => marker(r.color, initial(r.name), ...r.xy, { scale: u * (r.id === me.id ? 2.15 : 1.6) })).join(''),
      // Two quick taps zoom in on that place, and out again.
      tap(point, x, y) {
        const twice = performance.now() - before < 350;
        before = twice ? 0 : performance.now();
        if (twice) view.zoomTo(view.zoom() > 1.6 ? 1 : 3, point, x, y);
      }
    });
    view.show(level, 'Kort over Danmark med svaret og alle nåle. Knib for at zoome.').querySelectorAll('.zone').forEach((z, i) => {
      z.classList.toggle('hit', hits.includes(i));
      z.classList.toggle('near', near.includes(i));
    });
  }

  /* ---------- The guess ---------- */

  let lift = null;           // The place of a pin that you drag, in map units.
  let mapLevel = '', mapRound = null;

  const guessMap = zoomMap(board, {
    paint(u) {
      const at = lift || (guess.at && project(guess.at));
      return at ? marker(me.color, initial(me.name), at[0], at[1], { scale: u * 2.3 }) : '';
    },
    tap(point) { if (!guess.locked) place(point); },
    grab(x, y) {
      if (!guess.at || guess.locked) return false;
      const [sx, sy] = guessMap.toScreen(project(guess.at));
      return Math.abs(x - sx - 5) < 30 && y > sy - 66 && y < sy + 22;
    },
    drag(point) { lift = point; },
    drop(done) {
      const point = lift;
      lift = null;
      if (done && point) place(point);
    }
  });

  function drawGuess(level) {
    if (level !== mapLevel) guessMap.show(level, 'Kort over Danmark. Tryk for at sætte din nål.');
    mapLevel = level;
    if (mapRound !== guess.round) {
      lift = null;
      guessMap.reset();
    }
    mapRound = guess.round;
    lock.hidden = !guess.at;
    lock.setAttribute('aria-pressed', guess.locked);
    lock.setAttribute('aria-label', 'Jeg er klar');
    guessMap.measure();
  }

  function place(point) {
    // The pin stays on the map, also when the finger is outside it.
    const [x, y] = [Math.min(WIDTH, Math.max(0, point[0])), Math.min(HEIGHT, Math.max(0, point[1]))];
    guess.at = unproject([x, y]).map((n) => Math.round(n * 1e4) / 1e4);
    guess.locked = false;
    sendGuess();
    drawGuess(mapLevel);
  }

  /* ---------- Events ---------- */

  const actions = {
    color(el) { form.color = Number(el.dataset.n); render(); },
    rename() { form = { ...form, name: me.name, color: me.color, open: true }; render(); },
    leave() {
      room?.close();
      room = last = me = null;
      code = '';
      form = { ...form, open: false, error: '' };
      render();
    },
    again() { room.send({ t: 'again' }); },
    lock() {
      if (!guess.at) return;
      guess.locked = !guess.locked;
      waiting = true;
      room.send({ t: 'lock', round: guess.round, on: guess.locked });
      drawGuess(mapLevel);
    }
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) actions[el.dataset.action](el);
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'name') {
      form.name = e.target.value;
      panel.querySelector('.button').disabled = !form.name.trim();
    }
    if (e.target.id !== 'code') return;
    const typed = e.target.value.toUpperCase();
    if (!CODE.test(typed)) return;
    code = typed;
    form.error = '';
    e.target.blur();
    join();
  });

  function sendForm() {
    const name = form.name.trim() || me?.name;
    if (!last || !name) return;
    Object.assign(saved, { name, color: form.color });
    save();
    form.open = false;
    document.activeElement?.blur();
    if (!room.send({ t: 'join', name, color: form.color })) form.error = 'Der er ingen forbindelse. Prøv igen.';
  }

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    sendForm();
    render();
  });

  render();
  if (code) join();
})();
