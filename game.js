'use strict';
// ===== Vokabel-Burg 3D (Klötzchen-Stil, Three.js) =====
// Welt in Block-Einheiten. Innenraum: x ∈ [-8.5, 8.5], z ∈ [-6.5, 6.5]. Norden = -z.
const XMAX = 8.5, ZN = -6.5, ZS = 6.5;
const DOORS = [-6, -2, 2, 6];       // Türmitten (je 3 Blöcke breit, 4 hoch)
const P_R = 0.4, P_SPEED = 5.5;
const MAX_MONSTERS = 5;           // mehr Monster pro Fehler-Raum gibt es nicht
const $ = id => document.getElementById(id);

// ---------- Vokabeln ----------
const { parsePairs, vocabHash, parseVocabularySource, shuffle, fmt, countOptions, makeQuestion } = Logic;
// Englisch kommt per <script> (globales `vocabulary`). Französisch wird als Text geladen und nur
// ausgelesen, weil beide Dateien `const vocabulary` anlegen und sich sonst in die Quere kämen.
const FR_URL = 'https://phausser.github.io/vokabeln/script/vocabulair-1.js';
const VOCAB = {
  en: { pairs: parsePairs(typeof vocabulary !== 'undefined' ? vocabulary : []), status: 'ok' },
  fr: { pairs: [], status: 'loading' },
};
fetch(FR_URL, { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then(text => { VOCAB.fr = { pairs: parsePairs(parseVocabularySource(text)), status: 'ok' }; })
  .catch(() => { VOCAB.fr.status = 'error'; })
  .finally(() => { if (mode === 'menu') renderMenu(); });
const langOf = dir => (dir.startsWith('de-') ? dir.slice(3) : dir.split('-')[0]);
const pairsFor = dir => VOCAB[langOf(dir)].pairs;

// ---------- Hilfen ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const bestKey = (dir, count) => `vokabelburg-best-${dir}-${count}`;
// Bestzeit gilt nur für die Vokabelliste, mit der sie erspielt wurde ({ ms, hash }).
const getBest = (dir, count) => {
  try {
    const v = JSON.parse(localStorage.getItem(bestKey(dir, count)));
    return v && v.hash === vocabHash(pairsFor(dir)) ? v.ms : null;
  } catch { return null; }
};
const setBest = (dir, count, ms) => { try { localStorage.setItem(bestKey(dir, count), JSON.stringify({ ms, hash: vocabHash(pairsFor(dir)) })); } catch { /* Speicher nicht verfügbar */ } };

// ---------- Sound (WebAudio, 8-Bit) ----------
let ac = null, muted = false;
function audio() { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; }
function tone(freq, dur, type = 'square', vol = 0.12, slideTo = 0, delay = 0) {
  if (muted) return;
  const a = audio(), t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, freq, vol = 0.2) {
  if (muted) return;
  const a = audio(), len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2; g.gain.value = vol;
  s.buffer = buf; s.connect(f).connect(g).connect(a.destination); s.start();
}
const SFX = {
  door: () => { noise(0.25, 300, 0.3); tone(110, 0.2, 'triangle', 0.15, 70); },
  correct: () => [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'square', 0.1, 0, i * 0.08)),
  wrong: () => { tone(220, 0.35, 'sawtooth', 0.12, 80); tone(233, 0.35, 'sawtooth', 0.08, 85); },
  swing: () => noise(0.12, 1800, 0.25),
  hit: () => { tone(600, 0.12, 'square', 0.12, 120); noise(0.1, 800, 0.2); },
  unlock: () => [392, 523].forEach((f, i) => tone(f, 0.1, 'triangle', 0.15, 0, i * 0.1)),
  blocked: () => tone(90, 0.12, 'square', 0.1),
  step: () => noise(0.05, 400, 0.06),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? 0.5 : 0.14, 'square', 0.1, 0, i * 0.13)),
};

// ---------- Pixel-Texturen ----------
function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function pixelCanvas(size, colors, seed, extra) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), r = seeded(seed);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { g.fillStyle = colors[Math.floor(r() * colors.length)]; g.fillRect(x, y, 1, 1); }
  if (extra) extra(g, r);
  return c;
}
function texFrom(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
const CANV = {
  stone: pixelCanvas(16, ['#7d7d7d', '#737373', '#868686', '#6a6a6a', '#8f8f8f'], 7, g => {
    g.fillStyle = '#505050'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 8, 16, 1); g.fillRect(0, 0, 1, 8); g.fillRect(8, 8, 1, 8);
  }),
  planks: pixelCanvas(16, ['#a0783f', '#9a7239', '#a67f45', '#8f6a34'], 11, g => {
    g.fillStyle = '#6e4f22'; for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
    g.fillRect(5, 0, 1, 4); g.fillRect(12, 4, 1, 4); g.fillRect(2, 8, 1, 4); g.fillRect(9, 12, 1, 4);
  }),
  cobble: pixelCanvas(16, ['#5a5a5a', '#4d4d4d', '#666', '#444', '#3c3c3c', '#727272'], 23),
  wood: pixelCanvas(16, ['#7a5428', '#6e4a22', '#845c2c'], 31, g => {
    g.fillStyle = '#513415';
    for (const x of [1, 5, 10, 15]) g.fillRect(x, 0, 1, 16);
    g.fillStyle = '#a06d32';
    for (const x of [3, 8, 13]) g.fillRect(x, 0, 1, 16);
  }),
  gold: pixelCanvas(16, ['#ffd84a', '#f5c518', '#ffe680', '#e0ac00'], 43),
  // Raum-Themen
  mossy: pixelCanvas(16, ['#7a7a7a', '#6e6e6e', '#838383', '#646464'], 71, (g, r) => {
    g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 8, 16, 1); g.fillRect(0, 0, 1, 8); g.fillRect(8, 8, 1, 8);
    for (let i = 0; i < 40; i++) { g.fillStyle = ['#4f7a2e', '#5e8f36', '#3f6526'][i % 3]; g.fillRect(Math.floor(r() * 16), Math.floor(r() * 16), 1, 1); }
  }),
  darkPlanks: pixelCanvas(16, ['#4a3018', '#432b15', '#52361c', '#3c2612'], 73, g => {
    g.fillStyle = '#26180a'; for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
    g.fillRect(4, 0, 1, 4); g.fillRect(11, 4, 1, 4); g.fillRect(7, 8, 1, 4); g.fillRect(14, 12, 1, 4);
  }),
  bookshelf: pixelCanvas(16, ['#a0783f', '#9a7239'], 79, (g, r) => {
    g.fillStyle = '#6e4f22'; g.fillRect(0, 0, 16, 2); g.fillRect(0, 7, 16, 2); g.fillRect(0, 14, 16, 2);
    const books = ['#8b1e1e', '#1e4b8b', '#2e7d32', '#b08a1e', '#5b2a86', '#a0522d', '#d0d0c0'];
    for (const y0 of [2, 9]) for (let x = 1; x < 15; x++) {
      if (r() < 0.15) continue;
      g.fillStyle = books[Math.floor(r() * books.length)]; const h = 4 + Math.floor(r() * 2); g.fillRect(x, y0 + 5 - h, 1, h);
    }
  }),
  ice: pixelCanvas(16, ['#8fbbe8', '#9cc6f0', '#86b2e0', '#a8d0f6'], 83, (g, r) => {
    g.fillStyle = '#d6ecff'; for (let i = 0; i < 5; i++) { const x = Math.floor(r() * 12), y = Math.floor(r() * 16); g.fillRect(x, y, 3, 1); }
  }),
  snow: pixelCanvas(16, ['#eef4f8', '#e3ebf1', '#f8fbfd', '#d8e3ea'], 89),
  sandstone: pixelCanvas(16, ['#d8c38c', '#d0ba82', '#dfcb96', '#cbb47a'], 97, g => {
    g.fillStyle = '#b39a5e'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 5, 16, 1); g.fillRect(0, 15, 16, 1);
    g.fillStyle = '#e8d8a8'; g.fillRect(0, 1, 16, 1);
  }),
  sand: pixelCanvas(16, ['#dbcf9b', '#d4c690', '#e2d6a6', '#cfc089'], 101),
  redBrick: pixelCanvas(16, ['#5e2020', '#521b1b', '#6a2626', '#4a1717'], 103, g => {
    g.fillStyle = '#250a0a'; for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
    for (const [x, y] of [[3, 0], [11, 0], [7, 4], [15, 4], [3, 8], [11, 8], [7, 12], [15, 12]]) g.fillRect(x, y, 1, 4);
  }),
  basalt: pixelCanvas(16, ['#3a3a40', '#333338', '#44444a', '#2c2c30'], 107, g => {
    g.fillStyle = '#25252a'; for (const x of [0, 5, 11]) g.fillRect(x, 0, 1, 16);
  }),
  lava: pixelCanvas(16, ['#ff6a00', '#ff8c1a', '#e65100', '#ffb030', '#ff7a10'], 109),
  grass: pixelCanvas(16, ['#5d9b3a', '#67a843', '#548c34', '#72b24c', '#4d8230'], 113),
  leaves: pixelCanvas(16, ['#2f6b1f', '#3a7d26', '#285c1a', '#1f4a14', '#153510'], 127),
  carpet: pixelCanvas(16, ['#a3201f', '#b22a28', '#951c1b'], 131, g => {
    g.fillStyle = '#e0ac00'; g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
  }),
  amethyst: pixelCanvas(16, ['#6a3f9e', '#7b4bb3', '#5a3388', '#8d5cc7', '#4b2a73'], 139, (g, r) => {
    g.fillStyle = '#c9a3f5'; for (let i = 0; i < 6; i++) g.fillRect(Math.floor(r() * 15), Math.floor(r() * 15), 2, 1);
  }),
  deepslate: pixelCanvas(16, ['#3b3b44', '#34343c', '#41414b', '#2d2d33'], 149, g => {
    g.fillStyle = '#24242a'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 8, 16, 1); g.fillRect(0, 0, 1, 8); g.fillRect(8, 8, 1, 8);
  }),
  prismarine: pixelCanvas(16, ['#4f9e8f', '#5aae9e', '#468c80', '#63b8a6', '#3f7f74'], 151, g => {
    g.fillStyle = '#2f665d'; for (const v of [0, 8]) { g.fillRect(0, v, 16, 1); g.fillRect(v, 0, 1, 16); }
  }),
  birch: pixelCanvas(16, ['#d8cfa8', '#cfc59c', '#e0d8b4', '#c8bd92'], 157, g => {
    g.fillStyle = '#a8996a'; for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
    g.fillRect(6, 0, 1, 4); g.fillRect(13, 4, 1, 4); g.fillRect(3, 8, 1, 4); g.fillRect(10, 12, 1, 4);
  }),
  pinkPlanks: pixelCanvas(16, ['#e3a7a8', '#d99a9c', '#eab4b4', '#d08e90'], 163, g => {
    g.fillStyle = '#b06c70'; for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
    g.fillRect(5, 0, 1, 4); g.fillRect(12, 4, 1, 4); g.fillRect(2, 8, 1, 4); g.fillRect(9, 12, 1, 4);
  }),
  blossom: pixelCanvas(16, ['#f2a6c8', '#e893bb', '#f7bcd6', '#d97aa6', '#fbd0e2'], 167),
  crate: pixelCanvas(16, ['#a0783f', '#9a7239', '#a67f45'], 173, g => {
    g.fillStyle = '#5a3f1a'; g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2); g.fillRect(0, 0, 2, 16); g.fillRect(14, 0, 2, 16);
    for (let i = 2; i < 14; i++) g.fillRect(i, i, 2, 1);
  }),
  barrel: pixelCanvas(16, ['#7a5428', '#6e4a22', '#845c2c'], 179, g => {
    g.fillStyle = '#3a3a3a'; g.fillRect(0, 2, 16, 2); g.fillRect(0, 12, 16, 2);
    g.fillStyle = '#513415'; for (const x of [0, 4, 8, 12]) g.fillRect(x, 0, 1, 16);
  }),
  btnStone: pixelCanvas(16, ['#7b7b7b', '#727272', '#858585', '#6c6c6c', '#8e8e8e'], 137),
  iron: pixelCanvas(16, ['#d8d8d8', '#c4c4c4', '#e6e6e6', '#b5b5b5'], 47),
  tabard: pixelCanvas(16, ['#2b5fb3', '#2756a3', '#3069c4'], 53),
  helmet: pixelCanvas(16, ['#b0b0b0', '#a3a3a3', '#bdbdbd'], 59, g => { g.fillStyle = '#111'; g.fillRect(2, 6, 12, 2); g.fillRect(7, 6, 2, 6); }),
  monster: pixelCanvas(16, ['#7d2fb0', '#8a38c0', '#6f27a0', '#a24bd6'], 61),
  monsterFace: pixelCanvas(16, ['#7d2fb0', '#8a38c0', '#6f27a0', '#a24bd6'], 61, g => {
    g.fillStyle = '#fff'; g.fillRect(2, 4, 4, 4); g.fillRect(10, 4, 4, 4);
    g.fillStyle = '#000'; g.fillRect(3, 5, 2, 2); g.fillRect(11, 5, 2, 2);
    g.fillStyle = '#3a0f55'; g.fillRect(5, 11, 6, 2);
  }),
};
const MAT = {};
for (const k in CANV) MAT[k] = new THREE.MeshLambertMaterial({ map: texFrom(CANV[k]) });
MAT.dark = new THREE.MeshBasicMaterial({ color: 0x050505 });
MAT.bars = new THREE.MeshLambertMaterial({ color: 0x444444 });
MAT.blade = new THREE.MeshPhongMaterial({ color: 0xb8bdc4, specular: 0xffffff, shininess: 110, emissive: 0x4c5158 });
MAT.flame = new THREE.MeshBasicMaterial({ color: 0xffc030 });
MAT.lava = new THREE.MeshBasicMaterial({ map: texFrom(CANV.lava) });
MAT.crystal = new THREE.MeshLambertMaterial({ color: 0xb98cf0, emissive: 0x5a2a99 });
MAT.iceSpike = new THREE.MeshLambertMaterial({ color: 0xcfeaff, emissive: 0x3a6a99 });
MAT.kelp = new THREE.MeshLambertMaterial({ color: 0x3f8f3a, emissive: 0x0a2a0a });
// Teppich über die ganze Raumlänge
const carpetTex = texFrom(CANV.carpet); carpetTex.wrapT = THREE.RepeatWrapping; carpetTex.repeat.set(1, 13);
MAT.carpetLong = new THREE.MeshLambertMaterial({ map: carpetTex });
// Pixel-Texturen auch für die Menü-Buttons
for (const [cssVar, key] of [['--tex-stone', 'btnStone'], ['--tex-grass', 'grass'], ['--tex-gold', 'gold']]) {
  document.documentElement.style.setProperty(cssVar, `url(${CANV[key].toDataURL()})`);
}

// ---------- Raum-Themen ----------
// floor/wall/side/top/base: Texturen; light: Fackelfarbe; power: Helligkeit der Fackeln.
const THEMES = {
  castle: { floor: 'planks', wall: 'stone', base: 'cobble', light: 0xffa040, flame: 0xffc030, ambient: [0xffffff, 0.2], fog: 0x080910, carpet: true, banners: [0xb22a28, 0x2b5fb3], props: 'crates' },
  library: { floor: 'darkPlanks', wall: 'darkPlanks', side: 'bookshelf', light: 0xffd27a, flame: 0xffe08a, ambient: [0xffe8c0, 0.3], fog: 0x0d0906, power: 1.1 },
  ice: { floor: 'snow', wall: 'ice', light: 0x7cc4ff, flame: 0xb0ecff, ambient: [0xb0d0ff, 0.38], fog: 0x0a1420, power: 0.9, props: 'iceSpikes' },
  desert: { floor: 'sand', wall: 'sandstone', light: 0xffc060, flame: 0xffd060, ambient: [0xffe0b0, 0.4], fog: 0x1a1208, banners: [0x1e8a8a, 0xd06a1e], props: 'crates' },
  garden: { floor: 'grass', wall: 'mossy', top: 'leaves', light: 0xd8ff90, flame: 0xeaff9a, ambient: [0xc8ffc0, 0.3], fog: 0x08120a, props: 'bushes' },
  dungeon: { floor: 'cobble', wall: 'mossy', base: 'cobble', light: 0x70ff9a, flame: 0x9affb0, ambient: [0x90b0a0, 0.1], fog: 0x040705, power: 0.8, props: 'barrels' },
  crystal: { floor: 'deepslate', wall: 'amethyst', base: 'deepslate', light: 0xc080ff, flame: 0xe0b0ff, ambient: [0xc8a0ff, 0.26], fog: 0x0c0614, props: 'crystals' },
  sea: { floor: 'sand', wall: 'prismarine', top: 'prismarine', light: 0x60e0d0, flame: 0xa0fff0, ambient: [0x80e0ff, 0.34], fog: 0x041418, props: 'kelp' },
  cherry: { floor: 'pinkPlanks', wall: 'birch', top: 'blossom', light: 0xffb0d0, flame: 0xffd0e8, ambient: [0xffe0f0, 0.36], fog: 0x140a10, props: 'blossoms', banners: [0xffffff, 0xe893bb] },
  forge: { floor: 'cobble', wall: 'deepslate', side: 'darkPlanks', base: 'cobble', light: 0xff8030, flame: 0xffa040, ambient: [0xffc090, 0.22], fog: 0x0e0805, props: 'barrels', power: 1.15 },
  lava: { floor: 'basalt', wall: 'redBrick', light: 0xff5a20, flame: 0xff7a30, ambient: [0xff9070, 0.24], fog: 0x140504, lava: true, power: 1.2 },
  throne: { floor: 'planks', wall: 'stone', top: 'gold', light: 0xffc860, flame: 0xffd84a, ambient: [0xfff0d0, 0.3], fog: 0x0c0a06, carpet: true, banners: [0xffd84a, 0xb22a28], power: 1.15 },
};
const QUESTION_THEMES = ['castle', 'library', 'ice', 'desert', 'garden', 'lava', 'crystal', 'sea', 'cherry', 'forge'];
const MONSTER_THEMES = ['dungeon', 'lava', 'forge'];
// Beutel-Prinzip: jedes Thema kommt erst wieder, wenn alle anderen einmal dran waren.
const themeBags = { question: [], monster: [] };
let lastTheme = null;
function pickTheme(kind) {
  if (kind === 'golden') return 'throne';
  const key = kind === 'monster' ? 'monster' : 'question';
  const bag = themeBags[key];
  if (!bag.length) bag.push(...shuffle([...(key === 'monster' ? MONSTER_THEMES : QUESTION_THEMES)]));
  let i = bag.length - 1;
  if (bag[i] === lastTheme && bag.length > 1) i = 0;
  return bag.splice(i, 1)[0];
}
const flameMats = {};
const flameMat = color => flameMats[color] || (flameMats[color] = new THREE.MeshBasicMaterial({ color }));
const clothMats = {};
const clothMat = color => clothMats[color] || (clothMats[color] = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
// Glänzendes Metall: Phong mit Glanzlicht, damit die Rüstung auch ohne Spiegel-Umgebung metallisch wirkt.
MAT.iron = new THREE.MeshPhongMaterial({ map: texFrom(CANV.iron), color: 0xa4a9b1, specular: 0xffffff, shininess: 70, emissive: 0x42464d });
MAT.plume = new THREE.MeshLambertMaterial({ color: 0xdd3333 });
MAT.legs = new THREE.MeshLambertMaterial({ color: 0x4a4a55 });

// Beschriftete Textur (Tür / Schild)
function labelTexture(text, w, h, bgCanvas, color = '#fff', panel = true, maxFont = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const tile = w / 6;
  for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) g.drawImage(bgCanvas, x, y, tile, tile);
  if (panel) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(w * 0.06, h * 0.08, w * 0.88, h * 0.84); }
  const maxW = w * 0.82, maxH = h * 0.78;
  let size = maxFont, lines;
  for (; size >= 14; size -= 2) {
    g.font = `bold ${size}px "Macondo", cursive`;
    lines = wrap(g, text, maxW);
    if (lines.length * size * 1.15 <= maxH && lines.every(l => g.measureText(l).width <= maxW)) break;
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lh = size * 1.15, y0 = h / 2 - (lines.length - 1) * lh / 2;
  lines.forEach((l, i) => {
    g.fillStyle = '#000'; g.fillText(l, w / 2 + size / 12, y0 + i * lh + size / 12);
    g.fillStyle = color; g.fillText(l, w / 2, y0 + i * lh);
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}
function wrap(g, text, maxW) {
  const words = text.split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}

// ---------- Szene ----------
const view = $('view');
// Touch-Geräte: weniger Pixel und kein Antialiasing – schont GPU und Akku, im Pixel-Look kaum sichtbar.
const TOUCH = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: !TOUCH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(TOUCH ? 1.5 : 2, devicePixelRatio));
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080910);
scene.fog = new THREE.Fog(0x080910, 18, 34);
const camera = new THREE.PerspectiveCamera(55, 4 / 3, 0.1, 100);
const ambient = new THREE.AmbientLight(0xffffff, 0.2); scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffe6c0, 0.2); sun.position.set(4, 12, 8); scene.add(sun);
// Der Blickwinkel richtet sich nach der Breite: Auch im schmalen Hochformat sollen alle 4 Türen ins Bild passen.
const MIN_HFOV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(55 / 2)) * 4 / 3); // so breit wie 55° bei 4:3
function resize() {
  const r = view.getBoundingClientRect();
  if (!r.width || !r.height) return;
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height;
  const needed = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(MIN_HFOV / 2) / camera.aspect));
  camera.fov = Math.min(80, Math.max(55, needed));
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
new ResizeObserver(resize).observe(view);

const BOX = new THREE.BoxGeometry(1, 1, 1);
let roomGroup = null;

// Blöcke als InstancedMesh pro Material
function blocks(list, mat) {
  const m = new THREE.InstancedMesh(BOX, mat, Math.max(1, list.length));
  const o = new THREE.Object3D();
  list.forEach(([x, y, z], i) => { o.position.set(x, y + 0.5, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.count = list.length;
  return m;
}
function plane(w, h, mat, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); m.rotation.y = ry; return m;
}
function barsMesh(w, h) {
  const g = new THREE.Group();
  for (let x = -w / 2 + 0.25; x < w / 2; x += 0.5) { const b = new THREE.Mesh(BOX, MAT.bars); b.scale.set(0.1, h, 0.1); b.position.set(x, h / 2, 0); g.add(b); }
  for (const y of [0.6, h - 0.6]) { const b = new THREE.Mesh(BOX, MAT.bars); b.scale.set(w, 0.1, 0.1); b.position.set(0, y, 0); g.add(b); }
  return g;
}
function doorMesh(text, color, bgCanvas = CANV.wood) {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const panel = plane(3, 4, new THREE.MeshLambertMaterial({
    map: labelTexture(text, 300, 400, bgCanvas, color, false, 56),
  }), 1.5, 2, 0);
  pivot.add(panel);
  pivot.position.set(-1.5, 0, 0);
  g.add(pivot);
  g.userData.pivot = pivot;
  g.userData.openDirection = 1;
  return g;
}
function torch(x, z, ry, theme) {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(BOX, MAT.wood); stick.scale.set(0.15, 0.6, 0.15); g.add(stick);
  const fl = new THREE.Mesh(BOX, flameMat(theme.flame)); fl.scale.set(0.2, 0.2, 0.2); fl.position.y = 0.4; g.add(fl);
  g.position.set(x, 3, z); g.rotation.z = ry * 0.3;
  const light = new THREE.PointLight(theme.light, 1.15, 10); light.position.set(x, 3.6, z);
  light.userData.base = 1.15 * (theme.power || 1);
  return [g, light];
}
function chain(x, z, length = 2.4) {
  const g = new THREE.Group();
  const link = new THREE.TorusGeometry(0.11, 0.035, 6, 8);
  for (let i = 0; i < length * 2; i++) {
    const ring = new THREE.Mesh(link, MAT.bars);
    ring.position.y = 6.4 - i * 0.24;
    ring.rotation.x = i % 2 ? Math.PI / 2 : 0;
    g.add(ring);
  }
  g.position.set(x, 0, z);
  return g;
}
function hangingLamp(x, z, theme) {
  const g = new THREE.Group();
  const cap = new THREE.Mesh(BOX, MAT.bars); cap.scale.set(0.35, 0.12, 0.35); cap.position.y = 3.45; g.add(cap);
  const glow = new THREE.Mesh(BOX, flameMat(theme.flame)); glow.scale.set(0.22, 0.3, 0.22); glow.position.y = 3.1; g.add(glow);
  const light = new THREE.PointLight(theme.light, 0.95, 9);
  light.position.set(x, 3.1, z);
  light.userData.base = 0.95 * (theme.power || 1);
  g.position.set(x, 0, z);
  g.userData.light = light;
  return [g, light];
}
// Deko am Rand des Raums (nur Optik, blockiert nichts Wichtiges)
function addProps(grp, type) {
  const spots = shuffle([[-7.6, -5], [-7.6, -1.5], [-7.6, 1.5], [-7.6, 5], [7.6, -5], [7.6, -1.5], [7.6, 1.5], [7.6, 5]]).slice(0, 4 + Math.floor(Math.random() * 3));
  for (const [x, z] of spots) {
    const g = new THREE.Group();
    if (type === 'crystals' || type === 'iceSpikes') {
      const mat = type === 'crystals' ? MAT.crystal : MAT.iceSpike;
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(BOX, mat); const h = rnd(0.8, 2.2);
        c.scale.set(0.3, h, 0.3); c.position.set(rnd(-0.3, 0.3), h / 2, rnd(-0.3, 0.3)); c.rotation.set(rnd(-0.3, 0.3), rnd(0, 1), rnd(-0.3, 0.3)); g.add(c);
      }
    } else if (type === 'kelp') {
      for (let i = 0; i < 2; i++) {
        const h = 2 + Math.floor(Math.random() * 3), ox = rnd(-0.3, 0.3), oz = rnd(-0.3, 0.3);
        for (let y = 0; y < h; y++) { const k = new THREE.Mesh(BOX, MAT.kelp); k.scale.set(0.25, 0.9, 0.25); k.position.set(ox + Math.sin(y) * 0.12, y * 0.9 + 0.45, oz); g.add(k); }
      }
    } else if (type === 'blossoms' || type === 'bushes') {
      const b = new THREE.Mesh(BOX, type === 'blossoms' ? MAT.blossom : MAT.leaves); b.position.y = 0.5; g.add(b);
      if (Math.random() < 0.5) { const t = new THREE.Mesh(BOX, type === 'blossoms' ? MAT.blossom : MAT.leaves); t.scale.setScalar(0.7); t.position.y = 1.35; g.add(t); }
    } else if (type === 'barrels' || type === 'crates') {
      const n = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) { const c = new THREE.Mesh(BOX, type === 'barrels' ? MAT.barrel : MAT.crate); c.scale.setScalar(0.85); c.position.set(0, 0.43 + i * 0.85, 0); c.rotation.y = rnd(-0.3, 0.3); g.add(c); }
    }
    g.position.set(x, 0, z);
    grp.add(g);
  }
}
// kind: 'question' | 'golden' | 'monster'
function buildRoom(kind, info) {
  if (roomGroup) { scene.remove(roomGroup); roomGroup.traverse(o => { if (o.geometry && o.geometry !== BOX) o.geometry.dispose(); if (o.material && o.material.map && o.material.userData.temp) { o.material.map.dispose(); o.material.dispose(); } }); }
  const grp = new THREE.Group();
  const themeName = pickTheme(kind); lastTheme = themeName;
  const T = THEMES[themeName];
  ambient.color.setHex(T.ambient[0]); ambient.intensity = T.ambient[1];
  scene.fog.color.setHex(T.fog); scene.background.setHex(T.fog);

  // Blöcke nach Textur sammeln
  const byMat = {};
  const put = (key, x, y, z) => (byMat[key] || (byMat[key] = [])).push([x, y, z]);
  const wallMat = (y, side) => y === 6 && T.top ? T.top : y === 0 && T.base ? T.base : side && T.side && y >= 1 && y <= 4 ? T.side : T.wall;
  for (let x = -8; x <= 8; x++) for (let z = -6; z <= 6; z++) put(T.lava && Math.abs(x) === 8 ? 'lava' : T.floor, x, -1, z);
  const openNorth = x => kind === 'question' ? DOORS.some(d => Math.abs(x - d) <= 1) : kind === 'golden' ? Math.abs(x) <= 1 : false;
  for (let x = -9; x <= 9; x++) for (let y = 0; y < 7; y++) if (!(y < 4 && openNorth(x))) put(wallMat(y, false), x, y, -7);
  for (let z = -7; z <= 7; z++) for (let y = 0; y < 7; y++) { put(wallMat(y, true), -9, y, z); put(wallMat(y, true), 9, y, z); }
  for (let x = -9; x <= 9; x++) for (let y = 0; y < 2; y++) if (Math.abs(x) > 1) put(T.base || T.wall, x, y, 7); // niedrige Südwand
  for (const key in byMat) grp.add(blocks(byMat[key], MAT[key]));

  if (T.carpet) {
    const c = plane(3, 13, MAT.carpetLong, 0, 0.01, 0); c.rotation.x = -Math.PI / 2; grp.add(c);
  }
  if (T.props) addProps(grp, T.props);
  if (T.banners) {
    for (const [x, ry] of [[-8.48, Math.PI / 2], [8.48, -Math.PI / 2]]) for (const [i, z] of [[0, -5], [1, 5]]) {
      const b = plane(1.4, 2.8, clothMat(T.banners[i]), x, 3.6, z, ry);
      grp.add(b);
      const stripe = plane(1.4, 0.3, clothMat(T.banners[1 - i]), x + Math.sign(-x) * 0.01, 4.4, z, ry);
      grp.add(stripe);
    }
  }

  const tmp = map => { const m = new THREE.MeshLambertMaterial({ map }); m.userData.temp = true; return m; };
  // Schild über den Türen
  const signText = kind === 'question' ? info.prompt : kind === 'golden' ? 'Die goldene Tür – das Ziel!' : info.signText;
  const sign = plane(15, 2.4, tmp(labelTexture(signText, 1500, 240, CANV.wood, kind === 'golden' ? '#ffd84a' : '#fff', true, 110)), 0, 5.4, ZN + 0.02);
  grp.add(sign);

  grp.userData.doors = [];
  if (kind === 'question') {
    DOORS.forEach((dx, i) => {
      const blocked = info.blocked.has(i);
      const door = doorMesh(info.answers[i], blocked ? '#888' : '#fff');
      door.position.set(dx, 0, -7);
      grp.add(door);
      grp.userData.doors[i] = door;
      if (blocked) { const b = barsMesh(3, 4); b.position.set(dx, 0, ZN + 0.05); grp.add(b); }
    });
  } else if (kind === 'golden') {
    const door = doorMesh('ZIEL', '#fff', CANV.gold);
    door.position.set(0, 0, -7);
    grp.add(door);
    grp.userData.doors[0] = door;
  }
  // Rücktür im Süden: dunkle Öffnung, ggf. Gitter
  grp.add(plane(3, 4, MAT.dark, 0, 2, 7.5, Math.PI));
  if (kind === 'monster') {
    const nextDoor = doorMesh('WEITER', '#fff');
    nextDoor.position.set(0, 0, 7);
    nextDoor.rotation.y = Math.PI;
    nextDoor.visible = false;
    grp.add(nextDoor);
    grp.userData.doors[0] = nextDoor;
    grp.userData.nextDoor = nextDoor;
    if (info.locked) { const b = barsMesh(3, 2.2); b.position.set(0, 0, ZS + 0.1); grp.add(b); grp.userData.backBars = b; }
  }
  // Fackeln
  for (const z of [-3, 3]) for (const [x, s] of [[-8.4, 1], [8.4, -1]]) { const [t, l] = torch(x, z, s, T); grp.add(t, l); }
  // Ketten und hängende Lampen sorgen für eine dunklere, bedrohlichere Silhouette.
  for (const x of [-6, 0, 6]) grp.add(chain(x, -6.85, x === 0 ? 1.8 : 2.4));
  for (const [x, s] of [[-8.3, 1], [8.3, -1]]) {
    const [lamp, light] = hangingLamp(x, 0, T);
    lamp.rotation.z = s * 0.08;
    grp.add(lamp, light);
  }
  scene.add(grp); roomGroup = grp;
}

// Weißes Licht vor dem Ritter, damit die Rüstung in jedem Raum grau-metallisch glänzt
const knightLight = new THREE.PointLight(0xffffff, 0.7, 4.5); scene.add(knightLight);

// ---------- Ritter ----------
function part(mat, sx, sy, sz, x, y, z, parent) {
  const m = new THREE.Mesh(BOX, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); parent.add(m); return m;
}
const knight = new THREE.Group();
const legL = new THREE.Group(), legR = new THREE.Group(), armL = new THREE.Group(), armR = new THREE.Group();
legL.position.set(-0.15, 0.75, 0); legR.position.set(0.15, 0.75, 0);
part(MAT.legs, 0.28, 0.75, 0.28, 0, -0.375, 0, legL); part(MAT.legs, 0.28, 0.75, 0.28, 0, -0.375, 0, legR);
part(MAT.tabard, 0.6, 0.75, 0.34, 0, 1.125, 0, knight);
part(MAT.gold, 0.15, 0.4, 0.02, 0, 1.15, 0.18, knight); part(MAT.gold, 0.35, 0.12, 0.02, 0, 1.22, 0.18, knight);
const head = part(MAT.iron, 0.52, 0.52, 0.52, 0, 1.76, 0, knight);
head.material = [MAT.iron, MAT.iron, MAT.iron, MAT.iron, MAT.helmet, MAT.iron]; // Visier vorne (+z)
part(MAT.plume, 0.1, 0.3, 0.4, 0, 2.15, -0.05, knight);
armL.position.set(-0.4, 1.45, 0); armR.position.set(0.4, 1.45, 0);
part(MAT.iron, 0.22, 0.72, 0.22, 0, -0.33, 0, armL); part(MAT.iron, 0.22, 0.72, 0.22, 0, -0.33, 0, armR);
const sword = new THREE.Group(); sword.position.set(0, -0.62, 0.1); armR.add(sword);
part(MAT.wood, 0.08, 0.25, 0.08, 0, 0, 0, sword);
part(MAT.gold, 0.08, 0.06, 0.35, 0, 0.12, 0, sword);
part(MAT.blade, 0.06, 0.08, 0.9, 0, 0.12, 0.6, sword); // Klinge zeigt nach vorn
// Helm-Front zeigt +z: Textur mit Visier vorne sichtbar
knight.add(legL, legR, armL, armR);
scene.add(knight);

// ---------- Monster ----------
const MONSTER_MATS = [MAT.monster, MAT.monster, MAT.monster, MAT.monster, MAT.monsterFace, MAT.monster]; // +z = Gesicht
function makeMonster() {
  const m = new THREE.Mesh(BOX, MONSTER_MATS); m.scale.setScalar(0.65);
  scene.add(m); return m;
}

// ---------- Partikel ----------
let particles = [];
function burst(x, y, z, mats, n = 16) {
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(BOX, mats[i % mats.length]); p.scale.setScalar(rnd(0.08, 0.16));
    p.position.set(x, y, z); scene.add(p);
    particles.push({ m: p, vx: rnd(-3, 3), vy: rnd(2, 6), vz: rnd(-3, 3), t: rnd(0.4, 0.8) });
  }
}

// ---------- Zustand ----------
let mode = 'menu'; // menu | room | monster | won
let G = null;
const player = { x: 0, z: 5, fx: 0, fz: -1, swing: 0, walk: 0, stepT: 0, bump: false };
let doorOpening = null;
const keys = {};
let target = null;
let toastT = 0;
let cameraPitch = 0.42;
let pointerStart = null;
let pausedAt = 0;      // > 0, solange die Beenden-Abfrage offen ist
let bubble = null;     // { t, m } Sprechblase über einem Monster

function setPrompt(t) { $('prompt').textContent = t; }
function toast(text, color, t = 1.6) { const el = $('toast'); el.textContent = text; el.style.color = color; el.classList.remove('hidden'); toastT = t; }
function showBubble(answer, monster) {
  const el = $('bubble'); el.replaceChildren();
  const bad = document.createElement('div'); bad.className = 'bad'; bad.textContent = 'Falsch!';
  const hint = document.createElement('div'); hint.textContent = 'Richtig wäre: ';
  const ans = document.createElement('span'); ans.className = 'ans'; ans.textContent = answer; hint.append(ans);
  el.append(bad, hint);
  bubble = { t: 4.5, m: monster };
}
function hideBubble() { bubble = null; $('bubble').classList.add('hidden'); }
function placeBubble() {
  if (!bubble || !G) return;
  if (bubble.m.dying) bubble.m = G.monsters.find(m => !m.dying);
  if (!bubble.m || bubble.t <= 0) return hideBubble();
  const v = new THREE.Vector3(bubble.m.x, bubble.m.mesh.position.y + 0.55, bubble.m.z).project(camera);
  const r = renderer.domElement.getBoundingClientRect(), el = $('bubble');
  el.classList.remove('hidden');
  const half = el.offsetWidth / 2 + 4;
  el.style.left = `${Math.max(half, Math.min(r.width - half, (v.x + 1) / 2 * r.width))}px`;
  el.style.top = `${Math.max(el.offsetHeight + 18, (1 - v.y) / 2 * r.height)}px`;
}
function openQuit() {
  if (pausedAt) return;
  pausedAt = performance.now(); target = null;
  for (const k in keys) keys[k] = false;
  $('quit').classList.remove('hidden');
}
function closeQuit(quit) {
  if (!pausedAt) return;
  $('quit').classList.add('hidden');
  const paused = performance.now() - pausedAt; pausedAt = 0;
  if (quit) showMenu(); else if (G) G.start += paused;
}
function fade() { const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 1; requestAnimationFrame(() => { f.style.transition = 'opacity .35s'; f.style.opacity = 0; }); }

function newQuestion() {
  if (G.idx >= G.total) { G.room = { golden: true, blocked: new Set() }; return; }
  G.room = { ...makeQuestion(pairsFor(G.dir), G.order[G.idx], G.dir), blocked: new Set() };
}
function showQuestionRoom() {
  const R = G.room;
  if (R.golden) { buildRoom('golden'); setPrompt('🏆 Ab durch die goldene Tür!'); }
  else { buildRoom('question', { ...R, prompt: `${G.idx + 1}/${G.total} · ${R.prompt}` }); setPrompt(R.prompt); }
}
function clearMonsters() { if (G) for (const m of G.monsters) scene.remove(m.mesh); }

function startGame(dir, count) {
  if (G) clearMonsters();
  G = { dir, total: count, order: shuffle([...pairsFor(dir)]).slice(0, count), idx: 0, errors: 0, start: performance.now(), end: 0, wrongDoor: -1, monsters: [] };
  newQuestion(); showQuestionRoom();
  mode = 'room';
  Object.assign(player, { x: 0, z: 5, fx: 0, fz: -1, swing: 0 });
  cameraPitch = 0.42;
  target = null;
  $('menu').classList.add('hidden'); $('end').classList.add('hidden');
  audio(); SFX.door(); fade();
}

function enterDoor(i) {
  if (doorOpening) return;
  const R = G.room;
  if (R.golden) return openDoor(0, win);
  openDoor(i, () => enterDoorAfterOpening(i));
}
function openDoor(i, onOpen) {
  const door = roomGroup && roomGroup.userData.doors && roomGroup.userData.doors[i];
  if (!door) return onOpen();
  cameraPitch = 0.35;
  doorOpening = { door, progress: 0, onOpen };
  SFX.door();
}
function enterDoorAfterOpening(i) {
  const R = G.room;
  fade();
  if (i === R.correct) {
    SFX.correct();
    G.idx++; newQuestion(); showQuestionRoom();
    Object.assign(player, { x: 0, z: 5.5, fx: 0, fz: -1 }); target = null;
    toast(G.idx >= G.total ? 'Die goldene Tür wartet!' : 'Richtig!', '#7f7', 1);
  } else {
    SFX.wrong();
    G.errors++; R.blocked.add(i); G.wrongDoor = i;
    G.monsters = [];
    const count = Math.min(G.errors, MAX_MONSTERS);
    for (let k = 0; k < count; k++) G.monsters.push({ mesh: makeMonster(), x: rnd(-7, 7), z: rnd(-5, 2), vx: 0, vz: 0, wander: 0, wa: 0, dash: 0, dashCd: rnd(1, 2), dying: 0, hop: rnd(0, 6) });
    mode = 'monster';
    buildRoom('monster', { signText: `Besiege ${count} Monster!`, locked: true });
    setPrompt(`⚔ Besiege ${count} Monster!`);
    Object.assign(player, { x: 0, z: 5.5, fx: 0, fz: -1 }); target = null;
    showBubble(R.answers[R.correct], G.monsters[0]);
  }
}
function leaveMonsterRoom() {
  if (doorOpening) return;
  openDoor(0, enterNextRoom);
}
function enterNextRoom() {
  fade(); clearMonsters(); G.monsters = []; hideBubble();
  G.idx++;
  mode = 'room';
  newQuestion(); showQuestionRoom();
  Object.assign(player, { x: 0, z: 5.5, fx: 0, fz: -1 }); target = null;
  toast(G.idx >= G.total ? 'Die goldene Tür wartet!' : 'Neue Frage!', '#7f7', 1);
}
function win() {
  SFX.win(); mode = 'won';
  G.end = performance.now();
  const ms = G.end - G.start, best = getBest(G.dir, G.total);
  const rec = best === null || ms < best;
  if (rec) setBest(G.dir, G.total, ms);
  $('endText').innerHTML = `Zeit: <b>${fmt(ms)}</b><br>Fehler: ${G.errors}<br>` +
    (rec ? '<span style="color:#ffd84a">★ NEUER REKORD! ★</span>' : `Bestzeit: ${fmt(best)}`);
  $('end').classList.remove('hidden');
}

// ---------- Update ----------
function update(dt) {
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.add('hidden');
  if (mode !== 'room' && mode !== 'monster') return;
  if (pausedAt) return;
  if (bubble) bubble.t -= dt;
  if (doorOpening) {
    doorOpening.progress += dt / 0.38;
    doorOpening.door.userData.pivot.rotation.y =
      doorOpening.door.userData.openDirection * Math.min(1, doorOpening.progress) * Math.PI / 2;
    if (doorOpening.progress >= 1) {
      const opening = doorOpening.onOpen;
      doorOpening = null;
      opening();
    }
    return;
  }

  const forwardInput = (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0);
  const rightInput = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  // Die Türen liegen immer im Norden; die Kamera bleibt ihnen gegenüber im Süden.
  let mx = rightInput;
  let mz = -forwardInput;
  if (mx || mz) target = null;
  else if (target) {
    const dx = target.x - player.x, dz = target.z - player.z, d = Math.hypot(dx, dz);
    if (d < 0.15) target = null; else { mx = dx / d; mz = dz / d; }
  }
  const len = Math.hypot(mx, mz);
  if (len) {
    mx /= len; mz /= len;
    player.x += mx * P_SPEED * dt; player.z += mz * P_SPEED * dt;
    player.fx = mx; player.fz = mz; player.walk += dt * 11;
    if ((player.stepT -= dt) <= 0) { player.stepT = 0.28; SFX.step(); }
  } else player.walk *= 0.8;
  player.x = Math.max(-XMAX + P_R, Math.min(XMAX - P_R, player.x));

  if (mode === 'room') {
    const R = G.room;
    let door = -1;
    if (R.golden) { if (Math.abs(player.x) < 1.2) door = 0; }
    else DOORS.forEach((dx, i) => { if (Math.abs(player.x - dx) < 1.2 && !R.blocked.has(i)) door = i; });
    if (door >= 0 && player.z < ZN + 0.1) return enterDoor(door);
    if (door < 0 && player.z < ZN + P_R) {
      player.z = ZN + P_R;
      if (mz < 0 && !player.bump) { SFX.blocked(); player.bump = true; }
    } else if (player.z > ZN + P_R + 0.2) player.bump = false;
    player.z = Math.min(ZS - P_R, player.z);
  } else {
    const alive = G.monsters.some(m => !m.dying);
    if (!alive && Math.abs(player.x) < 1.2 && player.z > ZS - 0.1) return leaveMonsterRoom();
    player.z = Math.max(ZN + P_R, Math.min(alive || Math.abs(player.x) >= 1.2 ? ZS - P_R : ZS + 1, player.z));
    updateMonsters(dt);
  }
  if (player.swing > 0) player.swing -= dt;
}

function updateMonsters(dt) {
  for (const m of G.monsters) {
    m.hop += dt * 9;
    if (m.dying) { m.dying -= dt; continue; }
    const dx = m.x - player.x, dz = m.z - player.z, d = Math.hypot(dx, dz) || 1;
    let tx, tz, speed;
    m.dashCd -= dt;
    if (m.dash > 0) { m.dash -= dt; speed = 8; tx = m.vx; tz = m.vz; }
    else if (d < 6) {
      const side = Math.sin(m.hop * 0.35) > 0 ? 1 : -1; // Haken schlagen
      tx = dx / d + (-dz / d) * side * 0.7; tz = dz / d + (dx / d) * side * 0.7;
      speed = 4.2;
      if (d < 2.6 && m.dashCd <= 0) { m.dash = 0.35; m.dashCd = rnd(1.2, 2.5); speed = 8; }
    } else {
      if ((m.wander -= dt) <= 0) { m.wander = rnd(0.6, 1.5); m.wa = rnd(0, Math.PI * 2); }
      tx = Math.cos(m.wa); tz = Math.sin(m.wa); speed = 1.5;
    }
    const pad = 1.6; // von den Wänden wegdrücken
    if (m.x < -XMAX + pad) tx += 1.2; if (m.x > XMAX - pad) tx -= 1.2;
    if (m.z < ZN + pad) tz += 1.2; if (m.z > ZS - pad) tz -= 1.2;
    const tl = Math.hypot(tx, tz) || 1, k = Math.min(1, dt * 6);
    m.vx += (tx / tl - m.vx) * k; m.vz += (tz / tl - m.vz) * k;
    const vl = Math.hypot(m.vx, m.vz) || 1;
    m.x += m.vx / vl * speed * dt; m.z += m.vz / vl * speed * dt;
    m.x = Math.max(-XMAX + 0.4, Math.min(XMAX - 0.4, m.x));
    m.z = Math.max(ZN + 0.4, Math.min(ZS - 0.4, m.z));
  }
}

function swing() {
  if ((mode !== 'room' && mode !== 'monster') || player.swing > 0) return;
  player.swing = 0.3; SFX.swing();
  if (mode !== 'monster') return;
  let killed = 0;
  for (const m of G.monsters) {
    if (m.dying) continue;
    const dx = m.x - player.x, dz = m.z - player.z, d = Math.hypot(dx, dz);
    if (d < 0.9 || (d < 2.1 && (dx * player.fx + dz * player.fz) / d > 0.35)) {
      m.dying = 0.35; killed++;
      burst(m.x, 0.5, m.z, [MAT.monster, MAT.monsterFace, MAT.iron]);
    }
  }
  if (killed) {
    SFX.hit();
    const left = G.monsters.filter(m => !m.dying).length;
    if (!left) {
      SFX.unlock(); toast('Tür offen – zurück nach unten!', '#ffd84a');
      setPrompt('✔ Alle besiegt – zurück durch die Tür hinter dir!');
      const b = roomGroup.userData.backBars; if (b) roomGroup.remove(b);
      const nextDoor = roomGroup.userData.nextDoor;
      if (nextDoor) nextDoor.visible = true;
    } else setPrompt(`⚔ Noch ${left} Monster!`);
  }
}

// ---------- Darstellung ----------
const camGoal = new THREE.Vector3(), camLook = new THREE.Vector3(), lookAt = new THREE.Vector3(0, 1.25, 0);
const TOUCH_PITCH = 0.34;
const probe = new THREE.Vector3(), toTop = new THREE.Vector3(), toFeet = new THREE.Vector3();
// Sucht die nächste Kameraposition hinter dem Ritter, bei der Schild + Türen (ganze Nordwand) und der Ritter ins Bild passen.
// Die Kamera zielt dabei auf die Winkelhalbierende zwischen Schild-Oberkante und den Füßen des Ritters.
function fitCamera(pitch, outPos, outLook) {
  const savedPos = camera.position.clone(), savedRot = camera.quaternion.clone();
  const px = player.x * 0.25;
  const pts = [[-7.6, 0, ZN], [7.6, 0, ZN], [-7.6, 6.7, ZN], [7.6, 6.7, ZN], [player.x, 0, player.z], [player.x, 2.3, player.z]];
  let d = 3.5;
  for (; d < 26; d += 0.25) {
    camera.position.set(px, 1.5 + Math.sin(pitch) * d, player.z + Math.cos(pitch) * d);
    toTop.set(0, 6.7, ZN).sub(camera.position).normalize();
    toFeet.set(player.x, 0, player.z).sub(camera.position).normalize();
    outLook.copy(toTop).add(toFeet).normalize().multiplyScalar(10).add(camera.position);
    camera.lookAt(outLook); camera.updateMatrixWorld();
    if (pts.every(([x, y, z]) => { probe.set(x, y, z).project(camera); return probe.z < 1 && Math.abs(probe.x) <= 0.95 && Math.abs(probe.y) <= 0.93; })) break;
  }
  outPos.copy(camera.position);
  camera.position.copy(savedPos); camera.quaternion.copy(savedRot); camera.updateMatrixWorld();
}

function render(dt) {
  // Ritter
  knight.position.set(player.x, 0, player.z);
  knightLight.position.set(player.x, 2.6, player.z + 1.6);
  const targetRot = Math.atan2(player.fx, player.fz);
  let dr = targetRot - knight.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
  knight.rotation.y += dr * Math.min(1, dt * 14);
  const sw = Math.sin(player.walk) * 0.7 * Math.min(1, Math.abs(player.walk) > 0.01 ? 1 : 0);
  legL.rotation.x = sw; legR.rotation.x = -sw; armL.rotation.x = -sw * 0.8;
  if (player.swing > 0) {
    const s = 1 - player.swing / 0.3;            // 0 → 1
    armR.rotation.x = -2.4 + s * 2.6;            // von oben nach vorn-unten
    armR.rotation.z = 0.3 - s * 0.6;
  } else { armR.rotation.x = sw * 0.8 - 0.3; armR.rotation.z = 0; }

  // Monster
  if (G) for (const m of G.monsters) {
    const s = m.dying ? Math.max(0.001, m.dying / 0.35) * 0.65 : 0.65;
    m.mesh.scale.setScalar(s);
    m.mesh.position.set(m.x, s / 2 + (m.dying ? 0 : Math.abs(Math.sin(m.hop)) * 0.35), m.z);
    m.mesh.rotation.y = Math.atan2(player.x - m.x, player.z - m.z); // schaut ängstlich zum Ritter
    m.mesh.visible = !(m.dying && m.dying <= 0);
  }
  // Partikel
  particles = particles.filter(p => {
    p.t -= dt; p.vy -= 14 * dt;
    p.m.position.x += p.vx * dt; p.m.position.y = Math.max(0.05, p.m.position.y + p.vy * dt); p.m.position.z += p.vz * dt;
    if (p.t <= 0) { scene.remove(p.m); return false; } return true;
  });
  // Fackeln und Lampen flackern.
  if (roomGroup) {
    roomGroup.children.forEach(o => { if (o.isPointLight) o.intensity = (o.userData.base || 1) * (0.85 + Math.random() * 0.35); });
  }

  // Minecraft-artige Third-Person-Kamera: immer südlich gegenüber den Türen.
  const k = Math.min(1, dt * 7);
  if (TOUCH && mode === 'room' && !doorOpening) {
    // Handy/Tablet im Frage-Raum: Kamera so nah wie möglich, aber Schild, alle Türen und Ritter müssen ins Bild.
    fitCamera(TOUCH_PITCH, camGoal, camLook);
    scene.fog.near = 26; scene.fog.far = 44; // Türen nicht im Nebel verlieren
  } else {
    // Hochformat: weiter weg, steiler und näher an der Raummitte.
    const narrow = Math.max(0, Math.min(1, (1.25 - camera.aspect) / 0.75)); // 0 = quer, 1 = schmal hoch
    const distance = (doorOpening ? 7.5 : 8.5) * (TOUCH ? 0.72 : 1) * (1 + narrow * 0.4);
    const pitch = cameraPitch - (TOUCH ? 0.1 : 0) + narrow * 0.15;
    scene.fog.near = 18 + narrow * 6; scene.fog.far = 34 + narrow * 6;
    const focus = doorOpening ? doorOpening.door.position : player;
    const cx = focus.x * (1 - narrow * 0.5);
    camGoal.set(cx, (doorOpening ? 2.5 : 1.5) + Math.sin(pitch) * distance, focus.z + Math.cos(pitch) * distance);
    camLook.set(cx, doorOpening ? 2.5 : 1.25, focus.z - narrow * 2);
  }
  camera.position.lerp(camGoal, k);
  lookAt.lerp(camLook, k);
  camera.lookAt(lookAt);
  renderer.render(scene, camera);
  placeBubble();
}

function setText(el, t) { if (el.textContent !== t) el.textContent = t; }
function hud() {
  const playing = mode === 'room' || mode === 'monster';
  setText($('muteBtn'), muted ? '🔇' : '🔊');
  $('pauseBtn').classList.toggle('hidden', !playing);
  $('swingBtn').classList.toggle('hidden', !TOUCH || mode !== 'monster' || !!pausedAt);
  $('time').classList.toggle('hidden', !playing);
  if (!playing) return;
  setText($('time'), `⏱ ${fmt((pausedAt || performance.now()) - G.start)}`);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); render(dt); hud();
  requestAnimationFrame(loop);
}

// ---------- Eingabe ----------
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (pausedAt) {
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyN') closeQuit(false);
    else if (e.code === 'Enter' || e.code === 'KeyJ') closeQuit(true);
    return;
  }
  keys[e.code] = true;
  if (e.code === 'Space' && !e.repeat) swing();
  if (e.code === 'KeyM') muted = !muted;
  if (e.code === 'Escape' && !e.repeat && (mode === 'room' || mode === 'monster')) openQuit();
  if (e.code === 'Enter' && (mode === 'menu' || mode === 'won')) mode === 'menu' ? $('startBtn').click() : showMenu();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// Maus/Touch: kurzer Klick setzt ein Laufziel.
const ray = new THREE.Raycaster(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function floorPoint(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(floorPlane, p) ? { x: p.x, z: Math.max(ZN - 0.5, p.z) } : null;
}
let pointerDown = false;
renderer.domElement.addEventListener('pointerdown', e => {
  if ((mode !== 'room' && mode !== 'monster') || pausedAt) return;
  pointerDown = true;
  pointerStart = { x: e.clientX, y: e.clientY, event: e, moved: false };
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', e => {
  if (!pointerDown || !pointerStart) return;
  const dx = e.clientX - pointerStart.x, dy = e.clientY - pointerStart.y;
  if (Math.hypot(dx, dy) >= 6) {
    pointerStart.moved = true;
    target = floorPoint(e);
  }
});
renderer.domElement.addEventListener('pointerup', () => {
  if (pointerDown && pointerStart && !pointerStart.moved) {
    const p = floorPoint(pointerStart.event);
    if (p) {
      const near = mode === 'monster' && G.monsters.some(m => !m.dying && Math.hypot(m.x - p.x, m.z - p.z) < 1.2 && Math.hypot(m.x - player.x, m.z - player.z) < 2.6);
      if (near) {
        const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz) || 1;
        player.fx = dx / d; player.fz = dz / d; swing();
      } else target = p;
    }
  }
  pointerDown = false;
  pointerStart = null;
});
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());

// Touch-Buttons: Ton, Pause, Schwert
$('muteBtn').addEventListener('click', e => { muted = !muted; e.currentTarget.blur(); });
$('pauseBtn').addEventListener('click', e => { if (mode === 'room' || mode === 'monster') openQuit(); e.currentTarget.blur(); });
$('swingBtn').addEventListener('pointerdown', e => {
  e.preventDefault();
  if (mode !== 'monster' || pausedAt) return;
  // Zielhilfe: zum nächsten Monster in Reichweite drehen, dann zuschlagen.
  let best = null, bd = 2.8;
  for (const m of G.monsters) { if (m.dying) continue; const d = Math.hypot(m.x - player.x, m.z - player.z); if (d < bd) { bd = d; best = m; } }
  if (best) { const d = bd || 1; player.fx = (best.x - player.x) / d; player.fz = (best.z - player.z) / d; }
  swing();
});
// App im Hintergrund (Anruf, Tab gewechselt): Spiel anhalten, Uhr stoppt.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (mode === 'room' || mode === 'monster') && G) openQuit();
});

// ---------- Menü ----------
let selDir = 'de-en', selCount = null;
function renderMenu() {
  const { pairs, status } = VOCAB[langOf(selDir)], N = pairs.length;
  $('vocabInfo').innerHTML = status === 'loading' ? 'Vokabeln werden geladen …'
    : status === 'error' ? '<span class="err">Vokabeln konnten nicht geladen werden.</span>'
      : N >= 4 ? `${N} Vokabeln geladen` : `<span class="err">Zu wenige Vokabeln (${N}) geladen – mindestens 4 nötig.</span>`;
  document.querySelectorAll('#menu [data-dir]').forEach(el => el.classList.toggle('sel', el.dataset.dir === selDir));
  const opts = N >= 4 ? countOptions(N) : [];
  if (!opts.some(o => o.n === selCount)) selCount = opts[0]?.n ?? null;
  $('countGroup').innerHTML = opts.map(o => `<div class="opt${o.n === selCount ? ' sel' : ''}" data-n="${o.n}"><span class="num">${o.label}</span> TÜREN</div>`).join('');
  const b = getBest(selDir, selCount);
  $('bestInfo').textContent = b === null ? 'Noch keine Bestzeit – sei die/der Erste!' : `🏆 Bestzeit: ${fmt(b)}`;
  $('startBtn').disabled = N < 4;
}
for (const id of ['dirGroup', 'dirGroupFr']) {
  $(id).addEventListener('click', e => { const d = e.target.closest('[data-dir]'); if (d) { selDir = d.dataset.dir; renderMenu(); } });
}
$('countGroup').addEventListener('click', e => { const d = e.target.closest('[data-n]'); if (d) { selCount = +d.dataset.n; renderMenu(); } });
$('startBtn').addEventListener('click', () => { if (pairsFor(selDir).length >= 4 && selCount) startGame(selDir, selCount); });
$('againBtn').addEventListener('click', showMenu);
$('quitNo').addEventListener('click', () => closeQuit(false));
$('quitYes').addEventListener('click', () => closeQuit(true));
function showMenu() { hideBubble(); mode = 'menu'; $('end').classList.add('hidden'); $('menu').classList.remove('hidden'); setPrompt(''); renderMenu(); }

// Start: Hintergrund-Raum für das Menü
buildRoom('golden'); setPrompt('');
camera.position.set(0, 7.5, 13);
resize(); renderMenu();
requestAnimationFrame(loop);
