const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parsePairs, shuffle, fmt, countOptions, makeQuestion } = require('../logic.js');

function loadVocabulary() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'vocabulary-access-3.js'), 'utf8');
  return vm.runInNewContext(`${src}\nvocabulary;`);
}

test('Vokabelliste lädt und besteht aus vollständigen Paaren', () => {
  const list = loadVocabulary();
  assert.ok(Array.isArray(list));
  assert.equal(list.length % 2, 0, 'ungerade Anzahl Einträge – fehlt eine Übersetzung?');
  const pairs = parsePairs(list);
  assert.equal(pairs.length, list.length / 2, 'leere Einträge in der Liste');
  assert.ok(pairs.length >= 4, 'mindestens 4 Vokabeln nötig');
});

test('parsePairs trimmt und ignoriert leere/unvollständige Paare', () => {
  assert.deepEqual(parsePairs([' a ', ' b', '', 'x', 'c']), [{ en: 'a', de: 'b' }]);
  assert.deepEqual(parsePairs(null), []);
});

test('countOptions', () => {
  assert.deepEqual(countOptions(68).map(o => o.label), ['10', '20', '50', 'ALLE (68)']);
  assert.deepEqual(countOptions(49).map(o => o.label), ['10', '20', 'ALLE (49)']);
  assert.deepEqual(countOptions(120).map(o => o.n), [10, 20, 50, 120]);
  assert.deepEqual(countOptions(50).map(o => o.n), [10, 20, 50]);
  assert.deepEqual(countOptions(15).map(o => o.n), [10, 15]);
  assert.deepEqual(countOptions(8).map(o => o.n), [8]);
});

test('fmt formatiert mm:ss.s', () => {
  assert.equal(fmt(0), '00:00.0');
  assert.equal(fmt(65432), '01:05.4');
});

test('shuffle behält alle Elemente', () => {
  const a = [1, 2, 3, 4, 5, 6];
  assert.deepEqual([...shuffle([...a])].sort(), a);
});

test('makeQuestion: 4 verschiedene Antworten, genau eine richtig, beide Richtungen', () => {
  const pairs = parsePairs(loadVocabulary());
  for (const dir of ['de-en', 'en-de']) {
    for (const q of pairs) {
      const r = makeQuestion(pairs, q, dir);
      assert.equal(r.answers.length, 4);
      assert.equal(new Set(r.answers).size, 4);
      assert.equal(r.prompt, dir === 'de-en' ? q.de : q.en);
      assert.equal(r.answers[r.correct], dir === 'de-en' ? q.en : q.de);
    }
  }
});
