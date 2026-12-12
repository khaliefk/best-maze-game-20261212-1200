// Keyboard and mouse, translated into one plain input object per frame:
// held movement axes, sprint, one-shot pressed actions, and click cells.
// The world never touches the DOM; main.js owns screen-level keys.

import { CELL, VIEW } from './config.js';

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

const ACTION_KEYS = {
  Space: 'bomb',
  KeyC: 'chalk',
  KeyR: 'restart',
  KeyP: 'pause',
  Escape: 'pause',
  KeyM: 'mute',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Digit1: 'diff1',
  Digit2: 'diff2',
  Digit3: 'diff3',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.pressed = new Set();
    this.click = null; // { px, py } in canvas coordinates
    this.mouse = { x: VIEW.width / 2, y: VIEW.height / 2 };
    this.camera = { x: 0, y: 0 }; // set by the renderer each frame

    window.addEventListener('keydown', (event) => {
      if (MOVE_KEYS[event.code] || event.code === 'Space') event.preventDefault();
      if (!event.repeat) {
        this.held.add(event.code);
        const action = ACTION_KEYS[event.code];
        if (action) this.pressed.add(action);
      }
    });
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('pointermove', (event) => {
      this.mouse = this.toCanvas(event);
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.mouse = this.toCanvas(event);
      this.click = { ...this.mouse };
      this.pressed.add('click');
    });
  }

  toCanvas(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
      y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
    };
  }

  /** The maze cell a canvas click points at, or null outside the play area. */
  clickCell() {
    if (!this.click) return null;
    const { play } = VIEW;
    const { x, y } = this.click;
    if (x < play.x || y < play.y || x > play.x + play.w || y > play.y + play.h) return null;
    return {
      x: Math.floor((x - play.x + this.camera.x) / CELL),
      y: Math.floor((y - play.y + this.camera.y) / CELL),
    };
  }

  /** Snapshot for one frame; clears one-shot state. */
  frame() {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const move = MOVE_KEYS[code];
      if (move) {
        x += move[0];
        y += move[1];
      }
    }
    const snapshot = {
      x,
      y,
      sprint: this.held.has('ShiftLeft') || this.held.has('ShiftRight'),
      pressed: new Set(this.pressed),
      click: this.click,
      clickCell: this.clickCell(),
      mouse: { ...this.mouse },
    };
    this.pressed.clear();
    this.click = null;
    return snapshot;
  }
}
