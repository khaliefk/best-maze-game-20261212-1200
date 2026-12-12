// All drawing: the lantern-lit maze, HUD, fog minimap, title and end
// screens. Canvas 2D only, no images — every stone, flame and icon is
// vector shapes, so the game is one static folder with no assets.

import { CELL, DIFFICULTIES, PALETTE, VIEW } from './config.js';
import { hash01 } from './random.js';
import { cellCenter, formatTime } from './world.js';

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
export const START_RECT = { x: 490, y: 566, w: 300, h: 62 };
export const DIFF_RECTS = [0, 1, 2].map((i) => ({ x: 340 + i * 210, y: 452, w: 190, h: 84 }));

export function cameraFor(world) {
  const { play } = VIEW;
  const worldW = world.maze.cols * CELL;
  const worldH = world.maze.rows * CELL;
  const clamp = (v, max) => Math.max(0, Math.min(Math.max(0, max), v));
  return {
    x: clamp(world.player.x - play.w / 2, worldW - play.w),
    y: clamp(world.player.y - play.h / 2, worldH - play.h),
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, value, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

export function drawGame(ctx, world, screen, opts) {
  const { time } = opts;
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const camera = cameraFor(world);
  drawPlayfield(ctx, world, camera, time);
  drawHud(ctx, world, opts);
  drawPanel(ctx, world, time, opts);
  if (world.banner && screen === 'playing') drawBanner(ctx, world, camera);
  if (screen === 'title') drawTitle(ctx, world, time, opts);
  if (screen === 'paused') drawPaused(ctx, world);
  if (screen === 'won' || screen === 'lost') drawEnd(ctx, world, screen, time);
  return camera;
}

function drawPlayfield(ctx, world, camera, time) {
  const { play } = VIEW;
  const shakeX = world.shake > 0 ? (hash01(Math.floor(time * 40), 1) - 0.5) * world.shake * 2 : 0;
  const shakeY = world.shake > 0 ? (hash01(Math.floor(time * 40), 2) - 0.5) * world.shake * 2 : 0;
  ctx.save();
  roundRect(ctx, play.x, play.y, play.w, play.h, 14);
  ctx.clip();
  ctx.fillStyle = '#081b23';
  ctx.fillRect(play.x, play.y, play.w, play.h);
  ctx.translate(play.x - camera.x + shakeX, play.y - camera.y + shakeY);

  const maze = world.maze;
  const x0 = Math.max(0, Math.floor(camera.x / CELL) - 1);
  const y0 = Math.max(0, Math.floor(camera.y / CELL) - 1);
  const x1 = Math.min(maze.cols - 1, Math.floor((camera.x + play.w) / CELL) + 1);
  const y1 = Math.min(maze.rows - 1, Math.floor((camera.y + play.h) / CELL) + 1);

  // Stone floors, checkerboarded with deterministic speckles.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const trail = world.trail.get(`${x},${y}`);
      let fill = (x + y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
      if (trail && trail.state === 'ash') fill = PALETTE.ash;
      if (trail && trail.state === 'warm') fill = '#2c2016';
      if (trail && trail.state === 'burning') fill = '#8a3408';
      ctx.fillStyle = fill;
      ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      for (let i = 0; i < 3; i++) {
        const sx = x * CELL + 6 + hash01(x, y, i) * (CELL - 12);
        const sy = y * CELL + 6 + hash01(y, x, i + 9) * (CELL - 12);
        ctx.fillRect(sx, sy, 3, 3);
      }
      if (trail && trail.state === 'warm') drawSmoulder(ctx, x, y, time);
      if (trail && trail.state === 'burning') drawBurningCell(ctx, x, y, time);
      if (world.chalkMarks.has(`${x},${y}`)) drawChalkMark(ctx, x, y);
    }
  }

  drawExit(ctx, world, time);
  drawStartMark(ctx, world);
  for (const item of world.items) {
    if (item.taken || item.x < x0 || item.x > x1 || item.y < y0 || item.y > y1) continue;
    drawItem(ctx, item, time);
  }
  if (world.path) drawPath(ctx, world, time);
  drawWalls(ctx, world, x0, y0, x1, y1, time);
  for (const wisp of world.wisps) drawWisp(ctx, wisp, time);
  drawPlayer(ctx, world, time);
  drawParticles(ctx, world);
  for (const floater of world.floaters) {
    ctx.globalAlpha = Math.min(1, floater.t);
    text(ctx, floater.text, floater.x, floater.y, 17, floater.color, 'center', 800);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // Lantern darkness: warm light near the player, deep teal beyond.
  const px = play.x + world.player.x - camera.x;
  const py = play.y + world.player.y - camera.y;
  const radius = world.lanternRadius();
  ctx.save();
  roundRect(ctx, play.x, play.y, play.w, play.h, 14);
  ctx.clip();
  const glow = ctx.createRadialGradient(px, py, radius * 0.25, px, py, radius * 1.55);
  glow.addColorStop(0, 'rgba(255,170,60,0.10)');
  glow.addColorStop(0.45, 'rgba(4,16,22,0.06)');
  glow.addColorStop(0.78, 'rgba(3,12,18,0.52)');
  glow.addColorStop(1, 'rgba(2,8,13,0.82)');
  ctx.fillStyle = glow;
  ctx.fillRect(play.x, play.y, play.w, play.h);
  if (world.player.hurtFlash > 0) {
    ctx.fillStyle = `rgba(255,60,40,${world.player.hurtFlash * 0.22})`;
    ctx.fillRect(play.x, play.y, play.w, play.h);
  }
  ctx.restore();
  drawFireAfterDark(ctx, world, camera, time);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, play.x, play.y, play.w, play.h, 14);
  ctx.stroke();
}

// One layered flame tongue: red body, orange mid, yellow core, white
// heart. Big and high-contrast so a burning cell reads as FIRE even
// shrunk to thumbnail size, unlike the brown cell it replaced.
function drawFlame(ctx, cx, baseY, w, h, sway) {
  const layers = [
    ['#e63c0e', 1, 1],
    ['#ff7a1f', 0.72, 0.78],
    ['#ffd23f', 0.46, 0.55],
    ['#fff6d8', 0.24, 0.34],
  ];
  for (const [color, wf, hf] of layers) {
    const lw = (w * wf) / 2;
    const lh = h * hf;
    const tipX = cx + sway * wf;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tipX, baseY - lh);
    ctx.quadraticCurveTo(cx + lw, baseY - lh * 0.42, cx + lw * 0.82, baseY);
    ctx.quadraticCurveTo(cx, baseY + 4, cx - lw * 0.82, baseY);
    ctx.quadraticCurveTo(cx - lw, baseY - lh * 0.42, tipX, baseY - lh);
    ctx.fill();
  }
}

function drawSmoulder(ctx, x, y, time) {
  // Smouldering is NOT fire yet: charcoal floor, glowing cracks and
  // ember dots, no flame shape. The contrast with drawBurningCell is
  // the warning that this cell is about to ignite.
  const c = cellCenter({ x, y });
  const pulse = 0.5 + 0.5 * Math.sin(time * 5 + x * 1.7 + y);
  ctx.strokeStyle = `rgba(255,106,31,${0.35 + pulse * 0.4})`;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c.x - 14, c.y + 8);
  ctx.lineTo(c.x - 4, c.y + 1);
  ctx.lineTo(c.x + 5, c.y + 7);
  ctx.lineTo(c.x + 14, c.y - 1);
  ctx.moveTo(c.x - 4, c.y + 1);
  ctx.lineTo(c.x - 1, c.y - 10);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const ex = c.x + (hash01(x, y, i + 31) - 0.5) * 28;
    const ey = c.y + (hash01(y, x, i + 41) - 0.5) * 24;
    ctx.fillStyle = `rgba(255,${140 + Math.floor(pulse * 60)},47,${0.55 + pulse * 0.4})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 2.2 + pulse * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBurningCell(ctx, x, y, time) {
  const c = cellCenter({ x, y });
  const flicker = Math.sin(time * 11 + x * 2.3 + y * 1.7) * 3;
  // Hot floor glow under the flames.
  const glow = ctx.createRadialGradient(c.x, c.y + 6, 2, c.x, c.y + 6, 30);
  glow.addColorStop(0, 'rgba(255,150,40,0.75)');
  glow.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c.x, c.y + 6, 30, 0, Math.PI * 2);
  ctx.fill();
  // Two side tongues behind one big central flame.
  drawFlame(ctx, c.x - 13, c.y + 15, 17, 26 + flicker, -flicker * 0.7);
  drawFlame(ctx, c.x + 13, c.y + 15, 17, 29 - flicker, flicker * 0.7);
  drawFlame(ctx, c.x, c.y + 16, 30, 42 + flicker * 1.4, flicker);
  // Rising sparks.
  for (let i = 0; i < 4; i++) {
    const rise = (time * 30 + i * 11 + hash01(x, y, i + 20) * 16) % 34;
    const sx = c.x + (hash01(y, x, i + 50) - 0.5) * 26 + Math.sin(time * 6 + i) * 2;
    ctx.fillStyle = `rgba(255,210,63,${0.9 - rise / 40})`;
    ctx.beginPath();
    ctx.arc(sx, c.y + 10 - rise, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(40,10,2,0.78)';
  roundRect(ctx, c.x - 17, c.y + 13, 34, 13, 6);
  ctx.fill();
  text(ctx, 'FIRE', c.x, c.y + 20, 10, '#ffd23f', 'center', 900);
}

// Fire makes its own light: burning and smouldering cells are redrawn
// over the lantern darkness, so a burning trail stays readable as fire
// across the maze instead of sinking into brown shadow. Kept smaller
// than the exit archway so the emerald doorway stays the focal point.
function drawFireAfterDark(ctx, world, camera, time) {
  const { play } = VIEW;
  ctx.save();
  roundRect(ctx, play.x, play.y, play.w, play.h, 14);
  ctx.clip();
  for (const [key, trail] of world.trail) {
    if (trail.state !== 'burning' && trail.state !== 'warm') continue;
    const [cx, cy] = key.split(',').map(Number);
    const c = cellCenter({ x: cx, y: cy });
    const sx = play.x + c.x - camera.x;
    const sy = play.y + c.y - camera.y;
    if (sx < play.x - CELL || sx > play.x + play.w + CELL
      || sy < play.y - CELL || sy > play.y + play.h + CELL) continue;
    if (trail.state === 'warm') {
      const pulse = 0.5 + 0.5 * Math.sin(time * 5 + cx * 1.7 + cy);
      ctx.fillStyle = `rgba(255,122,47,${0.35 + pulse * 0.35})`;
      ctx.beginPath();
      ctx.arc(sx, sy + 2, 4.5 + pulse * 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    const glow = ctx.createRadialGradient(sx, sy + 4, 2, sx, sy + 4, 40);
    glow.addColorStop(0, 'rgba(255,140,35,0.5)');
    glow.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy + 4, 40, 0, Math.PI * 2);
    ctx.fill();
    const onPlayer = world.player.cell.x === cx && world.player.cell.y === cy;
    if (!onPlayer) {
      const flicker = Math.sin(time * 11 + cx * 2.3 + cy * 1.7) * 2.4;
      drawFlame(ctx, sx, sy + 15, 26, 37 + flicker * 1.3, flicker);
    }
  }
  ctx.restore();
}

function drawChalkMark(ctx, x, y) {
  const c = cellCenter({ x, y });
  ctx.strokeStyle = PALETTE.chalk;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c.x - 10, c.y - 10);
  ctx.lineTo(c.x + 10, c.y + 10);
  ctx.moveTo(c.x + 10, c.y - 10);
  ctx.lineTo(c.x - 10, c.y + 10);
  ctx.stroke();
}

function drawStartMark(ctx, world) {
  const c = cellCenter(world.maze.start);
  ctx.strokeStyle = 'rgba(159,196,189,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c.x, c.y, 15, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, 'START', c.x, c.y + 26, 10, PALETTE.muted, 'center', 800);
}

function drawExit(ctx, world, time) {
  const c = cellCenter(world.maze.exit);
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
  const beam = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, 74);
  beam.addColorStop(0, `rgba(47,224,138,${0.5 + pulse * 0.25})`);
  beam.addColorStop(1, 'rgba(47,224,138,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.arc(c.x, c.y, 74, 0, Math.PI * 2);
  ctx.fill();
  // Emerald archway with a bright doorway.
  ctx.fillStyle = PALETTE.emeraldDeep;
  roundRect(ctx, c.x - 17, c.y - 21, 34, 42, 15);
  ctx.fill();
  ctx.fillStyle = PALETTE.emerald;
  roundRect(ctx, c.x - 12, c.y - 17, 24, 38, 11);
  ctx.fill();
  ctx.fillStyle = '#d9ffe9';
  roundRect(ctx, c.x - 6, c.y - 12, 12, 33, 6);
  ctx.fill();
  ctx.strokeStyle = `rgba(47,224,138,${0.5 + pulse * 0.5})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c.x, c.y, 25 + pulse * 5, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, 'EXIT', c.x, c.y - 32, 15, PALETTE.emerald, 'center', 900);
}

function drawItem(ctx, item, time) {
  const c = cellCenter(item);
  const bob = Math.sin(time * 3 + item.phase) * 3;
  const y = c.y + bob;
  ctx.save();
  ctx.translate(c.x, y);
  if (item.kind === 'firefly') {
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 20);
    glow.addColorStop(0, 'rgba(255,233,138,0.95)');
    glow.addColorStop(1, 'rgba(255,233,138,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-7, -5, 6, 3, -0.6, 0, Math.PI * 2);
    ctx.ellipse(7, -5, 6, 3, 0.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'key') {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(-7, -4, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-1, 2);
    ctx.lineTo(13, 13);
    ctx.moveTo(8, 8);
    ctx.lineTo(14, 4);
    ctx.moveTo(12, 12);
    ctx.lineTo(17, 8);
    ctx.stroke();
    text(ctx, 'KEY', 0, 24, 10, PALETTE.gold, 'center', 900);
  } else if (item.kind === 'bomb') {
    ctx.fillStyle = '#1b1f26';
    ctx.beginPath();
    ctx.arc(0, 4, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5a6675';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(-4, -1, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(3, -8);
    ctx.quadraticCurveTo(10, -16, 15, -13);
    ctx.stroke();
    ctx.fillStyle = PALETTE.emberHot;
    ctx.beginPath();
    ctx.arc(15, -13, 3.5 + Math.sin(time * 9) * 1.2, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, 'BOMB', 0, 26, 10, PALETTE.amber, 'center', 900);
  } else if (item.kind === 'oil') {
    ctx.fillStyle = '#7a4a16';
    roundRect(ctx, -8, -6, 16, 22, 5);
    ctx.fill();
    ctx.fillStyle = PALETTE.amber;
    roundRect(ctx, -5, 2, 10, 11, 3);
    ctx.fill();
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(-4, -13, 8, 8);
    text(ctx, 'OIL', 0, 26, 10, PALETTE.amber, 'center', 900);
  } else if (item.kind === 'chalk') {
    ctx.save();
    ctx.rotate(-0.6);
    ctx.fillStyle = PALETTE.chalk;
    roundRect(ctx, -14, -5, 28, 10, 4);
    ctx.fill();
    ctx.fillStyle = '#c9c2ae';
    ctx.fillRect(6, -5, 8, 10);
    ctx.restore();
    text(ctx, 'CHALK', 0, 24, 10, PALETTE.chalk, 'center', 900);
  } else if (item.kind === 'shrine') {
    ctx.fillStyle = '#0d3a2a';
    roundRect(ctx, -16, -18, 32, 38, 6);
    ctx.fill();
    ctx.strokeStyle = PALETTE.emerald;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -16, -18, 32, 38, 6);
    ctx.stroke();
    ctx.fillStyle = PALETTE.emerald;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 13);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d9ffe9';
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, 'SHRINE', 0, 29, 10, PALETTE.emerald, 'center', 900);
  }
  ctx.restore();
}

function drawPath(ctx, world, time) {
  ctx.fillStyle = 'rgba(255,179,71,0.85)';
  world.path.forEach((cell, i) => {
    const c = cellCenter(cell);
    const r = 3.5 + Math.sin(time * 6 - i * 0.7) * 1.2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(1.6, r), 0, Math.PI * 2);
    ctx.fill();
  });
}

function wallSegment(ctx, x1, y1, x2, y2) {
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
  return { ax, ay, bx, by };
}

function drawWalls(ctx, world, x0, y0, x1, y1, time) {
  const maze = world.maze;
  const edges = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      edges.push([x, y, x + 1, y]);
      edges.push([x, y, x, y + 1]);
      if (x === 0) edges.push([x, y, x - 1, y]);
      if (y === 0) edges.push([x, y, x, y - 1]);
    }
  }
  ctx.lineCap = 'round';
  for (const [ex1, ey1, ex2, ey2] of edges) {
    if (maze.passable(ex1, ey1, ex2, ey2, { keys: 0 })) {
      const sp = maze.inside(ex2, ey2) ? maze.specialAt(ex1, ey1, ex2, ey2) : null;
      if (sp && sp.kind === 'turnstile' && sp.open) drawTurnstile(ctx, ex1, ey1, ex2, ey2, true, time);
      continue;
    }
    const sp = maze.inside(ex2, ey2) ? maze.specialAt(ex1, ey1, ex2, ey2) : null;
    const { ax, ay, bx, by } = wallSegment(ctx, ex1, ey1, ex2, ey2);
    if (sp && sp.kind === 'gate') {
      drawGate(ctx, ax, ay, bx, by, time);
    } else if (sp && sp.kind === 'cracked') {
      drawCracked(ctx, ax, ay, bx, by);
    } else if (sp && sp.kind === 'turnstile') {
      drawTurnstile(ctx, ex1, ey1, ex2, ey2, false, time);
    } else {
      ctx.strokeStyle = PALETTE.wallShadow;
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(ax + 2, ay + 3);
      ctx.lineTo(bx + 2, by + 3);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.wall;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.wallTop;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 3);
      ctx.lineTo(bx, by - 3);
      ctx.stroke();
    }
  }
}

function drawGate(ctx, ax, ay, bx, by, time) {
  const vertical = ax === bx;
  ctx.strokeStyle = '#4a3410';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    ctx.beginPath();
    if (vertical) {
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
    } else {
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x, y + 7);
    }
    ctx.stroke();
  }
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);
  ctx.fillStyle = '#2a1d05';
  ctx.beginPath();
  ctx.arc(mx, my, 11 + pulse * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.arc(mx, my - 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(mx - 2, my, 4, 6);
}

function drawCracked(ctx, ax, ay, bx, by) {
  ctx.strokeStyle = '#5c4a36';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.strokeStyle = '#8a6f4d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ax, ay - 3);
  ctx.lineTo(bx, by - 3);
  ctx.stroke();
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const vertical = ax === bx;
  ctx.strokeStyle = '#1c1409';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (vertical) {
    ctx.moveTo(mx, my - 18);
    ctx.lineTo(mx - 6, my - 6);
    ctx.lineTo(mx + 5, my + 3);
    ctx.lineTo(mx - 4, my + 16);
    ctx.moveTo(mx - 6, my - 6);
    ctx.lineTo(mx - 13, my - 1);
    ctx.moveTo(mx + 5, my + 3);
    ctx.lineTo(mx + 13, my + 8);
  } else {
    ctx.moveTo(mx - 18, my);
    ctx.lineTo(mx - 6, my - 6);
    ctx.lineTo(mx + 3, my + 5);
    ctx.lineTo(mx + 16, my - 4);
    ctx.moveTo(mx - 6, my - 6);
    ctx.lineTo(mx - 1, my - 13);
    ctx.moveTo(mx + 3, my + 5);
    ctx.lineTo(mx + 8, my + 13);
  }
  ctx.stroke();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(mx, my, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawTurnstile(ctx, x1, y1, x2, y2, open, time) {
  const { ax, ay, bx, by } = wallSegment(ctx, x1, y1, x2, y2);
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  if (!open) {
    ctx.strokeStyle = '#174b5c';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.fillStyle = '#0b2e3d';
  ctx.beginPath();
  ctx.arc(mx, my, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#57d7f2';
  ctx.lineWidth = 3;
  ctx.stroke();
  const angle = open ? time * 0.8 : Math.PI / 4;
  ctx.strokeStyle = '#57d7f2';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(mx - Math.cos(angle) * 13, my - Math.sin(angle) * 13);
  ctx.lineTo(mx + Math.cos(angle) * 13, my + Math.sin(angle) * 13);
  ctx.stroke();
  text(ctx, open ? 'OPEN' : 'SHUT', mx, my - 20, 9, '#57d7f2', 'center', 900);
}

function drawWisp(ctx, wisp, time) {
  const bob = Math.sin(time * 4 + wisp.phase) * 4;
  const x = wisp.x;
  const y = wisp.y + bob;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 46);
  glow.addColorStop(0, 'rgba(179,136,255,0.75)');
  glow.addColorStop(1, 'rgba(106,61,240,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.violetDeep;
  ctx.beginPath();
  ctx.moveTo(x, y - 24);
  ctx.quadraticCurveTo(x + 17, y - 4, x + 12, y + 12);
  ctx.quadraticCurveTo(x + 6, y + 4, x + 2, y + 18);
  ctx.quadraticCurveTo(x - 3, y + 5, x - 8, y + 16);
  ctx.quadraticCurveTo(x - 16, y, x, y - 24);
  ctx.fill();
  ctx.fillStyle = PALETTE.violet;
  ctx.beginPath();
  ctx.arc(x, y - 2, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#170b33';
  ctx.beginPath();
  ctx.arc(x - 4, y - 4, 2.6, 0, Math.PI * 2);
  ctx.arc(x + 4, y - 4, 2.6, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'WISP', x, y - 34, 10, PALETTE.violet, 'center', 900);
}

function drawPlayer(ctx, world, time) {
  const p = world.player;
  if (p.invuln > 0 && Math.floor(time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  const bob = p.moving ? Math.abs(Math.sin(time * 11)) * 3 : Math.sin(time * 2.4) * 1.2;
  const x = p.x;
  const y = p.y - bob;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 15, 15, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#b5502a';
  ctx.beginPath();
  ctx.moveTo(x, y - 20);
  ctx.quadraticCurveTo(x + 17, y - 6, x + 14, y + 16);
  ctx.quadraticCurveTo(x, y + 10, x - 14, y + 16);
  ctx.quadraticCurveTo(x - 17, y - 6, x, y - 20);
  ctx.fill();
  ctx.strokeStyle = '#ffd9a0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#8f3c1e';
  ctx.beginPath();
  ctx.moveTo(x, y - 20);
  ctx.quadraticCurveTo(x + 10, y - 2, x + 8, y + 14);
  ctx.quadraticCurveTo(x, y + 9, x - 8, y + 14);
  ctx.quadraticCurveTo(x - 10, y - 2, x, y - 20);
  ctx.fill();
  // Hood and face.
  ctx.fillStyle = '#d96f3a';
  ctx.beginPath();
  ctx.arc(x, y - 13, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1608';
  ctx.beginPath();
  ctx.arc(x + p.facing.x * 3, y - 12 + p.facing.y * 2, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.arc(x + p.facing.x * 5 - 2.5, y - 13 + p.facing.y * 2, 1.6, 0, Math.PI * 2);
  ctx.arc(x + p.facing.x * 5 + 2.5, y - 13 + p.facing.y * 2, 1.6, 0, Math.PI * 2);
  ctx.fill();
  // Lantern in the facing hand.
  const lx = x + p.facing.x * 17 + Math.sin(time * 5) * 2;
  const ly = y + 2 + p.facing.y * 8 + Math.cos(time * 5) * 2;
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 40);
  glow.addColorStop(0, 'rgba(255,190,80,0.9)');
  glow.addColorStop(1, 'rgba(255,150,40,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2a1c';
  roundRect(ctx, lx - 6, ly - 8, 12, 16, 3);
  ctx.fill();
  ctx.fillStyle = PALETTE.emberHot;
  roundRect(ctx, lx - 3.5, ly - 4, 7, 9, 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, world) {
  for (const particle of world.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, particle.t));
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBanner(ctx, world, camera) {
  const banner = world.banner;
  const alpha = banner.total > 10 ? 1
    : Math.min(1, banner.t / 0.4, (banner.total - banner.t) / 0.25 + 0.2);
  const { play } = VIEW;
  // Slim banner that dodges the action: it sits at the bottom when the
  // player, exit or a wisp is in the upper half of the playfield, and
  // at the top otherwise, so it never blankets the strip of maze the
  // player is reading. Still big type, readable at a glance.
  const focusY = [
    play.y + world.player.y - camera.y,
    play.y + cellCenter(world.maze.exit).y - camera.y,
    ...world.wisps.map((wisp) => play.y + wisp.y - camera.y),
  ].filter((y) => y > play.y - 20 && y < play.y + play.h + 20);
  const topCrowd = focusY.filter((y) => y < play.y + play.h * 0.42).length;
  const bottomCrowd = focusY.filter((y) => y > play.y + play.h * 0.58).length;
  const atBottom = topCrowd >= bottomCrowd;
  const w = 560;
  const h = 50;
  const x = play.x + (play.w - w) / 2;
  const y = atBottom ? play.y + play.h - h - 10 : play.y + 10;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, x + 3, y + 4, w, h, 11);
  ctx.fill();
  ctx.fillStyle = 'rgba(5,20,27,0.8)';
  roundRect(ctx, x, y, w, h, 11);
  ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 11);
  ctx.stroke();
  ctx.fillStyle = PALETTE.amber;
  roundRect(ctx, x, y + 8, 6, h - 16, 3);
  ctx.fill();
  text(ctx, banner.title, x + w / 2, y + 17, 22, PALETTE.amber, 'center', 900);
  text(ctx, banner.sub, x + w / 2, y + 37, 14, PALETTE.ink, 'center', 600);
  ctx.restore();
}

function hudStat(ctx, label, value, x, color = PALETTE.ink) {
  text(ctx, label, x, 22, 13, PALETTE.muted, 'left', 800);
  text(ctx, value, x, 50, 30, color, 'left', 900);
}

function drawHeart(ctx, x, y, filled) {
  ctx.fillStyle = filled ? PALETTE.red : 'rgba(255,90,90,0.22)';
  ctx.beginPath();
  ctx.moveTo(x, y + 9);
  ctx.bezierCurveTo(x - 13, y - 3, x - 7, y - 13, x, y - 5);
  ctx.bezierCurveTo(x + 7, y - 13, x + 13, y - 3, x, y + 9);
  ctx.fill();
}

function drawHud(ctx, world, opts) {
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(0, 0, VIEW.width, VIEW.hudHeight);
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(0, VIEW.hudHeight - 2, VIEW.width, 2);
  text(ctx, 'EMBERMAP', 20, 36, 30, PALETTE.amber, 'left', 900);
  hudStat(ctx, 'LEVEL', `${world.levelIndex + 1} / 5`, 218);
  const urgent = world.levelTimeLeft < 20 && !world.outcome;
  hudStat(ctx, 'TIME LEFT', formatTime(world.levelTimeLeft), 330, urgent ? PALETTE.red : PALETTE.ink);
  hudStat(ctx, 'SCORE', String(world.score), 500, PALETTE.emberHot);
  hudStat(ctx, 'STEPS', String(world.totalSteps), 665);
  text(ctx, 'HEARTS', 790, 22, 13, PALETTE.muted, 'left', 800);
  const heartSlots = Math.max(world.hearts, world.difficulty.hearts);
  for (let i = 0; i < heartSlots; i++) drawHeart(ctx, 806 + i * 30, 48, i < world.hearts);
  // Stamina under the hearts.
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, 790, 60, 140, 7, 3);
  ctx.fill();
  ctx.fillStyle = world.player.stamina > 25 ? PALETTE.emerald : PALETTE.amber;
  roundRect(ctx, 790, 60, 140 * (world.player.stamina / 100), 7, 3);
  ctx.fill();
  text(ctx, 'SPRINT', 938, 63, 10, PALETTE.muted, 'left', 800);
  text(ctx, opts.muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', 1258, 24, 13, PALETTE.muted, 'right', 700);
  text(ctx, world.difficulty.name, 1258, 50, 20, PALETTE.violet, 'right', 900);
}

function drawPanel(ctx, world, time, opts) {
  const { panel } = VIEW;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 14);
  ctx.stroke();
  const x = panel.x + 18;
  const w = panel.w - 36;

  text(ctx, 'OBJECTIVE', x, panel.y + 24, 13, PALETTE.muted, 'left', 800);
  text(ctx, 'Reach the emerald EXIT', x, panel.y + 48, 21, PALETTE.emerald, 'left', 900);
  text(ctx, 'Your trail burns behind you.', x, panel.y + 72, 15, PALETTE.ink, 'left', 600);

  drawMinimap(ctx, world, time, x, panel.y + 92, w, 258);

  const invY = panel.y + 362;
  const rows = [
    ['KEYS', world.keys, PALETTE.gold],
    ['BOMBS', world.bombs, PALETTE.amber],
    ['CHALK', world.chalk, PALETTE.chalk],
    ['OIL', world.oil, PALETTE.ember],
  ];
  rows.forEach(([label, value, color], i) => {
    const rx = x + (i % 2) * (w / 2);
    const ry = invY + Math.floor(i / 2) * 40;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    roundRect(ctx, rx, ry, w / 2 - 8, 34, 8);
    ctx.fill();
    text(ctx, label, rx + 12, ry + 17, 15, PALETTE.muted, 'left', 800);
    text(ctx, String(value), rx + w / 2 - 24, ry + 17, 22, color, 'right', 900);
  });

  // Bell countdown and exit compass.
  const bellY = invY + 92;
  text(ctx, 'NEXT BELL', x, bellY, 13, PALETTE.muted, 'left', 800);
  text(ctx, `${Math.ceil(world.bellIn)}s`, x + w, bellY, 16, '#57d7f2', 'right', 900);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  roundRect(ctx, x, bellY + 12, w, 9, 4);
  ctx.fill();
  ctx.fillStyle = '#57d7f2';
  roundRect(ctx, x, bellY + 12, w * Math.max(0, world.bellIn / world.difficulty.bellEvery), 9, 4);
  ctx.fill();

  const pc = world.player.cell;
  const exit = world.maze.exit;
  const dist = Math.abs(exit.x - pc.x) + Math.abs(exit.y - pc.y);
  const angle = Math.atan2(exit.y - pc.y, exit.x - pc.x);
  const cx = x + 26;
  const cy = bellY + 58;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = PALETTE.emerald;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-8, -8);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, `EXIT ${dist} cells`, x + 62, cy - 8, 19, PALETTE.emerald, 'left', 900);
  text(ctx, 'green beacon on the map', x + 62, cy + 15, 13, PALETTE.muted, 'left', 600);

  text(ctx, 'WASD move · SHIFT sprint · click walk', x, panel.y + panel.h - 42, 13.5, PALETTE.muted, 'left', 600);
  text(ctx, 'SPACE bomb · C chalk · P pause · R restart', x, panel.y + panel.h - 20, 13.5, PALETTE.muted, 'left', 600);
}

function drawMinimap(ctx, world, time, x, y, w, h) {
  const maze = world.maze;
  ctx.fillStyle = '#06161e';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
  text(ctx, 'MAP — fills as you walk', x + 12, y + 17, 13, PALETTE.muted, 'left', 800);
  const mapY = y + 30;
  const mapH = h - 42;
  const cell = Math.min((w - 20) / maze.cols, mapH / maze.rows);
  const ox = x + (w - cell * maze.cols) / 2;
  const oy = mapY + (mapH - cell * maze.rows) / 2;
  const explored = (cx, cy) => world.explored.has(`${cx},${cy}`);

  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!explored(cx, cy)) continue;
      const trail = world.trail.get(`${cx},${cy}`);
      let fill = PALETTE.floorExplored;
      if (trail && trail.state === 'burning') fill = '#ff5a14';
      else if (trail && trail.state === 'warm') fill = '#8a4a1e';
      else if (trail && trail.state === 'ash') fill = '#3a352f';
      ctx.fillStyle = fill;
      ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, cell);
      if (trail && trail.state === 'burning') {
        // Yellow-hot core so map fire reads at a few pixels across.
        ctx.fillStyle = PALETTE.emberHot;
        const core = Math.max(2, cell * 0.42);
        ctx.fillRect(ox + (cx + 0.5) * cell - core / 2, oy + (cy + 0.5) * cell - core / 2, core, core);
      }
      if (world.chalkMarks.has(`${cx},${cy}`)) {
        ctx.fillStyle = PALETTE.chalk;
        ctx.fillRect(ox + cx * cell + cell * 0.3, oy + cy * cell + cell * 0.3, cell * 0.4, cell * 0.4);
      }
    }
  }
  // Walls of explored cells.
  ctx.strokeStyle = '#7fc4d4';
  ctx.lineWidth = Math.max(1.4, cell * 0.16);
  ctx.lineCap = 'round';
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!explored(cx, cy)) continue;
      const px = ox + cx * cell;
      const py = oy + cy * cell;
      const edges = [
        [cx, cy, cx + 1, cy, px + cell, py, px + cell, py + cell],
        [cx, cy, cx, cy + 1, px, py + cell, px + cell, py + cell],
        [cx, cy, cx - 1, cy, px, py, px, py + cell],
        [cx, cy, cx, cy - 1, px, py, px + cell, py],
      ];
      for (const [ex1, ey1, ex2, ey2, ax, ay, bx, by] of edges) {
        if (maze.passable(ex1, ey1, ex2, ey2, { keys: 0 })) continue;
        const sp = maze.inside(ex2, ey2) ? maze.specialAt(ex1, ey1, ex2, ey2) : null;
        ctx.strokeStyle = sp && sp.kind === 'gate' ? PALETTE.gold
          : sp && sp.kind === 'cracked' ? PALETTE.amber
            : sp && sp.kind === 'turnstile' ? '#57d7f2' : '#7fc4d4';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
  }
  // Items you have seen, the exit beacon, wisps and you.
  for (const item of world.items) {
    if (item.taken || !explored(item.x, item.y)) continue;
    if (item.kind !== 'key' && item.kind !== 'shrine') continue;
    ctx.fillStyle = item.kind === 'key' ? PALETTE.gold : PALETTE.emerald;
    ctx.beginPath();
    ctx.arc(ox + (item.x + 0.5) * cell, oy + (item.y + 0.5) * cell, Math.max(2.4, cell * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  const exit = maze.exit;
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
  ctx.fillStyle = PALETTE.emerald;
  ctx.beginPath();
  ctx.arc(ox + (exit.x + 0.5) * cell, oy + (exit.y + 0.5) * cell, Math.max(4, cell * 0.42) + pulse * 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(47,224,138,${0.4 + pulse * 0.5})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (exit.x + 0.5) * cell, oy + (exit.y + 0.5) * cell, Math.max(7, cell * 0.7) + pulse * 3, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, 'EXIT', ox + (exit.x + 0.5) * cell, oy + exit.y * cell - 8, 11, PALETTE.emerald, 'center', 900);
  for (const wisp of world.wisps) {
    const wc = { x: Math.floor(wisp.x / CELL), y: Math.floor(wisp.y / CELL) };
    if (!explored(wc.x, wc.y)) continue;
    ctx.fillStyle = PALETTE.violet;
    ctx.beginPath();
    ctx.arc(ox + (wc.x + 0.5) * cell, oy + (wc.y + 0.5) * cell, Math.max(3, cell * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }
  const pc = world.player.cell;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ox + (pc.x + 0.5) * cell, oy + (pc.y + 0.5) * cell, Math.max(3.4, cell * 0.38), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, 'YOU', ox + (pc.x + 0.5) * cell, oy + (pc.y + 1) * cell + 9, 10, '#ffffff', 'center', 900);
}

function drawTitle(ctx, world, time, opts) {
  // Near-opaque: the HUD and maze behind must not compete with the title.
  ctx.fillStyle = 'rgba(3,12,17,0.94)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Ember motes drifting up.
  for (let i = 0; i < 46; i++) {
    const x = hash01(i, 7) * VIEW.width;
    const y = VIEW.height - ((time * (18 + hash01(i, 8) * 30) + hash01(i, 9) * VIEW.height) % VIEW.height);
    ctx.fillStyle = `rgba(255,${140 + Math.floor(hash01(i, 10) * 80)},60,${0.25 + hash01(i, 11) * 0.55})`;
    ctx.beginPath();
    ctx.arc(x + Math.sin(time + i) * 8, y, 1.6 + hash01(i, 12) * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, 'EMBERMAP', VIEW.width / 2, 118, 96, PALETTE.amber, 'center', 900);
  text(ctx, 'THE MAZE THAT BURNS BEHIND YOU', VIEW.width / 2, 178, 27, PALETTE.ink, 'center', 800);
  text(ctx, 'Five seeded mazes. Your trail ignites, the bell turns the gates,', VIEW.width / 2, 224, 20, PALETTE.muted, 'center', 600);
  text(ctx, 'and violet wisps hunt the greedy. Reach the emerald exit — timed, counted, mapped.', VIEW.width / 2, 252, 20, PALETTE.muted, 'center', 600);

  const pillars = [
    ['YOUR TRAIL BURNS', 'Cells you leave catch fire.\nBacktracking has a price.'],
    ['THE BELL TURNS GATES', 'Turnstiles flip, fog returns.\nOld routes lie to you.'],
    ['KEYS · BOMBS · SHRINES', 'Gates need brass. Cracked walls\nbomb open. Shrines wake wisps.'],
  ];
  pillars.forEach(([title, body], i) => {
    const x = 190 + i * 310;
    ctx.fillStyle = 'rgba(12,32,41,0.92)';
    roundRect(ctx, x, 292, 290, 118, 14);
    ctx.fill();
    ctx.strokeStyle = [PALETTE.ember, '#57d7f2', PALETTE.gold][i];
    ctx.lineWidth = 2.5;
    roundRect(ctx, x, 292, 290, 118, 14);
    ctx.stroke();
    text(ctx, title, x + 145, 326, 19, [PALETTE.ember, '#57d7f2', PALETTE.gold][i], 'center', 900);
    body.split('\n').forEach((line, j) => {
      text(ctx, line, x + 145, 358 + j * 26, 16.5, PALETTE.ink, 'center', 600);
    });
  });

  DIFFICULTIES.forEach((diff, i) => {
    const rect = DIFF_RECTS[i];
    const selected = opts.difficulty === diff.id;
    ctx.fillStyle = selected ? 'rgba(255,150,50,0.2)' : 'rgba(12,32,41,0.9)';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? PALETTE.amber : PALETTE.panelEdge;
    ctx.lineWidth = selected ? 3.5 : 2;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    ctx.stroke();
    text(ctx, `${diff.id} · ${diff.name}`, rect.x + rect.w / 2, rect.y + 28, 21, selected ? PALETTE.amber : PALETTE.ink, 'center', 900);
    text(ctx, diff.blurb, rect.x + rect.w / 2, rect.y + 58, 13.5, PALETTE.muted, 'center', 600);
  });

  ctx.fillStyle = PALETTE.emeraldDeep;
  roundRect(ctx, START_RECT.x, START_RECT.y, START_RECT.w, START_RECT.h, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.emerald;
  ctx.lineWidth = 3;
  roundRect(ctx, START_RECT.x, START_RECT.y, START_RECT.w, START_RECT.h, 14);
  ctx.stroke();
  text(ctx, '▶  START THE RUN', START_RECT.x + START_RECT.w / 2, START_RECT.y + START_RECT.h / 2, 27, '#eafff3', 'center', 900);
  text(ctx, 'WASD / arrows move · SHIFT sprint · click to walk · SPACE bomb · C chalk · P pause · M mute', VIEW.width / 2, 672, 16, PALETTE.muted, 'center', 600);
  text(ctx, 'Press 1 / 2 / 3 for difficulty, ENTER to start', VIEW.width / 2, 698, 15, PALETTE.muted, 'center', 600);
}

function drawPaused(ctx, world) {
  ctx.fillStyle = 'rgba(3,12,17,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'PAUSED', VIEW.width / 2, 300, 64, PALETTE.amber, 'center', 900);
  text(ctx, `Level ${world.levelIndex + 1} · ${formatTime(world.levelTimeLeft)} left · score ${world.score}`, VIEW.width / 2, 356, 22, PALETTE.ink, 'center', 700);
  text(ctx, 'P or ESC to resume · R restart level · M mute', VIEW.width / 2, 402, 18, PALETTE.muted, 'center', 600);
}

function drawEnd(ctx, world, screen, time) {
  const won = screen === 'won';
  // Near-opaque: grade and stats dominate, ghost HUD stays ghosted.
  ctx.fillStyle = won ? 'rgba(3,20,14,0.94)' : 'rgba(20,5,5,0.95)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const stats = world.stats();
  text(ctx, won ? 'YOU OUTRAN THE FIRE' : 'THE MAZE KEEPS YOU', VIEW.width / 2, 104, 58, won ? PALETTE.emerald : PALETTE.red, 'center', 900);
  text(ctx, world.outcomeReason, VIEW.width / 2, 150, 21, PALETTE.ink, 'center', 600);
  if (won) {
    ctx.fillStyle = 'rgba(255,210,63,0.14)';
    ctx.beginPath();
    ctx.arc(VIEW.width / 2, 252, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4;
    ctx.stroke();
    text(ctx, stats.grade, VIEW.width / 2, 254, 76, PALETTE.gold, 'center', 900);
    text(ctx, 'GRADE', VIEW.width / 2, 332, 15, PALETTE.muted, 'center', 800);
  }
  const rows = [
    ['FINAL SCORE', String(stats.score)],
    ['LEVEL REACHED', `${stats.level} / 5`],
    ['TOTAL TIME', formatTime(stats.time)],
    ['TOTAL STEPS', String(stats.steps)],
    ['FIREFLIES', String(stats.fireflies)],
    ['SHRINES CLAIMED', String(stats.shrines)],
    ['GATES OPENED', String(stats.gates)],
    ['WALLS BOMBED', String(stats.wallsBombed)],
    ['HEARTS LEFT', String(stats.hearts)],
  ];
  const startY = won ? 372 : 216;
  rows.forEach(([label, value], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 300 + col * 240;
    const y = startY + row * 62;
    ctx.fillStyle = 'rgba(12,32,41,0.92)';
    roundRect(ctx, x, y, 220, 52, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, 220, 52, 10);
    ctx.stroke();
    text(ctx, label, x + 110, y + 16, 12, PALETTE.muted, 'center', 800);
    text(ctx, value, x + 110, y + 37, 24, PALETTE.ink, 'center', 900);
  });
  text(ctx, 'ENTER — new run (new seed) · R — same maze again', VIEW.width / 2, startY + 216, 20, PALETTE.amber, 'center', 800);
}
