import { Vector3 } from 'three';
import { bendWeight } from '../foot/layer.js';

/**
 * Sound of what is on screen: soles on the floor, water, drops, the buckle. Nothing is scripted. A knock is a sole that has come down, as loud as it was fast.
 * The recipes are those of tools/score.py, rendered once into buffers.
 */
const TAU = 2 * Math.PI, VARIANTS = 4, DOWN = 0.0015, UP = 0.005;      // m: a zone of the sole touches, and has left again
const random = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** every sound as mono samples at rate sr: {name: [Float32Array per variant]} */
export function recipes(sr) {
  const rnd = random(5), make = (d, f) => { const x = new Float32Array(Math.round(d * sr)); for (let i = 0; i < x.length; i++) x[i] = f(i / sr, i); return x; };
  const noise = (d, lo, hi) => { const a = 1 - Math.exp(-TAU * hi / sr), b = 1 - Math.exp(-TAU * lo / sr); let p = 0, q = 0, r = 0; return make(d, () => { p += a * (rnd() * 2 - 1 - p); q += a * (p - q); r += b * (q - r); return (q - r) * 1.6; }); };
  const modes = (t, f, tau, amp, k) => f.reduce((s, v, i) => s + amp[i] * Math.sin(TAU * v * k * t) * Math.exp(-t / tau[i]), 0), onset = (t) => Math.min(1, t / 0.0006);
  const bubble = (x, at, f, tau, g) => { for (let i = Math.floor(at * sr), j = 0; i < x.length && j < tau * 6 * sr; i++, j++) { const t = j / sr; x[i] += g * Math.sin(TAU * f * (t + 1.6 * t * t)) * Math.exp(-t / tau) * Math.min(1, t / 0.001); } };
  const knock = (f, tau, amp, lo, hi, fall, hiss) => () => { const k = 0.97 + 0.06 * rnd(), n = noise(0.18, lo, hi); return make(0.18, (t, i) => (modes(t, f, tau, amp, k) + n[i] * Math.exp(-t / fall) * hiss) * onset(t)); };
  const spray = (d, count) => () => { const n = noise(d, 1400, 9000), x = make(d, (t, i) => n[i] * Math.exp(-t / (d * 0.22)) * Math.min(1, t / 0.004) * 0.5); for (let k = 0; k < count; k++) bubble(x, (0.01 + 0.6 * rnd()) * d, 500 + 1800 * rnd(), 0.016, 0.15 + 0.35 * rnd()); return x; };
  const clicks = (list) => () => { const n = noise(0.2, 1800, 9000), k = 0.98 + 0.04 * rnd(); return make(0.2, (t, i) => list.reduce((s, [at, g, f]) => (t < at ? s : s + g * (modes(t - at, [f, f * 1.83, f * 2.71], [0.010, 0.006, 0.004], [0.6, 0.35, 0.2], k) + n[i] * Math.exp(-(t - at) / 0.0015))), 0)); };
  const all = {
    heel: knock([148, 392, 910, 1720], [0.030, 0.018, 0.009, 0.005], [1, 0.75, 0.42, 0.22], 900, 5200, 0.0028, 1.3),
    toe: knock([110, 260], [0.026, 0.014], [0.8, 0.32], 500, 2600, 0.009, 0.55),
    pat: knock([92, 171], [0.034, 0.016], [1, 0.45], 260, 1700, 0.012, 0.4),
    pane: knock([212, 548, 1240, 2310], [0.07, 0.045, 0.02, 0.01], [0.5, 0.35, 0.14, 0.06], 900, 4000, 0.002, 0.2),      // a glass floor answers
    splash: spray(0.5, 14), wet: spray(0.2, 3),
    drip: () => { const x = make(0.14, () => 0); bubble(x, 0, 900 + 700 * rnd(), 0.012, 0.8); bubble(x, 0.004, 210, 0.010, 0.4); return x; },
    open: clicks([[0, 0.5, 2300], [0.045, 0.9, 3100]]), close: clicks([[0, 0.4, 2900], [0.07, 1, 2100]]),
  };
  return Object.fromEntries(Object.entries(all).map(([k, f]) => [k, Array.from({ length: VARIANTS }, () => { const x = f(), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), end = Math.round(0.008 * sr); for (let i = 0; i < x.length; i++) x[i] *= 0.9 / top * Math.min(1, (x.length - 1 - i) / end); return x; })]));
}

/** the lowest points of what this leg stands on, rest space, under the heel and under the ball */
function zones(leg) {
  const bins = [Array(8), Array(8)], skins = leg.info ? ['sole', 'heel'].map((k) => leg.head.meshes[`${leg.meshKey || leg.shoe}.${k}`]) : [leg.outer.base];
  for (const { pos: P } of skins) for (let i = 0; i < P.length; i += 3) { const z = P[i + 2], g = z < 0.055 ? 0 : z > 0.115 ? 1 : -1; if (g < 0 || P[i + 1] > 0.02) continue; const b = Math.min(7, Math.max(0, Math.floor(g ? (z - 0.115) / 0.013 : (z + 0.02) / 0.0095))), o = bins[g][b]; if (!o || P[i + 1] < o.y) bins[g][b] = new Vector3(P[i], P[i + 1], z); }
  return bins.map((b) => ({ at: b.filter(Boolean).map((p) => ({ p, w: bendWeight(p.z, leg.M.z) })), y: null, down: true }));
}

/** What made a noise since the last call: [{name, gain, x}]. No audio in here, so scripts can check it. */
export class Listener {
  constructor() { this.v = new Vector3(); this.reset(); }
  reset() { this.legs = null; this.open = null; this.quiet = 0; }
  hear(act, S, dt, glass) {
    const out = [], { v } = this, key = act.legs.map((l) => l.shoe + l.foot).join();
    if (this.key !== key || !this.legs || this.legs.some((q, i) => q.leg !== act.legs[i])) { this.key = key; this.legs = act.legs.filter((l) => l.outer).map((leg) => ({ leg, zones: zones(leg) })); }
    if (!(dt > 0)) return out;
    for (const { leg, zones } of this.legs) {
      if (!leg.group.visible) continue; leg.yaw.updateWorldMatrix(true, false);
      zones.forEach((z, k) => {
        let y = Infinity, x = 0; for (const { p, w } of z.at) { leg.toWorld(v.copy(p), w); if (v.y < y) { y = v.y; x = v.x; } }
        const fast = z.y === null ? 0 : (z.y - y) / dt; if (z.y !== null && Math.abs(z.y - y) < 0.05 && y < DOWN && !z.down) {
          z.down = true; const g = Math.min(1, 0.25 + fast / 0.5) * (k ? 0.45 : 1); out.push({ name: leg.info ? (k ? 'toe' : 'heel') : 'pat', gain: g * (leg.info ? 0.5 : 0.35), x }); if (glass) out.push({ name: 'pane', gain: g * 0.22, x });
          if (act.water && act.water.at(v.z, x, act.belt) > 0.3) out.push({ name: 'wet', gain: 0.18 * g, x });
        } else if (y > UP) z.down = false; else if (z.y === null) z.down = y < DOWN;
        z.y = y;
      });
    }
    this.quiet -= dt; const hit = act.splash?.legs.reduce((m, l) => Math.max(m, l.hit), 0) || 0; if (hit > 0.5 && this.quiet <= 0) { this.quiet = 0.22; out.push({ name: 'splash', gain: Math.min(0.5, 0.12 + 0.03 * hit), x: 0 }); }
    for (const h of (act.drips || [act.drip]).flatMap((d) => d?.hits || [])) if (h.V > 5e-9) out.push({ name: 'drip', gain: Math.min(0.3, 0.12 * Math.cbrt(h.V / 1e-8)), x: h.p.x });
    const open = act.legs.some((l) => l.strap) ? !!S.open : null; if (this.open !== null && open !== null && open !== this.open) out.push({ name: open ? 'open' : 'close', gain: 0.35, x: 0 }); this.open = open;
    return out;
  }
}

/** Plays them. A browser only lets this start from a click. */
export class Sound {
  constructor() { this.on = false; this.listener = new Listener(); this.turn = 0; }
  toggle() { this.on = !this.on; if (this.on) { this.start(); this.listener.reset(); this.ctx.resume(); } else this.ctx?.suspend(); return this.on; }
  setEnabled(on) { if (this.on !== !!on) this.toggle(); return this.on; }
  start() {
    if (this.ctx) return; const c = this.ctx = new AudioContext(), sr = c.sampleRate, buffer = (chs) => { const b = c.createBuffer(chs.length, chs[0].length, sr); chs.forEach((x, i) => b.copyToChannel(x, i)); return b; }; this.bank = Object.fromEntries(Object.entries(recipes(sr)).map(([k, l]) => [k, l.map((x) => buffer([x]))]));
    // a small hard room
    const rnd = random(9), tail = () => { let q = 0; const x = new Float32Array(Math.round(sr * 0.6)); for (let i = 0; i < x.length; i++) { const t = i / sr; q += 0.45 * (rnd() * 2 - 1 - q); x[i] = q * Math.exp(-t / 0.11) * Math.min(1, t / 0.012); } return x; }, room = c.createConvolver(); room.buffer = buffer([tail(), tail()]);
    this.out = c.createGain(); this.out.gain.value = 2; this.out.connect(c.createDynamicsCompressor()).connect(c.destination); this.send = c.createGain(); this.send.gain.value = 0.35; this.send.connect(room).connect(this.out);
  }
  play({ name, gain, x }, slow) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), list = this.bank[name]; s.buffer = list[this.turn++ % list.length]; s.playbackRate.value = slow; g.gain.value = gain; p.pan.value = Math.max(-0.6, Math.min(0.6, x * 3)); s.connect(g).connect(p); p.connect(this.out); p.connect(this.send); s.start();
  }
  /** once a frame, after the scene has moved */
  update(act, S, dt, glass) { if (!this.on) return; for (const e of this.listener.hear(act, S, dt, glass)) this.play(e, Math.max(0.5, Math.min(1, S.speed)) ** 0.5); }
}
