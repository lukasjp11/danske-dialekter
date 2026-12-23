(function () {
  'use strict';

  // "?test" plays a short game with sentences that are not in the real game.
  const TRIAL = new URLSearchParams(location.search).has('test');
  const PHRASES = new Map(window.PHRASES.filter((p) => Boolean(p.test) === TRIAL).map((p) => [p.id, p]));
  const M = window.DKMap;
  const STORE = `hvor-snakker-de-saadan${TRIAL ? '-test' : ''}`;
  const COLORS = ['#D7263D', '#F5B700', '#1E8E5A', '#7B3FA0'];
  const INK = ['#fff', '#111', '#fff', '#fff'];
  const VOLUME = 'hvor-snakker-de-saadan-lydstyrke';
  const WITHIN = 75;            // km. A pin this close gives a point, also outside the zones that count.
  const NUMBERS_FROM = 20;      // Points. More chalk marks than this are too small to read.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  /*
   * The screen is a fixed 1600 x 900 classroom that is scaled to the window.
   * The blackboard, the wall map and the buttons stay in the page and move between these places.
   */
  const SCENES = {
    start: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1286, 790, 260], links: [976, 806, 290] },
    phrase: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1186, 790, 360], links: [976, 806, 200] },
    pins: { board: [135, 36, 560, 660], map: 'big', ledge: [171, 696, 320, 50], go: [135, 738, 560], links: [135, 834, 560] },
    answer: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1186, 790, 360], links: [976, 806, 200] },
    end: { board: [44, 36, 1512, 740], map: 'none', ledge: [80, 776, 500, 100], go: [1196, 802, 360], links: [44, 822, 220] }
  };
  const MAPS = {
    side: { rod: [966, 30, 590], paper: [976, 48, 570, 711], inner: [2, 8, 566, 695] },
    big: { rod: [765, 18, 700], paper: [775, 36, 680, 828], inner: [8, 8, 664, 812] }
  };

  const app = document.getElementById('app');
  const sound = new Audio();
  sound.preload = 'auto';
  let state = load();
  let started = '';        // The sentence whose clip the family has started.
  let shown = '';          // Which screen is on the board now. A new one gets the animations.
  let changedAt = 0;
  let infoOpen = false;
  let drawnPins = {};

  function fresh(keep = {}) {
    return { view: 'start', stage: 'phrase', order: [], pos: 0, team: 0, pins: {}, done: [], seen: keep.seen || [], teams: keep.teams || ['Hold 1', 'Hold 2', 'Hold 3'] };
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (saved && Array.isArray(saved.order) && saved.order.every((id) => PHRASES.has(id))) return saved;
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
  const pinsOf = (id) => state.pins[id] || {};
  const scene = () => (state.view === 'play' ? state.stage : state.view);

  /* 3 for the correct zone, 2 for a neighbour zone, 1 for a pin that is close enough. */
  function accuracy(pin, target, km) {
    const zone = M.zoneAt(target), mine = M.zoneAt(pin), near = M.neighbours(zone);
    // A place without a zone, or an island without neighbours, uses a distance of a similar size.
    if (zone < 0 ? km <= 10 : mine === zone) return 3;
    if (near.length ? near.includes(mine) : km <= 25) return 2;
    return km <= WITHIN ? 1 : 0;
  }

  function results(id) {
    const target = place(PHRASES.get(id));
    const list = state.teams.map((_, team) => {
      const pin = pinsOf(id)[team];
      const km = pin ? M.distance(pin, target) : Infinity;
      return { team, km, hit: pin ? accuracy(pin, target, km) : 0 };
    });
    const best = Math.min(...list.map((r) => r.km));
    return list.map((r) => {
      const closest = r.km < Infinity && r.km - best < 0.5;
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
      set({ ...fresh({ seen, teams: state.teams }), order, view: 'play' });
    },
    teams(el) {
      const n = Number(el.dataset.n);
      set({ teams: Array.from({ length: n }, (_, i) => state.teams[i] || `Hold ${i + 1}`) });
    },
    listen() { playClip(); },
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
    sound() {
      if (sound.paused) sound.play().catch(updatePlayer);
      else sound.pause();
    },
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
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function useSound(p) {
    if (sound.dataset.id !== p.id) { sound.src = `lyd/${p.id}.m4a`; sound.dataset.id = p.id; }
  }

  /* Before the guess only a part of the recording plays. The rest can give the place away. */
  function clip(p) {
    useSound(p);
    const bars = [...p.klip.form].map((n) => `<i style="height:${8 + n * 10}%"></i>`).join('');
    return `<div class="clip rise" style="--d:.3s"><button type="button" data-action="listen"></button><div class="wave" aria-hidden="true">${bars}</div><p class="silent">Lyden kan ikke hentes. Læs sætningen højt.</p></div>`;
  }

  function playClip() {
    const p = phrase(), { fra, til } = p.klip;
    if (!sound.paused) return sound.pause();
    if (sound.currentTime < fra || sound.currentTime >= til - 0.05) sound.currentTime = fra;
    started = p.id;
    sound.play().catch(updateClip);
    updateGo();
    requestAnimationFrame(follow);
  }

  function seekClip(wave, x) {
    const { fra, til } = phrase().klip, r = wave.getBoundingClientRect();
    const part = Math.min(0.98, Math.max(0, (x - r.left) / r.width));
    sound.currentTime = fra + part * (til - fra);
    updateClip();
  }

  function follow() {
    updateClip();
    if (!sound.paused && scene() === 'phrase') requestAnimationFrame(follow);
  }

  function updateClip() {
    const el = app.querySelector('.view-phrase:not(.leaving) .clip');
    if (!el) return;
    const { fra, til } = phrase().klip;
    if (sound.ended || (!sound.paused && sound.currentTime >= til)) {
      sound.pause();
      sound.currentTime = fra;
    }
    el.classList.toggle('failed', Boolean(sound.error));
    const played = (sound.currentTime - fra) / (til - fra);
    el.querySelectorAll('.wave i').forEach((bar, i, all) => bar.classList.toggle('on', i / all.length < played));
    const btn = el.firstElementChild;
    if (btn.dataset.icon !== String(sound.paused)) {
      btn.dataset.icon = sound.paused;
      btn.innerHTML = sound.paused ? PLAY : PAUSE;
      btn.setAttribute('aria-label', sound.paused ? 'Afspil lyden' : 'Pause');
    }
  }

  function player(p) {
    useSound(p);
    return `<div class="player rise" style="--d:.95s"><button type="button" data-action="sound"></button><input type="range" min="0" step="0.1" value="0" aria-label="Sted i optagelsen"><span class="time"></span></div>`;
  }

  function updatePlayer() {
    const el = app.querySelector('.view:not(.leaving) .player');
    if (!el) return;
    const [btn, bar, time] = el.children;
    const total = sound.duration || 0;
    btn.innerHTML = sound.paused ? PLAY : PAUSE;
    btn.setAttribute('aria-label', sound.paused ? 'Hør dialekten' : 'Pause');
    bar.max = total || 1;
    bar.value = sound.currentTime;
    bar.style.setProperty('--played', `${total ? sound.currentTime / total * 100 : 0}%`);
    time.textContent = sound.error ? 'Ingen lyd' : total ? `${clock(sound.currentTime)} / ${clock(total)}` : '';
  }

  /* [action, text, can it be used now] */
  function primary() {
    if (state.view === 'start') return ['start', 'Start spillet', true];
    if (state.view === 'end') return ['home', 'Nyt spil', true];
    if (state.stage === 'phrase' && started !== phrase().id && !sound.error) return ['listen', 'Afspil lyden', true];
    if (state.stage === 'phrase') return ['place', 'Alle nåle er sat', true];
    if (state.stage === 'pins') return ['reveal', 'Vis stedet', Object.keys(pinsOf(phrase().id)).length > 0];
    return ['next', state.pos + 1 < state.order.length ? 'Næste' : 'Vis vinderen', true];
  }

  /* ---------- Small parts ---------- */

  const badge = (i, cls = '') => `<span class="badge ${cls}" style="background:${COLORS[i]};color:${INK[i]}">${i + 1}</span>`;
  const km = (n) => `${Math.round(n).toLocaleString('da-DK')} km`;
  const link = (action, text) => `<button type="button" class="link" data-action="${action}">${text}</button>`;

  /* Chalk tally marks. The last "gained" strokes are drawn while you watch. */
  function tally(n, gained = 0, delay = 0, step = 0.22) {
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
    return `<svg class="tally" width="${w}" height="42" viewBox="0 0 ${w} 42" role="img" aria-label="${n} point">${strokes}</svg>`;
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
    const rows = state.teams.map((t, i) => `<div class="seat rise" style="--d:${(0.3 + i * 0.08).toFixed(2)}s">${badge(i, 'big')}<input data-team="${i}" value="${esc(t)}" maxlength="18" autocomplete="off" aria-label="Navn på hold ${i + 1}">${i === n - 1 && n > 2 ? `<button type="button" class="remove" data-action="teams" data-n="${n - 1}" aria-label="Fjern hold ${i + 1}">&#215;</button>` : '<span class="remove"></span>'}</div>`).join('');
    const add = n < 4 ? `<button type="button" class="add rise" style="--d:${(0.3 + n * 0.08).toFixed(2)}s" data-action="teams" data-n="${n + 1}"><span aria-hidden="true">+</span>Tilføj hold</button>` : '';
    return `<h1 class="title"><span class="write" style="--d:.2s">Danske</span> <span class="write" style="--d:.7s">dialekter</span></h1>
      ${TRIAL ? `<p class="trial rise" style="--d:.9s">Prøvespil med ${PHRASES.size} sætninger</p>` : ''}
      <button type="button" class="info rise" style="--d:.5s" data-action="info" aria-label="Sådan spiller man">i</button>
      <div class="seats">${rows}${add}</div>`;
  }

  function phraseView(p) {
    return `<p class="counter rise" style="--d:.15s">Sætning ${state.pos + 1} af ${state.order.length}</p>
      <div class="sentence"><h1 class="fit">${written(p.tekst, 0.35, 0.13)}</h1></div>
      ${clip(p)}
      ${scoreRow()}`;
  }

  function pinsView(p) {
    const pins = pinsOf(p.id);
    const rows = state.teams.map((t, i) => {
      const where = pins[i] ? M.zoneName(M.zoneAt(pins[i])) || 'Uden for zonerne' : 'Mangler';
      return `<button type="button" class="team rise ${i === state.team ? 'active' : ''} ${pins[i] ? '' : 'missing'}" style="--d:${(0.3 + i * 0.08).toFixed(2)}s" data-action="team" data-n="${i}" aria-pressed="${i === state.team}">${badge(i, 'mid')}<span class="text"><span class="name">${esc(t)}</span><span class="where">${esc(where)}</span></span></button>`;
    }).join('');
    return `<div class="ask"><h1 class="fit rise" style="--d:.2s">Hvor satte <em>${esc(state.teams[state.team])}</em> nålen?</h1></div>
      <p class="hint rise" style="--d:.25s">Klik på kortet.</p>
      <div class="team-list">${rows}</div>`;
  }

  function answerView(p) {
    const gained = results(p.id).map((r) => r.points);
    return `<div class="story"><div class="inner">
        <div><h1><span class="write" style="--d:.45s">${esc(p.sted)}</span></h1><p class="region rise" style="--d:.7s">${esc(p.egn)}</p></div>
        <div><p class="danish rise" style="--d:.8s">${esc(p.dansk)}</p><p class="orig rise" style="--d:.88s">${esc(p.tekst)}</p></div>
        <p class="fact rise" style="--d:.92s">${esc(p.fakta)}</p>
        ${player(p)}
      </div></div>
      ${scoreRow(gained)}`;
  }

  function endView() {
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

  function linksFor(name) {
    if (name === 'start') return `<a class="link" href="kort.html" target="_blank" rel="noopener">Print kortene</a>${link('fullscreen', 'Fuld skærm')}`;
    if (name === 'phrase') return link('finish', 'Slut nu');
    if (name === 'pins') return link('back', 'Tilbage') + link('finish', 'Slut nu');
    if (name === 'answer') return link('fix', 'Ret nålene') + link('finish', 'Slut nu');
    return state.done.length < state.order.length ? link('resume', 'Fortsæt spillet') : '';
  }

  /* ---------- The stage ---------- */

  function speaker(loud) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9z"/>${loud ? '<path class="waves" d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.4a8 8 0 0 1 0 11.2"/>' : ''}</svg>`;
  }

  app.innerHTML = `<div class="stage booting">
    <div class="wall">
      <div class="rod top"></div>
      <div class="paper"><div class="map-inner">${M.svg()}</div></div>
      <div class="rod bottom"></div>
    </div>
    <div class="board"></div>
    <div class="ledge"><i class="chalk white"></i><i class="chalk yellow"></i></div>
    <nav class="links"></nav>
    <button type="button" class="go"></button>
    <div class="volume">${speaker(true)}<input type="range" min="0" max="1" step="0.01" aria-label="Lydstyrke">${speaker(false)}</div>
  </div>`;
  const stage = app.firstElementChild;
  const $ = (s) => stage.querySelector(s);
  const wall = $('.wall'), board = $('.board'), ledge = $('.ledge'), nav = $('.links'), go = $('.go'), volume = $('.volume input');
  const map = $('.map'), overlay = $('.overlay'), zonePaths = [...map.querySelectorAll('.zone')];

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
  }

  /* ---------- What is drawn on the wall map ---------- */

  const PIN = 'M0 0L-6.4 -13A7.8 7.8 0 1 1 6.4 -13Z';

  function marker(i, x, y, drop) {
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><g class="pin${drop ? ' drop' : ''}"><path d="${PIN}" fill="${COLORS[i]}"/><text y="-14" fill="${INK[i]}">${i + 1}</text></g></g>`;
  }

  /* Put each distance next to its pin without covering another pin, another distance or the answer. */
  function placeLabels(items, target) {
    const taken = [[target[0] - 10, target[1] - 10, 20, 20]];
    for (const it of items) taken.push([it.x - 8, it.y - 21, 16, 21]);
    const over = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
    for (const it of items) {
      const text = it.el.querySelector('text'), rect = it.el.querySelector('rect');
      const w = text.getComputedTextLength() + 11, h = 15;
      const spots = [[9, -22], [-9 - w, -22], [9, -6], [-9 - w, -6], [-w / 2, -39], [-w / 2, 3], [9, -39], [-9 - w, -39], [9, 10], [-9 - w, 10], [-w / 2, -56], [-w / 2, 20], [9, -56], [-9 - w, -56], [9, 26], [-9 - w, 26]];
      let best = null;
      for (const [dx, dy] of spots) {
        const r = [it.x + dx, it.y + dy, w, h];
        const outside = w * h - over(r, [1, 1, M.width - 2, M.height - 2]);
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
    map.setAttribute('aria-label', name === 'pins' ? 'Kort over Danmark. Klik for at sætte en nål.' : name === 'answer' ? `Kort over Danmark. Svaret er ${p.sted}.` : 'Kort over Danmark med zoner');

    if (!p) {
      overlay.innerHTML = '';
      drawnPins = {};
      return;
    }
    const pins = Object.entries(pinsOf(p.id)).filter(([i]) => state.teams[i]).map(([i, pin]) => {
      const [x, y] = M.project(pin);
      return { i: Number(i), x, y, key: `${x.toFixed(1)},${y.toFixed(1)}` };
    });

    if (name === 'pins') {
      overlay.innerHTML = pins.map((q) => marker(q.i, q.x, q.y, drawnPins[q.i] !== q.key)).join('');
      drawnPins = Object.fromEntries(pins.map((q) => [q.i, q.key]));
      return;
    }

    // The answer. A screen that is only redrawn keeps what it shows.
    if (!isNew) return;
    const [tx, ty] = M.project(place(p));
    const list = results(p.id);
    const still = calm.matches;
    const order = [...pins].sort((a, b) => list[b.i].km - list[a.i].km);   // The closest distance comes last.
    overlay.innerHTML =
      pins.map((q) => `<line class="ray" data-i="${q.i}" x1="${q.x}" y1="${q.y}" x2="${still ? tx : q.x}" y2="${still ? ty : q.y}"/>`).join('') +
      `<g transform="translate(${tx} ${ty})"><g class="target pop" style="--d:.8s"><circle class="ring" r="10"/><circle class="core" r="4.4"/><circle class="dot" r="1.6"/></g><circle class="pulse" r="9"/></g>` +
      pins.map((q) => marker(q.i, q.x, q.y, false)).join('') +
      order.map((q, n) => `<g class="distance" data-i="${q.i}" transform="translate(${q.x} ${q.y})"><g class="pop${list[q.i].closest ? ' closest' : ''}" style="--d:${(1.5 + n * 0.25).toFixed(2)}s"><rect height="15" rx="3"/><text>${km(list[q.i].km)}${['', '', ' · nabozone', ' · rigtig zone'][list[q.i].hit]}</text></g></g>`).join('');
    placeLabels(order.map((q) => ({ x: q.x, y: q.y, el: overlay.querySelector(`.distance[data-i="${q.i}"]`) })), [tx, ty]);
    if (!still) grow(pins.map((q) => ({ el: overlay.querySelector(`.ray[data-i="${q.i}"]`), x1: q.x, y1: q.y, x2: tx, y2: ty })), 950, 700);
    drawnPins = {};
  }

  function updateGo() {
    const [action, text, ready] = primary();
    go.dataset.action = action;
    go.textContent = text;
    go.disabled = !ready;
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

    updateGo();
    nav.innerHTML = linksFor(name);
    updatePlayer();
    updateClip();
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
            <li>Hvert hold sætter en nål på kortet</li>
            <li>Hvert hold får point baseret på dette:</li>
          </ol>
          <dl>
            <div><dt>Rigtig zone</dt><dd>3 point</dd></div>
            <div><dt>Nabozone</dt><dd>2 point</dd></div>
            <div><dt>Højst ${WITHIN} km væk</dt><dd>1 point</dd></div>
            <div class="extra"><dt>Tættest af alle hold</dt><dd>+1 ekstra</dd></div>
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
    const note = $('.note-layer:not(.closing)');
    if (!note) return;
    infoOpen = false;
    note.classList.add('closing');
    for (const el of stage.children) el.inert = false;
    setTimeout(() => note.remove(), calm.matches ? 0 : 340);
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
    const pins = { ...pinsOf(id), [state.team]: M.unproject([pt.x, pt.y]) };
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
    seekClip(wave, e.clientX);
  });
  document.addEventListener('pointermove', (e) => { if (dragged?.isConnected) seekClip(dragged, e.clientX); });
  document.addEventListener('pointercancel', () => { dragged = null; });
  document.addEventListener('pointerup', (e) => {
    dragged = null;
    if (e.target.matches?.('input[type=range]')) e.target.blur();   // The space bar and the arrow keys must still control the game.
  });

  document.addEventListener('input', (e) => {
    if (e.target.closest('.player')) { sound.currentTime = e.target.value; return updatePlayer(); }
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

  for (const type of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'error']) sound.addEventListener(type, () => { updatePlayer(); updateClip(); updateGo(); });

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
