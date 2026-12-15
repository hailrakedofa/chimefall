/* Chimefall | The board is a projection, not a second physics simulation. */
(function (root, S, M) {
  'use strict';

  const { W, H, BEATS, clamp, mod } = S;
  const palette = ['#ffa576', '#86e6dc', '#be9bff', '#ffeea3', '#ff9eb2', '#95beff', '#bef49a', '#f9b581'];
  const stringColors = ['#ffb485', '#fb939c', '#9fb8ff', '#bc9dff', '#7ae1d3'];
  const hue = degree => stringColors[mod(degree + Math.floor(degree / 5) * 2 + 1, 5)];
  const tau = Math.PI * 2;
  const dot = (c, x, y, r, color) => {
    c.beginPath(); c.arc(x, y, r, 0, tau); c.fillStyle = color; c.fill();
  };
  const ring = (c, x, y, r, color, thickness = 1) => {
    c.beginPath(); c.arc(x, y, r, 0, tau); c.strokeStyle = color; c.lineWidth = thickness; c.stroke();
  };
  function halo(c, x, y, radius, color, opacity) {
    const alpha = c.globalAlpha;
    c.globalAlpha *= opacity;
    const g = c.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color); g.addColorStop(0.26, color + '70'); g.addColorStop(1, color + '00');
    c.fillStyle = g;
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    c.globalAlpha = alpha;
  }
  function fit(canvas, width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    return c;
  }

  class Stage {
    constructor(canvas, track) {
      this.canvas = canvas;
      this.track = track;
      this.underlay = document.createElement('canvas');
      this.roll = document.createElement('canvas');
      this.traces = true;
      this.hover = '';
      this.flashes = [];
      this.compact = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.resize();
    }
    resize() {
      const b = this.canvas.getBoundingClientRect();
      const t = this.track.getBoundingClientRect();
      this.width = b.width; this.height = b.height;
      this.tw = t.width; this.th = t.height;
      this.c = fit(this.canvas, b.width, b.height);
      this.t = fit(this.track, t.width, t.height);
      this.back = fit(this.underlay, b.width, b.height);
      this.notes = fit(this.roll, t.width, t.height);
      const margin = Math.min(28, b.width * 0.029);
      const mx = Math.max(240, Math.min(b.width - 2 * margin, b.height * 2.35));
      const my = Math.max(120, Math.min(b.height - 9, mx * 1.62));
      this.sx = mx / W; this.sy = my / H;
      this.ox = (b.width - mx) / 2; this.oy = (b.height - my) / 2;
      this.size = clamp(Math.sqrt(this.sx * this.sy), 0.78, 1.36);
      if (this.plan) this.cache();
    }
    xy(x, y) {
      return [this.ox + x * this.sx, this.oy + y * this.sy];
    }
    local(event) {
      const box = this.canvas.getBoundingClientRect();
      return { x: (event.clientX - box.left - this.ox) / this.sx,
        y: (event.clientY - box.top - this.oy) / this.sy };
    }
    target(score, point, touch = false) {
      const [x, y] = this.xy(point.x, point.y);
      let distance = touch ? 22 : 14;
      let target = null;
      for (const [i, line] of score.strings.entries()) {
        const a = this.xy(line[0], line[1]), b = this.xy(line[2], line[3]);
        const p = S.closest(x, y, [...a, ...b]);
        if (p.distance > distance) continue;
        const da = Math.hypot(x - a[0], y - a[1]), db = Math.hypot(x - b[0], y - b[1]);
        target = { id: 's' + i, end: Math.min(da, db) < (touch ? 18 : 12) ? +(db < da) : null };
        distance = p.distance;
      }
      for (const [i, [x1, y1]] of score.sources.entries()) {
        const [cx, cy] = this.xy(x1, y1), d = Math.hypot(x - cx, y - cy);
        if (d > distance + 4) continue;
        target = { id: 'b' + i, end: null };
        distance = d - 4;
      }
      return target;
    }
    set(plan) {
      this.plan = plan;
      this.draft = null;
      this.flashes.length = 0;
      this.cache();
    }
    cache() {
      const c = this.back;
      const { width: w, height: h, plan: { score, paths, events } } = this;
      c.clearRect(0, 0, w, h);
      const spacing = w < 550 ? 23 : 31;
      for (let x = w / 2 % spacing; x < w; x += spacing) {
        for (let y = h / 2 % spacing; y < h; y += spacing) {
          dot(c, x, y, 0.78, '#adb6eb26');
        }
      }
      // Recompute this only after an edit; the nebula is anchored to the score.
      for (const [i, [ax, ay, bx, by, degree]] of score.strings.entries()) {
        const [x, y] = this.xy((ax + bx) / 2, (ay + by) / 2);
        halo(c, x, y, (i % 2 ? 190 : 156) * this.size, hue(degree), 0.062);
      }
      for (const [i, path] of paths.entries()) {
        const color = palette[i];
        const [x, y] = this.xy(path.points[0].x, path.points[0].y);
        halo(c, x, y, 82 * this.size, color, 0.11);
        if (!this.traces) continue;
        this.path(c, path, 0, path.duration);
        c.strokeStyle = color + '31'; c.lineWidth = 1; c.stroke();
        c.setLineDash([0.65, 7]); c.lineWidth = 1.65;
        c.strokeStyle = color + '83'; c.stroke(); c.setLineDash([]);
        for (const p of path.hits) {
          const [tx, ty] = this.xy(p.x, p.y);
          halo(c, tx, ty, 40 * this.size, color, 0.12);
        }
      }
      this.cacheTrack(score, events);
    }
    cacheTrack(score, events) {
      const { tw: w, th: h, notes: c } = this;
      c.clearRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) {
        const x = i * w / BEATS;
        if (i % 4 === 0) {
          c.fillStyle = '#ffffff07';
          c.fillRect(x + 2, 0, w / 4 - 4, h);
        }
        c.fillStyle = i % 4 === 0 ? '#595a67' : '#393a45';
        c.fillRect(Math.floor(x), 4, 1, h - 8);
      }
      const top = Math.max(9, ...score.strings.map(s => s[4])) + 1;
      for (const e of events) {
        const degree = score.strings[e.string][4];
        const x = w * e.beat / BEATS, y = h - 5 - (h - 11) * degree / top;
        c.strokeStyle = hue(degree); c.lineWidth = w < 280 ? 2 : 2.8;
        c.globalAlpha = 0.57 + e.strength * 0.43;
        c.beginPath(); c.moveTo(x, y);
        c.lineTo(x + Math.max(0.5, w * 0.012 * e.strength), y); c.stroke();
      }
      c.globalAlpha = 1;
    }
    path(c, path, start, end) {
      const first = S.sample(path, start), last = S.sample(path, end);
      c.beginPath(); c.moveTo(...this.xy(first.x, first.y));
      for (let n = Math.ceil(start * S.HZ); n < end * S.HZ; n += 3) {
        const p = path.points[n];
        c.lineTo(...this.xy(p.x, p.y));
      }
      c.lineTo(...this.xy(last.x, last.y));
    }
    flash(index) {
      const [x1, y1, x2, y2] = this.plan.score.strings[index];
      this.flashes.push({ string: index, x: (x1 + x2) / 2, y: (y1 + y2) / 2,
        strength: 0.84, started: performance.now() });
      if (this.flashes.length > 8) this.flashes.shift();
    }
    // Let a player aim for a second or third string before committing. A draft
    // is compiled once per pointer position and never touches the audio clock.
    prediction(ghost) {
      if (this.draft !== ghost) {
        this.draft = ghost;
        const test = S.compile(ghost.score);
        this.changed = test.paths.map((path, i) => {
          const past = this.plan.paths[i];
          if (!past || !M.line(ghost.id) && ghost.id === 'b' + i) return { path, i };
          const differs = path.hits.length !== past.hits.length || path.hits.some((p, n) => {
            const q = past.hits[n];
            return q.string !== p.string || q.age !== p.age || q.x !== p.x || q.y !== p.y;
          });
          return differs ? { path, i } : null;
        }).filter(Boolean);
      }
      const c = this.c;
      c.save();
      for (const { path, i } of this.changed) {
        this.path(c, path, 0, path.duration);
        c.strokeStyle = palette[i] + '58';
        c.lineWidth = 5 * this.size; c.stroke();
        c.setLineDash([4, 5]); c.strokeStyle = '#fff9eb';
        c.lineWidth = 1.3; c.stroke(); c.setLineDash([]);
        for (const hit of path.hits) {
          const [x, y] = this.xy(hit.x, hit.y);
          ring(c, x, y, 7 * this.size, '#fff9eb', 1.5);
          dot(c, x, y, 3 * this.size, palette[i]);
        }
      }
      c.restore();
    }
    paint(beat, selected, ghost, time) {
      const { c, width, height, size, plan: { score, paths, events } } = this;
      c.clearRect(0, 0, width, height);
      c.drawImage(this.underlay, 0, 0, width, height);
      const hits = [];
      for (const e of events) {
        const age = mod(beat - e.beat, BEATS);
        if (age <= 0.8) hits.push({ ...e, elapsed: age });
      }
      this.flashes = this.flashes.filter(f => time - f.started < 640);
      for (const f of this.flashes) hits.push({ ...f, elapsed: (time - f.started) / 800 });
      const drops = S.dropsAt(paths, beat);
      c.globalCompositeOperation = 'lighter';
      for (const { path, age, source } of drops) {
        const color = palette[source];
        const scale = this.compact ? 0.44 : 1;
        // Several translucent strokes form the graduated tail, even where the
        // direction changes sharply at a collision.
        for (let j = 0; j < 12; j++) {
          const start = Math.max(0, age - scale * (1.1 - j * 0.086));
          this.path(c, path, start, age);
          c.lineWidth = (1.2 + 2.5 * j / 11) * size;
          c.strokeStyle = color; c.globalAlpha = 0.037 + 0.08 * j / 11; c.stroke();
        }
        c.globalAlpha = 1;
      }
      c.globalCompositeOperation = 'source-over';
      for (const [i, segment] of score.strings.entries()) {
        const id = 's' + i;
        const hit = hits.filter(h => h.string === i).sort((a, b) => a.elapsed - b.elapsed)[0];
        this.string(segment, id === selected, id === this.hover, hit);
      }
      for (const hit of hits) {
        const [x, y] = this.xy(hit.x, hit.y);
        const color = hue(score.strings[hit.string][4]);
        const f = clamp(hit.elapsed / 0.8, 0, 1);
        const energy = hit.strength * (1 - f);
        c.globalCompositeOperation = 'lighter';
        halo(c, x, y, (50 + 44 * energy) * size, color, energy * 0.5);
        halo(c, x, y, 23 * size, color, energy * 0.9);
        if (!this.compact) {
          c.globalAlpha = energy * 0.73;
          ring(c, x, y, (7 + 68 * Math.sqrt(f)) * size, color, 1.2 * size);
          c.globalAlpha = energy * 0.38;
          ring(c, x, y, (5 + 96 * Math.sqrt(f)) * size, color);
          c.globalAlpha = energy * 0.9;
          for (let n = 0; n < 13; n++) {
            const a = (n + hit.string * 0.33) * 2.39996;
            const r = (16 + (n % 5) * 18) * Math.sqrt(f) * size;
            dot(c, x + r * Math.cos(a), y + r * Math.sin(a) + f * f * 30, size * (1 + n % 3 * 0.35), color);
          }
          c.globalAlpha = 1;
        }
        c.globalCompositeOperation = 'source-over';
      }
      for (const [i, source] of score.sources.entries()) {
        const [x, y] = this.xy(source[0], source[1]);
        const id = 'b' + i;
        this.emitter(x, y, palette[i], id === selected, id === this.hover);
      }
      for (const ball of drops) {
        const [x, y] = this.xy(ball.x, ball.y);
        const color = palette[ball.source];
        const r = 7.7 * size;
        c.globalAlpha = clamp((ball.path.duration - ball.age) / 0.18, 0, 1);
        c.globalCompositeOperation = 'lighter';
        halo(c, x, y, 56 * size, color, 0.56);
        halo(c, x, y, 20 * size, color, 0.9);
        c.globalCompositeOperation = 'source-over';
        const glass = c.createRadialGradient(x - r * 0.3, y - r * 0.34, r * 0.16, x, y, r);
        glass.addColorStop(0, '#ffffff'); glass.addColorStop(0.55, color);
        glass.addColorStop(0.88, color + 'ad'); glass.addColorStop(1, '#fff7e3');
        dot(c, x, y, r, glass);
        dot(c, x - r * 0.28, y - r * 0.28, r * 0.28, '#ffffffec');
        c.globalAlpha = 1;
      }
      if (ghost) {
        if (this.traces) this.prediction(ghost);
        const o = M.item(ghost.score, ghost.id);
        if (M.line(ghost.id)) this.string(o, true, true, null);
        else this.emitter(...this.xy(o[0], o[1]), palette[Number(ghost.id.slice(1))], true, true);
      } else this.draft = null;
      if (!score.strings.length && !ghost) {
        c.font = 'italic ' + clamp(width / 16, 24, 40) + 'px Georgia, serif';
        c.textAlign = 'center'; c.fillStyle = '#ede9e4';
        c.fillText('Draw your first string.', width / 2, height / 2);
      }
      this.paintTrack(beat);
    }
    paintTrack(beat) {
      const { t: c, tw: w, th: h } = this;
      c.clearRect(0, 0, w, h);
      c.drawImage(this.roll, 0, 0, w, h);
      const x = Math.min(w - 1, Math.max(1, w * beat / BEATS));
      c.fillStyle = '#ffa77e15'; c.fillRect(0, 0, x, h);
      c.fillStyle = '#ffb083'; c.fillRect(x - 1, 0, 2, h);
      c.beginPath(); c.moveTo(x - 5, 0); c.lineTo(x + 5, 0); c.lineTo(x, 6); c.fill();
    }
    emitter(x, y, color, selected, hover) {
      const c = this.c, r = 13 * this.size;
      if (selected || hover) ring(c, x, y, r + 5, selected ? '#fff' : color);
      dot(c, x, y, r, '#12131e');
      ring(c, x, y, r, color, 1.6);
      dot(c, x, y, 4.8 * this.size, color);
      c.beginPath(); c.moveTo(x - 3, y + r + 5); c.lineTo(x + 3, y + r + 5);
      c.lineTo(x, y + r + 9); c.fillStyle = color; c.fill();
    }
    string(segment, selected, hover, hit) {
      const { c, size } = this;
      const [ax, ay, bx, by, degree] = segment, color = hue(degree);
      let [x1, y1] = this.xy(ax, ay), [x2, y2] = this.xy(bx, by);
      if (x1 > x2) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; }
      const length = Math.hypot(x2 - x1, y2 - y1);
      const energy = hit ? hit.strength * Math.max(0, 1 - hit.elapsed / 0.8) : 0;
      const wobble = hit && !this.compact ? Math.sin(hit.elapsed * 44) * 11 * energy : 0;
      c.save();
      c.translate(x1, y1); c.rotate(Math.atan2(y2 - y1, x2 - x1));
      if (selected || hover) {
        c.lineWidth = selected ? 14 : 11;
        c.strokeStyle = color + (selected ? '35' : '1e');
        c.beginPath(); c.moveTo(0, 0); c.lineTo(length, 0); c.stroke();
      }
      c.beginPath(); c.moveTo(0, 0);
      c.quadraticCurveTo(length / 2, wobble * size, length, 0);
      c.lineWidth = (4.8 + energy * 5) * size; c.strokeStyle = color + '28'; c.stroke();
      c.lineWidth = (1.7 + energy) * size; c.strokeStyle = color; c.stroke();
      if (selected || energy > 0.45) { c.strokeStyle = '#ffffffce'; c.lineWidth = 0.8; c.stroke(); }
      for (const x of [0, length]) {
        const r = 6.5 * size;
        halo(c, x, 0, 18 * size, color, 0.19);
        dot(c, x, 0, r, '#12131c');
        ring(c, x, 0, r, selected ? '#fff' : color, selected ? 2.1 : 1.3);
        dot(c, x, 0, r * 0.45, color);
        if (selected) ring(c, x, 0, r + 5, '#fff9', 1);
      }
      c.restore();
      const note = S.label(S.midi(this.plan.score.scale, degree));
      const sizePx = clamp(13 * size, 11, 16);
      c.font = '550 ' + sizePx + 'px ui-monospace, Consolas, monospace';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const nx = clamp((x1 + x2) / 2 - (y2 - y1) * 18 / length, 14, this.width - 14);
      const ny = clamp((y1 + y2) / 2 + (x2 - x1) * 18 / length, 8, this.height - 8);
      c.lineWidth = 4; c.strokeStyle = '#0f1018b0'; c.strokeText(note, nx, ny);
      c.fillStyle = selected ? '#fff' : color; c.fillText(note, nx, ny);
    }
  }

  function miniature(canvas, score) {
    const c = fit(canvas, 70, 43);
    c.lineWidth = 1.6;
    for (const [x, y, x2, y2, degree] of score.strings) {
      c.strokeStyle = hue(degree);
      c.beginPath(); c.moveTo(x * 70 / W, y * 43 / H);
      c.lineTo(x2 * 70 / W, y2 * 43 / H); c.stroke();
    }
    score.sources.forEach(([x, y], i) => dot(c, x * 70 / W, y * 43 / H, 1.75, palette[i]));
  }
  root.ChimeStage = { Stage, miniature };
})(globalThis, ChimeScore, ChimeStudio);
