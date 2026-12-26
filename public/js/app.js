(function () {
  'use strict';

  // "?test" plays a short game with sentences that are not in the real game.
  const TRIAL = new URLSearchParams(location.search).has('test');
  const PHRASES = new Map(window.PHRASES.filter((p) => Boolean(p.test) === TRIAL).map((p) => [p.id, p]));
  const PACKS = TRIAL ? [[...PHRASES.keys()]] : window.PACKS;
  const { LEVELS, STANDARD, project, unproject, width: WIDTH, height: HEIGHT } = window.DKMap;
  const { answerZones, neighbours } = window.Rules;
  const STORE = `hvor-snakker-de-saadan${TRIAL ? '-test' : ''}`;
  const { COLORS, INK, esc, initial, marker } = window.Pins;
  const VOLUME = 'hvor-snakker-de-saadan-lydstyrke';
  const NUMBERS_FROM = 20;      // Points. More chalk marks than this are too small to read.
  const FEW = 4;                // Players. More than this need the small rows, and only the closest pins get a distance.
  const TIMES = [[0, 'Ingen'], [45, '45 sek'], [90, '90 sek']];
  const CIRCLE = [13.4, 18.65];  // Seconds. The video shows the distance of the level "normal" as a circle.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  /*
   * The screen is a fixed 1600 x 900 classroom that is scaled to the window.
   * The blackboard, the wall map and the buttons stay in the page and move between these places.
   */
  const SCENES = {
    start: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1312, 790, 234], links: [946, 806, 356] },
    teams: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1312, 790, 234], links: [946, 806, 356] },
    lobby: { board: [44, 36, 890, 810], map: 'none', ledge: [80, 846, 500, 100], go: [1312, 790, 234], links: [946, 806, 356] },
    phrase: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1250, 790, 296], links: [950, 806, 290] },
    pins: { board: [135, 36, 560, 660], map: 'big', ledge: [171, 696, 320, 50], go: [135, 738, 560], links: [135, 834, 560] },
    answer: { board: [44, 36, 890, 810], map: 'side', ledge: [80, 846, 500, 100], go: [1250, 790, 296], links: [950, 806, 290] },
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
  let loading = null;      // The recording that is on its way.
  let line = null;         // The connection to the room.
  let online = false;
  let cut = false;         // The connection was there, or did not start, and the room tries again.
  let roster = [];         // The players as the room knows them.
  let told = '';           // The last screen that the room got.
  let allReady = 0;

  function fresh(keep = {}) {
    const played = keep.played || [];
    return { view: 'start', stage: 'phrase', order: [], pos: 0, team: 0, pins: {}, done: [], played, pack: nextPack(played), teams: keep.teams || ['Hold 1', 'Hold 2', 'Hold 3'], level: keep.level || STANDARD, room: keep.room || null, players: keep.players || [], time: keep.time || 0, ends: 0 };
  }

  /* The first pack that is not played. When all are played, the one that was played first. */
  function nextPack(played) {
    const n = PACKS.findIndex((_, i) => !played.includes(i));
    return n < 0 ? played[0] : n;
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (saved) {
        saved.level = LEVELS[saved.level] ? saved.level : STANDARD;
        // A game continues only when its sentences are still in the same pack.
        const same = PACKS[saved.pack] && saved.order.every((id) => PACKS[saved.pack].includes(id));
        return same ? { ...fresh(saved), ...saved } : fresh(saved);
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

  const phrase = () => PHRASES.get(state.order[state.pos]);
  const hitTypes = () => [['Rigtigt område', 3], ['Naboområde', 2], [`Max ${M.within} km væk`, 1]];
  /* With phones, the players come from the room. Without phones, they are the teams that you write on the board. */
  const names = () => (state.room ? state.players.map((p) => p.name) : state.teams);
  const colorOf = (i) => (state.room ? state.players[i].color : i);
  const markOf = (i) => (state.room ? initial(state.players[i].name) : i + 1);
  const many = () => names().length > FEW;
  const solo = () => names().length === 1;
  const teamName = (i) => `Hold ${i + 1}`;
  const pinsOf = (id) => state.pins[id] || {};
  const scene = () => (state.view === 'play' ? state.stage : state.view);

  const results = (id) => window.Rules.results(M, PHRASES.get(id), names().map((_, i) => pinsOf(id)[i]));

  function scores() {
    const sum = names().map(() => 0);
    for (const id of state.done) results(id).forEach((r) => { sum[r.player] += r.points; });
    return sum;
  }

  /* ---------- Actions ---------- */

  const actions = {
    start() {
      set({ ...fresh(state), pack: state.pack, order: shuffle(PACKS[state.pack]), view: 'play', game: Date.now().toString(36) });
      window.Room.keepAwake(true);
    },
    lobby() { openRoom(); set({ view: 'lobby' }); },
    paper() { leaveRoom(); set({ view: 'teams' }); },
    setup() { set({ view: 'start' }); },
    time(el) { set({ time: Number(el.dataset.n) }); },
    remove(el) { line?.send({ t: 'remove', id: el.dataset.id }); },
    pack(el) { set({ pack: Number(el.dataset.n) }); },
    teams(el) {
      const n = Number(el.dataset.n);
      set({ teams: Array.from({ length: n }, (_, i) => state.teams[i] || teamName(i)) });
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
      if (state.room) stopSound();
      set({ stage: 'answer', done: [...state.done, phrase().id] });
    },
    fix() {
      stopSound();
      set({ stage: 'pins', done: state.done.filter((id) => id !== phrase().id) });
    },
    next() {
      stopSound();
      if (state.pos + 1 >= state.order.length) end();
      else set({ pos: state.pos + 1, stage: 'phrase', team: 0, ends: 0 });
    },
    finish() { stopSound(); end(); },
    resume() { set({ view: 'play' }); },
    again() { if (state.view === 'end') set({ ...fresh(state), view: state.room ? 'lobby' : 'teams' }); },
    sound() { playSound(); },
    info() { openInfo(); },
    closeInfo() { closeInfo(); },
    replay() { replay(); },
    fullscreen() {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  /* A pack counts as played when at least half of its answers are known. */
  function end() {
    const known = state.done.length * 2 >= state.order.length;
    set({ view: 'end', played: known ? [...state.played.filter((n) => n !== state.pack), state.pack] : state.played });
  }

  function stopSound() { sound.pause(); sound.currentTime = 0; }

  const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5v17l14-8.5z"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.5h5v17H5zM14 3.5h5v17h-5z"/></svg>';

  /* Before the guess only a part of the recording plays. The rest can give the place away. */
  function range() {
    const { klip } = phrase();
    return state.stage === 'phrase' ? [klip.fra, klip.til] : [0, sound.duration || Infinity];
  }

  function player(p, form) {
    if (sound.dataset.id !== p.id) {
      sound.removeAttribute('src');
      loading = window.Sound.load(sound, p.id);
      const next = state.order[state.pos + 1];
      if (next) loading.then(() => window.Sound.prepare(next));
    }
    const bars = [...form].map((n) => `<i style="height:${8 + n * 10}%"></i>`).join('');
    return `<div class="player rise"><button type="button" data-action="sound"></button><div class="wave" aria-hidden="true">${bars}</div><p class="silent">Lyden kan ikke hentes.${state.stage === 'phrase' ? ' Læs sætningen højt.' : ''}</p></div>`;
  }

  async function playSound() {
    if (!sound.paused) return sound.pause();
    const id = phrase().id, { stage: at } = state;
    await loading;
    if (state.view !== 'play' || phrase().id !== id || state.stage !== at) return;
    const [from, to] = range();
    if (sound.currentTime < from || sound.currentTime >= to - 0.05) sound.currentTime = from;
    sound.play().catch(updatePlayer);
    // The time starts when the players hear the clip.
    if (state.room && state.stage === 'phrase' && state.time && !state.ends) {
      state.ends = Date.now() + state.time * 1000;
      save();
    }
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
    if (state.view === 'start') return ['lobby', 'Videre', true];
    if (state.view === 'teams') return ['start', 'Start spillet', true];
    if (state.view === 'lobby') return ['start', 'Start spillet', state.players.length > 0];
    if (state.view === 'end') return ['again', 'Spil igen', true];
    if (state.stage === 'phrase' && state.room) return ['reveal', 'Vis stedet', true];
    if (state.stage === 'phrase') return ['place', solo() ? 'Sæt nålen' : 'Alle nåle er sat', true];
    if (state.stage === 'pins') return ['reveal', 'Vis stedet', Object.keys(pinsOf(phrase().id)).length > 0];
    return ['next', state.pos + 1 < state.order.length ? 'Næste' : solo() ? 'Vis resultatet' : 'Vis vinderen', true];
  }

  /* ---------- Small parts ---------- */

  const badge = (i, cls = '') => `<span class="badge ${cls}" style="background:${COLORS[colorOf(i)]};color:${INK[colorOf(i)]}">${esc(markOf(i))}</span>`;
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
    const numbers = many() || Math.max(...sum) >= NUMBERS_FROM;
    return `<div class="scores${many() ? ' many' : ''}">${names().map((t, i) => {
      const g = gained ? gained[i] : 0;
      return `<div class="score">${badge(i)}<span class="name">${esc(t)}</span><span class="marks">${numbers ? `<b class="sum">${sum[i]}</b>` : tally(sum[i], g, 1.7)}${g ? `<b class="gain pop" style="--d:2.1s">+${g}</b>` : ''}</span></div>`;
    }).join('')}</div>`;
  }

  /* Words appear one after another, like chalk writing. */
  function written(text, start = 0.3, step = 0.11) {
    return String(text).split(/\s+/).map((word, i) => `<span class="word" style="--d:${(start + i * step).toFixed(2)}s">${esc(word)}</span>`).join(' ');
  }

  /* ---------- Views ---------- */

  const options = (action, label, list, current) => `<div class="choice" role="group" aria-label="${label}">${list.map(([n, text]) => `<button type="button" data-action="${action}" data-n="${n}" aria-pressed="${n === current}">${text}</button>`).join('')}</div>`;

  function startView() {
    const packs = PACKS.map((ids, i) => {
      const played = state.played.includes(i);
      return `<button type="button"${played ? ' class="played"' : ''} data-action="pack" data-n="${i}" aria-pressed="${i === state.pack}" aria-label="Sæt ${i + 1}, ${ids.length} klip${played ? ', spillet' : ''}">Sæt<b>${i + 1}</b><span class="clips">${'<i></i>'.repeat(ids.length)}</span></button>`;
    }).join('');
    return `<h1 class="title"><img class="rise" style="--d:.2s" src="logo/logo-on-dark.svg" width="446" height="156" alt="Dialektspillet"></h1>
      <button type="button" class="info rise" style="--d:.5s" data-action="info" aria-label="Sådan spiller man">i</button>
      ${TRIAL ? `<p class="trial rise" style="--d:.5s">Prøvespil med ${PHRASES.size} sætninger</p>` : `<div class="packs rise" style="--d:.5s" role="group" aria-label="Sæt">${packs}</div>`}
      <div class="setup large">
        <h2 class="rise" style="--d:.6s">Sværhedsgrad</h2><div class="rise" style="--d:.6s">${options('level', 'Sværhedsgrad', Object.entries(LEVELS).map(([key, { name }]) => [key, name]), state.level)}</div>
      </div>`;
  }

  const packTitle = () => `<h1 class="title"><span class="write" style="--d:.2s">${TRIAL ? 'Prøvespil' : `Sæt ${state.pack + 1}`}</span></h1>
      <p class="who rise" style="--d:.4s">Hvem er med?</p>`;

  function lobbyView() {
    return `${packTitle()}
      <div class="names">${nameList()}</div>
      <div class="setup rise" style="--d:.6s"><h2>Tid</h2>${options('time', 'Tid', TIMES, state.time)}</div>`;
  }

  function nameList() {
    if (!online && !state.players.length) return '<p class="empty">Ingen forbindelse. Telefoner virker kun, når spillet er på nettet.</p>';
    if (!state.players.length) return '<p class="empty">Scan koden med telefonen</p>';
    return state.players.map((p, i) => `<div class="person${isOnline(p) ? '' : ' away'}">${badge(i, 'mid')}<span class="name">${esc(p.name)}</span><button type="button" class="remove" data-action="remove" data-id="${p.id}" aria-label="Fjern ${esc(p.name)}">&#215;</button></div>`).join('');
  }

  const inRoster = (p) => roster.find((r) => r.id === p.id);
  const isOnline = (p) => Boolean(inRoster(p)?.online);

  /* Who has locked the pin. The board does not show where the pins are. */
  const TICK = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 13.2l5 5.6L19.8 5.2"/></svg>';

  function readyList() {
    return state.players.map((p, i) => `<div class="score${inRoster(p)?.locked ? '' : ' waiting'}">${badge(i)}<span class="name">${esc(p.name)}</span>${TICK}</div>`).join('');
  }

  function teamsView() {
    const n = state.teams.length;
    const rows = state.teams.map((t, i) => `<div class="seat rise" style="--d:${(0.3 + i * 0.08).toFixed(2)}s">${badge(i, 'big')}<input data-team="${i}" value="${t === teamName(i) ? '' : esc(t)}" placeholder="${teamName(i)}" maxlength="18" autocomplete="off" aria-label="Navn på hold ${i + 1}">${i === n - 1 && n > 1 ? `<button type="button" class="remove" data-action="teams" data-n="${n - 1}" aria-label="Fjern hold ${i + 1}">&#215;</button>` : '<span class="remove"></span>'}</div>`).join('');
    const add = n < 4 ? `<button type="button" class="add rise" style="--d:${(0.3 + n * 0.08).toFixed(2)}s" data-action="teams" data-n="${n + 1}"><span aria-hidden="true">+</span>Tilføj hold</button>` : '';
    return `${packTitle()}
      <div class="seats">${rows}${add}</div>`;
  }

  function phraseView(p) {
    return `<p class="counter rise" style="--d:.15s">${TRIAL ? '' : `Sæt ${state.pack + 1}: `}${state.pos + 1} af ${state.order.length}</p>
      ${state.room && state.time ? '<p class="clock rise" style="--d:.15s"></p>' : ''}
      <div class="sentence"><h1 class="fit">${written(p.tekst, 0.35, 0.13)}</h1></div>
      ${player(p, p.klip.form)}
      ${state.room ? `<div class="scores ready${many() ? ' many' : ''}">${readyList()}</div>` : scoreRow()}`;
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
        <div class="recording">${player(p, p.form)}<p class="source rise" style="--d:1s">Optagelse: ${esc(p.fra.kilde)}</p></div>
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
    const winners = names().filter((_, i) => sum[i] === top).map(esc);
    const title = !state.done.length ? 'Ingen point endnu' : winners.length > 1 ? `Uafgjort: ${winners.join(' og ')}` : `${winners[0]} vinder`;
    const ranked = sum.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
    const last = ranked.length - 1;
    // The last place comes first, so the winner is the last to appear.
    const rows = ranked.map(({ s, i }, rank) => {
      const delay = 0.5 + (last - rank) * 0.55;
      const strokes = s ? tally(s, s, delay + 0.2, Math.min(0.12, 1.4 / s)) : '<span class="none">0</span>';
      const marks = many() || top >= NUMBERS_FROM ? `<b class="sum">${s} point</b>` : strokes;
      return `<li class="rise ${s === top && state.done.length ? 'first' : ''}" style="--d:${delay.toFixed(2)}s">${badge(i, 'big')}<span class="name">${esc(names()[i])}</span><span class="marks">${marks}</span></li>`;
    }).join('');
    return `<div class="winner"><h1 class="fit"><span class="write" style="--d:${(0.7 + last * 0.55).toFixed(2)}s">${title}</span></h1></div><ol class="final${many() ? ' many' : ''}" style="--rows:${Math.ceil(ranked.length / 2)}">${rows}</ol>`;
  }

  const VIEWS = { start: startView, lobby: lobbyView, teams: teamsView, phrase: () => phraseView(phrase()), pins: () => pinsView(phrase()), answer: () => answerView(phrase()), end: endView };

  const PRINTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-3M7 14h10v7H7z"/></svg>';
  const CORNERS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';

  function linksFor(name) {
    if (name === 'start') {
      return `<button type="button" class="link" data-action="fullscreen">${CORNERS}<span>Fuld skærm</span></button>`;
    }
    if (name === 'lobby') return link('setup', 'Tilbage') + link('paper', 'Spil uden telefoner');
    if (name === 'teams') return `${link('setup', 'Tilbage')}<a class="link" href="kort.html${location.search}">${PRINTER}<span>Print kortene</span></a>`;
    if (name === 'phrase') return link('finish', 'Stop spil');
    if (name === 'pins') return link('back', 'Tilbage') + link('finish', 'Stop spil');
    if (name === 'answer' && state.room) return link('finish', 'Stop spil');
    if (name === 'answer') return link('fix', solo() ? 'Ret nålen' : 'Ret nålene') + link('finish', 'Stop spil');
    return state.done.length < state.order.length ? link('resume', 'Fortsæt spillet') : '';
  }

  /* ---------- The stage ---------- */

  function speaker(loud) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9z"/>${loud ? '<path class="waves" d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.4a8 8 0 0 1 0 11.2"/>' : ''}</svg>`;
  }

  app.innerHTML = `<div class="stage booting">
    <div class="wall">
      <div class="rod top"><svg class="cord" viewBox="0 0 560 60" preserveAspectRatio="none" aria-hidden="true"><path d="M26 60L280 7L534 60"/></svg><i class="nail"></i></div>
      <div class="paper"><div class="map-inner"></div></div>
      <div class="rod bottom"></div>
    </div>
    <div class="poster" aria-hidden="true">
      <div class="rod"><svg class="cord" viewBox="0 0 560 60" preserveAspectRatio="none"><path d="M26 60L280 7L534 60"/></svg><i class="nail"></i></div>
      <div class="code-paper"><div class="qr"></div><p class="code"></p></div>
      <div class="rod"></div>
      <p class="address"></p>
    </div>
    <div class="board"></div>
    <p class="offline" role="status" hidden>Forbindelsen er væk. Prøver igen …</p>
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

  /* ---------- The room ---------- */

  function openRoom() {
    if (line) return;
    state.room ||= { code: window.Room.newCode(), key: window.Room.newKey() };
    const { code, key } = state.room;
    drawPoster(code);
    line = window.Room.connect({
      code, key, role: 'host',
      onStatus(on) {
        online = on;
        cut = !on;
        told = '';
        if (!on) refreshPeople();
        showOffline();
      },
      onMessage(message) {
        if (message.t === 'refused') {
          // Another TV has the same code. An old room that is deleted opens again with the code that the players have.
          line = null;
          if (message.reason === 'taken') state.room = null;
          return openRoom();
        }
        if (message.t === 'again') return actions.again();
        hear(message);
      }
    });
  }

  function showOffline() { $('.offline').hidden = !cut || state.view !== 'play'; }

  function leaveRoom() {
    line?.send({ t: 'close' });
    line?.close();
    line = null;
    online = cut = false;
    roster = [];
    told = '';
    Object.assign(state, { room: null, players: [] });
  }

  const round = () => `${state.game}-${state.pos}`;

  function hear(message) {
    roster = message.players;
    const player = ({ id, name, color }) => ({ id, name, color });
    if (state.view === 'play' || state.view === 'end') {
      // A player who leaves keeps the points. A new player comes last.
      state.players = state.players.map((p) => (inRoster(p) ? player(inRoster(p)) : p));
      state.players.push(...roster.filter((r) => !state.players.some((p) => p.id === r.id)).map(player));
    } else {
      state.players = roster.map(player);
    }
    if (scene() === 'phrase' && message.round === round()) {
      const pins = {};
      state.players.forEach((p, i) => { if (inRoster(p)?.pin) pins[i] = inRoster(p).pin; });
      state.pins = { ...state.pins, [phrase().id]: pins };
    }
    save();
    tellPhones();
    refreshPeople();
    waitForAll(message.round);
  }

  /* When all have locked, there is a short time to change your mind. */
  function waitForAll(of) {
    clearTimeout(allReady);
    const here = roster.filter((r) => r.online);
    if (scene() !== 'phrase' || of !== round() || !here.length || !here.every((r) => r.locked)) return;
    allReady = setTimeout(() => { if (scene() === 'phrase' && of === round()) actions.reveal(); }, 1500);
  }

  /* Changes the list of people without a new screen, so that the writing on the board does not start again. */
  function refreshPeople() {
    const view = board.querySelector('.view:not(.leaving)');
    if (!view || !state.room) return;
    if (state.view === 'lobby') view.querySelector('.names').innerHTML = nameList();
    const ready = view.querySelector('.ready');
    if (ready) {
      ready.innerHTML = readyList();
      ready.classList.toggle('many', many());
    }
    go.disabled = !primary()[2];
  }

  /* What the phones show now. They get the answer only when the board shows it. */
  function phoneScreen() {
    if (state.view === 'end') {
      const sum = scores();
      const rows = state.players.map((p, i) => ({ ...p, sum: sum[i] })).sort((a, b) => b.sum - a.sum);
      return { phase: 'end', rows: rows.map((r) => ({ ...r, rank: 1 + rows.filter((o) => o.sum > r.sum).length })) };
    }
    if (state.view !== 'play') return { phase: 'lobby' };
    if (state.stage !== 'answer') return { phase: 'guess', round: round(), level: state.level };
    const p = phrase(), hits = answerZones(M, p), pins = pinsOf(p.id);
    const rows = results(p.id).map((r) => {
      const { id, name, color } = state.players[r.player], at = pins[r.player];
      return { id, name, color, points: r.points, ...(at && { at, to: r.to?.map((n) => Math.round(n * 10) / 10) ?? null, km: r.to ? Math.round(r.km) : null }) };
    });
    return { phase: 'answer', round: round(), level: state.level, place: p.sted, hits, near: neighbours(M, hits), spot: p.omraade ? null : project([p.lon, p.lat]), rows };
  }

  function tellPhones() {
    if (!line || !online) return;
    const screen = phoneScreen(), text = JSON.stringify(screen);
    if (text !== told && line.send({ t: 'show', screen })) told = text;
  }

  function drawPoster(code) {
    const address = `${location.host}${location.pathname.replace(/[^/]*$/, '')}deltag`;
    const qr = window.qrcode(0, 'M');
    qr.addData(`${location.protocol}//${address}?${code}`);
    qr.make();
    const n = qr.getModuleCount(), eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
    const inEye = (x, y) => eyes.some(([ex, ey]) => x >= ex && x < ex + 7 && y >= ey && y < ey + 7);
    let dots = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x) && !inEye(x, y)) dots += `<rect x="${x - 0.01}" y="${y - 0.01}" width="1.02" height="1.02" rx=".22"/>`;
    // The corners stay almost square. Some phones cannot find a code with round corners.
    const corners = eyes.map(([x, y]) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx=".45" class="ring"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".35"/>`).join('');
    $('.qr').innerHTML = `<svg viewBox="-3 -3 ${n + 6} ${n + 6}">${dots}${corners}</svg>`;
    $('.poster .code').textContent = code;
    $('.address').innerHTML = `Eller gå til <b>${esc(address)}</b>`;
  }

  setInterval(() => {
    const el = board.querySelector('.view:not(.leaving) .clock');
    if (!el || scene() !== 'phrase') return;
    const left = state.ends ? Math.max(0, Math.ceil((state.ends - Date.now()) / 1000)) : state.time;
    if (el.textContent !== String(left)) el.textContent = left;
    el.classList.toggle('last', left <= 10);
    if (!left) actions.reveal();
  }, 200);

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

  /* Put each distance next to its pin without covering another pin, another distance or the answer. */
  function placeLabels(items, target) {
    const taken = target ? [[target[0] - 10, target[1] - 10, 20, 20]] : [];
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
    const hits = name === 'answer' ? answerZones(M, p) : [];
    const near = neighbours(M, hits);
    zonePaths.forEach((z, i) => {
      z.classList.toggle('hit', hits.includes(i));
      z.classList.toggle('near', near.includes(i));
    });
    stage.classList.toggle('placing', name === 'pins');
    map.setAttribute('aria-label', name === 'pins' ? 'Kort over Danmark. Klik for at sætte en nål.' : name === 'answer' ? `Kort over Danmark. Svaret er ${p.sted}.` : 'Kort over Danmark med områder');

    if (!p) {
      overlay.innerHTML = '';
      drawnPins = {};
      return;
    }
    const pins = Object.entries(pinsOf(p.id)).filter(([i]) => names()[i]).map(([i, pin]) => {
      const [x, y] = project(pin);
      return { i: Number(i), x, y, key: `${x.toFixed(1)},${y.toFixed(1)}` };
    });

    if (name === 'pins') {
      overlay.innerHTML = pins.map((q) => marker(colorOf(q.i), markOf(q.i), q.x, q.y, { drop: drawnPins[q.i] !== q.key })).join('');
      drawnPins = Object.fromEntries(pins.map((q) => [q.i, q.key]));
      return;
    }

    // The answer. A screen that is only redrawn keeps what it shows.
    if (!isNew) return;
    const spot = p.omraade ? null : project([p.lon, p.lat]);
    const list = results(p.id);
    const still = calm.matches;
    const rays = pins.map((q) => ({ ...q, to: list[q.i].to })).filter((q) => q.to);
    const order = [...pins].sort((a, b) => list[b.i].km - list[a.i].km);   // The closest distance comes last.
    const labelled = many() ? order.slice(-3) : order;
    overlay.innerHTML =
      rays.map((q) => `<line class="ray" data-i="${q.i}" x1="${q.x}" y1="${q.y}" x2="${still ? q.to[0] : q.x}" y2="${still ? q.to[1] : q.y}"/>`).join('') +
      (spot ? `<g transform="translate(${spot[0]} ${spot[1]})"><g class="target pop" style="--d:.8s"><circle class="ring" r="10"/><circle class="core" r="4.4"/><circle class="dot" r="1.6"/></g><circle class="pulse" r="9"/></g>` : '') +
      pins.map((q) => marker(colorOf(q.i), markOf(q.i), q.x, q.y)).join('') +
      labelled.map((q, n) => `<g class="distance" data-i="${q.i}" transform="translate(${q.x} ${q.y})"><g class="pop${list[q.i].closest ? ' closest' : ''}" style="--d:${(1.5 + n * 0.25).toFixed(2)}s"><rect height="15" rx="3"/><text>${list[q.i].to ? km(list[q.i].km) : 'I området'}</text></g></g>`).join('');
    placeLabels(labelled.map((q) => ({ x: q.x, y: q.y, el: overlay.querySelector(`.distance[data-i="${q.i}"]`) })), spot);
    if (!still) grow(rays.map((q) => ({ el: overlay.querySelector(`.ray[data-i="${q.i}"]`), x1: q.x, y1: q.y, x2: q.to[0], y2: q.to[1] })), 950, 700);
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
    tellPhones();
    showOffline();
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
          <div class="note-top"><h2 id="note-title">Sådan spiller man</h2><button type="button" class="link" data-action="replay">Se igen</button><button type="button" class="close" data-action="closeInfo">Luk</button></div>
          <ol>
            <li>Lyt til optagelsen</li>
            <li>Sæt en nål på kortet, på telefonen eller på et printet kort</li>
            <li>Du får point baseret på dette:</li>
          </ol>
          <div class="film" aria-hidden="true"><video muted playsinline></video>
            <b class="radius">${LEVELS[STANDARD].name}: ${LEVELS[STANDARD].within} km</b>
            <p class="within">${Object.entries(LEVELS).map(([key, l]) => `<span${key === state.level ? ' class="mine"' : ''}>${l.name} <b>${l.within} km</b></span>`).join('')}</p>
          </div>
          <dl class="unseen">
            ${hitTypes().map(([text, points]) => `<div><dt>${text}</dt><dd>${points} point</dd></div>`).join('')}
            <div><dt>Tættest af alle</dt><dd>+1 ekstra</dd></div>
          </dl>
        </div></div>
        <div class="rod"></div>
      </div>`;
    stage.append(note);
    for (const el of stage.children) if (el !== note) el.inert = true;
    note.querySelector('.close').focus({ preventScroll: true });
    playVideo(note.querySelector('video'));
  }

  /* The last picture of the video shows all the points, so it is enough when the video cannot play. */
  async function playVideo(video) {
    const film = video.parentElement;
    const still = () => { video.poster = 'video/point.webp'; film.classList.add('levels'); };
    const follow = () => {
      const t = video.currentTime;
      film.classList.toggle('circle', t >= CIRCLE[0] && t < CIRCLE[1]);
      film.classList.toggle('levels', t >= CIRCLE[0]);
      if (!video.paused && video.isConnected) requestAnimationFrame(follow);
    };
    video.addEventListener('play', follow);
    video.addEventListener('seeked', follow);
    if (calm.matches) return still();
    try {
      video.src = await window.Sound.source('video/point.mp4');
      await video.play();
    } catch { if (video.isConnected) still(); }
  }

  async function replay() {
    const video = $('.note video');
    if (!video.src) video.src = await window.Sound.source('video/point.mp4').catch(() => '');
    video.currentTime = 0;
    video.play().catch(() => {});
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
    const i = Number(e.target.dataset.team);
    state.teams[i] = e.target.value.trim() || teamName(i);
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
    if (state.view === 'play' && state.stage === 'pins' && names()[e.key - 1] !== undefined) return set({ team: e.key - 1 });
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
    if (state.room) openRoom();
    if (state.view === 'play') window.Room.keepAwake(true);
    render();
  });
})();
