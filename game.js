'use strict';
// ===== Vokabel-Burg 3D (Klötzchen-Stil, Three.js) =====
// Welt in Block-Einheiten. Innenraum: x ∈ [-8.5, 8.5], z ∈ [-6.5, 6.5]. Norden = -z.
const XMAX = 8.5, ZN = -6.5, ZS = 6.5;
const DOORS = [-6, -2, 2, 6];       // Türmitten (je 3 Blöcke breit, 4 hoch)
const P_R = 0.4, P_SPEED = 5.5;
const $ = id => document.getElementById(id);

// ---------- Vokabeln ----------
const { parsePairs, shuffle, fmt, countOptions, makeQuestion } = Logic;
const PAIRS = parsePairs(typeof vocabulary !== 'undefined' ? vocabulary : []);
const N = PAIRS.length;

// ---------- Hilfen ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const bestKey = (dir, count) => `vokabelburg-best-${dir}-${count}`;
const getBest = (dir, count) => { try { const v = localStorage.getItem(bestKey(dir, count)); return v ? +v : null; } catch { return null; } };
const setBest = (dir, count, ms) => { try { localStorage.setItem(bestKey(dir, count), String(ms)); } catch { /* Speicher nicht verfügbar */ } };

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
  wood: pixelCanvas(16, ['#7a5428', '#6e4a22', '#845c2c'], 31),
  gold: pixelCanvas(16, ['#ffd84a', '#f5c518', '#ffe680', '#e0ac00'], 43),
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
MAT.blade = new THREE.MeshLambertMaterial({ color: 0x5ee8e0, emissive: 0x0a3a38 });
MAT.flame = new THREE.MeshBasicMaterial({ color: 0xffc030 });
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
    g.font = `bold ${size}px "Courier New", monospace`;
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
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080910);
scene.fog = new THREE.Fog(0x080910, 18, 34);
const camera = new THREE.PerspectiveCamera(55, 4 / 3, 0.1, 100);
scene.add(new THREE.AmbientLight(0xffffff, 0.28));
const sun = new THREE.DirectionalLight(0xffe6c0, 0.3); sun.position.set(4, 12, 8); scene.add(sun);
function resize() { const r = view.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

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
    map: labelTexture(text, 300, 400, bgCanvas, color, true, 56),
  }), 1.5, 2, 0);
  pivot.add(panel);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), MAT.gold);
  knob.position.set(2.55, 2, 0.12);
  pivot.add(knob);
  pivot.position.set(-1.5, 0, 0);
  g.add(pivot);
  g.userData.pivot = pivot;
  return g;
}
function torch(x, z, ry) {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(BOX, MAT.wood); stick.scale.set(0.15, 0.6, 0.15); g.add(stick);
  const fl = new THREE.Mesh(BOX, MAT.flame); fl.scale.set(0.2, 0.2, 0.2); fl.position.y = 0.4; g.add(fl);
  g.position.set(x, 3, z); g.rotation.z = ry * 0.3;
  const light = new THREE.PointLight(0xffa040, 0.8, 9); light.position.set(x, 3.6, z);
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
function hangingLamp(x, z) {
  const g = new THREE.Group();
  const cap = new THREE.Mesh(BOX, MAT.bars); cap.scale.set(0.35, 0.12, 0.35); cap.position.y = 3.45; g.add(cap);
  const glow = new THREE.Mesh(BOX, MAT.flame); glow.scale.set(0.22, 0.3, 0.22); glow.position.y = 3.1; g.add(glow);
  const light = new THREE.PointLight(0xff8a35, 0.65, 8);
  light.position.set(0, 3.1, 0);
  g.position.set(x, 0, z);
  g.userData.light = light;
  return [g, light];
}
function spider(x, z, angle) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), MAT.dark);
  body.scale.set(1.25, 0.7, 1); body.position.y = 0.2; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), MAT.dark);
  head.position.set(0, 0.2, 0.2); g.add(head);
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const leg = new THREE.Mesh(BOX, MAT.dark);
    leg.scale.set(0.06, 0.04, 0.42);
    leg.position.set(side * (0.12 + i * 0.035), 0.12, (i - 1.5) * 0.11);
    leg.rotation.y = side * (0.55 + i * 0.08);
    g.add(leg);
  }
  const eye = new THREE.Mesh(BOX, MAT.flame);
  eye.scale.set(0.025, 0.025, 0.025);
  eye.position.set(-0.06, 0.24, 0.29); g.add(eye);
  const eye2 = eye.clone();
  eye2.position.x = 0.06; g.add(eye2);
  g.position.set(x, 0, z);
  g.rotation.y = angle;
  g.userData = { angle, speed: 0.35, phase: x + z };
  return g;
}

// kind: 'question' | 'golden' | 'monster'
function buildRoom(kind, info) {
  if (roomGroup) { scene.remove(roomGroup); roomGroup.traverse(o => { if (o.geometry && o.geometry !== BOX) o.geometry.dispose(); if (o.material && o.material.map && o.material.userData.temp) { o.material.map.dispose(); o.material.dispose(); } }); }
  const grp = new THREE.Group();
  grp.userData.spiders = [];
  const floor = [], walls = [];
  for (let x = -8; x <= 8; x++) for (let z = -6; z <= 6; z++) floor.push([x, -1, z]);
  const openNorth = x => kind === 'question' ? DOORS.some(d => Math.abs(x - d) <= 1) : kind === 'golden' ? Math.abs(x) <= 1 : false;
  for (let x = -9; x <= 9; x++) for (let y = 0; y < 7; y++) if (!(y < 4 && openNorth(x))) walls.push([x, y, -7]);
  for (let z = -7; z <= 7; z++) for (let y = 0; y < 7; y++) { walls.push([-9, y, z]); walls.push([9, y, z]); }
  for (let x = -9; x <= 9; x++) for (let y = 0; y < 2; y++) if (Math.abs(x) > 1) walls.push([x, y, 7]); // niedrige Südwand
  grp.add(blocks(floor, kind === 'monster' ? MAT.cobble : MAT.planks));
  grp.add(blocks(walls, MAT.stone));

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
  for (const z of [-3, 3]) for (const [x, s] of [[-8.4, 1], [8.4, -1]]) { const [t, l] = torch(x, z, s); grp.add(t, l); }
  // Ketten und hängende Lampen sorgen für eine dunklere, bedrohlichere Silhouette.
  for (const x of [-6, 0, 6]) grp.add(chain(x, -6.85, x === 0 ? 1.8 : 2.4));
  for (const x of [-4.5, 4.5]) { const [lamp, light] = hangingLamp(x, 0); grp.add(lamp, light); }
  const spiderPositions = kind === 'golden'
    ? [[-5, 2, 0.3], [5, -2, 2.5]]
    : [[-6, 1, 0.2], [4, -2, 2.7], [-2, 3, 1.5]];
  for (const [x, z, angle] of spiderPositions) {
    const crawler = spider(x, z, angle);
    grp.userData.spiders.push(crawler);
    grp.add(crawler);
  }
  scene.add(grp); roomGroup = grp;
}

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

function setPrompt(t) { $('prompt').textContent = t; }
function toast(text, color, t = 1.6) { const el = $('toast'); el.textContent = text; el.style.color = color; el.classList.remove('hidden'); toastT = t; }
function fade() { const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 1; requestAnimationFrame(() => { f.style.transition = 'opacity .35s'; f.style.opacity = 0; }); }

function newQuestion() {
  if (G.idx >= G.total) { G.room = { golden: true, blocked: new Set() }; return; }
  G.room = { ...makeQuestion(PAIRS, G.order[G.idx], G.dir), blocked: new Set() };
}
function showQuestionRoom() {
  const R = G.room;
  if (R.golden) { buildRoom('golden'); setPrompt('🏆 Ab durch die goldene Tür!'); }
  else { buildRoom('question', R); setPrompt(R.prompt); }
}
function clearMonsters() { if (G) for (const m of G.monsters) scene.remove(m.mesh); }

function startGame(dir, count) {
  if (G) clearMonsters();
  G = { dir, total: count, order: shuffle([...PAIRS]).slice(0, count), idx: 0, errors: 0, start: performance.now(), end: 0, wrongDoor: -1, monsters: [] };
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
    for (let k = 0; k < G.errors; k++) G.monsters.push({ mesh: makeMonster(), x: rnd(-7, 7), z: rnd(-5, 2), vx: 0, vz: 0, wander: 0, wa: 0, dash: 0, dashCd: rnd(1, 2), dying: 0, hop: rnd(0, 6) });
    mode = 'monster';
    buildRoom('monster', { signText: `Besiege ${G.errors} Monster!`, locked: true });
    setPrompt(`⚔ Besiege ${G.errors} Monster!`);
    Object.assign(player, { x: 0, z: 5.5, fx: 0, fz: -1 }); target = null;
    toast(`Falsch! Richtig wäre: ${R.answers[R.correct]}`, '#f77', 3);
  }
}
function leaveMonsterRoom() {
  if (doorOpening) return;
  openDoor(0, enterNextRoom);
}
function enterNextRoom() {
  fade(); clearMonsters(); G.monsters = [];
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
  if (doorOpening) {
    doorOpening.progress += dt / 0.38;
    doorOpening.door.userData.pivot.rotation.y = -Math.min(1, doorOpening.progress) * Math.PI / 2;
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
function render(dt) {
  // Ritter
  knight.position.set(player.x, 0, player.z);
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
    roomGroup.children.forEach(o => { if (o.isPointLight) o.intensity = 0.62 + Math.random() * 0.3; });
    for (const crawler of roomGroup.userData.spiders || []) {
      const motion = crawler.userData;
      motion.angle += Math.sin(performance.now() * 0.001 + motion.phase) * dt * 0.35;
      crawler.position.x += Math.sin(motion.angle) * motion.speed * dt;
      crawler.position.z += Math.cos(motion.angle) * motion.speed * dt;
      if (crawler.position.x < -7.2 || crawler.position.x > 7.2) {
        crawler.position.x = Math.max(-7.2, Math.min(7.2, crawler.position.x));
        motion.angle = Math.PI - motion.angle;
      }
      if (crawler.position.z < -5.8 || crawler.position.z > 5.8) {
        crawler.position.z = Math.max(-5.8, Math.min(5.8, crawler.position.z));
        motion.angle = -motion.angle;
      }
      crawler.position.y = 0.03 + Math.sin(performance.now() * 0.006 + motion.phase) * 0.015;
      crawler.rotation.y = motion.angle;
    }
  }

  // Minecraft-artige Third-Person-Kamera: immer südlich gegenüber den Türen.
  const distance = doorOpening ? 7.5 : 8.5;
  const horizontal = Math.cos(cameraPitch) * distance;
  const focus = doorOpening ? doorOpening.door.position : player;
  const cx = focus.x;
  const cz = focus.z + horizontal;
  const cy = (doorOpening ? 2.5 : 1.5) + Math.sin(cameraPitch) * distance;
  camera.position.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 7));
  camera.lookAt(focus.x, doorOpening ? 2.5 : 1.25, focus.z);
  renderer.render(scene, camera);
}

function hud() {
  if (!G || mode === 'menu') { $('hudLeft').textContent = 'Vokabel-Burg'; $('hudRight').textContent = muted ? '🔇' : ''; return; }
  const t = (mode === 'won' ? G.end : performance.now()) - G.start;
  $('hudLeft').textContent = `Tür ${Math.min(G.idx + 1, G.total)}/${G.total} · Fehler ${G.errors}`;
  $('hudRight').textContent = `${muted ? '🔇 ' : ''}⏱ ${fmt(t)}`;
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
  keys[e.code] = true;
  if (e.code === 'Space' && !e.repeat) swing();
  if (e.code === 'KeyM') muted = !muted;
  if (e.code === 'Escape' && !e.repeat && (mode === 'room' || mode === 'monster')) {
    if (confirm('Spiel wirklich beenden?')) showMenu();
  }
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
  if (mode !== 'room' && mode !== 'monster') return;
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

// ---------- Menü ----------
let selDir = 'de-en', selCount = null;
function renderMenu() {
  $('vocabInfo').innerHTML = N >= 4 ? `${N} Vokabeln geladen` : `<span class="err">Zu wenige Vokabeln (${N}) in vocabulary-access-3.js – mindestens 4 nötig.</span>`;
  document.querySelectorAll('#dirGroup .opt').forEach(el => el.classList.toggle('sel', el.dataset.dir === selDir));
  const opts = countOptions(N);
  if (!opts.some(o => o.n === selCount)) selCount = opts[0].n;
  $('countGroup').innerHTML = opts.map(o => `<div class="opt${o.n === selCount ? ' sel' : ''}" data-n="${o.n}">${o.label} TÜREN</div>`).join('');
  const b = getBest(selDir, selCount);
  $('bestInfo').textContent = b === null ? 'Noch keine Bestzeit – sei die/der Erste!' : `🏆 Bestzeit: ${fmt(b)}`;
  $('startBtn').disabled = N < 4;
}
$('dirGroup').addEventListener('click', e => { const d = e.target.closest('[data-dir]'); if (d) { selDir = d.dataset.dir; renderMenu(); } });
$('countGroup').addEventListener('click', e => { const d = e.target.closest('[data-n]'); if (d) { selCount = +d.dataset.n; renderMenu(); } });
$('startBtn').addEventListener('click', () => { if (N >= 4) startGame(selDir, selCount); });
$('againBtn').addEventListener('click', showMenu);
function showMenu() { mode = 'menu'; $('end').classList.add('hidden'); $('menu').classList.remove('hidden'); setPrompt(''); renderMenu(); }

// Start: Hintergrund-Raum für das Menü
buildRoom('golden'); setPrompt('');
camera.position.set(0, 7.5, 13);
resize(); renderMenu();
requestAnimationFrame(loop);
