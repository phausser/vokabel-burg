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

  function spellingVariants(word, rand = Math.random) {
    const variants = new Set();
    const add = value => {
      if (value && value !== word) variants.add(value);
    };
    const replace = (pattern, replacement) => add(word.replace(pattern, replacement));

    replace(/gh/gi, match => match[1] + match[0]);
    replace(/ie/gi, 'y');
    replace(/y/gi, 'ie');
    replace(/s/gi, match => match === match.toUpperCase() ? 'Z' : 'z');
    replace(/z/gi, match => match === match.toUpperCase() ? 'S' : 's');
    replace(/ph/gi, match => match === match.toUpperCase() ? 'F' : 'f');
    replace(/f/gi, match => match === match.toUpperCase() ? 'PH' : 'ph');
    replace(/ck/gi, 'k');
    replace(/k/gi, 'ck');
    replace(/([a-z])\1/i, '$1');
    replace(/([a-z])/i, '$1$1');

    const chars = Array.from(word);
    for (let i = 0; i + 1 < chars.length; i++) {
      if (/\p{L}/u.test(chars[i]) && /\p{L}/u.test(chars[i + 1])) {
        const swapped = [...chars];
        [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]];
        add(swapped.join(''));
      }
    }

    // Auch sehr kurze Wörter bekommen drei unterscheidbare Auswahlmöglichkeiten.
    for (const suffix of ['e', 's', 'y', 'ing']) add(word + suffix);
    for (const candidate of [...variants]) {
      if (variants.size >= 3) break;
      add(candidate.slice(0, -1));
    }
    return shuffle([...variants], rand).slice(0, 3);
  }

  // Frage mit 4 Antworten (1 richtig, 3 verschiedene falsche).
  function makeQuestion(pairs, q, dir, rand = Math.random) {
    if (dir === 'en-spelling') {
      const correct = q.en;
      const answers = shuffle([correct, ...spellingVariants(correct, rand)], rand);
      return { prompt: q.en, answers, correct: answers.indexOf(correct) };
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
