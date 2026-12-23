(function () {
  'use strict';

  // "?test" plays a short game with sentences that are not in the real game.
  const TRIAL = new URLSearchParams(location.search).has('test');
  const PHRASES = new Map(window.PHRASES.filter((p) => Boolean(p.test) === TRIAL).map((p) => [p.id, p]));
  const { LEVELS, STANDARD, project, unproject, distance, width: WIDTH, height: HEIGHT } = window.DKMap;
  const STORE = `hvor-snakker-de-saadan${TRIAL ? '-test' : ''}`;
  const COLORS = ['#D7263D', '#F5B700', '#1E8E5A', '#7B3FA0'];
  const INK = ['#fff', '#111', '#fff', '#fff'];
  const VOLUME = 'hvor-snakker-de-saadan-lydstyrke';
  const NUMBERS_FROM = 20;      // Points. More chalk marks than this are too small to read.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  /*
   * The screen is a fixed 1600 x 900 classroom that is scaled to the window.
   * The blackboard, the wall map and the buttons stay in the page and move between these places.
   */
  const SCENES = {
    start: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1312, 790, 234], links: [966, 806, 326] },
    phrase: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1206, 790, 340], links: [966, 806, 220] },
    pins: { board: [135, 36, 560, 660], map: 'big', ledge: [171, 696, 320, 50], go: [135, 738, 560], links: [135, 834, 560] },
    answer: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1206, 790, 340], links: [966, 806, 220] },
    end: { board: [44, 36, 1512, 740], map: 'none', ledge: [80, 776, 500, 100], go: [1196, 802, 360], links: [44, 822, 220] }
  };
  const MAPS = {
    side: { rod: [981, 74, 560], paper: [991, 92, 540, 667], inner: [2, 8, 536, 651] },
    big: { rod: [784, 66, 662], paper: [794, 84, 642, 780], inner: [8, 8, 626, 764] }
  };

  const app = document.getElementById('app');
  const sound = new Audio();
  sound.preload = 'auto';
  let state = load();
  let M;                   // The map of the level.
  let shown = '';          // Which screen is on the board now. A new one gets the animations.
  let changedAt = 0;
  let infoOpen = false;
  let drawnPins = {};

  function fresh(keep = {}) {
    return { view: 'start', stage: 'phrase', order: [], pos: 0, team: 0, pins: {}, done: [], seen: keep.seen || [], teams: keep.teams || ['Hold 1', 'Hold 2', 'Hold 3'], level: keep.level || STANDARD };
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (saved && Array.isArray(saved.order) && saved.order.every((id) => PHRASES.has(id))) {
        return { ...fresh(), ...saved, level: LEVELS[saved.level] ? saved.level : STANDARD };
      }
    } catch { /* A damaged state starts a new game. */ }
    return fresh();
  }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* The game still works, but is not kept. */ }
  }

  function set(patch) {
    Object.assign(state, patch);
    save();
    render();
  }

  function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const phrase = () => PHRASES.get(state.order[state.pos]);
  const place = (p) => [p.lon, p.lat];
  const hitTypes = () => [['Rigtigt område', 3], ['Naboområde', 2], [`Max ${M.within} km væk`, 1]];
  const solo = () => state.teams.length === 1;
  const pinsOf = (id) => state.pins[id] || {};
  const scene = () => (state.view === 'play' ? state.stage : state.view);

  /* 3 for the correct zone, 2 for a neighbour zone, 1 for a pin that is close enough. */
  function accuracy(pin, target, km) {
    const zone = M.zoneAt(target), mine = M.zoneAt(pin), near = M.neighbours(zone);
    // A place without a zone, or an island without neighbours, uses a distance of a similar size.
    if (zone < 0 ? km <= 10 : mine === zone) return 3;
    if (near.length ? near.includes(mine) : km <= 25) return 2;
    return km <= M.within ? 1 : 0;
  }

  function results(id) {
    const target = place(PHRASES.get(id));
    const list = state.teams.map((_, team) => {
      const pin = pinsOf(id)[team];
      const km = pin ? distance(pin, target) : Infinity;
      return { team, km, hit: pin ? accuracy(pin, target, km) : 0 };
    });
    const best = Math.min(...list.map((r) => r.km));
    return list.map((r) => {
      const closest = !solo() && r.km < Infinity && r.km - best < 0.5;
      return { ...r, closest, points: r.hit + (closest ? 1 : 0) };
    });
  }

  function scores() {
    const sum = state.teams.map(() => 0);
    for (const id of state.done) results(id).forEach((r) => { sum[r.team] += r.points; });
    return sum;
  }

  /* ---------- Actions ---------- */

  const actions = {
    start() {
      const ids = [...PHRASES.keys()];
      const seen = state.seen.length < ids.length ? state.seen : [];
      const order = [...shuffle(ids.filter((id) => !seen.includes(id))), ...shuffle(seen)];
      set({ ...fresh({ ...state, seen }), order, view: 'play' });
    },
    teams(el) {
      const n = Number(el.dataset.n);
      set({ teams: Array.from({ length: n }, (_, i) => state.teams[i] || `Hold ${i + 1}`) });
    },
    level(el) {
      state.level = el.dataset.n;
      hangMap();
      set({});
    },
    place() { stopSound(); set({ stage: 'pins', team: 0 }); },
    back() { set({ stage: 'phrase' }); },
    team(el) { set({ team: Number(el.dataset.n) }); },
    reveal() {
      const id = phrase().id;
      set({ stage: 'answer', done: [...state.done, id], seen: [...new Set([...state.seen, id])] });
    },
    fix() {
      stopSound();
      set({ stage: 'pins', done: state.done.filter((id) => id !== phrase().id) });
    },
    next() {
      stopSound();
      if (state.pos + 1 >= state.order.length) set({ view: 'end' });
      else set({ pos: state.pos + 1, stage: 'phrase', team: 0 });
    },
    finish() { stopSound(); set({ view: 'end' }); },
    resume() { set({ view: 'play' }); },
    home() { stopSound(); set(fresh(state)); },
    sound() { playSound(); },
    info() { openInfo(); },
    closeInfo() { closeInfo(); },
    fullscreen() {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  function stopSound() { sound.pause(); sound.currentTime = 0; }

  const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5v17l14-8.5z"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.5h5v17H5zM14 3.5h5v17h-5z"/></svg>';

  /* Before the guess only a part of the recording plays. The rest can give the place away. */
  function range() {
    const { klip } = phrase();
    return state.stage === 'phrase' ? [klip.fra, klip.til] : [0, sound.duration || Infinity];
  }

  function player(p, form) {
    if (sound.dataset.id !== p.id) { sound.src = `lyd/${p.id}.m4a`; sound.dataset.id = p.id; }
    const bars = [...form].map((n) => `<i style="height:${8 + n * 10}%"></i>`).join('');
    return `<div class="player rise"><button type="button" data-action="sound"></button><div class="wave" aria-hidden="true">${bars}</div><p class="silent">Lyden kan ikke hentes.${state.stage === 'phrase' ? ' Læs sætningen højt.' : ''}</p></div>`;
  }

  function playSound() {
    const [from, to] = range();
    if (!sound.paused) return sound.pause();
    if (sound.currentTime < from || sound.currentTime >= to - 0.05) sound.currentTime = from;
    sound.play().catch(updatePlayer);
    requestAnimationFrame(follow);
  }

  function seek(wave, x) {
    const [from, to] = range(), r = wave.getBoundingClientRect();
    if (to === Infinity) return;
    sound.currentTime = from + Math.min(0.98, Math.max(0, (x - r.left) / r.width)) * (to - from);
    updatePlayer();
  }

  function follow() {
    updatePlayer();
    if (!sound.paused) requestAnimationFrame(follow);
  }

  function updatePlayer() {
    const el = app.querySelector('.view:not(.leaving) .player');
    if (!el) return;
    const [from, to] = range();
    if (sound.ended || (!sound.paused && sound.currentTime >= to)) {
      sound.pause();
      sound.currentTime = from;
    }
    el.classList.toggle('failed', Boolean(sound.error));
    const played = (sound.currentTime - from) / (to - from);
    el.querySelectorAll('.wave i').forEach((bar, i, all) => bar.classList.toggle('on', i / all.length < played));
    const btn = el.firstElementChild;
    if (btn.dataset.paused !== String(sound.paused)) {
      btn.dataset.paused = sound.paused;
      btn.innerHTML = sound.paused ? PLAY : PAUSE;
      btn.setAttribute('aria-label', sound.paused ? 'Afspil lyden' : 'Pause');
    }
  }

  /* [action, text, can it be used now] */
  function primary() {
    if (state.view === 'start') return ['start', 'Start spillet', true];
    if (state.view === 'end') return ['home', 'Nyt spil', true];
    if (state.stage === 'phrase') return ['place', solo() ? 'Sæt nålen' : 'Alle nåle er sat', true];
    if (state.stage === 'pins') return ['reveal', 'Vis stedet', Object.keys(pinsOf(phrase().id)).length > 0];
    return ['next', state.pos + 1 < state.order.length ? 'Næste' : solo() ? 'Vis resultatet' : 'Vis vinderen', true];
  }

  /* ---------- Small parts ---------- */

  const badge = (i, cls = '') => `<span class="badge ${cls}" style="background:${COLORS[i]};color:${INK[i]}">${i + 1}</span>`;
  const km = (n) => `${Math.round(n).toLocaleString('da-DK')} km`;
  const link = (action, text) => `<button type="button" class="link" data-action="${action}">${text}</button>`;

  /* Chalk tally marks. The last "gained" strokes are drawn while you watch. */
  function tally(n, gained = 0, delay = 0, step = 0.22, unit = 'point') {
    let strokes = '';
    let x = 0, k = 0;
    const stroke = (d) => {
      const late = k >= n - gained;
      strokes += `<path pathLength="1" d="${d}"${late ? ` class="draw" style="--d:${(delay + (k - (n - gained)) * step).toFixed(2)}s"` : ''}/>`;
      k++;
    };
    for (let left = n; left > 0; left -= 5) {
      const up = Math.min(left, 4);
      for (let i = 0; i < up; i++) stroke(`M${x + 6 + i * 13} 5l-2 34`);
      if (left >= 5) stroke(`M${x} 30l52-18`);
      x += up * 13 + 16;
    }
    const w = Math.max(x - 8, 10);
    return `<svg class="tally" width="${w}" height="42" viewBox="0 0 ${w} 42" role="img" aria-label="${n} ${unit}">${strokes}</svg>`;
  }

  function scoreRow(gained) {
    const sum = scores();
    const numbers = Math.max(...sum) >= NUMBERS_FROM;
    return `<div class="scores">${state.teams.map((t, i) => {
      const g = gained ? gained[i] : 0;
      return `<div class="score">${badge(i)}<span class="name">${esc(t)}</span><span class="marks">${numbers ? `<b class="sum">${sum[i]}</b>` : tally(sum[i], g, 1.7)}${g ? `<b class="gain pop" style="--d:2.1s">+${g}</b>` : ''}</span></div>`;
    }).join('')}</div>`;
  }

  /* Words appear one after another, like chalk writing. */
  function written(text, start = 0.3, step = 0.11) {
    return String(text).split(/\s+/).map((word, i) => `<span class="word" style="--d:${(start + i * step).toFixed(2)}s">${esc(word)}</span>`).join(' ');
  }

  /* ---------- Views ---------- */

  function startView() {
    const n = state.teams.length;
    const rows = state.teams.map((t, i) => `<div class="seat rise" style="--d:${(0.3 + i * 0.08).toFixed(2)}s">${badge(i, 'big')}<input data-team="${i}" value="${esc(t)}" maxlength="18" autocomplete="off" aria-label="Navn på hold ${i + 1}">${i === n - 1 && n > 1 ? `<button type="button" class="remove" data-action="teams" data-n="${n - 1}" aria-label="Fjern hold ${i + 1}">&#215;</button>` : '<span class="remove"></span>'}</div>`).join('');
    const add = n < 4 ? `<button type="button" class="add rise" style="--d:${(0.3 + n * 0.08).toFixed(2)}s" data-action="teams" data-n="${n + 1}"><span aria-hidden="true">+</span>Tilføj hold</button>` : '';
    const levels = Object.entries(LEVELS).map(([key, { name }]) => `<button type="button" data-action="level" data-n="${key}" aria-pressed="${key === state.level}">${name}</button>`).join('');
    return `<h1 class="title"><span class="write" style="--d:.2s">Danske</span> <span class="write" style="--d:.7s">dialekter</span></h1>
      ${TRIAL ? `<p class="trial rise" style="--d:.9s">Prøvespil med ${PHRASES.size} sætninger</p>` : ''}
      <button type="button" class="info rise" style="--d:.5s" data-action="info" aria-label="Sådan spiller man">i</button>
      <div class="seats">${rows}${add}</div>
      <div class="levels rise" style="--d:.7s" role="group" aria-label="Sværhed">${levels}</div>`;
  }

  function phraseView(p) {
    return `<p class="counter rise" style="--d:.15s">${state.pos + 1} af ${state.order.length}</p>
      <div class="sentence"><h1 class="fit">${written(p.tekst, 0.35, 0.13)}</h1></div>
      ${player(p, p.klip.form)}
      ${scoreRow()}`;
  }

  function pinsView(p) {
    const pins = pinsOf(p.id);
    const rows = state.teams.map((t, i) => {
      const where = pins[i] ? M.zoneName(M.zoneAt(pins[i])) || 'Uden for områderne' : 'Mangler';
      return `<button type="button" class="team rise ${i === state.team ? 'active' : ''} ${pins[i] ? '' : 'missing'}" style="--d:${(0.3 + i * 0.08).toFixed(2)}s" data-action="team" data-n="${i}" aria-pressed="${i === state.team}">${badge(i, 'mid')}<span class="text"><span class="name">${esc(t)}</span><span class="where">${esc(where)}</span></span></button>`;
    }).join('');
    const question = solo() ? 'Hvor sætter du <em>nålen</em>?' : `Hvor satte <em>${esc(state.teams[state.team])}</em> nålen?`;
    return `<div class="ask"><h1 class="fit rise" style="--d:.2s">${question}</h1></div>
      <p class="hint rise" style="--d:.25s">Klik på kortet.</p>
      <div class="team-list">${rows}</div>`;
  }

  function answerView(p) {
    const gained = results(p.id).map((r) => r.points);
    return `<div class="story"><div class="inner">
        <div class="place"><h1><span class="write" style="--d:.45s">${esc(p.sted)}</span></h1><p class="region rise" style="--d:.7s">${esc(p.egn)}</p></div>
        <p class="danish rise" style="--d:.8s">${esc(p.dansk)}</p>
        <div class="details rise" style="--d:.9s">
          <div><h2>På dialekt</h2><p class="dialect">${esc(p.tekst)}</p></div>
          <div><h2>Historien</h2><p>${esc(p.fakta)}</p></div>
        </div>
        ${player(p, p.form)}
      </div></div>
      ${scoreRow(gained)}`;
  }

  /* One player has no opponent, so the board shows the points and how close the pins were. */
  function soloEndView() {
    const hits = state.done.map((id) => results(id)[0].hit);
    const types = hitTypes();
    const title = hits.length ? `${scores()[0]} af ${hits.length * types[0][1]} point` : 'Ingen point endnu';
    const counts = [...types, ['Længere væk', 0]].map(([text, points]) => [text, hits.filter((h) => h === points).length]);
    const numbers = Math.max(...counts.map(([, n]) => n)) >= NUMBERS_FROM;
    const rows = counts.map(([text, n], i) => {
      const delay = 0.5 + i * 0.3;
      const marks = numbers ? `<b class="sum">${n}</b>` : n ? tally(n, n, delay + 0.2, Math.min(0.12, 1.4 / n), 'gange') : '<span class="none">0</span>';
      return `<li class="rise" style="--d:${delay.toFixed(2)}s"><span class="name">${text}</span><span class="marks">${marks}</span></li>`;
    }).join('');
    return `<div class="winner"><h1 class="fit"><span class="write" style="--d:.3s">${title}</span></h1></div><ol class="final">${rows}</ol>`;
  }

  function endView() {
    if (solo()) return soloEndView();
    const sum = scores();
    const top = Math.max(...sum);
    const winners = state.teams.filter((_, i) => sum[i] === top).map(esc);
    const title = !state.done.length ? 'Ingen point endnu' : winners.length > 1 ? `Uafgjort: ${winners.join(' og ')}` : `${winners[0]} vinder`;
    const ranked = sum.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
    const last = ranked.length - 1;
    // The last place comes first, so the winner is the last to appear.
    const rows = ranked.map(({ s, i }, rank) => {
      const delay = 0.5 + (last - rank) * 0.55;
      const strokes = s ? tally(s, s, delay + 0.2, Math.min(0.12, 1.4 / s)) : '<span class="none">0</span>';
      const marks = top >= NUMBERS_FROM ? `<b class="sum">${s} point</b>` : strokes;
      return `<li class="rise ${s === top && state.done.length ? 'first' : ''}" style="--d:${delay.toFixed(2)}s">${badge(i, 'big')}<span class="name">${esc(state.teams[i])}</span><span class="marks">${marks}</span></li>`;
    }).join('');
    return `<div class="winner"><h1 class="fit"><span class="write" style="--d:${(0.7 + last * 0.55).toFixed(2)}s">${title}</span></h1></div><ol class="final">${rows}</ol>`;
  }

  const VIEWS = { start: startView, phrase: () => phraseView(phrase()), pins: () => pinsView(phrase()), answer: () => answerView(phrase()), end: endView };

  const PRINTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-3M7 14h10v7H7z"/></svg>';
  const CORNERS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';

  function linksFor(name) {
    if (name === 'start') {
      return `<a class="link" href="kort.html${location.search}">${PRINTER}<span>Print kortene</span></a>
        <button type="button" class="link" data-action="fullscreen">${CORNERS}<span>Fuld skærm</span></button>`;
    }
    if (name === 'phrase') return link('finish', 'Stop spil');
    if (name === 'pins') return link('back', 'Tilbage') + link('finish', 'Stop spil');
    if (name === 'answer') return link('fix', solo() ? 'Ret nålen' : 'Ret nålene') + link('finish', 'Stop spil');
    return state.done.length < state.order.length ? link('resume', 'Fortsæt spillet') : '';
  }

  /* ---------- The stage ---------- */

  // The light and the shadow of the round pin heads.
  const SHINE = `<defs><radialGradient id="shine" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-opacity=".42"/></radialGradient></defs>`;

  function speaker(loud) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9z"/>${loud ? '<path class="waves" d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.4a8 8 0 0 1 0 11.2"/>' : ''}</svg>`;
  }

  app.innerHTML = `<div class="stage booting">
    <div class="wall">
      <div class="rod top"><svg class="cord" viewBox="0 0 560 60" preserveAspectRatio="none" aria-hidden="true"><path d="M26 60L280 7L534 60"/></svg><i class="nail"></i></div>
      <div class="paper"><div class="map-inner"></div></div>
      <div class="rod bottom"></div>
    </div>
    <div class="board"></div>
    <div class="ledge"><i class="chalk white"></i><i class="chalk yellow"></i><i class="eraser"></i><i class="dust"></i><i class="chalk pink"></i></div>
    <nav class="links"></nav>
    <button type="button" class="go"></button>
    <div class="volume">${speaker(true)}<input type="range" min="0" max="1" step="0.01" aria-label="Lydstyrke">${speaker(false)}</div>
  </div>`;
  const stage = app.firstElementChild;
  const $ = (s) => stage.querySelector(s);
  const wall = $('.wall'), board = $('.board'), ledge = $('.ledge'), nav = $('.links'), go = $('.go'), volume = $('.volume input');
  let map, overlay, zonePaths;

  function hangMap() {
    M = window.DKMap.level(state.level);
    $('.map-inner').innerHTML = M.svg();
    map = $('.map');
    overlay = $('.overlay');
    zonePaths = [...map.querySelectorAll('.zone')];
    map.insertAdjacentHTML('afterbegin', SHINE);
  }
  hangMap();

  const box = (el, x, y, w, h) => {
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    if (w !== undefined) el.style.width = `${w}px`;
    if (h !== undefined) el.style.height = `${h}px`;
  };

  /* Buttons slide a short way. For a long way they fade out and in, so they do not fly over the board. */
  function move(el, x, y, w, h) {
    const far = el.style.left && Math.abs(parseFloat(el.style.left) - x) > 200;
    el.classList.toggle('jump', far);
    box(el, x, y, w, h);
    if (far && !calm.matches) el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.75 }, {}], { duration: 1000, easing: 'ease' });
  }

  function layout(name) {
    const s = SCENES[name];
    stage.dataset.scene = name;
    box(board, ...s.board);
    const [lx, ly, lw, chalk] = s.ledge;
    box(ledge, lx, ly, lw);
    ledge.style.setProperty('--chalk-x', `${chalk}px`);
    move(go, s.go[0], s.go[1], s.go[2]);
    move(nav, ...s.links);

    // A hidden map is rolled up where the small map hangs.
    const rolled = s.map === 'none';
    const m = MAPS[rolled ? 'side' : s.map];
    const [rx, ry, rw] = m.rod;
    const [px, py, pw, ph] = m.paper;
    wall.classList.toggle('rolled', rolled);
    box($('.rod.top'), rx, ry, rw);
    box($('.rod.bottom'), rx, rolled ? ry + 18 : py + ph - 2, rw);
    box($('.paper'), px, py, pw, rolled ? 0 : ph);
    box($('.map-inner'), ...m.inner);
  }

  /* Shrink text until it fits its box. */
  function fit(el, holder, min) {
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (size > min && (el.offsetHeight > holder.clientHeight || el.scrollWidth > holder.clientWidth + 1)) {
      el.style.fontSize = `${size -= 2}px`;
    }
  }

  function tidy(view) {
    const row = view.querySelector('.scores');
    if (row) {
      row.classList.remove('stacked');
      if (row.scrollWidth > row.clientWidth + 1) row.classList.add('stacked');
    }
    view.querySelectorAll('.fit').forEach((el) => fit(el, el.parentElement, el.closest('.ask') ? 26 : 34));
    const story = view.querySelector('.story');
    if (story) {
      let k = 1;
      story.style.setProperty('--k', k);
      while (k > 0.6 && story.firstElementChild.offsetHeight > story.clientHeight + 1) story.style.setProperty('--k', (k -= 0.04).toFixed(2));
    }
  }

  function showView(name, isNew) {
    const [, , w, h] = SCENES[name].board;
    const view = document.createElement('div');
    view.className = `view view-${name}${isNew ? ' enter' : ''}`;
    view.style.width = `${w - 40}px`;
    view.style.height = `${h - 40}px`;
    view.innerHTML = VIEWS[name]();
    board.querySelectorAll('.view').forEach((old) => {
      if (!isNew || calm.matches) return old.remove();
      old.classList.add('leaving');
      old.inert = true;
      setTimeout(() => old.remove(), 260);
    });
    board.append(view);
    tidy(view);
    if (isNew && !calm.matches) window.writeChalk(view);
  }

  /* ---------- What is drawn on the wall map ---------- */

  function marker(i, x, y, drop) {
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><g class="pin${drop ? ' drop' : ''}">
      <path class="cast" d="M0 0L8 -4.5"/><ellipse class="cast" cx="12.5" cy="-7.5" rx="7" ry="4.6" transform="rotate(-28 12.5 -7.5)"/>
      <path class="needle" d="M0 0L1.6 -10"/>
      <circle class="head" cx="2.6" cy="-15.6" r="7.7" fill="${COLORS[i]}"/><circle cx="2.6" cy="-15.6" r="7.7" fill="url(#shine)"/>
      <text x="2.6" y="-15.4" dy=".35em" fill="${INK[i]}">${i + 1}</text>
      <ellipse class="spot" cx="-.2" cy="-19.8" rx="2.3" ry="1.3" transform="rotate(-35 -.2 -19.8)"/>
    </g></g>`;
  }

  /* Put each distance next to its pin without covering another pin, another distance or the answer. */
  function placeLabels(items, target) {
    const taken = [[target[0] - 10, target[1] - 10, 20, 20]];
    for (const it of items) taken.push([it.x - 6, it.y - 24, 17, 24]);
    const over = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
    for (const it of items) {
      const text = it.el.querySelector('text'), rect = it.el.querySelector('rect');
      const w = text.getComputedTextLength() + 11, h = 15;
      const spots = [[9, -22], [-9 - w, -22], [9, -6], [-9 - w, -6], [-w / 2, -39], [-w / 2, 3], [9, -39], [-9 - w, -39], [9, 10], [-9 - w, 10], [-w / 2, -56], [-w / 2, 20], [9, -56], [-9 - w, -56], [9, 26], [-9 - w, 26]];
      let best = null;
      for (const [dx, dy] of spots) {
        const r = [it.x + dx, it.y + dy, w, h];
        const outside = w * h - over(r, [1, 1, WIDTH - 2, HEIGHT - 2]);
        const cost = outside * 10 + taken.reduce((sum, t) => sum + over(r, t), 0);
        if (!best || cost < best.cost) best = { dx, dy, r, cost };
        if (!cost) break;
      }
      taken.push(best.r);
      rect.setAttribute('x', best.dx);
      rect.setAttribute('y', best.dy);
      rect.setAttribute('width', w);
      text.setAttribute('x', best.dx + w / 2);
      text.setAttribute('y', best.dy + 11);
    }
  }

  function grow(lines, delay, time) {
    const begin = performance.now() + delay;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - begin) / time));
      const eased = 1 - (1 - t) ** 3;
      for (const l of lines) {
        l.el.setAttribute('x2', l.x1 + (l.x2 - l.x1) * eased);
        l.el.setAttribute('y2', l.y1 + (l.y2 - l.y1) * eased);
      }
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function drawMap(name, isNew) {
    const p = name === 'pins' || name === 'answer' ? phrase() : null;
    const hit = name === 'answer' ? M.zoneAt(place(p)) : -1;
    const near = M.neighbours(hit);
    zonePaths.forEach((z, i) => {
      z.classList.toggle('hit', i === hit);
      z.classList.toggle('near', near.includes(i));
    });
    stage.classList.toggle('placing', name === 'pins');
    map.setAttribute('aria-label', name === 'pins' ? 'Kort over Danmark. Klik for at sætte en nål.' : name === 'answer' ? `Kort over Danmark. Svaret er ${p.sted}.` : 'Kort over Danmark med områder');

    if (!p) {
      overlay.innerHTML = '';
      drawnPins = {};
      return;
    }
    const pins = Object.entries(pinsOf(p.id)).filter(([i]) => state.teams[i]).map(([i, pin]) => {
      const [x, y] = project(pin);
      return { i: Number(i), x, y, key: `${x.toFixed(1)},${y.toFixed(1)}` };
    });

    if (name === 'pins') {
      overlay.innerHTML = pins.map((q) => marker(q.i, q.x, q.y, drawnPins[q.i] !== q.key)).join('');
      drawnPins = Object.fromEntries(pins.map((q) => [q.i, q.key]));
      return;
    }

    // The answer. A screen that is only redrawn keeps what it shows.
    if (!isNew) return;
    const [tx, ty] = project(place(p));
    const list = results(p.id);
    const still = calm.matches;
    const order = [...pins].sort((a, b) => list[b.i].km - list[a.i].km);   // The closest distance comes last.
    overlay.innerHTML =
      pins.map((q) => `<line class="ray" data-i="${q.i}" x1="${q.x}" y1="${q.y}" x2="${still ? tx : q.x}" y2="${still ? ty : q.y}"/>`).join('') +
      `<g transform="translate(${tx} ${ty})"><g class="target pop" style="--d:.8s"><circle class="ring" r="10"/><circle class="core" r="4.4"/><circle class="dot" r="1.6"/></g><circle class="pulse" r="9"/></g>` +
      pins.map((q) => marker(q.i, q.x, q.y, false)).join('') +
      order.map((q, n) => `<g class="distance" data-i="${q.i}" transform="translate(${q.x} ${q.y})"><g class="pop${list[q.i].closest ? ' closest' : ''}" style="--d:${(1.5 + n * 0.25).toFixed(2)}s"><rect height="15" rx="3"/><text>${km(list[q.i].km)}</text></g></g>`).join('');
    placeLabels(order.map((q) => ({ x: q.x, y: q.y, el: overlay.querySelector(`.distance[data-i="${q.i}"]`) })), [tx, ty]);
    if (!still) grow(pins.map((q) => ({ el: overlay.querySelector(`.ray[data-i="${q.i}"]`), x1: q.x, y1: q.y, x2: tx, y2: ty })), 950, 700);
    drawnPins = {};
  }

  function render() {
    const name = scene();
    const key = name === 'start' || name === 'end' ? name : `${name}:${state.pos}`;
    const isNew = key !== shown;
    shown = key;
    if (isNew) changedAt = performance.now();

    const focus = document.activeElement?.dataset;
    const again = focus?.action ? `.view:not(.leaving) [data-action="${focus.action}"]${focus.n ? `[data-n="${focus.n}"]` : ''}` : null;

    layout(name);
    showView(name, isNew);
    drawMap(name, isNew);

    const [action, text, ready] = primary();
    go.dataset.action = action;
    go.textContent = text;
    go.disabled = !ready;
    nav.innerHTML = linksFor(name);
    updatePlayer();
    if (again && !isNew) stage.querySelector(again)?.focus({ preventScroll: true });
  }

  /* ---------- The info note ---------- */

  function openInfo() {
    if (infoOpen) return;
    infoOpen = true;
    const note = document.createElement('div');
    note.className = 'note-layer';
    note.innerHTML = `<div class="shade" data-action="closeInfo"></div>
      <div class="note" role="dialog" aria-modal="true" aria-labelledby="note-title">
        <div class="rod"></div>
        <div class="sheet-paper"><div>
          <h2 id="note-title">Sådan spiller man</h2>
          <ol>
            <li>Lyt til optagelsen</li>
            <li>${solo() ? 'Sæt en nål på kortet' : 'Hvert hold sætter en nål på kortet'}</li>
            <li>${solo() ? 'Du får' : 'Hvert hold får'} point baseret på dette:</li>
          </ol>
          <dl>
            ${hitTypes().map(([text, points]) => `<div><dt>${text}</dt><dd>${points} point</dd></div>`).join('')}
            ${solo() ? '' : '<div class="extra"><dt>Tættest af alle hold</dt><dd>+1 ekstra</dd></div>'}
          </dl>
        </div></div>
        <div class="rod"></div>
        <button type="button" class="close" data-action="closeInfo">Luk</button>
      </div>`;
    stage.append(note);
    for (const el of stage.children) if (el !== note) el.inert = true;
    note.querySelector('.close').focus({ preventScroll: true });
  }

  function closeInfo() {
    const note = $('.note-layer');
    if (!note) return;
    infoOpen = false;
    note.remove();
    for (const el of stage.children) el.inert = false;
    $('.view:not(.leaving) .info')?.focus({ preventScroll: true });
  }

  /* ---------- Events ---------- */

  // A double click must not jump over a screen.
  const tooSoon = () => performance.now() - changedAt < 450;

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) {
      if (el === go && tooSoon()) return;
      return actions[el.dataset.action](el);
    }
    if (!e.target.closest('.placing .map')) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse());
    const id = phrase().id;
    const pins = { ...pinsOf(id), [state.team]: unproject([pt.x, pt.y]) };
    const missing = state.teams.findIndex((_, i) => !pins[i]);
    set({ pins: { ...state.pins, [id]: pins }, team: missing < 0 ? state.team : missing });
  });

  let dragged = null;
  document.addEventListener('pointerdown', (e) => {
    const wave = e.button === 0 && e.target.closest('.view:not(.leaving) .wave');
    if (!wave) return;
    e.preventDefault();
    dragged = wave;
    wave.setPointerCapture(e.pointerId);
    seek(wave, e.clientX);
  });
  document.addEventListener('pointermove', (e) => { if (dragged?.isConnected) seek(dragged, e.clientX); });
  document.addEventListener('pointercancel', () => { dragged = null; });
  document.addEventListener('pointerup', (e) => {
    dragged = null;
    if (e.target.matches?.('input[type=range]')) e.target.blur();   // The space bar and the arrow keys must still control the game.
  });

  document.addEventListener('input', (e) => {
    if (!e.target.matches('[data-team]')) return;
    state.teams[e.target.dataset.team] = e.target.value;
    save();
  });

  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (infoOpen) {
      if (e.key === 'Escape') closeInfo();
      return;
    }
    if (e.target.matches('input')) {
      if (e.key === 'Enter') e.target.blur();
      return;
    }
    if (e.key === 'f' || e.key === 'F') return actions.fullscreen();
    if (state.view === 'play' && state.stage === 'pins' && state.teams[e.key - 1] !== undefined) return set({ team: e.key - 1 });
    if ((e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest('button, a'))) && !e.repeat) {
      if (state.view !== 'play') return;
      const [action, , ready] = primary();
      e.preventDefault();
      if (ready && !tooSoon()) actions[action]();
    }
  });

  for (const type of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'error']) sound.addEventListener(type, updatePlayer);

  function setVolume(v) {
    // The ear hears equal steps when the amplitude grows faster than the slider.
    sound.volume = v ** 1.7;
    volume.value = v;
    volume.parentElement.style.setProperty('--v', v);
    try { localStorage.setItem(VOLUME, v); } catch { /* The slider still works, but is not kept. */ }
  }

  function savedVolume() {
    try {
      const v = parseFloat(localStorage.getItem(VOLUME));
      return v >= 0 && v <= 1 ? v : 0.8;
    } catch { return 0.8; }
  }

  volume.addEventListener('input', () => setVolume(Number(volume.value)));
  setVolume(savedVolume());

  function resize() {
    stage.style.setProperty('--scale', Math.min(window.innerWidth / 1600, window.innerHeight / 900));
  }
  window.addEventListener('resize', resize);
  resize();

  // Wait for the chalk handwriting, then roll the map down.
  const fonts = Promise.all(['400 1em Kalam', '400 1em Andika', '700 1em Andika'].map((f) => document.fonts.load(f)));
  Promise.race([fonts, new Promise((done) => setTimeout(done, 1200))]).catch(() => {}).then(() => {
    layout(scene());
    if (scene() !== 'end') {
      const m = MAPS[SCENES[scene()].map];
      box($('.paper'), ...m.paper.slice(0, 3), 0);
      box($('.rod.bottom'), m.rod[0], m.rod[1] + 18, m.rod[2]);
    }
    stage.getBoundingClientRect();   // Place everything before the first movement.
    stage.classList.remove('booting');
    render();
  });
})();
