// EMBERMAP entry point: screens (title / playing / paused / end), the
// frame loop, and wiring between input, world, renderer and audio.
// Screenshot mode (?shot=cover|title|deep|end&seed=N) stages a fixed
// scene, renders it, and sets window.__shotReady for the capture tool.

import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { DIFF_RECTS, START_RECT, drawGame } from './render.js';
import { setupShot } from './shots.js';
import { World, formatTime } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
let seed = Number(params.get('seed')) || 20261212;
let difficulty = 2;
let world = new World(seed, difficulty);
let screen = 'title';
const audio = new GameAudio();
const input = new Input(canvas);
let runCount = 0;
let statusTimer = 0;

if (shotName) {
  screen = setupShot(world, shotName);
}

function startRun(newSeed) {
  if (newSeed) seed = seed * 31 + 17 + runCount;
  runCount++;
  world = new World(seed, difficulty);
  screen = 'playing';
  audio.ensure();
  world.showBanner('LEVEL 1', world.levelHint(0), 3);
  status.textContent = 'Run started. Reach the emerald exit.';
}

function inRect(point, rect) {
  return point && point.x >= rect.x && point.x <= rect.x + rect.w
    && point.y >= rect.y && point.y <= rect.y + rect.h;
}

function handleScreenInput(frame) {
  if (frame.pressed.has('mute')) {
    const muted = audio.toggleMute();
    status.textContent = muted ? 'Sound off.' : 'Sound on.';
  }
  if (screen === 'title') {
    if (frame.pressed.has('diff1')) difficulty = 1;
    if (frame.pressed.has('diff2')) difficulty = 2;
    if (frame.pressed.has('diff3')) difficulty = 3;
    if (frame.click) {
      DIFF_RECTS.forEach((rect, i) => {
        if (inRect(frame.click, rect)) difficulty = i + 1;
      });
      if (inRect(frame.click, START_RECT)) startRun(false);
    }
    if (frame.pressed.has('confirm')) startRun(false);
    return;
  }
  if (screen === 'playing' && frame.pressed.has('pause')) {
    screen = 'paused';
    status.textContent = 'Paused.';
    return;
  }
  if (screen === 'paused') {
    if (frame.pressed.has('pause') || frame.pressed.has('confirm')) screen = 'playing';
    return;
  }
  if (screen === 'won' || screen === 'lost') {
    if (frame.pressed.has('confirm') || frame.click) startRun(true);
    else if (frame.pressed.has('restart')) startRun(false);
  }
}

let last = performance.now();
let shotFrames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const frame = input.frame();
  if (!shotName) handleScreenInput(frame);

  if (screen === 'playing' && !shotName) {
    world.update(dt, frame);
    for (const event of world.events.splice(0)) audio.play(event);
    if (world.outcome === 'won') screen = 'won';
    if (world.outcome === 'lost') screen = 'lost';
    statusTimer -= dt;
    if (statusTimer <= 0) {
      statusTimer = 2;
      status.textContent = `Level ${world.levelIndex + 1}, ${formatTime(world.levelTimeLeft)} left, `
        + `score ${world.score}, ${world.hearts} hearts.`;
    }
  } else if (shotName) {
    world.updateFx(dt); // particles settle, the staged scene holds still
    world.events.length = 0;
  }

  const camera = drawGame(ctx, world, screen, {
    time: shotName ? 12.5 : now / 1000,
    difficulty,
    muted: audio.muted,
  });
  input.camera = camera;
  if (shotName && ++shotFrames >= 3) window.__shotReady = true;
}
requestAnimationFrame(loop);

// Small handle for automated checks: state without reaching into modules.
window.__ember = {
  get world() { return world; },
  get screen() { return screen; },
  start: () => startRun(false),
};
