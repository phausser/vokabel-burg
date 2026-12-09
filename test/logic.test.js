const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePairs, vocabHash, parseVocabularySource, shuffle, fmt, countOptions, spellingVariants, makeQuestion, monsterCount, requeueWrong } = require('../logic.js');

const SAMPLE = [
  'huge', 'riesig, sehr groß',
  'as soon as', 'sobald, sowie',
  'cathedral', 'Kathedrale, Dom',
  'palace', 'Palast, Schloss',
  'enough', 'genug',
  'piece', 'Stück',
];

test('parsePairs trimmt und ignoriert leere/unvollständige Paare', () => {
  assert.deepEqual(parsePairs([' a ', ' b', '', 'x', 'c']), [{ src: 'a', de: 'b' }]);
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
      assert.equal(r.prompt, dir === 'de-en' ? q.de : q.src);
      assert.equal(r.answers[r.correct], dir === 'de-en' ? q.src : q.de);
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
    assert.equal(r.answers[r.correct], q.src);
    assert.equal(spellingVariants(q.src).length, 3);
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

test('parseVocabularySource liest Strings und ignoriert Kommentare', () => {
  const src = `const vocabulary = [
    /* "zéro", "Null", */
    // "un", "Eins",
    "C'est nul!", "Das ist blöd!", // Kommentar
    'l\\'escalade', "das Klettern",
    "Où est...?", "Wo ist...?",
  ]`;
  assert.deepEqual(parseVocabularySource(src),
    ["C'est nul!", 'Das ist blöd!', "l'escalade", 'das Klettern', 'Où est...?', 'Wo ist...?']);
  assert.deepEqual(parseVocabularySource('nichts'), []);
});

const FR = [
  'une chanson', 'ein Lied', "l'escalade", 'das Klettern', 'le théâtre', 'das Theater',
  "s'il te plaît", 'bitte', "C'est nul!", 'Das ist blöd!', 'adorer qn/qc', 'jdn./etw. sehr gern mögen',
  'là-bas', 'dort', 'un élève', 'ein Schüler', 'ou', 'oder', 'il y a', 'es gibt', 'un sac', 'eine Tasche',
];

test('makeQuestion: französische Richtungen und Schreibweise', () => {
  const pairs = parsePairs(FR);
  for (const q of pairs) {
    for (const dir of ['de-fr', 'fr-de', 'fr-spelling']) {
      const r = makeQuestion(pairs, q, dir);
      assert.equal(r.answers.length, 4, `${dir} ${q.src}`);
      assert.equal(new Set(r.answers).size, 4, `${dir} ${q.src}: ${r.answers}`);
      assert.equal(r.prompt, dir === 'fr-de' ? q.src : q.de);
      assert.equal(r.answers[r.correct], dir === 'fr-de' ? q.de : q.src);
    }
  }
});

test('französische Schreibweise: höchstens ein Artikel-Fehler, feste Teile bleiben', () => {
  const swapped = { un: 'une', une: 'un', le: 'la', la: 'le' };
  for (let i = 0; i < 100; i++) {
    for (const phrase of ['une chanson', 'le théâtre', 'un sac', 'un élève']) {
      const [art, ...rest] = phrase.split(' ');
      const vs = spellingVariants(phrase, Math.random, 'fr');
      assert.equal(vs.length, 3);
      assert.ok(!vs.includes(phrase));
      assert.ok(vs.filter(v => v === `${swapped[art]} ${rest.join(' ')}`).length <= 1);
      assert.ok(vs.filter(v => !v.startsWith(art + ' ')).length <= 1, vs.join(' | '));
    }
    for (const v of spellingVariants('adorer qn/qc', Math.random, 'fr')) assert.ok(v.endsWith(' qn/qc'), v);
  }
});

test('französische Schreibweise: typische Fehler kommen vor', () => {
  const all = phrase => {
    const s = new Set();
    for (let i = 0; i < 300; i++) spellingVariants(phrase, Math.random, 'fr').forEach(v => s.add(v));
    return s;
  };
  const theatre = all('le théâtre');
  assert.ok(theatre.has('la théâtre'));          // Artikel
  assert.ok(theatre.has('le theâtre'));          // Akzent weg
  assert.ok(theatre.has('le téâtre'));           // th → t
  const esc = all("l'escalade");
  assert.ok(esc.has('la escalade') || esc.has('le escalade'));
  assert.ok(all("s'il te plaît").has("s'il te plait"));
  assert.ok(all('chanter').has('chanté'));       // -er → -é
  assert.ok(all('une chanson').has('une chenson'));
  assert.ok(all('là-bas').has('la-bas'));
  assert.ok(all('ou').has('où'));
  assert.ok(all("C'est nul!").has("C'et nul!"));
});

test('monsterCount: erster Fehler 1, jeder weitere 2', () => {
  assert.equal(monsterCount(1), 1);
  assert.equal(monsterCount(2), 2);
  assert.equal(monsterCount(5), 2);
});

test('requeueWrong hängt die aktuelle Vokabel ans Ende, auch mehrfach', () => {
  const order = ['a', 'b', 'c'];
  let idx = 1;
  requeueWrong(order, idx);
  idx += 1;
  assert.deepEqual(order, ['a', 'b', 'c', 'b']);
  assert.equal(order[idx], 'c');
  idx = order.length - 1;
  assert.equal(order[idx], 'b');
  requeueWrong(order, idx);
  idx += 1;
  assert.equal(order[idx], 'b');
  assert.deepEqual(order, ['a', 'b', 'c', 'b', 'b']);
});

test('vocabHash: gleiche Vokabeln gleicher Hash, Änderung anderer Hash', () => {
  const a = [{ src: 'dog', de: 'Hund' }, { src: 'cat', de: 'Katze' }];
  assert.equal(vocabHash(a), vocabHash([...a].reverse()));
  assert.notEqual(vocabHash(a), vocabHash([{ src: 'dog', de: 'Hund' }, { src: 'cat', de: 'Kater' }]));
  assert.notEqual(vocabHash(a), vocabHash(a.slice(0, 1)));
  assert.match(vocabHash([]), /^[0-9a-f]{8}$/);
});
