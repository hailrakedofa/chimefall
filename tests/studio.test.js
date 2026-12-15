'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('../score.js');
const M = require('../studio.js');

test('one edit is one undo, a new edit abandons redo, and history is bounded', () => {
  const h = new M.History(S.preset(0));
  const a = M.draw(h.score, { x: 200, y: 200 }, { x: 500, y: 330 });
  h.record(a.score, a.id);
  assert.equal(h.selected, 's7');
  assert.ok(h.travel());
  assert.equal(h.selected, '');
  assert.deepEqual(h.score, S.preset(0));
  assert.ok(h.travel(true));
  assert.deepEqual(h.score, a.score);
  assert.ok(h.travel());
  h.record(S.preset(2));
  assert.equal(h.travel(true), false);
  for (let i = 0; i < 120; i++) h.record(S.preset(i));
  assert.equal(h.past.length, 70);
});

test('movement keeps both ends inside the board and preserves length', () => {
  const a = S.preset(0);
  const b = M.move(a, 's0', -5000, 9000);
  assert.deepEqual(b.score.strings[0], [20, 594, 236, 660, 10]);
  assert.deepEqual(M.move(a, 'b0', 1e6, -1e6).score.sources[0].slice(0, 2), [980, 20]);
  assert.equal(M.move(a, 's0', 216, 66, 0), null);
  assert.equal(M.draw(a, { x: 1, y: 1 }, { x: 25, y: 25 }), null);
  assert.deepEqual(a, S.preset(0));
});

test('offset wraps at the new period and pitch cannot exceed the scale', () => {
  const a = S.preset(0);
  const b = M.addDrop(a, { x: 96, y: 53 }, 15.75);
  assert.equal(M.item(b.score, b.id)[3], 15);
  assert.deepEqual(M.item(M.tune(b.score, b.id, -1).score, b.id), [96, 53, 2, 7]);
  assert.equal(M.tune(a, 's1', 10).score.strings[1][4], 15);
  assert.equal(M.tune(a, 's1', -30).score.strings[1][4], 0);
  assert.deepEqual(M.remove(b.score, b.id).score, a);
});

test('the editor enforces limits before committing a scene', () => {
  const s = S.preset(0);
  s.strings = Array(24).fill(s.strings[0]);
  s.sources = Array(8).fill(s.sources[0]);
  assert.throws(() => M.draw(s, { x: 10, y: 100 }, { x: 160, y: 220 }), /24 strings/);
  assert.throws(() => M.addDrop(s, { x: 90, y: 100 }), /8 drops/);
});

test('undo returns to the correct reset point, even after renaming or importing', () => {
  const h = new M.History(S.preset(0));
  h.record({ ...h.score, name: 'New sketch', gravity: 50 });
  const other = { ...S.preset(1), name: 'From a friend', bpm: 117 };
  h.record(other, '', other);
  h.record({ ...h.score, bpm: 99 });
  h.travel();
  assert.deepEqual(h.origin, other);
  h.travel();
  assert.equal(h.score.name, 'New sketch');
  assert.deepEqual(h.origin, S.preset(0));
  h.travel(true);
  assert.deepEqual(h.origin, other);
  other.bpm = 82;
  assert.equal(h.origin.bpm, 117);
});

test('seeded edits retain a portable score and never move unrelated objects', () => {
  let seed = 471;
  const rnd = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n);
  let s = S.preset(0);
  for (let i = 0; i < 250; i++) {
    const id = rnd(3) ? 's' + rnd(s.strings.length) : 'b' + rnd(s.sources.length);
    const next = rnd(3)
      ? M.move(s, id, rnd(401) - 200, rnd(401) - 200, [null, 1, 0][rnd(3)])
      : M.tune(s, id, rnd(3) - 1);
    if (!next) continue;
    assert.deepEqual(S.decode(S.encode(next.score)), next.score);
    assert.deepEqual(M.remove(next.score, id), M.remove(s, id));
    s = next.score;
  }
});
