// The living run: player, ember trail, bell, wisps, items, timers and
// score. DOM-free — input arrives as a plain object, sound and effects
// leave as events — so the same code can be simulated headless in tests.

import { CELL, DIFFICULTIES, EMBER, LEVELS, PLAYER, SCORE } from './config.js';
import { generateMaze, parseEdgeKey } from './maze.js';
import { makeRng, shuffle } from './random.js';

export const cellCenter = (c) => ({ x: (c.x + 0.5) * CELL, y: (c.y + 0.5) * CELL });
export const cellOf = (px, py) => ({ x: Math.floor(px / CELL), y: Math.floor(py / CELL) });
const key2 = (x, y) => `${x},${y}`;

export class World {
  constructor(seed = 1, difficultyId = 2) {
    this.seed = seed;
    this.difficulty = DIFFICULTIES.find((d) => d.id === difficultyId) || DIFFICULTIES[1];
    this.levelIndex = 0;
    this.score = 0;
    this.hearts = this.difficulty.hearts;
    this.totalSteps = 0;
    this.totalTime = 0;
    this.firefliesGot = 0;
    this.shrinesGot = 0;
    this.gatesOpened = 0;
    this.wallsBombed = 0;
    this.outcome = null; // 'won' | 'lost'
    this.outcomeReason = '';
    this.events = [];
    this.loadLevel(0, true);
  }

  get level() {
    return LEVELS[this.levelIndex];
  }

  loadLevel(index, freshRun = false) {
    this.levelIndex = index;
    const level = this.level;
    this.maze = generateMaze(level, this.seed * 100003 + index * 7919 + 17);
    this.rng = makeRng(this.seed * 31337 + index * 1013 + 5);
    const start = cellCenter(this.maze.start);
    this.player = {
      x: start.x, y: start.y, vx: 0, vy: 0,
      facing: { x: 1, y: 0 }, stamina: PLAYER.staminaMax,
      cell: { ...this.maze.start }, invuln: 0, hurtFlash: 0, moving: false,
    };
    this.keys = 0;
    this.bombs = 1;
    this.chalk = 3;
    this.oil = 0;
    this.levelSteps = 0;
    this.levelTimeLeft = Math.round(level.time * this.difficulty.timeScale);
    this.levelElapsed = 0;
    this.bellIn = this.difficulty.bellEvery;
    this.bellCount = 0;
    this.explored = new Set();
    this.trail = new Map(); // "x,y" -> { state: warm|burning|ash, t }
    this.chalkMarks = new Set();
    this.wisps = [];
    this.particles = [];
    this.floaters = [];
    this.path = null;
    this.banner = null;
    this.shake = 0;
    this.hintCooldown = 0;
    this.emberCooldown = 0;
    this.scoreAtLevelStart = this.score;
    this.stepsAtLevelStart = this.totalSteps;
    this.items = this.placeItems();
    this.revealAround(this.player.cell, 2);
    if (!freshRun) {
      this.showBanner(`LEVEL ${index + 1}`, this.levelHint(index), 2.6);
    }
  }

  levelHint(index) {
    return [
      'Reach the emerald exit. Your trail burns behind you.',
      'A wisp hunts here. Dead ends hide shrines — and teeth.',
      'The bell turns gates. Trust the map, then re-walk it.',
      'Bomb cracked walls for shortcuts. Sprint wisely.',
      'The last maze. Everything burns, everything rings.',
    ][index];
  }

  placeItems() {
    const maze = this.maze;
    const rng = this.rng;
    const items = [];
    const occupied = new Set([key2(maze.start.x, maze.start.y), key2(maze.exit.x, maze.exit.y)]);
    const place = (kind, cell) => {
      if (!cell || occupied.has(key2(cell.x, cell.y))) return false;
      occupied.add(key2(cell.x, cell.y));
      items.push({ kind, x: cell.x, y: cell.y, taken: false, phase: rng() * Math.PI * 2 });
      return true;
    };
    const farFirst = (cells, dist) => cells
      .filter((c) => dist[c.y][c.x] > 3)
      .sort((a, b) => dist[b.y][b.x] - dist[a.y][a.x]);

    // Keys wait in the region reachable with every gate still locked,
    // spread far apart, so each gate is a detour you plan, not a wall.
    const startDist = maze.distances(maze.start);
    const keySpots = farFirst(
      Array.from({ length: maze.rows }, (_, y) =>
        Array.from({ length: maze.cols }, (_, x) => ({ x, y }))).flat(),
      startDist,
    );
    const chosenKeys = [];
    for (const spot of keySpots) {
      if (chosenKeys.length >= maze.gateCount) break;
      if (chosenKeys.some((k) => Math.abs(k.x - spot.x) + Math.abs(k.y - spot.y) < 6)) continue;
      if (place('key', spot)) chosenKeys.push(spot);
    }
    // One spare key hides deeper, past the gates, for the greedy.
    const openDist = maze.distances(maze.start, { ignoreGates: true });
    for (const spot of farFirst(maze.deadEnds({ ignoreGates: true }), openDist)) {
      if (place('key', spot)) break;
    }

    // Shrines in far dead ends: rich, and they wake a wisp.
    let shrines = 0;
    for (const spot of shuffle(rng, farFirst(maze.deadEnds({ ignoreGates: true }), openDist))) {
      if (shrines >= 3) break;
      if (place('shrine', spot)) shrines++;
    }

    const anywhere = shuffle(rng, Array.from({ length: maze.rows }, (_, y) =>
      Array.from({ length: maze.cols }, (_, x) => ({ x, y }))).flat()
      .filter((c) => openDist[c.y][c.x] > 2));
    const scatter = (kind, count) => {
      let placed = 0;
      for (const spot of anywhere) {
        if (placed >= count) break;
        if (place(kind, spot)) placed++;
      }
    };
    scatter('bomb', 2 + this.levelIndex);
    scatter('oil', 2);
    scatter('chalk', 3);
    scatter('firefly', this.level.fireflies);
    return items;
  }

  revealAround(cell, radius) {
    for (let y = cell.y - radius; y <= cell.y + radius; y++) {
      for (let x = cell.x - radius; x <= cell.x + radius; x++) {
        if (!this.maze.inside(x, y)) continue;
        if (Math.hypot(x - cell.x, y - cell.y) <= radius + 0.4) {
          this.explored.add(key2(x, y));
        }
      }
    }
  }

  showBanner(title, sub, seconds = 2.4) {
    this.banner = { title, sub, t: seconds, total: seconds };
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  floater(x, y, text, color) {
    this.floaters.push({ x, y, text, color, t: 1.4 });
  }

  burst(x, y, color, count = 14, speed = 130) {
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const v = speed * (0.3 + this.rng() * 0.9);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
        t: 0.5 + this.rng() * 0.7, max: 1.2, color, size: 2 + this.rng() * 3,
      });
    }
  }

  lanternRadius() {
    return Math.min(PLAYER.lanternMax, PLAYER.lanternBase + this.oil * PLAYER.lanternPerOil);
  }

  burningCells() {
    const out = new Set();
    for (const [k, cell] of this.trail) if (cell.state === 'burning') out.add(k);
    return out;
  }

  /** input: { x, y, sprint, pressed:Set<string>, clickCell } */
  update(dt, input) {
    if (this.outcome) {
      this.updateFx(dt);
      return;
    }
    this.totalTime += dt;
    this.levelElapsed += dt;
    this.levelTimeLeft -= dt;
    this.hintCooldown = Math.max(0, this.hintCooldown - dt);
    this.emberCooldown = Math.max(0, this.emberCooldown - dt);
    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.player.hurtFlash = Math.max(0, this.player.hurtFlash - dt * 2);
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
    if (this.levelTimeLeft <= 0) {
      this.levelTimeLeft = 0;
      this.lose('The clock ran out in the dark.');
      return;
    }

    this.handleActions(input);
    this.movePlayer(dt, input);
    this.updateTrail(dt);
    this.updateBell(dt);
    this.updateWisps(dt);
    this.pickUpItems();
    this.updateFx(dt);

    const cell = this.player.cell;
    if (cell.x === this.maze.exit.x && cell.y === this.maze.exit.y) {
      this.clearLevel();
    }
  }

  handleActions(input) {
    if (input.clickCell) {
      const target = input.clickCell;
      const path = this.maze.findPath(this.player.cell, target, {
        keys: this.keys,
        blocked: this.burningCells(),
      });
      if (path && path.length > 1) {
        this.path = path.slice(1);
        this.emit('clickPath');
      } else if (!path) {
        // Walk as close as the maze allows instead of refusing outright:
        // the reachable cell nearest the click becomes the destination.
        const dist = this.maze.distances(this.player.cell, {
          keys: this.keys,
          blocked: this.burningCells(),
        });
        let best = null;
        let bestScore = Infinity;
        for (let y = 0; y < this.maze.rows; y++) {
          for (let x = 0; x < this.maze.cols; x++) {
            if (dist[y][x] === Infinity || dist[y][x] === 0) continue;
            const score = Math.abs(x - target.x) + Math.abs(y - target.y);
            if (score < bestScore) {
              bestScore = score;
              best = { x, y };
            }
          }
        }
        const partial = best && this.maze.findPath(this.player.cell, best, {
          keys: this.keys,
          blocked: this.burningCells(),
        });
        if (partial && partial.length > 1) {
          this.path = partial.slice(1);
          this.emit('clickPath');
          if (this.hintCooldown <= 0) {
            this.showBanner('AS CLOSE AS I CAN', 'Fire, a locked gate or a wall blocks the rest.', 1.6);
            this.hintCooldown = 2;
          }
        } else if (this.hintCooldown <= 0) {
          this.showBanner('NO ROUTE', 'Fire, a locked gate or a wall blocks that way.', 1.6);
          this.hintCooldown = 2;
        }
      } else if (this.hintCooldown <= 0) {
        this.showBanner('NO ROUTE', 'Fire, a locked gate or a wall blocks that way.', 1.6);
        this.hintCooldown = 2;
      }
    }
    if (input.pressed.has('bomb')) this.useBomb();
    if (input.pressed.has('chalk')) this.useChalk();
    if (input.pressed.has('restart')) this.restartLevel();
  }

  restartLevel() {
    this.score = this.scoreAtLevelStart;
    this.totalSteps = this.stepsAtLevelStart;
    const index = this.levelIndex;
    this.loadLevel(index);
    this.showBanner(`LEVEL ${index + 1} AGAIN`, 'The embers reset. The clock does not forgive twice.', 2.2);
    this.emit('restart');
  }

  useChalk() {
    const cell = this.player.cell;
    const k = key2(cell.x, cell.y);
    if (this.chalkMarks.has(k)) return;
    if (this.chalk <= 0) {
      if (this.hintCooldown <= 0) {
        this.showBanner('NO CHALK', 'Find a chalk bundle to mark your way.', 1.6);
        this.hintCooldown = 2;
      }
      return;
    }
    this.chalk--;
    this.chalkMarks.add(k);
    this.emit('chalk', cellCenter(cell));
    this.floater(this.player.x, this.player.y - 26, 'MARKED', '#f4f1e6');
  }

  useBomb() {
    const cell = this.player.cell;
    let best = null;
    for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
      const sp = this.maze.specialAt(cell.x, cell.y, cell.x + d.x, cell.y + d.y);
      if (sp && sp.kind === 'cracked' && !sp.open) {
        best = { sp, d };
        break;
      }
    }
    if (!best) {
      if (this.hintCooldown <= 0) {
        this.showBanner('NO CRACKED WALL', 'Stand beside a cracked wall, then press SPACE.', 1.8);
        this.hintCooldown = 2;
      }
      return;
    }
    if (this.bombs <= 0) {
      if (this.hintCooldown <= 0) {
        this.showBanner('NO BOMBS', 'Shrines and dead ends hide more ember bombs.', 1.8);
        this.hintCooldown = 2;
      }
      return;
    }
    this.bombs--;
    best.sp.open = true;
    this.wallsBombed++;
    this.score += SCORE.wallBombed;
    const at = {
      x: this.player.x + best.d.x * CELL * 0.55,
      y: this.player.y + best.d.y * CELL * 0.55,
    };
    this.burst(at.x, at.y, '#ffb347', 30, 210);
    this.burst(at.x, at.y, '#8a6a4a', 18, 140);
    this.shake = Math.max(this.shake, 7);
    this.path = null;
    this.floater(at.x, at.y - 18, `SHORTCUT +${SCORE.wallBombed}`, '#ffd23f');
    this.emit('bomb', at);
  }

  movePlayer(dt, input) {
    const p = this.player;
    let dx = input.x;
    let dy = input.y;
    if (dx !== 0 || dy !== 0) {
      this.path = null; // hands on the keys always win over click-to-walk
    } else if (this.path && this.path.length > 0) {
      const target = cellCenter(this.path[0]);
      const vx = target.x - p.x;
      const vy = target.y - p.y;
      if (Math.hypot(vx, vy) < 7) {
        this.path.shift();
      } else {
        dx = vx;
        dy = vy;
      }
    }
    const len = Math.hypot(dx, dy);
    p.moving = len > 0;
    if (!p.moving) {
      p.vx = 0;
      p.vy = 0;
      p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
      return;
    }
    dx /= len;
    dy /= len;
    p.facing = { x: dx, y: dy };
    const sprinting = input.sprint && p.stamina > 1;
    if (sprinting) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
    const speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    p.vx = dx * speed;
    p.vy = dy * speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    this.collide(p);

    const cell = cellOf(p.x, p.y);
    cell.x = Math.max(0, Math.min(this.maze.cols - 1, cell.x));
    cell.y = Math.max(0, Math.min(this.maze.rows - 1, cell.y));
    if (cell.x !== p.cell.x || cell.y !== p.cell.y) {
      // The cell you leave starts to smoulder.
      const left = key2(p.cell.x, p.cell.y);
      const old = this.trail.get(left);
      if (!old || old.state === 'ash') {
        this.trail.set(left, { state: 'warm', t: EMBER.igniteAfter });
      }
      p.cell = cell;
      this.levelSteps++;
      this.totalSteps++;
      this.revealAround(cell, 2);
      const here = this.trail.get(key2(cell.x, cell.y));
      if (here && here.state === 'warm') this.trail.delete(key2(cell.x, cell.y));
      if (here && here.state === 'burning') this.stepInFire();
      this.emit('step', { x: p.x, y: p.y, sprinting });
    }
  }

  stepInFire() {
    if (this.emberCooldown > 0 || this.player.invuln > 0) return;
    this.emberCooldown = EMBER.hurtCooldown;
    this.levelTimeLeft = Math.max(0, this.levelTimeLeft - 5);
    this.player.hurtFlash = 1;
    this.shake = Math.max(this.shake, 4);
    this.floater(this.player.x, this.player.y - 30, 'EMBER BURN -5s', '#ff7a2f');
    this.emit('burn', { x: this.player.x, y: this.player.y });
  }

  /** Circle vs wall segments around the player; gates open on touch. */
  collide(p) {
    const maze = this.maze;
    const cell = cellOf(p.x, p.y);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = cell.y - 1; y <= cell.y + 1; y++) {
        for (let x = cell.x - 1; x <= cell.x + 1; x++) {
          if (!maze.inside(x, y)) continue;
          this.collideEdge(p, x, y, x + 1, y);
          this.collideEdge(p, x, y, x, y + 1);
          if (x === 0) this.collideEdge(p, x, y, x - 1, y);
          if (y === 0) this.collideEdge(p, x, y, x, y - 1);
        }
      }
    }
  }

  collideEdge(p, x1, y1, x2, y2) {
    const maze = this.maze;
    if (maze.passable(x1, y1, x2, y2, { keys: 0 })) return;
    const sp = maze.inside(x2, y2) ? maze.specialAt(x1, y1, x2, y2) : null;
    // Segment endpoints in world pixels.
    let ax, ay, bx, by;
    if (y1 === y2) {
      ax = bx = Math.max(x1, x2) * CELL;
      ay = y1 * CELL;
      by = ay + CELL;
    } else {
      ay = by = Math.max(y1, y2) * CELL;
      ax = x1 * CELL;
      bx = ax + CELL;
    }
    const abx = bx - ax;
    const aby = by - ay;
    const t = Math.max(0, Math.min(1, ((p.x - ax) * abx + (p.y - ay) * aby) / (abx * abx + aby * aby)));
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    let dx = p.x - cx;
    let dy = p.y - cy;
    const dist = Math.hypot(dx, dy);
    const minDist = PLAYER.radius + 5;
    if (dist >= minDist) return;
    if (sp && sp.kind === 'gate' && !sp.open && this.keys > 0) {
      this.openGate(sp, cx, cy);
      return;
    }
    if (dist < 0.001) {
      dx = p.x < (ax + bx) / 2 ? -1 : 1;
      dy = 0;
    } else {
      dx /= dist;
      dy /= dist;
    }
    p.x = cx + dx * minDist;
    p.y = cy + dy * minDist;
    if (sp && sp.kind === 'gate' && !sp.open && this.hintCooldown <= 0) {
      this.showBanner('LOCKED GATE', 'Find a brass key — dead ends and far corners hide them.', 1.8);
      this.hintCooldown = 3;
      this.emit('locked', { x: cx, y: cy });
    }
    if (sp && sp.kind === 'cracked' && !sp.open && this.hintCooldown <= 0) {
      this.showBanner('CRACKED WALL', this.bombs > 0 ? 'Press SPACE to bomb it open.' : 'A bomb could open this. You have none.', 1.8);
      this.hintCooldown = 3;
    }
  }

  openGate(sp, x, y) {
    sp.open = true;
    this.keys--;
    this.gatesOpened++;
    this.score += SCORE.gateOpened;
    this.burst(x, y, '#ffd23f', 20, 150);
    this.floater(x, y - 20, `GATE OPEN +${SCORE.gateOpened}`, '#ffd23f');
    this.showBanner('GATE OPEN', 'One key spent. The way deeper is yours.', 1.8);
    this.emit('gate', { x, y });
  }

  updateTrail(dt) {
    for (const [k, cell] of this.trail) {
      if (cell.state === 'ash') continue;
      cell.t -= dt;
      if (cell.t > 0) continue;
      if (cell.state === 'warm') {
        const [x, y] = k.split(',').map(Number);
        if (x === this.player.cell.x && y === this.player.cell.y) {
          cell.t = 1.5; // never ignite under your own feet
          continue;
        }
        cell.state = 'burning';
        cell.t = EMBER.burnFor;
        const c = cellCenter({ x, y });
        this.burst(c.x, c.y, '#ff7a2f', 8, 70);
        this.emit('ignite', c);
        if (this.path && this.path.some((s) => s.x === x && s.y === y)) this.path = null;
      } else if (cell.state === 'burning') {
        cell.state = 'ash';
        cell.t = 0;
      }
    }
  }

  updateBell(dt) {
    this.bellIn -= dt;
    if (this.bellIn > 0) return;
    this.bellIn = this.difficulty.bellEvery;
    this.bellCount++;
    let flipped = 0;
    for (const [key, sp] of this.maze.special) {
      if (sp.kind !== 'turnstile') continue;
      sp.open = !sp.open;
      flipped++;
      const e = parseEdgeKey(key);
      this.explored.add(key2(e.x1, e.y1));
      this.explored.add(key2(e.x2, e.y2));
    }
    // Fog creeps back over ground you walked long ago: re-walk to refill.
    const pc = this.player.cell;
    for (const k of [...this.explored]) {
      const [x, y] = k.split(',').map(Number);
      if (Math.abs(x - pc.x) + Math.abs(y - pc.y) > 7 && this.rng() < 0.22) {
        this.explored.delete(k);
      }
    }
    this.path = null;
    this.shake = Math.max(this.shake, 3);
    this.showBanner('THE BELL TURNS THE GATES', `${flipped} turnstiles flipped. Old routes lie now.`, 2.6);
    this.emit('bell');
  }

  spawnWisp(atCell) {
    const c = cellCenter(atCell);
    this.wisps.push({
      x: c.x, y: c.y, cell: { ...atCell }, path: null, repath: 0,
      phase: this.rng() * Math.PI * 2, age: 0,
    });
  }

  updateWisps(dt) {
    // Standing wisps join from level 2, drifting in from far corners.
    const wanted = this.level.wisps;
    if (this.wisps.length < wanted && this.levelElapsed > 6 + this.wisps.length * 18) {
      const dist = this.maze.distances(this.player.cell, { ignoreGates: true });
      let far = this.maze.exit;
      let best = -1;
      for (let y = 0; y < this.maze.rows; y++) {
        for (let x = 0; x < this.maze.cols; x++) {
          if (dist[y][x] > best && dist[y][x] !== Infinity) {
            best = dist[y][x];
            far = { x, y };
          }
        }
      }
      this.spawnWisp(far);
      this.showBanner('A WISP WAKES', 'Violet light hunts you. It steals hearts and time.', 2.2);
      this.emit('wispWake');
    }
    const speed = (104 + this.levelIndex * 9) * this.difficulty.wispSpeed;
    for (const wisp of [...this.wisps]) {
      wisp.age += dt;
      wisp.repath -= dt;
      wisp.cell = cellOf(wisp.x, wisp.y);
      if (wisp.repath <= 0) {
        wisp.repath = 0.45;
        const path = this.maze.findPath(wisp.cell, this.player.cell, { ignoreGates: true });
        wisp.path = path ? path.slice(1) : null;
      }
      let tx = this.player.x;
      let ty = this.player.y;
      if (wisp.path && wisp.path.length > 0) {
        const c = cellCenter(wisp.path[0]);
        tx = c.x;
        ty = c.y;
        if (Math.hypot(tx - wisp.x, ty - wisp.y) < 8) wisp.path.shift();
      }
      const dx = tx - wisp.x;
      const dy = ty - wisp.y;
      const len = Math.hypot(dx, dy) || 1;
      wisp.x += (dx / len) * speed * dt;
      wisp.y += (dy / len) * speed * dt;
      if (Math.hypot(this.player.x - wisp.x, this.player.y - wisp.y) < 30) {
        this.wisps.splice(this.wisps.indexOf(wisp), 1);
        this.wispTouch(wisp);
      }
    }
  }

  wispTouch(wisp) {
    if (this.player.invuln > 0) return;
    this.player.invuln = 2.2;
    this.player.hurtFlash = 1;
    this.hearts--;
    this.levelTimeLeft = Math.max(0, this.levelTimeLeft - 8);
    this.shake = Math.max(this.shake, 6);
    this.burst(wisp.x, wisp.y, '#b388ff', 26, 180);
    this.floater(this.player.x, this.player.y - 34, 'WISP STEALS A HEART -8s', '#b388ff');
    this.emit('wispHit', { x: wisp.x, y: wisp.y });
    if (this.hearts <= 0) this.lose('The wisps took your last heart.');
  }

  pickUpItems() {
    const p = this.player;
    for (const item of this.items) {
      if (item.taken) continue;
      const c = cellCenter(item);
      if (Math.hypot(p.x - c.x, p.y - c.y) > 27) continue;
      item.taken = true;
      if (item.kind === 'firefly') {
        this.firefliesGot++;
        this.score += SCORE.firefly;
        this.floater(c.x, c.y - 16, `+${SCORE.firefly}`, '#ffe98a');
        this.burst(c.x, c.y, '#ffe98a', 10, 90);
        this.emit('firefly', c);
      } else if (item.kind === 'key') {
        this.keys++;
        this.score += SCORE.key;
        this.floater(c.x, c.y - 16, 'BRASS KEY', '#ffd23f');
        this.showBanner('BRASS KEY', 'Walk into a locked gate to spend it.', 1.8);
        this.burst(c.x, c.y, '#ffd23f', 16, 120);
        this.emit('key', c);
      } else if (item.kind === 'bomb') {
        this.bombs++;
        this.floater(c.x, c.y - 16, 'EMBER BOMB', '#ffb347');
        this.emit('pickup', c);
      } else if (item.kind === 'oil') {
        this.oil++;
        this.levelTimeLeft += 6;
        this.floater(c.x, c.y - 16, 'LANTERN OIL +6s', '#ffb347');
        this.showBanner('LANTERN BRIGHTER', 'Your light reaches farther now.', 1.8);
        this.emit('pickup', c);
      } else if (item.kind === 'chalk') {
        this.chalk += 3;
        this.floater(c.x, c.y - 16, 'CHALK +3', '#f4f1e6');
        this.emit('pickup', c);
      } else if (item.kind === 'shrine') {
        this.shrinesGot++;
        this.score += SCORE.shrine;
        const gift = ['bomb', 'key', 'oil'][Math.floor(this.rng() * 3)];
        if (gift === 'bomb') this.bombs++;
        if (gift === 'key') this.keys++;
        if (gift === 'oil') this.oil++;
        this.floater(c.x, c.y - 20, `SHRINE +${SCORE.shrine} & ${gift.toUpperCase()}`, '#2fe08a');
        this.burst(c.x, c.y, '#2fe08a', 24, 150);
        this.showBanner('SHRINE CLAIMED', 'Riches — and something violet wakes behind you.', 2.2);
        this.spawnWisp({ x: item.x, y: item.y });
        this.emit('shrine', c);
      }
    }
  }

  clearLevel() {
    const timeBonus = Math.round(this.levelTimeLeft) * SCORE.timeBonusPerSecond;
    this.score += SCORE.levelClear + timeBonus;
    this.emit('levelClear', { x: this.player.x, y: this.player.y });
    if (this.levelIndex >= LEVELS.length - 1) {
      this.score += this.hearts * SCORE.heartBonus;
      this.outcome = 'won';
      this.outcomeReason = 'You outran the fire through all five mazes.';
      this.emit('win');
      return;
    }
    const cleared = this.levelIndex + 1;
    if (cleared % 2 === 0 && this.hearts < 5) this.hearts++;
    this.loadLevel(this.levelIndex + 1);
    this.showBanner(
      `LEVEL ${cleared} CLEAR  +${SCORE.levelClear + timeBonus}`,
      `Time bonus ${timeBonus}. ${this.levelHint(this.levelIndex)}`,
      3,
    );
  }

  lose(reason) {
    if (this.outcome) return;
    this.outcome = 'lost';
    this.outcomeReason = reason;
    this.emit('lose');
  }

  updateFx(dt) {
    this.shake = Math.max(0, this.shake - dt * 22);
    for (const particle of this.particles) {
      particle.t -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.92;
      particle.vy = particle.vy * 0.92 - 26 * dt;
    }
    this.particles = this.particles.filter((p) => p.t > 0);
    for (const floater of this.floaters) {
      floater.t -= dt;
      floater.y -= 34 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.t > 0);
  }

  grade() {
    if (this.outcome !== 'won') return '—';
    if (this.score >= 5200) return 'S';
    if (this.score >= 4300) return 'A';
    if (this.score >= 3400) return 'B';
    if (this.score >= 2500) return 'C';
    return 'D';
  }

  stats() {
    return {
      score: this.score,
      level: this.levelIndex + 1,
      steps: this.totalSteps,
      time: this.totalTime,
      fireflies: this.firefliesGot,
      shrines: this.shrinesGot,
      gates: this.gatesOpened,
      wallsBombed: this.wallsBombed,
      hearts: this.hearts,
      grade: this.grade(),
    };
  }
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
