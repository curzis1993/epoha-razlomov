/**
 * sound3d.js — синтезированные звуки боя через WebAudio (без аудиофайлов).
 * AudioContext создаётся лениво и разблокируется по pointerdown пользователя.
 */

export class SoundFX {
  constructor(opts = {}) {
    this.ctx = null;
    this.master = null;
    this.muted = !!opts.muted;
    this.volume = opts.volume ?? 0.12;
    this._noiseBuffer = null;
    this._unlocked = false;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(this.ctx.destination);
        // Короткий буфер белого шума переиспользуется для ударов/магии/шипения яда
        const len = Math.floor(this.ctx.sampleRate * 0.6);
        this._noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this._noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this._unlocked = true;
    } catch (_) { /* звук не критичен */ }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      try { this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02); } catch (_) {}
    }
  }

  _tone(type, f0, f1, t0, dur, peak = 0.5, filterFreq = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, f0), t0);
      if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.018, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      if (filterFreq) {
        const flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = filterFreq;
        osc.connect(flt);
        flt.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (_) {}
  }

  _noise(t0, dur, filterType, f0, f1, peak = 0.45, q = 1.2) {
    const ctx = this.ctx;
    if (!ctx || !this._noiseBuffer) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.Q.value = q;
      flt.frequency.setValueAtTime(f0, t0);
      if (f1 && f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(gain);
      gain.connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.03);
    } catch (_) {}
  }

  play(kind, school = null) {
    if (this.muted || !this.ctx || !this.master || !this._unlocked) return;
    if (this.ctx.state === 'suspended') { try { this.ctx.resume().catch(() => {}); } catch (_) {} }
    const t = this.ctx.currentTime + 0.005;
    switch (kind) {
      case 'sword':
        this._noise(t, 0.13, 'bandpass', 2400, 700, 0.65, 1.4);
        this._tone('sawtooth', 480, 130, t, 0.14, 0.35, 2200);
        this._tone('sine', 120, 48, t, 0.16, 0.7);
        break;
      case 'crit':
        this._noise(t, 0.22, 'bandpass', 3200, 500, 0.85, 1.1);
        this._tone('sawtooth', 620, 110, t, 0.22, 0.5, 2600);
        this._tone('sine', 150, 38, t, 0.26, 0.95);
        this._tone('square', 880, 440, t + 0.02, 0.14, 0.18, 3000);
        break;
      case 'magic': {
        const base = school === 'fire' ? 220 : school === 'dark' ? 165 : school === 'life' ? 330 : 262;
        this._noise(t, 0.34, 'bandpass', 500, 2400, 0.45, 2.4);
        this._tone('triangle', base, base * 2.6, t, 0.32, 0.42);
        this._tone('sine', base * 1.5, base * 0.75, t + 0.05, 0.3, 0.35);
        break;
      }
      case 'fireball':
        this._noise(t, 0.36, 'lowpass', 1800, 260, 0.7);
        this._tone('sine', 110, 42, t + 0.12, 0.28, 0.85);
        break;
      case 'heal':
        [440, 554.37, 659.25, 880].forEach((f, i) => {
          this._tone('sine', f, f * 1.02, t + i * 0.065, 0.28, 0.38);
          this._tone('triangle', f * 2, f * 2, t + i * 0.065, 0.18, 0.12);
        });
        break;
      case 'shield':
        this._tone('sine', 196, 220, t, 0.42, 0.45);
        this._tone('triangle', 293.66, 329.63, t + 0.03, 0.4, 0.32);
        this._tone('sine', 587.33, 659.25, t + 0.06, 0.32, 0.2);
        break;
      case 'buff':
        [523.25, 659.25, 783.99].forEach((f, i) => this._tone('triangle', f, f, t + i * 0.06, 0.25, 0.34));
        this._noise(t, 0.2, 'highpass', 3200, 5200, 0.15);
        break;
      case 'stun':
        this._tone('sine', 1180, 740, t, 0.32, 0.35);
        this._tone('sine', 1567, 980, t + 0.05, 0.28, 0.25);
        break;
      case 'dodge':
        this._noise(t, 0.2, 'bandpass', 900, 2600, 0.32, 1.6);
        break;
      case 'dot':
        this._noise(t, 0.28, 'bandpass', 1700, 600, 0.4, 3.0);
        this._tone('sine', 160, 90, t, 0.24, 0.35);
        break;
      case 'summon':
        this._tone('sawtooth', 90, 260, t, 0.45, 0.28, 1200);
        this._tone('triangle', 330, 660, t + 0.06, 0.4, 0.32);
        this._noise(t, 0.4, 'bandpass', 600, 1800, 0.3);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this._tone('sawtooth', f, f, t + i * 0.13, i === 3 ? 0.55 : 0.2, 0.3, 2600);
          this._tone('triangle', f * 0.5, f * 0.5, t + i * 0.13, i === 3 ? 0.55 : 0.2, 0.28);
        });
        break;
      case 'defeat':
        [293.66, 246.94, 196].forEach((f, i) => this._tone('sawtooth', f, f * 0.94, t + i * 0.2, 0.42, 0.32, 1100));
        this._tone('sine', 90, 45, t, 0.7, 0.5);
        break;
      default:
        this._tone('sine', 330, 220, t, 0.12, 0.25);
    }
  }

  dispose() {
    try { if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {}); } catch (_) {}
    this.ctx = null;
    this.master = null;
  }
}

export default SoundFX;
