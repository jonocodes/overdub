import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEVELS } from '../src/levels.js';
import { GALLERY } from '../src/gallery.js';
import { W, H } from '../src/sim.js';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const idList = (name) => JSON.parse(source('../src/main.js').match(new RegExp(`const ${name} = (\\[[^\\]]*\\]);`))[1].replaceAll("'", '"'));
const ids = new Set(LEVELS.map((l) => l.id));

// tools/gallery.mjs finds no far-apart finish for these (multi-part or single-route boards).
const NO_GALLERY = ['catapult', 'uphill', 'brittle', 'pinball'];

test('board ids and names are unique', () => {
  const twice = (key) => LEVELS.map((l) => l[key]).filter((v, i, all) => all.indexOf(v) !== i);
  assert.deepEqual(twice('id'), [], 'duplicate ids');
  assert.deepEqual(twice('name'), [], 'duplicate names');
});

test('every board has a hint, a difficulty of 1 to 5, a caption per golden take and its star on the board', () => {
  for (const l of LEVELS) {
    assert.ok(l.hint?.length, `${l.id}: no hint`);
    assert.ok(Number.isInteger(l.difficulty) && l.difficulty >= 1 && l.difficulty <= 5, `${l.id}: difficulty ${l.difficulty}`);
    assert.ok(l.solution.length >= 1 && l.solution.length <= l.takes, `${l.id}: ${l.solution.length} golden takes for ${l.takes}`);
    assert.equal(l.notes?.length, l.solution.length, `${l.id}: notes per golden take`);
    assert.ok(l.star.x > 0 && l.star.x < W && l.star.y > 0 && l.star.y < H, `${l.id}: star off the board`);
  }
});

test('every board has solver audit steps', () => {
  const audited = new Set([...source('../tools/audit.mjs').matchAll(/^ {2}'?([a-z0-9-]+)'?: \[/gm)].map((m) => m[1]));
  assert.deepEqual(LEVELS.map((l) => l.id).filter((id) => !audited.has(id)), [], 'boards with no STEPS in tools/audit.mjs');
  assert.deepEqual([...audited].filter((id) => !ids.has(id)), [], 'STEPS for boards that do not exist');
});

test('every board but the known few has Other ways in the gallery', () => {
  assert.deepEqual(LEVELS.map((l) => l.id).filter((id) => !GALLERY[id] && !NO_GALLERY.includes(id)), [], 'run `just gallery <id>`');
  assert.deepEqual(NO_GALLERY.filter((id) => GALLERY[id]), [], 'now in the gallery: drop it from NO_GALLERY');
});

test('the title loop and the NEW list for pre-seen players name real boards, once each', () => {
  for (const name of ['ATTRACT', 'ADDED_BEFORE_SEEN']) {
    const list = idList(name);
    assert.deepEqual(list.filter((id) => !ids.has(id)), [], `${name} names unknown boards`);
    assert.equal(new Set(list).size, list.length, `${name} repeats a board`);
  }
});
