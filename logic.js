'use strict';
// Reine Spiellogik ohne DOM/Three.js – läuft im Browser (global) und in Node (Tests).
(function (root) {
  // Paare aus ["fremd", "deutsch", …]. src = Fremdsprache (Englisch oder Französisch).
  function parsePairs(list) {
    const pairs = [];
    if (!Array.isArray(list)) return pairs;
    for (let i = 0; i + 1 < list.length; i += 2) {
      const src = String(list[i]).trim(), de = String(list[i + 1]).trim();
      if (src && de) pairs.push({ src, de });
    }
    return pairs;
  }

  // Fingerabdruck einer Vokabelliste (FNV-1a, 32 Bit). Reihenfolge egal, Inhalt nicht.
  function vocabHash(pairs) {
    const text = pairs.map(p => `${p.src}\u0000${p.de}`).sort().join('\u0001');
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  // Liest die Strings des Arrays aus einer Vokabeldatei (`const vocabulary = [ … ]`),
  // ohne sie auszuführen. Kommentare zählen nicht.
  function parseVocabularySource(text) {
    const out = [];
    const src = String(text);
    let i = src.indexOf('[');
    if (i < 0) return out;
    while (++i < src.length) {
      const c = src[i];
      if (c === ']') break;
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); if (e < 0) break; i = e + 1; }
      else if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); if (e < 0) break; i = e; }
      else if (c === '"' || c === "'" || c === '`') {
        let str = '';
        for (i++; i < src.length && src[i] !== c; i++) {
          if (src[i] === '\\') { i++; str += { n: '\n', t: '\t' }[src[i]] ?? src[i]; } else str += src[i];
        }
        out.push(str);
      }
    }
    return out;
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
  // (Lookbehinds sehen dabei das ganze Wort, nicht nur den Treffer.)
  function applyRules(word, rules) {
    const out = [];
    for (const [pattern, replacement] of rules) {
      const re = new RegExp(pattern.source, pattern.flags.replace('g', '') + 'g');
      for (const m of word.matchAll(re)) {
        const replaced = replacement.replace(/\$(\d)/g, (_, d) => m[d] ?? '');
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

  function spellingVariants(phrase, rand = Math.random, lang = 'en') {
    if (lang === 'fr') return frenchSpellingVariants(phrase, rand);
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

  // ---------- Französisch ----------
  const FR_PROTECTED = new Set(['qn', 'qc', 'jdn', 'etw']);
  const FR_BLOCKED = /merde|putain|pute|salop|encul|\bcon\b|\bcul\b|nazi|porn|sex|fick|hure|arsch/i;
  const FR_VOWELS = 'aeiouyéèêëàâîïôûùœ';
  const ARTICLES = { le: ['la'], la: ['le'], un: ['une'], une: ['un'], les: ['des'], des: ['les'] };
  // Gern verwechselte kleine Wörter.
  const WORD_SWAPS = {
    et: 'est', est: 'et', a: 'à', 'à': 'a', ou: 'où', 'où': 'ou', 'là': 'la', ce: 'se', se: 'ce',
    son: 'sont', sont: 'son', on: 'ont', ont: 'on', ces: 'ses', ses: 'ces', ça: 'sa',
  };
  // Akzent weg, falscher Akzent.
  const ACCENTS = {
    'é': ['e', 'è'], 'è': ['e', 'é'], 'ê': ['e', 'è', 'é'], 'ë': ['e'], 'à': ['a'], 'â': ['a', 'à'],
    'î': ['i'], 'ï': ['i'], 'ô': ['o'], 'û': ['u'], 'ù': ['u'], 'ç': ['c', 's'],
  };
  // So geschrieben, wie ein deutsches Kind es hört.
  const FR_PHONETIC = [
    [/eau/, 'o'], [/eau/, 'au'], [/(?<!e)au/, 'o'], [/(?<!e)au/, 'eau'],
    [/ou/, 'u'], [/ai(?!n)/, 'è'], [/ai(?!n)/, 'é'],
    [/(?<=\p{L}{3})er$/u, 'é'], [/(?<=\p{L}{3})er$/u, 'ez'], [/ez$/, 'é'], [/(?<=\p{L}{3})é$/u, 'er'], [/(?<=\p{L}{3})é$/u, 'ée'],
    [/(?<=\p{L})que$/u, 'k'], [/qu(?!e$)/, 'k'], [/(?<!s)ch/, 'sch'], [/gn/, 'nj'], [/oi/, 'oa'], [/oi/, 'wa'],
    [/an(?![aeiouyn])/, 'en'], [/en(?![aeiouyn]|t$)/, 'an'], [/am(?=[bp])/, 'em'], [/em(?=[bp])/, 'am'],
    [/(?<![aeo])in(?![aeiouyng])/, 'ain'], [/ain(?![aeiouyn])/, 'in'], [/ein(?![aeiouyn])/, 'ain'],
    [/tion/, 'sion'], [/tion/, 'cion'], [/c(?=[eiy])/, 's'], [/ss/, 'c'],
    [/j(?=[ei])/, 'g'], [/g(?=[eiy])/, 'j'], [/gu(?=[eiy])/, 'g'],
    [/ph/, 'f'], [/th/, 't'], [/^h(?=[aeiouyé])/, ''], [/ill/, 'ij'], [/(?<=[aeiou])ill/, 'y'],
  ];
  // Stumme Buchstaben.
  const FR_SILENT = [
    [/(?<=\p{L}{2})([tdsxzp])$/u, ''], [/(?<=[^aeiouéèêëqgu])e$/, ''], [/(?<=[^aeiouyéèêlg]{1})([rtln])$/, '$1e'],
    [/(?<=é)$/, 'e'],
  ];
  const FR_FALLBACK = [
    [/(?<!o)o(?![uinoy])/, 'au'], [/c(?![hei])/, 'k'], [/u/, 'ou'], [/i/, 'y'], [/y/, 'i'], [/s$/, 'z'],
    [/a/, 'e'], [/e(?!$)/, 'a'], [/i/, 'é'], [/e(?=[^aeiou][aeiou])/, 'é'],
  ];
  // Elision: c' → ce, d' → de, j' → je …
  const ELISION = { c: 'ce', d: 'de', j: 'je', m: 'me', n: 'ne', t: 'te', qu: 'que' };

  function frDoubleVariants(word) {
    const out = [];
    for (const m of word.matchAll(/([bcdfglmnprst])\1/g)) out.push(word.slice(0, m.index) + word.slice(m.index + 1));
    const re = new RegExp(`(?<=[${FR_VOWELS}])([bcdfglmnprst])(?=[${FR_VOWELS}])`, 'g');
    for (const m of word.matchAll(re)) out.push(word.slice(0, m.index) + m[0] + word.slice(m.index));
    return out;
  }

  function accentVariants(word) {
    const out = [];
    [...word].forEach((ch, i) => {
      for (const r of ACCENTS[ch] || []) out.push(word.slice(0, i) + r + word.slice(i + 1));
    });
    return out;
  }

  function frenchSpellingVariants(phrase, rand = Math.random) {
    // Wörter außerhalb von Klammern sammeln; Abkürzungen wie qn/qc bleiben fest.
    const words = [];
    let offset = 0;
    for (const [i, part] of phrase.split(/(\([^)]*\))/).entries()) {
      if (i % 2 === 0) {
        for (const m of part.matchAll(/\p{L}+/gu)) {
          if (!FR_PROTECTED.has(m[0].toLowerCase())) words.push({ text: m[0], index: offset + m.index });
        }
      }
      offset += part.length;
    }
    if (!words.length) return [];

    const seen = new Set([phrase]);
    const tiers = { art: [], acc: [], pho: [], sil: [], fb: [] };
    const push = (tier, result) => {
      if (seen.has(result) || result.toLowerCase() === phrase.toLowerCase()) return;
      seen.add(result);
      tiers[tier].push(result);
    };
    const add = (tier, word, variant) => {
      if (!variant || variant === word.text.toLowerCase()) return;
      const cased = word.text[0] !== word.text[0].toLowerCase()
        ? variant[0].toUpperCase() + variant.slice(1) : variant;
      if (FR_BLOCKED.test(cased)) return;
      push(tier, phrase.slice(0, word.index) + cased + phrase.slice(word.index + word.text.length));
    };

    for (const word of words) {
      const w = word.text.toLowerCase();
      const next = phrase.slice(word.index + word.text.length);
      const elided = next.startsWith("'");
      // Artikel: le ↔ la, un ↔ une, l' → le/la.
      if (!elided && ARTICLES[w] && /^\s/.test(next)) { ARTICLES[w].forEach(v => add('art', word, v)); continue; }
      if (elided && w === 'l') {
        for (const art of ['le ', 'la ']) {
          const cased = word.text === 'L' ? art[0].toUpperCase() + art.slice(1) : art;
          push('art', phrase.slice(0, word.index) + cased + phrase.slice(word.index + 2));
        }
        continue;
      }
      if (elided && (ELISION[w] || w === 's')) {
        const full = w === 's' ? (/^'il/i.test(next) ? 'si' : 'se') : ELISION[w];
        const start = word.index, end = word.index + word.text.length + 1;
        const cased = word.text[0] !== w[0] ? full[0].toUpperCase() + full.slice(1) : full;
        push('sil', phrase.slice(0, start) + cased + ' ' + phrase.slice(end));
        push('sil', phrase.slice(0, start) + word.text + phrase.slice(end));
        continue;
      }
      if (WORD_SWAPS[w]) add('pho', word, WORD_SWAPS[w]);
      accentVariants(w).forEach(v => add('acc', word, v));
      if (w.length < 3) continue;
      applyRules(w, FR_PHONETIC).forEach(v => add('pho', word, v));
      applyRules(w, FR_SILENT).forEach(v => add('sil', word, v));
      frDoubleVariants(w).forEach(v => add('sil', word, v));
      applyRules(w, FR_FALLBACK).forEach(v => add('fb', word, v));
    }
    // Bindestrich weglassen.
    for (const m of phrase.matchAll(/(?<=\p{L})-(?=\p{L})/gu)) {
      push('sil', phrase.slice(0, m.index) + ' ' + phrase.slice(m.index + 1));
      push('sil', phrase.slice(0, m.index) + phrase.slice(m.index + 1));
    }
    if (Object.values(tiers).flat().length < 3) {
      const longest = [...words].sort((a, b) => b.text.length - a.text.length)[0];
      for (const suffix of ['e', 's', 't']) add('fb', longest, longest.text.toLowerCase() + suffix);
    }

    Object.values(tiers).forEach(t => shuffle(t, rand));
    const { art, acc, pho, sil, fb } = tiers;
    // Höchstens ein Artikel-Fehler, sonst ist die richtige Antwort zu leicht zu erraten.
    const queue = [art[0], acc[0], pho[0], sil[0], pho[1], acc[1], sil[1], ...pho.slice(2), ...acc.slice(2), ...sil.slice(2), ...fb];
    const selected = [...new Set(queue.filter(Boolean))].slice(0, 3);
    return shuffle(selected, rand);
  }

  // Frage mit 4 Antworten (1 richtig, 3 verschiedene falsche).
  // dir: 'de-en', 'en-de', 'en-spelling', 'de-fr', 'fr-de', 'fr-spelling'.
  function makeQuestion(pairs, q, dir, rand = Math.random) {
    const [from, to] = dir.split('-');
    if (to === 'spelling') {
      const correct = q.src;
      const answers = shuffle([correct, ...spellingVariants(correct, rand, from)], rand);
      return { prompt: q.de, answers, correct: answers.indexOf(correct) };
    }
    const [qk, ak] = from === 'de' ? ['de', 'src'] : ['src', 'de'];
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

  // Erstes Mal falsch: 1 Monster, jeder weitere Fehler: 2.
  function monsterCount(errors) {
    return errors <= 1 ? 1 : 2;
  }

  // Hängt die falsch beantwortete Vokabel ans Ende der Raumfolge.
  function requeueWrong(order, idx) {
    order.push(order[idx]);
  }

  const api = { parsePairs, vocabHash, parseVocabularySource, shuffle, fmt, countOptions, spellingVariants, makeQuestion, monsterCount, requeueWrong };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
