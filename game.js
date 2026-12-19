'use strict';

/* Hedgerow: an original maze-chase game.
 * Sections: constants, themes, maze, sound, music, state, movement, hunters, rules, drawing, input, loop. */

// ---------- Constants ----------
const COLS = 19, ROWS = 21;          // corridors sit on odd coordinates
const T = 32;                        // logical pixels per tile
const DEN = { x: 9, y: 9 };
const START = { x: 9, y: 15 };
const FLOWERS = [[1, 3], [17, 3], [1, 17], [17, 17]];
const UP = { x: 0, y: -1 }, DOWN = { x: 0, y: 1 }, LEFT = { x: -1, y: 0 }, RIGHT = { x: 1, y: 0 };
const DIRS = [UP, LEFT, DOWN, RIGHT];
const EXTRA_LIFE_EVERY = 10000;
const MAX_APPLES = 3;

const HUNTERS = [
  { kind: 'fox', wait: 1 },     // follows you directly
  { kind: 'owl', wait: 4 },     // flies for the junction ahead of you
  { kind: 'badger', wait: 8 },  // guards the berries you want next
  { kind: 'weasel', wait: 12 }, // bursts of speed, then a rest
];

const $ = id => document.getElementById(id);
const key = (x, y) => y * COLS + x;
const rand = n => Math.floor(Math.random() * n);
const opposite = (a, b) => a && b && a.x === -b.x && a.y === -b.y;

// ---------- Themes ----------
// "ui" colours become CSS variables; the rest are used on the canvas.
const THEMES = {
  moonlit: {
    name: 'Moonlit',
    ui: { night: '#101a2b', soil: '#1b2740', moon: '#f3ecd2', dim: '#9fb0c4', berry: '#ff6f7d', onberry: '#2a0d14', line: '#3b4d70', hover: '#263656' },
    shadow: '#0c1424', hedge: '#24573f', top: '#2f6d4b', leaves: ['#3d8258', '#4d9867', '#1d4a36'],
    petal: '#e4e2ff', halo: 'rgb(220 225 255 / .14)', apple: '#b8dc5a', dust: 'rgb(190 200 215 / .7)',
  },
  autumn: {
    name: 'Autumn',
    ui: { night: '#1f1418', soil: '#33222a', moon: '#fbe9d0', dim: '#c9a994', berry: '#ffcf5a', onberry: '#33200a', line: '#664653', hover: '#453039' },
    shadow: '#170d11', hedge: '#8a3522', top: '#a84a26', leaves: ['#c9682c', '#dd9138', '#6f2820'],
    petal: '#ffe3ea', halo: 'rgb(255 225 215 / .14)', apple: '#b8dc5a', dust: 'rgb(225 205 190 / .7)',
  },
  winter: {
    name: 'Winter',
    ui: { night: '#1d2b3a', soil: '#2b3e52', moon: '#f4f9fc', dim: '#aec3d3', berry: '#ff7f9d', onberry: '#360c1a', line: '#4f6a84', hover: '#37506a' },
    shadow: '#17232f', hedge: '#7fa3b8', top: '#dcebf2', leaves: ['#ffffff', '#b9d3e0', '#5f8a94'],
    petal: '#ffe9a6', halo: 'rgb(255 240 190 / .16)', apple: '#b8dc5a', dust: 'rgb(220 232 240 / .7)',
  },
  spring: {
    name: 'Spring',
    ui: { night: '#f6efd9', soil: '#e6d6ac', moon: '#2d3320', dim: '#5f6548', berry: '#c22f48', onberry: '#ffffff', line: '#b09c67', hover: '#dac893' },
    shadow: '#c0ab78', hedge: '#4b8a3c', top: '#65a64c', leaves: ['#80bf5c', '#f3a9c4', '#3d7533'],
    petal: '#8a6fd6', halo: 'rgb(138 111 214 / .2)', apple: '#5d9c2c', dust: 'rgb(110 100 80 / .6)',
  },
};
let theme = THEMES.moonlit;

const recall = (name, fallback) => {
  try { return localStorage.getItem(`hedgerow.${name}`) || fallback; } catch { return fallback; }
};
const remember = (name, value) => {
  try { localStorage.setItem(`hedgerow.${name}`, value); } catch { /* storage unavailable */ }
};

// ---------- Maze ----------
// Named mazes are always the same: a seed, a preference for certain directions, and extra gaps.
const ringOf = (x, y) => Math.min(x, y, COLS - 1 - x, ROWS - 1 - y);
const MAZES = {
  random: { name: 'New nightly' },
  winding: { name: 'Winding', seed: 48271193, gaps: 1, prefer: () => 1 },
  terraces: { name: 'Terraces', seed: 90210477, gaps: 5, prefer: d => (d.x ? 9 : 1) },
  columns: { name: 'Columns', seed: 31337421, gaps: 5, prefer: d => (d.y ? 9 : 1) },
  rings: {
    name: 'Rings', seed: 77145209, gaps: 6,
    prefer: (d, x, y) => (ringOf(x, y) === ringOf(x + d.x * 2, y + d.y * 2) ? 40 : 1),
  },
  meadow: { name: 'Meadow', seed: 12984733, gaps: 30, prefer: () => 1 },
};
let mazeId = 'random';

function seededRandom(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}
let open = [];       // open[key] is true for corridor tiles
const isOpen = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && open[key(x, y)];

/** Builds a mirror-symmetric, fully connected maze with no dead ends. */
function buildMaze({ seed, gaps = 7, prefer = () => 1 } = {}) {
  const random = seed ? seededRandom(seed) : Math.random;
  const pick = n => Math.floor(random() * n);
  open = new Array(COLS * ROWS).fill(false);
  const inside = (x, y) => x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1;
  const carve = (x, y) => { open[key(x, y)] = true; open[key(COLS - 1 - x, y)] = true; };
  const middle = (COLS - 1) / 2;

  // Depth-first carve of the left half; every carve is mirrored.
  const seen = new Set([key(1, 1)]);
  const stack = [[1, 1]];
  carve(1, 1);
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter(d => {
      const nx = x + d.x * 2, ny = y + d.y * 2;
      return inside(nx, ny) && nx <= middle && !seen.has(key(nx, ny));
    });
    if (!options.length) { stack.pop(); continue; }
    const weights = options.map(o => prefer(o, x, y));
    let roll = random() * weights.reduce((a, b) => a + b);
    const d = options.find((_, i) => (roll -= weights[i]) < 0) || options[0];
    const nx = x + d.x * 2, ny = y + d.y * 2;
    carve(x + d.x, y + d.y);
    carve(nx, ny);
    seen.add(key(nx, ny));
    stack.push([nx, ny]);
  }

  const closedLinks = (x, y) => DIRS.filter(d => inside(x + d.x * 2, y + d.y * 2) && !isOpen(x + d.x, y + d.y));
  const openRandomLink = (x, y) => {
    const links = closedLinks(x, y);
    if (links.length) { const d = links[pick(links.length)]; carve(x + d.x, y + d.y); }
  };
  for (let y = 1; y < ROWS; y += 2)
    for (let x = 1; x <= middle; x += 2)
      if (DIRS.filter(d => isOpen(x + d.x, y + d.y)).length < 2) openRandomLink(x, y);
  for (let i = 0; i < gaps; i++) openRandomLink(1 + 2 * pick(5), 1 + 2 * pick(10));
}

/** Breadth-first distance from a tile to every other tile. */
function distancesFrom(x, y) {
  const dist = new Array(COLS * ROWS).fill(Infinity);
  dist[key(x, y)] = 0;
  const queue = [[x, y]];
  for (let i = 0; i < queue.length; i++) {
    const [cx, cy] = queue[i];
    for (const d of DIRS) {
      const nx = cx + d.x, ny = cy + d.y;
      if (isOpen(nx, ny) && dist[key(nx, ny)] === Infinity) {
        dist[key(nx, ny)] = dist[key(cx, cy)] + 1;
        queue.push([nx, ny]);
      }
    }
  }
  return dist;
}

// ---------- Sound ----------
let audio = null, muted = false;
function tone(from, to, length, type = 'triangle', volume = 0.08, delay = 0) {
  if (muted || !audio) return;
  const t = audio.currentTime + delay;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length);
}
function wakeAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audio && Ctx) audio = new Ctx();
  if (audio && audio.state === 'suspended') audio.resume();
}
const sounds = {
  berry: () => tone(520 + rand(5) * 40, 700, 0.05, 'sine', 0.06),
  flower: () => [330, 415, 494, 659].forEach((f, i) => tone(f, f * 1.02, 0.18, 'triangle', 0.08, i * 0.06)),
  bump: () => { tone(180, 90, 0.15, 'square', 0.06); tone(600, 1100, 0.15, 'sine', 0.08, 0.08); },
  apple: () => tone(300, 140, 0.16, 'sine', 0.12),
  caught: () => [392, 311, 233].forEach((f, i) => tone(f, f * 0.85, 0.28, 'triangle', 0.1, i * 0.2)),
  clear: () => [392, 494, 440, 587, 784].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.09, i * 0.11)),
};

// ---------- Music ----------
// Each night gets a newly composed loop: four chords, a plucked pattern, bouncing bass, light drums and a melody.
const SCALE = [67, 69, 72, 74, 76, 79, 81, 84];   // C major pentatonic, as MIDI notes
const CHORDS = [[48, 52, 55], [53, 57, 60], [55, 59, 62], [57, 60, 64], [52, 55, 59]];
const PLUCKS = [[0, 2, 1, 2, 0, 2, 1, 2], [0, 1, 2, 1, 0, 1, 2, 1], [0, 1, 2, 0, 1, 2, 1, 2]];
const music = { on: true, bus: null, volume: 0, step: 0, next: 0, song: null };
try { music.on = localStorage.getItem('hedgerow.music') !== 'off'; } catch { /* storage unavailable */ }

function composeSong() {
  let note = 2 + rand(3);
  const bar = () => Array.from({ length: 8 }, (_, i) => {
    if (Math.random() > (i % 2 ? 0.5 : 0.85)) return null;
    note = Math.max(0, Math.min(SCALE.length - 1, note + rand(5) - 2));
    return SCALE[note];
  });
  const a = bar(), b = bar(), c = bar(), d = bar();
  const others = [1, 2, 3, 4].sort(() => Math.random() - 0.5);
  music.song = {
    chords: [0, others[0], others[1], others[2]].map(i => CHORDS[i]),
    melody: [a, b, a, c, a, b, d, c],
    pluck: PLUCKS[rand(PLUCKS.length)],
  };
  music.step = 0;
}

function musicNote(midi, time, length, type, volume) {
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
  osc.connect(gain).connect(music.bus);
  osc.start(time);
  osc.stop(time + length);
}

/** A short drum hit: a falling thump, or a burst of filtered noise. */
function drum(kind, time) {
  const gain = audio.createGain();
  const length = kind === 'kick' ? 0.13 : kind === 'snap' ? 0.1 : 0.035;
  gain.gain.setValueAtTime(kind === 'kick' ? 0.13 : kind === 'snap' ? 0.05 : 0.02, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
  gain.connect(music.bus);
  if (kind === 'kick') {
    const osc = audio.createOscillator();
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + length);
    osc.connect(gain);
    osc.start(time);
    osc.stop(time + length);
    return;
  }
  if (!music.noise) {
    music.noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.2), audio.sampleRate);
    const data = music.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const source = audio.createBufferSource(), filter = audio.createBiquadFilter();
  source.buffer = music.noise;
  filter.type = 'highpass';
  filter.frequency.value = kind === 'snap' ? 1800 : 7000;
  source.connect(filter).connect(gain);
  source.start(time);
  source.stop(time + length);
}

/** Called every frame: fades the music in or out and schedules notes slightly ahead. */
function updateMusic() {
  if (!audio || audio.state !== 'running' || !music.song) return;
  if (!music.bus) {
    music.bus = audio.createGain();
    music.bus.gain.value = 0;
    music.bus.connect(audio.destination);
  }
  const volume = music.on && !muted && (mode === 'ready' || mode === 'play') ? 1 : 0;
  if (volume !== music.volume) {
    music.volume = volume;
    music.bus.gain.setTargetAtTime(volume, audio.currentTime, 0.06);
  }
  if (!volume) return;

  const now = audio.currentTime;
  if (music.next < now) music.next = now + 0.03;
  const beat = 60 / (curl > 0 ? 176 : 138 + Math.min(20, level * 2)) / 2;   // eighth notes
  while (music.next < now + 0.15) {
    const { chords, melody, pluck } = music.song;
    const i = music.step % 8, barNo = Math.floor(music.step / 8) % melody.length;
    const chord = chords[barNo % 4], t = music.next;
    // Bass bounces between the root and the fifth, with a pickup into the next bar.
    if (i % 2 === 0) musicNote(chord[i % 4 ? 2 : 0] - 12, t, beat * 1.3, 'triangle', 0.08);
    else if (i === 7) musicNote(chord[1] - 12, t, beat * 0.9, 'triangle', 0.06);
    if (i % 4 === 0) drum('kick', t);
    else if (i % 4 === 2) drum('snap', t);
    else drum('hat', t);
    musicNote(chord[pluck[i]] + 12, t, beat * 0.9, 'sine', 0.03);
    if (melody[barNo][i]) musicNote(melody[barNo][i], t, beat * 1.4, 'triangle', 0.05);
    music.step = (music.step + 1) % 64;
    music.next += beat;
  }
}

// ---------- State ----------
let mode = 'title';   // title | ready | play | caught | clear | over | paused
let pausedFrom = 'play';
let modeTime = 0, clock = 0;
let score = 0, level = 1, lives = 3, apples = 2, best = 0, nextLife = EXTRA_LIFE_EVERY;
let berries = new Set(), flowers = new Set();
let player, hunters = [], apple = null, curl = 0, chain = 0, popups = [];
let playerDist = [];
try { best = Number(localStorage.getItem('hedgerow.best')) || 0; } catch { /* storage unavailable */ }

const makeMover = (x, y) => ({ cx: x, cy: y, t: 0, dir: null });
const posX = e => e.cx + (e.dir ? e.dir.x * e.t : 0);
const posY = e => e.cy + (e.dir ? e.dir.y * e.t : 0);

function newGame() {
  score = 0; level = 1; lives = 3; apples = 2; nextLife = EXTRA_LIFE_EVERY;
  startLevel();
}

function startLevel() {
  buildMaze(MAZES[mazeId]);
  composeSong();
  berries = new Set();
  flowers = new Set(FLOWERS.map(([x, y]) => key(x, y)));
  open.forEach((o, k) => {
    if (o && !flowers.has(k) && k !== key(DEN.x, DEN.y) && k !== key(START.x, START.y)) berries.add(k);
  });
  paintGarden();
  placeEveryone();
}

function placeEveryone() {
  player = { ...makeMover(START.x, START.y), want: null, face: RIGHT };
  hunters = HUNTERS.map(h => ({ ...makeMover(DEN.x, DEN.y), kind: h.kind, state: 'den', timer: h.wait, pace: 0 }));
  apple = null; curl = 0; chain = 0; popups = [];
  playerDist = distancesFrom(START.x, START.y);
  setMode('ready');
}

function setMode(next) {
  mode = next;
  modeTime = 0;
  updateOverlay();
  updateHud();
}

function addScore(points, x, y, label) {
  score += points;
  if (label) popups.push({ x, y, text: label, life: 1 });
  if (score >= nextLife) {
    nextLife += EXTRA_LIFE_EVERY;
    lives++;
    popups.push({ x: posX(player), y: posY(player) - 0.8, text: 'Extra life', life: 1.5 });
  }
  if (score > best) {
    best = score;
    try { localStorage.setItem('hedgerow.best', best); } catch { /* storage unavailable */ }
  }
  updateHud();
}

// ---------- Movement ----------
/** Moves e by dist tiles, calling choose(e) at each tile centre to set e.dir. */
function advance(e, dist, choose, arrive) {
  while (dist > 0) {
    if (!e.dir) {
      choose(e);
      if (!e.dir) return;
    }
    const left = 1 - e.t;
    if (dist < left) { e.t += dist; return; }
    dist -= left;
    e.cx += e.dir.x;
    e.cy += e.dir.y;
    e.t = 0;
    if (arrive && arrive(e)) return;
    choose(e);
    if (!e.dir) return;
  }
}

function turnAround(e) {
  e.cx += e.dir.x;
  e.cy += e.dir.y;
  e.t = 1 - e.t;
  e.dir = DIRS.find(d => opposite(d, e.dir));
}

function choosePlayerDir(p) {
  if (p.want && isOpen(p.cx + p.want.x, p.cy + p.want.y)) p.dir = p.want;
  else if (p.dir && !isOpen(p.cx + p.dir.x, p.cy + p.dir.y)) p.dir = null;
  if (p.dir) p.face = p.dir;
}

function playerArrived(p) {
  playerDist = distancesFrom(p.cx, p.cy);
  const k = key(p.cx, p.cy);
  if (berries.delete(k)) {
    sounds.berry();
    addScore(10);
  } else if (flowers.delete(k)) {
    sounds.flower();
    curl = Math.max(3, 7 - level * 0.4);
    chain = 0;
    addScore(50);
  }
  if (!berries.size && !flowers.size) {
    sounds.clear();
    setMode('clear');
    return true;
  }
  return false;
}

// ---------- Hunters ----------
function hunterTarget(h) {
  if (h.state === 'home') return DEN;
  if (apple && distancesFrom(apple.x, apple.y)[key(h.cx, h.cy)] <= 12) return apple;
  // Every so often the hunters lose the scent and wander.
  if (clock % 24 > 16 + Math.min(5, level)) return null;

  const me = { x: player.cx, y: player.cy };
  const near = playerDist[key(h.cx, h.cy)];
  if (h.kind === 'owl' && near > 3 && player.dir) {
    let { x, y } = me;
    for (let i = 0; i < 6 && isOpen(x + player.dir.x, y + player.dir.y); i++) { x += player.dir.x; y += player.dir.y; }
    return { x, y };
  }
  if (h.kind === 'badger' && near > 5) {
    let pick = null, pickDist = Infinity;
    for (const k of berries) if (playerDist[k] >= 4 && playerDist[k] < pickDist) { pick = k; pickDist = playerDist[k]; }
    if (pick !== null) return { x: pick % COLS, y: Math.floor(pick / COLS) };
  }
  if (h.kind === 'weasel' && near > 8 && Math.random() < 0.4) return null;
  return me;
}

function chooseHunterDir(h) {
  if (h.state === 'hunt' && apple && h.cx === apple.x && h.cy === apple.y) {
    if (!apple.bitten) { apple.bitten = true; apple.life = Math.min(apple.life, 2.5); }
    h.dir = null;
    return;
  }
  let options = DIRS.filter(d => isOpen(h.cx + d.x, h.cy + d.y));
  const onward = options.filter(d => !opposite(d, h.dir));
  if (h.state !== 'home' && onward.length) options = onward;

  const fleeing = h.state === 'hunt' && curl > 0;
  const target = fleeing ? null : hunterTarget(h);
  if (!fleeing && !target) { h.dir = options[rand(options.length)]; return; }
  const dist = fleeing ? playerDist : distancesFrom(target.x, target.y);
  const sign = fleeing ? -1 : 1;
  const cost = d => sign * dist[key(h.cx + d.x, h.cy + d.y)];
  h.dir = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

function hunterSpeed(h) {
  if (h.state === 'home') return 12;
  if (curl > 0) return 3.2;
  const base = Math.min(5.7, 3.5 + level * 0.3);
  if (h.kind !== 'weasel') return base;
  return h.pace % 4 < 2.6 ? base * 1.25 : 0.8;
}

function updateHunter(h, dt) {
  if (h.state === 'den') {
    h.timer -= dt;
    // Do not pop out right on top of the player, but do not wait forever either.
    if (h.timer <= 0 && (playerDist[key(DEN.x, DEN.y)] > 3 || h.timer < -4)) { h.state = 'hunt'; h.dir = null; h.t = 0; }
    return;
  }
  h.pace += dt;
  advance(h, hunterSpeed(h) * dt, chooseHunterDir, e => {
    if (e.state === 'home' && e.cx === DEN.x && e.cy === DEN.y) {
      e.state = 'den'; e.timer = 3; e.dir = null;
      return true;
    }
    return false;
  });
}

// ---------- Rules ----------
function dropApple() {
  if (mode !== 'play' || apples < 1 || apple) return;
  apples--;
  apple = { x: player.cx, y: player.cy, life: 6, bitten: false };
  sounds.apple();
  updateHud();
}

function checkContacts() {
  for (const h of hunters) {
    if (h.state !== 'hunt') continue;
    if (Math.hypot(posX(h) - posX(player), posY(h) - posY(player)) > 0.7) continue;
    if (curl > 0) {
      chain++;
      const points = 150 * chain;
      sounds.bump();
      addScore(points, posX(h), posY(h), `+${points}`);
      h.state = 'home';
      if (h.cx === DEN.x && h.cy === DEN.y && !h.t) { h.state = 'den'; h.timer = 3; h.dir = null; }
    } else {
      lives--;
      sounds.caught();
      setMode('caught');
      return;
    }
  }
}

function update(dt) {
  modeTime += dt;
  popups = popups.filter(p => (p.life -= dt) > 0);
  if (mode === 'ready' && modeTime > 1.6) setMode('play');
  else if (mode === 'caught' && modeTime > 1.5) {
    if (lives > 0) placeEveryone(); else setMode('over');
  } else if (mode === 'clear' && modeTime > 1.8) {
    level++;
    apples = Math.min(MAX_APPLES, apples + 1);
    startLevel();
  }
  if (mode !== 'play') return;

  clock += dt;
  curl = Math.max(0, curl - dt);
  if (apple && (apple.life -= dt) <= 0) apple = null;

  if (player.dir && opposite(player.want, player.dir)) { turnAround(player); player.face = player.dir; }
  advance(player, (curl > 0 ? 7 : 6) * dt, choosePlayerDir, playerArrived);
  if (mode !== 'play') return;
  for (const h of hunters) updateHunter(h, dt);
  checkContacts();
}

// ---------- Drawing ----------
const canvas = $('board'), ctx = canvas.getContext('2d');
const garden = document.createElement('canvas');
let scale = 1;

function resize() {
  const stage = $('stage');
  const fit = Math.min(stage.clientWidth / (COLS * T), stage.clientHeight / (ROWS * T));
  const cssW = Math.max(1, Math.floor(COLS * T * fit)), cssH = Math.max(1, Math.floor(ROWS * T * fit));
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  scale = canvas.width / (COLS * T);
  paintGarden();
}

/** Pre-renders soil and hedges; they only change per level or on resize. */
function paintGarden() {
  garden.width = canvas.width;
  garden.height = canvas.height;
  const g = garden.getContext('2d');
  g.scale(scale, scale);
  g.fillStyle = theme.ui.soil;
  g.fillRect(0, 0, COLS * T, ROWS * T);

  // Seeded noise keeps the leaves in place across resizes.
  let seed = 7;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const hedge = (width, colour, dy) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.beginPath();
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (isOpen(x, y)) continue;
      const px = (x + 0.5) * T, py = (y + 0.5) * T + dy;
      g.moveTo(px, py); g.lineTo(px + 0.01, py);
      if (x + 1 < COLS && !isOpen(x + 1, y)) { g.moveTo(px, py); g.lineTo(px + T, py); }
      if (y + 1 < ROWS && !isOpen(x, y + 1)) { g.moveTo(px, py); g.lineTo(px, py + T); }
    }
    g.stroke();
  };
  hedge(23, theme.shadow, 4);
  hedge(22, theme.hedge, 0);
  hedge(14, theme.top, -2);

  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (isOpen(x, y)) continue;
    for (let i = 0; i < 7; i++) {
      g.fillStyle = theme.leaves[Math.floor(noise() * 3)];
      g.beginPath();
      g.ellipse((x + 0.5) * T + (noise() - 0.5) * 18, (y + 0.5) * T + (noise() - 0.5) * 18, 3.6, 1.8, noise() * Math.PI, 0, 7);
      g.fill();
    }
  }
  // The burrow the hunters come from.
  g.fillStyle = '#3a2f3a';
  ellipse(g, (DEN.x + 0.5) * T, (DEN.y + 0.5) * T, 15, 12);
  g.fillStyle = '#0a0e18';
  ellipse(g, (DEN.x + 0.5) * T, (DEN.y + 0.5) * T + 1, 11, 8);
}

function ellipse(g, x, y, rx, ry = rx) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}
function polygon(...points) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fill();
}
function spikes(count, inner, outer, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < count * 2; i++) {
    const a = (i / (count * 2)) * Math.PI * 2, r = i % 2 ? inner : outer;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

function drawItems(time) {
  for (const k of berries) {
    const x = (k % COLS + 0.5) * T, y = (Math.floor(k / COLS) + 0.5) * T;
    ctx.fillStyle = theme.ui.berry;
    ellipse(ctx, x, y + 1, 3.2);
    ctx.fillStyle = theme.leaves[0];
    ellipse(ctx, x + 1.4, y - 2.8, 2, 1);
  }
  for (const k of flowers) {
    ctx.save();
    ctx.translate((k % COLS + 0.5) * T, (Math.floor(k / COLS) + 0.5) * T);
    ctx.fillStyle = theme.halo;
    ellipse(ctx, 0, 0, 15 + Math.sin(time * 3) * 2);
    ctx.rotate(time * 0.4);
    ctx.fillStyle = theme.petal;
    for (let i = 0; i < 5; i++) { ctx.rotate(Math.PI * 2 / 5); ellipse(ctx, 0, -6, 3.6, 5.4); }
    ctx.fillStyle = '#f7cf63';
    ellipse(ctx, 0, 0, 3.2);
    ctx.restore();
  }
  if (apple) {
    const x = (apple.x + 0.5) * T, y = (apple.y + 0.5) * T;
    ctx.fillStyle = theme.apple;
    ellipse(ctx, x - 3, y + 1, 6, 7);
    ellipse(ctx, x + 3, y + 1, 6, 7);
    ctx.fillStyle = '#6b4a35';
    ctx.fillRect(x - 1, y - 10, 2, 6);
  }
}

function drawPlayer(time) {
  ctx.save();
  ctx.translate((posX(player) + 0.5) * T, (posY(player) + 0.5) * T);
  if (mode === 'caught') {
    const s = Math.max(0, 1 - modeTime / 1.2);
    ctx.scale(s, s);
    ctx.rotate(modeTime * 6);
  }
  if (curl > 0) {
    // Flashes in the last moments as a warning.
    const bright = curl > 1.6 || Math.floor(curl * 8) % 2;
    ctx.fillStyle = theme.halo;
    ellipse(ctx, 0, 0, 19);
    if (bright) ellipse(ctx, 0, 0, 19);
    ctx.rotate(time * 14);
    spikes(12, 9, 15, bright ? '#f3ecd2' : '#a8794f');
    spikes(9, 5, 10, '#7a5336');
  } else {
    const f = player.face;
    if (f === LEFT) ctx.scale(-1, 1);
    else if (f !== RIGHT) ctx.rotate(f === UP ? -Math.PI / 2 : Math.PI / 2);
    const step = player.dir && mode === 'play' ? Math.sin(time * 22) * 2 : 0;
    ctx.fillStyle = '#d9b48a';
    ellipse(ctx, -4 + step, 10, 3, 2.4);
    ellipse(ctx, 5 - step, 10, 3, 2.4);
    ctx.save();
    ctx.translate(-3, 0);
    spikes(13, 9, 13.5, '#7a5336');
    spikes(10, 5, 9.5, '#a8794f');
    ctx.restore();
    ctx.fillStyle = '#f0d3ab';
    polygon(2, -6, 14, 2, 13, 5, 2, 8);
    ellipse(ctx, 4, 1.5, 6.5, 7);
    ctx.fillStyle = '#1a1420';
    ellipse(ctx, 14, 3, 2.2);
    ellipse(ctx, 6.5, -1, 1.6);
  }
  ctx.restore();
}

function drawHunter(h, time) {
  if (h.state === 'den') {
    if (h.timer < 1 && mode === 'play') {
      ctx.fillStyle = 'rgb(243 236 210 / .5)';
      const r = 2 + Math.abs(Math.sin(time * 9)) * 3;
      ellipse(ctx, (DEN.x + 0.5) * T, (DEN.y + 0.5) * T, r);
    }
    return;
  }
  ctx.save();
  ctx.translate((posX(h) + 0.5) * T, (posY(h) + 0.5) * T);
  if (h.state === 'home') {
    ctx.rotate(time * 10);
    ctx.fillStyle = theme.dust;
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ellipse(ctx, 6, 0, 5 - i, 3); }
    ctx.restore();
    return;
  }
  const scared = curl > 0;
  if (scared) ctx.translate(Math.sin(time * 40), 0);
  else ctx.translate(0, Math.sin(time * 9 + h.pace) * 0.8);
  const c = (normal, pale) => { ctx.fillStyle = scared ? pale : normal; };
  const eyes = (gap, y, r) => {
    ctx.fillStyle = '#14121c';
    if (scared) {
      ctx.fillRect(-gap - 3, y, 6, 1.8);
      ctx.fillRect(gap - 3, y, 6, 1.8);
    } else {
      ellipse(ctx, -gap, y, r);
      ellipse(ctx, gap, y, r);
    }
  };
  const body = '#8fa6c9', light = '#c9d6ea', dark = '#62799d';

  if (h.kind === 'fox') {
    c('#e8803a', body);
    polygon(-13, -14, -3, -8, -11, 0);
    polygon(13, -14, 3, -8, 11, 0);
    polygon(-13, -4, 0, -10, 13, -4, 0, 14);
    c('#fff0dc', light);
    polygon(-11, 0, -2, 4, 0, 13);
    polygon(11, 0, 2, 4, 0, 13);
    eyes(5, -1, 1.9);
    ellipse(ctx, 0, 12, 2.2);
  } else if (h.kind === 'owl') {
    const flap = Math.sin(time * 12) * 3;
    c('#7c6bb0', dark);
    polygon(-8, -4, -16, 2 + flap, -7, 9);
    polygon(8, -4, 16, 2 + flap, 7, 9);
    c('#a393d6', body);
    ellipse(ctx, 0, 1, 10.5, 12.5);
    polygon(-10, -14, -2, -9, -9, -3);
    polygon(10, -14, 2, -9, 9, -3);
    c('#ffe9a8', light);
    ellipse(ctx, -4.6, -3, 5);
    ellipse(ctx, 4.6, -3, 5);
    eyes(4.6, -3, 2.4);
    c('#f0a13c', dark);
    polygon(-2, 1, 2, 1, 0, 6);
  } else if (h.kind === 'badger') {
    c('#5d6675', dark);
    ellipse(ctx, -9, -8, 4);
    ellipse(ctx, 9, -8, 4);
    c('#39404d', dark);
    ellipse(ctx, 0, 0, 13, 13.5);
    c('#f2f2ee', light);
    ellipse(ctx, 0, 0, 12, 12.5);
    c('#39404d', body);
    ellipse(ctx, -6, -1, 3.2, 10);
    ellipse(ctx, 6, -1, 3.2, 10);
    if (!scared) {
      ctx.fillStyle = '#ffffff';
      ellipse(ctx, -6, -2, 1.9);
      ellipse(ctx, 6, -2, 1.9);
    } else eyes(6, -2, 1.8);
    ctx.fillStyle = '#14121c';
    ellipse(ctx, 0, 9, 3, 2.2);
  } else {
    // Weasel: long body that stretches during a sprint.
    if (h.dir === LEFT) ctx.scale(-1, 1);
    else if (h.dir && h.dir.x === 0) ctx.rotate(h.dir === UP ? -Math.PI / 2 : Math.PI / 2);
    const long = h.pace % 4 < 2.6 ? 12 : 9;
    c('#4fc0b5', body);
    ellipse(ctx, -3, 1, long, 6);
    polygon(-8, -2, -18, -5 + Math.sin(time * 14) * 3, -9, 5);
    ellipse(ctx, 8, -2, 6.5);
    ellipse(ctx, 4, -8, 2.6);
    c('#e3fbf4', light);
    ellipse(ctx, 10, 1, 4, 2.6);
    ctx.fillStyle = '#14121c';
    if (scared) ctx.fillRect(6, -4, 5, 1.8); else ellipse(ctx, 9, -3.5, 1.7);
    ellipse(ctx, 14, 0, 1.6);
  }
  ctx.restore();
}

function draw(time) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(garden, 0, 0);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawItems(time);
  if (mode !== 'title') {
    if (mode !== 'over') drawPlayer(time);
    for (const h of hunters) drawHunter(h, time);
  }
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = theme.ui.night;
  ctx.fillStyle = theme.ui.moon;
  const label = (text, x, y, size) => {
    ctx.font = `700 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  };
  for (const p of popups) label(p.text, (p.x + 0.5) * T, (p.y + 0.2 - (1 - p.life) * 0.8) * T, 16);
  if (mode === 'ready') label(`Night ${level}`, COLS * T / 2, 12.2 * T, 34);
  if (mode === 'clear') label('Garden cleared', COLS * T / 2, 12.2 * T, 34);
}

// ---------- Interface ----------
function updateHud() {
  $('score').textContent = score;
  $('best').textContent = best;
  $('level').textContent = level;
  $('lives').textContent = lives;
  $('apples').textContent = apples;
  $('pauseBtn').textContent = mode === 'paused' ? 'Resume' : 'Pause';
}

function updateOverlay() {
  const screens = {
    title: ['Hedgerow', 'Gather every berry in the garden before the night hunters catch you.', 'Start'],
    paused: ['Paused', 'The garden is holding its breath.', 'Resume'],
    over: ['Caught', `You scored ${score} and reached night ${level}.`, 'Play again'],
  };
  const screen = screens[mode];
  $('overlay').hidden = !screen;
  if (!screen) return;
  $('title').textContent = screen[0];
  $('message').textContent = screen[1];
  $('startBtn').textContent = screen[2];
  $('help').hidden = mode === 'over';
  $('mazes').hidden = mode === 'paused';   // a maze cannot change mid-night
}

function primaryAction() {
  wakeAudio();
  if (mode === 'title' || mode === 'over') newGame();
  else if (mode === 'paused') togglePause();
}
function togglePause() {
  if (mode === 'paused') {
    // Keep modeTime so a paused countdown resumes where it stopped.
    const t = modeTime;
    setMode(pausedFrom);
    modeTime = t;
  } else if (['ready', 'play', 'caught', 'clear'].includes(mode)) {
    const t = modeTime;
    pausedFrom = mode;
    setMode('paused');
    modeTime = t;
  }
}
function toggleMute() {
  muted = !muted;
  $('muteBtn').setAttribute('aria-pressed', muted);
}

function toggleMusic() {
  music.on = !music.on;
  try { localStorage.setItem('hedgerow.music', music.on ? 'on' : 'off'); } catch { /* storage unavailable */ }
  showMusicState();
}
function showMusicState() {
  $('musicBtn').textContent = music.on ? 'Music on' : 'Music off';
}

// ---------- Theme and maze pickers ----------
function setTheme(id) {
  theme = THEMES[id];
  for (const [name, colour] of Object.entries(theme.ui)) document.documentElement.style.setProperty(`--${name}`, colour);
  remember('theme', id);
  paintGarden();
  paintMazePreviews();
}

/** Picks the maze for the next game and shows it on the board behind the menu. */
function setMaze(id) {
  mazeId = id;
  remember('maze', id);
  buildMaze(MAZES[id]);
  berries.clear(); flowers.clear(); hunters = []; apple = null;
  paintGarden();
}

function addChoice(group, id, name, picture, chosen, onPick) {
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'radio';
  input.name = group;
  input.value = id;
  input.checked = chosen;
  input.addEventListener('change', () => onPick(id));
  label.append(input, picture, name);
  $(group).append(label);
}

function buildPickers() {
  const themeId = Object.hasOwn(THEMES, recall('theme')) ? recall('theme') : 'moonlit';
  if (Object.hasOwn(MAZES, recall('maze'))) mazeId = recall('maze');
  for (const [id, t] of Object.entries(THEMES)) {
    const swatch = document.createElement('i');
    swatch.style.background = `linear-gradient(90deg, ${t.ui.soil} 34%, ${t.top} 34% 67%, ${t.ui.berry} 67%)`;
    addChoice('themes', id, t.name, swatch, id === themeId, setTheme);
  }
  for (const [id, m] of Object.entries(MAZES)) {
    m.preview = document.createElement('canvas');
    m.preview.width = COLS * 4;
    m.preview.height = ROWS * 4;
    if (m.seed) { buildMaze(m); m.tiles = open; }
    addChoice('mazes', id, m.name, m.preview, id === mazeId, setMaze);
  }
  setMaze(mazeId);
  setTheme(themeId);
}

function paintMazePreviews() {
  for (const { preview, tiles } of Object.values(MAZES)) {
    const g = preview.getContext('2d');
    g.fillStyle = theme.ui.soil;
    g.fillRect(0, 0, preview.width, preview.height);
    g.fillStyle = theme.top;
    if (tiles) {
      tiles.forEach((o, k) => { if (!o) g.fillRect(k % COLS * 4, Math.floor(k / COLS) * 4, 4, 4); });
    } else {
      g.font = '700 52px "Avenir Next", "Segoe UI", system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('?', preview.width / 2, preview.height / 2 + 3);
    }
  }
}

// ---------- Input ----------
const KEYS = {
  ArrowUp: UP, KeyW: UP, ArrowDown: DOWN, KeyS: DOWN,
  ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT,
};
function steer(dir) { if (player) player.want = dir; }

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Let the arrow keys and Space work the theme and maze pickers when one has focus.
  if (e.target.tagName === 'INPUT' && !$('overlay').hidden && (e.code.startsWith('Arrow') || e.code === 'Space')) return;
  if (KEYS[e.code]) { e.preventDefault(); steer(KEYS[e.code]); return; }
  if (e.repeat) return;
  if (audio) wakeAudio();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  else if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'KeyN') toggleMusic();
  else if ((e.code === 'Space' || e.code === 'Enter') && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    if (!$('overlay').hidden) primaryAction();
    else if (e.code === 'Space') dropApple();
  }
});

// Buttons give up focus after use so Space goes back to dropping apples.
const onClick = (id, fn) => $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
onClick('startBtn', primaryAction);
onClick('pauseBtn', togglePause);
onClick('muteBtn', toggleMute);
onClick('musicBtn', toggleMusic);
onClick('appleBtn', dropApple);

let swipe = null;
const stageEl = $('stage');
stageEl.addEventListener('pointerdown', e => { swipe = { x: e.clientX, y: e.clientY }; });
stageEl.addEventListener('pointermove', e => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (Math.hypot(dx, dy) < 22) return;
  steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP));
  swipe = { x: e.clientX, y: e.clientY };
});
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { swipe = null; });

const pauseIfPlaying = () => { if (mode === 'play' || mode === 'ready') togglePause(); };
window.addEventListener('blur', pauseIfPlaying);
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseIfPlaying(); });
window.addEventListener('resize', resize);

// ---------- Loop ----------
let last = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (mode !== 'paused') update(dt);
  updateMusic();
  draw(now / 1000);
  requestAnimationFrame(frame);
}

buildPickers();
resize();
updateOverlay();
updateHud();
showMusicState();
requestAnimationFrame(frame);
