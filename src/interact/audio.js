/**
 * Procedural WebAudio foley synthesizer (no external audio assets).
 * Synthesizes surface-matched footsteps, gelatin splats, metallic buckle clasps,
 * nylon stocking rips, playful tickle chimes, and smooth warm hairdryer airflow.
 * Pattern inspired by FizzEat/stocking-tears-web FoleyAudio (MIT).
 */
export class FoleyAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.noiseBuf = null;
    this.dryerNode = null;
    this.dryerGain = null;
  }

  _ensure() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      // 1.5 s stereo white/pink-ish noise buffer reused across all foley voices
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.enabled) this._ensure();
    else this.setDryer(false);
  }

  /** Surface-specific footstep impact: tile | foam | sand | ice | wet | studio */
  step(surface = 'studio', shod = true) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.connect(ctx.destination);

    if (surface === 'wet') {
      // Splashy filtered noise burst
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1600, t); bp.frequency.exponentialRampToValueAtTime(480, t + 0.14); bp.Q.value = 1.4;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.14, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      src.connect(bp).connect(g); src.start(t); src.stop(t + 0.2);
      return;
    }
    if (surface === 'foam') {
      // Plush muffled low thump
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(92, t); osc.frequency.exponentialRampToValueAtTime(38, t + 0.09);
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.11, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g); osc.start(t); osc.stop(t + 0.12);
      return;
    }
    if (surface === 'sand') {
      // Crisp granular crunch
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(2600, t); bp.Q.value = 0.9;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(bp).connect(g); src.start(t); src.stop(t + 0.16);
      return;
    }
    if (surface === 'ice') {
      // Crystalline high chime + crisp contact
      const osc = ctx.createOscillator(); osc.type = 'triangle';
      osc.frequency.setValueAtTime(1850 + Math.random() * 250, t); osc.frequency.exponentialRampToValueAtTime(920, t + 0.07);
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g); osc.start(t); osc.stop(t + 0.1);
      return;
    }
    // Tile or studio floor: crisp heel tap if shod, soft skin/sock pad if barefoot
    const osc = ctx.createOscillator(); osc.type = shod ? 'triangle' : 'sine';
    const f0 = shod ? (surface === 'tile' ? 380 : 240) : 135;
    osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(52, t + 0.055);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(shod ? 0.13 : 0.07, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(g); osc.start(t); osc.stop(t + 0.075);
  }

  /** Juicy gelatin / honey splat impact squelch */
  splat(intensity = 1) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const amp = Math.min(0.22, 0.11 * intensity);
    // Wet resonant sweep
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3.2;
    bp.frequency.setValueAtTime(980 + Math.random() * 260, t);
    bp.frequency.exponentialRampToValueAtTime(240, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(amp, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t); src.stop(t + 0.12);
    // Elastic jelly wobble pop
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t); osc.frequency.exponentialRampToValueAtTime(340, t + 0.045); osc.frequency.exponentialRampToValueAtTime(120, t + 0.11);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.001, t); og.gain.linearRampToValueAtTime(amp * 0.65, t + 0.01); og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(og).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.13);
  }

  /** Rich viscous shoe-insole squelch & wet suction-pop when stepping into, pumping, or peeling out of a dirty shoe */
  squelch(intensity = 0.8) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const amp = Math.min(0.24, 0.13 * intensity);
    // Double-sweep wet suction filter
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 5.2;
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(1320, t + 0.055);
    bp.frequency.exponentialRampToValueAtTime(280, t + 0.17);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.02);
    g.gain.exponentialRampToValueAtTime(amp * 0.35, t + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t); src.stop(t + 0.21);
    // Warm squishy low-bubble resonance
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(135, t);
    osc.frequency.exponentialRampToValueAtTime(295, t + 0.06);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.16);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.001, t); og.gain.linearRampToValueAtTime(amp * 0.55, t + 0.015); og.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(og).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.19);
  }

  /** Subtle expressive chime for the top emoji reaction bubble (mood: 'angry' | 'shy' | 'tease') */
  bubblePop(mood = 'shy') {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const seq = mood === 'angry'
      ? [[460, 0, 0.055, 'triangle', 0.045], [340, 0.065, 0.075, 'triangle', 0.05]]
      : mood === 'tease'
        ? [[620, 0, 0.065, 'sine', 0.036], [830, 0.07, 0.095, 'sine', 0.042]]
        : [[540, 0, 0.075, 'sine', 0.034], [660, 0.075, 0.10, 'sine', 0.036]];
    for (const [freq, dt, dur, type, amp] of seq) {
      const osc = ctx.createOscillator(); osc.type = type;
      osc.frequency.setValueAtTime(freq, t + dt);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t + dt);
      g.gain.linearRampToValueAtTime(amp, t + dt + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + dt); osc.stop(t + dt + dur + 0.01);
    }
  }

  /** Metallic Mary Jane strap buckle click/clasp */
  buckle(closed = true) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [f, amp, dur] of (closed ? [[2950, 0.09, 0.045], [5600, 0.05, 0.032]] : [[2100, 0.08, 0.04], [4300, 0.04, 0.025]])) {
      const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.setValueAtTime(f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(amp, t + 0.002); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g).connect(ctx.destination); osc.start(t); osc.stop(t + dur + 0.01);
    }
  }

  /** Crisp fibrous nylon stocking tear rip */
  rip() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (let k = 0; k < 3; k++) {
      const dt = k * 0.032;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.Q.value = 2.4;
      hp.frequency.setValueAtTime(2800 + k * 700 + Math.random() * 500, t + dt);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t + dt); g.gain.linearRampToValueAtTime(0.11, t + dt + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.055);
      src.connect(hp).connect(g).connect(ctx.destination);
      src.start(t + dt, Math.random() * 0.8, 0.07);
    }
  }

  /** Gentle soft tickle reflex chime */
  tickle() {
    const ctx = this._ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(520 + Math.random() * 240, t);
    osc.frequency.exponentialRampToValueAtTime(760 + Math.random() * 180, t + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.035, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g).connect(ctx.destination); osc.start(t); osc.stop(t + 0.1);
  }

  /** Continuous warm hairdryer airflow whoosh */
  setDryer(on) {
    if (!on) {
      if (this.dryerGain && this.ctx) {
        const t = this.ctx.currentTime;
        this.dryerGain.gain.cancelScheduledValues(t);
        this.dryerGain.gain.setTargetAtTime(0.0001, t, 0.06);
      }
      return;
    }
    const ctx = this._ensure();
    if (!ctx) return;
    if (!this.dryerNode) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 540; lp.Q.value = 0.65;
      const g = ctx.createGain(); g.gain.value = 0.0001;
      src.connect(lp).connect(g).connect(ctx.destination);
      src.start();
      this.dryerNode = src;
      this.dryerGain = g;
    }
    const t = ctx.currentTime;
    this.dryerGain.gain.cancelScheduledValues(t);
    this.dryerGain.gain.setTargetAtTime(0.085, t, 0.08);
  }

  dispose() {
    this.setDryer(false);
    try { this.dryerNode?.stop(); } catch {}
    try { this.ctx?.close(); } catch {}
    this.ctx = null;
  }
}
