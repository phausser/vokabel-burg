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

  // Auswahl der Türanzahl: ab 50 Vokabeln 10/20/50/ALLE, sonst 10/20/ALLE.
  function countOptions(n) {
    const opts = (n >= 50 ? [10, 20, 50] : [10, 20]).filter(k => k < n);
    return [...opts.map(k => ({ n: k, label: String(k) })), { n, label: `ALLE (${n})` }];
  }

  // Frage mit 4 Antworten (1 richtig, 3 verschiedene falsche).
  function makeQuestion(pairs, q, dir, rand = Math.random) {
    const [qk, ak] = dir === 'de-en' ? ['de', 'en'] : ['en', 'de'];
    const correct = q[ak];
    const pool = shuffle([...new Set(pairs.map(p => p[ak]))].filter(a => a !== correct), rand).slice(0, 3);
    const answers = shuffle([correct, ...pool], rand);
    return { prompt: q[qk], answers, correct: answers.indexOf(correct) };
  }

  const api = { parsePairs, shuffle, fmt, countOptions, makeQuestion };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
