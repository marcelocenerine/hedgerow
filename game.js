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
const START_LIVES = 3;   // the same on every difficulty
const EXTRA_LIFE_EVERY = 10000;
const MAX_APPLES = 3;
const PUFF_TIME = 3, PUFF_REACH = 6, SLEEP_TIME = 5;   // seconds seeds drift, how far in tiles, seconds hunters sleep
const SPECIALS = ['sunflower', 'magnet', 'dandelion'];   // they take turns in this order
// Once a life is lost, a beetle may come out instead to give it back, more likely the fewer lives are left.
const BEETLE_CHANCE = { 1: 0.5, 2: 0.25 };   // by lives left
const MAGNET_TIME = 6, MAGNET_REACH = 3.3, FLIGHT_TIME = 0.35;   // seconds of pull, reach in tiles, seconds a berry flies
const CAUGHT_TIME = 1.7, ENDING_TIME = 3.8;            // seconds each scene lasts
const BEAT = 0.6;                                      // seconds per number of the countdown
const CLEAR_TIME = 3.9;                                // the celebration when a garden is cleared
const CAUGHT_PACE = 2.5 / CAUGHT_TIME;                 // the catch is drawn on a 2.5 s timeline, played at this speed
const SUN_LIFE = 7, SUN_RUSH = 5, SUN_BOOST = 1.6;   // seconds in bloom, seconds of speed, speed factor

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
    petal: '#e4e2ff', halo: 'rgb(220 225 255 / .14)', seed: '#f4f6ff', apple: '#b8dc5a', dust: 'rgb(190 200 215 / .7)',
  },
  autumn: {
    name: 'Autumn',
    ui: { night: '#1f1418', soil: '#33222a', moon: '#fbe9d0', dim: '#c9a994', berry: '#ffcf5a', onberry: '#33200a', line: '#664653', hover: '#453039' },
    shadow: '#170d11', hedge: '#8a3522', top: '#a84a26', leaves: ['#c9682c', '#dd9138', '#6f2820'],
    petal: '#ffe3ea', halo: 'rgb(255 225 215 / .14)', seed: '#fff3e4', apple: '#b8dc5a', dust: 'rgb(225 205 190 / .7)',
  },
  winter: {
    name: 'Winter',
    ui: { night: '#1d2b3a', soil: '#2b3e52', moon: '#f4f9fc', dim: '#aec3d3', berry: '#ff7f9d', onberry: '#360c1a', line: '#4f6a84', hover: '#37506a' },
    shadow: '#17232f', hedge: '#7fa3b8', top: '#dcebf2', leaves: ['#ffffff', '#b9d3e0', '#5f8a94'],
    petal: '#ffe9a6', halo: 'rgb(255 240 190 / .16)', seed: '#ffffff', apple: '#b8dc5a', dust: 'rgb(220 232 240 / .7)',
  },
  spring: {
    name: 'Spring',
    ui: { night: '#f6efd9', soil: '#e6d6ac', moon: '#2d3320', dim: '#5f6548', berry: '#c22f48', onberry: '#ffffff', line: '#b09c67', hover: '#dac893' },
    shadow: '#c0ab78', hedge: '#4b8a3c', top: '#65a64c', leaves: ['#80bf5c', '#f3a9c4', '#3d7533'],
    petal: '#8a6fd6', halo: 'rgb(138 111 214 / .2)', seed: '#6f6a86', apple: '#5d9c2c', dust: 'rgb(110 100 80 / .6)',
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

// ---------- Difficulty ----------
/* Everything is worked out from the night number:
 *   hunters  how many are out
 *   speed    tiles per second (the hedgehog runs at 6)
 *   chase    seconds of hunting in every 24; the rest of the time they wander
 *   curl     seconds a moonflower lasts
 *   gaps     extra openings in a "New nightly" maze; fewer means fewer ways out */
const STANDARD = {
  speed: n => Math.min(5.7, 3.5 + n * 0.3),
  chase: n => 16 + Math.min(5, n),
  curl: n => Math.max(3, 7 - n * 0.4),
  gaps: n => Math.max(3, 8 - n),
};
const DIFFICULTIES = {
  stroll: { ...STANDARD, name: 'Stroll', hunters: () => 0, gaps: () => 14 },
  easy: {
    name: 'Easy',
    hunters: n => (n < 3 ? 1 : 2),
    speed: n => Math.min(4.5, 2.8 + n * 0.2),
    chase: n => 10 + Math.min(4, n),
    curl: n => Math.max(5, 9 - n * 0.4),
    gaps: n => Math.max(8, 14 - n),
  },
  normal: { ...STANDARD, name: 'Normal', hunters: n => Math.min(4, 2 + Math.floor((n - 1) / 2)) },
  hard: {
    name: 'Hard',
    hunters: () => 4,
    speed: n => Math.min(5.9, 4.25 + n * 0.25),
    chase: n => 20 + Math.min(2, n),
    curl: n => Math.max(2.5, 5.5 - n * 0.4),
    gaps: n => Math.max(1, 5 - n),
  },
};
let difficulty = 'normal';
const rules = () => DIFFICULTIES[difficulty];
/** A game without hunters is practice: it sets no best score. */
const isPeaceful = () => rules().hunters(level) === 0;
/** Each difficulty keeps its own best score. (A best from before difficulties existed stays saved under "best", unused.) */
const bestKey = () => `best.${difficulty}`;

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

// ---------- Burrows ----------
// Two pairs of holes set into hedge walls. Only the player and a chasing weasel can use them.
const BURROW_COLOURS = ['#ffd23f', '#35d0f0'];
const BURROW_TRIP = 0.5, BURROW_REST = 5;   // seconds underground, seconds closed afterwards
let burrowsOn = true;
let burrows = [];            // { x, y, pair, twin }
let burrowRest = [0, 0];     // time left until each pair reopens

const burrowAt = (x, y) => burrows.find(b => b.x === x && b.y === y);
/** The corridor tiles on either side of a burrow. */
const burrowDoors = b => DIRS.map(d => ({ x: b.x + d.x, y: b.y + d.y })).filter(p => isOpen(p.x, p.y));

/** Picks four wall tiles, spread out and clear of the den and the start, with twins far apart. */
function placeBurrows() {
  burrows = [];
  burrowRest = [0, 0];
  if (!burrowsOn) return;
  const { seed } = MAZES[mazeId];
  const random = seed ? seededRandom(seed + 1) : Math.random;
  const gap = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const spots = [];
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
    const spot = { x, y };
    // Walls between two corridors sit where exactly one coordinate is odd.
    if ((x + y) % 2 && !isOpen(x, y) && gap(spot, DEN) > 4 && gap(spot, START) > 3) spots.push(spot);
  }
  if (spots.length < 4) return;
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < 300; i++) {
    const p = Array.from({ length: 4 }, () => spots[Math.floor(random() * spots.length)]);
    const apart = Math.min(gap(p[0], p[2]), gap(p[0], p[3]), gap(p[1], p[2]), gap(p[1], p[3]));
    const twins = Math.min(gap(p[0], p[1]), gap(p[2], p[3]));
    const value = Math.min(twins, 18) + Math.min(apart, 7) * 3 + random() * 3;
    if (apart > 0 && twins > 0 && value > bestScore) { best = p; bestScore = value; }
  }
  if (!best) return;
  burrows = best.map((p, i) => ({ ...p, pair: i >> 1 }));
  burrows.forEach((b, i) => { b.twin = burrows[i ^ 1]; });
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
  // A short fade-in and a fade to true silence keep the sound from clicking.
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0005, t + length);
  gain.gain.linearRampToValueAtTime(0, t + length + 0.01);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}
function wakeAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audio && Ctx) audio = new Ctx();
  if (audio && audio.state === 'suspended') audio.resume();
}
const sounds = {
  berry: () => tone(440 + rand(4) * 30, 560, 0.13, 'sine', 0.035),
  flower: () => [330, 415, 494, 659].forEach((f, i) => tone(f, f * 1.02, 0.18, 'triangle', 0.08, i * 0.06)),
  bump: () => { tone(180, 90, 0.15, 'square', 0.06); tone(600, 1100, 0.15, 'sine', 0.08, 0.08); },
  sunUp: () => [784, 988].forEach((f, i) => tone(f, f * 1.01, 0.14, 'sine', 0.07, i * 0.09)),
  sun: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f * 1.03, 0.12, 'triangle', 0.09, i * 0.045)),
  dandelion: () => [784, 659, 523, 392].forEach((f, i) => tone(f, f * 0.97, 0.45, 'sine', 0.08, i * 0.16)),
  magnet: () => [196, 294, 392, 587].forEach((f, i) => tone(f, f * 1.12, 0.2, 'triangle', 0.09, i * 0.07)),
  beetle: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.02, 0.16, 'sine', 0.09, i * 0.08)),
  burrow: () => tone(420, 110, 0.22, 'sine', 0.12),
  surface: () => tone(130, 480, 0.18, 'sine', 0.12),
  apple: () => tone(300, 140, 0.16, 'sine', 0.12),
  caught: () => {
    tone(170, 42, 0.4, 'sine', 0.22);                  // impact
    tone(280, 900, 0.4 / CAUGHT_PACE, 'triangle', 0.07, 0.3 / CAUGHT_PACE);        // up in the air
    tone(900, 150, 0.55 / CAUGHT_PACE, 'triangle', 0.07, 0.72 / CAUGHT_PACE);      // and down again
    tone(120, 45, 0.3, 'sine', 0.2, 1.3 / CAUGHT_PACE);              // landing
  },
  gameOver: () => {
    [294, 277, 220, 147].forEach((f, i) => tone(f, f * 0.98, 0.75, 'triangle', 0.09, 0.2 + i * 0.42));
    tone(73, 70, 1.8, 'sine', 0.14, 1.5);
    tone(392, 370, 0.22, 'sine', 0.06, 2.3);           // an owl, somewhere
    tone(392, 350, 0.55, 'sine', 0.06, 2.6);
  },
  tick: () => tone(660, 660, 0.09, 'sine', 0.08),
  go: () => [784, 1175].forEach((f, i) => tone(f, f * 1.01, 0.2, 'triangle', 0.08, i * 0.06)),
  newcomer: () => { tone(392, 370, 0.25, 'sine', 0.08, 0.5); tone(392, 340, 0.6, 'sine', 0.08, 0.85); },   // a hoot in the dark
  clear: () => {
    [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.09, i * 0.12));        // ta-ta-ta-taa
    [523, 659, 784, 1047].forEach(f => tone(f, f, 0.9, 'triangle', 0.045, 0.55));
    [698, 880, 1047].forEach(f => tone(f, f, 0.35, 'triangle', 0.045, 1.35));
    [523, 784, 1047, 1319].forEach(f => tone(f, f, 1.5, 'triangle', 0.045, 1.75));
    [1319, 1568, 2093, 1760, 2093, 2637].forEach((f, i) => tone(f, f, 0.3, 'sine', 0.025, 1.9 + i * 0.13));   // sparkles
    FIREWORKS.forEach(([, , start]) => tone(150, 60, 0.3, 'sine', 0.1, start));
  },
};

// ---------- Music ----------
// Each night gets a newly composed loop: four chords, a plucked pattern, bouncing bass and a melody.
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
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(volume, time + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0005, time + length);
  gain.gain.linearRampToValueAtTime(0, time + length + 0.01);
  osc.connect(gain).connect(music.bus);
  osc.start(time);
  osc.stop(time + length + 0.02);
}

/** Called every frame: fades the music in or out and schedules notes slightly ahead. */
function updateMusic() {
  if (!audio || audio.state !== 'running' || !music.song) return;
  if (!music.bus) {
    music.bus = audio.createGain();
    music.bus.gain.value = 0;
    // Rounds off the bright edge of the notes.
    const soften = audio.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 1800;
    music.bus.connect(soften).connect(audio.destination);
  }
  const volume = music.on && !muted && (mode === 'ready' || mode === 'play') ? 1 : 0;
  if (volume !== music.volume) {
    music.volume = volume;
    music.bus.gain.setTargetAtTime(volume, audio.currentTime, 0.06);
  }
  if (!volume) return;

  const now = audio.currentTime;
  if (music.next < now) music.next = now + 0.03;
  const beat = 60 / (curl > 0 || rush > 0 ? 176 : 138 + Math.min(20, level * 2)) / 2;   // eighth notes
  while (music.next < now + 0.25) {
    const { chords, melody, pluck } = music.song;
    const i = music.step % 8, barNo = Math.floor(music.step / 8) % melody.length;
    const chord = chords[barNo % 4], t = music.next;
    // Bass bounces between the root and the fifth, with a pickup into the next bar.
    if (i % 2 === 0) musicNote(chord[i % 4 ? 2 : 0] - 12, t, beat * 1.3, 'triangle', 0.08);
    else if (i === 7) musicNote(chord[1] - 12, t, beat * 0.9, 'triangle', 0.06);
    musicNote(chord[pluck[i]] + 12, t, beat * 0.9, 'sine', 0.03);
    if (melody[barNo][i]) musicNote(melody[barNo][i], t, beat * 1.4, 'triangle', 0.05);
    music.step = (music.step + 1) % 64;
    music.next += beat;
  }
}

// ---------- State ----------
let mode = 'title';   // title | ready | play | caught | ending | clear | over | paused
let pausedFrom = 'play';
let modeTime = 0, clock = 0;
let score = 0, level = 1, lives = START_LIVES, apples = MAX_APPLES, best = 0, nextLife = EXTRA_LIFE_EVERY;
let berries = new Set(), flowers = new Set(), gardenTotal = 0;
let player, hunters = [], apple = null, curl = 0, chain = 0, popups = [];
let playerDist = [];
let catcher = null, spines = [], nightfall = false, reopening = false;   // for the catch and game-over scenes
let party = null;   // for the garden-cleared scene
let special = null, specialWait = 0, rush = 0, trail = [];
let magnet = 0, flying = [], nextSpecial = 'sunflower', puff = null;   // flying berries are already scored, just still in the air
let newcomer = null;   // the hunter joining tonight, if any
// The countdown before play: a pause first (to read the night or meet a newcomer), then numbers down to 1.
let countdown = { from: 3, lead: 0.5, why: 'night' }, lastBeat = -1, goFlash = 0;
const countdownEnd = () => countdown.lead + countdown.from * BEAT;

const makeMover = (x, y) => ({ cx: x, cy: y, t: 0, dir: null });
const posX = e => e.cx + (e.dir ? e.dir.x * e.t : 0);
const posY = e => e.cy + (e.dir ? e.dir.y * e.t : 0);

function newGame() {
  score = 0; level = 1; lives = START_LIVES; best = Number(recall(bestKey())) || 0; apples = MAX_APPLES; nextLife = EXTRA_LIFE_EVERY;
  startLevel();
}

function startLevel() {
  nightfall = reopening = false;
  buildMaze(mazePlan());
  placeBurrows();
  composeSong();
  const total = rules().hunters(level);
  newcomer = level > 1 && total > rules().hunters(level - 1) ? HUNTERS[total - 1].kind : null;
  if (newcomer) sounds.newcomer();
  berries = new Set();
  flowers = new Set(FLOWERS.map(([x, y]) => key(x, y)));
  open.forEach((o, k) => {
    if (o && !flowers.has(k) && k !== key(DEN.x, DEN.y) && k !== key(START.x, START.y)) berries.add(k);
  });
  gardenTotal = berries.size + flowers.size;
  paintGarden();
  countdown = { from: 3, lead: newcomer ? 1.8 : 1.4, why: 'night' };   // the lead shows the night's title, then it goes
  placeEveryone();
}

function placeEveryone() {
  player = { ...makeMover(START.x, START.y), want: null, wantAt: 0, under: 0, face: RIGHT };
  burrowRest = [0, 0];
  hunters = HUNTERS.slice(0, rules().hunters(level)).map(h => ({ ...makeMover(DEN.x, DEN.y), kind: h.kind, state: 'den', timer: h.wait, pace: 0, under: 0, follow: null, asleep: 0 }));
  apple = null; curl = 0; chain = 0; popups = []; tip = null;
  special = null; specialWait = 5 + Math.random() * 4; rush = 0; trail = [];
  magnet = 0; flying = []; puff = null;
  playerDist = distancesFrom(START.x, START.y);
  lastBeat = -1;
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
  if (points >= 50) popScore();
  if (label) popups.push({ x, y, text: label, life: 1 });
  if (score >= nextLife) {
    nextLife += EXTRA_LIFE_EVERY;
    lives++;
    popups.push({ x: posX(player), y: posY(player) - 0.8, text: 'Extra life', life: 1.5 });
  }
  if (score > best && !isPeaceful()) {   // a game without hunters is practice
    best = score;
    remember(bestKey(), best);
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

// Mouse steering: the hedgehog only moves while the pointer is over a tile within mouse.reach steps.
// A reach above one lets the pointer stay ahead, so running feels smooth.
const MOUSE_HOVER = 0.85;  // how close to a tile's centre counts as being over it, in tiles
// Keys and the mouse both work: whichever was used last steers. The mouse takes over only when it moves near the hedgehog.
const mouse = { active: false, x: 0, y: 0, reach: 3 };   // x and y are in tiles
const mouseSteers = () => mouse.active;
const mouseGap = (x, y) => Math.hypot(x - mouse.x, y - mouse.y);

/** Directions the hedgehog could step in from a tile, including into an open burrow. */
function mouseSteps(x, y) {
  return DIRS.filter(d => {
    const hole = burrowAt(x + d.x, y + d.y);
    return isOpen(x + d.x, y + d.y) || (hole && burrowRest[hole.pair] <= 0);
  });
}

/** What the pointer is over, if it is within reach along the paths: the tile and the direction to set off in. */
function mouseGoal(x, y) {
  let goal = null, bestGap = Math.min(MOUSE_HOVER, mouseGap(x, y));
  const seen = new Set([key(x, y)]);
  let edge = [{ x, y, dir: null }];
  for (let step = 0; step < mouse.reach; step++) {
    const next = [];
    for (const from of edge) {
      for (const d of mouseSteps(from.x, from.y)) {
        const tile = { x: from.x + d.x, y: from.y + d.y, dir: from.dir || d };
        if (seen.has(key(tile.x, tile.y))) continue;
        seen.add(key(tile.x, tile.y));
        const gap = mouseGap(tile.x, tile.y);
        if (gap < bestGap) { goal = tile; bestGap = gap; }
        if (isOpen(tile.x, tile.y)) next.push(tile);   // nothing lies beyond a burrow
      }
    }
    edge = next;
  }
  return goal;
}

const mouseDir = (x, y) => mouseGoal(x, y)?.dir || null;

/** Between two tiles: has the pointer clearly gone back the other way? A small wobble does not count. */
function mouseTurnsBack(p) {
  const x = p.cx + p.dir.x, y = p.cy + p.dir.y, goal = mouseGoal(x, y);
  return goal && opposite(goal.dir, p.dir) && mouseGap(goal.x, goal.y) + 0.25 < mouseGap(x, y);
}

/** A burrow needs a fresh key press or swipe, so nobody falls in while just running along. */
function entersBurrow(p) {
  const b = burrowAt(p.cx + p.want.x, p.cy + p.want.y);
  return b && burrowRest[b.pair] <= 0 && clock - p.wantAt < 0.45;
}

function surface(p) {
  const { twin, pair } = burrowAt(p.cx, p.cy);
  p.cx = twin.x;
  p.cy = twin.y;
  p.t = 0;
  p.under = 0;
  burrowRest[pair] = BURROW_REST;
  playerDist = distancesFrom(p.cx, p.cy);
  // Come out the way the player is steering if possible, otherwise on the side with more room.
  const exits = DIRS.filter(d => isOpen(p.cx + d.x, p.cy + d.y));
  const room = d => Math.min(...hunters.filter(h => h.state === 'hunt' && !h.under)
    .map(h => Math.hypot(posX(h) - p.cx - d.x, posY(h) - p.cy - d.y)), 99);
  p.dir = exits.includes(p.want) ? p.want : exits.reduce((a, b) => (room(b) > room(a) ? b : a));
  p.want = p.face = p.dir;
  mouse.active = false;   // wait for the mouse to move, or the player would run straight back
  sounds.surface();
}

function choosePlayerDir(p) {
  if (mouseSteers()) {
    p.want = null;
    p.dir = mouseDir(p.cx, p.cy);
    if (p.dir) p.face = p.dir;
    return;
  }
  if (p.want && (isOpen(p.cx + p.want.x, p.cy + p.want.y) || entersBurrow(p))) p.dir = p.want;
  else if (p.dir && !isOpen(p.cx + p.dir.x, p.cy + p.dir.y)) p.dir = null;
  if (p.dir) p.face = p.dir;
}

function playerArrived(p) {
  playerDist = distancesFrom(p.cx, p.cy);
  const k = key(p.cx, p.cy);
  const burrow = burrowAt(p.cx, p.cy);
  if (burrow) {
    p.under = BURROW_TRIP;
    p.dir = null;
    sounds.burrow();
    // A weasel close behind goes down after the player.
    for (const h of hunters) {
      if (h.kind === 'weasel' && h.state === 'hunt' && !h.under && !h.asleep && playerDist[key(h.cx, h.cy)] <= 10) h.follow = { burrow, life: 8 };
    }
    return true;
  }
  if (special && special.x === p.cx && special.y === p.cy) {
    const { kind } = special;
    special = null;
    if (kind === 'magnet') {
      magnet = MAGNET_TIME;
      sounds.magnet();
      addScore(100, p.cx, p.cy - 0.5, 'Magnet');
    } else if (kind === 'beetle') {
      lives = Math.min(START_LIVES, lives + 1);
      sounds.beetle();
      addScore(100, p.cx, p.cy - 0.5, 'Extra life');
    } else if (kind === 'dandelion') {
      puff = { x: p.cx, y: p.cy, t: 0, touched: new Set() };
      sounds.dandelion();
      addScore(100, p.cx, p.cy - 0.5, 'Sweet dreams');
    } else {
      rush = SUN_RUSH;
      sounds.sun();
      addScore(100, p.cx, p.cy - 0.5, 'Super speed');
    }
  }
  if (berries.delete(k)) {
    sounds.berry();
    addScore(10);
  } else if (flowers.delete(k)) {
    sounds.flower();
    curl = rules().curl(level);
    chain = 0;
    addScore(50);
  }
  return checkCleared();
}

function checkCleared() {
  if (berries.size || flowers.size || flying.length) return false;
  apple = special = puff = null;
  curl = rush = 0;
  planParty();
  sounds.clear();
  navigator.vibrate?.([30, 60, 30, 60, 90]);
  setMode('clear');
  return true;
}

const puffRadius = () => PUFF_REACH * (1 - (1 - Math.min(1, puff.t / 1.2)) ** 2);

/** Dandelion seeds spread out from where they were picked; each hunter they reach nods off once. */
function driftSeeds(dt) {
  if (!puff) return;
  puff.t += dt;
  for (const h of hunters) {
    if (h.state !== 'hunt' || h.under || puff.touched.has(h)) continue;
    if (Math.hypot(posX(h) - puff.x, posY(h) - puff.y) > puffRadius()) continue;
    puff.touched.add(h);
    h.asleep = SLEEP_TIME;
    h.follow = null;
  }
  if (puff.t >= PUFF_TIME) puff = null;
}

/** While the magnet works, berries in reach fly to the player, even over hedges. */
function pullBerries(dt) {
  magnet = Math.max(0, magnet - dt);
  const px = posX(player), py = posY(player);
  if (magnet > 0 && !player.under) {
    for (const k of berries) {
      const x = k % COLS, y = Math.floor(k / COLS);
      if (Math.hypot(x - px, y - py) > MAGNET_REACH) continue;
      berries.delete(k);
      flying.push({ x, y, t: 0 });
      addScore(10);
    }
  }
  const landed = flying.length;
  flying = flying.filter(b => (b.t += dt / FLIGHT_TIME) < 1);
  if (flying.length < landed) sounds.berry();   // one sound however many land together
}

// ---------- Hunters ----------
function hunterTarget(h) {
  if (h.state === 'home') return DEN;
  if (h.follow) {
    const dist = distancesFrom(h.cx, h.cy);
    return burrowDoors(h.follow.burrow).reduce((a, b) => (dist[key(b.x, b.y)] < dist[key(a.x, a.y)] ? b : a));
  }
  if (apple && distancesFrom(apple.x, apple.y)[key(h.cx, h.cy)] <= 12) return apple;
  // Every so often the hunters lose the scent and wander.
  if (clock % 24 > rules().chase(level)) return null;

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
  if (h.follow && h.state === 'hunt' && curl <= 0) {
    const { x, y } = h.follow.burrow;
    const down = DIRS.find(d => h.cx + d.x === x && h.cy + d.y === y);
    if (down) { h.dir = down; return; }
  }
  let options = DIRS.filter(d => isOpen(h.cx + d.x, h.cy + d.y));
  const onward = options.filter(d => !opposite(d, h.dir));
  if (h.state !== 'home' && !h.follow && onward.length) options = onward;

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
  const base = rules().speed(level);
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
  if (h.asleep) {
    h.asleep -= dt;
    // Sleep in a little if the player is right beside it, so waking is never an instant catch.
    const beside = Math.hypot(posX(h) - posX(player), posY(h) - posY(player)) < 1.6;
    if (h.asleep > 0 || (beside && h.asleep > -1.5)) return;
    h.asleep = 0;
  }
  h.pace += dt;
  if (h.under > 0) {
    h.under -= dt;
    if (h.under > 0) return;
    const { twin } = burrowAt(h.cx, h.cy);
    h.cx = twin.x;
    h.cy = twin.y;
    h.under = 0;
  }
  if (h.follow && (h.follow.life -= dt) <= 0) h.follow = null;
  advance(h, hunterSpeed(h) * dt, chooseHunterDir, e => {
    if (e.state === 'home' && e.cx === DEN.x && e.cy === DEN.y) {
      e.state = 'den'; e.timer = 3; e.dir = null;
      return true;
    }
    if (e.state === 'hunt' && e.follow && burrowAt(e.cx, e.cy) === e.follow.burrow) {
      e.under = BURROW_TRIP; e.follow = null; e.dir = null;
      return true;
    }
    return false;
  });
}

// ---------- Tips ----------
// The first time something turns up on this device, a short tip points at it.
const TIP_TIME = 3.6;
let tip = null;   // { kind, at: () => tile or null, life }
const tipsSeen = new Set((recall('tips', '') || '').split(',').filter(Boolean));
const appleTip = () => (touchScreen.matches ? 'Tap the maze to drop one and distract them'
  : 'Press Space or click to drop one and distract them');
const TIPS = {
  moonflower: ['Moonflower', () => 'Curl up and knock hunters away'],
  sunflower: ['Sunflower', () => 'Run much faster for a while'],
  magnet: ['Magnet', () => 'Berries nearby fly to you'],
  dandelion: ['Dandelion', () => 'Sends nearby hunters to sleep'],
  beetle: ['Beetle', () => 'A tasty snack: catch it to get a life back'],
  burrow: ['Burrow', () => 'Come out of the one with the same colour'],
  apple: ['Hunter close by!', appleTip],
};

function offerTip(kind, at) {
  if (tip || tipsSeen.has(kind) || !at()) return;
  tip = { kind, at, life: TIP_TIME };
  tipsSeen.add(kind);
  remember('tips', [...tipsSeen].join(','));
}

function updateTips(dt) {
  if (tip && ((tip.life -= dt) <= 0 || !tip.at())) tip = null;
  if (tip || modeTime < 0.8) return;
  const here = { x: posX(player), y: posY(player) };
  const near = (x, y, reach) => Math.hypot(x - here.x, y - here.y) <= reach;
  if (special) offerTip(special.kind, () => special);
  if (flowers.size) {
    const k = [...flowers].reduce((a, b) => (playerDist[b] < playerDist[a] ? b : a));
    offerTip('moonflower', () => (flowers.has(k) ? { x: k % COLS, y: Math.floor(k / COLS) } : null));
  }
  const burrow = burrowsOn && burrows.find(b => near(b.x, b.y, 3));
  if (burrow) offerTip('burrow', () => burrow);
  if (!isPeaceful() && apples > 0 && curl <= 0 && hunters.some(h => h.state === 'hunt' && !h.asleep && !h.under && near(posX(h), posY(h), 5))) {
    offerTip('apple', () => ({ x: posX(player), y: posY(player) }));
  }
}

function forgetTips() {
  tipsSeen.clear();
  remember('tips', '');
}

/** A speech bubble pointing at the tip's item, kept inside the board. */
function drawTip() {
  const spot = tip.at();
  if (!spot) return;
  const [name, text] = TIPS[tip.kind];
  const line = text(), shown = TIP_TIME - tip.life;
  const x = (spot.x + 0.5) * T, y = (spot.y + 0.5) * T;
  ctx.save();
  ctx.font = '600 13px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  const nameWidth = ctx.measureText(name).width;
  ctx.font = '400 12px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  const w = Math.max(nameWidth, ctx.measureText(line).width) + 20, h = 40;
  // Above the item, unless that would cover the hedgehog or run off the board.
  const hogAbove = tip.kind !== 'apple' && posY(player) < spot.y - 0.3 && Math.abs(posX(player) - spot.x) * T < w / 2 + 16;
  const above = y - 22 - h > 4 && (!hogAbove || y + 22 + h > ROWS * T - 4);
  const top = above ? y - 22 - h : y + 22;
  const left = Math.max(6, Math.min(COLS * T - 6 - w, x - w / 2));
  ctx.globalAlpha = clamp01(tip.life / 0.4);
  const pop = calm.matches ? 1 : 0.85 + 0.15 * ease(shown / 0.25);
  ctx.translate(x, above ? top + h : top);
  ctx.scale(pop, pop);
  ctx.translate(-x, -(above ? top + h : top));
  ctx.fillStyle = theme.ui.moon;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 8);
  const tipY = above ? top + h : top, point = above ? 7 : -7;
  ctx.moveTo(x - 6, tipY);
  ctx.lineTo(x, tipY + point);
  ctx.lineTo(x + 6, tipY);
  ctx.fill();
  ctx.fillStyle = theme.ui.night;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '600 13px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx.fillText(name, left + 10, top + 17);
  ctx.font = '400 12px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx.fillText(line, left + 10, top + 32);
  ctx.restore();
}

// ---------- Rules ----------
/** Brings out a sunflower or a magnet, in turns, a fair distance from the player, for a few seconds. */
function updateSpecial(dt) {
  rush = Math.max(0, rush - dt);
  if (special) {
    if ((special.life -= dt) <= 0) special = null;
    return;
  }
  // The wait for the next one starts once the last one is gone and its boost is over.
  if (rush > 0 || magnet > 0 || puff || (specialWait -= dt) > 0) return;
  const spots = [];
  playerDist.forEach((d, k) => {
    if (open[k] && d >= 7 && d <= 18 && !flowers.has(k) && k !== key(DEN.x, DEN.y)) spots.push(k);
  });
  if (!spots.length) return;
  const k = spots[rand(spots.length)];
  const beetle = hunters.length > 0 && Math.random() < (BEETLE_CHANCE[lives] ?? 0);
  special = { x: k % COLS, y: Math.floor(k / COLS), life: SUN_LIFE, kind: beetle ? 'beetle' : nextSpecial };
  if (!beetle) {
    nextSpecial = SPECIALS[(SPECIALS.indexOf(nextSpecial) + 1) % SPECIALS.length];
    if (nextSpecial === 'dandelion' && !hunters.length) nextSpecial = SPECIALS[0];   // nobody to send to sleep
  }
  specialWait = 5 + Math.random() * 4;
  sounds.sunUp();
}

function dropApple() {
  if (mode !== 'play' || apples < 1 || apple || player.under) return;
  // While climbing out of a burrow, drop the apple on the path ahead, where hunters can reach it.
  const inHole = !isOpen(player.cx, player.cy);
  if (inHole && !player.dir) return;
  apples--;
  apple = { x: player.cx + (inHole ? player.dir.x : 0), y: player.cy + (inHole ? player.dir.y : 0), life: 6, bitten: false };
  sounds.apple();
  updateHud();
}

function checkContacts() {
  if (player.under) return;
  for (const h of hunters) {
    if (h.state !== 'hunt' || h.under || (h.asleep && curl <= 0)) continue;   // sleepers are harmless
    if (Math.hypot(posX(h) - posX(player), posY(h) - posY(player)) > 0.7) continue;
    if (curl > 0) {
      chain++;
      const points = 150 * chain;
      sounds.bump();
      addScore(points, posX(h), posY(h), `+${points}`);
      h.state = 'home';
      h.asleep = 0;
      h.follow = null;
      if (h.cx === DEN.x && h.cy === DEN.y && !h.t) { h.state = 'den'; h.timer = 3; h.dir = null; }
    } else {
      lives--;
      sounds.caught();
      catcher = h;
      spines = Array.from({ length: 16 }, (_, i) => ({ angle: i / 16 * Math.PI * 2 + Math.random() * 0.3, speed: 2.5 + Math.random() * 3 }));
      if (navigator.vibrate) navigator.vibrate(lives ? 120 : [120, 80, 260]);
      setMode('caught');
      return;
    }
  }
}

function update(dt) {
  modeTime += dt;
  popups = popups.filter(p => (p.life -= dt) > 0);
  trail = trail.filter(p => (p.life -= dt) > 0);
  if (mode === 'ready') {
    const beat = Math.floor((modeTime - countdown.lead) / BEAT);
    if (modeTime > countdownEnd()) {
      sounds.go();
      goFlash = 0.55;
      setMode('play');
    } else if (beat >= 0 && beat < countdown.from && beat !== lastBeat) {
      lastBeat = beat;
      sounds.tick();
    }
  }
  else if (mode === 'ending' && modeTime > ENDING_TIME) setMode('over');
  else if (mode === 'caught' && modeTime > CAUGHT_TIME) {
    if (lives > 0) {
      reopening = true;
      newcomer = null;
      countdown = { from: 2, lead: 1.2, why: 'again' };   // the board opens up again first, with the night's title
      placeEveryone();
    } else {
      nightfall = true;
      sounds.gameOver();
      setMode('ending');
    }
  } else if (mode === 'clear' && modeTime > CLEAR_TIME) {
    level++;
    apples = Math.min(MAX_APPLES, apples + 1);
    startLevel();
    reopening = true;
  }
  if (mode !== 'play') return;

  goFlash = Math.max(0, goFlash - dt);
  clock += dt;
  curl = Math.max(0, curl - dt);
  if (apple && (apple.life -= dt) <= 0) apple = null;

  updateSpecial(dt);
  updateTips(dt);
  burrowRest = burrowRest.map(t => Math.max(0, t - dt));
  if (player.under) {
    player.under = Math.max(0, player.under - dt);
    if (!player.under) surface(player);
  } else {
    // No turning back into a burrow while climbing out of it.
    const back = player.dir && (mouseSteers() ? mouseTurnsBack(player) : opposite(player.want, player.dir));
    if (back && isOpen(player.cx, player.cy)) { turnAround(player); player.face = player.dir; }
    advance(player, (curl > 0 ? 7 : 6) * (rush > 0 ? SUN_BOOST : 1) * dt, choosePlayerDir, playerArrived);
    if (rush > 0 && player.dir) trail.push({ x: posX(player), y: posY(player), life: 0.35 });
  }
  if (mode !== 'play') return;
  pullBerries(dt);
  driftSeeds(dt);
  if (checkCleared()) return;
  for (const h of hunters) updateHunter(h, dt);
  checkContacts();
}

// ---------- Drawing ----------
const canvas = $('board');
let ctx = canvas.getContext('2d');   // briefly points elsewhere while the help pictures are drawn
const garden = document.createElement('canvas');
let scale = 1;

function resize() {
  const stage = $('stage');
  const fit = Math.min(stage.clientWidth / (COLS * T), stage.clientHeight / (ROWS * T));
  const cssW = Math.max(1, Math.floor(COLS * T * fit)), cssH = Math.max(1, Math.floor(ROWS * T * fit));
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${cssW}px`;
  $('hud').style.maxWidth = `${Math.max(cssW, 340)}px`;   // line the scoreboard up with the board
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

function drawBurrows(time) {
  for (const b of burrows) {
    const x = (b.x + 0.5) * T, y = (b.y + 0.5) * T, rest = burrowRest[b.pair];
    ctx.fillStyle = '#5b4030';
    ellipse(ctx, x, y, 16, 15);
    ctx.fillStyle = rest > 0 ? '#7a5a44' : '#0a0e18';
    ellipse(ctx, x, y, 10, 9);
    ctx.save();
    ctx.strokeStyle = BURROW_COLOURS[b.pair];
    ctx.lineWidth = 3;
    // The second pair has a dashed rim, so the pairs differ by more than colour.
    if (b.pair) ctx.setLineDash([5, 3.4]);
    ctx.globalAlpha = rest > 0 ? 0.3 : 0.85 + Math.sin(time * 4) * 0.15;
    ctx.beginPath();
    ctx.ellipse(x, y, 11.5, 10.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (rest > 0) {
      // The rim fills back in as the burrow reopens.
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, 11.5, 10.5, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - rest / BURROW_REST));
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** A glowing beetle, legs busy; the ring runs down to show the time left. */
function drawBeetle(time) {
  ctx.save();
  ctx.translate((special.x + 0.5) * T, (special.y + 0.5) * T);
  ctx.fillStyle = 'rgb(120 240 150 / .22)';
  ellipse(ctx, 0, 0, 19 + Math.sin(time * 6) * 1.5);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#5fd68a';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * special.life / SUN_LIFE);
  ctx.stroke();
  const grow = Math.min(1, (SUN_LIFE - special.life) * 4);
  ctx.scale(grow, grow);
  ctx.rotate(Math.sin(time * 1.7) * 0.35);
  ctx.translate(Math.sin(time * 9) * 0.6, 1);
  ctx.strokeStyle = '#1d2a1c';
  ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = -3 + i * 4, kick = Math.sin(time * 14 + i * 2 + (side > 0 ? Math.PI : 0)) * 1.4;
      ctx.beginPath();
      ctx.moveTo(side * 4, y);
      ctx.lineTo(side * 8.5, y - 1.5 + kick);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(side * 1.5, -9);
    ctx.quadraticCurveTo(side * 3, -13, side * 5.5, -13.5);
    ctx.stroke();
  }
  ctx.fillStyle = '#1d2a1c';
  ellipse(ctx, 0, -7.5, 3.4, 2.8);
  ctx.fillStyle = '#16703f';
  ellipse(ctx, 0, 1.5, 6.6, 8);
  ctx.fillStyle = '#2fb36a';
  ellipse(ctx, 0, 1.5, 5.4, 6.8);
  ctx.strokeStyle = '#16703f';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(0, 8.3);
  ctx.stroke();
  ctx.fillStyle = 'rgb(255 255 255 / .55)';
  ellipse(ctx, -2.6, -1.2, 1.3, 2.4);
  ellipse(ctx, 2.6, -1.2, 1.3, 2.4);
  ctx.restore();
}

function drawMagnet(time) {
  ctx.save();
  ctx.translate((special.x + 0.5) * T, (special.y + 0.5) * T);
  ctx.fillStyle = 'rgb(255 110 120 / .22)';
  ellipse(ctx, 0, 0, 19 + Math.sin(time * 6) * 1.5);
  // The ring runs down to show the time left.
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#e8394d';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * special.life / SUN_LIFE);
  ctx.stroke();
  const grow = Math.min(1, (SUN_LIFE - special.life) * 4);
  ctx.scale(grow, grow);
  ctx.rotate(Math.sin(time * 5) * 0.18);
  ctx.lineCap = 'butt';
  const horseshoe = (colour, width) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(-6, -9);
    ctx.lineTo(-6, 2);
    ctx.arc(0, 2, 6, Math.PI, 0, true);
    ctx.lineTo(6, -9);
    ctx.stroke();
  };
  horseshoe('#6d1020', 7.6);
  horseshoe('#e8394d', 5.4);
  ctx.fillStyle = '#6d1020';
  ctx.fillRect(-9.8, -11.5, 7.6, 6);
  ctx.fillRect(2.2, -11.5, 7.6, 6);
  ctx.fillStyle = '#e9eef4';
  ctx.fillRect(-8.7, -10.4, 5.4, 4);
  ctx.fillRect(3.3, -10.4, 5.4, 4);
  ctx.restore();
}

/** One dandelion seed: a short stalk with a tuft on top. */
function drawSeed(x, y, angle, size, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = theme.seed;
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.lineTo(0, 0);
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.sin(a) * size * 0.8, -Math.cos(a) * size * 0.8);
  }
  ctx.stroke();
  ctx.restore();
}

function drawDandelion(time) {
  ctx.save();
  ctx.translate((special.x + 0.5) * T, (special.y + 0.5) * T);
  ctx.fillStyle = theme.halo;
  ellipse(ctx, 0, -2, 19 + Math.sin(time * 5) * 1.5);
  const grow = Math.min(1, (SUN_LIFE - special.life) * 4);
  ctx.scale(grow, grow);
  ctx.rotate(Math.sin(time * 2.2) * 0.12);
  ctx.strokeStyle = '#6fae5a';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.quadraticCurveTo(3, 8, 0, -3);
  ctx.stroke();
  // Seeds blow away one by one to show the time left.
  const seeds = Math.ceil(special.life / SUN_LIFE * 14);
  for (let i = 0; i < seeds; i++) {
    const a = i / 14 * Math.PI * 2;
    drawSeed(Math.sin(a) * 9, -3 - Math.cos(a) * 9, a, 5.5, 1);
  }
  ctx.fillStyle = '#a98a5a';
  ellipse(ctx, 0, -3, 3.4);
  ctx.restore();
}

function drawSeeds(time) {
  const radius = puffRadius(), fade = clamp01((PUFF_TIME - puff.t) / 0.9);
  for (let i = 0; i < 44; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 44) * radius;   // an even spread, like a sunflower head
    const sway = calm.matches ? 0 : Math.sin(time * 2 + i) * 0.18;
    drawSeed((puff.x + 0.5 + Math.cos(a) * r + sway) * T, (puff.y + 0.5 + Math.sin(a) * r + sway * 0.6) * T, sway * 2, 7, fade * 0.85);
  }
}

/** Small z's floating up from a sleeping hunter. */
function drawSnooze(h, time) {
  if (h.asleep < 1) return;
  const x = (posX(h) + 0.5) * T, y = (posY(h) + 0.5) * T;
  ctx.fillStyle = theme.ui.moon;
  ctx.textAlign = 'center';
  for (let i = 0; i < 2; i++) {
    const rise = (time * 0.6 + i / 2) % 1;
    ctx.globalAlpha = Math.sin(rise * Math.PI);
    ctx.font = `700 ${10 + rise * 7}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    ctx.fillText('z', x + 10 + rise * 8, y - 8 - rise * 18);
  }
  ctx.globalAlpha = 1;
}

/** Rings closing in on the hedgehog while the magnet works, and the berries on their way. */
function drawMagnetPull(time) {
  const x = (posX(player) + 0.5) * T, y = (posY(player) + 0.5) * T;
  if (magnet > 0 && !player.under) {
    const strength = magnet > 1 ? 0.55 : 0.25;   // fainter in the last second as a warning
    ctx.strokeStyle = '#ff5266';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const phase = calm.matches ? (i + 1) / 4 : 1 - (time * 0.9 + i / 3) % 1;
      ctx.globalAlpha = strength * (1 - phase * 0.8);
      ctx.beginPath();
      ctx.arc(x, y, (0.5 + phase * (MAGNET_REACH - 0.5)) * T, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = theme.ui.berry;
  for (const b of flying) {
    const pull = b.t * b.t, bx = (b.x + 0.5) * T, by = (b.y + 0.5) * T;
    ellipse(ctx, bx + (x - bx) * pull, by + (y - by) * pull, 4);
  }
}

/** A ring on the tile being pointed at; while standing still, faint rings show the possible steps. */
function drawMouseSteps() {
  if (!mouseSteers() || mode !== 'play' || player.under) return;
  const ahead = player.dir || { x: 0, y: 0 };
  const x = player.cx + ahead.x, y = player.cy + ahead.y;
  if (!isOpen(x, y)) return;
  const ring = (tx, ty, alpha) => {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc((tx + 0.5) * T, (ty + 0.5) * T, 11, 0, Math.PI * 2);
    ctx.stroke();
  };
  ctx.strokeStyle = theme.ui.moon;
  ctx.lineWidth = 2;
  const goal = mouseGoal(x, y);
  if (goal) ring(goal.x, goal.y, 0.8);
  else if (!player.dir) for (const d of mouseSteps(x, y)) ring(x + d.x, y + d.y, 0.3);
  ctx.globalAlpha = 1;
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
  if (special?.kind === 'magnet') drawMagnet(time);
  else if (special?.kind === 'beetle') drawBeetle(time);
  else if (special?.kind === 'dandelion') drawDandelion(time);
  else if (special) {
    ctx.save();
    ctx.translate((special.x + 0.5) * T, (special.y + 0.5) * T);
    ctx.fillStyle = 'rgb(255 196 40 / .28)';
    ellipse(ctx, 0, 0, 19 + Math.sin(time * 6) * 2);
    const grow = Math.min(1, (SUN_LIFE - special.life) * 4);
    ctx.scale(grow, grow);
    // One petal falls every 0.7 seconds, so the petals show the time left.
    const petals = Math.ceil(special.life / SUN_LIFE * 10);
    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate(i * Math.PI / 5);
      ctx.fillStyle = '#9a5200';
      ellipse(ctx, 0, -10, 4.4, 6.6);
      ctx.fillStyle = '#ffc21f';
      ellipse(ctx, 0, -10, 3.2, 5.4);
      ctx.restore();
    }
    ctx.fillStyle = '#5a3216';
    ellipse(ctx, 0, 0, 6.4);
    ctx.fillStyle = '#8a5426';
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

function drawTrail() {
  for (const p of trail) {
    // Thins out during the last second of the boost as a warning.
    ctx.fillStyle = `rgb(255 178 20 / ${(p.life * (rush > 1 ? 0.75 : 0.35)).toFixed(3)})`;
    ellipse(ctx, (p.x + 0.5) * T, (p.y + 0.5) * T, 4 + p.life * 24);
  }
}

/** Draws the hedgehog at the origin; step moves its feet. */
function drawHedgehog(facing, step) {
  if (facing === LEFT) ctx.scale(-1, 1);
  else if (facing !== RIGHT) ctx.rotate(facing === UP ? -Math.PI / 2 : Math.PI / 2);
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

// ---------- Catch and game-over scenes ----------
const DARK = '#05070d', PALE = '#f3ecd2';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp01 = v => Math.max(0, Math.min(1, v));
const ease = v => 1 - (1 - clamp01(v)) ** 3;
/** The mode to draw: while paused, the scene underneath stays on screen. */
const sceneMode = () => (mode === 'paused' ? pausedFrom : mode);

/** Position on the catch timeline; the game-over scene carries straight on from it. */
const catchTime = () => (sceneMode() === 'ending' ? CAUGHT_TIME + modeTime : modeTime) * CAUGHT_PACE;

/** Zooms towards the catch, with a short shake on impact. */
function cameraView() {
  const scene = sceneMode();
  if (!['caught', 'ending', 'clear'].includes(scene) || calm.matches) return { zoom: 1, x: 0, y: 0 };
  if (scene === 'clear') {
    const zoom = 1 + 0.3 * ease(modeTime / 1.2);
    return { zoom, x: (posX(player) + 0.5) * T * scale * (1 - zoom), y: (posY(player) + 0.5) * T * scale * (1 - zoom) };
  }
  const t = catchTime();
  const zoom = 1 + 0.75 * ease(t / 0.7);
  const shake = 9 * scale * (1 - clamp01(t / 0.45)) ** 2;
  return {
    zoom,
    x: (posX(player) + 0.5) * T * scale * (1 - zoom) + Math.sin(t * 95) * shake,
    y: (posY(player) + 0.5) * T * scale * (1 - zoom) + Math.cos(t * 81) * shake,
  };
}

/** The hedgehog is knocked into the air, tumbles, and lands on its back seeing stars. */
function drawKnockedPlayer() {
  const t = catchTime();
  const x0 = (posX(player) + 0.5) * T, y = (posY(player) + 0.5) * T;
  const air = clamp01((t - 0.3) / 1), bounce = clamp01((t - 1.3) / 0.3);
  // Land beside the hunter, towards the middle of the board.
  const x = x0 + air * 1.15 * T * (posX(player) > COLS / 2 ? -1 : 1);
  const height = (Math.sin(air * Math.PI) * 2.1 + Math.sin(bounce * Math.PI) * 0.3) * T;

  // Spines scatter from the impact.
  const burst = t / 0.9;
  if (burst < 1) {
    ctx.strokeStyle = '#a8794f';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1 - burst;
    for (const { angle, speed } of spines) {
      const r = (0.3 + speed * ease(burst)) * T * 0.6;
      ctx.beginPath();
      ctx.moveTo(x0 + Math.cos(angle) * r, y + Math.sin(angle) * r);
      ctx.lineTo(x0 + Math.cos(angle) * (r + 8), y + Math.sin(angle) * (r + 8));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = 'rgb(0 0 0 / .35)';
  ellipse(ctx, x, y + 11, 11 - height / T * 2.5, 4 - height / T);

  ctx.save();
  ctx.translate(x, y - height);
  ctx.scale(1 + height / T * 0.16, 1 + height / T * 0.16);
  ctx.rotate(air * Math.PI * (calm.matches ? 1 : 5));
  drawHedgehog(RIGHT, 0);
  ctx.restore();

  if (t > 1.35) {
    ctx.fillStyle = '#ffd23f';
    for (let i = 0; i < 3; i++) {
      const a = t * 5 + i * Math.PI * 2 / 3;
      ctx.save();
      ctx.translate(x + Math.cos(a) * 15, y - 17 + Math.sin(a) * 4.5);
      spikes(5, 1.7, 4.2, '#ffd23f');
      ctx.restore();
    }
  }
}

/** Covers the board in darkness, leaving a soft round opening. */
function drawSpotlight(x, y, radius, darkness) {
  const w = COLS * T, h = ROWS * T;
  const light = ctx.createRadialGradient(x, y, Math.max(0, radius * 0.75), x, y, Math.max(0.01, radius));
  light.addColorStop(0, 'rgb(5 7 13 / 0)');
  light.addColorStop(1, `rgb(5 7 13 / ${darkness})`);
  ctx.fillStyle = light;
  ctx.fillRect(-w, -h, w * 3, h * 3);
}

// Where eyes open in the dark at the end: x, y, size, and when.
const WATCHERS = [[3, 3, 1, 0.9], [14.5, 2.4, 1.3, 1.3], [8.6, 4.6, 0.8, 1.9], [1.8, 9.5, 1.2, 1.6], [16.4, 8.2, 0.9, 1.1],
  [4.2, 15.2, 1.4, 1.2], [13.6, 14.6, 1, 1.7], [16.6, 18, 1.2, 2.1], [8.2, 18.2, 0.9, 1.5]];

function drawNightfall(time) {
  const t = mode === 'ending' ? modeTime : ENDING_TIME;
  drawSpotlight((posX(player) + 0.5) * T, (posY(player) + 0.5) * T, 3.2 * T * (1 - clamp01(t / 0.8) ** 2), 0.8 + 0.17 * clamp01(t / 0.8));
  if (t > 0.5) {
    ctx.fillStyle = `rgb(5 7 13 / ${clamp01((t - 0.5) / 0.4).toFixed(3)})`;
    ctx.fillRect(0, 0, COLS * T, ROWS * T);
  }
  WATCHERS.forEach(([x, y, size, start], i) => {
    const opened = ease((t - start) / 0.35);
    if (opened <= 0) return;
    const blink = !calm.matches && (time + i * 1.37) % 4.1 < 0.14 ? 0.1 : 1;
    for (const side of [-1, 1]) {
      const ex = (x + 0.5) * T + side * 8 * size, ey = (y + 0.5) * T;
      ctx.fillStyle = 'rgb(255 196 60 / .16)';
      ellipse(ctx, ex, ey, 9 * size * opened);
      ctx.fillStyle = '#ffc93c';
      ellipse(ctx, ex, ey, 4.6 * size, 4 * size * opened * blink);
      ctx.fillStyle = DARK;
      ellipse(ctx, ex, ey, 1.3 * size, 3.4 * size * opened * blink);
    }
  });
}

/** Large text on top of a scene, fading and settling into place. */
function sceneText(text, y, size, start, serif = true) {
  const shown = ease((modeTime - start) / 0.45);
  if (shown <= 0) return;
  ctx.save();
  ctx.globalAlpha = shown;
  ctx.translate(COLS * T / 2, y * T);
  if (!calm.matches) ctx.scale(1.35 - 0.35 * shown, 1.35 - 0.35 * shown);
  ctx.font = serif ? `700 ${size}px "Iowan Old Style", Palatino, Georgia, serif` : `600 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6;
  ctx.strokeStyle = DARK;
  ctx.fillStyle = PALE;
  ctx.strokeText(text, 0, 0);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ---------- Garden-cleared scene ----------
// Bursts of petals: x, y, and when.
const FIREWORKS = [[4, 5.5, 0.6], [14.5, 7, 1], [9, 3.5, 1.4], [3.5, 14, 1.8], [15, 15, 2.1], [9, 10, 2.5]];
const HOPS = 5, HOP_TIME = 0.58, HOP_START = 0.15;

/** When the blossom wave, spreading from the hedgehog, reaches a spot. */
const bloomTime = (x, y) => 0.15 + Math.hypot(x - posX(player), y - posY(player)) * 0.07;

/** Chooses the blossoms and petals once, so the scene only has to place them. */
function planParty() {
  const colours = [theme.ui.berry, theme.petal, theme.apple, '#ffd23f', '#ff9ec4'];
  const pick = () => colours[rand(colours.length)];
  party = { blooms: [], petals: [] };
  open.forEach((o, k) => {
    if (!o || k === key(DEN.x, DEN.y)) return;
    const x = k % COLS + Math.random() * 0.4 - 0.2, y = Math.floor(k / COLS) + Math.random() * 0.4 - 0.2;
    party.blooms.push({ x, y, at: bloomTime(x, y), size: 5 + Math.random() * 4, turn: Math.random() * 6, colour: pick() });
  });
  FIREWORKS.forEach(([x, y, at]) => {
    const colour = pick();
    for (let i = 0; i < 26; i++) {
      party.petals.push({ x, y, at, angle: (i + Math.random()) / 26 * Math.PI * 2, reach: 1.2 + Math.random() * 2.6,
        turn: Math.random() * 6, colour: i % 3 ? colour : '#ffd23f' });
    }
  });
}

function drawBlooms() {
  for (const b of party.blooms) {
    const t = clamp01((modeTime - b.at) / 0.4);
    if (!t) continue;
    // Springs a little past full size before settling.
    const size = b.size * (calm.matches ? t : ease(t) + Math.sin(t * Math.PI) * 0.35);
    const x = (b.x + 0.5) * T, y = (b.y + 0.5) * T;
    ctx.fillStyle = b.colour;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = b.turn + i * Math.PI * 2 / 5, px = x + Math.cos(a) * size * 0.6, py = y + Math.sin(a) * size * 0.6;
      ctx.moveTo(px + size * 0.45, py);
      ctx.arc(px, py, size * 0.45, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ellipse(ctx, x, y, size * 0.32);
  }
}

/** Hunters stay until the blossoms reach them, then vanish in a puff. */
function drawLeavingHunter(h, time) {
  const t = (modeTime - bloomTime(posX(h), posY(h))) / 0.55;
  if (t < 0) { drawHunter(h, time); return; }
  if (t >= 1 || h.under || h.state === 'den') return;
  ctx.fillStyle = theme.dust;
  ctx.globalAlpha = 1 - t;
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7, r = 6 + ease(t) * 20;
    ellipse(ctx, (posX(h) + 0.5) * T + Math.cos(a) * r, (posY(h) + 0.5) * T + Math.sin(a) * r, 8 * (1 - t * 0.6));
  }
  ctx.globalAlpha = 1;
}

/** The hedgehog hops for joy, with a somersault on every other hop. */
function drawHappyPlayer() {
  const t = Math.max(0, modeTime - HOP_START) / HOP_TIME, hop = Math.floor(t), part = t < HOPS ? t - hop : 0;
  const flip = hop % 2 === 0 && !calm.matches;
  const lift = Math.sin(part * Math.PI) * (calm.matches ? 0.25 : flip ? 1.5 : 0.8);
  const squash = calm.matches || t >= HOPS ? 0 : Math.max(0, 1 - Math.min(part, 1 - part) / 0.12) * 0.2;
  const facing = player.face === LEFT ? LEFT : RIGHT;
  const x = (posX(player) + 0.5) * T, y = (posY(player) + 0.5) * T;
  const halo = ctx.createRadialGradient(x, y, 0, x, y, 2 * T);
  halo.addColorStop(0, 'rgb(255 214 110 / .4)');
  halo.addColorStop(1, 'rgb(255 214 110 / 0)');
  ctx.fillStyle = halo;
  ellipse(ctx, x, y, 2 * T);
  ctx.fillStyle = 'rgb(0 0 0 / .3)';
  ellipse(ctx, x, y + 12, 12 - lift * 3, 4 - lift);
  ctx.save();
  ctx.translate(x, y - lift * T + squash * 12);
  ctx.scale((1 + squash) * (1 + lift * 0.15), (1 - squash) * (1 + lift * 0.15));
  if (flip) ctx.rotate(part * Math.PI * 2 * (facing === LEFT ? -1 : 1));
  drawHedgehog(facing, 0);
  ctx.restore();
}

function drawFireworks() {
  for (const p of party.petals) {
    const t = (modeTime - p.at) / 1.5;
    if (t <= 0 || t >= 1) continue;
    const r = p.reach * ease(t * 1.3), a = p.turn + (calm.matches ? 0 : t * 7);
    ctx.globalAlpha = 1 - t * t;
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.ellipse((p.x + 0.5 + Math.cos(p.angle) * r) * T, (p.y + 0.5 + Math.sin(p.angle) * r + t * t * 2.2) * T, 6, 3, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawClearScene() {
  const w = COLS * T, h = ROWS * T, x = (posX(player) + 0.5) * T, y = (posY(player) + 0.5) * T;
  // Golden light, strongest as the last berry is gathered.
  const glow = ctx.createRadialGradient(x, y, 0, x, y, 15 * T);
  const strength = (calm.matches ? 0.16 : 0.16 + 0.4 * (1 - clamp01(modeTime / 0.6))) * clamp01(modeTime / 0.08);
  glow.addColorStop(0, `rgb(255 214 110 / ${strength.toFixed(3)})`);
  glow.addColorStop(1, 'rgb(255 214 110 / 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  drawFireworks();
  const closing = clamp01((modeTime - CLEAR_TIME + 0.55) / 0.5);
  if (closing) drawSpotlight(x, y, 25 * T * (1 - closing) ** 2, 1);
  const line = posY(player) > ROWS / 2 ? 5 : 16;   // keep the text clear of the hedgehog
  if (closing < 0.5) {
    sceneText('Garden cleared!', line, 60, 0.5);
    sceneText(`Night ${level} complete${apples < MAX_APPLES ? ', and you found an apple' : ''}`, line + 1.5, 24, 1, false);
  }
}

function drawScene(time) {
  const scene = sceneMode();
  const x = (posX(player) + 0.5) * T, y = (posY(player) + 0.5) * T;
  if (scene === 'caught') {
    const closing = ease((catchTime() - 0.15) / 1.1);
    drawSpotlight(x, y, (22 - 18.8 * closing) * T, 0.8 * closing);
    // One soft flash on impact.
    if (modeTime < 0.25 && !calm.matches) {
      ctx.fillStyle = `rgb(255 244 220 / ${(0.45 * (1 - modeTime / 0.25)).toFixed(3)})`;
      ctx.fillRect(0, 0, COLS * T, ROWS * T);
    }
    const line = posY(player) > ROWS / 2 ? 4 : 17;   // keep the text clear of the action
    sceneText(`The ${catcher.kind} got you!`, line, 46, 0.4);
    if (lives > 0) sceneText(lives === 1 ? 'Last life' : `${lives} lives left`, line + 1.4, 22, 0.65, false);
  } else if (nightfall && (scene === 'ending' || scene === 'over')) {
    drawNightfall(time);
    if (scene === 'ending') {
      sceneText('Game over', 10.6, 76, 1.2);
      sceneText(isRecord() ? `New best: ${score}` : `Score: ${score}`, 12.3, 26, 2, false);
    }
  } else if (scene === 'clear') {
    drawClearScene();
  } else if (scene === 'ready' && reopening && modeTime < 0.8) {
    const opened = modeTime / 0.8;
    drawSpotlight(x, y, (1 + 24 * opened * opened) * T, 0.95);
  }
}

function drawPlayer(time) {
  ctx.save();
  ctx.translate((posX(player) + 0.5) * T, (posY(player) + 0.5) * T);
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
    drawHedgehog(player.face, player.dir && mode === 'play' ? Math.sin(time * 22) * 2 : 0);
  }
  ctx.restore();
}

function drawHunter(h, time) {
  if (h.under) return;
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
  const scared = curl > 0, shut = scared || h.asleep;
  if (h.asleep > 1) ctx.scale(1 + Math.sin(time * 2.4) * 0.035, 1 - Math.sin(time * 2.4) * 0.035);   // slow breathing
  else if (h.asleep || scared) ctx.translate(Math.sin(time * 40), 0);   // stirring, or frightened
  else ctx.translate(0, Math.sin(time * 9 + h.pace) * 0.8);
  const c = (normal, pale) => { ctx.fillStyle = scared ? pale : normal; };
  const eyes = (gap, y, r) => {
    ctx.fillStyle = '#14121c';
    if (shut) {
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
    if (!shut) {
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
    if (shut) ctx.fillRect(6, -4, 5, 1.8); else ellipse(ctx, 9, -3.5, 1.7);
    ellipse(ctx, 14, 0, 1.6);
  }
  ctx.restore();
}

function draw(time) {
  const scene = sceneMode(), view = cameraView();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = theme.ui.night;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
  ctx.drawImage(garden, 0, 0);
  ctx.setTransform(scale * view.zoom, 0, 0, scale * view.zoom, view.x, view.y);
  if (scene === 'clear' && mode !== 'title') drawBlooms();
  drawBurrows(time);
  drawItems(time);
  drawMouseSteps();
  if (mode !== 'title') {
    drawTrail();
    if (!['caught', 'ending', 'over', 'clear'].includes(scene)) drawMagnetPull(time);
    if (!['caught', 'ending', 'over', 'clear'].includes(scene) && !player.under) drawPlayer(time);
    for (const h of hunters) {
      if (scene === 'clear') { drawLeavingHunter(h, time); continue; }
      drawHunter(h, time);
      if (h.asleep) drawSnooze(h, time);
    }
    if (puff) drawSeeds(time);
    if (scene === 'clear') drawHappyPlayer();
    if (scene === 'caught' || scene === 'ending') drawKnockedPlayer();
    // The darkness and text stay still while the camera moves underneath.
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawScene(time);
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
  if (tip && sceneMode() === 'play') drawTip();
  for (const p of popups) label(p.text, (p.x + 0.5) * T, (p.y + 0.2 - (1 - p.life) * 0.8) * T, 16);
  if (mode === 'ready') {
    if (newcomer && modeTime < countdown.lead) {
      ctx.save();
      ctx.translate(COLS * T / 2, 9.8 * T);
      const grow = calm.matches ? 2.4 : 2.4 * ease(modeTime / 0.6);
      ctx.scale(grow, grow);
      ctx.fillStyle = theme.ui.night;
      ellipse(ctx, 0, 0, 23);
      ctx.translate(-(DEN.x + 0.5) * T, -(DEN.y + 0.5) * T);
      drawHunter({ ...makeMover(DEN.x, DEN.y), kind: newcomer, state: 'hunt', pace: 0 }, time);
      ctx.restore();
      ctx.strokeStyle = theme.ui.night;
      ctx.fillStyle = theme.ui.moon;
      label(`The ${newcomer} arrives`, COLS * T / 2, 12.6 * T, 22);
    }
    // The night's title comes first and fades away before the numbers start.
    if (modeTime < countdown.lead) {
      const part = modeTime / countdown.lead;
      if (newcomer) {   // above the newcomer's portrait
        ctx.save();
        ctx.globalAlpha = clamp01((1 - part) * 3);
        label(`Night ${level}`, COLS * T / 2, 7.3 * T, 34);
        ctx.restore();
      } else countText(`Night ${level}`, part, 64);
    }
    const beat = Math.floor((modeTime - countdown.lead) / BEAT);
    if (beat >= 0 && beat < countdown.from) countText(String(countdown.from - beat), (modeTime - countdown.lead) / BEAT - beat);
  }
  if (mode === 'play' && goFlash > 0) countText('Go!', 1 - goFlash / 0.55);
}

/** A countdown number (or the night's title) that pops in and fades; part runs from 0 to 1 over its beat. */
function countText(text, part, size = 96) {
  ctx.save();
  ctx.globalAlpha = clamp01((1 - part) * 2.5);
  ctx.translate(COLS * T / 2, 9.8 * T);
  if (!calm.matches) { const pop = 1 + 0.6 * (1 - ease(part / 0.35)); ctx.scale(pop, pop); }
  ctx.font = `700 ${size}px "Iowan Old Style", Palatino, Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = DARK;
  ctx.fillStyle = PALE;
  ctx.strokeText(text, 0, 0);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ---------- Interface ----------
/** Switches an icon button between its two drawings and keeps its label and tooltip in step. */
function setIcon(id, on, label, shortcut) {
  const button = $(id);
  button.classList.toggle('off', !on);
  button.setAttribute('aria-label', label);
  button.title = `${label} (${shortcut})`;
}

/** One hedgehog per life; lost ones stay as faint outlines, and long rows become a count. */
function showLives() {
  const row = $('lives');
  const slots = Math.max(START_LIVES, lives);
  const brief = slots > (matchMedia('(max-width: 520px)').matches ? 3 : 5);   // one icon and a number
  const shown = `${lives}/${slots}/${brief}`;
  if (row.dataset.lives === shown) return;
  row.dataset.lives = shown;
  row.setAttribute('aria-label', `Lives: ${lives}`);
  const hog = gone => `<svg${gone ? ' class="gone"' : ''}><use href="#hedgehog"/></svg>`;
  row.innerHTML = brief
    ? `${hog(false)}<b>&times;${lives}</b>`
    : Array.from({ length: slots }, (_, i) => hog(i >= lives)).join('');
}

/** One icon per apple you can carry; used ones stay as faint outlines. */
function showApples() {
  const row = $('apples');
  if (row.dataset.apples === String(apples)) return;
  row.dataset.apples = apples;
  row.setAttribute('aria-label', `Apples: ${apples}`);
  row.innerHTML = Array.from({ length: MAX_APPLES }, (_, i) => `<svg${i < apples ? '' : ' class="gone"'}><use href="#apple"/></svg>`).join('');
}

function popScore() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('score').animate([{ transform: 'scale(1.18)', color: theme.ui.berry }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
}

function updateHud() {
  $('score').textContent = score;
  $('bestLine').textContent = isPeaceful() ? 'Just for fun' : `${rules().name} best ${best}`;
  $('level').textContent = level;
  $('bestLine').classList.toggle('record', isRecord());
  showLives();
  const left = berries.size + flowers.size;
  const done = gardenTotal && mode !== 'title' ? Math.round((1 - left / gardenTotal) * 100) : 0;
  $('progress').setAttribute('aria-valuenow', done);
  $('progress').firstElementChild.style.width = `${done}%`;
  showApples();
  setIcon('pauseBtn', mode !== 'paused', mode === 'paused' ? 'Resume' : 'Pause', 'P');
  $('pauseBtn').disabled = ['title', 'ending', 'over'].includes(mode);
}

const isRecord = () => !isPeaceful() && score > 0 && score >= best;

function updateOverlay() {
  const screens = {
    title: ['Hedgerow', 'Gather every berry in the garden before the night hunters catch you.', 'Start'],
    paused: ['Paused', 'The garden is holding its breath.', 'Resume'],
    over: [isRecord() ? 'A new best!' : 'Game over', `The ${catcher?.kind ?? 'night'} caught you on night ${level}. You scored ${score} on ${rules().name}.`, 'Play again'],
  };
  const screen = screens[mode];
  $('overlay').hidden = !screen;
  if (!screen) return;
  $('title').textContent = screen[0];
  $('message').textContent = screen[1];
  $('startBtn').textContent = screen[2];
  $('quitBtn').hidden = mode !== 'paused';
  // These cannot change in the middle of a game.
  $('mazes').hidden = $('difficulty').hidden = $('burrowChoice').hidden = mode === 'paused';
  showSettingsSummary();
  if (mode !== overlayMode) showView('main', false);   // each screen opens on its main view
  overlayMode = mode;
}

// ---------- Menu views ----------
// The menu has a main view and two smaller ones: garden settings and how to play.
let overlayMode = null, view = 'main', openedFrom = null;
const touchScreen = matchMedia('(pointer: coarse)');

function showView(name, focus = true) {
  if (name !== 'main' && view === 'main') openedFrom = document.activeElement;
  view = name;
  $('mainView').hidden = name !== 'main';
  $('settingsView').hidden = name !== 'settings';
  $('howView').hidden = name !== 'how';
  $('overlay').scrollTop = 0;
  if (name === 'main') showSettingsSummary();
  if (name === 'how') showHowToPlay();
  if (!focus) return;
  if (name === 'main') openedFrom?.focus?.();
  else $(`${name}View`).querySelector('h2').focus();
}

/** One line under the settings button, so the current choices show without opening it. */
function showSettingsSummary() {
  const parts = [theme.name, mazeId === 'random' ? 'New nightly maze' : `${MAZES[mazeId].name} maze`, `Burrows ${burrowsOn ? 'on' : 'off'}`];
  $('settingsSummary').textContent = parts.join(' · ');
}

function showHowToPlay() {
  $('controls').textContent = touchScreen.matches ? 'Swipe to move. Tap the maze to drop an apple.'
    : 'Use the arrow keys or WASD to move, or point just ahead of the hedgehog with the mouse. Press Space or click to drop an apple.';
  document.querySelector('#howView .keys').hidden = touchScreen.matches;
  paintHelpPictures();
  $('tipsBtn').textContent = 'Show item tips again';
  $('tipsBtn').hidden = !tipsSeen.size;
}

/** Draws each item and hunter beside its description, with the same code as in the maze. */
function paintHelpPictures() {
  const size = 40, dpr = window.devicePixelRatio || 1;
  const saved = { ctx, special, berries, flowers, apple, burrows, burrowRest, curl };
  try {
    berries = new Set(); flowers = new Set(); special = null; apple = null; curl = 0;
    for (const item of document.querySelectorAll('#howView [data-icon]')) {
      let picture = item.querySelector('canvas');
      if (!picture) {
        picture = document.createElement('canvas');
        picture.setAttribute('aria-hidden', 'true');
        item.prepend(picture);
      }
      picture.width = picture.height = size * dpr;
      ctx = picture.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, (size / 2 - T / 2) * dpr, (size / 2 - T / 2) * dpr);   // tile 0,0 in the middle
      const kind = item.dataset.icon;
      if (kind === 'hedgehog') { ctx.translate(T / 2, T / 2); drawHedgehog(RIGHT, 0); }
      else if (kind === 'burrow') { burrows = [{ x: 0, y: 0, pair: 0 }]; burrowRest = [0, 0]; drawBurrows(0); }
      else if (HUNTERS.some(h => h.kind === kind)) drawHunter({ ...makeMover(0, 0), kind, state: 'hunt', pace: 0, asleep: 0, under: 0 }, 0);
      else {
        flowers = new Set(kind === 'moonflower' ? [key(0, 0)] : []);
        apple = kind === 'apple' ? { x: 0, y: 0 } : null;
        special = ['sunflower', 'magnet', 'dandelion', 'beetle'].includes(kind) ? { x: 0, y: 0, life: SUN_LIFE - 0.3, kind } : null;
        drawItems(0);
      }
    }
  } finally {
    ({ ctx, special, berries, flowers, apple, burrows, burrowRest, curl } = saved);
  }
}

function primaryAction() {
  wakeAudio();
  if (mode === 'title' || mode === 'over') newGame();
  else if (mode === 'paused') togglePause();
}
/** Ends a scene early. The celebration waits a moment, so a late apple press does not cut it off. */
function skipScene() {
  if (mode === 'ending') setMode('over');
  else if (mode === 'clear' && modeTime > 0.8) modeTime = Math.max(modeTime, CLEAR_TIME - 0.55);
  else return mode === 'clear';
  return true;
}
function togglePause() {
  if (mode === 'paused') {
    // Pick up exactly where it stopped, a countdown included.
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
  showSoundState();
}

function toggleMusic() {
  music.on = !music.on;
  try { localStorage.setItem('hedgerow.music', music.on ? 'on' : 'off'); } catch { /* storage unavailable */ }
  showSoundState();
}
function showSoundState() {
  setIcon('musicBtn', music.on, music.on ? 'Turn music off' : 'Turn music on', 'N');
  setIcon('muteBtn', !muted, muted ? 'Unmute all sound' : 'Mute all sound', 'M');
}

// ---------- Theme and maze pickers ----------
function setTheme(id) {
  theme = THEMES[id];
  for (const [name, colour] of Object.entries(theme.ui)) document.documentElement.style.setProperty(`--${name}`, colour);
  document.documentElement.style.setProperty('--apple', theme.apple);
  remember('theme', id);
  paintGarden();
  paintMazePreviews();
  showSettingsSummary();
  if (view === 'how') paintHelpPictures();
}

/** A new maze every night follows the difficulty; the named ones never change. */
const mazePlan = () => (mazeId === 'random' ? { gaps: rules().gaps(level) } : MAZES[mazeId]);

/** Picks the maze for the next game and shows it on the board behind the menu. */
function setMaze(id) {
  mazeId = id;
  remember('maze', id);
  buildMaze(mazePlan());
  placeBurrows();
  berries.clear(); flowers.clear(); hunters = []; apple = null; special = null; trail = []; flying = []; magnet = 0; puff = null; nightfall = false;
  paintGarden();
}

function setDifficulty(id) {
  difficulty = id;
  remember('difficulty', id);
  if (mode !== 'title') return;   // after a game, the scoreboard keeps showing that game
  lives = START_LIVES;
  best = Number(recall(bestKey())) || 0;
  updateOverlay();
  updateHud();
}

function setBurrows(choice) {
  burrowsOn = choice === 'on';
  remember('burrows', choice);
  placeBurrows();
}

function addChoice(group, id, name, picture, chosen, onPick) {
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'radio';
  input.name = group;
  input.value = id;
  input.checked = chosen;
  input.addEventListener('change', () => onPick(id));
  label.append(input, picture, name);
  $(group).insertBefore(label, $(group).querySelector('p'));
}

function buildPickers() {
  const themeId = Object.hasOwn(THEMES, recall('theme')) ? recall('theme') : 'moonlit';
  if (Object.hasOwn(MAZES, recall('maze'))) mazeId = recall('maze');
  for (const [id, t] of Object.entries(THEMES)) {
    const swatch = document.createElement('i');
    swatch.style.background = `linear-gradient(90deg, ${t.ui.soil} 34%, ${t.top} 34% 67%, ${t.ui.berry} 67%)`;
    addChoice('themes', id, t.name, swatch, id === themeId, setTheme);
  }
  burrowsOn = recall('burrows') !== 'off';
  for (const [id, name] of [['on', 'On'], ['off', 'Off']]) {
    addChoice('burrowChoice', id, name, '', burrowsOn === (id === 'on'), setBurrows);
  }
  // Players who had chosen no hunters before difficulties existed get Stroll; everyone else, Normal.
  const earlier = recall('hunters') === '0' ? 'stroll' : 'normal';
  difficulty = Object.hasOwn(DIFFICULTIES, recall('difficulty')) ? recall('difficulty') : earlier;
  Object.keys(DIFFICULTIES).forEach((id, level) => {
    // A row of three dots under each name, filling up with difficulty.
    const dots = document.createElement('span');
    dots.className = 'dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML = [1, 2, 3].map(n => `<i${n <= level ? ' class="on"' : ''}></i>`).join('');
    addChoice('difficulty', id, DIFFICULTIES[id].name, dots, id === difficulty, setDifficulty);
  });
  for (const [id, m] of Object.entries(MAZES)) {
    m.preview = document.createElement('canvas');
    m.preview.width = COLS * 4;
    m.preview.height = ROWS * 4;
    if (m.seed) { buildMaze(m); m.tiles = open; }
    addChoice('mazes', id, m.name, m.preview, id === mazeId, setMaze);
  }
  setDifficulty(difficulty);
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
function steer(dir, held = false) {
  if (!player) return;
  player.want = dir;
  mouse.active = false;   // keys and swipes take over until the mouse moves again
  if (!held) player.wantAt = clock;
}

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Let the arrow keys and Space work the theme and maze pickers when one has focus.
  if (e.target.tagName === 'INPUT' && !$('overlay').hidden && (e.code.startsWith('Arrow') || e.code === 'Space')) return;
  if (KEYS[e.code]) { e.preventDefault(); steer(KEYS[e.code], e.repeat); return; }
  if (e.repeat) return;
  if (audio) wakeAudio();
  if (e.code === 'Escape' && view !== 'main' && !$('overlay').hidden) showView('main');
  else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  else if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'KeyN') toggleMusic();
  else if ((e.code === 'Space' || e.code === 'Enter') && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    if (!$('overlay').hidden) { if (view === 'main') primaryAction(); else showView('main'); }
    else if (!skipScene()) dropApple();
  }
});

// Buttons give up focus after use so Space goes back to dropping apples.
const onClick = (id, fn) => $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
onClick('startBtn', primaryAction);
onClick('pauseBtn', togglePause);
onClick('quitBtn', () => setMode('title'));
$('settingsBtn').addEventListener('click', () => showView('settings'));
$('howBtn').addEventListener('click', () => showView('how'));
$('tipsBtn').addEventListener('click', e => { forgetTips(); e.currentTarget.textContent = 'Tips will show again'; });
for (const button of document.querySelectorAll('#overlay .back')) button.addEventListener('click', () => showView('main'));
onClick('muteBtn', toggleMute);
onClick('musicBtn', toggleMusic);

let swipe = null;
const stageEl = $('stage');
stageEl.addEventListener('pointerdown', e => {
  if (skipScene()) return;
  if (e.pointerType === 'mouse') { dropApple(); return; }
  swipe = { x: e.clientX, y: e.clientY, tap: e.pointerType === 'touch' }; });
stageEl.addEventListener('pointermove', e => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (Math.hypot(dx, dy) < 22) return;
  steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP));
  swipe = { x: e.clientX, y: e.clientY, tap: false };
});
window.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  const board = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - board.left) / board.width * COLS - 0.5;
  mouse.y = (e.clientY - board.top) / board.height * ROWS - 0.5;
  if (mouse.active || (player && mouseGap(posX(player), posY(player)) <= mouse.reach)) mouse.active = true;
});
window.addEventListener('pointerup', () => {
  if (swipe?.tap) dropApple();   // a touch that never became a swipe
  swipe = null;
});
window.addEventListener('pointercancel', () => { swipe = null; });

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
showSoundState();
requestAnimationFrame(frame);
