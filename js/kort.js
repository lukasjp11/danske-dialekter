(function () {
  'use strict';

  // The same store as js/app.js, so the family writes the team names only once.
  const STORE = `hvor-snakker-de-saadan${new URLSearchParams(location.search).has('test') ? '-test' : ''}`;
  const COLORS = ['#D7263D', '#F5B700', '#1E8E5A', '#7B3FA0'];
  const INK = ['#fff', '#111', '#fff', '#fff'];
  const PRINTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-3M7 14h10v7H7z"/></svg>';
  const MAP = window.DKMap.svg();

  const game = load();
  let teams = game.teams;
  let front = 0;           // The sheet on top of the pile.

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (saved?.teams?.length >= 2 && saved.teams.length <= 4) return saved;
    } catch { /* Start with the standard names. */ }
    return { view: 'start', stage: 'phrase', order: [], pos: 0, team: 0, pins: {}, done: [], seen: [], teams: ['Hold 1', 'Hold 2', 'Hold 3'] };
  }

  /* A game that is in progress keeps its teams. */
  function save() {
    if (game.view !== 'start') return;
    try { localStorage.setItem(STORE, JSON.stringify({ ...game, teams })); } catch { /* The sheets still get the names. */ }
  }

  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const badge = (i, c = '') => `<span class="badge ${c}" style="--team:${COLORS[i]};--on-team:${INK[i]}">${i + 1}</span>`;

  const sheet = (name, i) => `<article class="sheet" data-i="${i}">
      <header>${badge(i)}<b>${esc(name)}</b><span>Danske dialekter</span></header>
      <i class="bar"></i>${MAP}<i class="bar"></i>
      <footer><span>Zonerne er de gamle herreder, omtrentligt tegnet.</span><span class="km">50 km <i></i></span></footer>
    </article>`;

  function seat(name, i) {
    const last = i === teams.length - 1 && i > 1;
    return `<div class="seat">${badge(i, 'big')}<input data-team="${i}" value="${esc(name)}" maxlength="18" autocomplete="off" aria-label="Navn på hold ${i + 1}">${last ? `<button type="button" class="remove" data-action="less" aria-label="Fjern hold ${i + 1}">&#215;</button>` : '<span class="remove"></span>'}</div>`;
  }

  const app = document.getElementById('app');
  app.innerHTML = `<div class="stage">
    <div class="board"><div class="view">
      <h1 class="title">Print kortene</h1>
      <div class="seats"></div>
      <div class="ink" role="radiogroup" aria-label="Farver">
        <label><input type="radio" name="ink" value="colour" checked><span>Farve</span></label>
        <label><input type="radio" name="ink" value="mono"><span>Sort-hvid</span></label>
      </div>
    </div></div>
    <div class="ledge"><i class="chalk white"></i><i class="chalk yellow"></i></div>
    <div class="pile"></div>
    <nav class="links"><a class="link" href="index.html${location.search}">Tilbage til spillet</a></nav>
    <button type="button" class="go" data-action="print"></button>
  </div>`;
  const stage = app.firstElementChild;
  const $ = (s) => stage.querySelector(s);

  function stack() {
    stage.querySelectorAll('.sheet').forEach((el, i) => el.style.setProperty('--below', (i - front + teams.length) % teams.length));
  }

  /* A long name gets smaller letters, so that all of it is on the sheet. */
  function fitNames() {
    stage.querySelectorAll('.sheet b').forEach((el) => {
      let size = 44;
      el.style.fontSize = '';
      while (size > 18 && el.scrollWidth > el.clientWidth) el.style.fontSize = `${size -= 1}pt`;
    });
  }

  function draw() {
    front = Math.min(front, teams.length - 1);
    $('.seats').innerHTML = teams.map(seat).join('') + (teams.length < 4 ? '<button type="button" class="add" data-action="more"><span aria-hidden="true">+</span>Tilføj hold</button>' : '');
    $('.pile').innerHTML = teams.map(sheet).join('');
    $('.go').innerHTML = `${PRINTER}Print ${teams.length} kort`;
    stack();
    fitNames();
  }

  const actions = {
    more() {
      teams = [...teams, `Hold ${teams.length + 1}`];
      front = teams.length - 1;
      save();
      draw();
    },
    less() {
      teams = teams.slice(0, -1);
      save();
      draw();
    },
    print() { window.print(); }
  };

  stage.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action) return actions[action]();
    if (e.target.closest('.sheet')) {
      front = (front + 1) % teams.length;
      stack();
    }
  });

  stage.addEventListener('focusin', (e) => {
    if (!e.target.matches('[data-team]')) return;
    front = Number(e.target.dataset.team);
    stack();
  });

  stage.addEventListener('input', (e) => {
    if (e.target.name === 'ink') return $('.pile').classList.toggle('mono', e.target.value === 'mono');
    const i = Number(e.target.dataset.team);
    teams = teams.map((name, n) => (n === i ? e.target.value : name));
    $(`.sheet[data-i="${i}"] b`).textContent = e.target.value;
    fitNames();
    save();
  });

  function resize() {
    stage.style.setProperty('--scale', Math.min(window.innerWidth / 1600, window.innerHeight / 900));
  }
  window.addEventListener('resize', resize);
  resize();
  draw();
  document.fonts.load('400 1em Kalam').then(fitNames, () => {});
})();
