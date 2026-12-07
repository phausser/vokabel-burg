'use strict';
// Reine Spiellogik ohne DOM/Three.js – läuft im Browser (global) und in Node (Tests).
(function (root) {
  function parsePairs(list) {
    const pairs = [];
    if (!Array.isArray(list)) return pairs;
    for (let i = 0; i + 1 < list.length; i += 2) {
      const en = String(list[i]).trim(), de = String(list[i + 1]).trim();
      if (en && de) pairs.push({ en, de });
    }
    return pairs;
  }

  function shuffle(a, rand = Math.random) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function fmt(ms) {
    const s = ms / 1000, m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
  }

  // Zwei Rundengrößen: die Hälfte oder alle geladenen Vokabeln.
  function countOptions(n) {
    const half = Math.ceil(n / 2);
    return half === n
      ? [{ n, label: String(n) }]
      : [{ n: half, label: String(half) }, { n, label: String(n) }];
  }

  function normalizeAnswer(value) {
    return String(value).toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function editSimilarity(a, b) {
    let previous = Array.from({ length: a.length + 1 }, (_, i) => i);
    for (let y = 1; y <= b.length; y++) {
      const current = [y];
      for (let x = 1; x <= a.length; x++) {
        current[x] = Math.min(
          current[x - 1] + 1,
          previous[x] + 1,
          previous[x - 1] + (a[x - 1] === b[y - 1] ? 0 : 1),
        );
      }
      previous = current;
    }
    return 1 - previous[a.length] / Math.max(a.length, b.length, 1);
  }

  function answerSimilarity(answer, candidate) {
    const a = normalizeAnswer(answer), b = normalizeAnswer(candidate);
    if (!a || !b) return 0;
    const aWords = new Set(a.split(' ')), bWords = new Set(b.split(' '));
    const sharedWords = [...aWords].filter(word => bWords.has(word)).length;
    const wordSimilarity = sharedWords / Math.max(aWords.size, bWords.size);
    const lengthSimilarity = 1 - Math.abs(a.length - b.length) / Math.max(a.length, b.length, 1);
    const prefixSimilarity = a[0] === b[0] ? 1 : 0;
    return editSimilarity(a, b) * 0.55 +
      wordSimilarity * 0.25 +
      lengthSimilarity * 0.15 +
      prefixSimilarity * 0.05;
  }

  // Falsche Schreibweisen für den Schreibweisen-Modus. Alle Regeln sind generisch,
  // damit sie für jede neue Vokabel funktionieren.
  const PROTECTED_WORDS = new Set(['a', 'an', 'the', 'to', 'of', 'i', 'it', 'on', 'at', 'in',
    'do', 'be', 'up', 'is', 'and', 'or', 'sth', 'sb', 'sw', 'pl']);
  const BLOCKED = /pus+y|fuck|shit|cock|dick|cunt|wank|nazi|nig+|porn|sex|penis|fick|hure|arsch|tits?\b/i;
  const MAGIC_E = '[bdfgklmnprstvz]';

  // Phonetisch geschrieben, wie ein deutsches Kind das Wort hört (häufigster echter Fehler).
  const PHONETIC = [
    [/igh/, 'ai'],
    [new RegExp(`^([^aeiou]*)i(${MAGIC_E})e$`), '$1ai$2'],
    [new RegExp(`^([^aeiou]*)a(${MAGIC_E})e$`), '$1ei$2'],
    [new RegExp(`^([^aeiou]*)o(${MAGIC_E})e$`), '$1ou$2'],
    [/ie$/, 'ai'],
    [/eau/, 'eu'], [/ee|ea(?!u)/, 'ie'], [/ee/, 'ea'], [/ea(?!u)/, 'ee'],
    [/oo/, 'u'],
    [/([lr])ow$/, '$1ou'], [/ow(?=$|n)/, 'au'],
    [/(?<!c)sh/, 'sch'],
    [/(?<![st])ch/, 'tch'],
    [/([^aeiou])y$/, '$1i'],
    [/([aeiou])ce$/, '$1s'], [/c(?=[eiy])/, 's'],
    [/tion/, 'sion'],
    [/ure$/, 'ur'],
    [/w(?=[aeiou])/, 'v'], [/v/, 'w'],
    [/qu/, 'kw'], [/ph/, 'f'], [/ck/, 'k'],
    [/mb$/, 'm'], [/^kn/, 'n'], [/^wr/, 'r'], [/(?<=th)ough$/, 'o'], [/(?<!th)ough$/, 'uf'],
  ];
  // Endungen und stummes e.
  const ENDINGS = [
    [/or$/, 'er'], [/ent$/, 'ant'], [/ant$/, 'ent'], [/ence$/, 'ance'], [/ance$/, 'ence'],
    [/al$/, 'el'], [/ly$/, 'ley'], [/ful$/, 'full'], [/ous$/, 'us'],
    [/ible$/, 'able'], [/able$/, 'ible'], [/ie/, 'ei'], [/ei/, 'ie'],
    [/([^aeiou])e$/, '$1'],
  ];
  // Notlösungen, falls die anderen Regeln zu wenig liefern.
  const FALLBACK = [
    [/th/, 's'], [/th/, 'd'], [/c(?!h)/, 'k'], [/k/, 'c'], [/s$/, 'z'],
    [/a/, 'e'], [/e(?!$)/, 'a'], [/i/, 'e'], [/o/, 'u'], [/u/, 'o'],
  ];

  // Wendet jede Regel einzeln auf jedes Vorkommen an.
  function applyRules(word, rules) {
    const out = [];
    for (const [pattern, replacement] of rules) {
      const re = new RegExp(pattern.source, pattern.flags.replace('g', '') + 'g');
      for (const m of word.matchAll(re)) {
        const single = new RegExp(pattern.source, pattern.flags.replace('g', ''));
        const replaced = m[0].replace(single, replacement);
        out.push(word.slice(0, m.index) + replaced + word.slice(m.index + m[0].length));
      }
    }
    return out;
  }

  function doubleConsonantVariants(word) {
    const out = [];
    for (const m of word.matchAll(/([bcdfgklmnprstz])\1/g)) out.push(word.slice(0, m.index) + word.slice(m.index + 1));
    for (const m of word.matchAll(/(?<=[aeiou])([bdfgklmnprstz])(?=[aiouy]|e(?!$))/g)) {
      out.push(word.slice(0, m.index) + m[0] + word.slice(m.index));
    }
    return out;
  }

  // Britische/amerikanische Varianten sind kein Fehler.
  const normalizeSpelling = w => w.toLowerCase()
    .replace(/is(e|ing|ed|ation)/g, 'iz$1').replace(/ys(e|ing|ed)/g, 'yz$1')
    .replace(/our/g, 'or').replace(/tre$/g, 'ter').replace(/ogue$/, 'og').replace(/grey/, 'gray');

  function spellingVariants(phrase, rand = Math.random) {
    // Klammern, Abkürzungen wie sth./sb. und kurze Funktionswörter bleiben unverändert.
    const words = [];
    let offset = 0;
    for (const [i, part] of phrase.split(/(\([^)]*\))/).entries()) {
      if (i % 2 === 0) {
        for (const m of part.matchAll(/[A-Za-z]+/g)) {
          if (!PROTECTED_WORDS.has(m[0].toLowerCase())) words.push({ text: m[0], index: offset + m.index });
        }
      }
      offset += part.length;
    }
    if (!words.length) {
      for (const m of phrase.matchAll(/[A-Za-z]+/g)) words.push({ text: m[0], index: m.index });
    }
    words.sort((a, b) => b.text.length - a.text.length);

    const seen = new Set([phrase]);
    const correctNorm = normalizeSpelling(phrase);
    const tiers = [[], [], [], []];
    const add = (tier, word, variant) => {
      if (!variant || variant === word.text.toLowerCase()) return;
      const cased = word.text[0] === word.text[0].toUpperCase()
        ? variant[0].toUpperCase() + variant.slice(1) : variant;
      const result = phrase.slice(0, word.index) + cased + phrase.slice(word.index + word.text.length);
      if (seen.has(result) || BLOCKED.test(cased) || normalizeSpelling(result) === correctNorm) return;
      seen.add(result);
      tiers[tier].push(result);
    };
    for (const word of words) {
      const w = word.text.toLowerCase();
      applyRules(w, PHONETIC).forEach(v => add(0, word, v));
      doubleConsonantVariants(w).forEach(v => add(1, word, v));
      applyRules(w, ENDINGS).forEach(v => add(2, word, v));
      applyRules(w, FALLBACK).forEach(v => add(3, word, v));
      // Ein Konsonant in einer Konsonantengruppe fehlt (spash, alhough).
      for (let i = w.length - 2; i > 0; i--) {
        const isConsonant = c => c && !'aeiouy'.includes(c);
        if (isConsonant(w[i]) && (isConsonant(w[i - 1]) || isConsonant(w[i + 1])) && w[i] !== w[i - 1] && w[i] !== w[i + 1]) {
          add(3, word, w.slice(0, i) + w.slice(i + 1));
        }
      }
      // Letzter Konsonant verdoppelt (barr, mopp).
      if (/(^|[^aeiou])[aeiou][bdfgklmnprtz]$/.test(w)) add(3, word, w + w.at(-1));
    }
    if (tiers.flat().length < 3) {
      for (const suffix of ['e', 'h', 'y']) add(3, words[0], words[0].text.toLowerCase() + suffix);
    }
    tiers.forEach(t => shuffle(t, rand));
    const [t1, t2, t3, t4] = tiers;
    const queue = [t1[0], t2[0], t1[1], t3[0], ...t1.slice(2), ...t2.slice(1), ...t3.slice(1), ...t4];
    const selected = [...new Set(queue.filter(Boolean))].slice(0, 3);
    return shuffle(selected, rand);
  }

  // Frage mit 4 Antworten (1 richtig, 3 verschiedene falsche).
  function makeQuestion(pairs, q, dir, rand = Math.random) {
    if (dir === 'en-spelling') {
      const correct = q.en;
      const answers = shuffle([correct, ...spellingVariants(correct, rand)], rand);
      return { prompt: q.de, answers, correct: answers.indexOf(correct) };
    }
    const [qk, ak] = dir === 'de-en' ? ['de', 'en'] : ['en', 'de'];
    const correct = q[ak];
    const pool = [...new Set(pairs.map(p => p[ak]))]
      .filter(a => a !== correct)
      .map(answer => ({ answer, score: answerSimilarity(correct, answer) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ answer }) => answer);
    shuffle(pool, rand);
    const answers = shuffle([correct, ...pool.slice(0, 3)], rand);
    return { prompt: q[qk], answers, correct: answers.indexOf(correct) };
  }

  const api = { parsePairs, shuffle, fmt, countOptions, spellingVariants, makeQuestion };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
