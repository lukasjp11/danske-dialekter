(function () {
  'use strict';

  // One colour for each player. The first four are also the colours of the teams with printed maps.
  const COLORS = ['#D7263D', '#F5B700', '#1E8E5A', '#7B3FA0', '#1F6FB2', '#E2711D', '#D65A9C', '#22A2A8', '#8C5A2B', '#F3F1E7', '#A9BBD0', '#9BC53D'];
  const INK = ['#fff', '#111', '#fff', '#fff', '#fff', '#111', '#111', '#111', '#fff', '#111', '#111', '#111'];

  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const initial = (name) => ([...name.trim()][0] || '?').toLocaleUpperCase('da-DK');

  function marker(color, mark, x, y, { drop = false, scale = 1 } = {}) {
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale})"><g class="pin${drop ? ' drop' : ''}">
      <path class="needle" d="M0 0L1.6 -10"/>
      <circle class="head" cx="2.6" cy="-15.6" r="7.7" fill="${COLORS[color]}"/>
      <text x="2.6" y="-15.4" dy=".35em" fill="${INK[color]}">${esc(mark)}</text>
    </g></g>`;
  }

  window.Pins = { COLORS, INK, esc, initial, marker };
})();
