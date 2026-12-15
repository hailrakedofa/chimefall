'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pack } = require('../tools/pack.js');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

test('a portable document has the exact scripts in order, after the UI, and no linked resources', () => {
  const doc = pack();
  assert.equal(pack(), doc);
  assert.equal(doc.match(/<script>/g).length, 5);
  let position = doc.indexOf('</footer>');
  for (const path of ['score.js', 'audio.js', 'studio.js', 'stage.js', 'app.js']) {
    const start = doc.indexOf(readFileSync(join(__dirname, '..', path), 'utf8'));
    assert.ok(start > position, path);
    position = start;
  }
  assert.ok(position < doc.indexOf('</body>'));
  assert.equal(doc.match(/data:image\/svg\+xml;base64,/g).length, 2);
  assert.doesNotMatch(doc, /(?:src|href)="(?!#|data:)/);
  assert.ok(doc.includes(readFileSync(join(__dirname, '..', 'style.css'), 'utf8')));
});
