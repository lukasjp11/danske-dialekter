import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

globalThis.window = {};
const require = createRequire(import.meta.url);
for (const file of ['js/map-data.js', 'data/phrases.js', 'data/packs.js']) require(`../public/${file}`);
const { MAP, PHRASES, PACKS } = window;
const clips = new Map(PHRASES.map((p) => [p.id, p]));

// The messages have no ids, because an id can give an answer away.
test('each pack has 10 clips, and a clip is in one pack only', () => {
  for (const [i, pack] of PACKS.entries()) assert.equal(pack.length, 10, `pack ${i + 1}`);
  const all = PACKS.flat();
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every((id) => clips.has(id) && !clips.get(id).test));
});

test('each recording is used one time', () => {
  assert.equal(new Set(PHRASES.map((p) => p.fra.original)).size, PHRASES.length);
});

test('each clip is complete', () => {
  const areas = new Set(MAP.levels.normal.map((z) => z.navn));
  for (const [i, p] of PHRASES.entries()) {
    const nr = `clip ${i + 1}`;
    for (const key of ['sted', 'egn', 'tekst', 'dansk', 'fakta']) assert.ok(p[key], `${nr}: ${key}`);
    assert.ok(p.fra.kilde && p.fra.url, `${nr}: source`);
    assert.ok(existsSync(new URL(`../public/lyd/${p.id}.m4a`, import.meta.url)), `${nr}: sound file`);
    assert.ok(p.klip.til - p.klip.fra >= 8 && p.klip.til - p.klip.fra <= 20, `${nr}: length`);
    assert.match(p.klip.form + p.form, /^\d{128}$/, `${nr}: wave`);
    if (p.omraade) assert.ok(p.omraade.length && p.omraade.every((name) => areas.has(name)), `${nr}: area`);
    else assert.ok(p.lon > 8 && p.lon < 15.3 && p.lat > 54.5 && p.lat < 57.8, `${nr}: place`);
  }
});
