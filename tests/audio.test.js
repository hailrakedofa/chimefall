'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('../score.js');
const A = require('../audio.js');

const intensity = a => Math.sqrt(a.reduce((sum, x) => sum + x * x, 0) / a.length);
const ascii = (a, n, length = 4) => String.fromCharCode(...a.slice(n, n + length));

test('factory scores are audible, stereo, and bounded, at the right tempo', () => {
  for (let i = 0; i < S.presetCount; i++) {
    const compiled = S.compile(S.preset(i));
    const pcm = A.render(compiled);
    assert.ok(Math.abs(pcm.duration - 16 * 60 / compiled.score.bpm) <= 0.5 / A.RATE);
    for (const channel of [pcm.left, pcm.right]) {
      assert.equal(channel.length, pcm.frames);
      assert.ok(channel.every(n => Math.abs(n) < 1));
      assert.ok(intensity(channel) > 0.04 && intensity(channel) < 0.4);
    }
    assert.ok(pcm.left.some((sample, n) => sample !== pcm.right[n]));
  }
});

test('the synthesis bank has three distinct materials and silent endpoints', () => {
  const voices = S.VOICES.map((_, i) => A.wave(i, 69));
  assert.equal(new Set(voices.map(v => v.length)).size, 3);
  for (const voice of voices) {
    assert.ok(Math.abs(voice[0]) === 0 && Math.abs(voice.at(-1)) === 0);
    assert.ok(intensity(voice.slice(0, 4000)) > intensity(voice.slice(-4000)) * 10);
    const power = hz => {
      let a = 0, b = 0;
      for (let i = 0; i < A.RATE; i++) {
        const phase = i * Math.PI * 2 * hz / A.RATE;
        a += Math.cos(phase) * voice[i];
        b += Math.sin(phase) * voice[i];
      }
      return Math.hypot(a, b);
    };
    assert.ok(power(440) > 10 * power(415.3));
  }
});

test('export contains precisely the cyclic playback samples, including wrapped tails', () => {
  const score = S.preset(0);
  const pcm = A.render({ score, events: [{ beat: 15.975, key: 61, x: 480, strength: 1 }] });
  assert.ok(intensity(pcm.left.subarray(0, 1000)) > 0.06);
  // The longest delayed reflection in this patch has ended by four seconds.
  assert.equal(intensity(pcm.right.subarray(4 * A.RATE, 5 * A.RATE)), 0);
  const wave = A.wav(pcm);
  const v = new DataView(wave.buffer);
  assert.equal(ascii(wave, 0), 'RIFF');
  assert.equal(ascii(wave, 8, 8), 'WAVEfmt ');
  assert.equal(ascii(wave, 36), 'data');
  assert.equal(v.getUint32(4, true), wave.length - 8);
  assert.equal(v.getUint16(20, true), 1);
  assert.equal(v.getUint16(22, true), 2);
  assert.equal(v.getUint32(24, true), A.RATE);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), wave.length - 44);
  assert.equal(wave.length, 44 + pcm.frames * 4);
  for (let i = 0; i < pcm.frames; i += 53) {
    assert.ok(Math.abs(v.getInt16(44 + i * 4, true) / 32767 - pcm.left[i]) < 1 / 32767);
    assert.ok(Math.abs(v.getInt16(46 + i * 4, true) / 32767 - pcm.right[i]) < 1 / 32767);
  }
});

function inspectMidi(data) {
  const view = new DataView(data.buffer);
  assert.equal(ascii(data, 0), 'MThd');
  assert.equal(view.getUint16(10), 1);
  assert.equal(view.getUint16(12), A.PPQN);
  assert.equal(ascii(data, 14), 'MTrk');
  assert.equal(view.getUint32(18), data.length - 22);
  let index = 22, tick = 0, tempo;
  const open = new Set(), keys = [];
  while (index < data.length) {
    let delta = 0, byte;
    do {
      byte = data[index++];
      delta = (delta << 7) | (byte & 127);
    } while (byte & 128);
    tick += delta;
    const status = data[index++];
    if (status === 255) {
      const kind = data[index++], length = data[index++];
      if (kind === 0x51) tempo = (data[index] << 16) | (data[index + 1] << 8) | data[index + 2];
      if (kind === 0x2f) assert.equal(index, data.length);
      index += length;
    } else if (status === 0xc0) index++;
    else {
      const key = data[index++], velocity = data[index++];
      assert.ok(key <= 127 && velocity <= 127);
      if (status === 0x90) {
        assert.ok(!open.has(key) && velocity > 0);
        open.add(key);
        keys.push({ tick, key, velocity });
      } else {
        assert.equal(status, 0x80);
        assert.ok(open.delete(key));
      }
    }
  }
  assert.equal(open.size, 0);
  assert.equal(tick, 16 * A.PPQN);
  return { keys, tempo };
}

test('MIDI encodes tempo, all unique onsets and exactly four bars', () => {
  for (let i = 0; i < S.presetCount; i++) {
    const input = S.compile(S.preset(i));
    const { keys, tempo } = inspectMidi(A.midi(input));
    assert.equal(tempo, Math.round(60000000 / input.score.bpm));
    const expected = new Set(input.events.map(e => [Math.round(e.beat * A.PPQN), e.key].join(':')));
    assert.deepEqual(new Set(keys.map(e => [e.tick, e.key].join(':'))), expected);
  }
});

test('MIDI handles rapid unisons and notes crossing the final beat without hangs', () => {
  const score = S.preset(0);
  const events = [0, 0, 0.125, 0.25, 15.99999].map((beat, i) =>
    ({ beat, key: 42, strength: i ? 1 : 0.2 }));
  const { keys } = inspectMidi(A.midi({ score, events }));
  assert.equal(keys.length, 4);
  assert.equal(keys[0].velocity, 112);
  assert.equal(keys.at(-1).tick, 16 * A.PPQN - 1);
});

test('silence exports as a valid WAV and MIDI loop', () => {
  const input = S.compile({ ...S.preset(0), sources: [] });
  assert.equal(inspectMidi(A.midi(input)).keys.length, 0);
  assert.ok(A.wav(A.render(input)).subarray(44).every(n => n === 0));
});

test('repeated exports are bitwise identical', () => {
  const input = S.compile(S.preset(1));
  assert.deepEqual(A.wav(A.render(input)), A.wav(A.render(input)));
  assert.deepEqual(A.midi(input), A.midi(input));
});
