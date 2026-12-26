(function () {
  'use strict';

  const { project, unproject, distance } = window.DKMap;

  /* An answer is a place, or an area for a clip that is typical of a larger part of the country. */
  function answerZones(M, p) {
    if (p.omraade) return M.zonesIn(p.omraade);
    const zone = M.zoneAt([p.lon, p.lat]);
    return zone < 0 ? [] : [zone];
  }

  function nearestBorder(M, zones, pin) {
    let best = null;
    for (const zone of zones) {
      for (const ring of M.rings(zone)) {
        ring.forEach(([x, y], i) => {
          const [ex, ey] = ring[(i + 1) % ring.length];
          const steps = Math.ceil(Math.hypot(ex - x, ey - y));
          for (let s = 0; s < steps; s++) {
            const point = unproject([x + (ex - x) * s / steps, y + (ey - y) * s / steps]);
            const km = distance(pin, point);
            if (!best || km < best.km) best = { km, point };
          }
        });
      }
    }
    return best;
  }

  /*
   * hit: 3 for the correct zone, 2 for a neighbour zone, 1 for a pin that is close enough.
   * to: the point on the map that the distance goes to. A pin inside an answer area has none.
   */
  function judge(M, p, pin) {
    const zones = answerZones(M, p), mine = M.zoneAt(pin);
    const inside = zones.includes(mine);
    if (p.omraade && inside) return { km: 0, hit: 3, to: null };
    const { km, point } = p.omraade ? nearestBorder(M, zones, pin) : { km: distance(pin, [p.lon, p.lat]), point: [p.lon, p.lat] };
    const near = neighbours(M, zones);
    // A place without a zone, or an island without neighbours, uses a distance of a similar size.
    const hit = (zones.length ? inside : km <= 10) ? 3 : (near.length ? near.includes(mine) : km <= 25) ? 2 : km <= M.within ? 1 : 0;
    return { km, hit, to: project(point) };
  }

  function neighbours(M, zones) {
    return [...new Set(zones.flatMap(M.neighbours))].filter((zone) => !zones.includes(zone));
  }

  /* pins: one for each player, or undefined. The closest pin gets one point more when there is another pin.
   * A player who comes late has no pins in the earlier rounds, so the points of those rounds stay the same. */
  function results(M, p, pins) {
    const list = pins.map((pin, player) => ({ player, ...(pin ? judge(M, p, pin) : { km: Infinity, hit: 0, to: null }) }));
    const rivals = pins.filter(Boolean).length > 1;
    const best = Math.min(...list.map((r) => r.km));
    return list.map((r) => {
      const closest = rivals && r.km < Infinity && r.km - best < 0.5;
      return { ...r, closest, points: r.hit + (closest ? 1 : 0) };
    });
  }

  window.Rules = { answerZones, neighbours, results };
})();
