(function () {
  'use strict';

  // One map unit is 1 km. Keep these constants equal to the constants in tools/build_map.py.
  const LAT0 = 56.1, WEST = 7.95, NORTH = 57.82;
  const KX = 111.32 * Math.cos(LAT0 * Math.PI / 180), KY = 111.2;
  const { width, height, inset, towns } = window.MAP;

  // within: km. A pin this close gives a point, also outside the zones that count.
  const LEVELS = { let: { name: 'Let', within: 75 }, normal: { name: 'Normal', within: 50 }, svaer: { name: 'Svær', within: 25 } };
  const STANDARD = 'normal';

  function inInset(x, y) {
    return x >= inset.x && x <= inset.x + inset.w && y >= inset.y && y <= inset.y + inset.h;
  }

  function project([lon, lat]) {
    return lon > 14
      ? [inset.x + (lon - inset.lon) * KX, inset.y + (inset.lat - lat) * KY]
      : [(lon - WEST) * KX, (NORTH - lat) * KY];
  }

  function unproject([x, y]) {
    return inInset(x, y)
      ? [inset.lon + (x - inset.x) / KX, inset.lat - (y - inset.y) / KY]
      : [WEST + x / KX, NORTH - y / KY];
  }

  function distance(a, b) {
    const rad = Math.PI / 180;
    const h = Math.sin((b[1] - a[1]) * rad / 2) ** 2 +
      Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((b[0] - a[0]) * rad / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }

  const probe = document.createElement('canvas').getContext('2d');

  const LEFT = new Set(['Esbjerg', 'Sønderborg', 'Tønder', 'Nyborg', 'Svendborg', 'Stege', 'København', 'Helsingør', 'Hjørring', 'Rudkøbing', 'Kolding', 'Kalundborg', 'Aabenraa', 'Holbæk', 'Horsens', 'Haderslev']);
  const BELOW = new Set(['Roskilde']);
  const base =
    `<rect class="sea" width="${width}" height="${height}"/>` +
    `<path class="abroad" d="${window.MAP.sweden}${window.MAP.germany}"/>` +
    `<rect class="inset" x="${inset.x}" y="${inset.y}" width="${inset.w}" height="${inset.h}"/>` +
    `<path class="coast" d="${window.MAP.denmark}"/>`;
  const wideBase = base
    .replace(`width="${width}" height="${height}"`, 'x="-1000" y="-1000" width="2400" height="2400"')
    .replace(window.MAP.sweden + window.MAP.germany, window.MAP.around);
  const labels = '<g class="towns" aria-hidden="true">' + towns.map((t) => {
    const toLeft = LEFT.has(t.navn);
    if (BELOW.has(t.navn)) return `<circle cx="${t.x}" cy="${t.y}" r="1"/><text x="${t.x}" y="${t.y + 7.4}" text-anchor="middle">${t.navn}</text>`;
    return `<circle cx="${t.x}" cy="${t.y}" r="1"/><text x="${t.x + (toLeft ? -2.4 : 2.4)}" y="${t.y + 1.9}"${toLeft ? ' text-anchor="end"' : ''}>${t.navn}</text>`;
  }).join('') + '</g>';

  function build(key) {
    const zones = window.MAP.levels[key];
    const shapes = zones.map((z) => new Path2D(z.d));

    // The coast is simplified, so a point on the shore can be some kilometres outside its zone.
    function zoneAt(place) {
      const [x, y] = project(place);
      for (const r of [0, 1.5, 3]) {
        for (let i = 0; i < (r ? 12 : 1); i++) {
          const a = i * Math.PI / 6;
          const hit = shapes.findIndex((s) => probe.isPointInPath(s, x + r * Math.cos(a), y + r * Math.sin(a)));
          if (hit >= 0) return hit;
        }
      }
      return -1;
    }

    /* The zones of this level that cover some areas of the level "normal". */
    function zonesIn(names) {
      const larger = key === 'let' ? window.MAP.levels.normal.filter((z) => names.includes(z.navn)).map((z) => z.over) : names;
      return zones.flatMap((z, i) => (larger.includes(key === 'svaer' ? z.over : z.navn) ? [i] : []));
    }

    /* The border lines of a zone, in map units. */
    const rings = (i) => zones[i].d.split('Z').filter(Boolean)
      .map((ring) => [...ring.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]));

    // The school-map colours. Zones that touch get different colours.
    function colourZones() {
      const cells = zones.map((z) => new Set(
        [...z.d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => `${Math.round(m[1] / 2.5)},${Math.round(m[2] / 2.5)}`)
      ));
      const colours = [];
      cells.forEach((mine, i) => {
        const used = new Set();
        for (let j = 0; j < i; j++) {
          if ([...cells[j]].some((c) => mine.has(c))) used.add(colours[j]);
        }
        const count = (c) => colours.filter((x) => x === c).length;
        const free = [0, 1, 2, 3, 4].filter((c) => !used.has(c)).sort((a, b) => count(a) - count(b));
        colours.push(free.length ? free[0] : 0);
      });
      return colours;
    }
    const colours = colourZones();

    /* around: the sea and the land also continue outside the frame. */
    function svg({ around = false } = {}) {
      const parts = zones.map((z, i) => `<path class="zone c${colours[i]}" d="${z.d}"/>`).join('');
      return `<svg class="map" viewBox="0 0 ${width} ${height}" role="img" aria-label="Kort over Danmark med områder">${around ? wideBase : base}<g class="zones">${parts}</g>${labels}<g class="overlay"></g></svg>`;
    }

    return { ...LEVELS[key], svg, zoneAt, zonesIn, rings, zoneName: (i) => (i < 0 ? '' : zones[i].navn), neighbours: (i) => (i < 0 ? [] : zones[i].naboer) };
  }

  const built = {};
  const level = (key) => (built[key] ||= build(key));

  window.DKMap = { LEVELS, STANDARD, level, project, unproject, distance, width, height };
})();
