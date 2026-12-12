// Maze generation and graph queries. Pure data, no DOM: a maze is a grid
// of cells with a wall flag on each cell's right and bottom edge, plus a
// map of special edges (locked gates, cracked walls, bell turnstiles).
// The world and the headless tests both build on this file.

import { makeRng, shuffle } from './random.js';

export const DIRS = [
  { dx: 1, dy: 0, name: 'east' },
  { dx: -1, dy: 0, name: 'west' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: 0, dy: -1, name: 'north' },
];

/** Canonical key for the edge between two adjacent cells. */
export function edgeKey(x1, y1, x2, y2) {
  if (y1 === y2) return `r:${Math.min(x1, x2)},${y1}`;
  return `d:${x1},${Math.min(y1, y2)}`;
}

export function parseEdgeKey(key) {
  const [kind, rest] = key.split(':');
  const [x, y] = rest.split(',').map(Number);
  return kind === 'r'
    ? { x1: x, y1: y, x2: x + 1, y2: y, vertical: true }
    : { x1: x, y1: y, x2: x, y2: y + 1, vertical: false };
}

export class Maze {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    // right[y][x]: wall between (x,y) and (x+1,y); down[y][x]: between
    // (x,y) and (x,y+1). The outer border is implicit and always solid.
    this.right = Array.from({ length: rows }, () => new Array(cols).fill(true));
    this.down = Array.from({ length: rows }, () => new Array(cols).fill(true));
    this.special = new Map(); // edgeKey -> { kind, open }
    this.start = { x: 0, y: rows - 1 };
    this.exit = { x: cols - 1, y: 0 };
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  /** Is there a plain wall (ignoring specials) between adjacent cells? */
  hasWall(x1, y1, x2, y2) {
    if (!this.inside(x2, y2)) return true;
    if (y1 === y2) return this.right[y1][Math.min(x1, x2)];
    return this.down[Math.min(y1, y2)][x1];
  }

  carve(x1, y1, x2, y2) {
    if (y1 === y2) this.right[y1][Math.min(x1, x2)] = false;
    else this.down[Math.min(y1, y2)][x1] = false;
  }

  seal(x1, y1, x2, y2) {
    if (y1 === y2) this.right[y1][Math.min(x1, x2)] = true;
    else this.down[Math.min(y1, y2)][x1] = true;
  }

  specialAt(x1, y1, x2, y2) {
    return this.special.get(edgeKey(x1, y1, x2, y2)) || null;
  }

  /**
   * Can a walker cross from (x1,y1) to (x2,y2) right now?
   * opts: { keys: number (a locked gate opens if keys>0 and consumeKeys
   * is not set false — callers decide), ignoreGates, ignoreCracked }
   * Burning cells are the world's business, not the maze's.
   */
  passable(x1, y1, x2, y2, opts = {}) {
    if (!this.inside(x2, y2)) return false;
    const sp = this.specialAt(x1, y1, x2, y2);
    if (sp) {
      if (sp.kind === 'gate') return sp.open || opts.ignoreGates || (opts.keys || 0) > 0;
      if (sp.kind === 'cracked') return sp.open || opts.ignoreCracked;
      if (sp.kind === 'turnstile') return sp.open;
    }
    return !this.hasWall(x1, y1, x2, y2);
  }

  neighbours(x, y, opts = {}) {
    const out = [];
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (opts.blocked && opts.blocked.has(`${nx},${ny}`)) continue;
      if (this.passable(x, y, nx, ny, opts)) out.push({ x: nx, y: ny });
    }
    return out;
  }

  degree(x, y, opts = {}) {
    return this.neighbours(x, y, opts).length;
  }

  /** Breadth-first shortest path as a list of cells, or null. */
  findPath(from, to, opts = {}) {
    if (from.x === to.x && from.y === to.y) return [{ ...from }];
    const key = (x, y) => y * this.cols + x;
    const prev = new Map([[key(from.x, from.y), null]]);
    const queue = [{ x: from.x, y: from.y }];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const n of this.neighbours(cur.x, cur.y, opts)) {
        const k = key(n.x, n.y);
        if (prev.has(k)) continue;
        prev.set(k, cur);
        if (n.x === to.x && n.y === to.y) {
          const path = [n];
          let p = cur;
          while (p) {
            path.push(p);
            p = prev.get(key(p.x, p.y));
          }
          return path.reverse();
        }
        queue.push(n);
      }
    }
    return null;
  }

  /** Distance field from a cell (Infinity where unreachable). */
  distances(from, opts = {}) {
    const dist = Array.from({ length: this.rows }, () => new Array(this.cols).fill(Infinity));
    dist[from.y][from.x] = 0;
    const queue = [{ x: from.x, y: from.y }];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const n of this.neighbours(cur.x, cur.y, opts)) {
        if (dist[n.y][n.x] !== Infinity) continue;
        dist[n.y][n.x] = dist[cur.y][cur.x] + 1;
        queue.push(n);
      }
    }
    return dist;
  }

  deadEnds(opts = {}) {
    const out = [];
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (this.degree(x, y, opts) === 1) out.push({ x, y });
      }
    }
    return out;
  }

  /** Every interior edge as {x1,y1,x2,y2,key,wall,special}. */
  allEdges() {
    const out = [];
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (x + 1 < this.cols) {
          out.push({ x1: x, y1: y, x2: x + 1, y2: y, key: edgeKey(x, y, x + 1, y), wall: this.right[y][x] });
        }
        if (y + 1 < this.rows) {
          out.push({ x1: x, y1: y, x2: x, y2: y + 1, key: edgeKey(x, y, x, y + 1), wall: this.down[y][x] });
        }
      }
    }
    for (const e of out) e.special = this.special.get(e.key) || null;
    return out;
  }
}

/**
 * Generate one level: a perfect maze (iterative backtracker), extra loops
 * so routes can change, an exit at the far end of the longest walk, then
 * gates on the solution path, cracked shortcut walls, and turnstiles the
 * bell flips. Keys are placed by the world inside the start region, so a
 * locked gate can never hide its own key.
 */
export function generateMaze(level, seed) {
  const rng = makeRng(seed);
  const maze = new Maze(level.cols, level.rows);
  const visited = Array.from({ length: level.rows }, () => new Array(level.cols).fill(false));
  const stack = [{ x: 0, y: level.rows - 1 }];
  visited[level.rows - 1][0] = true;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ x: cur.x + d.dx, y: cur.y + d.dy }))
      .filter((n) => maze.inside(n.x, n.y) && !visited[n.y][n.x]);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = options[Math.floor(rng() * options.length)];
    maze.carve(cur.x, cur.y, next.x, next.y);
    visited[next.y][next.x] = true;
    stack.push(next);
  }

  // Carve loops: alternate routes make gates, bombs and the bell matter.
  const loopEdges = [];
  let guard = 0;
  while (loopEdges.length < level.loops && guard++ < 400) {
    const x = Math.floor(rng() * level.cols);
    const y = Math.floor(rng() * level.rows);
    const d = DIRS[Math.floor(rng() * DIRS.length)];
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (!maze.inside(nx, ny) || !maze.hasWall(x, y, nx, ny)) continue;
    maze.carve(x, y, nx, ny);
    loopEdges.push(edgeKey(x, y, nx, ny));
  }

  // Exit: the cell farthest (by walking) from the start, biased to the
  // far corner so the compass has a clear story to tell.
  const dist = maze.distances(maze.start);
  let best = -1;
  for (let y = 0; y < level.rows; y++) {
    for (let x = 0; x < level.cols; x++) {
      const score = dist[y][x] + (x - y) * 0.35;
      if (score > best) {
        best = score;
        maze.exit = { x, y };
      }
    }
  }

  const solution = maze.findPath(maze.start, maze.exit) || [];
  const solutionEdges = new Set();
  for (let i = 1; i < solution.length; i++) {
    solutionEdges.add(edgeKey(solution[i - 1].x, solution[i - 1].y, solution[i].x, solution[i].y));
  }

  // Locked gates sit on the solution path, spread along it, never in the
  // first or last few steps. A key waits in the start region for each.
  const gateEdges = [];
  if (solution.length > 10) {
    const slots = [];
    for (let i = 0; i < level.gates; i++) {
      const at = Math.floor(((i + 1) / (level.gates + 1)) * (solution.length - 1));
      slots.push(Math.max(4, Math.min(solution.length - 5, at)));
    }
    for (const at of slots) {
      const a = solution[at];
      const b = solution[at + 1];
      if (!a || !b) continue;
      const key = edgeKey(a.x, a.y, b.x, b.y);
      if (maze.special.has(key)) continue;
      maze.special.set(key, { kind: 'gate', open: false });
      gateEdges.push(key);
    }
  }

  // Cracked walls: solid edges a bomb can turn into a shortcut. Prefer
  // walls whose two sides are far apart by walking, so the shortcut pays.
  const wallEdges = shuffle(rng, maze.allEdges().filter((e) => e.wall && !maze.special.has(e.key)));
  const distFromStart = maze.distances(maze.start, { ignoreGates: true });
  wallEdges.sort((a, b) => {
    const gain = (e) => Math.abs(distFromStart[e.y1][e.x1] - distFromStart[e.y2][e.x2]);
    return gain(b) - gain(a);
  });
  let cracked = 0;
  for (const e of wallEdges) {
    if (cracked >= level.cracked) break;
    if (Math.abs(distFromStart[e.y1][e.x1] - distFromStart[e.y2][e.x2]) < 5) continue;
    maze.special.set(e.key, { kind: 'cracked', open: false });
    cracked++;
  }

  // Turnstiles: half are open loop passages the bell can shut, half are
  // sealed passages the bell can open. Never on the solution path, so the
  // bell reroutes you but can never strand you.
  const openCandidates = shuffle(rng, loopEdges.filter((k) => !solutionEdges.has(k) && !maze.special.has(k)));
  const shutCandidates = shuffle(rng, maze.allEdges()
    .filter((e) => e.wall && !maze.special.has(e.key))
    .map((e) => e.key));
  for (let i = 0; i < level.turnstiles; i++) {
    if (i % 2 === 0 && openCandidates.length > 0) {
      maze.special.set(openCandidates.pop(), { kind: 'turnstile', open: true });
    } else if (shutCandidates.length > 0) {
      maze.special.set(shutCandidates.pop(), { kind: 'turnstile', open: false });
    }
  }

  maze.solutionLength = solution.length - 1;
  maze.gateCount = gateEdges.length;
  return maze;
}
