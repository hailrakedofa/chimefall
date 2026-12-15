/* Chimefall | Sample synthesis and portable exports. No audio files or codecs. */
(function (root, factory) {
  if (typeof module === 'object') module.exports = factory(require('./score.js'));
  else root.ChimeAudio = factory(root.ChimeScore);
})(globalThis, function (S) {
  'use strict';

  const RATE = 32000;
  const PPQN = 480;
  // The ratio, amplitude and decay of each mode define the three materials.
  // Decays are time constants in seconds. Short, high modes supply the attack.
  const materials = [
    { attack: 0.004, gain: 0.70, modes: [
      [1, 0.76, 0.64], [1.0025, 0.25, 0.47], [2.001, 0.22, 0.29],
      [3.02, 0.12, 0.15], [4.31, 0.115, 0.044], [6.81, 0.05, 0.022]
    ] },
    { attack: 0.009, gain: 0.78, modes: [
      [1, 0.90, 0.46], [1.998, 0.18, 0.22], [3, 0.15, 0.125],
      [4, 0.068, 0.056], [5.02, 0.028, 0.03]
    ] },
    { attack: 0.0025, gain: 0.69, modes: [
      [1, 0.70, 0.77], [1.004, 0.26, 0.66], [2.01, 0.22, 0.44],
      [2.75, 0.23, 0.38], [4.08, 0.19, 0.19], [5.42, 0.11, 0.14], [7.3, 0.06, 0.09]
    ] }
  ];
  const cache = new Map();
  function wave(voice, key) {
    const id = voice + ':' + key;
    if (cache.has(id)) return cache.get(id);
    const { attack, gain, modes } = materials[voice];
    const hz = 440 * 2 ** ((key - 69) / 12);
    const timeScale = Math.min(1.1, (330 / hz) ** 0.3);
    const len = Math.ceil(RATE * 5 * modes[0][2] * timeScale);
    const data = new Float32Array(len);
    for (const [ratio, level, decay] of modes) {
      const freq = hz * ratio;
      if (freq > RATE * 0.46) continue;
      // A damped complex rotation avoids sin/exp in the inner sample loop.
      const radians = Math.PI * 2 * freq / RATE;
      const fade = Math.exp(-1 / (RATE * decay * timeScale));
      const c = Math.cos(radians) * fade, s = Math.sin(radians) * fade;
      const end = Math.min(len, Math.ceil(RATE * decay * timeScale * 9));
      let re = level * gain, im = 0;
      for (let i = 0; i < end; i++) {
        data[i] += im;
        const next = re * c - im * s;
        im = re * s + im * c;
        re = next;
      }
    }
    const rise = Math.ceil(RATE * attack);
    const fall = Math.ceil(0.06 * RATE);
    for (let i = 0; i < rise; i++) data[i] *= i / rise;
    for (let i = 0; i < fall; i++) data[len - 1 - i] *= i / fall;
    if (cache.size >= 20) cache.delete(cache.keys().next().value);
    cache.set(id, data);
    return data;
  }

  function render({ score, events }) {
    const seconds = 60 / score.bpm;
    const frames = Math.round(S.BEATS * seconds * RATE);
    const left = new Float32Array(frames), right = new Float32Array(frames);
    for (const e of events) {
      const sound = wave(score.voice, e.key);
      const angle = (0.10 + 0.80 * e.x / S.W) * Math.PI / 2;
      const amount = 0.40 * Math.sqrt(e.strength);
      const l = amount * Math.cos(angle), r = amount * Math.sin(angle);
      let index = Math.round(e.beat * frames / S.BEATS) % frames;
      for (let i = 0; i < sound.length; i++) {
        left[index] += l * sound[i];
        right[index] += r * sound[i];
        if (++index === frames) index = 0; // ring beyond bar four into bar one
      }
    }

    // Crossfeed a pair of early reflections and a quieter dotted delay. The
    // delay lines are cyclical and read only the original, dry waveform.
    const dryL = left.slice(), dryR = right.slice();
    for (const [time, gain] of [[0.031, 0.105], [0.067, 0.071], [seconds * 0.75, 0.104]]) {
      let j = frames - Math.round(time * RATE);
      for (let i = 0; i < frames; i++) {
        left[i] += dryR[j] * gain;
        right[i] += dryL[j] * gain;
        if (++j === frames) j = 0;
      }
    }
    for (let i = 0; i < frames; i++) {
      left[i] = Math.tanh(left[i] * 1.7) * 0.93;
      right[i] = Math.tanh(right[i] * 1.7) * 0.93;
    }
    return { left, right, frames, rate: RATE, duration: frames / RATE };
  }

  function wav({ left, right, frames, rate }) {
    const bytes = frames * 4;
    const buffer = new ArrayBuffer(44 + bytes);
    const v = new DataView(buffer);
    const word = (i, value) => v.setUint16(i, value, true);
    const dword = (i, value) => v.setUint32(i, value, true);
    const text = (i, value) => [...value].forEach((ch, n) => v.setUint8(i + n, ch.charCodeAt(0)));
    text(0, 'RIFF');
    dword(4, bytes + 36);
    text(8, 'WAVEfmt ');
    dword(16, 16); word(20, 1); word(22, 2);
    dword(24, rate); dword(28, rate * 4); word(32, 4); word(34, 16);
    text(36, 'data'); dword(40, bytes);
    for (let i = 0; i < frames; i++) {
      v.setInt16(44 + i * 4, Math.round(32767 * left[i]), true);
      v.setInt16(46 + i * 4, Math.round(32767 * right[i]), true);
    }
    return new Uint8Array(buffer);
  }

  function variableLength(n) {
    const bytes = [n & 127];
    while ((n = n >>> 7) > 0) bytes.unshift(0x80 | (n & 127));
    return bytes;
  }

  function midi({ score, events }) {
    const ticks = S.BEATS * PPQN;
    const tempo = Math.round(60000000 / score.bpm);
    const track = [
      0, 0xff, 0x51, 3, tempo >> 16, (tempo >> 8) & 255, tempo & 255,
      0, 0xff, 0x58, 4, 4, 2, 24, 8,
      0, 0xc0, [10, 11, 14][score.voice] // music box, vibraphone, tubular bells
    ];
    const commands = [], previous = new Map();
    for (const event of events) {
      const start = Math.min(ticks - 1, Math.round(event.beat * PPQN));
      const key = event.key;
      const velocity = Math.max(1, Math.round(112 * Math.sqrt(event.strength)));
      const old = previous.get(key);
      // A single MIDI channel cannot sustain overlapping unisons reliably.
      if (old && old.on.tick === start) {
        old.on.velocity = Math.max(old.on.velocity, velocity);
        continue;
      }
      if (old) old.off.tick = Math.min(old.off.tick, start);
      const on = { tick: start, key, velocity };
      const off = { tick: Math.min(ticks, start + PPQN / 2), key, velocity: 0 };
      previous.set(key, { on, off });
      commands.push(on, off);
    }
    commands.sort((a, b) => a.tick - b.tick || a.velocity - b.velocity);
    let last = 0;
    for (const command of commands) {
      track.push(...variableLength(command.tick - last), command.velocity ? 0x90 : 0x80,
        command.key, command.velocity);
      last = command.tick;
    }
    track.push(...variableLength(ticks - last), 0xff, 0x2f, 0);
    const n = track.length;
    return Uint8Array.from([
      77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, PPQN >> 8, PPQN & 255,
      77, 84, 114, 107, n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, ...track
    ]);
  }

  return { RATE, PPQN, wave, render, wav, midi };
});
