'use strict';
// ===== Vokabel-Burg =====
const W = 960, H = 720;
const SIGN_H = 60, TOP = 150, BOT = 650, LEFT = 40, RIGHT = 920;
const DOOR_W = 180, MID = W / 2;
const P_R = 18, P_SPEED = 240;
const doorX = i => LEFT + (RIGHT - LEFT) * (i + 0.5) / 4;

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);

// ---------- Vokabeln ----------
const PAIRS = [];
if (typeof vocabulary !== 'undefined' && Array.isArray(vocabulary)) {
  for (let i = 0; i + 1 < vocabulary.length; i += 2) {
    const en = String(vocabulary[i]).trim(), de = String(vocabulary[i + 1]).trim();
    if (en && de) PAIRS.push({ en, de });
  }
}
const N = PAIRS.length;

// ---------- Hilfen ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmt = ms => { const s = ms / 1000, m = Math.floor(s / 60); return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
const bestKey = (dir, count) => `vokabelburg-best-${dir}-${count}`;
const getBest = (dir, count) => { try { const v = localStorage.getItem(bestKey(dir, count)); return v ? +v : null; } catch { return null; } };
const setBest = (dir, count, ms) => { try { localStorage.setItem(bestKey(dir, count), String(ms)); } catch {} };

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
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? 0.5 : 0.14, 'square', 0.1, 0, i * 0.13)),
};

// ---------- Texturen (vorgerendert, Klötzchen-Look) ----------
function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function tex(w, h, px, colors, seed, extra) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), r = seeded(seed);
  for (let y = 0; y < h; y += px) for (let x = 0; x < w; x += px) {
    g.fillStyle = colors[Math.floor(r() * colors.length)]; g.fillRect(x, y, px, px);
  }
  if (extra) extra(g, r);
  return ctx.createPattern(c, 'repeat');
}
const PAT = {
  stone: tex(40, 40, 5, ['#7d7d7d', '#737373', '#868686', '#6a6a6a', '#8f8f8f'], 7, g => {
    g.fillStyle = '#4e4e4e'; g.fillRect(0, 0, 40, 3); g.fillRect(0, 20, 40, 3); g.fillRect(0, 0, 3, 20); g.fillRect(20, 20, 3, 20);
  }),
  planks: tex(80, 40, 5, ['#a0783f', '#9a7239', '#a67f45', '#8f6a34'], 11, g => {
    g.fillStyle = '#6e4f22'; g.fillRect(0, 0, 80, 3); g.fillRect(0, 20, 80, 3); g.fillRect(0, 0, 3, 20); g.fillRect(40, 20, 3, 20);
  }),
  cobble: tex(40, 40, 5, ['#5a5a5a', '#4d4d4d', '#666', '#444', '#3c3c3c'], 23),
  door: tex(40, 40, 5, ['#7a5428', '#6e4a22', '#845c2c'], 31, g => { g.fillStyle = '#4b3215'; g.fillRect(0, 0, 3, 40); }),
  gold: tex(40, 40, 5, ['#ffd84a', '#f5c518', '#ffe680', '#e0ac00'], 43),
};

// ---------- Zustand ----------
let mode = 'menu'; // menu | room | monster | won
let G = null;
const player = { x: MID, y: BOT - 40, fx: 0, fy: -1, swing: 0, walk: 0 };
const keys = {};
let target = null;
let particles = [];
let msg = null; // {text, t}

function newRoom() {
  if (G.idx >= G.total) { G.room = { golden: true, blocked: new Set() }; return; }
  const q = G.order[G.idx];
  const [qk, ak] = G.dir === 'de-en' ? ['de', 'en'] : ['en', 'de'];
  const correct = q[ak];
  const pool = shuffle([...new Set(PAIRS.map(p => p[ak]))].filter(a => a !== correct)).slice(0, 3);
  const answers = shuffle([correct, ...pool]);
  G.room = { prompt: q[qk], answers, correct: answers.indexOf(correct), blocked: new Set() };
}

function startGame(dir, count) {
  G = { dir, total: count, order: shuffle([...PAIRS]).slice(0, count), idx: 0, errors: 0, start: performance.now(), end: 0, wrongDoor: -1, monsters: [] };
  newRoom();
  mode = 'room';
  Object.assign(player, { x: MID, y: BOT - 40, fx: 0, fy: -1, swing: 0 });
  target = null; particles = [];
  $('menu').classList.add('hidden'); $('end').classList.add('hidden');
  audio(); SFX.door();
}

function enterDoor(i) {
  const R = G.room;
  if (R.golden) return win();
  if (i === R.correct) {
    SFX.door(); SFX.correct();
    G.idx++; newRoom();
    Object.assign(player, { x: MID, y: BOT - 40 }); target = null;
    flash(G.idx >= G.total ? 'Die goldene Tür wartet!' : 'Richtig!', '#7f7');
  } else {
    SFX.door(); SFX.wrong();
    G.errors++; R.blocked.add(i); G.wrongDoor = i;
    G.monsters = [];
    for (let k = 0; k < G.errors; k++) G.monsters.push({ x: rnd(LEFT + 60, RIGHT - 60), y: rnd(TOP + 40, BOT - 200), vx: 0, vy: 0, wander: 0, dash: 0, dashCd: rnd(1, 2), dying: 0, hop: rnd(0, 6) });
    mode = 'monster';
    Object.assign(player, { x: MID, y: BOT - 40 }); target = null;
    flash(`Falsch! Richtig wäre: ${R.answers[R.correct]}`, '#f77', 3);
  }
}

function leaveMonsterRoom() {
  SFX.door(); mode = 'room';
  Object.assign(player, { x: doorX(G.wrongDoor), y: TOP + 50, fx: 0, fy: 1 }); target = null;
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

function flash(text, color, t = 1.5) { msg = { text, color, t }; }

// ---------- Update ----------
function update(dt) {
  if (mode !== 'room' && mode !== 'monster') return;
  if (msg && (msg.t -= dt) <= 0) msg = null;

  // Bewegung
  let mx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  let my = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
  if (mx || my) target = null;
  else if (target) {
    const dx = target.x - player.x, dy = target.y - player.y, d = Math.hypot(dx, dy);
    if (d < 6) target = null; else { mx = dx / d; my = dy / d; }
  }
  const len = Math.hypot(mx, my);
  if (len) {
    mx /= len; my /= len;
    player.x += mx * P_SPEED * dt; player.y += my * P_SPEED * dt;
    player.fx = mx; player.fy = my; player.walk += dt * 10;
  }
  player.x = Math.max(LEFT + P_R, Math.min(RIGHT - P_R, player.x));

  if (mode === 'room') {
    const R = G.room;
    let door = -1;
    if (R.golden) { if (Math.abs(player.x - MID) < 70) door = 0; }
    else for (let i = 0; i < 4; i++) if (Math.abs(player.x - doorX(i)) < DOOR_W / 2 - 12 && !R.blocked.has(i)) door = i;
    if (door >= 0 && player.y < TOP + 8) return enterDoor(door);
    if (player.y < TOP + P_R) {
      if (door < 0 && player.y < TOP + P_R - 1 && len && my < 0 && !player._bump) { SFX.blocked(); player._bump = true; }
      if (door < 0) player.y = TOP + P_R;
    } else player._bump = false;
    player.y = Math.min(BOT - P_R, player.y);
  } else {
    const alive = G.monsters.filter(m => !m.dying).length;
    if (!alive && Math.abs(player.x - MID) < 50 && player.y > BOT - 10) return leaveMonsterRoom();
    player.y = Math.max(TOP + P_R, Math.min(alive ? BOT - P_R : BOT + 10, player.y));
    updateMonsters(dt);
  }

  if (player.swing > 0) player.swing -= dt;
  particles = particles.filter(p => (p.t -= dt) > 0);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt; }
}

function updateMonsters(dt) {
  for (const m of G.monsters) {
    m.hop += dt * 8;
    if (m.dying) { m.dying -= dt; continue; }
    const dx = m.x - player.x, dy = m.y - player.y, d = Math.hypot(dx, dy) || 1;
    let tx, ty, speed;
    m.dashCd -= dt;
    if (m.dash > 0) { m.dash -= dt; speed = 330; tx = m.vx; ty = m.vy; }
    else if (d < 260) {
      // weg vom Ritter, mit Haken zur Seite
      const side = Math.sin(m.hop * 0.4) > 0 ? 1 : -1;
      tx = dx / d + (-dy / d) * side * 0.7; ty = dy / d + (dx / d) * side * 0.7;
      speed = 175;
      if (d < 110 && m.dashCd <= 0) { m.dash = 0.35; m.dashCd = rnd(1.2, 2.5); speed = 330; }
    } else {
      if ((m.wander -= dt) <= 0) { m.wander = rnd(0.6, 1.5); m.wa = rnd(0, Math.PI * 2); }
      tx = Math.cos(m.wa); ty = Math.sin(m.wa); speed = 60;
    }
    // Wände: nach innen drücken, damit sie nicht ewig festkleben
    const pad = 70;
    if (m.x < LEFT + pad) tx += 1.2; if (m.x > RIGHT - pad) tx -= 1.2;
    if (m.y < TOP + pad) ty += 1.2; if (m.y > BOT - pad) ty -= 1.2;
    const tl = Math.hypot(tx, ty) || 1;
    const k = Math.min(1, dt * 6);
    m.vx += (tx / tl - m.vx) * k; m.vy += (ty / tl - m.vy) * k;
    const vl = Math.hypot(m.vx, m.vy) || 1;
    m.x += m.vx / vl * speed * dt; m.y += m.vy / vl * speed * dt;
    m.x = Math.max(LEFT + 16, Math.min(RIGHT - 16, m.x));
    m.y = Math.max(TOP + 16, Math.min(BOT - 16, m.y));
  }
}

function swing() {
  if ((mode !== 'room' && mode !== 'monster') || player.swing > 0) return;
  player.swing = 0.25; SFX.swing();
  if (mode !== 'monster') return;
  let killed = 0;
  for (const m of G.monsters) {
    if (m.dying) continue;
    const dx = m.x - player.x, dy = m.y - player.y, d = Math.hypot(dx, dy);
    if (d < 40 || (d < 85 && (dx * player.fx + dy * player.fy) / d > 0.35)) {
      m.dying = 0.35; killed++;
      for (let i = 0; i < 14; i++) particles.push({ x: m.x, y: m.y, vx: rnd(-160, 160), vy: rnd(-260, -40), t: rnd(0.3, 0.7), c: ['#a24bd6', '#6a1f99', '#fff'][i % 3] });
    }
  }
  if (killed) {
    SFX.hit();
    if (!G.monsters.some(m => !m.dying)) { SFX.unlock(); flash('Tür offen – zurück!', '#ffd84a'); }
  }
}

// ---------- Zeichnen ----------
function wrapText(text, maxW, font) {
  ctx.font = font;
  const words = text.split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function fitLines(text, maxW, maxH, size, minSize, weight = 'bold') {
  for (let s = size; s >= minSize; s--) {
    const font = `${weight} ${s}px "Courier New", monospace`;
    const lines = wrapText(text, maxW, font);
    if (lines.length * s * 1.15 <= maxH && lines.every(l => ctx.measureText(l).width <= maxW)) return { lines, s, font };
  }
  const font = `${weight} ${minSize}px "Courier New", monospace`;
  return { lines: wrapText(text, maxW, font), s: minSize, font };
}
function drawLines(text, cx, cy, maxW, maxH, size, minSize, color) {
  const { lines, s, font } = fitLines(text, maxW, maxH, size, minSize);
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lh = s * 1.15, y0 = cy - (lines.length - 1) * lh / 2;
  lines.forEach((l, i) => {
    ctx.fillStyle = '#000'; ctx.fillText(l, cx + 2, y0 + i * lh + 2);
    ctx.fillStyle = color; ctx.fillText(l, cx, y0 + i * lh);
  });
}

function drawRoom() {
  const monster = mode === 'monster';
  ctx.fillStyle = PAT.stone; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = monster ? PAT.cobble : PAT.planks; ctx.fillRect(LEFT, TOP, RIGHT - LEFT, BOT - TOP);
  // Schatten unter der Nordwand
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(LEFT, TOP, RIGHT - LEFT, 12);
  // Fackeln
  for (const x of [LEFT + 4, RIGHT - 14]) for (const y of [260, 480]) {
    ctx.fillStyle = '#5a3a1a'; ctx.fillRect(x, y, 10, 26);
    ctx.fillStyle = Math.random() < 0.5 ? '#ffb020' : '#ffd84a'; ctx.fillRect(x - 1, y - 10, 12, 12);
  }

  if (monster) {
    // Nordwand ohne Türen, Rücktür unten
    const alive = G.monsters.some(m => !m.dying);
    drawSign(alive ? `Besiege ${G.monsters.filter(m => !m.dying).length} Monster!` : 'Geschafft – ab durch die Tür unten!', '#fff');
    drawBackDoor(!alive);
  } else {
    const R = G.room;
    if (R.golden) {
      drawSign('Die goldene Tür – das Ziel!', '#ffd84a');
      drawDoor(MID, 260, null, 'gold');
    } else {
      drawSign(R.prompt, '#fff');
      for (let i = 0; i < 4; i++) drawDoor(doorX(i), DOOR_W, R.answers[i], R.blocked.has(i) ? 'blocked' : 'wood');
    }
    drawBackDoor(true);
  }
}
function drawSign(text, color) {
  ctx.fillStyle = '#3b2a14'; ctx.fillRect(0, 0, W, SIGN_H);
  ctx.fillStyle = '#5c4320'; ctx.fillRect(4, 4, W - 8, SIGN_H - 8);
  drawLines(text, MID, SIGN_H / 2 + 1, W - 40, SIGN_H - 10, 30, 14, color);
}
function drawDoor(cx, w, label, kind) {
  const x = cx - w / 2, y = SIGN_H + 4, h = TOP - y;
  ctx.fillStyle = '#2a2a2a'; ctx.fillRect(x - 6, y - 4, w + 12, h + 4); // Rahmen
  ctx.fillStyle = kind === 'gold' ? PAT.gold : PAT.door; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = kind === 'gold' ? '#8a6a00' : '#c9a227'; ctx.fillRect(cx + w / 2 - 16, y + h / 2, 7, 7); // Griff
  if (kind === 'gold') { drawLines('★ ZIEL ★', cx, y + h / 2, w - 20, h - 10, 30, 14, '#fff'); return; }
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
  drawLines(label, cx, y + h / 2, w - 20, h - 16, 20, 10, kind === 'blocked' ? '#999' : '#fff');
  if (kind === 'blocked') {
    ctx.fillStyle = '#3d3d3d';
    for (let bx = x + 12; bx < x + w; bx += 26) ctx.fillRect(bx, y, 6, h);
    ctx.fillStyle = 'rgba(200,30,30,.8)'; ctx.fillRect(x, y + h / 2 - 3, w, 6);
  }
}
function drawBackDoor(open) {
  const w = 100, x = MID - w / 2, y = BOT;
  ctx.fillStyle = '#2a2a2a'; ctx.fillRect(x - 6, y, w + 12, H - y);
  ctx.fillStyle = '#0c0c0c'; ctx.fillRect(x, y, w, H - y);
  if (open) {
    // offener Türflügel
    ctx.fillStyle = PAT.door; ctx.fillRect(x - 6, y + 4, 14, H - y - 4);
  } else {
    ctx.fillStyle = '#555';
    for (let bx = x + 8; bx < x + w; bx += 20) ctx.fillRect(bx, y, 6, H - y);
  }
}

function drawKnight() {
  const { x, y } = player;
  const step = Math.sin(player.walk) * 4;
  const px = Math.round(x), py = Math.round(y);
  // Schatten
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(px - 16, py + 18, 32, 6);
  // Schwert hinter dem Körper, wenn nach oben geschaut wird
  const up = player.fy < -0.5;
  if (up) drawSword(px, py);
  // Beine
  ctx.fillStyle = '#4a4a55'; ctx.fillRect(px - 10, py + 4 + step, 8, 16); ctx.fillRect(px + 2, py + 4 - step, 8, 16);
  ctx.fillStyle = '#2b2b30'; ctx.fillRect(px - 10, py + 16 + step, 8, 4); ctx.fillRect(px + 2, py + 16 - step, 8, 4);
  // Körper (Rüstung + Wappenrock)
  ctx.fillStyle = '#c8c8c8'; ctx.fillRect(px - 13, py - 16, 26, 22);
  ctx.fillStyle = '#2b5fb3'; ctx.fillRect(px - 7, py - 14, 14, 20);
  ctx.fillStyle = '#ffd84a'; ctx.fillRect(px - 2, py - 10, 4, 10); ctx.fillRect(px - 5, py - 7, 10, 3);
  // Arme
  ctx.fillStyle = '#a8a8a8'; ctx.fillRect(px - 19, py - 15 - step / 2, 6, 18); ctx.fillRect(px + 13, py - 15 + step / 2, 6, 18);
  // Helm
  ctx.fillStyle = '#b0b0b0'; ctx.fillRect(px - 12, py - 40, 24, 24);
  ctx.fillStyle = '#8a8a8a'; ctx.fillRect(px - 12, py - 40, 24, 5);
  ctx.fillStyle = '#d33'; ctx.fillRect(px - 3, py - 48, 6, 9); // Federbusch
  if (!up) {
    ctx.fillStyle = '#111';
    const ox = Math.round(player.fx * 4);
    ctx.fillRect(px - 9 + ox, py - 30, 18, 4); ctx.fillRect(px - 1 + ox, py - 30, 2, 10);
    drawSword(px, py);
  }
}
function drawSword(px, py) {
  const s = player.swing > 0 ? 1 - player.swing / 0.25 : -1;
  const base = Math.atan2(player.fy, player.fx);
  const ang = s >= 0 ? base - 1.2 + s * 2.4 : base + 0.6;
  const hx = px + Math.cos(base) * 14, hy = py - 6 + Math.sin(base) * 10;
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
  ctx.fillStyle = '#6b4a20'; ctx.fillRect(0, -3, 10, 6);
  ctx.fillStyle = '#ffd84a'; ctx.fillRect(9, -8, 4, 16);
  ctx.fillStyle = '#5ee8e0'; ctx.fillRect(13, -4, 34, 8); // Diamant-Klinge
  ctx.fillStyle = '#b8fff9'; ctx.fillRect(13, -4, 34, 3);
  ctx.restore();
  if (s >= 0) {
    ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - s)})`; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(hx, hy, 50, base - 1.2, base - 1.2 + s * 2.4); ctx.stroke();
  }
}
function drawMonster(m) {
  const scale = m.dying ? Math.max(0, m.dying / 0.35) : 1;
  const bob = Math.abs(Math.sin(m.hop)) * 6;
  const s = 26 * scale, x = m.x - s / 2, y = m.y - s / 2 - bob * scale;
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(m.x - 12 * scale, m.y + 12, 24 * scale, 5);
  if (scale <= 0) return;
  ctx.fillStyle = '#7d2fb0'; ctx.fillRect(x, y, s, s);
  ctx.fillStyle = '#a24bd6'; ctx.fillRect(x + 3 * scale, y + 3 * scale, s - 6 * scale, s - 10 * scale);
  // Augen schauen zum Ritter (ängstlich)
  const lx = Math.sign(player.x - m.x) * 2 * scale;
  ctx.fillStyle = '#fff'; ctx.fillRect(x + 4 * scale, y + 6 * scale, 7 * scale, 7 * scale); ctx.fillRect(x + 15 * scale, y + 6 * scale, 7 * scale, 7 * scale);
  ctx.fillStyle = '#000'; ctx.fillRect(x + 6 * scale + lx, y + 8 * scale, 3 * scale, 3 * scale); ctx.fillRect(x + 17 * scale + lx, y + 8 * scale, 3 * scale, 3 * scale);
  ctx.fillStyle = '#3a0f55'; ctx.fillRect(x + 9 * scale, y + 17 * scale, 8 * scale, 3 * scale);
}

function draw() {
  if (!G) { ctx.fillStyle = PAT.stone; ctx.fillRect(0, 0, W, H); return; }
  drawRoom();
  if (mode === 'monster') for (const m of G.monsters) drawMonster(m);
  drawKnight();
  for (const p of particles) { ctx.fillStyle = p.c; ctx.fillRect(p.x - 3, p.y - 3, 6, 6); }
  if (msg) {
    ctx.globalAlpha = Math.min(1, msg.t * 2);
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(80, 330, W - 160, 60);
    drawLines(msg.text, MID, 360, W - 200, 54, 26, 12, msg.color);
    ctx.globalAlpha = 1;
  }
  if (muted) { ctx.font = 'bold 16px monospace'; ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.fillText('🔇', W - 50, TOP + 24); }
}

function hud() {
  if (!G || mode === 'menu') { $('hudLeft').textContent = 'Vokabel-Burg'; $('hudRight').textContent = ''; return; }
  const t = (mode === 'won' ? G.end : performance.now()) - G.start;
  $('hudLeft').textContent = `Tür ${Math.min(G.idx + 1, G.total)}/${G.total} · Fehler ${G.errors}`;
  $('hudRight').textContent = `⏱ ${fmt(t)}`;
}

// ---------- Loop ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); draw(); hud();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------- Eingabe ----------
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Space' && !e.repeat) swing();
  if (e.code === 'KeyM') muted = !muted;
  if (e.code === 'Escape' && mode !== 'menu') showMenu();
  if (e.code === 'Enter' && (mode === 'menu' || mode === 'won')) mode === 'menu' ? $('startBtn').click() : showMenu();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
let pointerDown = false;
cv.addEventListener('pointerdown', e => {
  if (mode !== 'room' && mode !== 'monster') return;
  const p = canvasPos(e);
  const near = mode === 'monster' && G.monsters.some(m => !m.dying && Math.hypot(m.x - p.x, m.y - p.y) < 50 && Math.hypot(m.x - player.x, m.y - player.y) < 110);
  if (near) {
    const dx = p.x - player.x, dy = p.y - player.y, d = Math.hypot(dx, dy) || 1;
    player.fx = dx / d; player.fy = dy / d; swing();
  } else { pointerDown = true; target = p; }
});
cv.addEventListener('pointermove', e => { if (pointerDown) target = canvasPos(e); });
addEventListener('pointerup', () => { pointerDown = false; });

// ---------- Menü ----------
let selDir = 'de-en', selCount = null;
function countOptions() {
  const opts = (N >= 50 ? [10, 20, 50] : [10, 20]).filter(n => n < N);
  return [...opts.map(n => ({ n, label: String(n) })), { n: N, label: `ALLE (${N})` }];
}
function renderMenu() {
  $('vocabInfo').innerHTML = N >= 4 ? `${N} Vokabeln geladen` : `<span class="err">Zu wenige Vokabeln (${N}) in vocabulary-access-3.js – mindestens 4 nötig.</span>`;
  document.querySelectorAll('#dirGroup .opt').forEach(el => el.classList.toggle('sel', el.dataset.dir === selDir));
  const opts = countOptions();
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
function showMenu() { mode = 'menu'; $('end').classList.add('hidden'); $('menu').classList.remove('hidden'); renderMenu(); }
renderMenu();
