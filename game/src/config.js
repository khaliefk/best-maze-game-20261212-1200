// Shared tuning for EMBERMAP: canvas geometry, level shapes, difficulty
// multipliers and the palette every renderer draws from. One place to
// rebalance the whole game without hunting through logic files.

export const VIEW = {
  width: 1280,
  height: 720,
  hudHeight: 72,
  play: { x: 16, y: 88, w: 848, h: 616 },
  panel: { x: 880, y: 88, w: 384, h: 616 },
};

export const CELL = 46; // world pixels per maze cell

// Five seeded levels: each is larger, denser and meaner than the last.
// time = seconds on the clock, loops = extra passages carved after the
// perfect maze, gates = locked doors, cracked = bombable shortcuts,
// turnstiles = edges the bell flips open or shut.
export const LEVELS = [
  { cols: 17, rows: 13, time: 150, loops: 6,  gates: 1, cracked: 3, turnstiles: 2, wisps: 0, fireflies: 10 },
  { cols: 21, rows: 15, time: 175, loops: 9,  gates: 2, cracked: 4, turnstiles: 3, wisps: 1, fireflies: 12 },
  { cols: 25, rows: 17, time: 200, loops: 12, gates: 2, cracked: 5, turnstiles: 4, wisps: 1, fireflies: 14 },
  { cols: 29, rows: 19, time: 230, loops: 15, gates: 3, cracked: 6, turnstiles: 5, wisps: 2, fireflies: 16 },
  { cols: 33, rows: 21, time: 265, loops: 18, gates: 3, cracked: 7, turnstiles: 6, wisps: 2, fireflies: 18 },
];

export const DIFFICULTIES = [
  { id: 1, name: 'EMBER',  blurb: 'gentle clock, slow wisps', timeScale: 1.35, wispSpeed: 0.72, bellEvery: 34, hearts: 4 },
  { id: 2, name: 'FLAME',  blurb: 'the intended burn',        timeScale: 1.0,  wispSpeed: 1.0,  bellEvery: 26, hearts: 3 },
  { id: 3, name: 'INFERNO', blurb: 'tight clock, hungry wisps', timeScale: 0.78, wispSpeed: 1.28, bellEvery: 20, hearts: 3 },
];

export const PLAYER = {
  radius: 13,
  walkSpeed: 172,      // world px per second
  sprintSpeed: 262,
  staminaMax: 100,
  staminaDrain: 34,    // per second while sprinting
  staminaRegen: 22,    // per second while not sprinting
  lanternBase: 252,    // px of warm light around the player
  lanternPerOil: 46,
  lanternMax: 430,
};

export const EMBER = {
  igniteAfter: 11,   // seconds after you leave a cell, your trail catches
  burnFor: 9,        // seconds a cell burns (blocked, hurts to enter)
  hurtCooldown: 1.2, // seconds between ember burns on the player
};

export const SCORE = {
  firefly: 25,
  key: 60,
  shrine: 150,
  gateOpened: 80,
  wallBombed: 70,
  levelClear: 400,
  timeBonusPerSecond: 4,
  heartBonus: 250,
};

export const PALETTE = {
  bg: '#07141a',
  panel: '#0c2029',
  panelEdge: '#1d4252',
  floorA: '#12303c',
  floorB: '#0e2833',
  floorExplored: '#17404f',
  ash: '#26221f',
  wall: '#2b6a7d',
  wallTop: '#4fa3b5',
  wallShadow: '#081d26',
  ink: '#eaf6f2',
  muted: '#9fc4bd',
  amber: '#ffb347',
  ember: '#ff7a2f',
  emberHot: '#ffd23f',
  emerald: '#2fe08a',
  emeraldDeep: '#0d7a4a',
  violet: '#b388ff',
  violetDeep: '#6a3df0',
  gold: '#ffd23f',
  red: '#ff5a5a',
  chalk: '#f4f1e6',
};
