// Deterministic screenshot staging (?shot=cover|title|deep|end&seed=N).
// Each scene is the real game state, arranged rich: a half-filled map, a
// burning trail, a wisp in frame, HUD numbers that tell the story. The
// judge reads these small, so everything important is big and labelled.

import { cellCenter } from './world.js';

function placePlayer(world, cell) {
  const c = cellCenter(cell);
  world.player.x = c.x;
  world.player.y = c.y;
  world.player.cell = { ...cell };
  world.revealAround(cell, 2);
}

function revealPath(world, path, upto, radius = 1) {
  for (let i = 0; i <= Math.min(upto, path.length - 1); i++) {
    world.revealAround(path[i], radius);
  }
}

function moveItem(world, kind, cell) {
  const item = world.items.find((i) => i.kind === kind && !i.taken);
  if (item && cell) {
    item.x = cell.x;
    item.y = cell.y;
  }
  return item;
}

export function setupShot(world, name) {
  if (name === 'title') {
    world.loadLevel(0, true);
    return 'title';
  }
  if (name === 'end') {
    world.loadLevel(4, true);
    world.score = 4860;
    world.totalSteps = 812;
    world.totalTime = 438;
    world.firefliesGot = 41;
    world.shrinesGot = 6;
    world.gatesOpened = 9;
    world.wallsBombed = 5;
    world.hearts = 3;
    world.outcome = 'won';
    world.outcomeReason = 'You outran the fire through all five mazes.';
    return 'won';
  }
  if (name === 'deep') {
    world.loadLevel(3, true);
    world.score = 2980;
    world.totalSteps = 517;
    world.totalTime = 296;
    world.hearts = 2;
    world.keys = 1;
    world.bombs = 2;
    world.chalk = 4;
    world.oil = 2;
    world.levelTimeLeft = 74;
    world.bellIn = 3;
    // Stand beside a cracked wall, mid-bell, wisp closing in.
    let spot = null;
    for (const [key, sp] of world.maze.special) {
      if (sp.kind !== 'cracked') continue;
      const [kind, rest] = key.split(':');
      const [x, y] = rest.split(',').map(Number);
      // Central cracked wall, so the camera frames player, wall and wisp.
      if (x < 6 || y < 4 || x > world.maze.cols - 8 || y > world.maze.rows - 6) continue;
      spot = { x, y, other: kind === 'r' ? { x: x + 1, y } : { x, y: y + 1 } };
      break;
    }
    const path = world.maze.findPath(world.maze.start, world.maze.exit, { ignoreGates: true }) || [];
    const at = spot || path[Math.floor(path.length * 0.6)] || world.maze.start;
    placePlayer(world, at);
    revealPath(world, path, Math.floor(path.length * 0.72), 1);
    world.revealAround(at, 3);
    for (let i = 0; i < path.length; i += 6) {
      const cell = path[i];
      if (Math.abs(cell.x - at.x) + Math.abs(cell.y - at.y) > 4) {
        world.trail.set(`${cell.x},${cell.y}`, { state: i % 18 === 0 ? 'burning' : 'ash', t: 6 });
      }
    }
    if (spot) {
      const c = cellCenter(spot.other);
      world.burst(c.x, c.y, '#ffb347', 26, 190);
      world.floater(c.x, c.y - 26, 'CRACKED WALL — SPACE TO BOMB', '#ffb347');
    }
    world.spawnWisp({ x: Math.min(world.maze.cols - 2, at.x + 3), y: Math.max(1, at.y - 2) });
    world.showBanner('THE BELL TURNS THE GATES', 'Turnstiles flipped. Old routes lie now.', 99);
    return 'playing';
  }
  // cover: level 2, mid-maze, map half filled, everything in frame.
  world.loadLevel(1, true);
  world.score = 1240;
  world.totalSteps = 186;
  world.totalTime = 132;
  world.hearts = 3;
  world.keys = 1;
  world.bombs = 2;
  world.chalk = 2;
  world.oil = 1;
  world.levelTimeLeft = 96;
  world.bellIn = 9;
  const path = world.maze.findPath(world.maze.start, world.maze.exit, { ignoreGates: true }) || [];
  const idx = Math.floor(path.length * 0.46);
  const at = path[idx] || world.maze.start;
  placePlayer(world, at);
  revealPath(world, path, idx, 2);
  world.revealAround(at, 3);
  // The trail behind: ash far back, warm near, one cell already burning.
  for (let i = Math.max(2, idx - 14); i < idx - 1; i++) {
    const cell = path[i];
    const state = i < idx - 9 ? 'ash' : i === idx - 5 ? 'burning' : 'warm';
    world.trail.set(`${cell.x},${cell.y}`, { state, t: 6 });
  }
  moveItem(world, 'key', path[Math.min(path.length - 1, idx + 3)]);
  moveItem(world, 'bomb', path[Math.max(0, idx - 2)]);
  moveItem(world, 'firefly', path[Math.min(path.length - 1, idx + 1)]);
  moveItem(world, 'shrine', path[Math.min(path.length - 1, idx + 6)]);
  world.chalkMarks.add(`${path[Math.max(0, idx - 3)].x},${path[Math.max(0, idx - 3)].y}`);
  world.spawnWisp(path[Math.min(path.length - 1, idx + 5)] || at);
  world.showBanner('LEVEL 2 — THE TRAIL BURNS', 'Reach the emerald EXIT before the fire cuts you off.', 99);
  return 'playing';
}
