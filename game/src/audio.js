// Procedural WebAudio: every sound is synthesized, no audio files.
// A soft pad hums under the maze; footsteps, pickups, the bell, bombs
// and wisps each have a small voice. M mutes. Browsers require a user
// gesture first, so the context is created lazily on start.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.stepFlip = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    this.startPad();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  startPad() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    for (const freq of [110, 164.8, 220]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    filter.connect(gain);
    gain.connect(this.master);
  }

  tone(freq, seconds, { type = 'sine', gain = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + seconds);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  noise(seconds, { gain = 0.2, freq = 900, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    src.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    src.start(t0);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    switch (event.type) {
      case 'step':
        this.stepFlip = !this.stepFlip;
        this.noise(0.05, { gain: event.sprinting ? 0.05 : 0.03, freq: this.stepFlip ? 700 : 560 });
        break;
      case 'firefly':
        this.tone(1320, 0.16, { gain: 0.1 });
        this.tone(1760, 0.22, { gain: 0.08, delay: 0.06 });
        break;
      case 'key':
        this.tone(880, 0.14, { type: 'triangle', gain: 0.14 });
        this.tone(1318, 0.24, { type: 'triangle', gain: 0.14, delay: 0.09 });
        break;
      case 'pickup':
        this.tone(660, 0.14, { type: 'triangle', gain: 0.12, slideTo: 990 });
        break;
      case 'gate':
        this.noise(0.35, { gain: 0.12, freq: 420 });
        this.tone(196, 0.4, { type: 'square', gain: 0.05, slideTo: 147 });
        this.tone(1046, 0.3, { type: 'triangle', gain: 0.1, delay: 0.12 });
        break;
      case 'locked':
        this.tone(140, 0.16, { type: 'square', gain: 0.07 });
        this.tone(140, 0.16, { type: 'square', gain: 0.07, delay: 0.14 });
        break;
      case 'bomb':
        this.noise(0.55, { gain: 0.4, freq: 300 });
        this.tone(90, 0.5, { gain: 0.3, slideTo: 42 });
        break;
      case 'bell':
        for (const [freq, gain] of [[523, 0.16], [784, 0.1], [1046, 0.06], [1568, 0.03]]) {
          this.tone(freq, 1.8, { gain });
        }
        break;
      case 'ignite':
        this.noise(0.22, { gain: 0.05, freq: 1800 });
        break;
      case 'burn':
        this.noise(0.3, { gain: 0.16, freq: 1400 });
        this.tone(392, 0.25, { type: 'sawtooth', gain: 0.06, slideTo: 262 });
        break;
      case 'wispWake':
        this.tone(1174, 0.7, { gain: 0.06, slideTo: 880 });
        break;
      case 'wispHit':
        this.tone(880, 0.5, { type: 'sawtooth', gain: 0.09, slideTo: 220 });
        this.noise(0.35, { gain: 0.12, freq: 900 });
        break;
      case 'shrine':
        for (const [i, freq] of [523, 659, 784, 1046].entries()) {
          this.tone(freq, 0.5, { type: 'triangle', gain: 0.11, delay: i * 0.09 });
        }
        break;
      case 'chalk':
        this.noise(0.09, { gain: 0.06, freq: 2400 });
        break;
      case 'levelClear':
        for (const [i, freq] of [659, 784, 988, 1318].entries()) {
          this.tone(freq, 0.55, { type: 'triangle', gain: 0.13, delay: i * 0.1 });
        }
        break;
      case 'win':
        for (const [i, freq] of [523, 659, 784, 1046, 1318, 1568].entries()) {
          this.tone(freq, 0.9, { type: 'triangle', gain: 0.14, delay: i * 0.13 });
        }
        break;
      case 'lose':
        for (const [i, freq] of [392, 330, 262, 196].entries()) {
          this.tone(freq, 0.8, { type: 'triangle', gain: 0.13, delay: i * 0.18 });
        }
        break;
      default:
        break;
    }
  }
}
