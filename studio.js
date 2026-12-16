/* Chimefall | Editing is transactional; playback runs on the audio clock. */
(function (root, factory) {
  if (typeof module === 'object') module.exports = factory(require('./score.js'), require('./audio.js'));
  else root.ChimeStudio = factory(root.ChimeScore, root.ChimeAudio);
})(globalThis, function (S, A) {
  'use strict';

  const { clone, clamp, mod, W, H, BEATS } = S;
  const key = (kind, i) => kind + i;
  const line = id => id && id[0] === 's';
  function item(score, id) {
    if (!id) return null;
    return (line(id) ? score.strings : score.sources)[Number(id.slice(1))] || null;
  }
  const point = (x, y) => [
    clamp(Math.round(x), 20, W - 20),
    clamp(Math.round(y), 20, H - 20)
  ];

  const MAX_DRAFTS = 4;
  const starters = new Set(Array.from({ length: S.presetCount }, (_, i) => S.encode(S.preset(i))));

  class History {
    constructor(score, origin = score) {
      this.score = S.validate(score);
      this.origin = S.validate(origin);
      this.selected = '';
      this.past = [];
      this.future = [];
      this.drafts = [];
    }
    // The first score/reset pair stays readable by v1. Extras are browser-only:
    // neither score exports nor share codes include other drafts or undo history.
    serialize() {
      return [this.current, ...this.drafts]
        .map(({ score, origin }) => S.encode(score) + '.' + S.encode(origin)).join('.');
    }
    static restore(raw) {
      const parts = raw.split('.', 2 + MAX_DRAFTS * 2);
      const current = S.decode(parts[0]);
      const history = new History(current, parts[1] ? S.decode(parts[1]) : current);
      for (let i = 2; i + 1 < parts.length; i += 2) {
        try {
          history.drafts.push({ score: S.decode(parts[i]), origin: S.decode(parts[i + 1]) });
        } catch { /* One damaged backup must not hide the working scene. */ }
      }
      return history;
    }
    // Keep a recovery point only when leaving a scene, never per slider tick.
    // Travel carries the same boundary in either direction, including after redo.
    checkpoint(queue, incoming, switching) {
      queue.push({ ...this.current, switching });
      if (!switching) return;
      const { score, origin } = this;
      const leaving = S.encode(score), entering = S.encode(incoming);
      this.drafts = this.drafts.filter(d => {
        const key = S.encode(d.score);
        return key !== leaving && key !== entering;
      });
      if (leaving !== entering && !starters.has(leaving) && (score.strings.length || score.sources.length)) {
        this.drafts.unshift({ score, origin });
        this.drafts.length = Math.min(this.drafts.length, MAX_DRAFTS);
      }
    }
    replace(score, origin = score) { return this.record(score, '', origin, true); }
    get current() { return { score: this.score, selected: this.selected, origin: this.origin }; }
    record(next, selected = this.selected, origin = this.origin, switching = false) {
      const score = S.validate(next);
      const baseline = origin === this.origin ? origin : S.validate(origin);
      if (JSON.stringify(score) === JSON.stringify(this.score)
        && (baseline === this.origin || JSON.stringify(baseline) === JSON.stringify(this.origin))) {
        this.selected = selected;
        return false;
      }
      this.checkpoint(this.past, score, switching);
      if (this.past.length > 70) this.past.shift();
      this.future.length = 0;
      this.score = score;
      this.origin = baseline;
      this.selected = item(score, selected) ? selected : '';
      return true;
    }
    travel(forward = false) {
      const queue = forward ? this.future : this.past;
      if (!queue.length) return false;
      const old = queue.pop();
      this.checkpoint(forward ? this.past : this.future, old.score, old.switching);
      this.score = old.score;
      this.origin = old.origin;
      this.selected = old.selected;
      return true;
    }
  }

  // All transformations return fresh scores. Endpoint gestures, pointer
  // cancellation and keyboard nudges share exactly the same geometry rules.
  function draw(score, a, b) {
    if (score.strings.length >= S.MAX_STRINGS) throw Error('This scene already has 24 strings.');
    const [x, y] = point(a.x, a.y);
    const [x2, y2] = point(b.x, b.y);
    if (Math.hypot(x2 - x, y2 - y) < 45) return null;
    const result = clone(score);
    result.strings.push([x, y, x2, y2, S.pitchAt((y + y2) / 2)]);
    return { score: result, id: key('s', result.strings.length - 1) };
  }

  function addDrop(score, where, beat = 0) {
    if (score.sources.length >= S.MAX_SOURCES) throw Error('This scene already has 8 drops.');
    const result = clone(score);
    result.sources.push([...point(where.x, where.y), 4, mod(Math.round(beat * 4), 16)]);
    return { score: result, id: key('b', result.sources.length - 1) };
  }

  function move(score, id, dx, dy, end = null) {
    const result = clone(score);
    const o = item(result, id);
    if (!o) return null;
    if (!line(id)) {
      [o[0], o[1]] = point(o[0] + dx, o[1] + dy);
    } else if (end === 0 || end === 1) {
      const n = end * 2;
      [o[n], o[n + 1]] = point(o[n] + dx, o[n + 1] + dy);
      if (Math.hypot(o[2] - o[0], o[3] - o[1]) < 45) return null;
    } else {
      const x = clamp(Math.round(dx), 20 - Math.min(o[0], o[2]), W - 20 - Math.max(o[0], o[2]));
      const y = clamp(Math.round(dy), 20 - Math.min(o[1], o[3]), H - 20 - Math.max(o[1], o[3]));
      o[0] += x; o[2] += x;
      o[1] += y; o[3] += y;
    }
    return { score: result, id };
  }

  function tune(score, id, by) {
    const result = clone(score);
    const o = item(result, id);
    if (!o) return null;
    if (line(id)) o[4] = clamp(o[4] + by, 0, 15);
    else {
      const p = S.PERIODS;
      o[2] = p[clamp(p.indexOf(o[2]) + by, 0, p.length - 1)];
      o[3] %= o[2] * 4;
    }
    return { score: result, id };
  }

  function remove(score, id) {
    const result = clone(score);
    if (!item(result, id)) return null;
    (line(id) ? result.strings : result.sources).splice(Number(id.slice(1)), 1);
    return { score: result, id: '' };
  }

  class Player {
    constructor(compiled) {
      this.compiled = compiled;
      this.cursor = 0;
      this.duration = 60 / compiled.score.bpm * BEATS;
      this.volume = 0.78;
      this.playing = false;
      this.source = null;
      this.pcm = null;
      this.context = null;
    }
    get beat() {
      if (!this.playing) return this.cursor;
      return mod(this.cursor + (this.context.currentTime - this.start) * BEATS / this.duration, BEATS);
    }
    unlock() {
      if (!this.context) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) throw Error('This browser has no audio engine. You can still export your score.');
        this.context = new Audio();
        this.master = this.context.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.context.destination);
      }
      if (this.context.state !== 'running') this.context.resume().catch(() => {});
      return this.context;
    }
    setVolume(value) {
      this.volume = clamp(value, 0, 1);
      if (this.context) this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.016);
    }
    render() {
      if (!this.pcm) this.pcm = A.render(this.compiled);
      return this.pcm;
    }
    load(compiled) {
      this.compiled = compiled;
      this.pcm = this.buffer = null;
      if (this.playing) this.play();
    }
    play(atBeat) {
      const ctx = this.unlock();
      const pcm = this.render();
      if (!this.buffer) {
        this.buffer = ctx.createBuffer(2, pcm.frames, pcm.rate);
        this.buffer.copyToChannel(pcm.left, 0);
        this.buffer.copyToChannel(pcm.right, 1);
      }
      // Read the old position *after* rendering so edits do not rewind the loop.
      const position = atBeat ?? this.beat;
      const now = ctx.currentTime;
      this.fadeOut(now);
      const gain = ctx.createGain();
      const node = ctx.createBufferSource();
      node.buffer = this.buffer;
      node.loop = true;
      node.connect(gain).connect(this.master);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + 0.016);
      this.cursor = mod(position, BEATS);
      this.duration = pcm.duration;
      this.start = now;
      node.start(now, this.cursor * this.duration / BEATS);
      this.source = { node, gain };
      this.playing = true;
    }
    fadeOut(now) {
      if (!this.source) return;
      const { node, gain } = this.source;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.005);
      node.stop(now + 0.04);
      this.source = null;
    }
    pause() {
      if (!this.playing) return;
      this.cursor = this.beat;
      this.fadeOut(this.context.currentTime);
      this.playing = false;
    }
    seek(beat) {
      if (this.playing) this.play(beat);
      else this.cursor = mod(beat, BEATS);
    }
    pluck(key) {
      const ctx = this.unlock();
      const wave = A.wave(this.compiled.score.voice, key);
      const buffer = ctx.createBuffer(1, wave.length, A.RATE);
      buffer.copyToChannel(wave, 0);
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      gain.gain.value = 0.38;
      source.buffer = buffer;
      source.connect(gain).connect(this.master);
      source.start();
    }
  }

  return { History, MAX_DRAFTS, Player, key, line, item, point, draw, addDrop, move, remove, tune };
});
