(function () {
  'use strict';

  const STORE = `hvor-snakker-de-saadan${new URLSearchParams(location.search).has('test') ? '-test' : ''}`;
  const MOST = 6;
  const PRINTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-3M7 14h10v7H7z"/></svg>';
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4M11 5l-7 7 7 7"/></svg>';
  const { LEVELS, STANDARD } = window.DKMap;
  const game = load();
  const teams = game.teams?.length >= 1 && game.teams.length <= 4 ? game.teams.length : 3;

  // The first option of each choice is the standard. The other option sets its class on the pile.
  const CHOICES = [
    ['Farver', 'mono', 'Farve', 'Sort-hvid'],
    ['Papir', 'a3', 'A4', 'A3'],
    ['Bynavne', 'no-towns', 'Med', 'Uden'],
    ['Point på kortet', 'with-points', 'Uden', 'Med']
  ];

  let count = teams;
  let level = LEVELS[game.level] ? game.level : STANDARD;

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  }

  /* The game and the printed maps must have the same level. A game that is in progress keeps its level. */
  function saveLevel() {
    if (game.view && !['start', 'teams', 'lobby'].includes(game.view)) return;
    try { localStorage.setItem(STORE, JSON.stringify({ order: [], ...game, level })); } catch { /* The sheets still show the level. */ }
  }

  function sheet() {
    const map = window.DKMap.level(level);
    const points = [['3', 'Rigtigt område'], ['2', 'Naboområde'], ['1', `Max ${map.within} km væk`], ...(teams > 1 ? [['+1', 'Tættest af alle hold']] : [])];
    return `<article class="sheet">
      <header><img src="logo/logo-line-on-light.svg" alt="Dialektspillet"></header>
      <ul class="points">${points.map(([n, text]) => `<li><b>${n}</b>${text}</li>`).join('')}</ul>
      <i class="bar"></i>${map.svg()}<i class="bar"></i>
      <footer><span>Sværhedsgrad: ${map.name}. Inddelingerne følger cirka de gamle herreder.<small>© EuroGeographics for de administrative grænser</small></span><span class="km">50 km <i></i></span></footer>
    </article>`;
  }

  const choice = ([label, name, standard, other]) => `<h2>${label}</h2>
      <div class="options" role="radiogroup" aria-label="${label}">
        <label><input type="radio" name="${name}" value="" checked><span>${standard}</span></label>
        <label><input type="radio" name="${name}" value="on"><span>${other}</span></label>
      </div>`;

  const app = document.getElementById('app');
  app.innerHTML = `<div class="stage">
    <div class="board"><div class="view">
      <h1 class="title">Print kortene</h1>
      <div class="choices">
        <h2>Antal kort</h2>
        <div class="count"><button type="button" data-action="less" aria-label="Færre kort">&#8722;</button><output></output><button type="button" data-action="more" aria-label="Flere kort">+</button></div>
        <h2>Sværhedsgrad</h2>
        <div class="options three" role="radiogroup" aria-label="Sværhedsgrad">${Object.entries(LEVELS).map(([key, { name }]) => `<label><input type="radio" name="level" value="${key}"${key === level ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div>
        ${CHOICES.map(choice).join('')}
      </div>
    </div></div>
    <div class="ledge"><i class="chalk white"></i><i class="chalk yellow"></i><i class="eraser"></i><i class="dust"></i><i class="chalk pink"></i></div>
    <div class="pile"></div>
    <a class="back" href="index.html${location.search}">${ARROW}Tilbage til spillet</a>
    <button type="button" class="go" data-action="print"></button>
  </div>`;
  const stage = app.firstElementChild;
  const $ = (s) => stage.querySelector(s);

  const paper = document.createElement('style');
  document.head.append(paper);
  // The browser prints the date and the address in the page margin, so the white edge belongs to the sheet.
  function setPaper(size) { paper.textContent = `@page { size: ${size} portrait; margin: 0; }`; }

  function draw() {
    $('.pile').innerHTML = sheet().repeat(count);
    stage.querySelectorAll('.sheet').forEach((el, i) => el.style.setProperty('--below', i));
    $('output').textContent = count;
    $('[data-action="less"]').disabled = count === 1;
    $('[data-action="more"]').disabled = count === MOST;
    $('.go').innerHTML = `${PRINTER}Print ${count} kort`;
  }

  const actions = {
    more() { count += 1; draw(); },
    less() { count -= 1; draw(); },
    print() { window.print(); }
  };

  stage.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action) actions[action]();
  });

  stage.addEventListener('change', (e) => {
    if (e.target.name === 'level') {
      level = e.target.value;
      saveLevel();
      return draw();
    }
    const on = e.target.value === 'on';
    $('.pile').classList.toggle(e.target.name, on);
    if (e.target.name === 'a3') setPaper(on ? 'A3' : 'A4');
  });

  function resize() {
    stage.style.setProperty('--scale', Math.min(window.innerWidth / 1600, window.innerHeight / 900));
  }
  window.addEventListener('resize', resize);
  resize();
  setPaper('A4');
  draw();
})();
