/* Chimefall | Browser controls. All imports are adjacent classic scripts so
   index.html also works when opened directly from a local folder. */
(() => {
  'use strict';
  const S = ChimeScore, A = ChimeAudio, M = ChimeStudio;
  const $ = id => document.getElementById(id);
  const board = $('board'), panel = $('inspector'), modal = $('modal');
  const storageKey = 'chimefall.scene.v1';
  const fragment = '#score=';
  const mobile = matchMedia('(max-width: 825px), (max-height: 580px)');
  const tips = {
    draw: 'Drag to draw a string. Tap a string to tune it.',
    drop: 'Tap above a string to add a repeating drop.',
    move: 'Drag a string, an endpoint, or a drop to move it.',
    erase: 'Tap a string or a drop to erase it.'
  };
  let tool = 'draw', gesture = null, ghost = null;
  let toastTimeout, animation, masterVolume = 0.78;
  const unavailable = 'Local saving is unavailable. Use Share to keep a copy.';
  let firstMessage = '', saveWarning = '', lastSaved = null;
  let history = new M.History(S.preset(0));
  try {
    lastSaved = localStorage.getItem(storageKey);
    if (lastSaved) history = M.History.restore(lastSaved);
  } catch { firstMessage = saveWarning = unavailable; }
  if (location.hash.startsWith(fragment)) {
    // Don't overwrite local work just by following a link. The first edit
    // will save both the new scene and the one it replaced.
    try { history.replace(S.decode(location.hash.slice(fragment.length))); }
    catch (error) { firstMessage = error.message; }
  }
  const player = new M.Player(S.compile(history.score));
  const stage = new ChimeStage.Stage(board, $('track'));
  stage.set(player.compiled);

  function toast(text) {
    clearTimeout(toastTimeout);
    $('toast').textContent = text;
    $('toast').classList.add('on');
    toastTimeout = setTimeout(() => $('toast').classList.remove('on'), 2550);
  }
  function range(el, value, description) {
    el.value = value;
    const f = (value - Number(el.min)) / (el.max - el.min) * 100;
    el.style.setProperty('--percent', f + '%');
    if (description) el.setAttribute('aria-valuetext', description);
  }
  function icon(id, name, label) {
    const b = $(id);
    b.querySelector('use').setAttribute('href', '#i-' + name);
    b.setAttribute('aria-label', label);
    const span = b.querySelector('span');
    if (span) span.textContent = label;
  }
  function controlLabels() {
    const s = history.score, id = history.selected, obj = M.item(s, id);
    const isString = M.line(id);
    $('emptyHelp').hidden = !!obj;
    $('selectedTools').hidden = !obj;
    $('object').value = id;
    $('hint').textContent = id
      ? (mobile.matches ? 'Open Tune to edit. Drag to move.'
          : isString ? 'Arrows move. Shift + arrows adjust a string end.' : 'Arrows move. Change the interval or offset to shift the rhythm.')
      : tips[tool];
    $('positionText').textContent = obj ? (isString
      ? 'String from ' + obj[0] + ', ' + obj[1] + ' to ' + obj[2] + ', ' + obj[3]
      : 'Drop at ' + obj[0] + ', ' + obj[1]) : '';
    if (!obj) return;
    $('parameter').textContent = isString ? 'Pitch' : 'Every';
    $('parameterText').textContent = isString ? S.label(S.midi(s.scale, obj[4])) : obj[2] + ' beats';
    $('less').disabled = isString ? obj[4] === 0 : obj[2] === 2;
    $('more').disabled = isString ? obj[4] === 15 : obj[2] === 16;
    $('less').setAttribute('aria-label', isString ? 'Decrease pitch' : 'Shorten interval');
    $('more').setAttribute('aria-label', isString ? 'Increase pitch' : 'Lengthen interval');
    $('offsetRow').hidden = !!isString;
    if (!isString) {
      $('offset').max = 4 * obj[2] - 1;
      const desc = obj[3] / 4 + (obj[3] === 4 ? ' beat' : ' beats');
      $('offsetText').textContent = desc;
      range($('offset'), obj[3], desc);
    }
  }
  function controls() {
    const s = history.score;
    $('sceneName').textContent = s.name;
    $('scene').setAttribute('aria-label', 'Choose a scene: ' + s.name);
    document.title = s.name + ' • Chimefall';
    $('undo').disabled = !history.past.length;
    $('redo').disabled = !history.future.length;
    $('clear').disabled = !s.sources.length && !s.strings.length;
    $('insertString').disabled = s.strings.length >= S.MAX_STRINGS;
    $('insertSource').disabled = s.sources.length >= S.MAX_SOURCES;
    $('scale').value = s.scale;
    $('voices').querySelectorAll('button').forEach(b =>
      b.setAttribute('aria-pressed', Number(b.dataset.voice) === s.voice));
    for (const [id, n, suffix] of [['tempo', s.bpm, ' BPM'], ['gravity', s.gravity, '%']]) {
      $(id + 'Text').textContent = n + suffix;
      range($(id), n, n + suffix);
    }
    const choices = [new Option('Choose an object', '')];
    s.strings.forEach((o, i) => choices.push(new Option('String ' + (i + 1) + ' · '
      + S.label(S.midi(s.scale, o[4])), 's' + i)));
    s.sources.forEach((o, i) => choices.push(new Option('Drop ' + (i + 1) + ' · ' + o[2] + ' beats', 'b' + i)));
    $('object').replaceChildren(...choices);
    const count = player.compiled.events.length;
    board.setAttribute('aria-label', s.name + ': ' + s.strings.length + ' strings, '
      + s.sources.length + ' drops and ' + count + ' impacts in four bars.');
    controlLabels();
    icon('play', player.playing ? 'pause' : 'play', player.playing ? 'Pause' : 'Play');
  }
  function frame() {
    animation = 0;
    const beat = player.beat;
    stage.paint(beat, history.selected, ghost, performance.now());
    const current = (Math.floor(beat / 4) + 1) + '.' + (Math.floor(beat % 4) + 1);
    const [bar, pulse] = current.split('.');
    if ($('bar').textContent !== current) $('bar').textContent = current;
    const description = 'Bar ' + bar + ', beat ' + pulse;
    if ($('seek').getAttribute('aria-valuetext') !== description) $('seek').setAttribute('aria-valuetext', description);
    $('seek').value = Math.floor(beat * 100 + 1e-7);
    if (player.playing || stage.flashes.length) paint();
  }
  function paint() { if (!animation) animation = requestAnimationFrame(frame); }
  function audio(fn) {
    try { fn(); }
    catch (error) {
      player.pause();
      icon('play', 'play', 'Play');
      toast(error.message || 'Audio is unavailable. Try exporting the loop instead.');
    }
  }
  function save() {
    // An older tab must not replace a newer scene or resurrect cleared drafts.
    try {
      if (localStorage.getItem(storageKey) !== lastSaved) {
        saveWarning = 'Another tab changed your autosave. Save a .chime file before reloading.';
      } else {
        const next = history.serialize();
        localStorage.setItem(storageKey, next);
        lastSaved = next;
        saveWarning = '';
      }
    } catch { saveWarning = unavailable; }
    if (saveWarning) { toast(saveWarning); return; }
    // A shared link is a snapshot, not a permanent override on refresh.
    if (location.hash.startsWith(fragment)) {
      try { window.history.replaceState(null, '', location.href.split('#')[0]); } catch { /* file: */ }
    }
  }
  function refresh() {
    gesture = ghost = null;
    stage.hover = '';
    const plan = S.compile(history.score);
    if (!plan.events.length) player.pause();
    stage.set(plan);
    audio(() => player.load(plan));
    save();
    controls();
    paint();
  }
  function commit(result) {
    if (!result) return false;
    const changed = history.record(result.score, result.id);
    if (changed) refresh();
    else { controlLabels(); paint(); }
    return changed;
  }
  function edit(fields) {
    commit({ score: { ...history.score, ...fields }, id: history.selected });
  }
  function pluck(id) {
    if (!M.line(id)) return;
    const index = Number(id.slice(1));
    const degree = history.score.strings[index][4];
    stage.flash(index);
    audio(() => player.pluck(S.midi(history.score.scale, degree)));
    paint();
  }
  function select(id, sound = false) {
    history.selected = id;
    controlLabels();
    if (sound) pluck(id);
    paint();
  }
  function setTool(mode) {
    tool = mode;
    gesture = ghost = null;
    $('tools').querySelectorAll('button').forEach(b =>
      b.setAttribute('aria-pressed', b.dataset.tool === mode));
    select('');
    board.style.cursor = mode === 'erase' ? 'not-allowed' : mode === 'move' ? 'default' : 'crosshair';
    setPanel(false);
  }
  function travel(forward) {
    if (history.travel(forward)) refresh();
  }
  function changeScene(next, origin = next) {
    history.replace(next, origin);
    setTool('draw');
    player.seek(0);
    refresh();
  }
  function choose(n) { changeScene(S.preset(n)); }
  function cycle(direction) {
    let current = direction < 0 ? S.presetCount : -1;
    for (let i = 0; i < S.presetCount; i++) {
      if (history.origin.name === S.preset(i).name) current = i;
    }
    choose(current + direction);
  }
  function setPanel(open) {
    panel.classList.toggle('open', !!open && mobile.matches);
    $('tune').setAttribute('aria-expanded', panel.classList.contains('open'));
    if (panel.classList.contains('open')) {
      panel.scrollTop = history.selected ? panel.scrollHeight : 0;
      $('closeTune').focus({ preventScroll: true });
    }
  }

  // Keep an entire drag provisional. Only pointerup changes the score.
  board.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    if (panel.classList.contains('open')) { setPanel(false); return; }
    const start = stage.local(event);
    const hit = stage.target(history.score, start, event.pointerType !== 'mouse');
    board.setPointerCapture(event.pointerId);
    board.focus({ preventScroll: true });
    gesture = { start, hit, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    if (hit && tool !== 'erase') select(hit.id);
  });
  function drag(event) {
    const target = stage.local(event);
    if (!gesture || gesture.pointer !== event.pointerId) {
      if (event.pointerType !== 'mouse') return;
      const hit = stage.target(history.score, target);
      const id = hit ? hit.id : '';
      if (stage.hover !== id) { stage.hover = id; paint(); }
      board.style.cursor = hit ? (tool === 'erase' ? 'not-allowed' : 'grab')
        : (tool === 'move' || tool === 'erase' ? 'default' : 'crosshair');
      return;
    }
    if (Math.hypot(gesture.x - event.clientX, gesture.y - event.clientY) > 4) gesture.moved = true;
    if (!gesture.moved || tool === 'erase') return;
    const { start, hit } = gesture;
    if (hit) {
      ghost = M.move(history.score, hit.id, target.x - start.x, target.y - start.y, hit.end);
    } else if (tool === 'draw' && history.score.strings.length < S.MAX_STRINGS) {
      ghost = M.draw(history.score, start, target);
    } else if (tool === 'drop' && history.score.sources.length < S.MAX_SOURCES) {
      ghost = M.addDrop(history.score, target, player.beat);
    }
    paint();
  }
  board.addEventListener('pointermove', drag);
  board.addEventListener('pointerleave', () => { stage.hover = ''; paint(); });
  board.addEventListener('pointerup', event => {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    drag(event);
    const { hit, moved, start } = gesture;
    const result = ghost;
    gesture = ghost = null;
    try {
      if (tool === 'erase') {
        if (hit && !moved) commit(M.remove(history.score, hit.id));
      } else if (hit) {
        if (moved) commit(result);
        else select(hit.id, true);
      } else if (tool === 'draw' && moved) {
        const line = result || M.draw(history.score, start, stage.local(event));
        if (!line) toast('Draw a longer string.');
        else if (commit(line)) pluck(line.id);
      } else if (tool === 'drop') {
        commit(result || M.addDrop(history.score, stage.local(event), player.beat));
      } else {
        select('');
        if (tool === 'draw') toast('Drag between two points to draw a string.');
      }
    } catch (error) { toast(error.message); }
    paint();
  });
  function cancelGesture() { gesture = ghost = null; paint(); }
  board.addEventListener('pointercancel', cancelGesture);
  board.addEventListener('lostpointercapture', cancelGesture);

  function togglePlay() {
    if (!player.playing && !player.compiled.events.length) {
      toast(!history.score.strings.length ? 'Draw a string first.'
        : !history.score.sources.length ? 'Use Drop to add a source above a string.'
          : 'No impacts yet. Move a drop over a string.');
      return;
    }
    audio(() => player.playing ? player.pause() : player.play());
    icon('play', player.playing ? 'pause' : 'play', player.playing ? 'Pause' : 'Play');
    paint();
  }
  function setVolume(value) {
    if (value > 0) masterVolume = value;
    player.setVolume(value);
    range($('volume'), Math.round(value * 100), Math.round(value * 100) + '%');
    icon('mute', value ? 'sound' : 'mute', value ? 'Mute' : 'Unmute');
    $('mute').title = (value ? 'Mute' : 'Unmute') + ' (M)';
  }
  function returnToStart() {
    audio(() => player.seek(0));
    $('seek').value = 0;
    paint();
  }
  function step(by) {
    const result = M.tune(history.score, history.selected, by);
    if (commit(result)) pluck(history.selected);
  }
  $('tools').querySelectorAll('button').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  $('undo').onclick = () => travel(false);
  $('redo').onclick = () => travel(true);
  $('clear').onclick = () => {
    history.replace({ ...history.score, strings: [], sources: [] }, history.origin);
    player.pause();
    returnToStart();
    setTool('draw');
    refresh();
    toast(saveWarning || 'Scene cleared. Undo brings it back.');
  };
  $('prev').onclick = () => cycle(-1);
  $('next').onclick = () => cycle(1);
  $('reset').onclick = () => changeScene(history.origin);
  $('tune').onclick = () => setPanel(!panel.classList.contains('open'));
  $('closeTune').onclick = () => { setPanel(false); $('tune').focus(); };
  $('traces').onclick = () => {
    stage.traces = !stage.traces;
    stage.cache(); paint();
    $('traces').setAttribute('aria-pressed', stage.traces);
  };
  $('voices').querySelectorAll('button').forEach(b => b.onclick = () => {
    edit({ voice: Number(b.dataset.voice) });
    if (!player.playing) audio(() => player.pluck(S.midi(history.score.scale, 7)));
  });
  S.SCALES.forEach((scale, i) => $('scale').add(new Option(scale.name, i)));
  $('scale').onchange = () => edit({ scale: Number($('scale').value) });
  for (const [id, field, suffix] of [['tempo', 'bpm', ' BPM'], ['gravity', 'gravity', '%'], ['offset', null, '']]) {
    const el = $(id);
    el.oninput = () => {
      const n = Number(el.value);
      const text = field ? n + suffix : n / 4 + (n === 4 ? ' beat' : ' beats');
      range(el, n, text);
      $(id + 'Text').textContent = text;
    };
    el.onchange = () => {
      if (field) edit({ [field]: Number(el.value) });
      else {
        const copy = S.clone(history.score);
        const source = M.item(copy, history.selected);
        if (source && !M.line(history.selected)) {
          source[3] = Number(el.value);
          edit({ sources: copy.sources });
        }
      }
    };
  }
  $('object').onchange = () => select($('object').value, true);
  $('insertString').onclick = () => {
    const y = 188 + history.score.strings.length % 7 * 43;
    const result = M.draw(history.score, { x: 400, y }, { x: 618, y: y + 42 });
    if (commit(result)) pluck(result.id);
  };
  $('insertSource').onclick = () => {
    const x = 253 + history.score.sources.length * 57;
    commit(M.addDrop(history.score, { x, y: 82 }, player.beat));
  };
  $('less').onclick = () => step(-1);
  $('more').onclick = () => step(1);
  $('remove').onclick = () => {
    commit(M.remove(history.score, history.selected));
    $('object').focus();
  };
  $('focusObject').onclick = () => {
    setPanel(false); board.focus({ preventScroll: true });
    toast(M.line(history.selected) ? 'Arrow keys move. Shift adjusts the second endpoint.' : 'Use the arrow keys to move this drop.');
  };
  $('play').onclick = togglePlay;
  $('restart').onclick = returnToStart;
  $('volume').oninput = () => setVolume(Number($('volume').value) / 100);
  $('mute').onclick = () => setVolume(player.volume ? 0 : masterVolume);
  $('seek').oninput = () => { audio(() => player.seek(Number($('seek').value) / 100)); paint(); };

  document.addEventListener('keydown', e => {
    if (modal.open || e.altKey || e.isComposing) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && panel.classList.contains('open')) {
      setPanel(false); $('tune').focus(); return;
    }
    if (e.target.matches('input,select,textarea')) return;
    if (e.metaKey || e.ctrlKey) {
      if (k === 'z' || k === 'y') { e.preventDefault(); travel(e.shiftKey || k === 'y'); }
      return;
    }
    if (k === 'escape') {
      cancelGesture(); select('');
      return;
    }
    if (e.repeat && !k.startsWith('arrow')) return;
    if (k === ' ' && !e.target.matches('button:focus-visible')) { e.preventDefault(); togglePlay(); }
    else if (k === '?') $('guide').click();
    else if (k === 't') $('traces').click();
    else if (k === 'm') $('mute').click();
    else if (k === 'r') returnToStart();
    else if (['d', 'b', 'v', 'e'].includes(k)) setTool({ d: 'draw', b: 'drop', v: 'move', e: 'erase' }[k]);
    else if (history.selected && (k === 'delete' || k === 'backspace')) {
      e.preventDefault(); commit(M.remove(history.score, history.selected));
    } else if (history.selected && e.target === board && k.startsWith('arrow')) {
      const v = { arrowleft: [-1, 0], arrowup: [0, -1], arrowright: [1, 0], arrowdown: [0, 1] }[k];
      if (v) {
        e.preventDefault();
        commit(M.move(history.score, history.selected, v[0] * 10, v[1] * 10, e.shiftKey ? 1 : null));
      }
    }
  });

  function dialog(title, body) {
    $('modalTitle').textContent = title;
    // Only static templates go here. Imported values are assigned as text below.
    $('modalBody').innerHTML = body;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    $('close').focus({ preventScroll: true });
  }
  $('close').onclick = () => modal.close();
  modal.addEventListener('click', e => {
    const r = modal.getBoundingClientRect();
    if (e.target === modal && (e.clientX < r.left || e.clientX > r.right
      || e.clientY < r.top || e.clientY > r.bottom)) modal.close();
  });
  function chooseScene(recent = false) {
    const count = history.drafts.length;
    dialog('Choose a scene', (count ? `
      <div class="group scene-switch" role="group" aria-label="Scene collection">
        <button id="starters">Starter scenes</button>
        <button id="drafts">Recent drafts (${count})</button>
      </div>` : '') + `
      <div id="sceneList"></div>
      <p id="sceneHint" class="small"></p>
      <button id="clearDrafts" hidden>Clear recent drafts</button>`);
    function show(drafts) {
      if (count) {
        $('starters').setAttribute('aria-pressed', !drafts);
        $('drafts').setAttribute('aria-pressed', drafts);
      }
      $('clearDrafts').hidden = !drafts;
      $('sceneHint').textContent = saveWarning ? 'Drafts stay in this tab only. ' + saveWarning
        : drafts ? 'Up to ' + M.MAX_DRAFTS + ' drafts, newest first. Only in this browser.'
          : 'When you switch scenes, your edits move to Recent drafts.';
      const list = $('sceneList');
      list.replaceChildren();
      for (let i = 0; i < (drafts ? count : S.presetCount); i++) {
        const { score, origin } = drafts ? history.drafts[i] : { score: S.preset(i) };
        const b = document.createElement('button');
        b.className = 'option';
        b.innerHTML = '<canvas class="mini" aria-hidden="true"></canvas><span><strong></strong><small></small></span>'
          + '<svg><use href="#i-right"/></svg>';
        ChimeStage.miniature(b.querySelector('canvas'), score);
        b.querySelector('strong').textContent = score.name;
        const details = S.VOICES[score.voice] + ' · ' + S.SCALES[score.scale].name + ' · ' + score.bpm + ' BPM';
        b.querySelector('small').textContent = details;
        if (drafts) b.setAttribute('aria-label', score.name + ' ' + details + ', draft ' + (i + 1) + ' of ' + count);
        b.onclick = () => { modal.close(); changeScene(score, origin); };
        list.append(b);
      }
    }
    if (count) {
      $('starters').onclick = () => show(false);
      $('drafts').onclick = () => show(true);
      $('clearDrafts').onclick = () => {
        dialog('Clear recent drafts?', `
          <p>This removes all recent drafts from this browser. Your current scene and saved files stay intact.</p>
          <div class="group"><button id="cancelClear">Cancel</button><button id="confirmClear">Clear drafts</button></div>`);
        $('cancelClear').onclick = () => chooseScene(true);
        $('confirmClear').onclick = () => {
          history.drafts = [];
          save();
          modal.close();
          toast(saveWarning ? 'Cleared in this tab only. ' + saveWarning : 'Recent drafts cleared.');
        };
      };
    }
    show(recent);
  }
  $('scene').onclick = () => chooseScene();
  $('guide').onclick = () => dialog('Play with gravity', `
    <div class="tips">
      <p><strong>01 · Play</strong> starts a four-bar loop. Each marble makes a note when it hits a string. Drag across the strip at the bottom to pick up at any moment.</p>
      <p><strong>02 · Draw</strong> a line on the board. Higher strings start with higher notes. Drag the ends to change the angle and send a marble somewhere new.</p>
      <p><strong>03 · Drop</strong> adds a repeating source. The release starts at the nearest sixteenth note. Tap a source to change its repeat interval and offset.</p>
      <p><strong>04 · Tune</strong> a string by selecting it and adjusting Pitch. On a small screen, tap Tune to open the controls. Use Export for WAV or MIDI, Share for editable music.</p>
    </div><hr>
    <p><strong>Keyboard</strong></p>
    <div class="tips">
      <p>Space: play / pause · R: rewind · M: mute · T: paths<br>
      D: draw · B: drop · V: move · E: erase · Delete: remove<br>
      Ctrl / Cmd + Z: undo · Add Shift to redo · Esc: cancel</p>
      <p>For keyboard editing, insert a string or drop in Selection. Choose an object, then Position. Use arrows to move it, or Shift + arrows to move a string’s second end.</p>
    </div>
    <p class="small">Click the scene title for Recent drafts after switching, clearing or resetting a custom scene. Save a .chime file to keep a permanent copy.</p>`);

  function download(data, mime, extension) {
    const name = history.score.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
    const a = document.createElement('a');
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    a.download = name + '.' + extension;
    a.href = url;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function saveScore() { download(S.encode(history.score), 'text/plain', 'chime'); }
  function nameForm() {
    dialog('Name your scene', `
      <label for="newName">Scene title</label>
      <input id="newName" class="text-input" maxlength="30" autocomplete="off">
      <p class="small">Use up to 30 English letters, digits, spaces or simple punctuation.</p>
      <p id="nameError" class="error" role="alert"></p>
      <button id="saveName" class="accent">Done</button>`);
    $('newName').value = history.score.name;
    $('newName').focus(); $('newName').select();
    $('saveName').onclick = () => {
      try {
        edit({ name: $('newName').value.trim() });
        showShare();
      } catch { $('nameError').textContent = 'Start with an English letter or number and use simple punctuation.'; }
    };
    $('newName').onkeydown = e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      // The share view restores focus to Close. Don't let the same Enter
      // activate that button and immediately dismiss the new view.
      e.preventDefault();
      $('saveName').click();
    };
  }
  function showShare() {
    const onWeb = /^https?:$/.test(location.protocol);
    dialog('Share a scene', `
      <div class="row"><strong id="shareName"></strong><button id="rename"><svg><use href="#i-edit"/></svg>Rename</button></div>
      <p id="shareTip"></p>
      <label class="eyebrow" id="shareLabel" for="shareCode"></label>
      <input id="shareCode" class="text-input" readonly>
      <button id="copyCode" class="accent"><svg><use href="#i-copy"/></svg><span></span></button>
      <p class="small">The score includes the title and drawing. No audio or account is uploaded.</p>
      <hr>
      <div class="group"><button id="saveScore">Save .chime</button><button id="openScore">Open score</button></div>`);
    $('shareName').textContent = history.score.name;
    $('rename').onclick = nameForm;
    $('shareTip').textContent = onWeb ? 'This link carries the whole score. It opens on any device that can reach this site.'
      : 'Send this code to another Chimefall player. They can paste it in Share → Open score.';
    $('shareLabel').textContent = onWeb ? 'Scene link' : 'Score code';
    $('shareCode').value = (onWeb ? location.href.split(/[?#]/)[0] + fragment : '') + S.encode(history.score);
    const button = $('copyCode');
    button.querySelector('span').textContent = onWeb ? 'Copy link' : 'Copy code';
    button.onclick = async () => {
      const field = $('shareCode');
      field.select();
      try {
        await navigator.clipboard.writeText(field.value);
        button.querySelector('span').textContent = 'Copied';
        button.querySelector('use').setAttribute('href', '#i-check');
      } catch {
        field.focus(); field.select();
        button.querySelector('span').textContent = 'Selected — copy manually';
      }
    };
    $('saveScore').onclick = saveScore;
    $('openScore').onclick = showOpen;
  }
  function showOpen() {
    dialog('Open a score', `
      <label for="pasteCode">Paste a Chimefall code or link</label>
      <textarea id="pasteCode" class="text-input" maxlength="4096" spellcheck="false"></textarea>
      <p id="importError" class="error" role="alert"></p>
      <div class="group"><button id="pickFile">Choose .chime</button><button id="loadCode" class="accent">Open score</button></div>
      <input type="file" id="scoreFile" accept=".chime,text/plain" hidden>
      <p class="small">Undo restores the previous scene.</p>`);
    const message = $('importError');
    function load(value) {
      try {
        const parsed = S.decode(value.trim().split(fragment).at(-1));
        modal.close(); changeScene(parsed);
        toast(saveWarning || 'Score opened.');
      } catch (error) { message.textContent = error.message; }
    }
    $('loadCode').onclick = () => load($('pasteCode').value);
    $('pickFile').onclick = () => $('scoreFile').click();
    $('scoreFile').onchange = async event => {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 4096) { message.textContent = 'This file is too large for a Chimefall score.'; return; }
      try {
        const text = await file.text();
        if (modal.open && message.isConnected) load(text);
      } catch { message.textContent = 'Could not read that file.'; }
    };
  }
  $('share').onclick = showShare;
  $('export').onclick = () => {
    dialog('Export a loop', `
      <p id="duration"></p>
      <button class="option" id="waveFile"><svg><use href="#i-export"/></svg><span><strong>WAV audio</strong><small>Stereo · 32 kHz · 16-bit · Looping tails</small></span></button>
      <button class="option" id="midiFile"><svg><use href="#i-export"/></svg><span><strong>MIDI notes</strong><small>Four bars with tempo, pitch and velocity</small></span></button>
      <button class="option" id="dataFile"><svg><use href="#i-export"/></svg><span><strong>Editable score</strong><small>Save the whole scene as a .chime file</small></span></button>
      <p class="small">WAV preserves the sound, independent of playback volume. MIDI uses the instrument in your own music software.</p>`);
    const count = player.compiled.events.length;
    $('duration').textContent = count ? history.score.name + ' · ' + count + ' notes · '
      + (60 * S.BEATS / history.score.bpm).toFixed(2) + ' seconds' : 'No impacts to export. Add a drop above a string.';
    $('waveFile').disabled = $('midiFile').disabled = !count;
    $('waveFile').onclick = () => download(A.wav(player.render()), 'audio/wav', 'wav');
    $('midiFile').onclick = () => download(A.midi(player.compiled), 'audio/midi', 'mid');
    $('dataFile').onclick = saveScore;
  };

  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith(fragment)) return;
    try { changeScene(S.decode(location.hash.slice(fragment.length))); }
    catch (e) { toast(e.message); }
  });
  mobile.addEventListener('change', () => { setPanel(false); controlLabels(); });
  const observer = new ResizeObserver(() => { stage.resize(); paint(); });
  observer.observe(board);
  observer.observe($('track'));
  setTool('draw');
  setVolume(masterVolume);
  controls();
  paint();
  if (firstMessage) toast(firstMessage);
})();
