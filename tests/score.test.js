'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('../score.js');

test('all factory scenes play every string and start within a sixteenth note', () => {
  for (let i = 0; i < S.presetCount; i++) {
    const { score, paths, events } = S.compile(S.preset(i));
    assert.equal(new Set(events.map(e => e.string)).size, score.strings.length);
    assert.ok(events[0].beat < 0.25);
    assert.ok(events.every((h, j) => h.beat >= 0 && h.beat < S.BEATS
      && (!j || events[j - 1].beat <= h.beat)));
    assert.ok(paths.every(p => p.duration <= 8 && p.points.every(
      ({ x, y }) => Number.isFinite(x) && Number.isFinite(y))));
  }
});

test('periodic history matches across the bar seam', () => {
  const { paths } = S.compile(S.preset(0));
  for (const beat of [-0.25, 0, 0.125, 3.25, 4, 15.875]) {
    const scene = b => S.dropsAt(paths, b).map(p => [p.source, p.age, p.x, p.y]);
    assert.deepEqual(scene(beat), scene(beat + S.BEATS));
  }
});

test('a horizontal string rings on contact and loses energy', () => {
  const data = { ...S.preset(0), sources: [[500, 50, 16, 0]], strings: [[100, 440, 900, 440, 3]] };
  const { paths: [path], events } = S.compile(data);
  assert.ok(events.length > 1);
  assert.ok(Math.abs(events[0].beat - Math.sqrt(2 * (390 - S.RADIUS) / 340)) <= 1 / S.HZ);
  assert.equal(events[0].x, 500);
  assert.equal(events[0].y, 440);
  assert.equal(S.sample(path, events[0].age).y, 440 - S.RADIUS);
  assert.ok(events[1].strength < events[0].strength);
  for (const [a, b] of path.hits.slice(1).map((hit, i) => [path.hits[i], hit])) {
    assert.ok(b.age - a.age > 0.125);
  }
});

test('tempo and voice cannot change the path; gravity and geometry do', () => {
  const s = S.preset(0);
  const a = S.compile(s);
  assert.deepEqual(S.compile({ ...s, bpm: 159, voice: 2 }).events, a.events);
  assert.notDeepEqual(S.compile({ ...s, gravity: 112 }).events, a.events);
  s.strings[0][1] += 60;
  assert.notDeepEqual(S.compile(s).events, a.events);
  assert.deepEqual(S.compile(S.preset(0)), a);
});

test('each event has a visible cause at its exact beat', () => {
  for (let i = 0; i < S.presetCount; i++) {
    const { paths, events } = S.compile(S.preset(i));
    for (const hit of events) {
      const balls = S.dropsAt(paths, hit.beat);
      assert.ok(balls.some(ball => ball.source === hit.source
        && Math.abs(ball.age - hit.age) < 1e-8
        && Math.abs(Math.hypot(ball.x - hit.x, ball.y - hit.y) - S.RADIUS) < 1e-6));
    }
  }
});

test('scores round-trip, ignore extra properties, and do not alias presets', () => {
  for (let i = 0; i < S.presetCount; i++) {
    const s = S.preset(i);
    const hash = S.encode({ ...s, extra: ['ignored'] });
    assert.match(hash, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual(S.decode(hash), s);
    s.sources[0][0] += 1;
    assert.notDeepEqual(S.preset(i), s);
  }
  const s = S.preset(0);
  s.name = 'Evening 5';
  s.strings = Array(S.MAX_STRINGS).fill([980, 660, 811, 633, 15]);
  s.sources = Array(S.MAX_SOURCES).fill([900, 645, 16, 63]);
  assert.deepEqual(S.decode(S.encode(s)), s);
});

test('unsafe, non-finite, and out-of-range input is rejected', () => {
  for (const patch of [
    { name: '<img>' }, { version: 0 }, { bpm: NaN }, { gravity: -1 }, { voice: 3 },
    { sources: [[70, 70, 0, 0]] }, { sources: [[90, 60, 4, 16]] },
    { strings: [[40, 80, 40, 80, 5]] }, { strings: [[94, 90, 580, 200, 20]] },
    { strings: Array(25).fill([110, 90, 710, 220, 8]) }
  ]) assert.throws(() => S.compile({ ...S.preset(0), ...patch }));
  for (const bad of [null, '!', 'hello', 'a'.repeat(3000), btoa('["test", "test"]')]) {
    assert.throws(() => S.decode(bad));
  }
});

test('a blank score is silent; string order does not bias reversed endpoints', () => {
  const s = S.preset(1);
  assert.equal(S.compile({ ...s, strings: [] }).events.length, 0);
  assert.equal(S.compile({ ...s, sources: [] }).events.length, 0);
  const line = [25, 80, 675, 110, 4];
  const a = S.closest(215, 80, line);
  const b = S.closest(215, 80, [675, 110, 25, 80, 4]);
  assert.ok(Math.abs(a.distance - b.distance) < 1e-8);
  assert.ok(Math.abs(a.u + b.u - 1) < 1e-8);
});

test('the five scale choices map to playable note names', () => {
  assert.equal(S.label(S.midi(0, 0)), 'D3');
  assert.equal(S.label(S.midi(1, 5)), 'C4');
  assert.equal(S.label(S.midi(2, 1)), 'A♭3');
  for (let scale = 0; scale < S.SCALES.length; scale++) {
    for (let i = 1; i <= 15; i++) assert.ok(S.midi(scale, i) > S.midi(scale, i - 1));
  }
});
