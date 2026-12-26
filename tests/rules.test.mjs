import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { DKMap: { project: (p) => p, unproject: (p) => p, distance: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) } };
await import('../public/js/rules.js');

/* Zones are squares of 100 km in a row. */
const M = { within: 50, zoneAt: ([x]) => Math.floor(x / 100), neighbours: (i) => [i - 1, i + 1] };
const place = { lon: 150, lat: 0 };
const points = (pins) => window.Rules.results(M, place, pins).map((r) => r.points);

test('the zone, the neighbour zone and the distance give points', () => {
  assert.deepEqual(points([[190, 0]]), [3]);
  assert.deepEqual(points([[250, 0]]), [2]);
  assert.deepEqual(points([[390, 0]]), [0]);
});

test('the closest pin gets one more, and equal pins share it', () => {
  assert.deepEqual(points([[160, 0], [190, 0]]), [4, 3]);
  assert.deepEqual(points([[160, 0], [140, 0]]), [4, 4]);
});

test('a player who comes late does not change the points of a round with one pin', () => {
  assert.deepEqual(points([[160, 0], undefined]), points([[160, 0]]).concat(0));
});
