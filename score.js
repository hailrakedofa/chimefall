/* Chimefall | A score is a small drawing measured in beats, not frames. */
(function (root, factory) {
  const score = factory();
  if (typeof module === 'object') module.exports = score;
  else root.ChimeScore = score;
})(globalThis, function () {
  'use strict';

  const W = 1000;
  const H = 680;
  const RADIUS = 7;
  const HZ = 120;
  const BEATS = 16;
  const MAX_STRINGS = 24;
  const MAX_SOURCES = 8;
  const PERIODS = [2, 4, 8, 16];
  const VOICES = ['Crystal', 'Velvet', 'Copper'];
  const SCALES = [
    { name: 'D minor', root: 50, intervals: [0, 3, 5, 7, 10] },
    { name: 'C major', root: 48, intervals: [0, 2, 4, 7, 9] },
    { name: 'F minor', root: 53, intervals: [0, 3, 5, 7, 10] },
    { name: 'G major', root: 43, intervals: [0, 2, 4, 7, 9] },
    { name: 'E suspended', root: 52, intervals: [0, 2, 5, 7, 10] }
  ];
  const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
  const mod = (n, by) => ((n % by) + by) % by;
  const midi = (scale, degree) => SCALES[scale].root + 12 * Math.floor(degree / 5)
    + SCALES[scale].intervals[degree % 5];
  const label = key => NOTES[key % 12] + (Math.floor(key / 12) - 1);
  const pitchAt = y => clamp(Math.round(15.15 - y / 45), 0, 15);
  const clone = score => JSON.parse(JSON.stringify(score));
  const presets = [
    {
      name: 'Afterglow', bpm: 84, gravity: 100, voice: 0, scale: 0,
      // [x1, y1, x2, y2, pentatonic degree]
      strings: [
        [83, 146, 299, 212, 10], [366, 235, 591, 158, 12], [735, 207, 928, 141, 9],
        [146, 412, 365, 348, 7], [469, 333, 696, 405, 8],
        [684, 531, 875, 472, 5], [299, 519, 561, 588, 3]
      ],
      // [x, y, repeat in beats, first release in sixteenths]
      sources: [[189, 49, 2, 0], [509, 49, 4, 5], [830, 49, 4, 7]]
    },
    {
      name: 'Looking Glass', bpm: 103, gravity: 108, voice: 1, scale: 1,
      strings: [
        [96, 125, 327, 239, 9], [673, 239, 904, 125, 11],
        [329, 310, 476, 352, 12], [524, 352, 671, 310, 14],
        [421, 452, 579, 452, 7], [123, 530, 356, 577, 5], [644, 577, 877, 530, 2]
      ],
      sources: [[162, 52, 4, 14], [835, 52, 4, 3], [536, 49, 8, 9], [267, 95, 8, 20]]
    },
    {
      name: 'Low Orbit', bpm: 68, gravity: 74, voice: 2, scale: 4,
      strings: [
        [144, 220, 383, 139, 8], [563, 141, 820, 212, 5],
        [95, 345, 275, 410, 11], [716, 416, 908, 363, 7],
        [324, 362, 515, 433, 2], [482, 551, 687, 495, 4], [217, 595, 395, 557, 0]
      ],
      sources: [[288, 52, 4, 13], [765, 52, 4, 6], [392, 260, 8, 10],
        [113, 49, 8, 16], [892, 49, 8, 19]]
    },
    {
      name: 'Paper Kites', bpm: 118, gravity: 122, voice: 0, scale: 3,
      strings: [
        [112, 160, 254, 203, 12], [328, 165, 506, 124, 14],
        [645, 172, 815, 256, 10], [185, 355, 416, 283, 7],
        [515, 280, 683, 359, 11], [740, 434, 936, 375, 8],
        [107, 487, 307, 543, 5], [369, 574, 620, 492, 2], [665, 539, 844, 599, 4]
      ],
      sources: [[142, 56, 4, 0], [441, 56, 4, 3], [726, 56, 4, 7],
        [878, 152, 8, 14], [158, 420, 8, 19]]
    }
  ];
  const preset = n => ({ version: 1, ...clone(presets[mod(n, presets.length)]) });

  function validate(data) {
    function check(ok) {
      if (!ok) throw new Error('This is not a valid Chimefall score.');
    }
    const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
    const point = (x, y) => integer(x, 20, W - 20) && integer(y, 20, H - 20);
    check(data && data.version === 1 && typeof data.name === 'string'
      && /^[A-Za-z0-9][A-Za-z0-9 _.,!()'&+-]{0,29}$/.test(data.name)
      && integer(data.bpm, 48, 160) && integer(data.gravity, 50, 160)
      && integer(data.scale, 0, SCALES.length - 1) && integer(data.voice, 0, VOICES.length - 1)
      && Array.isArray(data.strings) && data.strings.length <= MAX_STRINGS
      && Array.isArray(data.sources) && data.sources.length <= MAX_SOURCES);
    for (const line of data.strings) {
      check(Array.isArray(line) && line.length === 5);
      const [x, y, x2, y2, degree] = line;
      check(point(x, y) && point(x2, y2) && Math.hypot(x - x2, y - y2) >= 45
        && integer(degree, 0, 15));
    }
    for (const source of data.sources) {
      check(Array.isArray(source) && source.length === 4);
      const [x, y, period, step] = source;
      check(point(x, y) && PERIODS.includes(period) && integer(step, 0, period * 4 - 1));
    }
    // Never return arbitrary keys or mutate the imported object.
    const { name, bpm, gravity, scale, voice, strings, sources } = data;
    return clone({ version: 1, name: name.trim(), bpm, gravity, scale, voice, strings, sources });
  }

  function encode(data) {
    // The small ASCII-only format also works under file:// without network APIs.
    const s = validate(data);
    return btoa(JSON.stringify([s.version, s.name, s.bpm, s.gravity,
      s.scale, s.voice, s.strings, s.sources])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decode(token) {
    try {
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{12,2048}$/.test(token)) throw Error();
      const v = JSON.parse(atob(token.replace(/-/g, '+').replace(/_/g, '/')));
      if (!Array.isArray(v) || v.length !== 8) throw Error();
      const [version, name, bpm, gravity, scale, voice, strings, sources] = v;
      return validate({ version, name, bpm, gravity, scale, voice, strings, sources });
    } catch {
      throw new Error('This score is damaged or from another version.');
    }
  }

  function closest(x, y, [ax, ay, bx, by]) {
    const dx = bx - ax, dy = by - ay;
    const u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const cx = ax + u * dx, cy = ay + u * dy;
    return { x: cx, y: cy, u, distance: Math.hypot(x - cx, y - cy) };
  }

  // Simulate one drop in score time, then reuse its sampled path for
  // every release. Other drops never deflect it. Steps stay shorter than RADIUS.
  function trace(score, index) {
    let [x, y, period, step] = score.sources[index];
    const g = 3.4 * score.gravity;
    let vx = 0, vy = 0;
    const points = [{ x, y }], hits = [];
    const last = new Array(score.strings.length).fill(-HZ);
    for (let frame = 1; frame <= HZ * 8; frame++) {
      vy += g / HZ;
      const speed = Math.hypot(vx, vy);
      if (speed > 710) { vx *= 710 / speed; vy *= 710 / speed; }
      x += vx / HZ;
      y += vy / HZ;
      for (const [i, string] of score.strings.entries()) {
        const p = closest(x, y, string);
        if (p.distance >= RADIUS) continue;
        const nx = p.distance ? (x - p.x) / p.distance : 0;
        const ny = p.distance ? (y - p.y) / p.distance : -1;
        x = p.x + nx * RADIUS;
        y = p.y + ny * RADIUS;
        const speedIn = -(nx * vx + ny * vy);
        if (speedIn <= 0) continue;
        // Damp the normal bounce more than the motion along the string.
        vx = (vx + 1.70 * speedIn * nx) * 0.975;
        vy = (vy + 1.70 * speedIn * ny) * 0.975;
        if (speedIn < 68 || frame - last[i] < 16) continue;
        hits.push({
          age: frame / HZ, x: p.x, y: p.y, u: p.u, string: i,
          source: index, key: midi(score.scale, string[4]),
          strength: clamp(speedIn / 470, 0.19, 1)
        });
        last[i] = frame;
      }
      points.push({ x, y });
      if (y > H + 24 || x < -24 || x > W + 24 || y < -80) break;
    }
    return { points, hits, period, phase: step / 4, duration: (points.length - 1) / HZ };
  }

  function compile(data) {
    const score = validate(data);
    const paths = score.sources.map((_, i) => trace(score, i));
    const events = [];
    for (const path of paths) {
      for (let release = path.phase; release < BEATS; release += path.period) {
        for (const hit of path.hits) {
          events.push({ ...hit, beat: mod(release + hit.age, BEATS) });
        }
      }
    }
    events.sort((a, b) => a.beat - b.beat || a.source - b.source || a.string - b.string);
    return { score, paths, events };
  }

  function sample(path, age) {
    const t = clamp(age * HZ, 0, path.points.length - 1);
    const i = Math.floor(t), a = path.points[i], b = path.points[i + 1] || a;
    return { x: a.x + (b.x - a.x) * (t - i), y: a.y + (b.y - a.y) * (t - i) };
  }

  // Render from a periodic history. Marbles already in flight at beat zero are
  // intentional: the last frame and the first frame describe the same machine.
  function dropsAt(paths, beat) {
    const drops = [];
    for (const [source, path] of paths.entries()) {
      for (let age = mod(beat - path.phase, path.period); age < path.duration; age += path.period) {
        drops.push({ ...sample(path, age), age, source, path });
      }
    }
    return drops;
  }

  return {
    W, H, HZ, RADIUS, BEATS, MAX_STRINGS, MAX_SOURCES, PERIODS, VOICES, SCALES,
    clamp, mod, midi, label, pitchAt, clone, preset, presetCount: presets.length,
    validate, encode, decode, closest, compile, sample, dropsAt
  };
});
