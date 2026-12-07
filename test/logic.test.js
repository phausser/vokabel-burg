const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePairs, shuffle, fmt, countOptions, spellingVariants, makeQuestion } = require('../logic.js');

const SAMPLE = [
  'huge', 'riesig, sehr groß',
  'as soon as', 'sobald, sowie',
  'cathedral', 'Kathedrale, Dom',
  'palace', 'Palast, Schloss',
  'enough', 'genug',
  'piece', 'Stück',
];

test('parsePairs trimmt und ignoriert leere/unvollständige Paare', () => {
  assert.deepEqual(parsePairs([' a ', ' b', '', 'x', 'c']), [{ en: 'a', de: 'b' }]);
  assert.deepEqual(parsePairs(null), []);
});

test('countOptions', () => {
  assert.deepEqual(countOptions(68).map(o => o.label), ['34', '68']);
  assert.deepEqual(countOptions(49).map(o => o.label), ['25', '49']);
  assert.deepEqual(countOptions(120).map(o => o.n), [60, 120]);
  assert.deepEqual(countOptions(50).map(o => o.n), [25, 50]);
  assert.deepEqual(countOptions(15).map(o => o.n), [8, 15]);
  assert.deepEqual(countOptions(8).map(o => o.n), [4, 8]);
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
  const pairs = parsePairs(SAMPLE);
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

test('makeQuestion: Schreibweise bietet drei ähnliche Fehler an', () => {
  const pairs = parsePairs(['enough', 'genug', 'piece', 'Stück', 'zoo', 'Zoo', 'coffee', 'Kaffee']);
  for (const q of pairs) {
    const r = makeQuestion(pairs, q, 'en-spelling');
    assert.equal(r.prompt, q.de);
    assert.equal(r.answers.length, 4);
    assert.equal(new Set(r.answers).size, 4);
    assert.equal(r.answers[r.correct], q.en);
    assert.equal(spellingVariants(q.en).length, 3);
  }
  assert.ok(!spellingVariants('note').includes('nnote'));
});

test('spellingVariants: feste Teile bleiben, gültige Varianten sind kein Fehler', () => {
  for (let i = 0; i < 50; i++) {
    for (const v of spellingVariants('(to) make sth. up (made, made)')) {
      assert.ok(v.startsWith('(to) ') && v.includes(' sth. up (made, made)'), v);
    }
    assert.ok(!spellingVariants('(to) organize').includes('(to) organise'));
    assert.ok(!spellingVariants('colour').includes('color'));
  }
  assert.ok(spellingVariants('bite', () => 0).every(v => v !== 'bite'));
});
